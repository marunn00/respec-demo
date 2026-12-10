"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  addMealFood,
  addMealWater,
  checkMealVision,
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
  type RadarAxisDto,
  type VisionCheckDto,
  type VisionErrorKey,
  type WeightSummaryDto,
} from "@/lib/apiClient";
import type { SafetyModalState, SpeechBubbleState } from "@/hooks/useGameState";
import type { PetSummary } from "@/lib/pets";
import type { VfxKind } from "@/scene/petBillboard";
import { josa } from "@/components/shell/josa";
import { PixelIcon } from "../hud/PixelIcon";

const SLOTS: { id: MealSlotKey; label: string }[] = [
  { id: "breakfast", label: "아침" },
  { id: "lunch", label: "점심" },
  { id: "dinner", label: "저녁" },
  { id: "snack", label: "간식" },
];
const SLOT_LABEL: Record<MealSlotKey, string> = { breakfast: "아침", lunch: "점심", dinner: "저녁", snack: "간식" };
const PORTIONS = [0.5, 1, 1.5, 2];
const STATUS_COLOR = { none: "#3a4354", under: "#6cb4ee", in: "#62d2c8", over: "#f3c15a" } as const;
const STATUS_LABEL = { none: "기록 없음", under: "범위 아래", in: "범위 안", over: "범위 위" } as const;

type Tab = "today" | "water" | "weight" | "week";

export function guessSlotNow(d = new Date()): MealSlotKey {
  const h = d.getHours();
  if (h >= 5 && h < 10) return "breakfast";
  if (h >= 10 && h < 15) return "lunch";
  if (h >= 17 && h < 21) return "dinner";
  return "snack";
}

interface DraftItem {
  code: string;
  name: string;
  portion: number;
  sure: boolean;
  per1?: FoodNutritionDto;
  custom?: boolean;
}

function toEditItems(items: MealDraftDto["items"]): DraftItem[] {
  return items.map((i) => ({ code: i.code, name: i.name, portion: i.portion, sure: i.sure, per1: i.per1, custom: i.custom }));
}

/** 1인분 영양 × 분량 (화면 표시용, 저장 값은 서버가 다시 계산). */
export function scaleNutrition(n: FoodNutritionDto | undefined, portion: number): FoodNutritionDto | null {
  if (!n) return null;
  const r1 = (v: number) => Math.round(v * portion * 10) / 10;
  return {
    ...n,
    portion,
    grams: Math.round(n.grams * portion),
    kcal: Math.round(n.kcal * portion),
    carbG: r1(n.carbG),
    proteinG: r1(n.proteinG),
    fatG: r1(n.fatG),
    sugarG: r1(n.sugarG),
    sodiumMg: Math.round(n.sodiumMg * portion),
  };
}


export interface MealPanelProps {
  nickname: string;
  pet: PetSummary | null;
  draft: MealDraftDto | null;
  refreshKey: number;
  onDraftConsumed: () => void;
  onRefresh: () => Promise<void> | void;
  onTriggerVfx: (petId: number, kind: VfxKind) => void;
  onShowBubble: (b: Omit<SpeechBubbleState, "seq">) => void;
  onTriggerSafety: (s: SafetyModalState) => void;
  onError: (msg: string) => void;
  /** 저장한 음식을 방 밥상에 올리고 펫이 먹는 연출 */
  onMealServed?: (foods: { code: string; name: string }[]) => void;
  /** 물을 마셨을 때 펫이 디스펜서로 가서 마시는 연출 */
  onWaterDrunk?: () => void;
  /** 오늘 물 현황 (디스펜서 게이지) */
  onWaterStatus?: (s: { ml: number; goalMl: number; cupMl: number }) => void;
}

