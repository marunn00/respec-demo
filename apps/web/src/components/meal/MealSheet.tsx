"use client";

import React, { startTransition, useCallback, useEffect, useRef, useState } from "react";
import {
  addMealFood,
  addMealWater,
  addMealWeight,
  applyMealWeeklyAdjust,
  deleteMealLog,
  formatApiError,
  getMealToday,
  getMealWeekly,
  getMealWeight,
  recognizeMeal,
  removeMealWater,
  saveMealLog,
  saveMealProfile,
  searchMealFoods,
  suggestMeal,
  type CustomFoodFormDto,
  type FoodNutritionDto,
  type MealDraftDto,
  type MealFoodDto,
  type MealProfileDto,
  type MealSlotKey,
  type MealTodayDto,
  type WeightSummaryDto,
} from "@/lib/apiClient";
import type { SafetyModalState } from "@/hooks/useGameState";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { Skeleton, LoadingLine } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { useVillage } from "@/components/home/VillageProvider";
import { markEngaged } from "@/lib/pwa/installPrompt";
import { isMealCategory } from "@/components/home/homeModel";
import { SafetyModal } from "@/components/modals/SafetyModal";
import { TokenNutrientRadar, TokenWeightChart, WeeklyMealBars } from "./MealCharts";
import {
  MEAL_PORTIONS,
  MEAL_SLOTS,
  MEAL_SLOT_LABEL,
  MEAL_STATUS_COPY,
  guessSlotNow,
  prepareMealPhoto,
  sanitizeVisionMessage,
  scaleNutrition,
  toDraftItems,
  unmatchedFoodNote,
  visibleMealTabs,
  type MealDraftItem,
  type MealTab,
} from "./mealModel";
import styles from "./mealSheet.module.css";

