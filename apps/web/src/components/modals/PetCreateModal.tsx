"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import { formatApiError, parseScheduleFile } from "@/lib/apiClient";
import type {
  CompanionPetSpecies,
  CompanionProfile,
  GoalCategory,
  LifeCategory,
  PetCategory,
  PetGenome,
  PetTrack,
  ScheduleProfile,
  SpeciesId,
} from "@/lib/types";
import { PixelIcon } from "../hud/PixelIcon";

export interface PetCreateModalProps {
  open: boolean;
  canClose: boolean;
  nickname?: string;
  suppressed?: boolean;
  onClose: () => void;
  onCreate: (input: {
    track: PetTrack;
    category: PetCategory;
    name: string;
    species: SpeciesId;
    goalTitle?: string;
    companion?: CompanionProfile;
    schedule?: ScheduleProfile;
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
  {
    id: "schedule",
    label: "학교·학원 일정",
    hint: "예: 평일 학교·학원 시간표에 맞춰 공부·휴식 루틴 추천받기",
  },
  { id: "cert", label: "자격증·시험", hint: "예: 토익 850점 달성" },
  { id: "diet", label: "건강·습관", hint: "예: 주 4회 러닝 30분" },
  { id: "travel", label: "여행·탐험", hint: "예: 교토 3박 4일 준비" },
  { id: "bucket", label: "버킷리스트", hint: "예: 나만의 그림책 1권 완성" },
  { id: "custom", label: "자유 목표", hint: "예: 매일 20분 독서하기" },
];

const LIFE_CATS: { id: LifeCategory; label: string; hint: string }[] = [
  { id: "saju", label: "사주풀이", hint: "오늘의 오행과 운세 흐름" },
  { id: "compat", label: "궁합", hint: "친구·동료와의 기운 궁합" },
  { id: "love", label: "연애·인연", hint: "관계와 감정 리딩" },
  { id: "custom_life", label: "인생상담", hint: "나만의 길잡이 대화" },
  {
    id: "companion",
    label: "애완동물 도움",
    hint: "반려동물 특화 펫이 돌봄·훈련·건강 응급을 함께 챙겨요",
  },
];

const COMPANION_PET_OPTIONS: { id: CompanionPetSpecies; label: string }[] = [
  { id: "dog", label: "강아지와 함께 살아요" },
  { id: "cat", label: "고양이와 함께 살아요" },
  { id: "none", label: "반려동물은 없어요" },
];

const SPECIES_OPTIONS: { id: SpeciesId; label: string; badge?: string }[] = [
  { id: "lumi", label: "루미", badge: "대표" },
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
  nickname,
  suppressed = false,
  onClose,
  onCreate,
}: PetCreateModalProps) {
  const [track, setTrack] = useState<PetTrack>("goal");
  const [category, setCategory] = useState<PetCategory>("study");
  const [species, setSpecies] = useState<SpeciesId>("lumi");
  const [name, setName] = useState("");
  const [goalTitle, setGoalTitle] = useState("");
  const [companionPet, setCompanionPet] = useState<CompanionPetSpecies>("dog");
  const [companionPetName, setCompanionPetName] = useState("");
  const [timetableSummary, setTimetableSummary] = useState("");
  const [focusSubjects, setFocusSubjects] = useState("");
  const [scheduleFileName, setScheduleFileName] = useState<string | null>(null);
  const [scheduleFilePath, setScheduleFilePath] = useState<string | null>(null);
  const [scheduleStatus, setScheduleStatus] = useState<string | null>(null);
  const [parsingFile, setParsingFile] = useState(false);
  const [scheduleDragOver, setScheduleDragOver] = useState(false);
  const scheduleFileInputRef = useRef<HTMLInputElement | null>(null);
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

  const isCompanion = track === "life" && category === "companion";
  const isSchedule = track === "goal" && category === "schedule";
  const categories = track === "goal" ? GOAL_CATS : LIFE_CATS;
  const activeCatMeta =
    categories.find((c) => c.id === category) ?? categories[0];

  const handleTrackChange = (nextTrack: PetTrack) => {
    setTrack(nextTrack);
    setCategory(nextTrack === "goal" ? "study" : "saju");
    setError(null);
  };

  const handleScheduleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    setParsingFile(true);
    setScheduleStatus("시간표 파일 분석 중...");
    try {
      if (nickname) {
        const res = await parseScheduleFile(nickname, file);
        setScheduleFileName(res.fileName);
        setScheduleFilePath(res.filePath);
        if (res.extractedText) {
          setTimetableSummary((prev) =>
            prev.trim().length > 0 && res.kind !== "text"
              ? `${prev.trim()}\n${res.extractedText}`
              : res.extractedText
          );
        }
        setScheduleStatus(
          res.ocrStatus === "vision"
            ? "이미지에서 시간표를 읽어 채웠어요. 필요하면 아래에서 수정해 주세요."
            : res.ocrStatus === "parsed"
              ? "시간표 파일 내용을 불러왔어요."
              : "이미지 파일을 첨부했어요. 아래에 핵심 시간표만 한 줄 적어 주면 더 정확해져요."
        );
      } else if (
        file.type.startsWith("text/") ||
        /\.(txt|csv|ics|md|json)$/i.test(file.name)
      ) {
        const text = (await file.text()).trim().slice(0, 1500);
        setScheduleFileName(file.name);
        setTimetableSummary(text);
        setScheduleStatus("시간표 파일 내용을 불러왔어요.");
      } else {
        setScheduleFileName(file.name);
        setScheduleStatus("파일이 선택되었어요. 입양 후 시간표 카드에서 바로 저장할 수 있어요.");
      }
    } catch (err) {
      setScheduleStatus(null);
      setError(formatApiError(err));
    } finally {
      setParsingFile(false);
    }
  };

