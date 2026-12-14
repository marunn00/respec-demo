"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ApiClientError,
  addMealWater,
  createLifeReading,
  enterUser,
  formatApiError,
  getMealToday,
  getPetChat,
  recognizeMeal,
  saveMealLog,
  saveMealProfile,
  sendPetChat,
  type MealDraftDto,
  type MealProfileDto,
} from "@/lib/apiClient";
import type { ChatActionDto, ChatRoomHomeDto, ChatSuggestionDto, ChatSurfaceDto, CommitmentDto } from "@/lib/contracts";
import type { ChatMessageSummary } from "@/lib/llm/agent";
import { useSession } from "@/components/shell/AppSession";
import { useSheets, type ChatAutoAction } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { haptic } from "@/components/shell/haptics";
import { Icon } from "@/components/shell/Icon";
import { SkeletonRow } from "@/components/shell/Skeleton";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { josa } from "@/components/shell/josa";
import { useVillage } from "@/components/home/VillageProvider";
import { isMealCategory, isSajuCategory, kstHour } from "@/components/home/homeModel";
import { useLifeState } from "@/hooks/useLifeState";
import {
  annotateReason,
  appendDialogueResult,
  applySourceResolved,
  applySourceSurface,
  findLastPetSuggestions,
  isGroupEnd,
  itemsFromHistory,
  mergeLocalItems,
  needsTimeSeparator,
  userItem,
  type ChatItem,
  type HistoryMessageInput,
} from "./chatModel";
import { CommitmentCard } from "./CommitmentCard";
import { MessageBubble, TimeSeparator, TypingBubble } from "./MessageBubble";
import { SajuCard } from "./SajuCard";
import { guessSlot, MealDraftCard, type MealDraftSubmit } from "./MealDraftCard";
import { BirthdayCard, MealProfileCard } from "./InlineCards";
import { QuickChips, type QuickChip } from "./QuickChips";
import { ReasonSheet } from "./ReasonSheet";
import { actOnCommitment, fetchPetCommitments, uploadChatPhoto } from "./v4AgentApi";
import styles from "./agentUi.module.css";
import roomStyles from "./room.module.css";
import { ChatRoomBoard } from "./ChatRoomBoard";
import { ToolTray, type RoomToolItem } from "./ToolTray";
import { ToolSurfaceHost } from "./ToolSurfaceHost";
import { WeatherCard } from "@/components/weather/WeatherCard";
import { CONDITION_LABEL } from "@/components/weather/weatherModel";
import { SurfaceRenderer } from "./surface/SurfaceRenderer";
import { SuggestionBar } from "./surface/SuggestionBar";
import surfaceStyles from "./surface/surface.module.css";
import { sendChatAction } from "./surface/surfaceApi";
import { markEngaged } from "@/lib/pwa/installPrompt";
import { fetchChatRoomHome, normalizeRoomHome } from "./surface/roomHomeApi";
import {
  BOARD_REFRESH_EVENTS,
  boardCollapseStorageKey,
  isCameraAction,
  isTallToolSurface,
  resolveRoomTheme,
} from "./surface/roomTheme";
import { buildPreviewThreadItems } from "./surface/surfaceFixtures";
import {
  defaultResolvedLabel,
  deriveActionUserEcho,
  hasVisibleSurfaceContent,
  surfaceSummary,
  isResolvingAction,
  openSheetFromContext,
  suggestionsFromServer,
  surfaceFromServer,
  type SurfaceDataMap,
} from "./surface/surfaceModel";

const SLOT_NAMES: Record<string, string> = { breakfast: "아침", lunch: "점심", dinner: "저녁", snack: "간식" };

/** Sounds like a meal or water log ("점심에 김밥 먹었어", "물 2잔"), used before meal setup is done. */
const MEAL_TALK_RE = /(먹었|먹음|먹어|마셨|마심|아침|점심|저녁|간식|야식|끼니|밥|물\s*\d|\d\s*잔)/;
const drafts = new Map<number, string>(); // per-pet input draft kept for the session (UX §5.2)
const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

/** Downscale large photos on the client before upload (UX §4.2). */
async function shrinkPhoto(file: File): Promise<File> {
  if (file.size <= MAX_PHOTO_BYTES || typeof createImageBitmap !== "function") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], "meal.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

