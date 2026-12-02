"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiClientError,
  type RespecDesktopBridge,
  createPet,
  createPetTask,
  formatApiError,
  getUserMe,
  sendPetChat,
  togglePetDesktop,
  triggerProactiveGreeting,
} from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { TRAINING_ROUTINE_TITLES } from "@respec/dialogue-director";
import type {
  CompanionProfile,
  DialogueChip,
  PetCategory,
  PetTrack,
  ScheduleProfile,
  SpeciesId,
  TimePeriod,
  UserEvent,
} from "@/lib/types";
import type { TodaySummary, UserSummary } from "@/lib/users";
import type { VfxKind } from "@/scene/petBillboard";
import { useSseSync } from "./useSseSync";

export type PanelKey = "goal" | "life" | "evolution" | "shop" | "friends" | "chat";

export interface SpeechBubbleActionTarget {
  panel: PanelKey;
  label: string;
}

export interface SpeechBubbleState {
  petId: number;
  petName: string;
  text: string;
  factBadge: string | null;
  isThinking: boolean;
  isProactive: boolean;
  actionTarget?: SpeechBubbleActionTarget | null;
  chips?: DialogueChip[];
  seq: number;
}

/** Maps a verified dialogue intent + pet track to a readable drawer/report CTA and auto-open flag. */
export function resolveDialogueResultAction(
  intent: string,
  track: PetTrack
): { panel: PanelKey; label: string; autoOpen: boolean } | null {
  if (intent === "generate_reading" && track === "life") {
    return { panel: "life", label: "사주 리포트 보기", autoOpen: true };
  }
  if (intent === "adjust_plan" && track === "goal") {
    return { panel: "goal", label: "조정된 플랜 보기", autoOpen: true };
  }
  if ((intent === "add_task" || intent === "complete_task") && track === "goal") {
    return { panel: "goal", label: "오늘 할 일 보기", autoOpen: false };
  }
  if (intent === "save_reflection") {
    return { panel: "chat", label: "대화 기록 보기", autoOpen: false };
  }
  return null;
}

export interface SafetyModalState {
  open: boolean;
  kind: "crisis" | "eating_disorder";
  message: string;
}

export interface VfxTriggerEvent {
  petId: number;
  kind: VfxKind;
  seq: number;
}

export function shouldDisplayProactiveMessage(
  seenMessageId: number | null,
  incomingMessageId: number | null
): { show: boolean; nextSeenId: number | null } {
  if (incomingMessageId !== null && incomingMessageId === seenMessageId) {
    return { show: false, nextSeenId: seenMessageId };
  }
  return {
    show: true,
    nextSeenId: incomingMessageId ?? seenMessageId,
  };
}

export function shouldShowEmptyHubCta(opts: {
  visitingFriend: boolean;
  loading: boolean;
  hasUser: boolean;
  petCount: number;
}): boolean {
  return !opts.visitingFriend && !opts.loading && opts.hasUser && opts.petCount === 0;
}

export async function performDesktopToggle(opts: {
  nickname: string;
  petId: number;
  nextOnDesktop: boolean;
  persistDesktop: (
    nickname: string,
    petId: number,
    nextOnDesktop: boolean
  ) => Promise<unknown>;
  bridge?: Pick<RespecDesktopBridge, "popOutPet" | "recallPet">;
}): Promise<void> {
  await opts.persistDesktop(opts.nickname, opts.petId, opts.nextOnDesktop);
  if (opts.bridge) {
    if (opts.nextOnDesktop) {
      await opts.bridge.popOutPet(opts.nickname, opts.petId);
    } else {
      await opts.bridge.recallPet();
    }
  }
}