  const handleSchedulePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const fileItem = items.find(
      (item) => item.kind === "file" && Boolean(item.getAsFile())
    );
    if (fileItem) {
      const file = fileItem.getAsFile();
      if (file) {
        e.preventDefault();
        void handleScheduleFile(file);
      }
    }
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
        companion: isCompanion
          ? {
              petSpecies: companionPet,
              petName:
                companionPet === "none"
                  ? undefined
                  : companionPetName.trim() || undefined,
            }
          : undefined,
        schedule: isSchedule
          ? {
              timetableSummary: timetableSummary.trim() || undefined,
              focusSubjects: focusSubjects.trim() || undefined,
              fileName: scheduleFileName ?? undefined,
              filePath: scheduleFilePath ?? undefined,
            }
          : undefined,
      });
      setName("");
      setGoalTitle("");
      setCompanionPetName("");
      setTimetableSummary("");
      setFocusSubjects("");
      setScheduleFileName(null);
      setScheduleFilePath(null);
      setScheduleStatus(null);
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

          {isCompanion ? (
            <div className="field-block">
              <label className="field-label font-pixel">함께 사는 반려동물</label>
              <div className="chip-grid">
                {COMPANION_PET_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`pixel-chip font-pixel ${companionPet === opt.id ? "is-active" : ""}`}
                    onClick={() => setCompanionPet(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {companionPet !== "none" ? (
                <input
                  type="text"
                  className="pixel-input font-copy"
                  value={companionPetName}
                  onChange={(e) => setCompanionPetName(e.target.value)}
                  placeholder="반려동물 이름 (예: 보리)"
                  maxLength={20}
                  aria-label="반려동물 이름"
                />
              ) : null}
            </div>
          ) : null}

          {isSchedule ? (
            <div className="field-block">
              <label className="field-label font-pixel">
                학교·학원 시간표 파일 붙여넣기 · 첨부 (선택)
              </label>
              <div
                className={`schedule-dropzone ${scheduleDragOver ? "is-drag-over" : ""}`}
                onPaste={handleSchedulePaste}
                onDragOver={(e) => {
                  e.preventDefault();
                  setScheduleDragOver(true);
                }}
                onDragLeave={() => setScheduleDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setScheduleDragOver(false);
                  void handleScheduleFile(e.dataTransfer.files?.[0]);
                }}
              >
                <div className="schedule-dropzone__bar">
                  <span className="font-copy" style={{ fontSize: 12 }}>
                    시간표 이미지·CSV·TXT·ICS 파일을 드래그하거나 Ctrl/Cmd+V로 붙여넣으세요
                  </span>
                  <input
                    ref={scheduleFileInputRef}
                    type="file"
                    accept="image/*,.txt,.csv,.ics,.md,.json"
                    className="sr-only-input"
                    onChange={(e) => void handleScheduleFile(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--ghost font-pixel"
                    disabled={parsingFile}
                    onClick={() => scheduleFileInputRef.current?.click()}
                  >
                    {parsingFile ? "읽는 중..." : "+ 파일 첨부"}
                  </button>
                </div>

                {scheduleFileName ? (
                  <div className="file-pill font-copy">
                    <span>{scheduleFileName}</span>
                    <button
                      type="button"
                      className="pixel-btn pixel-btn--ghost"
                      style={{ padding: "0 8px" }}
                      onClick={() => {
                        setScheduleFileName(null);
                        setScheduleFilePath(null);
                        setScheduleStatus(null);
                        if (scheduleFileInputRef.current) {
                          scheduleFileInputRef.current.value = "";
                        }
                      }}
                    >
                      제거
                    </button>
                  </div>
                ) : null}

                {scheduleFilePath ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={scheduleFilePath}
                    alt="첨부한 시간표 미리보기"
                    className="schedule-dropzone__thumb"
                  />
                ) : null}

                <textarea
                  className="pixel-input font-copy schedule-textarea"
                  value={timetableSummary}
                  onChange={(e) => setTimetableSummary(e.target.value)}
                  onPaste={handleSchedulePaste}
                  placeholder="여기에 시간표 파일/스크린샷을 Cmd+V로 붙여넣거나 직접 입력하세요 (예: 평일 09~16시 학교, 월수금 18~20시 수학학원)"
                  maxLength={1500}
                  aria-label="학교·학원 시간표"
                />

                {scheduleStatus ? (
                  <p className="field-hint font-copy">{scheduleStatus}</p>
                ) : null}
              </div>

              <input
                type="text"
                className="pixel-input font-copy"
                value={focusSubjects}
                onChange={(e) => setFocusSubjects(e.target.value)}
                placeholder="추천받고 싶은 과목·활동 (예: 수학 복습, 영어 단어)"
                maxLength={80}
                aria-label="집중 과목·활동"
              />
            </div>
          ) : null}

          <div className="field-block">
            <label className="field-label font-pixel">
              종족 선택 (최종 캐릭터 루미 포함 7종 자유 선택)
            </label>
            <div className="species-grid">
              {speciesPreviews.map((sp) => (
                <button
                  key={sp.id}
                  type="button"
                  className={`species-card ${
                    species === sp.id ? "is-active" : ""
                  } ${sp.id === "lumi" ? "species-card--featured" : ""}`}
                  onClick={() => setSpecies(sp.id)}
                >
                  {sp.badge ? (
                    <span className="species-card__badge font-pixel">
                      {sp.badge}
                    </span>
                  ) : null}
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
            {species === "lumi" ? (
              <p className="field-hint font-copy">
                루미(Lumi)는 반려동물 케어와 학습 일정관리를 함께 담당하는 대표 통합 캐릭터예요.
              </p>
            ) : null}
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
              placeholder={
                isCompanion
                  ? "예: 보리 돌봄이 루미"
                  : isSchedule
                    ? "예: 시간표 코치 루미"
                    : "예: 공부 여우 루미, 별빛 부엉이 아토"
              }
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