export function MealSheet({
  open,
  petId,
  draft,
  onClose,
}: {
  open: boolean;
  petId: number | null;
  draft: MealDraftDto | null;
  onClose: () => void;
}) {
  const { nickname, pets, now, refresh, refreshLife } = useSession();
  const village = useVillage();
  const toast = useToast();
  const pet = pets.find((p) => p.id === petId) ?? pets.find((p) => isMealCategory(p.category)) ?? null;

  const [today, setToday] = useState<MealTodayDto | null>(null);
  const [tab, setTab] = useState<MealTab>("today");
  const [busy, setBusy] = useState<string | null>(null);
  const [lineInput, setLineInput] = useState("");
  const [editing, setEditing] = useState<{ slot: MealSlotKey; items: MealDraftItem[]; unmatched: string[] } | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<MealFoodDto[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [registering, setRegistering] = useState<string | null>(null);
  const [recognizeNote, setRecognizeNote] = useState<string | null>(null);
  const [place, setPlace] = useState<"any" | "store" | "restaurant" | "home">("any");
  const [weight, setWeight] = useState<WeightSummaryDto | null>(null);
  const [weightInput, setWeightInput] = useState("");
  const [weekly, setWeekly] = useState<{ message: string; goal: string; finding: string } | null>(null);
  const [suggestion, setSuggestion] = useState<{ names: string[]; reason: string; angle: "taste" | "nutrition" }[] | null>(
    null
  );
  const [careDismissed, setCareDismissed] = useState(false);
  const [safety, setSafety] = useState<SafetyModalState | null>(null);

  const cameraRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);
  const editPhotoRef = useRef<HTMLInputElement | null>(null);

  const resolvedPetId = pet?.id ?? null;
  const isMeal = Boolean(pet && isMealCategory(pet.category));

  const load = useCallback(async () => {
    if (!nickname || !resolvedPetId || !isMeal) return;
    try {
      const res = await getMealToday(nickname, resolvedPetId);
      setToday(res.today);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  }, [nickname, resolvedPetId, isMeal, toast]);

  useEffect(() => {
    if (!open) return;
    setToday(null);
    setTab("today");
    setWeight(null);
    setWeekly(null);
    setSuggestion(null);
  }, [open, resolvedPetId]);

  useEffect(() => {
    if (!open || !resolvedPetId || !isMeal) return;
    void load();
  }, [open, resolvedPetId, isMeal, load]);

  // The draft this sheet was opened with (from a chat card). Saving it here marks that card as saved.
  const originDraft = useRef<MealDraftDto | null>(null);
  useEffect(() => {
    if (!open) originDraft.current = null;
    if (!open || !draft) return;
    originDraft.current = draft;
    setEditing({
      slot: draft.slot ?? guessSlotNow(now),
      items: toDraftItems(draft.items),
      unmatched: draft.unmatched,
    });
    setRecognizeNote(draft.unmatched.length ? unmatchedFoodNote(draft.unmatched) : null);
    setTab("today");
  }, [open, draft, now]);

  const loadWeight = useCallback(async () => {
    if (!nickname || !pet) return;
    try {
      setWeight(await getMealWeight(nickname, pet.id));
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  }, [nickname, pet, toast]);

  const loadWeekly = useCallback(async () => {
    if (!nickname || !pet) return;
    setBusy("weekly");
    try {
      const res = await getMealWeekly(nickname, pet.id);
      setWeekly({
        message: res.weekly.message,
        goal: res.weekly.finding.goal,
        finding: res.weekly.finding.finding,
      });
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  }, [nickname, pet, toast]);

  const handlePhotoFile = async (f: File | null) => {
    if (!f || !nickname || !pet) return;
    const prepared = await prepareMealPhoto(f);
    if (!prepared) {
      setEditing((cur) => cur ?? { slot: guessSlotNow(now), items: [], unmatched: [] });
      setRecognizeNote(
        /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)
          ? "이 사진 형식은 바로 열기 어려워요. JPG 또는 PNG 사진으로 올려 주세요."
          : "사진을 열지 못했어요. JPG 또는 PNG 사진으로 다시 시도해 주세요."
      );
      return;
    }
    void recognize(prepared);
  };

  const recognize = async (withPhoto?: File | null) => {
    if (!nickname || !pet) return;
    const text = lineInput.trim();
    if (!text && !withPhoto) return;
    setBusy(withPhoto ? "photo" : "recognize");
    try {
      const res = await recognizeMeal(nickname, pet.id, text, withPhoto);
      if (withPhoto) setPhoto(withPhoto);
      if (withPhoto && !res.safetyBlocked && res.draft?.visionSource === "none") {
        setRecognizeNote(sanitizeVisionMessage(res.draft.visionError));
        setEditing({ slot: res.draft.slot ?? guessSlotNow(now), items: [], unmatched: [] });
        return;
      }
      if (res.safetyBlocked) {
        setSafety({ open: true, kind: res.safetyKind ?? "eating_disorder", message: res.message ?? "" });
        return;
      }
      const unmatched = res.draft?.unmatched ?? [];
      setRecognizeNote(
        unmatched.length
          ? unmatchedFoodNote(unmatched)
          : !res.draft || res.draft.items.length === 0
            ? sanitizeVisionMessage(null)
            : null
      );
      setEditing({
        slot: res.draft?.slot ?? guessSlotNow(now),
        items: res.draft ? toDraftItems(res.draft.items) : [],
        unmatched,
      });
      setLineInput("");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const saveDraft = async () => {
    if (!nickname || !pet || !editing || editing.items.length === 0) return;
    setBusy("save");
    try {
      const res = await saveMealLog(
        nickname,
        pet.id,
        { slot: editing.slot, items: editing.items.map((i) => ({ code: i.code, portion: i.portion, sure: i.sure })) },
        photo
      );
      const reward = res.result.reward;
      village.playReaction(pet.id, "eat");
      toast.show(
        reward ? `${MEAL_SLOT_LABEL[editing.slot]} 기록했어요 · +${reward.rewardPoints}P` : `${MEAL_SLOT_LABEL[editing.slot]} 기록했어요`,
        "success"
      );
      markEngaged();
      const origin = originDraft.current;
      originDraft.current = null;
      window.dispatchEvent(
        new CustomEvent("respec:meal-saved", {
          detail: { petId: pet.id, draft: origin, slot: editing.slot, names: editing.items.map((i) => i.name) },
        })
      );
      setEditing(null);
      setPhoto(null);
      setExpanded(null);
      setRecognizeNote(null);
      await Promise.all([load(), refresh(), refreshLife(pet.id)]);
      // opened from a chat card: go back to the chat, where that card now reads "기록 완료"
      if (origin) onClose();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const doSearch = async (q: string) => {
    setFoodQuery(q);
    if (!q.trim() || !nickname || !pet) {
      setFoodResults([]);
      return;
    }
    try {
      const res = await searchMealFoods(nickname, pet.id, q);
      setFoodResults(res.foods);
    } catch {
      setFoodResults([]);
    }
  };

  const registerFood = async (form: CustomFoodFormDto) => {
    if (!nickname || !pet || !editing) return;
    setBusy("register");
    try {
      const res = await addMealFood(nickname, pet.id, form);
      const f = res.food;
      setEditing({
        ...editing,
        items: editing.items.some((i) => i.code === f.code)
          ? editing.items
          : [...editing.items, { code: f.code, name: f.name, portion: 1, sure: true, per1: f.per1, custom: true }],
        unmatched: editing.unmatched.filter((u) => u !== registering),
      });
      const left = editing.unmatched.filter((u) => u !== registering);
      setRecognizeNote(left.length ? unmatchedFoodNote(left) : null);
      setRegistering(null);
      setFoodQuery("");
      setFoodResults([]);
      toast.show(`${josa(f.name, "을/를")} 내 음식에 추가했어요`, "success");
    } catch (err) {
      setRecognizeNote(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const tapWater = async (ml: number) => {
    if (!nickname || !pet) return;
    setBusy("water");
    try {
      const res = await addMealWater(nickname, pet.id, ml);
      village.playReaction(pet.id, "drink");
      toast.show(res.reward ? `물 목표 달성! · +${res.reward.rewardPoints}P` : `물 ${ml}mL 기록했어요`, "success");
      await Promise.all([load(), refresh(), refreshLife(pet.id)]);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const loadSuggest = async () => {
    if (!nickname || !pet) return;
    setBusy("suggest");
    try {
      const res = await suggestMeal(nickname, pet.id, place);
      setSuggestion(res.suggestion.picks.map((p) => ({ names: p.names, reason: p.reason, angle: p.angle })));
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const renderBody = () => {
    if (!pet || !isMealCategory(pet.category)) {
      return (
        <div className={styles.card}>
          <p className={styles.mutedNote}>식단 펫을 데려오면 끼니와 물 기록을 한곳에서 볼 수 있어요.</p>
        </div>
      );
    }
    if (!today) {
      return (
        <div className={styles.sheet}>
          <LoadingLine text="오늘 끼니를 불러오는 중이에요" />
          <Skeleton height={48} radius={16} />
          <Skeleton height={160} radius={22} />
          <Skeleton height={180} radius={22} />
        </div>
      );
    }
    if (today.needsSetup) {
      return (
        <MealSetupView
          nickname={nickname ?? ""}
          petId={pet.id}
          minor={today.minor}
          onSaved={(nextToday) => {
            setToday(nextToday);
            void refresh();
          }}
          onError={(msg) => toast.show(msg, "error")}
        />
      );
    }

    const t = today;
    const showKcal = t.profile.showKcal;
    const kcalPct =
      showKcal && t.totals.kcal !== null && t.targets.max ? Math.min(100, (t.totals.kcal / t.targets.max) * 100) : 0;
    const waterPct = Math.min(100, (t.water.ml / Math.max(1, t.water.goalMl)) * 100);
    const cups = (ml: number) => Math.round((ml / Math.max(1, t.profile.cupMl)) * 10) / 10;
    const tabs = visibleMealTabs(t.minor);

    return (
      <div className={styles.sheet}>
        {t.concern && !careDismissed ? (
          <div className={styles.concernCard} role="status">
            <p>요즘 식사가 많이 줄었거나 지친 날이 이어진 것 같아요. 무리하지 말고 가까운 사람이나 청소년상담 1388(24시간)과 이야기해 볼 수도 있어요.</p>
            <div className={styles.actionsRow}>
              <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => setCareDismissed(true)}>
                괜찮아요
              </button>
            </div>
          </div>
        ) : null}

        <div className={styles.tabs} role="tablist" aria-label="식단 탭">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`${styles.tabBtn} ${tab === item.id ? styles.tabBtnActive : ""}`}
              onClick={() => {
                startTransition(() => setTab(item.id));
                if (item.id === "weight") void loadWeight();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === "today" ? (
          <>
            {editing ? (
              <div className={`${styles.card} ${styles.cardHighlight}`}>
                <div className={styles.cardHeader}>
                  <span className={styles.eyebrow}>확인하고 저장</span>
                  <span className={styles.mutedNote}>영양 정보는 자동으로 계산돼요</span>
                </div>
                <div className={styles.chips} role="radiogroup" aria-label="끼니 선택">
                  {MEAL_SLOTS.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      role="radio"
                      aria-checked={editing.slot === s.id}
                      className={`${styles.chip} ${styles.chipCompact} ${editing.slot === s.id ? styles.chipActive : ""}`}
                      onClick={() => setEditing({ ...editing, slot: s.id })}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                {editing.items.map((it, idx) => {
                  const n = scaleNutrition(it.per1, it.portion);
                  const key = `edit-${it.code}-${idx}`;
                  return (
                    <div key={key} className={styles.logItem}>
                      <div className={styles.foodRow}>
                        <button
                          type="button"
                          className={styles.foodToggle}
                          aria-expanded={expanded === key}
                          onClick={() => setExpanded(expanded === key ? null : key)}
                        >
                          <Icon name={expanded === key ? "chevron" : "chevron"} size={14} />
                          <span>
                            {it.name}
                            {it.custom ? " · 내 음식" : ""}
                            {showKcal && n ? ` · ${n.kcal}kcal` : ""}
                            {!it.sure ? " (확인 필요)" : ""}
                          </span>
                        </button>
                        <div className={styles.chips}>
                          {MEAL_PORTIONS.map((p) => (
                            <button
                              key={p}
                              type="button"
                              className={`${styles.chip} ${styles.chipCompact} ${it.portion === p ? styles.chipActive : ""}`}
                              onClick={() => {
                                const items = [...editing.items];
                                items[idx] = { ...it, portion: p, sure: true };
                                setEditing({ ...editing, items });
                              }}
                            >
                              {p === 0.5 ? "½" : p === 1.5 ? "1½" : p}
                            </button>
                          ))}
                          <button
                            type="button"
                            className={styles.iconBtn44}
                            aria-label={`${it.name} 빼기`}
                            onClick={() => setEditing({ ...editing, items: editing.items.filter((_, i) => i !== idx) })}
                          >
                            <Icon name="close" size={16} />
                          </button>
                        </div>
                      </div>
                      {expanded === key && n ? <NutritionGrid n={n} showKcal={showKcal} /> : null}
                    </div>
                  );
                })}

                {showKcal && editing.items.some((i) => i.per1) ? (
                  <p className={styles.mutedNote} style={{ textAlign: "right" }}>
                    이번 끼니 약 {editing.items.reduce((a, i) => a + (scaleNutrition(i.per1, i.portion)?.kcal ?? 0), 0)}kcal
                  </p>
                ) : null}

                {editing.unmatched.length ? (
                  <div className={styles.chips}>
                    {editing.unmatched.map((u) => (
                      <button
                        key={u}
                        type="button"
                        className={`${styles.chip} ${registering === u ? styles.chipActive : ""}`}
                        onClick={() => setRegistering(registering === u ? null : u)}
                      >
                        <Icon name="pencil" size={14} /> {u} 직접 입력
                      </button>
                    ))}
                  </div>
                ) : null}

                {registering !== null ? (
                  <CustomFoodCard
                    key={registering}
                    initialName={registering}
                    busy={busy === "register"}
                    onCancel={() => setRegistering(null)}
                    onSubmit={(f) => void registerFood(f)}
                  />
                ) : null}

                {recognizeNote ? <p className={styles.errorNote} role="status">{recognizeNote}</p> : null}

                <input
                  className={styles.input}
                  placeholder="음식 검색해서 추가 (예: 김밥)"
                  value={foodQuery}
                  onChange={(e) => void doSearch(e.target.value)}
                  aria-label="음식 검색"
                />
                {foodResults.length ? (
                  <div className={styles.chips}>
                    {foodResults.map((f) => (
                      <button
                        key={f.code}
                        type="button"
                        className={styles.chip}
                        onClick={() => {
                          if (!editing.items.some((i) => i.code === f.code)) {
                            setEditing({
                              ...editing,
                              items: [...editing.items, { code: f.code, name: f.name, portion: 1, sure: true, per1: f.per1, custom: f.custom }],
                            });
                          }
                          setFoodQuery("");
                          setFoodResults([]);
                        }}
                      >
                        + {f.name}
                        {showKcal ? ` ${f.per1.kcal}kcal` : ""}
                      </button>
                    ))}
                  </div>
                ) : null}

                {foodQuery.trim() && !foodResults.some((f) => f.name === foodQuery.trim()) ? (
                  <button
                    type="button"
                    className="rs-btn rs-btn--soft rs-btn--sm"
                    onClick={() => setRegistering(foodQuery.trim())}
                  >
                    <Icon name="pencil" size={16} /> &quot;{foodQuery.trim()}&quot; 직접 입력하기
                  </button>
                ) : null}

                <button
                  type="button"
                  className={styles.photoAttach}
                  onClick={() => editPhotoRef.current?.click()}
                >
                  <Icon name="camera" size={16} />
                  <span>{photo ? `사진 붙임 · ${photo.name}` : "사진을 붙이면 보상 1.5배"}</span>
                </button>
                <input
                  ref={editPhotoRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
                {/* the sheet's main action: full width, thumb-height (audit P1) */}
                <div className={styles.saveBar}>
                  <button
                    type="button"
                    className="rs-btn rs-btn--ghost"
                    onClick={() => {
                      setEditing(null);
                      setPhoto(null);
                      setRecognizeNote(null);
                      setRegistering(null);
                    }}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    className="rs-btn rs-btn--primary rs-btn--block"
                    disabled={busy === "save" || editing.items.length === 0}
                    onClick={() => void saveDraft()}
                  >
                    {busy === "save"
                      ? "저장 중…"
                      : editing.items.length === 0
                        ? "음식을 하나 이상 넣어 주세요"
                        : `${MEAL_SLOT_LABEL[editing.slot]} 저장`}
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.card}>
                <div className={styles.cardHeader}>
                  <span className={styles.eyebrow}>식사 기록하기</span>
                  <span className={styles.mutedNote}>사진이나 한 줄로 남겨요</span>
                </div>
                <div className={styles.photoRow}>
                  <button
                    type="button"
                    className={`${styles.photoBtn} ${styles.photoBtnPrimary}`}
                    disabled={busy === "photo"}
                    onClick={() => cameraRef.current?.click()}
                  >
                    <Icon name="camera" size={18} />
                    <span>{busy === "photo" ? "보는 중…" : "카메라로 찍기"}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.photoBtn}
                    disabled={busy === "photo"}
                    onClick={() => albumRef.current?.click()}
                  >
                    <Icon name="records" size={18} />
                    <span>앨범에서 고르기</span>
                  </button>
                </div>
                <input
                  ref={cameraRef}
                  type="file"
                  accept="image/*,.heic,.heif"
                  capture="environment"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    void handlePhotoFile(f);
                  }}
                />
                <input
                  ref={albumRef}
                  type="file"
                  accept="image/*,.heic,.heif"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    void handlePhotoFile(f);
                  }}
                />
                <div className={styles.inputRow}>
                  <input
                    className={styles.input}
                    placeholder="예: 점심 제육덮밥 밥은 반만"
                    value={lineInput}
                    maxLength={300}
                    aria-label="먹은 음식 한 줄 입력"
                    onChange={(e) => setLineInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) void recognize();
                    }}
                  />
                  <button
                    type="button"
                    className={`rs-btn rs-btn--primary ${styles.findBtn}`}
                    disabled={busy === "recognize" || !lineInput.trim()}
                    onClick={() => void recognize()}
                  >
                    {busy === "recognize" ? "찾는 중…" : "찾기"}
                  </button>
                </div>
              </div>
            )}

            <div className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.statusPill}>{MEAL_STATUS_COPY[t.status]}</span>
                <span className={styles.eyebrow}>오늘 요약</span>
              </div>
              <h3 className={styles.title}>
                {showKcal && t.totals.kcal !== null
                  ? `${t.totals.kcal.toLocaleString()} kcal / 목표 ${t.targets.min?.toLocaleString()}~${t.targets.max?.toLocaleString()}`
                  : `${t.totals.count}가지 기록했어요`}
              </h3>
              {showKcal ? (
                <div className={styles.progressTrack} aria-label="하루 섭취 진행">
                  <div className={styles.progressFill} style={{ width: `${kcalPct}%` }} />
                </div>
              ) : null}
              {t.logs.length > 0 ? (
                <TokenNutrientRadar axes={t.radar} />
              ) : (
                <p className={styles.radarEmpty}>첫 끼를 남기면 여기 영양 균형 그래프가 채워져요</p>
              )}
              <WeeklyMealBars week={t.week} />
            </div>

            {t.logs.length === 0 ? (
              <div className={styles.card}>
                <p className={styles.mutedNote}>아직 오늘 식사 기록이 없어요. 위에서 사진이나 한 줄로 편하게 남겨 보세요.</p>
              </div>
            ) : (
              <div className={styles.card}>
                <span className={styles.eyebrow}>오늘 먹은 기록</span>
                {t.logs.map((log) => (
                  <div key={log.id} className={styles.logItem}>
                    <div className={styles.logTop}>
                      <span className={styles.logSlot}>
                        {MEAL_SLOT_LABEL[log.slot]}
                        {log.hasPhoto ? " · 사진" : ""}
                      </span>
                      <button
                        type="button"
                        className={styles.iconBtn44}
                        aria-label="식사 기록 삭제"
                        disabled={busy === `del-${log.id}`}
                        onClick={async () => {
                          setBusy(`del-${log.id}`);
                          try {
                            await deleteMealLog(nickname ?? "", pet.id, log.id);
                            await Promise.all([load(), refresh()]);
                          } catch (err) {
                            toast.show(formatApiError(err), "error");
                          } finally {
                            setBusy(null);
                          }
                        }}
                      >
                        <Icon name="close" size={16} />
                      </button>
                    </div>
                    {log.items.map((i) => {
                      const key = `log-${i.id}`;
                      return (
                        <div key={i.id}>
                          <button
                            type="button"
                            className={styles.foodToggle}
                            aria-expanded={expanded === key}
                            onClick={() => setExpanded(expanded === key ? null : key)}
                          >
                            <span>
                              {i.name}
                              {i.portion !== 1 ? ` ×${i.portion}` : ""}
                              {showKcal && i.kcal !== null ? ` · ${i.kcal}kcal` : ""}
                            </span>
                            <Icon name="chevron" size={14} />
                          </button>
                          {expanded === key ? (
                            <NutritionGrid
                              n={{
                                code: i.code,
                                name: i.name,
                                portion: i.portion,
                                grams: i.grams,
                                kcal: i.kcal ?? 0,
                                carbG: i.carbG,
                                proteinG: i.proteinG,
                                fatG: i.fatG,
                                sugarG: i.sugarG,
                                sodiumMg: i.sodiumMg,
                              }}
                              showKcal={showKcal && i.kcal !== null}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            <div className={styles.card}>
              <div className={styles.cardHeader}>
                <span className={styles.eyebrow}>뭐 먹지?</span>
                <span className={styles.mutedNote}>장소에 맞춰 골라 볼까요</span>
              </div>
              <div className={styles.chips} aria-label="식사 장소">
                {(
                  [
                    ["any", "아무데나"],
                    ["store", "편의점"],
                    ["restaurant", "식당"],
                    ["home", "집"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`${styles.chip} ${styles.chipCompact} ${place === id ? styles.chipActive : ""}`}
                    onClick={() => setPlace(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="rs-btn rs-btn--soft rs-btn--sm"
                disabled={busy === "suggest"}
                onClick={() => void loadSuggest()}
              >
                {busy === "suggest" ? "고르는 중…" : "메뉴 추천받기"}
              </button>
              {suggestion ? (
                <ul className={styles.suggestList}>
                  {suggestion.map((s, idx) => (
                    <li key={idx}>
                      <span className={s.angle === "taste" ? styles.badgeTaste : styles.badgeNutri}>
                        {s.angle === "taste" ? "맛" : "영양"}
                      </span>
                      <strong>{s.names.join(" + ")}</strong> — {s.reason}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </>
        ) : null}

        {tab === "week" ? (
          <div className={styles.card}>
            <span className={styles.eyebrow}>이번 주 흐름</span>
            <WeeklyMealBars week={t.week} />
            <button
              type="button"
              className="rs-btn rs-btn--primary rs-btn--sm"
              disabled={busy === "weekly"}
              onClick={() => void loadWeekly()}
            >
              {busy === "weekly" ? "정리하는 중…" : "지난 7일 돌아보기"}
            </button>
            {weekly ? (
              <div className={styles.logItem}>
                <p style={{ margin: 0, fontSize: "var(--fs-15)", lineHeight: 1.55 }}>{weekly.message}</p>
                <p className={styles.mutedNote}>
                  <strong>작은 목표:</strong> {weekly.goal}
                </p>
                <p className={styles.mutedNote}>발견: {weekly.finding}</p>
              </div>
            ) : null}
            <button
              type="button"
              className="rs-btn rs-btn--ghost rs-btn--sm"
              onClick={() => setToday({ needsSetup: true, minor: t.minor, date: t.date })}
            >
              <Icon name="pencil" size={16} /> 식단 설정 고치기
            </button>
          </div>
        ) : null}

        {tab === "water" ? (
          <div className={styles.card}>
            <span className={styles.eyebrow}>오늘 마신 물</span>
            <h3 className={styles.title}>
              {t.water.ml.toLocaleString()}mL ({cups(t.water.ml)}잔) / 목표 {t.water.goalMl.toLocaleString()}mL ({cups(t.water.goalMl)}잔)
            </h3>
            <div className={styles.progressTrack}>
              <div className={styles.progressFill} style={{ width: `${waterPct}%`, background: "var(--water)" }} />
            </div>
            <p className={styles.mutedNote}>
              생수 {t.water.plainMl}mL · 음료 {t.water.drinkMl}mL
            </p>
            <div className={styles.waterBtns}>
              {[180, t.profile.cupMl, 500]
                .filter((v, i, a) => a.indexOf(v) === i)
                .map((ml) => (
                  <button
                    key={ml}
                    type="button"
                    className="rs-btn rs-btn--soft rs-btn--sm"
                    disabled={busy === "water"}
                    onClick={() => void tapWater(ml)}
                  >
                    +{ml}mL
                  </button>
                ))}
            </div>
            {[...t.water.logs].reverse().map((w) => (
              <div key={w.id} className={styles.waterLogRow}>
                <span>
                  {new Date(w.createdAt).toTimeString().slice(0, 5)} · {w.source === "food" ? "음료" : "물"} {w.ml}mL
                </span>
                {w.source !== "food" ? (
                  <button
                    type="button"
                    className={styles.iconBtn44}
                    aria-label="물 기록 지우기"
                    onClick={async () => {
                      try {
                        await removeMealWater(nickname ?? "", pet.id, w.id);
                        await Promise.all([load(), refresh()]);
                      } catch (err) {
                        toast.show(formatApiError(err), "error");
                      }
                    }}
                  >
                    <Icon name="close" size={16} />
                  </button>
                ) : null}
              </div>
            ))}
            <p className={styles.mutedNote}>목표에 다다르면 더 마시라고 재촉하지 않아요.</p>
          </div>
        ) : null}

        {tab === "weight" && !t.minor ? (
          <div className={styles.card}>
            <span className={styles.eyebrow}>체중 흐름</span>
            <p className={styles.mutedNote}>체중 기록은 목표 범위 계산에만 쓰고, 대화나 보상에는 쓰지 않아요.</p>
            <div className={styles.inputRow}>
              <input
                className={styles.input}
                type="number"
                step="0.1"
                placeholder="kg (예: 62.5)"
                value={weightInput}
                aria-label="오늘 체중 (kg)"
                onChange={(e) => setWeightInput(e.target.value)}
              />
              <button
                type="button"
                className="rs-btn rs-btn--primary rs-btn--sm"
                disabled={!weightInput}
                onClick={async () => {
                  try {
                    setWeight(await addMealWeight(nickname ?? "", pet.id, Number(weightInput)));
                    setWeightInput("");
                    await load();
                  } catch (err) {
                    toast.show(formatApiError(err), "error");
                  }
                }}
              >
                기록
              </button>
            </div>
            {weight ? <TokenWeightChart series={weight.series} /> : null}
            {weight?.check ? (
              weight.check.ready ? (
                <div className={styles.logItem}>
                  <p className={styles.mutedNote}>
                    평균 {weight.check.avgIntake}kcal · 주간 변화 {weight.check.slopeKgPerWeek >= 0 ? "+" : ""}
                    {weight.check.slopeKgPerWeek}kg/주
                  </p>
                  <p style={{ margin: 0, fontSize: "var(--fs-13)" }}>
                    지금 {weight.check.now.min}~{weight.check.now.max} → 제안 {weight.check.preview.min}~
                    {weight.check.preview.max}kcal
                  </p>
                  {weight.check.reason ? <p className={styles.mutedNote}>{weight.check.reason}</p> : null}
                  {weight.check.nextAdjust !== weight.check.currentAdjust ? (
                    <button
                      type="button"
                      className="rs-btn rs-btn--primary rs-btn--sm"
                      onClick={async () => {
                        if (!weight.check || !weight.check.ready) return;
                        try {
                          await applyMealWeeklyAdjust(nickname ?? "", pet.id, weight.check.nextAdjust);
                          await Promise.all([load(), loadWeight()]);
                        } catch (err) {
                          toast.show(formatApiError(err), "error");
                        }
                      }}
                    >
                      제안 적용
                    </button>
                  ) : null}
                </div>
              ) : (
                <p className={styles.mutedNote}>
                  지난 14일 중 체중 {weight.check.weighIns}/{weight.check.need.weighIns}일, 식사 {weight.check.foodDays}/
                  {weight.check.need.foodDays}일이 모이면 목표 범위를 살펴봐 드려요.
                </p>
              )
            ) : null}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        snaps={[0.92]}
        title={pet ? `${pet.name}의 식단` : "식단"}
        ariaLabel={pet ? `${pet.name}의 식단` : "식단"}
      >
        {renderBody()}
      </BottomSheet>
      <SafetyModal
        open={Boolean(safety?.open)}
        kind={safety?.kind ?? "crisis"}
        message={safety?.message ?? ""}
        onClose={() => setSafety(null)}
      />
    </>
  );
}

function NutritionGrid({ n, showKcal }: { n: FoodNutritionDto; showKcal: boolean }) {
  const rows: [string, string][] = [
    ["양", `${n.grams}g`],
    ...(showKcal ? ([["열량", `${n.kcal}kcal`]] as [string, string][]) : []),
    ["탄수화물", `${n.carbG}g`],
    ["단백질", `${n.proteinG}g`],
    ["지방", `${n.fatG}g`],
    ["당류", `${n.sugarG}g`],
    ["나트륨", `${n.sodiumMg}mg`],
  ];
  return (
    <dl className={styles.nutritionGrid}>
      {rows.map(([k, v]) => (
        <div key={k} className={styles.nutritionCell}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function CustomFoodCard({
  initialName,
  busy,
  onSubmit,
  onCancel,
}: {
  initialName: string;
  busy: boolean;
  onSubmit: (f: CustomFoodFormDto) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [isDrink, setIsDrink] = useState(false);
  const [vals, setVals] = useState<Record<string, string>>({
    servingG: "",
    kcal: "",
    carbG: "",
    proteinG: "",
    fatG: "",
    sugarG: "",
    sodiumMg: "",
  });
  const numOrUndef = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? undefined : Number(v));
  const fields: [string, string, string][] = [
    ["servingG", "1인분 양", "g"],
    ["kcal", "칼로리", "kcal"],
    ["carbG", "탄수화물", "g"],
    ["proteinG", "단백질", "g"],
    ["fatG", "지방", "g"],
    ["sugarG", "당류", "g"],
    ["sodiumMg", "나트륨", "mg"],
  ];

  return (
    <form
      className={styles.card}
      onSubmit={(e) => {
        e.preventDefault();
        const servingG = numOrUndef(vals.servingG);
        onSubmit({
          name: name.trim(),
          servingG: servingG !== undefined ? Math.round(servingG) : undefined,
          kcal: numOrUndef(vals.kcal) ?? null,
          carbG: numOrUndef(vals.carbG),
          proteinG: numOrUndef(vals.proteinG),
          fatG: numOrUndef(vals.fatG),
          sugarG: numOrUndef(vals.sugarG),
          sodiumMg: numOrUndef(vals.sodiumMg),
          isDrink,
        });
      }}
    >
      <span className={styles.eyebrow}>내 음식 등록</span>
      <label className={styles.fieldLabel}>
        음식 이름
        <input className={styles.input} value={name} maxLength={30} onChange={(e) => setName(e.target.value)} required />
      </label>
      <div className={styles.fieldGrid}>
        {fields.map(([k, label, unit]) => (
          <label key={k} className={styles.fieldLabel}>
            {label} ({unit})
            <input
              className={styles.input}
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder={k === "servingG" ? "100" : "0"}
              value={vals[k]}
              onChange={(e) => setVals({ ...vals, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <label style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44, fontSize: "var(--fs-13)" }}>
        <input type="checkbox" checked={isDrink} onChange={(e) => setIsDrink(e.target.checked)} />
        음료예요 (물 기록에도 더해요)
      </label>
      <div className={styles.actionsRow}>
        <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={onCancel}>
          취소
        </button>
        <button type="submit" className="rs-btn rs-btn--primary rs-btn--sm" disabled={busy || !name.trim()}>
          {busy ? "저장 중…" : "등록하고 추가"}
        </button>
      </div>
    </form>
  );
}

function MealSetupView({
  nickname,
  petId,
  minor,
  onSaved,
  onError,
}: {
  nickname: string;
  petId: number;
  minor: boolean;
  onSaved: (t: MealTodayDto) => void;
  onError: (msg: string) => void;
}) {
  // no pre-filled sex/height: defaults read like real answers and get skipped (audit P2)
  const [form, setForm] = useState<Partial<MealProfileDto>>({
    sex: undefined,
    heightCm: undefined,
    weightKg: null,
    activity: 2,
    mode: "balance",
    cupMl: 250,
  });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof MealProfileDto>(k: K, v: MealProfileDto[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className={styles.card}>
      <span className={styles.eyebrow}>식단 시작 설정</span>
      <h3 className={styles.title}>하루 균형을 맞추기 위해 몇 가지만 알려 주세요</h3>
      <div className={styles.fieldLabel}>
        성별 (에너지 계산에만 써요)
        <div className={styles.chips}>
          {(["F", "M"] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={`${styles.chip} ${form.sex === s ? styles.chipActive : ""}`}
              onClick={() => set("sex", s)}
            >
              {s === "F" ? "여성" : "남성"}
            </button>
          ))}
        </div>
      </div>
      <label className={styles.fieldLabel}>
        키 (cm)
        <input
          className={styles.input}
          type="number"
          inputMode="numeric"
          placeholder="예: 165"
          value={form.heightCm ?? ""}
          onChange={(e) => set("heightCm", e.target.value ? Number(e.target.value) : (undefined as unknown as number))}
        />
      </label>
      {!minor ? (
        <label className={styles.fieldLabel}>
          체중 (kg, 선택)
          <input
            className={styles.input}
            type="number"
            value={form.weightKg ?? ""}
            onChange={(e) => set("weightKg", e.target.value ? Number(e.target.value) : null)}
          />
        </label>
      ) : null}
      <div className={styles.fieldLabel}>
        활동량
        <div className={styles.chips}>
          {(
            [
              [1, "거의 앉아 있음"],
              [2, "보통"],
              [3, "활발"],
              [4, "운동 많음"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              className={`${styles.chip} ${form.activity === v ? styles.chipActive : ""}`}
              onClick={() => set("activity", v)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={styles.fieldLabel}>
        목표
        <div className={styles.chips}>
          {(
            (minor
              ? [["balance", "균형 잡힌 식사"]]
              : [
                  ["balance", "균형"],
                  ["maintain", "유지"],
                  ["lose", "감량"],
                  ["gain", "증량"],
                ]) as [MealProfileDto["mode"], string][]
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              className={`${styles.chip} ${form.mode === v ? styles.chipActive : ""}`}
              onClick={() => set("mode", v)}
            >
              {label}
            </button>
          ))}
        </div>
        {minor ? (
          <p className={styles.mutedNote}>만 19세 미만은 칼로리 숫자와 체중 기록 없이 균형 잡힌 식사를 도와드려요.</p>
        ) : null}
      </div>
      <button
        type="button"
        className="rs-btn rs-btn--primary rs-btn--block"
        disabled={busy || !form.heightCm || !form.sex}
        onClick={async () => {
          if (!form.heightCm || form.heightCm < 100 || form.heightCm > 230) {
            onError("키를 cm로 적어 주세요 (100~230)");
            return;
          }
          setBusy(true);
          try {
            const res = await saveMealProfile(nickname, petId, form);
            onSaved(res.today);
          } catch (err) {
            onError(formatApiError(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "저장 중…" : !form.sex ? "성별을 골라 주세요" : !form.heightCm ? "키를 적어 주세요" : "시작하기"}
      </button>
    </div>
  );
}
