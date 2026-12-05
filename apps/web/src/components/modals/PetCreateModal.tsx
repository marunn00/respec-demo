"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import { formatApiError } from "@/lib/apiClient";
import type {
  GoalCategory,
  LifeCategory,
  PetCategory,
  PetGenome,
  PetTrack,
  SpeciesId,
} from "@/lib/types";
import { PixelIcon } from "../hud/PixelIcon";

export interface PetCreateModalProps {
  open: boolean;
  canClose: boolean;
  suppressed?: boolean;
  onClose: () => void;
  onCreate: (input: {
    track: PetTrack;
    category: PetCategory;
    name: string;
    species: SpeciesId;
    goalTitle?: string;
  }) => Promise<unknown>;
}

/** Guards PetCreateModal Escape handling against higher stacked modals (e.g. SafetyModal). */
export function shouldHandlePetCreateEscape(opts: {
  open: boolean;
  canClose: boolean;
  submitting: boolean;
  suppressed: boolean;
}): boolean {
  return opts.open && opts.canClose && !opts.submitting && !opts.suppressed;
}

const GOAL_CATS: { id: GoalCategory; label: string; hint: string }[] = [
  { id: "study", label: "공부·학습", hint: "예: 정보처리기사 필기 합격" },
  { id: "cert", label: "자격증·시험", hint: "예: 토익 850점 달성" },
  { id: "diet", label: "건강·습관", hint: "예: 주 4회 러닝 30분" },
  { id: "meal", label: "식단 관리", hint: "예: 세 끼 챙겨 먹고 물 4잔 마시기" },
  { id: "travel", label: "여행·탐험", hint: "예: 교토 3박 4일 준비" },
  { id: "bucket", label: "버킷리스트", hint: "예: 나만의 그림책 1권 완성" },
  { id: "custom", label: "자유 목표", hint: "예: 매일 20분 독서하기" },
];

const LIFE_CATS: { id: LifeCategory; label: string; hint: string }[] = [
  { id: "saju", label: "사주풀이", hint: "오늘의 오행과 운세 흐름" },
  { id: "compat", label: "궁합", hint: "친구·동료와의 기운 궁합" },
  { id: "love", label: "연애·인연", hint: "관계와 감정 리딩" },
  { id: "custom_life", label: "인생상담", hint: "나만의 길잡이 대화" },
];

const SPECIES_OPTIONS: { id: SpeciesId; label: string }[] = [
  { id: "fox", label: "여우" },
  { id: "cat", label: "고양이" },
  { id: "owl", label: "부엉이" },
  { id: "dragon", label: "용" },
  { id: "shiba", label: "시바견" },
  { id: "spirit", label: "정령" },
];

function makePreviewGenome(species: SpeciesId): PetGenome {
  return {
    species,
    formStage: 1,
    paletteId: "default",
    rarity: "common",
    traits: {
      headGear: "none",
      tailBack: "tail_1",
      auraWing: "none",
      eyes: "default",
      effect: "none",
    },
    archetype: "동반자",
  };
}

