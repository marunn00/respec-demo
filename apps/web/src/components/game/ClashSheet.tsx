"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ClashCardDto, ClashElement, ClashResultDto } from "@/lib/contracts";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { Icon } from "@/components/shell/Icon";
import { useGame } from "./GameProvider";
import {
  buildPlaybackSteps,
  canAddBenchCard,
  canSelectOffer,
  countByElement,
  cozyOutcomeCopy,
  ELEMENT_META,
  maxBenchAllowed,
  playClashPop,
  SOURCE_META,
} from "./clashModel";
import s from "./clash.module.css";

type ClashPhase = "hand" | "bench" | "draft" | "play" | "result";

function cardStyle(element: ClashElement): React.CSSProperties {
  const meta = ELEMENT_META[element];
  return {
    "--el-color": meta.color,
    "--el-soft": meta.soft,
  } as React.CSSProperties;
}

function PixelCardView({
  card,
  interactive = false,
  picked = false,
  disabled = false,
  reason,
  onClick,
}: {
  card: ClashCardDto;
  interactive?: boolean;
  picked?: boolean;
  disabled?: boolean;
  reason?: string;
  onClick?: () => void;
}) {
  const el = ELEMENT_META[card.element];
  const src = SOURCE_META[card.source];

  const inner = (
    <>
      <div className={s.cardTopBar}>
        <span className={s.sourceTag}>
          <Icon name={src.icon} size={12} stroke={2.1} />
          <span>{src.label}</span>
        </span>
        <span className={s.starPips} aria-label={`기본 별 ${card.baseStars}개`}>
          ★ {card.baseStars}
        </span>
      </div>
      <p className={s.cardName}>{card.name}</p>
      <p className={s.cardDesc}>{disabled && reason ? reason : card.description}</p>
      <div className={s.cardFoot}>
        <span className={s.elChip}>
          {el.label}({el.hanja})
        </span>
        {picked ? <span className={s.pickedBadge}>선택됨</span> : null}
      </div>
    </>
  );

  if (interactive) {
    return (
      <button
        type="button"
        className={`${s.pixelCard} ${s.pixelCardBtn} ${picked ? s.isPicked : ""}`}
        style={cardStyle(card.element)}
        disabled={disabled}
        aria-pressed={picked}
        onClick={onClick}
      >
        {inner}
      </button>
    );
  }

  return (
    <article className={s.pixelCard} style={cardStyle(card.element)}>
      {inner}
    </article>
  );
}