export function MealPanel({
  nickname,
  pet,
  draft,
  refreshKey,
  onDraftConsumed,
  onRefresh,
  onTriggerVfx,
  onShowBubble,
  onTriggerSafety,
  onError,
  onMealServed,
  onWaterDrunk,
  onWaterStatus,
}: MealPanelProps) {
  const [today, setToday] = useState<MealTodayDto | null>(null);
  const [tab, setTab] = useState<Tab>("today");
  const [busy, setBusy] = useState<string | null>(null);
  const [lineInput, setLineInput] = useState("");
  const [editing, setEditing] = useState<{ slot: MealSlotKey; items: DraftItem[]; unmatched: string[] } | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [foodQuery, setFoodQuery] = useState("");
  const [foodResults, setFoodResults] = useState<MealFoodDto[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [registering, setRegistering] = useState<string | null>(null);
  /** 인식 못 한 음식 안내 (경고창 대신 입력칸 위 빨간 글씨) */
  const [recognizeNote, setRecognizeNote] = useState<string | null>(null);
  const [visionCheck, setVisionCheck] = useState<VisionCheckDto | null>(null);
  const [place, setPlace] = useState<"any" | "store" | "restaurant" | "home">("any");
  const [weight, setWeight] = useState<WeightSummaryDto | null>(null);
  const [weightInput, setWeightInput] = useState("");
  const [weekly, setWeekly] = useState<{ message: string; goal: string; finding: string; source: string } | null>(null);
  const [suggestion, setSuggestion] = useState<{ names: string[]; reason: string; angle: "taste" | "nutrition" }[] | null>(null);
  const onWaterStatusRef = useRef(onWaterStatus);
  onWaterStatusRef.current = onWaterStatus;
  const [careDismissed, setCareDismissed] = useState(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const petId = pet?.id ?? null;
  const isMealPet = pet?.category === "meal";

  const load = useCallback(async () => {
    if (!petId || !isMealPet) return;
    try {
      const res = await getMealToday(nickname, petId);
      setToday(res.today);
      if (!res.today.needsSetup) {
        onWaterStatusRef.current?.({ ml: res.today.water.ml, goalMl: res.today.water.goalMl, cupMl: res.today.profile.cupMl });
      }
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    }
  }, [nickname, petId, isMealPet]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // 대화에서 온 초안 → 확인 시트
  useEffect(() => {
    if (!draft) return;
    setEditing({
      slot: draft.slot ?? guessSlotNow(),
      items: toEditItems(draft.items),
      unmatched: draft.unmatched,
    });
    setRecognizeNote(draft.unmatched.length ? unmatchedNote(draft.unmatched) : null);
    setTab("today");
    onDraftConsumed();
  }, [draft, onDraftConsumed]);

  if (!pet || !isMealPet) {
    return (
      <div className="panel-section">
        <div className="panel-notice font-copy">식단 관리 펫을 선택하면 식단·물·체중 기록을 볼 수 있어요.</div>
      </div>
    );
  }
  if (!today) {
    return (
      <div className="panel-section">
        <div className="panel-empty font-copy">식단 정보를 불러오는 중…</div>
      </div>
    );
  }
  if (today.needsSetup) {
    return <MealSetup nickname={nickname} petId={pet.id} minor={today.minor} onSaved={(t) => setToday(t)} onError={onError} />;
  }

  const t = today;
  const showKcal = t.profile.showKcal;
  const doneTasks = t.tasks.filter((x) => x.status === "done").length;

  const recognize = async (withPhoto?: File | null) => {
    const text = lineInput.trim();
    if (!text && !withPhoto) return;
    setBusy(withPhoto ? "photo" : "recognize");
    try {
      const res = await recognizeMeal(nickname, pet.id, text, withPhoto);
      if (withPhoto) setPhoto(withPhoto); // 인식에 쓴 사진은 저장할 때 인증 사진으로도 쓴다
      if (withPhoto && !res.safetyBlocked && res.draft?.visionSource === "none") {
        setRecognizeNote(visionErrorNote(res.draft.visionError ?? "ollama_unreachable"));
        setEditing({ slot: res.draft.slot ?? guessSlotNow(), items: [], unmatched: [] });
        return;
      }
      if (res.safetyBlocked) {
        onTriggerSafety({ open: true, kind: res.safetyKind ?? "eating_disorder", message: res.message ?? "" });
        return;
      }
      const unmatched = res.draft?.unmatched ?? [];
      setRecognizeNote(
        unmatched.length
          ? unmatchedNote(unmatched)
          : !res.draft || res.draft.items.length === 0
            ? withPhoto
              ? "사진에서 음식을 인식하지 못했어요. 검색하거나 직접 입력해 주세요."
              : "음식을 인식하지 못했어요. 검색하거나 직접 입력해 주세요."
            : null
      );
      setEditing({
        slot: res.draft?.slot ?? guessSlotNow(),
        items: res.draft ? toEditItems(res.draft.items) : [],
        unmatched,
      });
      setLineInput("");
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (!editing || editing.items.length === 0) return;
    setBusy("save");
    try {
      const res = await saveMealLog(
        nickname,
        pet.id,
        { slot: editing.slot, items: editing.items.map((i) => ({ code: i.code, portion: i.portion, sure: i.sure })) },
        photo
      );
      const r = res.result;
      onTriggerVfx(pet.id, "celebrate");
      const parts = [`${SLOT_LABEL[editing.slot]} 기록 완료!`];
      if (r.waterAddedMl) parts.push(`음료 수분 +${r.waterAddedMl}mL`);
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: `${editing.items.map((i) => i.name).join(", ")} 맛있게 먹었구나! 기록해 뒀어.`,
        factBadge: r.reward ? `+${r.reward.rewardPoints}P · XP +${r.reward.rewardXp}${r.reward.bonusApplied ? " · 사진 인증" : ""}` : parts.join(" · "),
        isThinking: false,
        isProactive: false,
      });
      onMealServed?.(editing.items.map((i) => ({ code: i.code, name: i.name })));
      setEditing(null);
      setPhoto(null);
      setExpanded(null);
      setRecognizeNote(null);
      await Promise.all([load(), onRefresh()]);
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const doSearch = async (q: string) => {
    setFoodQuery(q);
    if (!q.trim()) {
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
    if (!editing) return;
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
      setRecognizeNote(left.length ? unmatchedNote(left) : null);
      setRegistering(null);
      setFoodQuery("");
      setFoodResults([]);
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: `${f.name}, 기억해 둘게! 다음엔 말만 해도 알아볼 수 있어.`,
        factBadge: "내 음식 등록",
        isThinking: false,
        isProactive: false,
      });
    } catch (err) {
      setRecognizeNote(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const tapWater = async (ml: number) => {
    setBusy("water");
    try {
      const res = await addMealWater(nickname, pet.id, ml);
      if (onWaterDrunk) onWaterDrunk();
      else onTriggerVfx(pet.id, "celebrate");
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: res.reward ? "오늘 마실 만큼 다 마셨어! 이제는 목마를 때만 마셔도 충분해." : "꿀꺽! 시원하다.",
        factBadge: res.reward ? `물 목표 · +${res.reward.rewardPoints}P` : `물 +${ml}mL`,
        isThinking: false,
        isProactive: false,
      });
      await Promise.all([load(), res.reward ? onRefresh() : Promise.resolve()]);
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const loadWeight = async () => {
    try {
      setWeight(await getMealWeight(nickname, pet.id));
    } catch (err) {
      onError(formatApiError(err));
    }
  };

  const loadWeekly = async () => {
    setBusy("weekly");
    try {
      const res = await getMealWeekly(nickname, pet.id);
      setWeekly({ message: res.weekly.message, goal: res.weekly.finding.goal, finding: res.weekly.finding.finding, source: res.weekly.source });
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const loadSuggest = async () => {
    setBusy("suggest");
    try {
      const res = await suggestMeal(nickname, pet.id, place);
      setSuggestion(res.suggestion.picks.map((p) => ({ names: p.names, reason: p.reason, angle: p.angle })));
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const kcalPct = showKcal && t.totals.kcal !== null && t.targets.max ? Math.min(100, (t.totals.kcal / t.targets.max) * 100) : 0;
  const waterPct = Math.min(100, (t.water.ml / t.water.goalMl) * 100);
  const cups = (ml: number) => Math.round((ml / t.profile.cupMl) * 10) / 10;

  return (
    <div className="panel-section">
      {t.concern && !careDismissed ? (
        <div className="panel-notice font-copy" style={{ borderColor: "#e57373" }}>
          <p style={{ margin: 0 }}>요즘 식사가 많이 줄었거나 힘든 말을 자주 했어. 혹시 무슨 일 있어?</p>
          <p style={{ margin: "6px 0 0", color: "var(--text-muted)" }}>
            믿을 수 있는 사람이나 보건실, 청소년상담 1388(24시간)에 이야기해 볼 수도 있어.
          </p>
          <button type="button" className="pixel-btn pixel-btn--ghost font-pixel" style={{ marginTop: 8 }} onClick={() => setCareDismissed(true)}>
            괜찮아
          </button>
        </div>
      ) : null}

      <div className="chip-grid" role="tablist" aria-label="식단 탭">
        {(
          [
            ["today", "오늘"],
            ["water", "물"],
            ...(t.minor ? [] : [["weight", "체중"]]),
            ["week", "주간"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`pixel-chip font-pixel ${tab === id ? "is-active" : ""}`}
            onClick={() => {
              setTab(id);
              if (id === "weight") void loadWeight();
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "today" ? (
        <>
          {editing ? (
            <div className="panel-card panel-card--accent">
              <div className="panel-card__eyebrow font-pixel">확인하고 저장 · 숫자는 서버가 계산해요</div>
              <div className="chip-grid" style={{ marginTop: 6 }}>
                {SLOTS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`pixel-chip font-pixel ${editing.slot === s.id ? "is-active" : ""}`}
                    onClick={() => setEditing({ ...editing, slot: s.id })}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              {editing.items.map((it, idx) => {
                const n = scaleNutrition(it.per1, it.portion);
                const key = `edit-${it.code}`;
                return (
                  <div key={`${it.code}-${idx}`} style={{ marginTop: 8 }}>
                    <div className="panel-card__row">
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--ghost font-copy"
                        style={{ padding: "2px 6px", textAlign: "left" }}
                        aria-expanded={expanded === key}
                        onClick={() => setExpanded(expanded === key ? null : key)}
                      >
                        {expanded === key ? "▾ " : "▸ "}
                        {it.name}
                        {it.custom ? <span style={{ color: "var(--text-muted)" }}> · 내 음식</span> : null}
                        {showKcal && n ? <span style={{ color: "#f3c15a" }}> {n.kcal}kcal</span> : null}
                        {!it.sure ? <span style={{ color: "#f3c15a" }}> (확인 필요)</span> : null}
                      </button>
                      <span className="chip-grid">
                        {PORTIONS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            className={`pixel-chip font-pixel ${it.portion === p ? "is-active" : ""}`}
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
                          className="pixel-btn pixel-btn--ghost icon-only-btn"
                          aria-label={`${it.name} 빼기`}
                          onClick={() => setEditing({ ...editing, items: editing.items.filter((_, i) => i !== idx) })}
                        >
                          <PixelIcon name="close" size={12} />
                        </button>
                      </span>
                    </div>
                    {expanded === key && n ? <NutritionDetail n={n} showKcal={showKcal} /> : null}
                  </div>
                );
              })}
              {showKcal && editing.items.some((i) => i.per1) ? (
                <div className="panel-card__meta font-copy" style={{ marginTop: 6, textAlign: "right" }}>
                  이번 끼니 합계 약 {editing.items.reduce((a, i) => a + (scaleNutrition(i.per1, i.portion)?.kcal ?? 0), 0)}kcal
                </div>
              ) : null}
              {editing.unmatched.length ? (
                <div style={{ marginTop: 8 }}>
                  <div className="chip-grid">
                    {editing.unmatched.map((u) => (
                      <button
                        key={u}
                        type="button"
                        className={`pixel-chip font-pixel ${registering === u ? "is-active" : ""}`}
                        onClick={() => setRegistering(registering === u ? null : u)}
                      >
                        ✎ {u} 직접 입력
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {registering !== null ? (
                <CustomFoodForm
                  key={registering}
                  initialName={registering}
                  busy={busy === "register"}
                  onCancel={() => setRegistering(null)}
                  onSubmit={(f) => void registerFood(f)}
                />
              ) : null}
              <div className="field-block" style={{ marginTop: 8 }}>
                {recognizeNote ? <RecognizeNote text={recognizeNote} /> : null}
                <input
                  className="pixel-input font-copy"
                  placeholder="음식 검색해서 추가 (예: 김밥)"
                  value={foodQuery}
                  onChange={(e) => void doSearch(e.target.value)}
                />
                {foodResults.length ? (
                  <div className="chip-grid" style={{ marginTop: 6 }}>
                    {foodResults.map((f) => (
                      <button
                        key={f.code}
                        type="button"
                        className="pixel-chip font-pixel"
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
                        {f.custom ? " ★" : ""}
                        {showKcal ? ` ${f.per1.kcal}kcal` : ""}
                      </button>
                    ))}
                  </div>
                ) : null}
                {foodQuery.trim() && !foodResults.some((f) => f.name === foodQuery.trim()) ? (
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--ghost font-pixel"
                    style={{ marginTop: 6 }}
                    onClick={() => setRegistering(foodQuery.trim())}
                  >
                    ✎ &quot;{foodQuery.trim()}&quot; 직접 입력하기
                  </button>
                ) : null}
              </div>
              <label className="field-block">
                <span className="field-label font-pixel">
                  {photo ? `사진 첨부됨: ${photo.name} · 인증 보너스 +50%` : "사진 (선택 · 인증 보너스 +50%)"}
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="pixel-file-input font-copy"
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
              </label>
              <div className="panel-actions-row">
                <button type="button" className="pixel-btn pixel-btn--ghost font-pixel" onClick={() => { setEditing(null); setPhoto(null); setRecognizeNote(null); setRegistering(null); }}>
                  취소
                </button>
                <button
                  type="button"
                  className="pixel-btn pixel-btn--mint font-pixel"
                  disabled={busy === "save" || editing.items.length === 0}
                  onClick={() => void save()}
                >
                  {busy === "save" ? "저장 중…" : "저장"}
                </button>
              </div>
            </div>
          ) : (
            <div className="panel-card">
              <div className="panel-card__eyebrow font-pixel">한 줄로 기록 · 로컬 LLM이 음식을 찾아요</div>
              <div className="task-add-form__controls" style={{ marginTop: 6 }}>
                <input
                  className="pixel-input font-copy"
                  placeholder="예: 점심 제육덮밥 밥은 반만"
                  value={lineInput}
                  maxLength={300}
                  onChange={(e) => setLineInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) void recognize();
                  }}
                />
                <button
                  type="button"
                  className="pixel-btn pixel-btn--mint font-pixel"
                  disabled={busy === "recognize" || !lineInput.trim()}
                  onClick={() => void recognize()}
                >
                  {busy === "recognize" ? "찾는 중…" : "찾기"}
                </button>
              </div>
              <label className="field-block" style={{ marginTop: 8 }}>
                <span className="field-label font-pixel">
                  {busy === "photo" ? "사진 보는 중… (로컬 비전 모델)" : "사진으로 찾기 · 위 메모가 있으면 힌트로 같이 보내요"}
                </span>
                <input
                  type="file"
                  accept="image/*,.heic,.heif"
                  capture="environment"
                  className="pixel-file-input font-copy"
                  disabled={busy === "photo"}
                  onChange={async (e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    if (!f) return;
                    const prepared = await preparePhoto(f);
                    if (!prepared) {
                      setEditing((cur) => cur ?? { slot: guessSlotNow(), items: [], unmatched: [] });
                      setRecognizeNote(
                        /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)
                          ? "이 브라우저는 HEIC 사진을 열 수 없어요. 사파리에서 열거나, 아이폰 설정 > 카메라 > 포맷 > '높은 호환성'으로 찍은 JPG를 올려 주세요."
                          : "사진을 열 수 없어요. JPG·PNG 사진으로 다시 시도해 주세요."
                      );
                      return;
                    }
                    void recognize(prepared);
                  }}
                />
              </label>
              <button
                type="button"
                className="pixel-btn pixel-btn--ghost font-pixel"
                style={{ marginTop: 4, fontSize: 11 }}
                disabled={busy === "vcheck"}
                onClick={async () => {
                  setBusy("vcheck");
                  try {
                    const r = await checkMealVision(nickname, pet.id);
                    setVisionCheck(r.check);
                  } catch (err) {
                    onError(formatApiError(err));
                  } finally {
                    setBusy(null);
                  }
                }}
              >
                {busy === "vcheck" ? "점검 중…" : "사진 인식 점검"}
              </button>
              {visionCheck ? <VisionCheckNote check={visionCheck} /> : null}
            </div>
          )}

          <div className="panel-card">
            <div className="panel-card__row">
              <div>
                <div className="panel-card__eyebrow font-pixel">
                  오늘 · {STATUS_LABEL[t.status]} · 할 일 {doneTasks}/{t.tasks.length}
                </div>
                <h3 className="panel-card__title font-copy">
                  {showKcal && t.totals.kcal !== null
                    ? `${t.totals.kcal} kcal / 목표 ${t.targets.min}~${t.targets.max}`
                    : `${t.totals.count}가지 기록했어`}
                </h3>
              </div>
            </div>
            {showKcal ? (
              <div className="pixel-progress" style={{ marginTop: 8 }}>
                <div className="pixel-progress__track">
                  <div className="pixel-progress__fill" style={{ width: `${kcalPct}%`, background: STATUS_COLOR[t.status] }} />
                </div>
              </div>
            ) : null}
            <NutrientRadar axes={t.radar} />
            <div style={{ display: "flex", gap: 6, marginTop: 8 }} aria-label="최근 7일">
              {t.week.map((d) => (
                <div key={d.date} title={`${d.date} ${STATUS_LABEL[d.status]}`} style={{ flex: 1, textAlign: "center" }}>
                  <div style={{ height: 10, borderRadius: 5, background: STATUS_COLOR[d.status] }} />
                  <div className="font-pixel" style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 2 }}>
                    {"일월화수목금토"[new Date(`${d.date}T12:00:00`).getDay()]}
                    {d.waterDone ? "·물" : ""}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {t.logs.length === 0 ? (
            <div className="panel-empty font-copy">아직 오늘 기록이 없어요. 대화창이나 위 입력칸에 한 줄로 말해 줘!</div>
          ) : (
            <div className="task-list">
              {t.logs.map((log) => (
                <div key={log.id} className="panel-card">
                  <div className="panel-card__row">
                    <span className="task-row__meta font-pixel">
                      {SLOT_LABEL[log.slot]}
                      {log.hasPhoto ? " · 사진" : ""}
                    </span>
                    <button
                      type="button"
                      className="pixel-btn pixel-btn--ghost icon-only-btn"
                      aria-label="기록 삭제"
                      disabled={busy === `del-${log.id}`}
                      onClick={async () => {
                        setBusy(`del-${log.id}`);
                        try {
                          await deleteMealLog(nickname, pet.id, log.id);
                          await load();
                        } catch (err) {
                          onError(formatApiError(err));
                        } finally {
                          setBusy(null);
                        }
                      }}
                    >
                      <PixelIcon name="close" size={12} />
                    </button>
                  </div>
                  <div className="task-row__title font-copy">
                    {log.items.map((i) => {
                      const key = `log-${i.id}`;
                      return (
                        <div key={i.id}>
                          <button
                            type="button"
                            className="pixel-btn pixel-btn--ghost font-copy"
                            style={{ padding: "2px 6px", textAlign: "left" }}
                            aria-expanded={expanded === key}
                            onClick={() => setExpanded(expanded === key ? null : key)}
                          >
                            {expanded === key ? "▾ " : "▸ "}
                            {i.name}
                            {i.portion !== 1 ? ` ×${i.portion}` : ""}
                            {showKcal && i.kcal !== null ? <span style={{ color: "#f3c15a" }}> {i.kcal}kcal</span> : null}
                          </button>
                          {expanded === key ? (
                            <NutritionDetail
                              n={{ code: i.code, name: i.name, portion: i.portion, grams: i.grams, kcal: i.kcal ?? 0, carbG: i.carbG, proteinG: i.proteinG, fatG: i.fatG, sugarG: i.sugarG, sodiumMg: i.sodiumMg }}
                              showKcal={showKcal && i.kcal !== null}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="panel-card">
            <div className="panel-card__eyebrow font-pixel">
              뭐 먹지? ·{" "}
              {t.profile.mode === "lose" || t.profile.mode === "gain"
                ? "플랜에 맞춰 영양 위주로, 맛있는 것도 하나 섞어요"
                : "맛 위주로, 영양 챙기는 것도 하나 섞어요"}
            </div>
            <div className="chip-grid" style={{ marginTop: 6 }} aria-label="장소">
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
                  className={`pixel-chip font-pixel ${place === id ? "is-active" : ""}`}
                  onClick={() => setPlace(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="pixel-btn pixel-btn--mint font-pixel"
              style={{ marginTop: 8 }}
              disabled={busy === "suggest"}
              onClick={() => void loadSuggest()}
            >
              {busy === "suggest" ? "고르는 중…" : "추천받기"}
            </button>
            {suggestion ? (
              <ul className="font-copy" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {suggestion.map((s, i) => (
                  <li key={i} style={{ marginTop: 4 }}>
                    <span
                      className="font-pixel"
                      style={{
                        fontSize: 10,
                        padding: "1px 5px",
                        marginRight: 6,
                        borderRadius: 3,
                        background: s.angle === "taste" ? "rgba(255,179,107,0.2)" : "rgba(98,210,200,0.2)",
                        color: s.angle === "taste" ? "#ffb36b" : "#62d2c8",
                      }}
                    >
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

      {tab === "water" ? (
        <div className="panel-card">
          <div className="panel-card__eyebrow font-pixel">물 · 방의 워터 디스펜서를 눌러도 기록돼요</div>
          <h3 className="panel-card__title font-copy">
            {t.water.ml}mL ({cups(t.water.ml)}잔) / 목표 {t.water.goalMl}mL ({cups(t.water.goalMl)}잔)
          </h3>
          <div className="pixel-progress" style={{ marginTop: 8 }}>
            <div className="pixel-progress__track">
              <div className="pixel-progress__fill" style={{ width: `${waterPct}%`, background: "#6cb4ee" }} />
            </div>
          </div>
          <div className="panel-card__meta font-copy" style={{ marginTop: 6 }}>
            물 {t.water.plainMl}mL · 음료 {t.water.drinkMl}mL (식단 기록에서 자동)
          </div>
          <div className="panel-actions-row" style={{ marginTop: 8 }}>
            {[180, t.profile.cupMl, 500].filter((v, i, a) => a.indexOf(v) === i).map((ml) => (
              <button key={ml} type="button" className="pixel-btn pixel-btn--mint font-pixel" disabled={busy === "water"} onClick={() => void tapWater(ml)}>
                +{ml}mL
              </button>
            ))}
          </div>
          <div className="task-list" style={{ marginTop: 8 }}>
            {[...t.water.logs].reverse().map((w) => (
              <div key={w.id} className="panel-card__row font-copy">
                <span>
                  {new Date(w.createdAt).toTimeString().slice(0, 5)} · {w.source === "food" ? "음료(식단)" : "물"} {w.ml}mL
                </span>
                {w.source !== "food" ? (
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--ghost icon-only-btn"
                    aria-label="물 기록 지우기"
                    onClick={async () => {
                      try {
                        await removeMealWater(nickname, pet.id, w.id);
                        await load();
                      } catch (err) {
                        onError(formatApiError(err));
                      }
                    }}
                  >
                    <PixelIcon name="close" size={12} />
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          <div className="panel-card__meta font-copy" style={{ marginTop: 8 }}>
            목표 = 수분 충분섭취량 − 음식 속 수분(한국인 영양소 섭취기준 방식). 목표를 넘기면 더 마시라고 하지 않아요.
          </div>
        </div>
      ) : null}

      {tab === "weight" && !t.minor ? (
        <div className="panel-card">
          <div className="panel-card__eyebrow font-pixel">체중 · 서버 계산 · LLM에 보내지 않음</div>
          <div className="task-add-form__controls" style={{ marginTop: 6 }}>
            <input
              className="pixel-input font-copy"
              type="number"
              step="0.1"
              placeholder="kg"
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
            />
            <button
              type="button"
              className="pixel-btn pixel-btn--mint font-pixel"
              disabled={!weightInput}
              onClick={async () => {
                try {
                  setWeight(await addMealWeight(nickname, pet.id, Number(weightInput)));
                  setWeightInput("");
                  await load();
                } catch (err) {
                  onError(formatApiError(err));
                }
              }}
            >
              오늘 기록
            </button>
          </div>
          {weight ? <WeightChart series={weight.series} /> : null}
          {weight?.check ? (
            weight.check.ready ? (
              <div className="panel-notice font-copy" style={{ marginTop: 8 }}>
                <p style={{ margin: 0 }}>
                  평균 섭취 {weight.check.avgIntake}kcal · 추세 {weight.check.slopeKgPerWeek >= 0 ? "+" : ""}
                  {weight.check.slopeKgPerWeek}kg/주 → 실제 소비량 약 {weight.check.estimatedTdee}kcal
                </p>
                <p style={{ margin: "4px 0 0" }}>
                  지금 {weight.check.now.min}~{weight.check.now.max} → 제안 {weight.check.preview.min}~{weight.check.preview.max}kcal
                </p>
                {weight.check.reason ? <p style={{ margin: "4px 0 0", color: "#f3c15a" }}>{weight.check.reason}</p> : null}
                {weight.check.nextAdjust !== weight.check.currentAdjust ? (
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--mint font-pixel"
                    style={{ marginTop: 6 }}
                    onClick={async () => {
                      if (!weight.check || !weight.check.ready) return;
                      try {
                        await applyMealWeeklyAdjust(nickname, pet.id, weight.check.nextAdjust);
                        await Promise.all([load(), loadWeight()]);
                      } catch (err) {
                        onError(formatApiError(err));
                      }
                    }}
                  >
                    제안 적용
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="panel-card__meta font-copy" style={{ marginTop: 8 }}>
                지난 14일 중 체중 {weight.check.weighIns}/{weight.check.need.weighIns}일, 하루 세 가지 이상 기록한 날 {weight.check.foodDays}/
                {weight.check.need.foodDays}일이 모이면 목표 범위를 점검해 줘요.
              </div>
            )
          ) : null}
          <div className="panel-card__meta font-copy" style={{ marginTop: 8 }}>
            체중은 보상·펫 대사·AI 분석에 쓰지 않아요. 목표 범위 계산에만 써요.
          </div>
        </div>
      ) : null}

      {tab === "week" ? (
        <div className="panel-card">
          <div className="panel-card__eyebrow font-pixel">주간 분석 · 서버 후보 중 로컬 LLM이 하나를 골라요</div>
          <button type="button" className="pixel-btn pixel-btn--mint font-pixel" style={{ marginTop: 6 }} disabled={busy === "weekly"} onClick={() => void loadWeekly()}>
            {busy === "weekly" ? "정리하는 중…" : "지난 7일 돌아보기"}
          </button>
          {weekly ? (
            <div className="panel-notice font-copy" style={{ marginTop: 8 }}>
              <p style={{ margin: 0 }}>{weekly.message}</p>
              <p style={{ margin: "6px 0 0" }}>
                <strong>작은 목표:</strong> {weekly.goal}
              </p>
              <p style={{ margin: "4px 0 0", color: "var(--text-muted)" }}>발견: {weekly.finding} · {weekly.source}</p>
            </div>
          ) : null}
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost font-pixel"
            style={{ marginTop: 8 }}
            onClick={() => setToday({ needsSetup: true, minor: t.minor, date: t.date })}
          >
            <PixelIcon name="edit" size={14} />
            <span>식단 설정 고치기</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

function WeightChart({ series }: { series: { date: string; kg: number | null; trend: number | null }[] }) {
  const start = series.findIndex((s) => s.trend !== null);
  const s = start > 0 ? series.slice(start) : series;
  const vals = s.flatMap((x) => [x.kg, x.trend]).filter((v): v is number => v !== null);
  if (vals.length < 2) {
    return <div className="panel-card__meta font-copy" style={{ marginTop: 8 }}>며칠 더 기록하면 추세선이 그려져요.</div>;
  }
  const lo = Math.min(...vals) - 0.5;
  const hi = Math.max(...vals) + 0.5;
  const W = 300;
  const H = 110;
  const X = (i: number) => 8 + (i / Math.max(1, s.length - 1)) * (W - 16);
  const Y = (v: number) => H - 10 - ((v - lo) / (hi - lo)) * (H - 20);
  const path = s
    .map((x, i) => (x.trend === null ? "" : `${i && s[i - 1].trend !== null ? "L" : "M"}${X(i).toFixed(1)},${Y(x.trend).toFixed(1)}`))
    .join("");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="체중 추세" style={{ marginTop: 8 }}>
      {s.map((x, i) => (x.kg !== null ? <circle key={x.date} cx={X(i)} cy={Y(x.kg)} r={2.5} fill="#93a0b4" opacity={0.6} /> : null))}
      <path d={path} fill="none" stroke="#62d2c8" strokeWidth={2} />
      <text x={6} y={12} fontSize={10} fill="#93a0b4">{hi.toFixed(1)}kg</text>
      <text x={6} y={H - 2} fontSize={10} fill="#93a0b4">{lo.toFixed(1)}kg</text>
    </svg>
  );
}

function MealSetup({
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
  const [form, setForm] = useState<Partial<MealProfileDto>>({ sex: undefined, heightCm: undefined, weightKg: null, activity: 2, mode: "balance", cupMl: 250 });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof MealProfileDto>(k: K, v: MealProfileDto[K]) => setForm((f) => ({ ...f, [k]: v }));
  return (
    <div className="panel-section">
      <div className="panel-card panel-card--accent">
        <div className="panel-card__eyebrow font-pixel">식단 설정 · 목표는 서버가 계산해요</div>
        <h3 className="panel-card__title font-copy">기록을 같이 보려면 몇 가지만 알려 줘</h3>
        <div className="field-block">
          <span className="field-label font-pixel">성별 (에너지 계산에만 사용)</span>
          <div className="chip-grid">
            {(["F", "M"] as const).map((s) => (
              <button key={s} type="button" className={`pixel-chip font-pixel ${form.sex === s ? "is-active" : ""}`} onClick={() => set("sex", s)}>
                {s === "F" ? "여" : "남"}
              </button>
            ))}
          </div>
        </div>
        <label className="field-block">
          <span className="field-label font-pixel">키 (cm)</span>
          <input className="pixel-input font-copy" type="number" value={form.heightCm ?? ""} onChange={(e) => set("heightCm", Number(e.target.value))} />
        </label>
        {!minor ? (
          <label className="field-block">
            <span className="field-label font-pixel">체중 (kg, 선택)</span>
            <input
              className="pixel-input font-copy"
              type="number"
              value={form.weightKg ?? ""}
              onChange={(e) => set("weightKg", e.target.value ? Number(e.target.value) : null)}
            />
          </label>
        ) : null}
        <div className="field-block">
          <span className="field-label font-pixel">활동량</span>
          <div className="chip-grid">
            {(
              [
                [1, "거의 앉아 있음"],
                [2, "보통"],
                [3, "활발"],
                [4, "운동부 수준"],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" className={`pixel-chip font-pixel ${form.activity === v ? "is-active" : ""}`} onClick={() => set("activity", v)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div className="field-block">
          <span className="field-label font-pixel">목표</span>
          <div className="chip-grid">
            {(
              (minor
                ? [["balance", "균형 잡힌 식사"]]
                : [
                    ["balance", "균형"],
                    ["maintain", "유지"],
                    ["lose", "감량"],
                    ["gain", "증량"],
                  ]) as [MealProfileDto["mode"], string][]
            ).map(([v, l]) => (
              <button key={v} type="button" className={`pixel-chip font-pixel ${form.mode === v ? "is-active" : ""}`} onClick={() => set("mode", v)}>
                {l}
              </button>
            ))}
          </div>
          {minor ? (
            <span className="panel-card__meta font-copy">만 19세 미만은 칼로리 숫자를 기본으로 숨기고, 감량·체중 기록 없이 균형 식사를 도와요.</span>
          ) : null}
        </div>
        <div className="panel-actions-row">
          <button
            type="button"
            className="pixel-btn pixel-btn--mint font-pixel"
            disabled={busy || !form.heightCm}
            onClick={async () => {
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
            {busy ? "저장 중…" : "시작하기"}
          </button>
        </div>
      </div>
    </div>
  );
}

function unmatchedNote(names: string[]): string {
  const joined = names.join(", ");
  const last = names[names.length - 1]?.trim() ?? "";
  const particle = last ? josa(last, "은/는").slice(last.length) : "은";
  return `"${joined}"${particle} 인식하지 못했어요. ✎ 직접 입력으로 칼로리와 영양성분을 알려 주면 다음부터 알아볼게요.`;
}

/** 인식 실패 안내: 경고창 없이 입력칸 바로 위에 빨간 글씨로만. */
function RecognizeNote({ text }: { text: string }) {
  return (
    <p role="status" className="font-copy" style={{ margin: "0 0 4px", color: "#e57373", fontSize: 12, lineHeight: 1.4 }}>
      {text}
    </p>
  );
}

function NutritionDetail({ n, showKcal }: { n: FoodNutritionDto; showKcal: boolean }) {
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
    <dl
      className="font-copy"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))",
        gap: "2px 10px",
        margin: "4px 0 0 18px",
        fontSize: 12,
        color: "var(--text-muted)",
      }}
    >
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
          <dt>{k}</dt>
          <dd style={{ margin: 0, color: "var(--text-main, inherit)" }}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function CustomFoodForm({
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
  const [vals, setVals] = useState<Record<string, string>>({ servingG: "", kcal: "", carbG: "", proteinG: "", fatG: "", sugarG: "", sodiumMg: "" });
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
  const kcalAuto = (() => {
    const c = numOrUndef(vals.carbG) ?? 0;
    const p = numOrUndef(vals.proteinG) ?? 0;
    const f = numOrUndef(vals.fatG) ?? 0;
    return Math.round(c * 4 + p * 4 + f * 9);
  })();
  return (
    <form
      className="panel-card"
      style={{ marginTop: 8 }}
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
      <div className="panel-card__eyebrow font-pixel">내 음식 등록 · 포장지 영양정보표를 보고 넣으면 정확해요</div>
      <label className="field-block">
        <span className="field-label font-pixel">음식 이름</span>
        <input className="pixel-input font-copy" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} required />
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        {fields.map(([k, label, unit]) => (
          <label key={k} className="field-block" style={{ margin: 0 }}>
            <span className="field-label font-pixel">
              {label} ({unit})
            </span>
            <input
              className="pixel-input font-copy"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              placeholder={k === "kcal" && kcalAuto > 0 ? `자동 ${kcalAuto}` : k === "servingG" ? "100" : "0"}
              value={vals[k]}
              onChange={(e) => setVals({ ...vals, [k]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <label className="font-copy" style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 6 }}>
        <input type="checkbox" checked={isDrink} onChange={(e) => setIsDrink(e.target.checked)} />
        음료예요 (마시면 물 기록에도 더해요)
      </label>
      <p className="panel-card__meta font-copy" style={{ margin: "6px 0 0" }}>
        칼로리를 비우면 탄수화물·단백질·지방으로 계산해요. 내 계정에만 저장돼요.
      </p>
      <div className="panel-actions-row">
        <button type="button" className="pixel-btn pixel-btn--ghost font-pixel" onClick={onCancel}>
          취소
        </button>
        <button type="submit" className="pixel-btn pixel-btn--mint font-pixel" disabled={busy || !name.trim()}>
          {busy ? "저장 중…" : "등록하고 추가"}
        </button>
      </div>
    </form>
  );
}

/** 하루 영양 육각형: 기준(100%) 링과 권장 범위 띠 위에 오늘 섭취를 그린다. */
export function NutrientRadar({ axes }: { axes: RadarAxisDto[] }) {
  if (!axes || axes.length !== 6) return null;
  const W = 300;
  const H = 230;
  const cx = W / 2;
  const cy = 112;
  const R = 78; // 150% 지점
  const pt = (i: number, pct: number) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 6;
    const r = (Math.min(150, Math.max(0, pct)) / 150) * R;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as const;
  };
  const poly = (pcts: number[]) => pcts.map((p, i) => pt(i, p).map((v) => v.toFixed(1)).join(",")).join(" ");
  const ring = (pct: number) => poly(axes.map(() => pct));
  const over = (a: RadarAxisDto) => (a.kind === "limit" ? a.pct > 100 : a.kind === "range" && a.band ? a.pct > a.band[1] : false);
  return (
    <figure style={{ margin: "8px 0 0" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="오늘 영양 육각형 그래프">
        {[50, 100, 150].map((p) => (
          <polygon
            key={p}
            points={ring(p)}
            fill="none"
            stroke={p === 100 ? "#62d2c8" : "#3a4354"}
            strokeWidth={p === 100 ? 1.5 : 1}
            strokeDasharray={p === 100 ? "4 3" : undefined}
          />
        ))}
        {axes.map((_, i) => {
          const [x, y] = pt(i, 150);
          return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#3a4354" strokeWidth={1} />;
        })}
        <polygon points={poly(axes.map((a) => a.pct))} fill="rgba(255,179,107,0.35)" stroke="#ffb36b" strokeWidth={2} />
        {axes.map((a, i) => {
          const [x, y] = pt(i, a.pct);
          return <circle key={a.key} cx={x} cy={y} r={3} fill={over(a) ? "#e57373" : "#ffb36b"} />;
        })}
        {axes.map((a, i) => {
          const [x, y] = pt(i, 182);
          const anchor = Math.abs(x - cx) < 4 ? "middle" : x > cx ? "start" : "end";
          return (
            <text key={a.key} x={x} y={y} textAnchor={anchor} fontSize={11} fill={over(a) ? "#e57373" : "#c9d1dc"}>
              <tspan x={x} dy={-2}>
                {a.label}
              </tspan>
              <tspan x={x} dy={13} fontSize={10} fill="#93a0b4">
                {a.value}
                {a.unit} · {a.pct}%
              </tspan>
            </text>
          );
        })}
      </svg>
      <figcaption className="panel-card__meta font-copy" style={{ fontSize: 11 }}>
        점선 = 하루 기준(탄·단·지는 권장 비율 가운데, 당류·나트륨은 상한, 물은 내 목표). 빨간 점은 기준을 넘은 항목이에요. 2020 한국인 영양소 섭취기준
      </figcaption>
    </figure>
  );
}

/** 사진 인식이 안 된 이유 → 입력칸 위 빨간 안내 */
export function visionErrorNote(e: VisionErrorKey): string {
  switch (e) {
    case "ollama_unreachable":
      return "Ollama에 연결하지 못했어요. 터미널에서 `ollama serve`로 켠 뒤 다시 시도해 주세요. 그동안은 검색하거나 직접 입력해 주세요.";
    case "model_missing":
      return "사진 인식 모델이 설치돼 있지 않아요. 터미널에서 `ollama pull gemma4:e4b`를 실행해 주세요.";
    case "no_vision":
      return "지금 모델이 사진을 볼 수 없어요. Ollama를 최신 버전으로 업데이트하거나 이미지 지원 모델로 바꿔 주세요.";
    case "timeout":
      return "사진 인식이 너무 오래 걸렸어요. 모델을 처음 불러올 때 느릴 수 있어요. 한 번 더 시도해 주세요.";
    default:
      return "사진에서 음식을 알아보지 못했어요. 검색하거나 직접 입력해 주세요.";
  }
}

/**
 * 올리기 전에 브라우저에서 JPG로 바꾸고 긴 변 1280px로 줄인다.
 * (아이폰 HEIC → 사파리에서는 열려서 JPG로 바뀜, 큰 사진 5MB 제한·인식 속도 문제도 해결)
 * 열 수 없는 형식이면 null.
 */
export async function preparePhoto(file: File, maxSide = 1280): Promise<File | null> {
  try {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error("decode_failed"));
        im.src = url;
      });
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
      if (!blob) return null;
      const base = file.name.replace(/\.[^.]+$/, "") || "meal";
      return new File([blob], `${base}.jpg`, { type: "image/jpeg" });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return null;
  }
}

function VisionCheckNote({ check }: { check: VisionCheckDto }) {
  const lines: [boolean | null, string][] = [
    [check.reachable, check.reachable ? `Ollama 연결됨${check.version ? ` (v${check.version})` : ""}` : `Ollama 연결 안 됨 (${check.ollamaUrl}) → ollama serve`],
    [check.reachable ? check.installed : null, check.installed ? `${check.model} 설치됨` : `${check.model} 없음 → ollama pull ${check.model}`],
    [check.installed ? check.vision : null, check.vision ? "사진(이미지) 입력 지원" : check.vision === false ? "이 모델/버전은 사진을 못 봐요 → Ollama 업데이트" : "이미지 지원 여부 확인 못 함"],
  ];
  return (
    <ul className="font-copy" style={{ margin: "4px 0 0", paddingLeft: 16, fontSize: 12 }} role="status">
      {lines.map(([ok, text], i) =>
        ok === null && i > 0 && !check.reachable ? null : (
          <li key={i} style={{ color: ok ? "#62d2c8" : "#e57373" }}>
            {ok ? "✓ " : "✗ "}
            {text}
          </li>
        )
      )}
    </ul>
  );
}
