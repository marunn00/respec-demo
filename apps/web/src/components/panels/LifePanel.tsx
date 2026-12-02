"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  computeFriendCompat,
  createLifeReading,
  formatApiError,
  getLifeReadings,
  getPetMemories,
  listFriends,
} from "@/lib/apiClient";
import type { SpeechBubbleState } from "@/hooks/useGameState";
import type { FriendSummary } from "@/lib/friends";
import type { LifeReadingKind, LifeReadingSummary } from "@/lib/life";
import type { PetMemorySummary } from "@/lib/llm/agent";
import type { PetSummary } from "@/lib/pets";
import {
  ELEMENT_COLORS,
  ELEMENT_EASY_LABELS,
  previewKoreanSolarTime,
  STRENGTH_EASY_LABELS,
  TEN_GOD_GROUP_EASY,
  TEN_GOD_GROUPS,
  type CalendarType,
  type CompatibilityResult,
  type FiveElement,
  type PillarDetail,
  type SajuProfile,
} from "@/lib/sajuMeta";
import type { UserSummary } from "@/lib/users";
import type { VfxKind } from "@/scene/petBillboard";
import { PixelIcon } from "../hud/PixelIcon";
import { shouldApplyAsyncResult } from "./EvolutionPanel";

export function createInitialLifePanelState(): {
  readings: LifeReadingSummary[];
  memories: PetMemorySummary[];
  latestCompat: {
    compatibility: CompatibilityResult;
    label: string;
    summary?: string;
  } | null;
  topic: string;
  targetName: string;
  targetBirthDate: string;
  targetBirthHour: string;
  targetBirthMinute: string;
  targetCalendarType: CalendarType;
  targetIsLeapMonth: boolean;
} {
  return {
    readings: [],
    memories: [],
    latestCompat: null,
    topic: "",
    targetName: "",
    targetBirthDate: "",
    targetBirthHour: "",
    targetBirthMinute: "",
    targetCalendarType: "solar",
    targetIsLeapMonth: false,
  };
}

export interface LifePanelProps {
  nickname: string;
  user: UserSummary | null;
  pet: PetSummary | null;
  pets: PetSummary[];
  refreshKey?: number;
  onSelectPet: (petId: number) => void;
  onRefresh: () => Promise<void>;
  onTriggerVfx: (petId: number, kind: VfxKind) => void;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onError: (msg: string) => void;
}

const ELEMENT_NATURE_SHORT: Record<FiveElement, string> = {
  wood: "나무",
  fire: "불",
  earth: "흙",
  metal: "쇠",
  water: "물",
};

const ELEMENT_META: Array<{
  key: FiveElement;
  label: string;
  short: string;
  color: string;
}> = [
  { key: "wood", label: "나무 · 목", short: "목", color: ELEMENT_COLORS.wood },
  { key: "fire", label: "불 · 화", short: "화", color: ELEMENT_COLORS.fire },
  { key: "earth", label: "흙 · 토", short: "토", color: ELEMENT_COLORS.earth },
  { key: "metal", label: "쇠 · 금", short: "금", color: ELEMENT_COLORS.metal },
  { key: "water", label: "물 · 수", short: "수", color: ELEMENT_COLORS.water },
];

const KIND_LABELS: Record<LifeReadingKind, string> = {
  saju: "오늘 사주",
  love: "연애·인연",
  compat: "사주 궁합",
};

function parseOptionalIntInput(
  raw: string,
  min: number,
  max: number
): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isInteger(num) || num < min || num > max) return null;
  return num;
}

export function findLatestSajuProfile(
  readings: readonly LifeReadingSummary[]
): SajuProfile | null {
  const match = readings.find((r) => Boolean(r?.sajuData?.saju?.elements));
  return match?.sajuData?.saju ?? null;
}

/** Selects the requested historical LifeReading or falls back to the latest item. */
export function selectActiveLifeReading(
  readings: readonly LifeReadingSummary[],
  selectedId: number | null
): LifeReadingSummary | null {
  if (readings.length === 0) return null;
  if (selectedId !== null) {
    const matched = readings.find((r) => r.id === selectedId);
    if (matched) return matched;
  }
  return readings[0];
}