export function PetCreateModal({
  open,
  canClose,
  suppressed = false,
  onClose,
  onCreate,
}: PetCreateModalProps) {
  const [track, setTrack] = useState<PetTrack>("goal");
  const [category, setCategory] = useState<PetCategory>("study");
  const [species, setSpecies] = useState<SpeciesId>("fox");
  const [name, setName] = useState("");
  const [goalTitle, setGoalTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const speciesPreviews = useMemo(
    () =>
      SPECIES_OPTIONS.map((opt) => ({
        ...opt,
        src: createPetSpriteDataUrl(
          makePreviewGenome(opt.id),
          { head: null, face: null, back: null },
          "idle",
          0,
          1
        ),
      })),
    []
  );

  useEffect(() => {
    if (!shouldHandlePetCreateEscape({ open, canClose, submitting, suppressed })) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, canClose, submitting, suppressed, onClose]);

  if (!open) return null;

  const categories = track === "goal" ? GOAL_CATS : LIFE_CATS;
  const activeCatMeta =
    categories.find((c) => c.id === category) ?? categories[0];

  const handleTrackChange = (nextTrack: PetTrack) => {
    setTrack(nextTrack);
    setCategory(nextTrack === "goal" ? "study" : "saju");
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("펫 이름을 입력해 주세요.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await onCreate({
        track,
        category,
        name: trimmedName,
        species,
        goalTitle:
          track === "goal" && goalTitle.trim().length > 0
            ? goalTitle.trim()
            : undefined,
      });
      setName("");
      setGoalTitle("");
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop pointer-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pet-create-title"
      onClick={() => {
        if (canClose && !submitting) onClose();
      }}
    >
      <div
        className="pixel-modal create-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pixel-modal__header">
          <div className="pixel-modal__title-wrap">
            <PixelIcon name="sparkle" size={16} />
            <h2 id="pet-create-title" className="pixel-modal__title font-pixel">
              새 AI 펫 입양하기
            </h2>
          </div>
          {canClose ? (
            <button
              type="button"
              className="pixel-btn pixel-btn--ghost icon-only-btn"
              aria-label="닫기"
              onClick={onClose}
              disabled={submitting}
            >
              <PixelIcon name="close" size={14} />
            </button>
          ) : null}
        </div>

        <form onSubmit={handleSubmit} className="pixel-modal__body">
          <div className="track-tabs" role="tablist" aria-label="트랙 선택">
            <button
              type="button"
              role="tab"
              aria-selected={track === "goal"}
              className={`track-tab font-pixel ${
                track === "goal" ? "is-active" : ""
              }`}
              onClick={() => handleTrackChange("goal")}
            >
              <PixelIcon name="goal" size={14} />
              <span>목표 트랙 (Goal)</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={track === "life"}
              className={`track-tab font-pixel ${
                track === "life" ? "is-active" : ""
              }`}
              onClick={() => handleTrackChange("life")}
            >
              <PixelIcon name="life" size={14} />
              <span>라이프 트랙 (사주·궁합)</span>
            </button>
          </div>

          <div className="field-block">
            <label className="field-label font-pixel">카테고리</label>
            <div className="chip-grid">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`pixel-chip font-pixel ${
                    category === cat.id ? "is-active" : ""
                  }`}
                  onClick={() => setCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field-block">
            <label className="field-label font-pixel">종족 선택</label>
            <div className="species-grid">
              {speciesPreviews.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  className={`species-card ${
                    species === sp.id ? "is-active" : ""
                  }`}
                  onClick={() => setSpecies(sp.id)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={sp.src}
                    alt={sp.label}
                    width={40}
                    height={40}
                    className="pixelated"
                    draggable={false}
                  />
                  <span className="font-pixel">{sp.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="field-block">
            <label htmlFor="pet-name-input" className="field-label font-pixel">
              펫 이름 (1~30자)
            </label>
            <input
              id="pet-name-input"
              type="text"
              className="pixel-input font-copy"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 공부 여우 루미, 별빛 부엉이 아토"
              maxLength={30}
              required
            />
          </div>

          {track === "goal" ? (
            <div className="field-block">
              <label
                htmlFor="pet-goal-input"
                className="field-label font-pixel"
              >
                첫 목표 제목 (선택)
              </label>
              <input
                id="pet-goal-input"
                type="text"
                className="pixel-input font-copy"
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder={activeCatMeta.hint}
                maxLength={120}
              />
            </div>
          ) : (
            <p className="field-hint font-copy">{activeCatMeta.hint}</p>
          )}

          {error ? (
            <p className="inline-error font-copy" role="alert">
              {error}
            </p>
          ) : null}

          <div className="pixel-modal__footer">
            {canClose ? (
              <button
                type="button"
                className="pixel-btn pixel-btn--ghost font-pixel"
                onClick={onClose}
                disabled={submitting}
              >
                취소
              </button>
            ) : null}
            <button
              type="submit"
              className="pixel-btn pixel-btn--mint font-pixel"
              disabled={submitting}
            >
              {submitting ? "입양 중..." : "입양 완료하기"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