/** Daily 「별숲 한판」 star-gathering card mini-game sheet (~60s calm session). */
export function ClashSheet() {
  const { activeSheet, clash, busy, closeSheet, submitClashPlay, openCollection } = useGame();
  const open = activeSheet?.kind === "clash";

  const [phase, setPhase] = useState<ClashPhase>("hand");
  const [selectedBenchIds, setSelectedBenchIds] = useState<string[]>([]);
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null);
  const [result, setResult] = useState<ClashResultDto | null>(null);
  const [stepIdx, setStepIdx] = useState(0);
  const [popSide, setPopSide] = useState<"owner" | "challenger" | null>(null);
  const initializedOpenRef = useRef(false);

  useEffect(() => {
    if (!open) {
      initializedOpenRef.current = false;
      return;
    }
    if (!clash || initializedOpenRef.current) return;
    initializedOpenRef.current = true;
    setSelectedBenchIds([]);
    setSelectedDraftId(null);
    if (clash.alreadyPlayed && clash.lastResult) {
      setResult(clash.lastResult);
      setPhase("result");
    } else {
      setResult(null);
      setPhase("hand");
    }
  }, [open, clash]);

  const selectedBenchCards = useMemo(() => {
    if (!clash) return [];
    return clash.benchOptions.filter((b) => selectedBenchIds.includes(b.id));
  }, [clash, selectedBenchIds]);

  const playbackSteps = useMemo(() => (result ? buildPlaybackSteps(result.rounds) : []), [result]);

  useEffect(() => {
    if (!open || phase !== "play" || playbackSteps.length === 0) return;
    const reducedMotion =
      typeof window !== "undefined" &&
      (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
    if (reducedMotion) {
      setStepIdx(playbackSteps.length - 1);
      const t = window.setTimeout(() => setPhase("result"), 450);
      return () => window.clearTimeout(t);
    }

    setStepIdx(0);
    let current = 0;
    const id = window.setInterval(() => {
      current += 1;
      if (current >= playbackSteps.length) {
        window.clearInterval(id);
        window.setTimeout(() => setPhase("result"), 550);
        return;
      }
      setStepIdx(current);
      const step = playbackSteps[current];
      if (step?.kind === "event" && step.event) {
        setPopSide(step.event.side);
        playClashPop(current);
        window.setTimeout(() => setPopSide(null), 260);
      }
    }, 820);
    return () => window.clearInterval(id);
  }, [open, phase, playbackSteps]);

  const benchCap = clash ? maxBenchAllowed(clash.hand.length, clash.maxDeckSize) : 0;
  const hasBenchStep = Boolean(clash && clash.benchOptions.length > 0 && benchCap > 0);
  const activeCounts = useMemo(() => {
    if (!clash) return countByElement([]);
    const pickedOffer = clash.offers.find((o) => o.id === selectedDraftId);
    return countByElement([...clash.hand, ...selectedBenchCards, ...(pickedOffer ? [pickedOffer] : [])]);
  }, [clash, selectedBenchCards, selectedDraftId]);

  const currentStep = playbackSteps[Math.min(stepIdx, Math.max(0, playbackSteps.length - 1))];
  const visibleEvents = playbackSteps.slice(0, stepIdx + 1).filter((st) => st.kind === "event" && st.event);

  const toggleBench = (card: ClashCardDto) => {
    if (!clash) return;
    if (selectedBenchIds.includes(card.id)) {
      setSelectedBenchIds((prev) => prev.filter((id) => id !== card.id));
      return;
    }
    const check = canAddBenchCard(
      clash.hand,
      selectedBenchCards,
      card,
      clash.offers,
      clash.maxDeckSize,
      clash.maxPerElement
    );
    if (!check.ok) return;
    setSelectedBenchIds((prev) => [...prev, card.id]);
  };

  const handlePlay = async () => {
    if (!clash || !selectedDraftId) return;
    const played = await submitClashPlay(selectedDraftId, selectedBenchCards.map((c) => c.key));
    if (!played) return;
    setResult(played.result);
    setPhase(played.alreadyPlayed ? "result" : "play");
  };

  return (
    <BottomSheet open={open} onClose={closeSheet} snaps={[0.72, 0.92]} title="오늘의 한판">
      {!clash ? (
        <p className="rs-help">오늘의 카드 패를 불러오는 중이에요…</p>
      ) : (
        <div className={s.clash}>
          {phase !== "result" ? (
            <div className={s.challengerBar}>
              <div className={s.challengerText}>
                <small>오늘의 상대</small>
                <strong>{clash.challengerPreview.name}</strong>
              </div>
              <span
                className={s.elPill}
                style={{
                  background: ELEMENT_META[clash.challengerPreview.element].soft,
                  color: ELEMENT_META[clash.challengerPreview.element].color,
                }}
              >
                {ELEMENT_META[clash.challengerPreview.element].label}(
                {ELEMENT_META[clash.challengerPreview.element].hanja})
              </span>
            </div>
          ) : null}

          {phase === "hand" ? (
            <>
              <div className={s.sectionLead}>
                <h3>오늘의 기본 패</h3>
                <p>사주, 식단, 날씨에서 모인 {clash.hand.length}장의 카드예요.</p>
              </div>
              <div className={s.cardGrid}>
                {clash.hand.map((card) => (
                  <PixelCardView key={card.id} card={card} />
                ))}
              </div>
              <button
                type="button"
                className="rs-btn rs-btn--primary rs-btn--block"
                onClick={() => setPhase(hasBenchStep ? "bench" : "draft")}
              >
                {hasBenchStep ? "도감 동료 고르기" : "추가 카드 고르기"}
              </button>
            </>
          ) : null}

          {phase === "bench" ? (
            <>
              <div className={s.sectionLead}>
                <h3>도감 동료 데려오기 (선택 · 최대 {benchCap}장)</h3>
                <p>오늘 패와 잘 어우러지는 카드를 골라 볼까요?</p>
              </div>
              <div className={s.rulePillRow}>
                <span className={s.rulePill}>
                  최대 {clash.maxDeckSize}장 · 같은 기운 {clash.maxPerElement}장
                </span>
                {(Object.keys(ELEMENT_META) as ClashElement[]).map((el) =>
                  activeCounts[el] > 0 ? (
                    <span
                      key={el}
                      className={s.elPill}
                      style={{ background: ELEMENT_META[el].soft, color: ELEMENT_META[el].color }}
                    >
                      {ELEMENT_META[el].label} {activeCounts[el]}/{clash.maxPerElement}
                    </span>
                  ) : null
                )}
              </div>
              <div className={s.cardGrid}>
                {clash.benchOptions.map((card) => {
                  const picked = selectedBenchIds.includes(card.id);
                  const check = canAddBenchCard(
                    clash.hand,
                    selectedBenchCards,
                    card,
                    clash.offers,
                    clash.maxDeckSize,
                    clash.maxPerElement
                  );
                  return (
                    <PixelCardView
                      key={card.id}
                      card={card}
                      interactive
                      picked={picked}
                      disabled={!picked && !check.ok}
                      reason={check.reason}
                      onClick={() => toggleBench(card)}
                    />
                  );
                })}
              </div>
              <div className={s.actionsRow}>
                <button type="button" className="rs-btn rs-btn--ghost" onClick={() => setPhase("hand")}>
                  이전
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn--primary"
                  onClick={() => {
                    setSelectedDraftId(null);
                    setPhase("draft");
                  }}
                >
                  드래프트로 ({selectedBenchCards.length}/{benchCap})
                </button>
              </div>
            </>
          ) : null}

          {phase === "draft" ? (
            <>
              <div className={s.sectionLead}>
                <h3>마지막 카드 1장 고르기</h3>
                <p>
                  최대 {clash.maxDeckSize}장, 같은 기운 {clash.maxPerElement}장 규칙 안에서 1장을 골라 주세요.
                </p>
              </div>
              <div className={s.rulePillRow}>
                <span className={s.rulePill}>
                  현재 덱 {clash.hand.length + selectedBenchCards.length + (selectedDraftId ? 1 : 0)}/
                  {clash.maxDeckSize}장
                </span>
                {(Object.keys(ELEMENT_META) as ClashElement[]).map((el) =>
                  activeCounts[el] > 0 ? (
                    <span
                      key={el}
                      className={s.elPill}
                      style={{ background: ELEMENT_META[el].soft, color: ELEMENT_META[el].color }}
                    >
                      {ELEMENT_META[el].label} {activeCounts[el]}/{clash.maxPerElement}
                    </span>
                  ) : null
                )}
              </div>
              <div className={s.cardGrid}>
                {clash.offers.map((offer) => {
                  const picked = selectedDraftId === offer.id;
                  const check = canSelectOffer(
                    clash.hand,
                    selectedBenchCards,
                    offer,
                    clash.maxDeckSize,
                    clash.maxPerElement
                  );
                  return (
                    <PixelCardView
                      key={offer.id}
                      card={offer}
                      interactive
                      picked={picked}
                      disabled={!check.ok}
                      reason={check.reason}
                      onClick={() => setSelectedDraftId(offer.id)}
                    />
                  );
                })}
              </div>
              <div className={s.actionsRow}>
                <button
                  type="button"
                  className="rs-btn rs-btn--ghost"
                  onClick={() => setPhase(hasBenchStep ? "bench" : "hand")}
                >
                  이전
                </button>
                <button
                  type="button"
                  className="rs-btn rs-btn--primary"
                  disabled={busy || !selectedDraftId}
                  onClick={() => void handlePlay()}
                >
                  {busy ? "별 모으는 중…" : "한판 시작하기"}
                </button>
              </div>
            </>
          ) : null}

          {phase === "play" && result ? (
            <>
              <div className={s.jarStage}>
                <div className={s.jarBox}>
                  <span className={s.jarLabel}>내 별단지</span>
                  <span className={`${s.jarStars} ${popSide === "owner" ? s.isPop : ""}`}>
                    ★ {currentStep?.ownerTotalSoFar ?? 0}
                  </span>
                </div>
                <span className={s.vsBadge}>VS</span>
                <div className={s.jarBox}>
                  <span className={s.jarLabel}>{result.challengerName}</span>
                  <span className={`${s.jarStars} ${popSide === "challenger" ? s.isPop : ""}`}>
                    ★ {currentStep?.challengerTotalSoFar ?? 0}
                  </span>
                </div>
              </div>

              {currentStep ? (
                <div className={s.roundBanner}>
                  <span>
                    라운드 {currentStep.round} / {result.rounds.length}
                  </span>
                  <span>{currentStep.theme}</span>
                </div>
              ) : null}

              <ul className={s.eventFeed} aria-live="polite">
                {visibleEvents.map((st, idx) => (
                  <li key={`${st.index}-${idx}`} className={s.eventItem}>
                    <div className={s.eventMain}>
                      <strong>
                        {st.event?.side === "owner" ? "내 카드" : "별지기"} · {st.event?.cardName}
                      </strong>
                      <span>{st.event?.text}</span>
                    </div>
                    <span className={s.eventDelta}>+{st.event?.starsDelta ?? 0}★</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                className="rs-btn rs-btn--ghost rs-btn--block"
                onClick={() => setPhase("result")}
              >
                건너뛰기
              </button>
            </>
          ) : null}

          {phase === "result" && result ? (
            <>
              <div className={s.resultHero}>
                <span className={s.resultBadge}>{cozyOutcomeCopy(result.outcome).badge}</span>
                <h3>{cozyOutcomeCopy(result.outcome).title}</h3>
                <p>{cozyOutcomeCopy(result.outcome).subtitle}</p>
              </div>

              <div className={s.jarStage}>
                <div className={s.jarBox}>
                  <span className={s.jarLabel}>내 별단지</span>
                  <span className={s.jarStars}>★ {result.ownerTotal}</span>
                </div>
                <span className={s.vsBadge}>:</span>
                <div className={s.jarBox}>
                  <span className={s.jarLabel}>{result.challengerName}</span>
                  <span className={s.jarStars}>★ {result.challengerTotal}</span>
                </div>
              </div>

              <div className={s.rewardRow} aria-label="획득 보상">
                <span className={s.rewardPill}>별조각 +{result.reward.points}</span>
                {result.reward.clovers > 0 ? (
                  <span className={s.rewardPill}>네잎클로버 +{result.reward.clovers}</span>
                ) : null}
                {result.reward.xp ? <span className={s.rewardPill}>경험치 +{result.reward.xp}</span> : null}
                {result.reward.bondXp ? <span className={s.rewardPill}>유대 +{result.reward.bondXp}</span> : null}
              </div>

              {result.unlockedCard ? (
                <div className={s.memoryCard}>
                  <div className={s.memoryCardText}>
                    <small>새 기억 카드 해금</small>
                    <strong>{result.unlockedCard.name}</strong>
                  </div>
                  <button
                    type="button"
                    className="rs-btn rs-btn--soft rs-btn--sm"
                    onClick={() => openCollection("saju_card")}
                  >
                    도감 보기
                  </button>
                </div>
              ) : null}

              <div className={s.roundSummaryList} aria-label="라운드별 별 모음">
                {result.rounds.map((r) => (
                  <div key={r.round} className={s.roundSummaryRow}>
                    <span>
                      R{r.round} · {r.theme}
                    </span>
                    <strong>
                      ★ {r.ownerStars} : {r.challengerStars} ★
                    </strong>
                  </div>
                ))}
              </div>

              <p className={s.seeYouNote}>내일 또 만나요</p>

              <button type="button" className="rs-btn rs-btn--primary rs-btn--block" onClick={closeSheet}>
                마을로 돌아가기
              </button>
            </>
          ) : null}
        </div>
      )}
    </BottomSheet>
  );
}
