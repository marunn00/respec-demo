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
import type { CompatibilityResult, FiveElement, SajuProfile } from "@/lib/saju";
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
} {
  return {
    readings: [],
    memories: [],
    latestCompat: null,
    topic: "",
    targetName: "",
    targetBirthDate: "",
    targetBirthHour: "",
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

const ELEMENT_META: Array<{
  key: FiveElement;
  label: string;
  short: string;
  color: string;
}> = [
  { key: "wood", label: "목(木)", short: "목", color: "#5da978" },
  { key: "fire", label: "화(火)", short: "화", color: "#e57373" },
  { key: "earth", label: "토(土)", short: "토", color: "#f3c15a" },
  { key: "metal", label: "금(金)", short: "금", color: "#9fb6d8" },
  { key: "water", label: "수(水)", short: "수", color: "#6cb4ee" },
];

const ELEMENT_KO: Record<FiveElement, string> = {
  wood: "목(木)",
  fire: "화(火)",
  earth: "토(土)",
  metal: "금(金)",
  water: "수(水)",
};

const KIND_LABELS: Record<LifeReadingKind, string> = {
  saju: "오늘 사주",
  love: "연애·인연",
  compat: "사주 궁합",
};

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

export function FiveElementsChart({ saju }: { saju: SajuProfile }) {
  const elements = saju?.elements;
  if (!elements) return null;

  const total = Math.max(
    1,
    ELEMENT_META.reduce((acc, item) => acc + (elements[item.key] ?? 0), 0)
  );

  return (
    <div className="panel-card">
      <div className="panel-card__row">
        <span className="panel-card__eyebrow font-pixel">
          사주 오행 분포 ({saju.dayPillar} 일주)
        </span>
        <span className="status-tag status-tag--mint font-pixel">
          강: {ELEMENT_KO[saju.dominant]} / 보완: {ELEMENT_KO[saju.lacking]}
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
                    width: `${Math.max(val > 0 ? 10 : 0, pct)}%`,
                    backgroundColor: item.color,
                  }}
                />
              </div>
              <span className="elements-row__val font-pixel">{val}</span>
            </div>
          );
        })}
      </div>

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

  useEffect(() => {
    const reset = createInitialLifePanelState();
    setReadings(reset.readings);
    setMemories(reset.memories);
    setLatestCompat(reset.latestCompat);
    setTopic(reset.topic);
    setTargetName(reset.targetName);
    setTargetBirthDate(reset.targetBirthDate);
    setTargetBirthHour(reset.targetBirthHour);
    setSelectedReadingId(null);
  }, [pet?.id]);

  useEffect(() => {
    setSelectedReadingId(null);
  }, [refreshKey]);

  useEffect(() => {
    if (user?.birthDate && !birthDate) {
      setBirthDate(user.birthDate);
    }
    if (
      user?.birthHour !== null &&
      user?.birthHour !== undefined &&
      !birthHour
    ) {
      setBirthHour(String(user.birthHour));
    }
  }, [user?.birthDate, user?.birthHour]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadData = useCallback(
    async (isCancelled?: () => boolean) => {
      if (!pet || pet.track !== "life") {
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

  const parsedHour = birthHour.trim() === "" ? null : Number(birthHour.trim());
  const parsedTargetHour =
    targetBirthHour.trim() === "" ? null : Number(targetBirthHour.trim());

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

      if (
        (subTab === "compat" || (subTab === "love" && targetBirthDate.trim())) &&
        !targetBirthDate.trim()
      ) {
        onErrorRef.current("상대방 생년월일(YYYY-MM-DD)을 입력해 주세요.");
        return;
      }

      const outcome = await createLifeReading(nickname, pet.id, {
        kind: subTab,
        birthDate: birthDate.trim() || undefined,
        birthHour:
          parsedHour !== null && !Number.isNaN(parsedHour) ? parsedHour : null,
        targetName: targetName.trim() || undefined,
        targetBirthDate: targetBirthDate.trim() || undefined,
        targetBirthHour:
          parsedTargetHour !== null && !Number.isNaN(parsedTargetHour)
            ? parsedTargetHour
            : null,
        topic: topic.trim() || undefined,
      });

      if (outcome.compatibility) {
        setLatestCompat({
          compatibility: outcome.compatibility,
          label: `${targetName.trim() || "상대방"}과의 궁합`,
          summary: outcome.reading.summaryText,
        });
      }

      const activeReading = selectActiveLifeReading(readings, selectedReadingId);
      const displaySaju =
        activeReading?.sajuData?.saju ?? findLatestSajuProfile(readings);

      onTriggerVfx(pet.id, "celebrate");
      void activeReading;
      void displaySaju;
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
              {activeReading.rewarded ? (
                <span className="status-tag status-tag--mint font-pixel">
                  보상 지급됨
                </span>
              ) : null}
            </div>
            <span className="report-card__date font-pixel">
              {new Date(activeReading.createdAt).toLocaleDateString("ko-KR")}
            </span>
          </div>

          <p className="report-card__body font-copy">
            {activeReading.summaryText}
          </p>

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
                  시너지: {ELEMENT_KO[el]}
                </span>
              ))}
              {activeReading.sajuData.compatibility.cautionElements.map((el) => (
                <span
                  key={`rep-cau-${el}`}
                  className="status-tag status-tag--sky font-pixel"
                >
                  보완: {ELEMENT_KO[el]}
                </span>
              ))}
            </div>
          ) : null}
        </article>
      ) : null}

      {/* Five Elements Bar Chart */}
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
              <div className="entry-row-2">
                <label className="field-block">
                  <span className="field-label font-pixel">내 생년월일</span>
                  <input
                    type="text"
                    className="pixel-input font-copy"
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    placeholder="YYYY-MM-DD"
                  />
                </label>
                <label className="field-block">
                  <span className="field-label font-pixel">태어난 시 (0~23)</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    className="pixel-input font-copy"
                    value={birthHour}
                    onChange={(e) => setBirthHour(e.target.value)}
                    placeholder="모르면 비움"
                  />
                </label>
              </div>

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
                  <div className="entry-row-2">
                    <label className="field-block">
                      <span className="field-label font-pixel">
                        상대 생년월일 {subTab === "love" ? "(선택)" : "*"}
                      </span>
                      <input
                        type="text"
                        className="pixel-input font-copy"
                        value={targetBirthDate}
                        onChange={(e) => setTargetBirthDate(e.target.value)}
                        placeholder="YYYY-MM-DD"
                      />
                    </label>
                    <label className="field-block">
                      <span className="field-label font-pixel">
                        상대 태어난 시
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        className="pixel-input font-copy"
                        value={targetBirthHour}
                        onChange={(e) => setTargetBirthHour(e.target.value)}
                        placeholder="0~23"
                      />
                    </label>
                  </div>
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
                시너지: {ELEMENT_KO[el]}
              </span>
            ))}
            {latestCompat.compatibility.cautionElements.map((el) => (
              <span key={`cau-${el}`} className="status-tag status-tag--amber font-pixel">
                보완: {ELEMENT_KO[el]}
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
