"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import {
  evolvePet,
  formatApiError,
  getPetEvolution,
  getPetTasks,
} from "@/lib/apiClient";
import type { SpeechBubbleState } from "@/hooks/useGameState";
import type {
  EvolutionEligibility,
  EvolutionLogSummary,
} from "@/lib/evolution";
import type { PetSummary } from "@/lib/pets";
import type { AnimState, Rarity } from "@/lib/types";
import type { VfxKind } from "@/scene/petBillboard";
import { josa } from "@/components/shell/josa";
import { PixelIcon } from "../hud/PixelIcon";

export function computeEvolutionProgressPercent(
  xp: number,
  formStage: number
): number {
  if (formStage >= 3) return 100;
  const targetXp = formStage === 2 ? 450 : 200;
  const safeXp = Math.max(0, xp);
  return Math.min(100, Math.max(0, Math.round((safeXp / targetXp) * 100)));
}

export function shouldApplyAsyncResult(
  requestPetId: number | null,
  currentPetId: number | null
): boolean {
  return requestPetId !== null && requestPetId === currentPetId;
}

export function createInitialEvolutionPanelState(): {
  eligibility: EvolutionEligibility | null;
  history: EvolutionLogSummary[];
  behaviorMetrics: { doneCount: number; proofCount: number; nightCount: number };
} {
  return {
    eligibility: null,
    history: [],
    behaviorMetrics: { doneCount: 0, proofCount: 0, nightCount: 0 },
  };
}

export interface EvolutionPanelProps {
  nickname: string;
  pet: PetSummary | null;
  onRefresh: () => Promise<void>;
  onTriggerVfx: (petId: number, kind: VfxKind) => void;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onError: (msg: string) => void;
}

const RARITY_LABELS: Record<Rarity, string> = {
  common: "커먼",
  rare: "레어",
  epic: "에픽",
  shiny: "샤이니",
};

export const FORM_NAMES: Record<number, string> = {
  1: "Form I · 기본형",
  2: "Form II · 성장형",
  3: "Form III · 각성형",
};

function DexLogSprite({ log }: { log: EvolutionLogSummary }) {
  const src = useMemo(
    () =>
      createPetSpriteDataUrl(
        log.genome,
        { head: null, face: null, back: null },
        "idle",
        0,
        1
      ),
    [log.genome]
  );

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={`Form ${log.toStage} ${log.archetype}`}
      width={48}
      height={48}
      className="pixelated"
      draggable={false}
    />
  );
}