export function useGameState(nickname: string | null) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [pets, setPets] = useState<PetSummary[]>([]);
  const [todaySummary, setTodaySummary] = useState<TodaySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [sceneMode, setSceneMode] = useState<"hub" | "room">("hub");
  const [activePetId, setActivePetId] = useState<number | null>(null);
  const [activePanel, setActivePanel] = useState<PanelKey | null>(null);
  const [editMode, setEditMode] = useState(false);

  const [bubble, setBubble] = useState<SpeechBubbleState | null>(null);
  const [submittingChat, setSubmittingChat] = useState(false);
  const [safetyModal, setSafetyModal] = useState<SafetyModalState | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [vfxEvent, setVfxEvent] = useState<VfxTriggerEvent | null>(null);
  const [hasDesktopBridge, setHasDesktopBridge] = useState(false);
  const [panelRefreshSeq, setPanelRefreshSeq] = useState(0);

  const seqRef = useRef(1);
  const initialEmptyHandledRef = useRef(false);
  const lastProactiveMessageIdRef = useRef<number | null>(null);

  useEffect(() => {
    setHasDesktopBridge(
      typeof window !== "undefined" && Boolean(window.respecDesktop)
    );
  }, []);

  const triggerVfx = useCallback((petId: number, kind: VfxKind) => {
    seqRef.current += 1;
    setVfxEvent({ petId, kind, seq: seqRef.current });
  }, []);

  const showBubble = useCallback(
    (next: Omit<SpeechBubbleState, "seq">) => {
      seqRef.current += 1;
      setBubble({ ...next, seq: seqRef.current });
    },
    []
  );

  const dismissBubble = useCallback(() => {
    setBubble(null);
  }, []);

  const refresh = useCallback(
    async (silent = false) => {
      if (!nickname) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const res = await getUserMe(nickname);
        setUser(res.user);
        setPets(res.pets);
        setTodaySummary(res.todaySummary);
        setErrorBanner(null);

        setActivePetId((prev) => {
          if (prev !== null && res.pets.some((p) => p.id === prev)) {
            return prev;
          }
          if (
            res.user.activePetId !== null &&
            res.pets.some((p) => p.id === res.user.activePetId)
          ) {
            return res.user.activePetId;
          }
          return res.pets[0]?.id ?? null;
        });

        if (res.pets.length === 0 && !initialEmptyHandledRef.current) {
          initialEmptyHandledRef.current = true;
          setCreateModalOpen(true);
        }
      } catch (err) {
        setErrorBanner(formatApiError(err));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [nickname]
  );

  useEffect(() => {
    initialEmptyHandledRef.current = false;
    void refresh(false);
  }, [refresh]);

  const activePet = useMemo(
    () => pets.find((p) => p.id === activePetId) ?? pets[0] ?? null,
    [pets, activePetId]
  );

  const desktopActivePetId = useMemo(
    () => pets.find((p) => p.isOnDesktop)?.id ?? null,
    [pets]
  );

  const handleSseEvent = useCallback(
    (event: UserEvent) => {
      if (event.type === "proactive_message" && event.petId) {
        const content =
          typeof event.payload?.content === "string"
            ? event.payload.content
            : "";
        const incomingId =
          typeof event.payload?.messageId === "number"
            ? event.payload.messageId
            : null;
        if (content) {
          const decision = shouldDisplayProactiveMessage(
            lastProactiveMessageIdRef.current,
            incomingId
          );
          lastProactiveMessageIdRef.current = decision.nextSeenId;
          if (decision.show) {
            const targetPet = pets.find((p) => p.id === event.petId);
            showBubble({
              petId: event.petId,
              petName: targetPet?.name ?? "AI 펫",
              text: content,
              factBadge: null,
              isThinking: false,
              isProactive: true,
              actionTarget: { panel: "chat", label: "대화 기록" },
              chips: Array.isArray(event.payload?.chips)
                ? (event.payload.chips as DialogueChip[])
                : undefined,
            });
          }
        }
        setPanelRefreshSeq((n) => n + 1);
        void refresh(true);
        return;
      }

      if (event.type === "pet_evolved" && event.petId) {
        triggerVfx(event.petId, "evolve");
      } else if (event.type === "task_completed" && event.petId) {
        triggerVfx(event.petId, "celebrate");
      }

      if (
        event.type === "task_completed" ||
        event.type === "pet_evolved" ||
        event.type === "pet_updated" ||
        event.type === "room_updated" ||
        event.type === "desktop_toggled"
      ) {
        if (event.type === "task_completed" || event.type === "pet_updated") {
          setPanelRefreshSeq((n) => n + 1);
        }
        void refresh(true);
      }
    },
    [pets, refresh, showBubble, triggerVfx]
  );

  const { connected: sseConnected } = useSseSync(nickname, handleSseEvent);

  const enterHub = useCallback(() => {
    setSceneMode("hub");
    setEditMode(false);
  }, []);

  const enterPetRoom = useCallback((petId: number) => {
    setActivePetId(petId);
    setSceneMode("room");
  }, []);

  const selectPet = useCallback(
    (petId: number) => {
      setActivePetId(petId);
      if (sceneMode === "hub") {
        setSceneMode("room");
      }
    },
    [sceneMode]
  );

  const sendChat = useCallback(
    async (
      rawMessage: string,
      opts?: { intentHint?: string; photo?: File | null; verifyCare?: boolean }
    ) => {
      if (!nickname || !activePet) return false;
      const message = rawMessage.trim();
      if (!message && !opts?.photo) return false;

      setSubmittingChat(true);
      setErrorBanner(null);
      showBubble({
        petId: activePet.id,
        petName: activePet.name,
        text: "",
        factBadge: null,
        isThinking: true,
        isProactive: false,
      });

      try {
        const res = await sendPetChat(nickname, activePet.id, message, {
          intentHint: opts?.intentHint,
          photo: opts?.photo,
          verifyCare: opts?.verifyCare,
        });
        if (res.safetyBlocked) {
          dismissBubble();
          setSafetyModal({
            open: true,
            kind: res.safetyKind ?? "crisis",
            message: res.reply,
          });
          return true;
        }

        const resultAction = resolveDialogueResultAction(
          res.intent,
          activePet.track
        );

        showBubble({
          petId: activePet.id,
          petName: activePet.name,
          text: res.reply,
          factBadge: res.factBadge,
          isThinking: false,
          isProactive: false,
          chips: res.chips,
          actionTarget: resultAction
            ? { panel: resultAction.panel, label: resultAction.label }
            : null,
        });

        setPanelRefreshSeq((n) => n + 1);
        if (resultAction?.autoOpen) {
          setActivePanel(resultAction.panel);
        }

        if (res.intent === "complete_task" || res.factBadge) {
          triggerVfx(activePet.id, "celebrate");
        }

        void refresh(true);
        return true;
      } catch (err) {
        dismissBubble();
        setErrorBanner(formatApiError(err));
        return false;
      } finally {
        setSubmittingChat(false);
      }
    },
    [nickname, activePet, dismissBubble, refresh, showBubble, triggerVfx]
  );

  const triggerProactive = useCallback(
    async (period: TimePeriod) => {
      if (!nickname || !activePet) return;

      setErrorBanner(null);
      showBubble({
        petId: activePet.id,
        petName: activePet.name,
        text: "",
        factBadge: null,
        isThinking: true,
        isProactive: true,
      });

      try {
        const res = await triggerProactiveGreeting(nickname, activePet.id, {
          period,
          force: true,
        });
        if (res.reply) {
          const incomingId =
            typeof res.message?.id === "number" ? res.message.id : null;
          const decision = shouldDisplayProactiveMessage(
            lastProactiveMessageIdRef.current,
            incomingId
          );
          lastProactiveMessageIdRef.current = decision.nextSeenId;
          if (decision.show) {
            showBubble({
              petId: activePet.id,
              petName: activePet.name,
              text: res.reply,
              factBadge: null,
              isThinking: false,
              isProactive: true,
              actionTarget: { panel: "chat", label: "대화 기록" },
              chips: res.ambient?.chips,
            });
          }
          setPanelRefreshSeq((n) => n + 1);
        } else {
          dismissBubble();
        }
        void refresh(true);
      } catch (err) {
        dismissBubble();
        setErrorBanner(formatApiError(err));
      }
    },
    [nickname, activePet, dismissBubble, refresh, showBubble]
  );

  const adoptPet = useCallback(
    async (input: {
      track: PetTrack;
      category: PetCategory;
      name: string;
      species: SpeciesId;
      goalTitle?: string;
      companion?: CompanionProfile;
      schedule?: ScheduleProfile;
    }) => {
      if (!nickname) return null;
      try {
        const res = await createPet(nickname, input);
        await refresh(true);
        setActivePetId(res.pet.id);
        setSceneMode("room");
        setCreateModalOpen(false);
        showBubble({
          petId: res.pet.id,
          petName: res.pet.name,
          text: `안녕! 난 ${res.pet.name}이야. 오늘부터 함께 한 걸음씩 나아가자!`,
          factBadge: "새 가족 입양",
          isThinking: false,
          isProactive: false,
        });
        return res.pet;
      } catch (err) {
        if (
          err instanceof ApiClientError &&
          err.safetyBlocked &&
          (err.safetyKind === "crisis" || err.safetyKind === "eating_disorder")
        ) {
          setSafetyModal({
            open: true,
            kind: err.safetyKind,
            message: err.safetyMessage ?? formatApiError(err),
          });
        }
        throw err;
      }
    },
    [nickname, refresh, showBubble]
  );

  const toggleDesktop = useCallback(
    async (petId: number) => {
      if (!nickname) return;
      const target = pets.find((p) => p.id === petId);
      if (!target) return;

      const nextOnDesktop = !target.isOnDesktop;
      try {
        await performDesktopToggle({
          nickname,
          petId,
          nextOnDesktop,
          persistDesktop: togglePetDesktop,
          bridge:
            typeof window !== "undefined" ? window.respecDesktop : undefined,
        });
        await refresh(true);
      } catch (err) {
        setErrorBanner(formatApiError(err));
      }
    },
    [nickname, pets, refresh]
  );

  const selectBubbleChip = useCallback(
    async (chip: DialogueChip) => {
      if (!nickname || !activePet) return;
      if (chip.actionType === "focus_input") {
        dismissBubble();
        return;
      }
      if (chip.actionType === "propose_training_routine") {
        const trainingId = String(chip.payload?.trainingId ?? "");
        const customTitle =
          typeof chip.payload?.routineTitle === "string" &&
          chip.payload.routineTitle.trim().length > 0
            ? chip.payload.routineTitle.trim()
            : null;
        const title =
          customTitle ?? TRAINING_ROUTINE_TITLES[trainingId] ?? chip.label;
        try {
          await createPetTask(nickname, activePet.id, { title, difficulty: 1 });
          showBubble({
            petId: activePet.id,
            petName: activePet.name,
            text: "좋아, 루틴에 넣어 뒀어. 해내면 같이 기뻐할게!",
            factBadge: `루틴 추가: ${title}`,
            isThinking: false,
            isProactive: false,
            actionTarget: { panel: "goal", label: "루틴 보기" },
          });
          setPanelRefreshSeq((n) => n + 1);
          void refresh(true);
        } catch (err) {
          dismissBubble();
          setErrorBanner(formatApiError(err));
        }
        return;
      }
      await sendChat(chip.label, { intentHint: chip.intentId });
    },
    [nickname, activePet, dismissBubble, refresh, sendChat, showBubble]
  );

  const clearErrorBanner = useCallback(() => setErrorBanner(null), []);
  const closeSafetyModal = useCallback(() => setSafetyModal(null), []);

  return {
    user,
    pets,
    todaySummary,
    loading,
    errorBanner,
    clearErrorBanner,
    setErrorBanner,
    sceneMode,
    setSceneMode,
    activePetId,
    setActivePetId,
    activePet,
    activePanel,
    setActivePanel,
    editMode,
    setEditMode,
    bubble,
    showBubble,
    dismissBubble,
    submittingChat,
    safetyModal,
    closeSafetyModal,
    createModalOpen,
    setCreateModalOpen,
    vfxEvent,
    triggerVfx,
    hasDesktopBridge,
    desktopActivePetId,
    sseConnected,
    panelRefreshSeq,
    refresh,
    enterHub,
    enterPetRoom,
    selectPet,
    sendChat,
    selectBubbleChip,
    triggerProactive,
    adoptPet,
    toggleDesktop,
  };
}