function BirthDateTimeFields({
  title,
  birthDate,
  onBirthDateChange,
  birthHour,
  onBirthHourChange,
  birthMinute,
  onBirthMinuteChange,
  calendarType,
  onCalendarTypeChange,
  isLeapMonth,
  onIsLeapMonthChange,
  requiredDate = false,
  hourPlaceholder = "모르면 비움",
}: {
  title: string;
  birthDate: string;
  onBirthDateChange: (val: string) => void;
  birthHour: string;
  onBirthHourChange: (val: string) => void;
  birthMinute: string;
  onBirthMinuteChange: (val: string) => void;
  calendarType: CalendarType;
  onCalendarTypeChange: (val: CalendarType) => void;
  isLeapMonth: boolean;
  onIsLeapMonthChange: (val: boolean) => void;
  requiredDate?: boolean;
  hourPlaceholder?: string;
}) {
  const parsedHour = parseOptionalIntInput(birthHour, 0, 23);
  const parsedMinute =
    birthMinute.trim() === "" ? 0 : parseOptionalIntInput(birthMinute, 0, 59);
  const solarPreview = useMemo(
    () =>
      parsedHour !== null && parsedMinute !== null
        ? previewKoreanSolarTime(parsedHour, parsedMinute)
        : null,
    [parsedHour, parsedMinute]
  );

  return (
    <div className="birth-group">
      <div className="panel-card__row">
        <span className="field-label font-pixel">
          {title} {requiredDate ? "*" : ""}
        </span>
        <div className="calendar-toggle" role="group" aria-label={`${title} 양력 음력 선택`}>
          <button
            type="button"
            className={`calendar-toggle__btn font-pixel ${
              calendarType === "solar" ? "is-active" : ""
            }`}
            onClick={() => {
              onCalendarTypeChange("solar");
              onIsLeapMonthChange(false);
            }}
          >
            양력
          </button>
          <button
            type="button"
            className={`calendar-toggle__btn font-pixel ${
              calendarType === "lunar" ? "is-active" : ""
            }`}
            onClick={() => onCalendarTypeChange("lunar")}
          >
            음력
          </button>
          {calendarType === "lunar" ? (
            <label className="leap-check font-pixel">
              <input
                type="checkbox"
                checked={isLeapMonth}
                onChange={(e) => onIsLeapMonthChange(e.target.checked)}
              />
              <span>윤달</span>
            </label>
          ) : null}
        </div>
      </div>

      <div className="entry-row-2">
        <label className="field-block">
          <span className="field-label font-pixel">
            생년월일 ({calendarType === "lunar" ? "음력" : "양력"})
          </span>
          <input
            type="text"
            className="pixel-input font-copy"
            value={birthDate}
            onChange={(e) => onBirthDateChange(e.target.value)}
            placeholder="YYYY-MM-DD"
          />
        </label>

        <div className="field-block">
          <span className="field-label font-pixel">태어난 시각 (시·분)</span>
          <div className="time-pair">
            <input
              type="number"
              min={0}
              max={23}
              aria-label={`${title} 시`}
              className="pixel-input font-copy"
              value={birthHour}
              onChange={(e) => onBirthHourChange(e.target.value)}
              placeholder={hourPlaceholder}
            />
            <span className="time-pair__sep font-pixel">:</span>
            <input
              type="number"
              min={0}
              max={59}
              aria-label={`${title} 분`}
              className="pixel-input font-copy"
              value={birthMinute}
              onChange={(e) => onBirthMinuteChange(e.target.value)}
              placeholder="00분"
              disabled={birthHour.trim() === ""}
            />
          </div>
        </div>
      </div>

      <p className="field-hint font-copy">
        {solarPreview
          ? `한국 진태양시(-30분) → ${solarPreview.correctedTime} · ${solarPreview.sijinName}(${solarPreview.sijinHanja} ${solarPreview.sijinRange})${solarPreview.isYajasi ? " · 야자시" : ""}`
          : "시·분 미상 시 비워 두면 삼주(년·월·일주) 기준으로 분석합니다."}
      </p>
    </div>
  );
}

