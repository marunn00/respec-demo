"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WeeklyRecapDto } from "@/lib/recap";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useGame } from "@/components/game/GameProvider";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Skeleton, LoadingLine } from "@/components/shell/Skeleton";
import { isMealCategory, isSajuCategory } from "@/components/home/homeModel";
import {
  buildWarmthChartPoints,
  describeCommitments,
  fetchWeeklyRecap,
  formatMealsSummary,
  formatMonthDayTimeKo,
  formatRecapSheetTitle,
  formatRecapWeekTag,
  formatWeekRangeKo,
  isSundayEveningKst,
  kstMondayOf,
  kstParts,
  resolveSuggestionAction,
  shiftDateKey,
  weekdayKo,
} from "./weeklyRecapModel";
import styles from "./weeklyRecap.module.css";

/** Pixel-postcard BottomSheet displaying WeeklyRecapDto with week navigation & next-week CTA. */
export function WeeklyRecapSheet({
  open,
  now,
  onClose,
}: {
  open: boolean;
  now: Date;
  onClose: () => void;
}) {
  const { nickname, pets } = useSession();
  const hasSaju = pets.some((p) => ["saju", "compat", "love"].includes(p.category));
  const hasWeather = pets.some((p) => p.category === "weather");
  const sheets = useSheets();
  const game = useGame();
  const currentWeekStart = kstMondayOf(now);
  const [selectedWeek, setSelectedWeek] = useState<string>(currentWeekStart);
  const [recap, setRecap] = useState<WeeklyRecapDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setSelectedWeek(currentWeekStart);
    }
    wasOpen.current = open;
  }, [open, currentWeekStart]);

  const load = useCallback(async () => {
    if (!nickname || !open) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchWeeklyRecap(nickname, selectedWeek);
      setRecap(data);
    } catch {
      setError("주간 엽서를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.");
    } finally {
      setLoading(false);
    }
  }, [nickname, open, selectedWeek]);

  useEffect(() => {
    void load();
  }, [load]);

  const todayKey = kstParts(now).dateKey;
  const trendChart = useMemo(
    () =>
      buildWarmthChartPoints(recap?.warmth.trend ?? [], {
        todayKey,
        currentWarmth: recap?.warmth.current,
      }),
    [recap, todayKey]
  );

  const sundayNow = isSundayEveningKst(now) && selectedWeek === currentWeekStart;
  const canGoNext = selectedWeek < currentWeekStart;

  const handleSuggestionTap = () => {
    if (!recap) return;
    const key = recap.suggestionKey;
    onClose();
    const firstPet = pets[0] ?? null;
    const sajuPet = pets.find((p) => isSajuCategory(p.category)) ?? null;
    const mealPet = pets.find((p) => isMealCategory(p.category)) ?? null;
    const weatherPet = pets.find((p) => p.category === "weather") ?? null;

    if (key === "energy") {
      if (sajuPet) sheets.openSaju(sajuPet.id, "today");
      else if (weatherPet) sheets.openWeather();
      else if (firstPet) sheets.openChat(firstPet.id);
      return;
    }
    if (key === "meal") {
      if (mealPet) sheets.openPanel("meal", mealPet.id);
      else if (firstPet) sheets.openChat(firstPet.id);
      return;
    }
    if (key === "commitment") {
      if (firstPet) sheets.openPet(firstPet.id);
      return;
    }
    if (key === "clash") {
      game.openClash();
      return;
    }
    if (key === "collectible") {
      game.openCollection("all");
      return;
    }
    if (firstPet) sheets.openChat(firstPet.id);
  };

  const mealCopy = recap ? formatMealsSummary(recap.meals, recap.isMinor) : null;
  const commitCopy = recap ? describeCommitments(recap.commitments) : null;
  const actionMeta = recap ? resolveSuggestionAction(recap.suggestionKey) : null;
  const sheetTitle = formatRecapSheetTitle(selectedWeek, currentWeekStart);
  const weekTag = formatRecapWeekTag(selectedWeek, currentWeekStart, sundayNow);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      snaps={[0.92]}
      title={sheetTitle}
      ariaLabel={sheetTitle}
    >
      <div className={styles.sheet}>
        <div className={styles.postcardHero}>
          <span className={styles.airmailEdge} aria-hidden />
          <div className={styles.weekNav}>
            <button
              type="button"
              className={styles.navBtn}
              aria-label="이전 주 엽서 보기"
              onClick={() => setSelectedWeek((w) => shiftDateKey(w, -7))}
            >
              <Icon name="back" size={14} stroke={2.4} />
              <span>이전 주</span>
            </button>

            <div className={styles.weekTitleWrap}>
              <strong className={`${styles.weekRange} rs-pixel`}>
                {formatWeekRangeKo(
                  recap?.weekStart ?? selectedWeek,
                  recap?.weekEnd ?? shiftDateKey(selectedWeek, 6)
                )}
              </strong>
              <span className={styles.weekTag}>{weekTag}</span>
            </div>

            <button
              type="button"
              className={styles.navBtn}
              aria-label="다음 주 엽서 보기"
              disabled={!canGoNext}
              onClick={() => setSelectedWeek((w) => shiftDateKey(w, 7))}
            >
              <span>다음 주</span>
              <Icon name="chevron" size={14} stroke={2.4} />
            </button>
          </div>
        </div>

        {loading && !recap ? (
          <div className={styles.sheet}>
            <LoadingLine text="한 주 이야기를 펼치는 중이에요" />
            <Skeleton height={116} radius={20} />
            <Skeleton height={132} radius={20} />
            <Skeleton height={96} radius={20} />
          </div>
        ) : error ? (
          <div className={styles.card}>
            <p className={styles.emptyNote}>{error}</p>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => void load()}>
              다시 불러오기
            </button>
          </div>
        ) : recap ? (
          <>
            {/* 1. Lamp week grid */}
            <section className={styles.card} aria-label="등불 한 주 기록">
              <div className={styles.cardHead}>
                <h4>등불 한 주 달력</h4>
                <span className={styles.headBadge}>함께한 날 {recap.lamps.activeDays}/7일</span>
              </div>

              <div className={styles.lampGrid}>
                {recap.warmth.trend.map((day) => {
                  const dayNum = Number(day.date.slice(8, 10));
                  return (
                    <div
                      key={day.date}
                      className={`${styles.lampDay} ${day.lit > 0 ? styles.lampDayLit : ""} ${day.shielded ? styles.lampDayShield : ""}`}
                    >
                      <span className={styles.dayDow}>{weekdayKo(day.date)}</span>
                      <span className={`${styles.dayNum} rs-pixel`}>{dayNum}</span>
                      <div
                        className={styles.lampPips}
                        aria-label={
                          day.shielded
                            ? `${weekdayKo(day.date)}요일 쉬어가기 이불 사용`
                            : `${weekdayKo(day.date)}요일 등불 ${day.lit}개`
                        }
                      >
                        {[0, 1, 2].map((idx) => (
                          <span
                            key={idx}
                            className={`${styles.pip} ${idx < day.lit ? styles.pipLit : styles.pipEmpty}`}
                          />
                        ))}
                      </div>
                      {day.shielded ? (
                        <span className={styles.shieldNote} title="쉬어가기 이불" aria-label="쉬어가기 이불">
                          이불
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div className={styles.lampTotals}>
                <span className={styles.pill}>기운 {recap.lamps.energyDays}일</span>
                <span className={styles.pill}>끼니 {recap.lamps.mealDays}일</span>
                <span className={styles.pill}>대화 {recap.lamps.talkDays}일</span>
                {recap.lamps.shieldedDays > 0 ? (
                  <span className={styles.pill}>쉬어가기 이불 {recap.lamps.shieldedDays}일</span>
                ) : null}
              </div>
            </section>

            {/* 2. Warmth trend line */}
            <section className={styles.card} aria-label="온기 변화">
              <div className={styles.cardHead}>
                <h4>온기 흐름</h4>
                <span className={styles.headBadge}>현재 온기 {recap.warmth.current}</span>
              </div>
              <div className={styles.chartWrap}>
                <svg
                  viewBox="0 0 280 92"
                  className={styles.chartSvg}
                  role="img"
                  aria-label="월요일부터 일요일까지의 온기 변화 그래프"
                >
                  <defs>
                    <linearGradient id="recapWarmthArea" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  {trendChart.areaPath ? <path d={trendChart.areaPath} fill="url(#recapWarmthArea)" /> : null}
                  {trendChart.linePath ? (
                    <path
                      d={trendChart.linePath}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                  {trendChart.pendingPath ? (
                    <path
                      d={trendChart.pendingPath}
                      fill="none"
                      stroke="var(--accent)"
                      strokeWidth="2.2"
                      strokeDasharray="4 4"
                      strokeLinecap="round"
                      opacity="0.82"
                    />
                  ) : null}
                  {trendChart.points.map((pt) => {
                    const dotFill =
                      pt.state === "lit"
                        ? "var(--accent)"
                        : pt.state === "shielded"
                          ? "var(--water-soft)"
                          : "var(--surface)";
                    const dotStroke =
                      pt.state === "shielded"
                        ? "var(--water)"
                        : pt.state === "past_empty"
                          ? "var(--line-2)"
                          : "var(--accent)";
                    return (
                      <g key={pt.date}>
                        {pt.state !== "future" ? (
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r={pt.state === "lit" ? 4 : pt.state === "pending" || pt.state === "shielded" ? 3.5 : 3}
                            fill={dotFill}
                            stroke={dotStroke}
                            strokeWidth="2"
                          />
                        ) : null}
                        {pt.showLabel ? (
                          <text
                            x={pt.x}
                            y={Math.max(11, pt.y - 7)}
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="700"
                            fill="var(--ink-2)"
                          >
                            {pt.displayWarmth}
                          </text>
                        ) : null}
                        <text
                          x={pt.x}
                          y={88}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight={pt.state === "pending" ? "700" : undefined}
                          fill={pt.state === "pending" ? "var(--ink-2)" : "var(--muted)"}
                          opacity={pt.state === "future" ? 0.55 : 1}
                        >
                          {pt.dayLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </section>

            {/* 3. Per-pet warm summary lines */}
            {recap.petSummaries.length > 0 ? (
              <section className={styles.card} aria-label="펫들과 보낸 시간">
                <div className={styles.cardHead}>
                  <h4>펫들과 보낸 한 주</h4>
                  <span className={styles.headBadge}>{recap.petSummaries.length}마리</span>
                </div>
                <div className={styles.petList}>
                  {recap.petSummaries.map((s) => {
                    const matched = pets.find((p) => p.id === s.petId);
                    return (
                      <div key={s.petId} className={styles.petRow}>
                        <PetAvatar
                          genome={matched?.genome}
                          wearables={matched?.wearables}
                          species={matched?.species ?? s.species}
                          category={matched?.category ?? s.category}
                          size={44}
                          animate
                        />
                        <div className={styles.petBody}>
                          <div className={styles.petTitleRow}>
                            <strong className="rs-pixel">{s.name}</strong>
                            <span>Lv.{s.level}, 유대 {s.bondLevel}</span>
                          </div>
                          <p className={styles.petLine}>{s.line}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* 4. Top 3 diary moments */}
            <section className={styles.card} aria-label="빛난 하루 조각">
              <div className={styles.cardHead}>
                <h4>가장 빛났던 순간 3가지</h4>
                <span className={styles.headBadge}>{recap.diaryMoments.length}장면</span>
              </div>
              {recap.diaryMoments.length > 0 ? (
                <div className={styles.momentList}>
                  {recap.diaryMoments.map((m, idx) => (
                    <article key={m.id} className={styles.momentRow}>
                      <span className={`${styles.momentIdx} rs-pixel`}>0{idx + 1}</span>
                      <div className={styles.momentBody}>
                        <p>{m.text}</p>
                        <span className={styles.momentMeta}>
                          {m.petName}, {formatMonthDayTimeKo(m.at)}
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className={styles.emptyNote}>아직 담긴 일기 조각이 적어요. 다음 주엔 작은 순간들이 쌓일 거예요.</p>
              )}
            </section>

            {/* 5. Gifts, collectibles, 별숲 한판, meals/water, saju/weather */}
            <section className={styles.card} aria-label="섬에서 모은 이야기">
              <div className={styles.cardHead}>
                <h4>섬과 일상 발자국</h4>
              </div>
              <div className={styles.statGrid}>
                <div className={styles.statTile}>
                  <span className={styles.statLabel}>펫이 가져온 선물</span>
                  <strong className={styles.statVal}>{recap.giftsFound}개 발견</strong>
                  <span className={styles.statSub}>{recap.giftsClaimed}개 열어 봤어요</span>
                </div>

                <div className={styles.statTile}>
                  <span className={styles.statLabel}>도감과 반짝이 조각</span>
                  <strong className={styles.statVal}>{recap.collectiblesFound}개 주움</strong>
                  <span className={styles.statSub}>새 도감 {recap.collectionsUnlocked}개 열림</span>
                </div>

                <div className={styles.statTile}>
                  <span className={styles.statLabel}>오늘의 한판</span>
                  <strong className={styles.statVal}>{recap.clash.plays}판</strong>
                  <span className={styles.statSub}>
                    {recap.clash.plays > 0
                      ? `앞섬 ${recap.clash.aheadCount} · 비김 ${recap.clash.tiedCount} · 다음 기회에 ${recap.clash.behindCount}`
                      : "마을 메뉴나 광장 게시판에서 한 판 해 보세요"}
                  </span>
                </div>

                <div className={styles.statTile}>
                  <span className={styles.statLabel}>식사와 물 기록</span>
                  <strong className={styles.statVal}>{mealCopy?.primary}</strong>
                  <span className={styles.statSub}>
                    {recap.isMinor
                      ? "양은 따로 세지 않아요"
                      : mealCopy?.secondary ??
                        ([hasSaju ? `기운 ${recap.sajuReadings}번` : null, hasWeather ? `날씨 ${recap.weatherCheckins}번` : null]
                          .filter(Boolean)
                          .join(", ") || "기록이 쌓이면 여기 보여요")}
                  </span>
                </div>
              </div>
            </section>

            {/* 6. Commitments kept vs missed (gentle, never red) */}
            <section className={styles.card} aria-label="함께 지킨 약속">
              <div className={styles.cardHead}>
                <h4>함께한 약속</h4>
                <span className={styles.headBadge}>총 {recap.commitments.total}건</span>
              </div>
              <p className={styles.commitHeadline}>{commitCopy?.headline}</p>
              <p className={styles.commitNote}>{commitCopy?.note}</p>
              {recap.commitments.total > 0 ? (
                <div className={styles.commitPills}>
                  <span className={styles.commitPillKept}>지킨 약속 {recap.commitments.kept}건</span>
                  {recap.commitments.missed > 0 ? (
                    <span className={styles.commitPillMissed}>지나간 약속 {recap.commitments.missed}건</span>
                  ) : null}
                  {recap.commitments.active > 0 ? (
                    <span className={styles.commitPillActive}>이어가는 약속 {recap.commitments.active}건</span>
                  ) : null}
                  {recap.commitments.skipped > 0 ? (
                    <span className={styles.commitPillMissed}>잠시 쉰 약속 {recap.commitments.skipped}건</span>
                  ) : null}
                </div>
              ) : null}
            </section>

            {/* 7. Next week suggestion + one-tap action to related lamp */}
            {actionMeta ? (
              <section className={styles.suggestCard} aria-label="다음 주 작은 제안">
                <div className={styles.cardHead}>
                  <h4>다음 주 한 가지 제안</h4>
                  <span className={styles.stamp}>{actionMeta.lampLabel}</span>
                </div>
                <p className={styles.suggestText}>{recap.suggestion}</p>
                <button
                  type="button"
                  className="rs-btn rs-btn--primary rs-btn--block"
                  onClick={handleSuggestionTap}
                >
                  <Icon name={actionMeta.icon} size={18} />
                  {actionMeta.ctaLabel}
                </button>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </BottomSheet>
  );
}