export function EvolutionPanel({
  nickname,
  pet,
  onRefresh,
  onTriggerVfx,
  onShowBubble,
  onError,
}: EvolutionPanelProps) {
  const initialState = useMemo(() => createInitialEvolutionPanelState(), []);
  const [loading, setLoading] = useState(false);
  const [evolving, setEvolving] = useState(false);
  const [eligibility, setEligibility] = useState<EvolutionEligibility | null>(
    initialState.eligibility
  );
  const [history, setHistory] = useState<EvolutionLogSummary[]>(
    initialState.history
  );
  const [behaviorMetrics, setBehaviorMetrics] = useState(
    initialState.behaviorMetrics
  );
  const [previewAnim, setPreviewAnim] = useState<AnimState>("idle");

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const activePetIdRef = useRef<number | null>(pet?.id ?? null);
  activePetIdRef.current = pet?.id ?? null;

  useEffect(() => {
    const reset = createInitialEvolutionPanelState();
    setEligibility(reset.eligibility);
    setHistory(reset.history);
    setBehaviorMetrics(reset.behaviorMetrics);
    setPreviewAnim("idle");
  }, [pet?.id]);

  const loadEvolution = useCallback(
    async (isCancelled?: () => boolean) => {
      if (!pet) return;
      const requestPetId = pet.id;
      setLoading(true);
      try {
        const evoPromise = getPetEvolution(nickname, requestPetId);
        const tasksPromise =
          pet.track === "goal"
            ? getPetTasks(nickname, requestPetId)
            : Promise.resolve(null);

        const [evoRes, tasksRes] = await Promise.all([evoPromise, tasksPromise]);
        if (
          isCancelled?.() ||
          !shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          return;
        }

        setEligibility(evoRes.eligibility);
        setHistory(evoRes.evolutionHistory);

        if (tasksRes) {
          const doneTasks = tasksRes.tasks.filter((t) => t.status === "done");
          let proofCount = 0;
          let nightCount = 0;
          for (const t of doneTasks) {
            if (t.reflectionText || t.proofImagePath) proofCount += 1;
            if (t.completedAt) {
              const h = new Date(t.completedAt).getHours();
              if (h >= 21 || h < 5) nightCount += 1;
            }
          }
          setBehaviorMetrics({
            doneCount: doneTasks.length,
            proofCount,
            nightCount,
          });
        } else {
          setBehaviorMetrics({ doneCount: 0, proofCount: 0, nightCount: 0 });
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
    void loadEvolution(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [pet?.id, pet?.xp, pet?.formStage, nickname]); // eslint-disable-line react-hooks/exhaustive-deps

  const previewSrc = useMemo(() => {
    if (!pet) return "";
    return createPetSpriteDataUrl(
      pet.genome,
      pet.wearables,
      previewAnim,
      0,
      2
    );
  }, [pet, previewAnim]);

  if (!pet) {
    return (
      <div className="panel-empty font-copy">
        <p>진화 정보를 확인하려면 상단에서 AI 펫을 선택해 주세요.</p>
      </div>
    );
  }

  const progressPercent = computeEvolutionProgressPercent(
    pet.xp,
    pet.formStage
  );
  const nextThresholdLabel =
    pet.formStage >= 3
      ? "최종 진화 단계 달성"
      : pet.formStage === 2
        ? `목표: Lv.10 (450 XP) · 현재 ${pet.xp} XP`
        : `목표: Lv.5 (200 XP) 또는 7일 연속 · 현재 ${pet.xp} XP`;

  const handleEvolve = async () => {
    if (!eligibility?.eligible || evolving) return;
    setEvolving(true);
    try {
      const res = await evolvePet(nickname, pet.id);
      setHistory(res.evolutionHistory);
      setPreviewAnim("happy");
      onTriggerVfx(pet.id, "evolve");
      const arch = res.evolutionLog.archetype;
      const trimmedArch = arch.trim();
      const ro = trimmedArch ? josa(trimmedArch, "으로/로").slice(trimmedArch.length) : "로";
      onShowBubble({
        petId: pet.id,
        petName: res.pet.name,
        text: `Form ${res.evolutionLog.toStage} "${arch}"${ro} 진화했어! 앞으로도 함께 성장하자!`,
        factBadge: `${RARITY_LABELS[res.evolutionLog.rarity]} 진화!`,
        isThinking: false,
        isProactive: false,
      });
      await Promise.all([loadEvolution(), onRefresh()]);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setEvolving(false);
    }
  };

  return (
    <div className="panel-section">
      {/* Live Pixel Preview Stage */}
      <div className="panel-card evo-stage-card">
        <div className="evo-stage-box">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewSrc}
            alt={pet.name}
            width={96}
            height={96}
            className="pixelated evo-stage-img"
            draggable={false}
          />
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost font-pixel"
            style={{ fontSize: 10 }}
            onClick={() =>
              setPreviewAnim((prev) =>
                prev === "idle" ? "happy" : "idle"
              )
            }
          >
            {previewAnim === "idle" ? "축하 포즈 보기" : "기본 포즈 보기"}
          </button>
        </div>

        <div className="evo-stage-meta">
          <div className="evo-badges">
            <span className="status-tag status-tag--amber font-pixel">
              {FORM_NAMES[pet.formStage] ?? `Form ${pet.formStage}`}
            </span>
            <span className="status-tag status-tag--mint font-pixel">
              {RARITY_LABELS[pet.rarity] ?? pet.rarity}
            </span>
          </div>
          <h3 className="panel-card__title font-copy" style={{ marginTop: 6 }}>
            {pet.name} · {pet.archetype}
          </h3>
          <p className="panel-card__meta font-pixel" style={{ marginTop: 4 }}>
            Lv.{pet.level} · XP {pet.xp} · {pet.streak}일 연속
          </p>
        </div>
      </div>

      {/* XP & Evolution Progress */}
      <div className="panel-card">
        <div className="pixel-progress">
          <div className="pixel-progress__meta font-pixel">
            <span>진화 진행도</span>
            <span>{progressPercent}%</span>
          </div>
          <div className="pixel-progress__track">
            <div
              className="pixel-progress__fill pixel-progress__fill--amber"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
        <p className="panel-card__meta font-copy" style={{ margin: "6px 0 0" }}>
          {nextThresholdLabel}
        </p>

        {eligibility?.eligible ? (
          <button
            type="button"
            className="pixel-btn pixel-btn--amber evo-cta-glow font-pixel"
            style={{ marginTop: 10, width: "100%" }}
            disabled={evolving}
            onClick={() => void handleEvolve()}
          >
            <PixelIcon name="evolve" size={16} />
            <span>
              {evolving
                ? "진화 에너지 응집 중..."
                : `진화 실행! (Form ${eligibility.nextStage})`}
            </span>
          </button>
        ) : (
          <div className="evo-status-hint font-copy">
            {pet.formStage >= 3
              ? "이미 최고 단계(Form III)에 도달했습니다."
              : "태스크 완료, 인증 보너스, 사주/궁합 리딩으로 XP를 쌓아 다음 단계로 진화해 보세요."}
          </div>
        )}
      </div>

      {/* Behavior Weights & Genome Traits */}
      <div className="panel-card">
        <div className="panel-card__eyebrow font-pixel">
          행동 기반 진화 가중치 & 특성
        </div>
        <div className="evo-weights-grid font-pixel">
          <div className="evo-weight-cell">
            <span>연속 루틴</span>
            <strong>{pet.streak}일</strong>
          </div>
          <div className="evo-weight-cell">
            <span>인증 실행</span>
            <strong>{behaviorMetrics.proofCount}회</strong>
          </div>
          <div className="evo-weight-cell">
            <span>야간 집중</span>
            <strong>{behaviorMetrics.nightCount}회</strong>
          </div>
          <div className="evo-weight-cell">
            <span>완료 누적</span>
            <strong>{behaviorMetrics.doneCount}개</strong>
          </div>
        </div>
        <div className="chip-grid" style={{ marginTop: 8 }}>
          <span className="status-tag status-tag--sky font-pixel">
            팔레트: {pet.genome.paletteId}
          </span>
          <span className="status-tag status-tag--mint font-pixel">
            머리장식: {pet.genome.traits.headGear}
          </span>
          <span className="status-tag status-tag--amber font-pixel">
            날개/오라: {pet.genome.traits.auraWing}
          </span>
        </div>
      </div>

      {/* EvolutionLog Dex Gallery */}
      <div className="panel-card">
        <div className="panel-card__eyebrow font-pixel">
          진화 도감 (Evolution Dex)
        </div>
        {loading ? (
          <p className="panel-card__meta font-copy">도감 기록을 불러오는 중...</p>
        ) : history.length === 0 ? (
          <p className="panel-card__meta font-copy">
            아직 진화 기록이 없어요. Lv.5 또는 7일 연속 달성 후 첫 진화를 실행해 보세요!
          </p>
        ) : (
          <div className="evo-dex-list">
            {history.map((log) => (
              <div key={log.id} className="evo-dex-card">
                <div className="evo-dex-card__sprite">
                  <DexLogSprite log={log} />
                </div>
                <div className="evo-dex-card__body">
                  <div className="evo-dex-card__head font-pixel">
                    <span>
                      Form {log.fromStage} → Form {log.toStage}
                    </span>
                    <span className="status-tag status-tag--amber">
                      {RARITY_LABELS[log.rarity] ?? log.rarity}
                    </span>
                  </div>
                  <div className="evo-dex-card__archetype font-copy">
                    {log.archetype}
                  </div>
                  {log.reason ? (
                    <div className="evo-dex-card__reason font-copy">
                      {log.reason}
                    </div>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