function WongukPillarColumn({
  pillar,
  expanded,
}: {
  pillar: PillarDetail | null;
  expanded: boolean;
}) {
  if (!pillar) {
    return (
      <div
        className={`wonguk-col wonguk-col--empty ${
          expanded ? "" : "wonguk-col--compact"
        }`}
      >
        <div className="wonguk-col__head font-pixel">시주</div>
        {expanded ? <div className="wonguk-cell font-pixel">-</div> : null}
        <div className="wonguk-char wonguk-char--empty font-pixel">
          <span>미상</span>
        </div>
        <div className="wonguk-char wonguk-char--empty font-pixel">
          <span>미상</span>
        </div>
        {expanded ? (
          <>
            <div className="wonguk-cell font-pixel">-</div>
            <div className="wonguk-cell font-pixel">-</div>
            <div className="wonguk-cell font-pixel">-</div>
          </>
        ) : null}
      </div>
    );
  }

  const isDay = pillar.key === "day";
  const stemColor = ELEMENT_COLORS[pillar.stem.element];
  const branchColor = ELEMENT_COLORS[pillar.branch.element];

  return (
    <div
      className={`wonguk-col ${isDay ? "wonguk-col--day" : ""} ${
        expanded ? "" : "wonguk-col--compact"
      }`}
    >
      <div className="wonguk-col__head font-pixel">
        {pillar.label}
        {isDay ? " ★" : ""}
      </div>
      {expanded ? (
        <div
          className={`wonguk-cell font-pixel ${isDay ? "wonguk-cell--ilgan" : ""}`}
        >
          {pillar.stem.tenGod}
        </div>
      ) : null}
      <div
        className="wonguk-char"
        style={{
          borderColor: stemColor,
          backgroundColor: `${stemColor}1f`,
        }}
      >
        <span className="wonguk-char__hanja" style={{ color: stemColor }}>
          {pillar.stem.hanja}
        </span>
        <span className="wonguk-char__meta font-pixel">
          {pillar.stem.char} · {ELEMENT_NATURE_SHORT[pillar.stem.element]}
        </span>
      </div>
      <div
        className="wonguk-char"
        style={{
          borderColor: branchColor,
          backgroundColor: `${branchColor}1f`,
        }}
      >
        <span className="wonguk-char__hanja" style={{ color: branchColor }}>
          {pillar.branch.hanja}
        </span>
        <span className="wonguk-char__meta font-pixel">
          {pillar.branch.char} · {ELEMENT_NATURE_SHORT[pillar.branch.element]}
        </span>
      </div>
      {expanded ? (
        <>
          <div className="wonguk-cell font-pixel">{pillar.branch.tenGod}</div>
          <div className="wonguk-cell wonguk-cell--stage font-pixel">
            {pillar.branch.twelveStage}
          </div>
          <div className="wonguk-cell wonguk-cell--hidden font-pixel">
            {pillar.branch.hiddenStems.join("·")}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** 4-pillar Saju summary card (easy everyday view by default, with optional expert Manseryeok toggle). */
export function SajuWongukCard({
  saju,
  defaultExpanded = false,
}: {
  saju: SajuProfile;
  defaultExpanded?: boolean;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (!saju?.pillars) return null;

  const pillars = saju.pillars;
  const missingList =
    saju.missingElements ??
    ELEMENT_META.filter((m) => (saju.elements?.[m.key] ?? 0) === 0).map(
      (m) => m.key
    );

  return (
    <div className="panel-card wonguk-card">
      <div className="panel-card__row">
        <span className="panel-card__eyebrow font-pixel">
          내 사주 4기둥 ({saju.dayPillar} 일주)
        </span>
        {saju.zodiacAnimal ? (
          <span className="status-tag status-tag--amber font-pixel">
            {saju.zodiacAnimal}
          </span>
        ) : null}
      </div>

      <div className="wonguk-meta-row font-copy">
        <span>양력 {saju.solarDate ?? saju.birthDate}</span>
        {saju.lunarDate ? (
          <span>
            · 음력 {saju.lunarDate.date}
            {saju.lunarDate.isLeapMonth ? " (윤달)" : ""}
          </span>
        ) : null}
        {saju.timeCorrection ? (
          <span>
            · 보정 시각 {saju.timeCorrection.correctedTime} (
            {saju.timeCorrection.sijinName})
          </span>
        ) : null}
      </div>

      {saju.solarTermBoundary ? (
        <p className="wonguk-notice font-copy">
          {saju.solarTermBoundary.note}
        </p>
      ) : null}
      {saju.timeCorrection?.clockNotice ? (
        <p className="wonguk-notice font-copy">
          {saju.timeCorrection.clockNotice}
        </p>
      ) : null}

      <div className="wonguk-table-wrap">
        <div
          className={`wonguk-row-labels font-pixel ${
            expanded ? "" : "wonguk-row-labels--compact"
          }`}
          aria-hidden="true"
        >
          <span>기둥</span>
          {expanded ? <span>천간십성</span> : null}
          <span>하늘</span>
          <span>땅</span>
          {expanded ? (
            <>
              <span>지지십성</span>
              <span>12운성</span>
              <span>지장간</span>
            </>
          ) : null}
        </div>
        <div className="wonguk-grid">
          <WongukPillarColumn pillar={pillars.hour} expanded={expanded} />
          <WongukPillarColumn pillar={pillars.day} expanded={expanded} />
          <WongukPillarColumn pillar={pillars.month} expanded={expanded} />
          <WongukPillarColumn pillar={pillars.year} expanded={expanded} />
        </div>
      </div>

      <div className="chip-grid">
        {saju.strength ? (
          <span className="status-tag status-tag--mint font-pixel">
            에너지: {STRENGTH_EASY_LABELS[saju.strength.band]}
          </span>
        ) : null}
        {saju.yongshin ? (
          <span className="status-tag status-tag--sky font-pixel">
            채우면 좋은 기운: {ELEMENT_EASY_LABELS[saju.yongshin]}
            {saju.heeshin ? ` · ${ELEMENT_EASY_LABELS[saju.heeshin]}` : ""}
          </span>
        ) : null}
        {missingList.length > 0 ? (
          <span className="status-tag status-tag--amber font-pixel">
            비어 있는 기운:{" "}
            {missingList.map((e) => ELEMENT_EASY_LABELS[e]).join("·")}
          </span>
        ) : (
          <span className="status-tag status-tag--mint font-pixel">
            5가지 기운 고루 보유
          </span>
        )}
      </div>

      <button
        type="button"
        className="pixel-btn pixel-btn--ghost wonguk-toggle-btn font-pixel"
        aria-expanded={expanded}
        onClick={() => setExpanded((prev) => !prev)}
      >
        <span>
          {expanded
            ? "전문 만세력 접기"
            : "전문 만세력 보기 (십성·12운성·지장간)"}
        </span>
        <PixelIcon name="chevronRight" size={11} />
      </button>

      {expanded ? (
        <div className="wonguk-expert-box">
          {saju.strength ? (
            <div className="chip-grid">
              <span className="status-tag status-tag--mint font-pixel">
                원국 강약: {saju.strength.band} ({saju.strength.score}점 ·{" "}
                {saju.strength.deukryeong ? "득령" : "실령"}·
                {saju.strength.deukji ? "득지" : "실지"}·
                {saju.strength.deukse ? "득세" : "실세"})
              </span>
              {saju.yongshin ? (
                <span className="status-tag status-tag--sky font-pixel">
                  용신 {ELEMENT_EASY_LABELS[saju.yongshin]}
                  {saju.heeshin ? ` · 희신 ${ELEMENT_EASY_LABELS[saju.heeshin]}` : ""}
                </span>
              ) : null}
            </div>
          ) : null}

          {saju.interactions && saju.interactions.length > 0 ? (
            <div className="wonguk-interactions">
              <span className="field-label font-pixel">원국 합·충 작용</span>
              <div className="chip-grid">
                {saju.interactions.map((it, idx) => (
                  <span
                    key={`${it.kind}-${it.label}-${idx}`}
                    className={`status-tag font-pixel ${
                      it.kind === "지지육충"
                        ? "status-tag--amber"
                        : "status-tag--sky"
                    }`}
                  >
                    {it.label} · {it.positions.join("·")}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function FiveElementsChart({ saju }: { saju: SajuProfile }) {
  const elements = saju?.elements;
  if (!elements) return null;

  const total = Math.max(
    1,
    ELEMENT_META.reduce((acc, item) => acc + (elements[item.key] ?? 0), 0)
  );
  const missingList =
    saju.missingElements ??
    ELEMENT_META.filter((m) => (elements[m.key] ?? 0) === 0).map((m) => m.key);

  return (
    <div className="panel-card">
      <div className="panel-card__row">
        <span className="panel-card__eyebrow font-pixel">
          내 사주 5가지 기운 ({saju.dayPillar} 일주)
        </span>
        <span className="status-tag status-tag--mint font-pixel">
          강함: {ELEMENT_EASY_LABELS[saju.dominant]} /{" "}
          {missingList.length > 0
            ? `비어있음: ${missingList.map((e) => ELEMENT_EASY_LABELS[e]).join("·")}`
            : `보완: ${ELEMENT_EASY_LABELS[saju.lacking]}`}
        </span>
      </div>

      <div className="elements-chart">
        {ELEMENT_META.map((item) => {
          const val = elements[item.key] ?? 0;
          const pct = Math.min(100, Math.round((val / total) * 100));
          return (
            <div key={item.key} className="elements-row">
              <span className="elements-row__label font-pixel">
                {item.label}
              </span>
              <div className="elements-row__track">
                <div
                  className="elements-row__fill"
                  style={{
                    width: `${val > 0 ? Math.max(10, pct) : 0}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>
              <span className="elements-row__val font-pixel">
                {val} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>

      {saju.tenGodGroups ? (
        <div className="tengod-grid">
          {TEN_GOD_GROUPS.map((group) => (
            <div key={group} className="tengod-pill font-pixel">
              <span>{TEN_GOD_GROUP_EASY[group].label}</span>
              <strong>{saju.tenGodGroups?.[group] ?? 0}</strong>
              <small className="tengod-pill__sub">{group}</small>
            </div>
          ))}
        </div>
      ) : null}

      <div className="saju-pillars font-pixel">
        <span>년주 {saju.yearPillar}</span>
        <span>월주 {saju.monthPillar}</span>
        <span>일주 {saju.dayPillar}</span>
        <span>시주 {saju.hourPillar ?? "미상"}</span>
      </div>
    </div>
  );
}

export function LifePanel({
  nickname,
  user,
  pet,
  pets,
  refreshKey = 0,
  onSelectPet,
  onRefresh,
  onTriggerVfx,
  onShowBubble,
  onError,
}: LifePanelProps) {
  const initialState = useMemo(() => createInitialLifePanelState(), []);
  const [subTab, setSubTab] = useState<"saju" | "love" | "compat" | "memories">(
    "saju"
  );
  const [loading, setLoading] = useState(false);
  const [readings, setReadings] = useState<LifeReadingSummary[]>(
    initialState.readings
  );
  const [memories, setMemories] = useState<PetMemorySummary[]>(
    initialState.memories
  );
  const [friends, setFriends] = useState<FriendSummary[]>([]);
  const [dailyRewardsUsed, setDailyRewardsUsed] = useState(0);
  const [dailyRewardLimit, setDailyRewardLimit] = useState(2);

  const [birthDate, setBirthDate] = useState(user?.birthDate ?? "");
  const [birthHour, setBirthHour] = useState(
    user?.birthHour !== null && user?.birthHour !== undefined
      ? String(user.birthHour)
      : ""
  );
  const [birthMinute, setBirthMinute] = useState(
    user?.birthMinute !== null && user?.birthMinute !== undefined
      ? String(user.birthMinute)
      : ""
  );
  const [calendarType, setCalendarType] = useState<CalendarType>(
    user?.birthCalendar === "lunar" ? "lunar" : "solar"
  );
  const [isLeapMonth, setIsLeapMonth] = useState(
    Boolean(user?.birthIsLeapMonth)
  );
  const [topic, setTopic] = useState(initialState.topic);

  const [compatSource, setCompatSource] = useState<"manual" | "friend">(
    "manual"
  );
  const [selectedFriendNickname, setSelectedFriendNickname] = useState("");
  const [targetName, setTargetName] = useState(initialState.targetName);
  const [targetBirthDate, setTargetBirthDate] = useState(
    initialState.targetBirthDate
  );
  const [targetBirthHour, setTargetBirthHour] = useState(
    initialState.targetBirthHour
  );
  const [targetBirthMinute, setTargetBirthMinute] = useState(
    initialState.targetBirthMinute
  );
  const [targetCalendarType, setTargetCalendarType] = useState<CalendarType>(
    initialState.targetCalendarType
  );
  const [targetIsLeapMonth, setTargetIsLeapMonth] = useState(
    initialState.targetIsLeapMonth
  );

  const [latestCompat, setLatestCompat] = useState<{
    compatibility: CompatibilityResult;
    label: string;
    summary?: string;
  } | null>(initialState.latestCompat);
  const [selectedReadingId, setSelectedReadingId] = useState<number | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const activePetIdRef = useRef<number | null>(pet?.id ?? null);
  activePetIdRef.current = pet?.id ?? null;
  const syncedUserSigRef = useRef<string>("");

  useEffect(() => {
    const reset = createInitialLifePanelState();
    setReadings(reset.readings);
    setMemories(reset.memories);
    setLatestCompat(reset.latestCompat);
    setTopic(reset.topic);
    setTargetName(reset.targetName);
    setTargetBirthDate(reset.targetBirthDate);
    setTargetBirthHour(reset.targetBirthHour);
    setTargetBirthMinute(reset.targetBirthMinute);
    setTargetCalendarType(reset.targetCalendarType);
    setTargetIsLeapMonth(reset.targetIsLeapMonth);
    setSelectedReadingId(null);
  }, [pet?.id]);

  useEffect(() => {
    setSelectedReadingId(null);
  }, [refreshKey]);

  useEffect(() => {
    if (!user) return;
    const sig = `${user.nickname}|${user.birthDate ?? ""}|${user.birthHour ?? ""}|${user.birthMinute ?? ""}|${user.birthCalendar}|${user.birthIsLeapMonth}`;
    if (sig === syncedUserSigRef.current) return;
    syncedUserSigRef.current = sig;

    setBirthDate(user.birthDate ?? "");
    setBirthHour(
      user.birthHour !== null && user.birthHour !== undefined
        ? String(user.birthHour)
        : ""
    );
    setBirthMinute(
      user.birthMinute !== null && user.birthMinute !== undefined
        ? String(user.birthMinute)
        : ""
    );
    setCalendarType(user.birthCalendar === "lunar" ? "lunar" : "solar");
    setIsLeapMonth(Boolean(user.birthIsLeapMonth));
  }, [user]);

  const loadData = useCallback(
    async (isCancelled?: () => boolean) => {
      if (!pet || pet.track !== "life" || pet.category === "companion") {
        setReadings([]);
        setMemories([]);
        return;
      }
      const requestPetId = pet.id;
      setLoading(true);
      try {
        const [readingsRes, memoriesRes, friendsRes] = await Promise.all([
          getLifeReadings(nickname, requestPetId),
          getPetMemories(nickname, requestPetId),
          listFriends(nickname),
        ]);
        if (
          isCancelled?.() ||
          !shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          return;
        }
        setReadings(readingsRes.readings);
        setDailyRewardsUsed(readingsRes.dailyRewardsUsed);
        setDailyRewardLimit(readingsRes.dailyRewardLimit);
        setMemories(memoriesRes.memories);
        setFriends(friendsRes.friends);
        if (friendsRes.friends.length > 0) {
          const firstNick = friendsRes.friends[0].nickname;
          setSelectedFriendNickname((prev) => prev || firstNick);
        }
      } catch (err) {
        if (
          !isCancelled?.() &&
          shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          onErrorRef.current(formatApiError(err));
        }
      } finally {
        if (
          !isCancelled?.() &&
          shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          setLoading(false);
        }
      }
    },
    [nickname, pet]
  );

  useEffect(() => {
    let cancelled = false;
    void loadData(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [pet?.id, pet?.track, nickname, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!pet) {
    return (
      <div className="panel-empty font-copy">
        <p>먼저 상단에서 AI 펫을 입양하거나 선택해 주세요.</p>
      </div>
    );
  }

  if (pet.category === "companion") {
    const readingPets = pets.filter(
      (p) => p.track === "life" && p.category !== "companion"
    );
    return (
      <div className="panel-section">
        <div className="panel-notice font-copy">
          <p style={{ margin: 0 }}>
            <strong>{pet.name}</strong>은 반려동물 돌봄·훈련·건강 관찰에 특화된 애완동물 도움 펫이에요.
          </p>
          <p style={{ margin: "6px 0 0", color: "var(--text-muted)" }}>
            말풍선 선택지와 하단 [루틴] 탭에서 반려동물 돌봄·훈련을 관리해 보세요. 사주·궁합 풀이는 사주 펫에서 확인할 수 있어요.
          </p>
        </div>
        {readingPets.length > 0 ? (
          <div className="chip-grid">
            {readingPets.map((lp) => (
              <button
                key={lp.id}
                type="button"
                className="pixel-chip font-pixel"
                onClick={() => onSelectPet(lp.id)}
              >
                {lp.name} (Lv.{lp.level})
              </button>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  if (pet.track !== "life") {
    const lifePets = pets.filter((p) => p.track === "life");
    return (
      <div className="panel-section">
        <div className="panel-notice font-copy">
          <p style={{ margin: 0 }}>
            현재 선택한 <strong>{pet.name}</strong>은 목표 트랙 펫이에요.
          </p>
          <p style={{ margin: "6px 0 0", color: "var(--text-muted)" }}>
            사주·연애·궁합 풀이는 라이프 트랙 펫에서 확인할 수 있습니다.
          </p>
        </div>
        {lifePets.length > 0 ? (
          <div className="field-block">
            <span className="field-label font-pixel">
              라이프 트랙 펫으로 전환
            </span>
            <div className="chip-grid">
              {lifePets.map((lp) => (
                <button
                  key={lp.id}
                  type="button"
                  className="pixel-chip font-pixel"
                  onClick={() => onSelectPet(lp.id)}
                >
                  {lp.name} (Lv.{lp.level})
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  const handleGenerateReading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (subTab === "memories") return;

    setBusy(true);
    try {
      if (subTab === "compat" && compatSource === "friend") {
        if (!selectedFriendNickname) {
          onErrorRef.current("궁합을 볼 친구를 먼저 선택해 주세요.");
          return;
        }
        const res = await computeFriendCompat(
          nickname,
          selectedFriendNickname,
          pet.id
        );
        setLatestCompat({
          compatibility: res.compatibility,
          label: `${res.friend.nickname}님과의 궁합`,
          summary: res.reading?.summaryText,
        });
        onTriggerVfx(pet.id, "celebrate");
        onShowBubble({
          petId: pet.id,
          petName: pet.name,
          text: `${res.friend.nickname}님과의 궁합 점수는 ${res.compatibility.score}점이야!`,
          factBadge: `궁합 ${res.compatibility.score}점`,
          isThinking: false,
          isProactive: false,
        });
        await Promise.all([loadData(), onRefresh()]);
        return;
      }

      if (birthHour.trim() !== "") {
        const h = parseOptionalIntInput(birthHour, 0, 23);
        if (h === null) {
          onErrorRef.current("태어난 시는 0~23 사이의 숫자로 입력해 주세요.");
          return;
        }
        if (
          birthMinute.trim() !== "" &&
          parseOptionalIntInput(birthMinute, 0, 59) === null
        ) {
          onErrorRef.current("태어난 분은 0~59 사이의 숫자로 입력해 주세요.");
          return;
        }
      }

      if (subTab === "compat" && !targetBirthDate.trim()) {
        onErrorRef.current("상대방 생년월일(YYYY-MM-DD)을 입력해 주세요.");
        return;
      }

      if (
        (subTab === "compat" || (subTab === "love" && targetBirthDate.trim())) &&
        targetBirthHour.trim() !== ""
      ) {
        const th = parseOptionalIntInput(targetBirthHour, 0, 23);
        if (th === null) {
          onErrorRef.current("상대방 태어난 시는 0~23 사이로 입력해 주세요.");
          return;
        }
        if (
          targetBirthMinute.trim() !== "" &&
          parseOptionalIntInput(targetBirthMinute, 0, 59) === null
        ) {
          onErrorRef.current("상대방 태어난 분은 0~59 사이로 입력해 주세요.");
          return;
        }
      }

      const myHour =
        birthHour.trim() === "" ? null : Number(birthHour.trim());
      const myMinute =
        myHour === null
          ? null
          : birthMinute.trim() === ""
            ? 0
            : Number(birthMinute.trim());

      const targetHour =
        targetBirthHour.trim() === "" ? null : Number(targetBirthHour.trim());
      const targetMinute =
        targetHour === null
          ? null
          : targetBirthMinute.trim() === ""
            ? 0
            : Number(targetBirthMinute.trim());

      const outcome = await createLifeReading(nickname, pet.id, {
        kind: subTab,
        birthDate: birthDate.trim() || undefined,
        birthHour: myHour,
        birthMinute: myMinute,
        birthCalendar: calendarType,
        birthIsLeapMonth: calendarType === "lunar" ? isLeapMonth : false,
        saveBirthProfile: true,
        targetName: targetName.trim() || undefined,
        targetBirthDate: targetBirthDate.trim() || undefined,
        targetBirthHour: targetHour,
        targetBirthMinute: targetMinute,
        targetBirthCalendar: targetCalendarType,
        targetBirthIsLeapMonth:
          targetCalendarType === "lunar" ? targetIsLeapMonth : false,
        topic: topic.trim() || undefined,
      });

      if (outcome.compatibility) {
        setLatestCompat({
          compatibility: outcome.compatibility,
          label: `${targetName.trim() || "상대방"}과의 궁합`,
          summary: outcome.reading.summaryText,
        });
      }

      onTriggerVfx(pet.id, "celebrate");
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: outcome.reading.summaryText,
        factBadge: outcome.rewarded
          ? `+${outcome.rewardPoints}P / +${outcome.rewardXp}XP`
          : KIND_LABELS[subTab],
        isThinking: false,
        isProactive: false,
      });
      setSelectedReadingId(outcome.reading.id);
      await Promise.all([loadData(), onRefresh()]);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const activeReading = selectActiveLifeReading(readings, selectedReadingId);
  const latestSaju =
    activeReading?.sajuData?.saju ?? findLatestSajuProfile(readings);
  const activeReport = activeReading?.sajuData?.report ?? null;
  const activeDaily = activeReading?.sajuData?.dailyFortune ?? null;

  return (
    <div className="panel-section">
      {/* Daily Reward Meter */}
      <div className="panel-card">
        <div className="panel-card__row">
          <div>
            <div className="panel-card__eyebrow font-pixel">
              {pet.name} · 일일 리딩 보상
            </div>
            <p className="panel-card__meta font-copy" style={{ margin: 0 }}>
              하루 최대 {dailyRewardLimit}회까지 포인트(+15P)와 XP(+30)가 지급됩니다.
            </p>
          </div>
          <span
            className={`status-tag font-pixel ${
              dailyRewardsUsed >= dailyRewardLimit
                ? "status-tag--amber"
                : "status-tag--mint"
            }`}
          >
            {dailyRewardsUsed} / {dailyRewardLimit}
          </span>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="panel-tabs" role="tablist">
        {(
          [
            { id: "saju", label: "오늘 사주" },
            { id: "love", label: "연애·인연" },
            { id: "compat", label: "궁합 보기" },
            { id: "memories", label: `기억 (${memories.length})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={subTab === tab.id}
            className={`pixel-chip font-pixel ${
              subTab === tab.id ? "is-active" : ""
            }`}
            onClick={() => setSubTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Highlighted Analysis Report Card */}
      {subTab !== "memories" && activeReading ? (
        <article className="panel-card panel-card--accent report-card">
          <div className="panel-card__row">
            <div className="report-card__badges">
              <span className="status-tag status-tag--amber font-pixel">
                {KIND_LABELS[activeReading.kind]} 리포트
              </span>
              {activeReading.topic ? (
                <span className="status-tag status-tag--sky font-pixel">
                  {activeReading.topic}
                </span>
              ) : null}
              {activeDaily ? (
                <span className="status-tag status-tag--mint font-pixel">
                  오늘 흐름 · {activeDaily.theme}
                </span>
              ) : null}
            </div>
            <span className="report-card__date font-pixel">
              {new Date(activeReading.createdAt).toLocaleDateString("ko-KR")}
            </span>
          </div>

          {activeReport?.headline ? (
            <h3 className="report-card__headline font-copy">
              {activeReport.headline}
            </h3>
          ) : null}

          <p className="report-card__body font-copy">
            {activeReading.summaryText}
          </p>

          {activeReport && activeReport.sections.length > 0 ? (
            <div className="report-sections">
              {activeReport.sections.map((sec, idx) => (
                <div key={`${sec.title}-${idx}`} className="report-section">
                  <div className="panel-card__row">
                    <span className="report-section__title font-pixel">
                      {sec.title}
                    </span>
                    {sec.badge ? (
                      <span className="status-tag status-tag--sky font-pixel">
                        {sec.badge}
                      </span>
                    ) : null}
                  </div>
                  <p className="report-section__body font-copy">{sec.body}</p>
                </div>
              ))}
            </div>
          ) : null}

          {activeReading.sajuData?.compatibility ? (
            <div className="chip-grid">
              <span className="status-tag status-tag--amber font-pixel">
                궁합 {activeReading.sajuData.compatibility.score}점
              </span>
              {activeReading.sajuData.compatibility.synergyElements.map((el) => (
                <span
                  key={`rep-syn-${el}`}
                  className="status-tag status-tag--mint font-pixel"
                >
                  시너지: {ELEMENT_EASY_LABELS[el]}
                </span>
              ))}
              {activeReading.sajuData.compatibility.cautionElements.map((el) => (
                <span
                  key={`rep-cau-${el}`}
                  className="status-tag status-tag--sky font-pixel"
                >
                  조율: {ELEMENT_EASY_LABELS[el]}
                </span>
              ))}
            </div>
          ) : null}
        </article>
      ) : null}

      {/* Traditional 4-Pillar Manseryeok Wonguk Chart */}
      {latestSaju ? <SajuWongukCard saju={latestSaju} /> : null}

      {/* Five Elements & Ten-God Balance Chart */}
      {latestSaju ? <FiveElementsChart saju={latestSaju} /> : null}

      {/* Reading / Compat Generator Form OR Memory Viewer */}
      {subTab === "memories" ? (
        <div className="panel-card">
          <div className="panel-card__eyebrow font-pixel">
            {pet.name}이 기억하는 사실
          </div>
          {memories.length === 0 ? (
            <p className="panel-card__meta font-copy">
              아직 저장된 기억이 없어요. 대화를 나누면 중요한 사실을 기억합니다.
            </p>
          ) : (
            <div className="memory-list">
              {memories.map((mem) => (
                <div key={mem.id} className="memory-item">
                  <div className="memory-item__head font-pixel">
                    <span>{mem.key}</span>
                    <span>중요도 {mem.importance}</span>
                  </div>
                  <p className="memory-item__body font-copy">{mem.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <form className="panel-card" onSubmit={handleGenerateReading}>
          <div className="panel-card__eyebrow font-pixel">
            {KIND_LABELS[subTab]} 생성
          </div>

          {subTab === "compat" ? (
            <div className="track-tabs">
              <button
                type="button"
                className={`track-tab font-pixel ${
                  compatSource === "manual" ? "is-active" : ""
                }`}
                onClick={() => setCompatSource("manual")}
              >
                직접 생일 입력
              </button>
              <button
                type="button"
                className={`track-tab font-pixel ${
                  compatSource === "friend" ? "is-active" : ""
                }`}
                onClick={() => setCompatSource("friend")}
              >
                친구 선택 ({friends.length})
              </button>
            </div>
          ) : null}

          {subTab === "compat" && compatSource === "friend" ? (
            <div className="field-block">
              <span className="field-label font-pixel">궁합 볼 친구 선택</span>
              {friends.length === 0 ? (
                <p className="field-hint font-copy">
                  등록된 친구가 없습니다. 친구 패널에서 먼저 친구를 추가해 보세요.
                </p>
              ) : (
                <div className="chip-grid">
                  {friends.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`pixel-chip font-pixel ${
                        selectedFriendNickname === f.nickname ? "is-active" : ""
                      }`}
                      onClick={() => setSelectedFriendNickname(f.nickname)}
                    >
                      {f.nickname}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              <BirthDateTimeFields
                title="내 출생 정보"
                birthDate={birthDate}
                onBirthDateChange={setBirthDate}
                birthHour={birthHour}
                onBirthHourChange={(val) => {
                  setBirthHour(val);
                  if (val.trim() === "") setBirthMinute("");
                }}
                birthMinute={birthMinute}
                onBirthMinuteChange={setBirthMinute}
                calendarType={calendarType}
                onCalendarTypeChange={setCalendarType}
                isLeapMonth={isLeapMonth}
                onIsLeapMonthChange={setIsLeapMonth}
              />

              {subTab === "compat" || subTab === "love" ? (
                <>
                  <label className="field-block">
                    <span className="field-label font-pixel">
                      상대방 이름/별명{" "}
                      {subTab === "love" ? "(선택)" : ""}
                    </span>
                    <input
                      type="text"
                      className="pixel-input font-copy"
                      maxLength={30}
                      value={targetName}
                      onChange={(e) => setTargetName(e.target.value)}
                      placeholder="예: 지수"
                    />
                  </label>
                  <BirthDateTimeFields
                    title="상대 출생 정보"
                    birthDate={targetBirthDate}
                    onBirthDateChange={setTargetBirthDate}
                    birthHour={targetBirthHour}
                    onBirthHourChange={(val) => {
                      setTargetBirthHour(val);
                      if (val.trim() === "") setTargetBirthMinute("");
                    }}
                    birthMinute={targetBirthMinute}
                    onBirthMinuteChange={setTargetBirthMinute}
                    calendarType={targetCalendarType}
                    onCalendarTypeChange={setTargetCalendarType}
                    isLeapMonth={targetIsLeapMonth}
                    onIsLeapMonthChange={setTargetIsLeapMonth}
                    requiredDate={subTab === "compat"}
                    hourPlaceholder="0~23"
                  />
                </>
              ) : null}

              <label className="field-block">
                <span className="field-label font-pixel">질문 주제 (선택)</span>
                <input
                  type="text"
                  className="pixel-input font-copy"
                  maxLength={60}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="예: 이번 주 시험운 / 협업 궁합"
                />
              </label>
            </>
          )}

          <button
            type="submit"
            className="pixel-btn pixel-btn--mint font-pixel"
            disabled={busy}
          >
            <PixelIcon name="life" size={14} />
            <span>
              {busy ? "만세력 풀이 중..." : `${KIND_LABELS[subTab]} 리딩 실행`}
            </span>
          </button>
        </form>
      )}

      {/* Latest Compat Score Card */}
      {latestCompat ? (
        <div className="panel-card panel-card--accent">
          <div className="panel-card__row">
            <span className="panel-card__eyebrow font-pixel">
              {latestCompat.label}
            </span>
            <span className="compat-score font-pixel">
              {latestCompat.compatibility.score}점
            </span>
          </div>
          <div className="chip-grid" style={{ marginTop: 6 }}>
            {latestCompat.compatibility.synergyElements.map((el) => (
              <span key={`syn-${el}`} className="status-tag status-tag--mint font-pixel">
                시너지: {ELEMENT_EASY_LABELS[el]}
              </span>
            ))}
            {latestCompat.compatibility.cautionElements.map((el) => (
              <span key={`cau-${el}`} className="status-tag status-tag--amber font-pixel">
                조율: {ELEMENT_EASY_LABELS[el]}
              </span>
            ))}
          </div>
          {latestCompat.summary ? (
            <p className="panel-card__meta font-copy" style={{ marginTop: 8 }}>
              {latestCompat.summary}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* Recent Reading Cards */}
      <div className="panel-card">
        <div className="panel-card__eyebrow font-pixel">최근 리딩 기록</div>
        {loading ? (
          <p className="panel-card__meta font-copy">리딩 기록을 불러오는 중...</p>
        ) : readings.length === 0 ? (
          <p className="panel-card__meta font-copy">
            아직 생성한 사주/궁합 리딩이 없어요. 위에서 첫 리딩을 받아 보세요!
          </p>
        ) : (
          <div className="reading-list">
            {readings.slice(0, 8).map((r) => {
              const isSelected = activeReading?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  className={`reading-item reading-item--selectable ${
                    isSelected ? "is-selected" : ""
                  }`}
                  onClick={() => setSelectedReadingId(r.id)}
                >
                  <div className="reading-item__head">
                    <span className="status-tag status-tag--sky font-pixel">
                      {KIND_LABELS[r.kind]}
                    </span>
                    {r.rewarded ? (
                      <span className="status-tag status-tag--amber font-pixel">
                        보상 지급됨
                      </span>
                    ) : null}
                    {r.targetName ? (
                      <span className="reading-item__target font-copy">
                        대상: {r.targetName}
                      </span>
                    ) : null}
                    {r.topic ? (
                      <span className="reading-item__target font-copy">
                        · {r.topic}
                      </span>
                    ) : null}
                  </div>
                  <p className="reading-item__text font-copy">{r.summaryText}</p>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
