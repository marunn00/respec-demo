"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ApiClientError,
  addMealWater,
  createLifeReading,
  formatApiError,
  getMealToday,
  getPetChat,
  recognizeMeal,
  saveMealLog,
  sendPetChat,
  type MealDraftDto,
} from "@/lib/apiClient";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { haptic } from "@/components/shell/haptics";
import { Icon } from "@/components/shell/Icon";
import { SkeletonRow } from "@/components/shell/Skeleton";
import { useVillage } from "@/components/home/VillageProvider";
import { isMealCategory, isSajuCategory, kstHour } from "@/components/home/homeModel";
import { useLifeState } from "@/hooks/useLifeState";
import {
  annotateReason,
  appendDialogueResult,
  isGroupEnd,
  itemsFromHistory,
  userItem,
  type ChatItem,
} from "./chatModel";
import { MessageBubble, TypingBubble } from "./MessageBubble";
import { SajuCard } from "./SajuCard";
import { guessSlot, MealDraftCard, SLOT_LABEL_KO, type MealDraftSubmit } from "./MealDraftCard";
import { QuickChips, type QuickChip } from "./QuickChips";

export function ChatThread({
  petId,
  autoCamera = false,
  onAutoCameraUsed,
}: {
  petId: number;
  autoCamera?: boolean;
  onAutoCameraUsed?: () => void;
}) {
  const router = useRouter();
  const session = useSession();
  const { nickname, pets, threadSeq, markRead, setActiveThread, refresh, now } = session;
  const pet = pets.find((p) => p.id === petId) ?? null;
  const life = useLifeState(petId);
  const sheets = useSheets();
  const toast = useToast();
  const village = useVillage();
  const [items, setItems] = useState<ChatItem[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [sending, setSending] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({});
  const [mealPrefs, setMealPrefs] = useState<{ showKcal: boolean; needsSetup: boolean } | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const photos = useRef<Record<string, File>>({});
  const stickToBottom = useRef(true);

  const meal = pet ? isMealCategory(pet.category) : false;
  const saju = pet ? isSajuCategory(pet.category) : false;

  const load = useCallback(async () => {
    if (!nickname) return;
    try {
      const res = await getPetChat(nickname, petId);
      setItems((prev) => {
        const local = prev.filter((it) => it.attachment && !it.id);
        const merged = [...itemsFromHistory(res.messages)];
        // keep client-only cards (saju / meal drafts) in time order
        for (const l of local) {
          const idx = merged.findIndex((m) => m.createdAt > l.createdAt);
          if (idx < 0) merged.push(l);
          else merged.splice(idx, 0, l);
        }
        return merged;
      });
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setLoaded(true);
    }
  }, [nickname, petId, toast]);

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

  useEffect(() => {
    if (!meal || !nickname) return;
    getMealToday(nickname, petId)
      .then((r) =>
        setMealPrefs(
          r.today.needsSetup
            ? { showKcal: false, needsSetup: true }
            : { showKcal: r.today.profile.showKcal, needsSetup: false }
        )
      )
      .catch(() => setMealPrefs({ showKcal: false, needsSetup: false }));
  }, [meal, nickname, petId]);

  useEffect(() => {
    if (autoCamera && meal && loaded) {
      fileRef.current?.click();
      onAutoCameraUsed?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCamera, meal, loaded]);

  const shown = useMemo(() => annotateReason(items, life?.lastAction), [items, life?.lastAction]);

  // Keep pinned to the bottom unless the user scrolled up.
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [shown.length, sending, busyLabel, loaded]);

  const onScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const pushPet = (text: string, extra: Partial<ChatItem> = {}) => {
    const t = new Date();
    setItems((prev) => [
      ...prev,
      { key: `l${t.getTime()}-${prev.length}`, role: "pet", text, createdAt: t.toISOString(), isProactive: false, ...extra },
    ]);
  };

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || !nickname || sending) return;
    stickToBottom.current = true;
    setInput("");
    haptic("tap");
    setItems((prev) => [...prev, userItem(text)]);
    setSending(true);
    try {
      const res = await sendPetChat(nickname, petId, text);
      setItems((prev) => appendDialogueResult(prev, res));
      if (res.mealDraft && res.mealDraft.items?.length) haptic("tap");
      void session.refreshInbox();
    } catch (err) {
      if (err instanceof ApiClientError && err.safetyBlocked) {
        setItems((prev) => [
          ...prev.map((it) => ({ ...it, pending: false })),
          {
            key: `s${Date.now()}`,
            role: "pet",
            text: err.safetyMessage ?? "지금 많이 힘들다면 혼자 견디지 말고 109(자살예방상담) 또는 1388에 연락해 줘.",
            createdAt: new Date().toISOString(),
            isProactive: false,
          },
        ]);
      } else {
        setItems((prev) => prev.map((it) => ({ ...it, pending: false })));
        toast.show(formatApiError(err), "error");
      }
    } finally {
      setSending(false);
    }
  };

  const askSaju = async () => {
    if (!nickname || busyLabel) return;
    setBusyLabel("오늘 기운 보는 중");
    try {
      const out = await createLifeReading(nickname, petId, { kind: "saju" });
      haptic("success");
      pushPet(out.report?.headline || out.reading.summaryText, {
        attachment: {
          kind: "saju",
          headline: out.report?.headline ?? "",
          summary: out.reading.summaryText,
          fortune: out.dailyFortune,
          rewarded: out.rewarded,
        },
        factBadge: out.rewarded && out.rewardPoints ? `+${out.rewardPoints} 포인트` : null,
      });
      village.playReaction(petId, "happy");
      void refresh();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "birthdate_required_for_saju") {
        pushPet("생일을 알려 주면 오늘 기운을 볼 수 있어. 나 탭에서 생일을 적어 줘.");
      } else {
        toast.show(formatApiError(err), "error");
      }
    } finally {
      setBusyLabel(null);
    }
  };

  const onPhoto = async (file: File | null) => {
    if (!file || !nickname) return;
    stickToBottom.current = true;
    setBusyLabel("사진 보는 중");
    try {
      const res = await recognizeMeal(nickname, petId, "", file);
      if (res.safetyBlocked) {
        pushPet(res.message ?? "지금은 기록보다 네 마음이 먼저야.");
        return;
      }
      const draft = res.draft;
      if (!draft || draft.items.length === 0) {
        pushPet("사진에서 음식을 잘 못 찾았어. 뭐 먹었는지 말로 알려 줄래?");
        return;
      }
      const key = `p${Date.now()}`;
      photos.current[key] = file;
      setItems((prev) => [
        ...prev,
        {
          key,
          role: "pet",
          text: `${draft.items.map((i) => i.name).join(", ")} 맞아?`,
          createdAt: new Date().toISOString(),
          isProactive: false,
          attachment: { kind: "meal_draft", draft },
        },
      ]);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusyLabel(null);
    }
  };

  const saveDraft = async (key: string, submit: MealDraftSubmit) => {
    if (!nickname) return;
    try {
      const res = await saveMealLog(nickname, petId, { slot: submit.slot, items: submit.items }, photos.current[key] ?? null);
      setSavedKeys((prev) => ({ ...prev, [key]: true }));
      haptic("success");
      village.playReaction(petId, "eat");
      const reward = res.result.reward;
      toast.show(
        reward?.rewardPoints ? `${SLOT_LABEL_KO[submit.slot]} 기록 완료 · +${reward.rewardPoints} 포인트` : `${SLOT_LABEL_KO[submit.slot]} 기록 완료`,
        "success"
      );
      void refresh();
      void session.refreshLife(petId);
    } catch (err) {
      toast.show(formatApiError(err), "error");
      throw err;
    }
  };

  const drinkWater = async () => {
    if (!nickname || busyLabel) return;
    try {
      const res = await addMealWater(nickname, petId);
      void res;
      haptic("success");
      village.playReaction(petId, "drink");
      pushPet("물 한 잔 기록했어. 꿀꺽!");
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  };

  const chips: QuickChip[] = [];
  if (meal) {
    chips.push({ key: "photo", label: "사진으로 기록", icon: "camera", onClick: () => fileRef.current?.click(), disabled: Boolean(busyLabel) });
    chips.push({ key: "water", label: "물 한 잔", icon: "water", onClick: () => void drinkWater() });
    chips.push({ key: "records", label: "오늘 식단", icon: "records", onClick: () => router.push(`/records?pet=${petId}`) });
  }
  if (saju) {
    chips.push({ key: "saju", label: "오늘 사주", icon: "sparkle", onClick: () => void askSaju(), disabled: Boolean(busyLabel) });
    chips.push({ key: "compat", label: "궁합", icon: "heart", onClick: () => sheets.openPanel("life", petId) });
  }
  if (!meal && !saju) {
    chips.push({ key: "goal", label: "오늘 할 일", icon: "list", onClick: () => sheets.openPanel("goal", petId) });
  }

  const defaultSlot = guessSlot(kstHour(now));

  return (
    <div className="rs-thread">
      <div className="rs-thread__list" ref={listRef} onScroll={onScroll}>
        {!loaded ? (
          <div className="rs-thread__skeleton">
            <SkeletonRow />
            <SkeletonRow />
          </div>
        ) : shown.length === 0 ? (
          <div className="rs-thread__empty">
            <p className="rs-pixel">{pet ? `${pet.name}: 안녕! 오늘 어땠어?` : "안녕!"}</p>
            <span>먼저 인사를 건네 보세요. 지난 대화는 펫이 기억해요.</span>
          </div>
        ) : (
          shown.map((item, i) => (
            <MessageBubble key={item.key} item={item} pet={pet} groupEnd={isGroupEnd(shown, i) || Boolean(item.attachment)}>
              {item.attachment?.kind === "meal_draft" ? (
                <MealDraftCard
                  draft={item.attachment.draft}
                  defaultSlot={defaultSlot}
                  showKcal={mealPrefs?.showKcal ?? false}
                  hasPhoto={Boolean(photos.current[item.key])}
                  saved={savedKeys[item.key]}
                  onSave={(submit) => saveDraft(item.key, submit)}
                  onEdit={() => sheets.openPanel("meal", petId, { draft: item.attachment?.kind === "meal_draft" ? (item.attachment.draft as MealDraftDto) : null })}
                />
              ) : null}
              {item.attachment?.kind === "saju" ? (
                <SajuCard headline={item.attachment.headline} summary={item.attachment.summary} fortune={item.attachment.fortune} />
              ) : null}
            </MessageBubble>
          ))
        )}
        {sending ? <TypingBubble pet={pet} /> : null}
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

      <div className="rs-composer-wrap">
        <QuickChips chips={chips} />
        <form
          className="rs-composer"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          {meal ? (
            <button type="button" className="rs-composer__icon" aria-label="사진으로 기록" onClick={() => fileRef.current?.click()}>
              <Icon name="camera" size={22} />
            </button>
          ) : null}
          <input
            className="rs-composer__input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={pet ? `${pet.name}에게 메시지 보내기` : "메시지 보내기"}
            enterKeyHint="send"
            maxLength={500}
            aria-label="메시지"
          />
          <button type="submit" className="rs-composer__send" disabled={!input.trim() || sending} aria-label="보내기">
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
      </div>
    </div>
  );
}