export function ChatThread({
  petId,
  autoAction = null,
  onAutoActionUsed,
  onInputFocus,
}: {
  petId: number;
  autoAction?: ChatAutoAction;
  onAutoActionUsed?: () => void;
  onInputFocus?: () => void;
}) {
  const router = useRouter();
  const session = useSession();
  const { nickname, user, pets, threadSeq, markRead, setActiveThread, refresh, now } = session;
  const pet = pets.find((p) => p.id === petId) ?? null;
  const life = useLifeState(petId);
  const sheets = useSheets();
  const toast = useToast();
  const village = useVillage();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [openedCards, setOpenedCards] = useState<Set<string>>(() => new Set());
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [slow, setSlow] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [input, setInputState] = useState(() => drafts.get(petId) ?? "");
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  // A draft card edited and saved in the meal sheet becomes a "기록 완료" card here (no second save).
  useEffect(() => {
    const onSaved = (e: Event) => {
      const d = (e as CustomEvent<{ petId: number; draft: unknown; slot: string; names: string[] }>).detail;
      if (!d || d.petId !== petId || !d.draft) return;
      setItems((prev) =>
        prev.map((it) =>
          it.attachment?.kind === "meal_draft" && it.attachment.draft === d.draft
            ? { ...it, attachment: { kind: "meal_saved", slot: d.slot, names: d.names } }
            : it
        )
      );
      void refresh();
    };
    window.addEventListener("respec:meal-saved", onSaved);
    return () => window.removeEventListener("respec:meal-saved", onSaved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [petId]);
  const [mealPrefs, setMealPrefs] = useState<{ showKcal: boolean; needsSetup: boolean; minor: boolean } | null>(null);
  const [online, setOnline] = useState(true);
  const [reasonItem, setReasonItem] = useState<ChatItem | null>(null);
  const [commitments, setCommitments] = useState<CommitmentDto[]>([]);
  const [trayOpen, setTrayOpen] = useState(false);
  const [pendingSurfaces, setPendingSurfaces] = useState<Record<string, boolean>>({});
  const [liveSuggestions, setLiveSuggestions] = useState<ChatSuggestionDto[]>([]);
  const [previewMode] = useState(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("a2uiPreview") === "1"
  );
  const [roomHome, setRoomHome] = useState<ChatRoomHomeDto | null>(null);
  const [homeSource, setHomeSource] = useState<"live" | "wire_fixture">("wire_fixture");
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [boardCollapsed, setBoardCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem(boardCollapseStorageKey(petId)) !== "0";
    } catch {
      return false;
    }
  });
  const [activeToolId, setActiveToolId] = useState<string | null>(null);
  const [toolSeedData, setToolSeedData] = useState<SurfaceDataMap | null>(null);
  const [stageSurfaceOverride, setStageSurfaceOverride] = useState<ChatSurfaceDto | null>(null);
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 640px)").matches
      : false
  );
  const listRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const chatPhotoRef = useRef<HTMLInputElement | null>(null);
  const photos = useRef<Record<string, File>>({});
  const stickToBottom = useRef(true);
  const autoDone = useRef(false);

  const meal = pet ? isMealCategory(pet.category) : false;
  const saju = pet ? isSajuCategory(pet.category) : false;

  const setInput = (v: string) => {
    drafts.set(petId, v);
    setInputState(v);
  };

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const load = useCallback(async () => {
    if (previewMode) {
      const preview = buildPreviewThreadItems(now, pet?.category);
      setItems(preview.items);
      setLiveSuggestions(preview.suggestions);
      setLoaded(true);
      return;
    }
    if (!nickname) return;
    try {
      const res = (await getPetChat(nickname, petId)) as {
        ok: true;
        messages: HistoryMessageInput[];
        suggestions?: unknown;
      };
      const serverItems = itemsFromHistory(res.messages);
      const topSuggestions = suggestionsFromServer(res.suggestions);
      setItems((prev) => {
        const local = prev.filter((it) => it.attachment || it.surface || !it.id);
        return mergeLocalItems(serverItems, local);
      });
      if (topSuggestions.length > 0) {
        setLiveSuggestions(topSuggestions);
      } else {
        setLiveSuggestions(findLastPetSuggestions(serverItems));
      }
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setLoaded(true);
    }
  }, [nickname, petId, pet?.category, previewMode, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadRoomHome = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!nickname && !previewMode) return;
      if (!silent) {
        setHomeLoading(true);
        setHomeError(null);
      }
      try {
        const res = await fetchChatRoomHome(nickname || "preview", petId, {
          previewMode,
          pet,
          minor: mealPrefs?.minor ?? true,
          weather: session.weather,
          now,
        });
        setRoomHome(res.home);
        setHomeSource(res.source);
        setHomeError(null);
      } catch (err) {
        if (!silent) setHomeError(formatApiError(err));
      } finally {
        if (!silent) setHomeLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nickname, petId, previewMode, pet?.category, mealPrefs?.minor]
  );

  useEffect(() => {
    void loadRoomHome();
  }, [loadRoomHome]);

  useEffect(() => {
    try {
      setBoardCollapsed(window.localStorage.getItem(boardCollapseStorageKey(petId)) !== "0");
    } catch {
      setBoardCollapsed(false);
    }
    setActiveToolId(null);
    setToolSeedData(null);
    setStageSurfaceOverride(null);
  }, [petId]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 640px)");
    const update = () => setIsNarrow(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    void load();
  }, [load, threadSeq[petId]]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setActiveThread(petId);
    return () => setActiveThread(null);
  }, [petId, setActiveThread]);

  useEffect(() => {
    if (loaded) void markRead(petId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, items.length, petId]);

  const loadMealPrefs = useCallback(async () => {
    if (!meal || !nickname) return null;
    try {
      const r = await getMealToday(nickname, petId);
      const prefs = r.today.needsSetup
        ? { showKcal: false, needsSetup: true, minor: r.today.minor }
        : { showKcal: r.today.profile.showKcal, needsSetup: false, minor: r.today.minor };
      setMealPrefs(prefs);
      return prefs;
    } catch {
      const prefs = { showKcal: false, needsSetup: false, minor: true };
      setMealPrefs(prefs);
      return prefs;
    }
  }, [meal, nickname, petId]);

  useEffect(() => {
    void loadMealPrefs();
  }, [loadMealPrefs]);

  const loadCommitments = useCallback(async () => {
    if (!nickname) return;
    try {
      setCommitments(await fetchPetCommitments(nickname, petId));
    } catch {
      // keep existing list on transient error
    }
  }, [nickname, petId]);

  useEffect(() => {
    void loadCommitments();
    const onChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ petId?: number }>).detail;
      if (!detail?.petId || detail.petId === petId) void loadCommitments();
    };
    window.addEventListener("respec:commitments-changed", onChanged);
    return () => window.removeEventListener("respec:commitments-changed", onChanged);
  }, [loadCommitments, petId]);

  useEffect(() => {
    const ev = session.lastEvent;
    if (ev?.type === "commitment_updated" && (!ev.petId || ev.petId === petId)) {
      void loadCommitments();
    }
    if (
      ev &&
      BOARD_REFRESH_EVENTS.has(ev.type) &&
      (!ev.petId || ev.petId === petId || ev.type === "weather_updated")
    ) {
      void loadRoomHome({ silent: true });
    }
  }, [session.lastEvent, loadCommitments, loadRoomHome, petId]);

  const handleCommitmentAction = async (commitmentId: number, action: "accept" | "snooze" | "cancel") => {
    if (!nickname) return;
    try {
      await actOnCommitment(nickname, petId, commitmentId, action);
      await loadCommitments();
      toast.show(
        action === "accept" ? "약속을 수락했어요" : action === "snooze" ? "확인 시각을 미뤘어요" : "약속을 취소했어요",
        "success"
      );
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  };

  const shown = useMemo(() => annotateReason(items, life?.lastAction), [items, life?.lastAction]);

  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [shown.length, sending, busyLabel, loaded, slow]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const pushPet = (text: string, extra: Partial<ChatItem> = {}) => {
    const t = new Date();
    stickToBottom.current = true;
    setItems((prev) => [
      ...prev,
      { key: `l${t.getTime()}-${prev.length}`, role: "pet", text, createdAt: t.toISOString(), isProactive: false, ...extra },
    ]);
  };

  /**
   * The server now persists saju/meal cards as real pet messages and returns them (`chatMessage`).
   * Show that message (once, by id) instead of a local echo; fall back to the local bubble on older servers.
   */
  const pushServerOrLocal = (
    message: ChatMessageSummary | null | undefined,
    fallbackText: string,
    extra: Partial<ChatItem> = {}
  ) => {
    if (message) {
      const fresh = itemsFromHistory([message]).map((it) => ({ ...it, factBadge: it.factBadge ?? extra.factBadge ?? null }));
      stickToBottom.current = true;
      setItems((prev) => {
        const ids = new Set(prev.map((it) => it.id).filter(Boolean));
        return [...prev, ...fresh.filter((it) => !it.id || !ids.has(it.id))];
      });
      return;
    }
    pushPet(fallbackText, extra);
  };

  const pendingMealText = useRef<string | null>(null);
  const send = async (raw: string, retryKey?: string) => {
    const text = raw.trim();
    if (!text || (!nickname && !previewMode) || sending) return;
    stickToBottom.current = true;
    if (!retryKey) setInput("");
    setLiveSuggestions([]);
    haptic("tap");
    const echoItem = userItem(text);
    setItems((prev) =>
      retryKey
        ? prev.map((it) => (it.key === retryKey ? { ...it, failed: false, pending: true } : it))
        : [...prev, echoItem]
    );
    // 식단 설정 전에 먹은 걸 말하면: 설정 카드를 바로 띄우고, 설정이 끝나면 방금 말을 이어서 기록한다.
    if (meal && !previewMode && nickname && !retryKey && MEAL_TALK_RE.test(text)) {
      const prefs = mealPrefs ?? (await loadMealPrefs());
      if (prefs?.needsSetup) {
        pendingMealText.current = text;
        setItems((prev) => prev.map((it) => (it.key === echoItem.key ? { ...it, pending: false, local: true } : it)));
        if (!items.some((i) => i.attachment?.kind === "meal_profile")) {
          pushPet("기록하기 전에 키랑 활동량만 알려 줘. 저장하면 방금 말한 거 이어서 적어 둘게", {
            attachment: { kind: "meal_profile" },
          });
        } else {
          pushPet("위 카드만 채워 주면 방금 말한 거 바로 적어 둘게");
        }
        return;
      }
    }
    setSending(true);
    const slowTimer = window.setTimeout(() => setSlow(true), 8000);
    try {
      if (previewMode || !nickname) {
        await new Promise((r) => setTimeout(r, 180));
        const res = {
          reply: `"${text}" 이야기 고마워! 아래 카드로도 바로 고를 수 있어.`,
          replyParts: [`"${text}" 이야기 고마워! 아래 카드로도 바로 고를 수 있어.`],
          suggestions: [
            { label: "오늘 날씨", action: { name: "open_sheet", context: { sheet: "weather" } } },
            { label: "물 +1잔", action: { name: "log_water", context: {} } },
          ],
        };
        setItems((prev) => appendDialogueResult(prev, res));
        setLiveSuggestions(suggestionsFromServer(res.suggestions));
        return;
      }
      const res = await sendPetChat(nickname, petId, text);
      setItems((prev) => appendDialogueResult(prev, res));
      const nextSuggestions = suggestionsFromServer((res as { suggestions?: unknown }).suggestions);
      setLiveSuggestions(nextSuggestions);
      void session.refreshInbox();
      void loadCommitments();
    } catch (err) {
      if (err instanceof ApiClientError && err.safetyBlocked) {
        setItems((prev) => [
          ...prev.map((it) => ({ ...it, pending: false })),
          {
            key: `s${Date.now()}`,
            role: "pet",
            text:
              err.safetyMessage ??
              "혼자 고민하지 말고 믿을 수 있는 어른이나 보건실, 청소년상담 1388(24시간)에 이야기해도 돼.",
            createdAt: new Date().toISOString(),
            isProactive: false,
          },
        ]);
      } else if (err instanceof ApiClientError && err.code === "network_error") {
        setItems((prev) => prev.map((it) => (it.pending && it.role === "user" ? { ...it, pending: false, failed: true } : it)));
      } else {
        setItems((prev) => prev.map((it) => ({ ...it, pending: false })));
        toast.show(formatApiError(err), "error");
      }
    } finally {
      window.clearTimeout(slowTimer);
      setSlow(false);
      setSending(false);
    }
  };

  const executeClientAction = (clientAction: ChatActionDto | null | undefined) => {
    if (!clientAction) return;
    if (isCameraAction(clientAction)) {
      void startPhoto();
      return;
    }
    if (clientAction.name === "open_sheet") {
      openSheetFromContext(sheets, (href) => router.push(href), petId, clientAction.context);
    } else if (clientAction.name === "send_message") {
      const text = typeof clientAction.context?.text === "string" ? clientAction.context.text.trim() : "";
      if (text) void send(text);
    }
  };

  const openRoomTool = (toolId: string, seedContext?: Record<string, unknown>) => {
    const matched = roomHome?.tools.find((t) => t.id === toolId) ?? null;
    if (!matched || !matched.surface) return false;
    const seed: SurfaceDataMap = { ...(matched.surface.data ?? {}) };
    if (typeof seedContext?.slot === "string") seed.slot = seedContext.slot;
    if (typeof seedContext?.date === "string") seed.date = seedContext.date;
    setStageSurfaceOverride(null);
    setToolSeedData(seed);
    setActiveToolId(matched.id);
    return true;
  };

  const handleRoomAction = async (
    action: ChatActionDto,
    payload: { surfaceId?: string; label?: string; data?: SurfaceDataMap } = {}
  ) => {
    if (action.name === "open_tool") {
      const tid = typeof action.context?.toolId === "string" ? action.context.toolId : "";
      if (tid) openRoomTool(tid, action.context);
      return;
    }
    if (isCameraAction(action)) {
      const photoSid =
        typeof action.context?.surfaceId === "string" ? action.context.surfaceId.trim() : "";
      if (!photoSid || previewMode || homeSource === "wire_fixture") {
        void startPhoto();
        return;
      }
      // be1 live wire: photo tool carries context.surfaceId and returns open_sheet { sheet: "meal", mode: "photo" }
      setSending(true);
      try {
        const res = await sendChatAction(petId, {
          nickname: nickname || "",
          surfaceId: photoSid,
          action,
        });
        if (res.home) {
          const parsedHome = normalizeRoomHome(res.home);
          if (parsedHome) setRoomHome(parsedHome);
        }
        if (res.clientAction) executeClientAction(res.clientAction);
        else void startPhoto();
      } catch (err) {
        toast.show(formatApiError(err), "error");
      } finally {
        setSending(false);
      }
      return;
    }
    if (action.name === "open_sheet") {
      haptic("tap");
      openSheetFromContext(sheets, (href) => router.push(href), petId, action.context);
      return;
    }
    // Home tools (surfaceId "home:…") go through chat/action so the tool card resolves and the reply is
    // recorded against it; other send_message chips are plain sends.
    const isHomeSurface = (payload.surfaceId ?? "").startsWith("home:") && !previewMode;
    if (action.name === "send_message" && !isHomeSurface) {
      setActiveToolId(null);
      setStageSurfaceOverride(null);
      const text = typeof action.context?.text === "string" ? action.context.text.trim() : payload.label ?? "";
      if (text) void send(text);
      return;
    }

    const surfaceId = payload.surfaceId?.trim() || roomHome?.board.surfaceId || "";
    if ((!nickname && !previewMode) || sending) return;
    if (surfaceId && pendingSurfaces[surfaceId]) return;

    stickToBottom.current = true;
    haptic("tap");
    const echo = deriveActionUserEcho(action, payload.label, payload.data);
    if (echo) {
      setLiveSuggestions([]);
      setItems((prev) => [...prev, userItem(echo)]);
    }
    if (surfaceId) setPendingSurfaces((prev) => ({ ...prev, [surfaceId]: true }));
    setSending(true);
    const slowTimer = window.setTimeout(() => setSlow(true), 8000);
    try {
      const res = await sendChatAction(
        petId,
        {
          nickname: nickname || "preview",
          surfaceId: surfaceId || undefined,
          action,
          data: payload.data,
        },
        {
          previewMode,
          useWireFallback: homeSource === "wire_fixture",
          sourceSurface: stageSurfaceOverride ?? activeToolObj?.surface ?? roomHome?.board ?? null,
        }
      );

      // Two-stage meal quick log (`stage: "draft"`): keep tool open showing returned per-food Stepper card!
      const isMealQuickDraft =
        action.name === "log_meal_quick" &&
        action.context?.stage === "draft" &&
        res.surface;
      if (isMealQuickDraft && activeToolId) {
        setStageSurfaceOverride(res.surface!);
      } else {
        setActiveToolId(null);
        setStageSurfaceOverride(null);
      }

      if (res.home) {
        const parsedHome = normalizeRoomHome(res.home);
        if (parsedHome) setRoomHome(parsedHome);
      } else if (!isMealQuickDraft) {
        void loadRoomHome({ silent: true });
      }

      const nextSuggestions = suggestionsFromServer(res.suggestions);
      setItems((prev) => {
        const hasReplyOrSurface = Boolean(
          (res.reply && res.reply.trim()) ||
            (res.replyParts && res.replyParts.some((p) => p && p.trim())) ||
            (res.surface && !isMealQuickDraft)
        );
        if (hasReplyOrSurface) {
          return appendDialogueResult(prev, isMealQuickDraft ? { ...res, surface: null } : res);
        }
        return prev.map((it) => ({ ...it, pending: false }));
      });
      setLiveSuggestions(nextSuggestions);
      executeClientAction(res.clientAction);
      haptic("success");
      if (!previewMode) {
        void session.refreshInbox();
        void loadCommitments();
        if (
          action.name === "submit" ||
          action.name === "quick_meal" ||
          action.name === "log_meal_quick" ||
          action.name === "log_water" ||
          action.name === "set_outing_time"
        ) {
          void refresh();
          void session.refreshLife(petId);
        }
      }
    } catch (err) {
      setItems((prev) => prev.map((it) => ({ ...it, pending: false })));
      toast.show(formatApiError(err), "error");
    } finally {
      window.clearTimeout(slowTimer);
      setSlow(false);
      setSending(false);
      if (surfaceId) {
        setPendingSurfaces((prev) => {
          const next = { ...prev };
          delete next[surfaceId];
          return next;
        });
      }
    }
  };

  const handleToolSelect = (tool: RoomToolItem) => {
    if (tool.surface) {
      haptic("tap");
      setStageSurfaceOverride(null);
      setToolSeedData(null);
      setActiveToolId((prev) => (prev === tool.id ? null : tool.id));
      return;
    }
    if (tool.action) {
      void handleRoomAction(tool.action, {
        surfaceId:
          typeof tool.action.context?.surfaceId === "string"
            ? tool.action.context.surfaceId
            : undefined,
        label: tool.label,
      });
    }
  };

  const handleSurfaceAction = async (
    item: ChatItem,
    action: ChatActionDto,
    payload: { surfaceId?: string; label?: string; data?: SurfaceDataMap } = {}
  ) => {
    if (action.name === "open_sheet") {
      haptic("tap");
      openSheetFromContext(sheets, (href) => router.push(href), petId, action.context);
      return;
    }
    if (action.name === "send_message") {
      const text = typeof action.context?.text === "string" ? action.context.text.trim() : payload.label ?? "";
      if (text) void send(text);
      return;
    }
    const cardSurfaceId = payload.surfaceId?.trim() || "";
    const messageId = item.id ?? 0;
    if ((!nickname && !previewMode) || sending) return;
    if (!cardSurfaceId && messageId <= 0 && !previewMode) return;
    if (cardSurfaceId && pendingSurfaces[cardSurfaceId]) return;

    stickToBottom.current = true;
    haptic("tap");
    const echo = deriveActionUserEcho(action, payload.label, payload.data);
    if (echo) {
      setLiveSuggestions([]);
      setItems((prev) => [...prev, userItem(echo)]);
    }
    if (cardSurfaceId) {
      setPendingSurfaces((prev) => ({ ...prev, [cardSurfaceId]: true }));
    }
    setSending(true);
    const slowTimer = window.setTimeout(() => setSlow(true), 8000);
    try {
      const res = await sendChatAction(
        petId,
        {
          nickname: nickname || "preview",
          messageId,
          ...(cardSurfaceId ? { surfaceId: cardSurfaceId } : {}),
          action,
          data: payload.data,
        },
        { previewMode, sourceSurface: cardSurfaceId ? item.surface : null }
      );
      const nextSuggestions = suggestionsFromServer(res.suggestions);
      setItems((prev) => {
        let updated = prev;
        if (res.sourceSurface) {
          updated = applySourceSurface(updated, res.sourceSurface, item.id);
        } else if (res.sourceResolved) {
          updated = applySourceResolved(updated, res.sourceResolved, item.id, item.key);
        } else if (cardSurfaceId && isResolvingAction(action)) {
          updated = prev.map((it) =>
            it.surface?.surfaceId === cardSurfaceId
              ? {
                  ...it,
                  surface: {
                    ...it.surface,
                    resolved: {
                      label: defaultResolvedLabel(action, payload.label),
                      at: new Date().toISOString(),
                    },
                  },
                }
              : it
          );
        } else if (!cardSurfaceId && isResolvingAction(action)) {
          updated = applySourceResolved(
            updated,
            { label: defaultResolvedLabel(action, payload.label), at: new Date().toISOString() },
            item.id,
            item.key
          );
        }
        const hasReplyOrSurface = Boolean(
          (res.reply && res.reply.trim()) ||
            (res.replyParts && res.replyParts.some((p) => p && p.trim())) ||
            res.surface
        );
        if (hasReplyOrSurface) {
          return appendDialogueResult(updated, res);
        }
        return updated.map((it) => ({ ...it, pending: false }));
      });
      setLiveSuggestions(nextSuggestions);
      executeClientAction(res.clientAction);
      haptic("success");
      if (!previewMode) {
        void session.refreshInbox();
        void loadCommitments();
        if (action.name === "submit" || action.name === "log_water" || action.name === "set_outing_time") {
          void refresh();
          void session.refreshLife(petId);
        }
      }
    } catch (err) {
      setItems((prev) => prev.map((it) => ({ ...it, pending: false })));
      toast.show(formatApiError(err), "error");
    } finally {
      window.clearTimeout(slowTimer);
      setSlow(false);
      setSending(false);
      if (cardSurfaceId) {
        setPendingSurfaces((prev) => {
          const next = { ...prev };
          delete next[cardSurfaceId];
          return next;
        });
      }
    }
  };

  const askSaju = useCallback(async () => {
    if (!nickname || busyLabel) return;
    if (!user?.birthDate) {
      pushPet("생일 알려 주면 오늘 기운을 봐 줄게", { attachment: { kind: "birthday" } });
      return;
    }
    setBusyLabel("오늘 기운 보는 중…");
    try {
      const out = await createLifeReading(nickname, petId, { kind: "saju" });
      haptic("success");
      pushServerOrLocal(out.chatMessage, out.dailyFortune?.theme ? "오늘 기운 가져왔어" : out.reading.summaryText, {
        attachment: {
          kind: "saju",
          headline: out.report?.headline ?? "",
          summary: out.reading.summaryText,
          fortune: out.dailyFortune,
          rewarded: out.rewarded,
        },
        factBadge: out.rewarded && out.rewardPoints ? `+${out.rewardPoints}P` : null,
      });
      village.playReaction(petId, "happy");
      void refresh();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "birthdate_required_for_saju") {
        pushPet("생일 알려 주면 오늘 기운을 봐 줄게", { attachment: { kind: "birthday" } });
      } else {
        toast.show(formatApiError(err), "error");
      }
    } finally {
      setBusyLabel(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nickname, petId, user?.birthDate, busyLabel]);

  const startPhoto = useCallback(async () => {
    const prefs = mealPrefs ?? (await loadMealPrefs());
    if (prefs?.needsSetup) {
      if (!items.some((i) => i.attachment?.kind === "meal_profile")) {
        pushPet("기록하기 전에 너에 대해 조금만 알려 줘", { attachment: { kind: "meal_profile" } });
      }
      return;
    }
    fileRef.current?.click();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mealPrefs, loadMealPrefs, items]);

  useEffect(() => {
    if (!autoAction || !loaded || autoDone.current) return;
    autoDone.current = true;
    onAutoActionUsed?.();
    if (autoAction === "camera" && meal) void startPhoto();
    if (autoAction === "saju" && saju) void askSaju();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAction, loaded]);

  const onPhoto = async (picked: File | null) => {
    if (!picked || !nickname) return;
    stickToBottom.current = true;
    const file = await shrinkPhoto(picked);
    const url = URL.createObjectURL(file);
    const t = new Date();
    setItems((prev) => [
      ...prev,
      { key: `ph${t.getTime()}`, role: "user", text: "", photoUrl: url, createdAt: t.toISOString(), isProactive: false },
    ]);
    setBusyLabel("보는 중…");
    try {
      const res = await Promise.race([
        recognizeMeal(nickname, petId, "", file),
        new Promise<never>((_, rej) => window.setTimeout(() => rej(new Error("timeout")), 20000)),
      ]);
      if (res.safetyBlocked) {
        pushPet(res.message ?? "지금은 기록보다 네 마음이 먼저야.");
        return;
      }
      const ext = res as typeof res & {
        messageId?: number;
        surface?: unknown;
        suggestions?: unknown;
      };
      const recognizedSurface = surfaceFromServer(ext.surface);
      const recognizedSuggestions = suggestionsFromServer(ext.suggestions);
      const draft = res.draft;
      if (!recognizedSurface && (!draft || draft.items.length === 0)) {
        pushPet("사진이 잘 안 보여. 뭐 먹었는지 적어 줄래?");
        document.querySelector<HTMLInputElement>(".rs-composer__input")?.focus();
        return;
      }
      const key = `p${Date.now()}`;
      photos.current[key] = file;
      const fallbackText =
        draft && draft.items.length > 0
          ? `${draft.items.map((i) => i.name).join(", ")} 맞아?`
          : "사진 확인했어. 아래 카드에서 맞는지 봐 줘!";
      setItems((prev) => [
        ...prev,
        {
          key,
          ...(typeof ext.messageId === "number" && ext.messageId > 0 ? { id: ext.messageId } : {}),
          role: "pet",
          text: fallbackText,
          createdAt: new Date().toISOString(),
          isProactive: false,
          ...(recognizedSurface
            ? { surface: recognizedSurface }
            : draft
              ? { attachment: { kind: "meal_draft", draft } }
              : {}),
          ...(recognizedSuggestions.length ? { suggestions: recognizedSuggestions } : {}),
        },
      ]);
      if (recognizedSuggestions.length > 0) {
        setLiveSuggestions(recognizedSuggestions);
      }
    } catch {
      pushPet("사진이 잘 안 보여. 뭐 먹었는지 적어 줄래?");
    } finally {
      setBusyLabel(null);
    }
  };

  const onChatPhoto = async (picked: File | null) => {
    if (!picked || !nickname || sending) return;
    stickToBottom.current = true;
    const caption = input.trim();
    setInput("");
    setLiveSuggestions([]);
    const file = await shrinkPhoto(picked);
    const t = new Date();
    setItems((prev) => [
      ...prev,
      { key: `cp${t.getTime()}`, role: "user", text: caption, photoUrl: URL.createObjectURL(file), createdAt: t.toISOString(), isProactive: false },
    ]);
    setSending(true);
    try {
      const res = await uploadChatPhoto(nickname, petId, file, caption);
      setItems((prev) => appendDialogueResult(prev, res));
      setLiveSuggestions(suggestionsFromServer(res.suggestions));
      void session.refreshInbox();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setSending(false);
    }
  };

  const saveDraft = async (key: string, submit: MealDraftSubmit) => {
    if (!nickname) return;
    try {
      const res = await saveMealLog(nickname, petId, { slot: submit.slot, items: submit.items }, photos.current[key] ?? null);
      markEngaged();
      haptic("success");
      village.playReaction(petId, "eat");
      const reward = res.result.reward;
      toast.show(reward?.rewardPoints ? `저장했어요 +${reward.rewardPoints}P` : "저장했어요", "success");
      if (res.chatMessage) {
        // the server's "meal saved" card replaces the draft card (no second "기록 완료")
        setItems((prev) => prev.map((it) => (it.key === key ? { ...it, attachment: undefined } : it)));
        pushServerOrLocal(res.chatMessage, "");
      } else {
        setSavedKeys((prev) => ({ ...prev, [key]: true }));
        pushPet(kstHour(now) < 15 ? "잘 먹었네. 오후엔 물도 한 잔 하자" : "잘 먹었네. 오늘도 고마워");
      }
      void refresh();
      void session.refreshLife(petId);
    } catch (err) {
      toast.show(formatApiError(err), "error");
      throw err;
    }
  };

  const drinkWater = async () => {
    if (!nickname || busyLabel) return;
    const prefs = mealPrefs ?? (await loadMealPrefs());
    if (prefs?.needsSetup) {
      void startPhoto();
      return;
    }
    try {
      await addMealWater(nickname, petId);
      haptic("success");
      village.playReaction(petId, "drink");
      pushPet("물 한 잔 기록했어. 꿀꺽");
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  };

  const saveProfile = async (p: Partial<MealProfileDto>) => {
    if (!nickname) return;
    await saveMealProfile(nickname, petId, p);
    setItems((prev) =>
      prev.map((it) => (it.attachment?.kind === "meal_profile" ? { ...it, attachment: undefined, text: "고마워. 이제 사진 한 장이면 돼" } : it))
    );
    await loadMealPrefs();
    haptic("success");
    const pending = pendingMealText.current;
    pendingMealText.current = null;
    if (pending) {
      // carry on with what the user said before setup, instead of dropping it
      window.setTimeout(() => void send(pending), 150);
      return;
    }
    window.setTimeout(() => fileRef.current?.click(), 250);
  };

  const saveBirthday = async (date: string, hour: number | null) => {
    if (!user) return;
    try {
      await enterUser({
        nickname: user.nickname,
        birthDate: date,
        birthHour: hour,
        birthMinute: hour === null ? null : 0,
        birthCalendar: "solar",
      });
      await refresh();
      setItems((prev) =>
        prev.map((it) => (it.attachment?.kind === "birthday" ? { ...it, attachment: undefined, text: "생일 고마워. 지금 볼게" } : it))
      );
      // user state refresh is async; read directly
      setBusyLabel(null);
      const out = await createLifeReading(user.nickname, petId, { kind: "saju" });
      pushServerOrLocal(out.chatMessage, "오늘 기운 가져왔어", {
        attachment: {
          kind: "saju",
          headline: out.report?.headline ?? "",
          summary: out.reading.summaryText,
          fortune: out.dailyFortune,
        },
        factBadge: out.rewarded && out.rewardPoints ? `+${out.rewardPoints}P` : null,
      });
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  };

  const chips: QuickChip[] = [];
  if (meal) {
    chips.push({ key: "mealSheet", label: "식단 자세히", icon: "records", onClick: () => sheets.openPanel("meal", petId) });
    chips.push({ key: "photo", label: "사진 기록", icon: "camera", onClick: () => void startPhoto(), disabled: Boolean(busyLabel) });
    chips.push({ key: "water", label: "물 한 잔", icon: "water", onClick: () => void drinkWater() });
  } else if (saju) {
    chips.push({ key: "saju", label: "오늘 기운", icon: "sparkle", onClick: () => sheets.openSaju(petId, "today") });
    chips.push({ key: "compat", label: "궁합 보기", icon: "heart", onClick: () => sheets.openSaju(petId, "compat") });
    chips.push({ key: "review", label: "하루 돌아보기", icon: "moon", onClick: () => void send("오늘 하루 같이 돌아보자") });
  } else if (pet?.category === "weather") {
    chips.push({ key: "wx", label: "오늘 날씨", icon: "umbrella", onClick: () => sheets.openWeather() });
    chips.push({ key: "umbrella", label: "우산 필요해?", icon: "rain", onClick: () => void send("오늘 우산 챙겨야 해?") });
    chips.push({ key: "outfit", label: "뭐 입을까", icon: "shirt", onClick: () => void send("오늘 뭐 입고 나가면 좋을까?") });
  } else if (pet?.category === "book") {
    chips.push({ key: "book", label: "독서 기록", icon: "book", onClick: () => sheets.openPanel("book", petId) });
  } else if (pet?.category === "study") {
    // 이수용's study pet: today's portion, timer and 미니 선생님 모드 live in the study sheet.
    chips.push({ key: "study", label: "오늘 분량", icon: "book", onClick: () => sheets.openPanel("study", petId) });
    chips.push({ key: "goal", label: "마감 할 일", icon: "list", onClick: () => sheets.openPanel("goal", petId) });
  } else {
    chips.push({ key: "goal", label: "오늘 할 일", icon: "list", onClick: () => sheets.openPanel("goal", petId) });
  }
  if (pet && !meal) {
    chips.push({ key: "chatPhoto", label: "사진 올리기", icon: "camera", onClick: () => chatPhotoRef.current?.click(), disabled: sending || !online });
  }
  if (pet) {
    chips.push({ key: "growth", label: "성장", icon: "star", onClick: () => sheets.openPanel("evolution", petId) });
  }

  const toggleBoardCollapse = () => {
    setBoardCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(boardCollapseStorageKey(petId), next ? "1" : "0");
      } catch {
        // storage unavailable
      }
      return next;
    });
  };

  const hourKst = kstHour(now);
  const isNight = session.weather?.now ? !session.weather.now.isDay : hourKst >= 19 || hourKst < 6;
  const themeMeta = resolveRoomTheme(pet?.category, session.weather?.now?.condition, isNight);

  const activeToolObj = useMemo(() => {
    if (!activeToolId || !roomHome) return null;
    const baseTool = roomHome.tools.find((t) => t.id === activeToolId) ?? null;
    if (!baseTool) return null;
    if (stageSurfaceOverride) {
      return { ...baseTool, surface: stageSurfaceOverride };
    }
    if (baseTool.surface && toolSeedData) {
      return {
        ...baseTool,
        surface: { ...baseTool.surface, data: { ...(baseTool.surface.data ?? {}), ...toolSeedData } },
      };
    }
    return baseTool;
  }, [activeToolId, roomHome, stageSurfaceOverride, toolSeedData]);

  const defaultSlot = guessSlot(kstHour(now));
  const greeting = pet ? `${josa(pet.name, "와/과")} 이야기해 보세요` : "이야기해 보세요";
  const lastIdx = shown.length - 1;
  const lastCardIdx = shown.reduce((acc, it, idx) => (cardKindOf(it, stageSurfaceOverride?.surfaceId) ? idx : acc), -1);
  const lastItemIsPet = lastIdx >= 0 && shown[lastIdx]?.role === "pet";
  // One clear next step or two, never a wall of options.
  const activeSuggestions = (
    lastItemIsPet ? (liveSuggestions.length > 0 ? liveSuggestions : findLastPetSuggestions(shown)) : []
  ).slice(0, 2);

  return (
    <div
      className={`rs-thread ${roomStyles.roomShell}`}
      data-room-theme={themeMeta.theme}
      data-weather-sky={themeMeta.weatherSky}
      data-tool-open={
        activeToolObj?.surface && !(isNarrow && isTallToolSurface(activeToolObj.surface))
          ? "true"
          : undefined
      }
    >
      <ChatRoomBoard
        themeMeta={themeMeta}
        board={roomHome?.board ?? null}
        loading={homeLoading}
        error={homeError}
        collapsed={boardCollapsed}
        pending={Boolean(roomHome?.board.surfaceId && pendingSurfaces[roomHome.board.surfaceId])}
        nickname={nickname}
        petId={petId}
        previewMode={previewMode}
        onToggleCollapse={toggleBoardCollapse}
        onRetry={() => void loadRoomHome()}
        onAction={(action, payload) => void handleRoomAction(action, payload)}
      />

      <div className="rs-thread__list" ref={listRef} onScroll={onScroll}>
        {!loaded ? (
          <div className="rs-thread__skeleton">
            <SkeletonRow />
            <SkeletonRow />
          </div>
        ) : shown.length === 0 ? (
          // Empty-thread hint. Deliberately NOT a pet bubble: it is not a stored message, so it must not
          // look like one that later "disappears" once the first real messages arrive.
          <div className="rs-thread__empty" role="note">
            {pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={56} animate /> : null}
            <p className="rs-thread__empty-title">{greeting}</p>
            <p className="rs-thread__empty-sub">아직 나눈 이야기가 없어요. 아래 버튼이나 입력창으로 시작해 보세요.</p>
          </div>
        ) : (
          shown.map((item, i) => {
            // Only the newest card stays open; older cards fold into one line (tap to open again).
            const cardKind = cardKindOf(item, stageSurfaceOverride?.surfaceId);
            if (cardKind && i < lastCardIdx && !openedCards.has(item.key)) {
              return (
                <React.Fragment key={item.key}>
                  {needsTimeSeparator(shown, i) ? <TimeSeparator iso={item.createdAt} now={now} /> : null}
                  <MessageBubble item={item} pet={pet} groupEnd onRetry={() => undefined} onReason={setReasonItem}>
                    <button
                      type="button"
                      className={surfaceStyles.fold}
                      onClick={() => setOpenedCards((prev) => new Set(prev).add(item.key))}
                    >
                      <Icon name="chevron" size={14} />
                      <span>{foldLabel(item) || "지난 카드"}</span>
                    </button>
                  </MessageBubble>
                </React.Fragment>
              );
            }
            // While the quick-log draft is open in the tool area, don't show the same card twice in the thread.
            const shownInTool = Boolean(
              stageSurfaceOverride && item.surface && item.surface.surfaceId === stageSurfaceOverride.surfaceId
            );
            const hasSurface = !shownInTool && hasVisibleSurfaceContent(item.surface);
            const showSuggestionsHere =
              !sending && i === lastIdx && item.role === "pet" && activeSuggestions.length > 0;
            return (
              <React.Fragment key={item.key}>
                {needsTimeSeparator(shown, i) ? <TimeSeparator iso={item.createdAt} now={now} /> : null}
                <MessageBubble
                  item={item}
                  pet={pet}
                  groupEnd={isGroupEnd(shown, i) || Boolean(item.attachment) || hasSurface}
                  onRetry={() => void send(item.text, item.key)}
                  onReason={setReasonItem}
                >
                  {hasSurface && item.surface ? (
                    <SurfaceRenderer
                      surface={item.surface}
                      pending={Boolean(pendingSurfaces[item.surface.surfaceId])}
                      nickname={nickname}
                      petId={petId}
                      previewMode={previewMode}
                      onOpenCustomFood={() => {
                        setActiveToolId(null);
                        setStageSurfaceOverride(null);
                        sheets.openPanel("meal", petId);
                      }}
                      onAction={(action, payload) => void handleSurfaceAction(item, action, payload)}
                    />
                  ) : null}
                  {!hasSurface && item.attachment?.kind === "meal_draft" ? (
                    <MealDraftCard
                      draft={item.attachment.draft}
                      defaultSlot={defaultSlot}
                      showKcal={mealPrefs?.showKcal ?? false}
                      hasPhoto={Boolean(photos.current[item.key])}
                      saved={savedKeys[item.key]}
                      onSave={(submit) => saveDraft(item.key, submit)}
                      onEdit={() =>
                        sheets.openPanel("meal", petId, {
                          draft: item.attachment?.kind === "meal_draft" ? (item.attachment.draft as MealDraftDto) : null,
                        })
                      }
                      onViewRecords={() => router.push(`/records?pet=${petId}`)}
                    />
                  ) : null}
                  {!hasSurface && item.attachment?.kind === "saju" ? (
                    <SajuCard
                      headline={item.attachment.headline}
                      summary={item.attachment.summary}
                      fortune={item.attachment.fortune}
                      onDetail={() => sheets.openSaju(petId, "today")}
                    />
                  ) : null}
                  {!hasSurface && item.attachment?.kind === "meal_profile" ? (
                    <MealProfileCard minor={mealPrefs?.minor ?? true} onSave={saveProfile} />
                  ) : null}
                  {!hasSurface && item.attachment?.kind === "birthday" && user ? (
                    <BirthdayCard birthYear={user.birthYear} onSave={saveBirthday} />
                  ) : null}
                  {!hasSurface && item.attachment?.kind === "weather" ? (
                    <WeatherCard data={item.attachment.data} onMore={() => sheets.openWeather()} />
                  ) : null}
                  {!hasSurface && item.attachment?.kind === "commitment" ? (
                    <CommitmentCard commitment={item.attachment.commitment} onAction={handleCommitmentAction} />
                  ) : null}
                  {!hasSurface && item.resolved?.label ? (
                    <div className={surfaceStyles.resolvedFooter} role="status">
                      <Icon name="check" size={14} stroke={2.4} />
                      <span>{item.resolved.label}</span>
                    </div>
                  ) : null}
                  {!hasSurface && item.attachment?.kind === "meal_saved" ? (
                    <div className="rs-draft is-saved">
                      <span className="rs-draft__saved-icon" aria-hidden>
                        <Icon name="check" size={16} stroke={2.4} />
                      </span>
                      <div>
                        <strong>{item.attachment.slot ? `${SLOT_NAMES[item.attachment.slot] ?? "끼니"} 기록 완료` : "기록 완료"}</strong>
                        <span>{item.attachment.names.join(", ")}</span>
                      </div>
                      <button type="button" className="rs-text-btn" onClick={() => router.push(`/records?pet=${petId}`)}>
                        기록에서 보기 <Icon name="chevron" size={14} />
                      </button>
                    </div>
                  ) : null}
                </MessageBubble>
                {showSuggestionsHere ? (
                  <SuggestionBar
                    suggestions={activeSuggestions}
                    disabled={sending}
                    onSelect={(s) => void handleSurfaceAction(item, s.action, { label: s.label })}
                  />
                ) : null}
              </React.Fragment>
            );
          })
        )}
        {sending ? <TypingBubble pet={pet} slow={slow} /> : null}
        {busyLabel ? (
          <div className="rs-thread__busy" role="status">
            <span className="rs-spinner-dots" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            {busyLabel}
          </div>
        ) : null}
      </div>

      {pet ? <ReasonSheet pet={pet} item={reasonItem} onClose={() => setReasonItem(null)} /> : null}

      {commitments.length > 0 ? (
        <div className={styles.threadTray}>
          <button
            type="button"
            className={styles.trayHeader}
            aria-expanded={trayOpen}
            onClick={() => setTrayOpen((v) => !v)}
          >
            <span>함께 지키는 약속 {commitments.length}건</span>
            <Icon name="chevron" size={16} />
          </button>
          {trayOpen ? (
            <div className={styles.commitmentSection}>
              {commitments.map((c) => (
                <CommitmentCard key={c.id} commitment={c} onAction={handleCommitmentAction} />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <ToolSurfaceHost
        tool={activeToolObj}
        isNarrow={isNarrow}
        roomTheme={themeMeta.theme}
        pending={Boolean(activeToolObj?.surface?.surfaceId && pendingSurfaces[activeToolObj.surface.surfaceId])}
        nickname={nickname}
        petId={petId}
        previewMode={previewMode}
        onClose={() => {
          setActiveToolId(null);
          setStageSurfaceOverride(null);
        }}
        onOpenCustomFood={() => {
          setActiveToolId(null);
          setStageSurfaceOverride(null);
          sheets.openPanel("meal", petId);
        }}
        onAction={(action, payload) => void handleRoomAction(action, payload)}
      />

      <div className="rs-composer-wrap">
        {roomHome && roomHome.tools.length > 0 ? (
          <ToolTray
            tools={roomHome.tools}
            activeToolId={activeToolId}
            disabled={sending}
            onSelect={handleToolSelect}
          />
        ) : (
          <QuickChips chips={chips} />
        )}
        <form
          className="rs-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          {meal ? (
            <button type="button" className="rs-composer__icon" aria-label="사진 기록" onClick={() => void startPhoto()} disabled={!online}>
              <Icon name="camera" size={22} />
            </button>
          ) : null}
          <input
            className="rs-composer__input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onFocus={onInputFocus}
            onKeyDown={(e) => {
              // Korean IME: Enter that confirms a syllable must not submit (it would send a half word
              // or leave the last syllable behind in Safari).
              if (e.key === "Enter" && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
            }}
            placeholder={!online ? "연결되면 대화할 수 있어요" : pet ? `${pet.name}에게 말하기…` : "메시지 보내기…"}
            name="message"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={500}
            aria-label="메시지"
            disabled={!online}
          />
          <button type="submit" className="rs-composer__send" disabled={!input.trim() || sending || !online} aria-label="보내기">
            <Icon name="send" size={20} stroke={2.4} />
          </button>
        </form>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = "";
            void onPhoto(f);
          }}
        />
        <input
          ref={chatPhotoRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            e.target.value = "";
            void onChatPhoto(f);
          }}
        />
      </div>
    </div>
  );
}

/** Cards that fold when a newer card arrives (forms that still need input stay open). */
function cardKindOf(item: ChatItem, stagedSurfaceId?: string): "surface" | "weather" | "saju" | null {
  if (item.role !== "pet") return null;
  if (item.surface && item.surface.surfaceId !== stagedSurfaceId && hasVisibleSurfaceContent(item.surface)) return "surface";
  if (item.attachment?.kind === "weather") return "weather";
  if (item.attachment?.kind === "saju") return "saju";
  return null;
}

function foldLabel(item: ChatItem): string {
  if (item.surface) return surfaceSummary(item.surface);
  const a = item.attachment;
  if (a?.kind === "saju") return a.headline;
  if (a?.kind === "weather") return `${a.data.locationName} 날씨, ${CONDITION_LABEL[a.data.condition] ?? ""}`.trim();
  return "";
}
