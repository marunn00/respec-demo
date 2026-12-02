"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechBubbleState } from "@/hooks/useGameState";
import {
  createPetTask,
  formatApiError,
  getHealthStatus,
  getPetConnectors,
  getStudyProfile,
  logStudySession,
  saveStudyProfile,
  verifyStudyPdf,
  type HealthRuntimeResult,
  type PetConnectorsResult,
  type StudyProfileResult,
  type VerifyPdfResult,
} from "@/lib/apiClient";
import type { CreatorWeather } from "@/lib/creatorStudio";
import type { PetSummary } from "@/lib/pets";
import type { VfxKind } from "@/scene/petBillboard";
import { PixelIcon } from "../hud/PixelIcon";

export interface ExternalHubPanelProps {
  open: boolean;
  nickname: string;
  activePet: PetSummary | null;
  liveWeatherSync: boolean;
  onSyncWeatherToScene: (weather: CreatorWeather, enableSync: boolean) => void;
  onRefresh: () => Promise<void>;
  onTriggerVfx: (petId: number, kind: VfxKind) => void;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

const MODE_LABELS: Record<string, string> = {
  school: "학기 기본 모드",
  "exam-prep": "시험 대비 모드 (D-14)",
  vacation: "방학 집중 모드",
  recovery: "공휴일·회복 휴식 모드",
  "academy-heavy": "학원 집중일 (부담 완화)",
};

const WALK_LEVEL_LABELS: Record<string, { label: string; cls: string }> = {
  safe: { label: "산책 쾌적", cls: "status-tag--mint" },
  caution: { label: "환경 주의", cls: "status-tag--amber" },
  indoor_recommended: { label: "실내 놀이 권장", cls: "status-tag--amber" },
};

function mapWeatherToScene(w: {
  temperatureC: number;
  precipitationMm?: number;
}): CreatorWeather {
  const rain = w.precipitationMm ?? 0;
  if (rain >= 0.4) {
    return w.temperatureC <= 1 ? "snow" : "rain";
  }
  if (w.temperatureC <= 0) return "snow";
  return "petals";
}

export function ExternalHubPanel({
  open,
  nickname,
  activePet,
  liveWeatherSync,
  onSyncWeatherToScene,
  onRefresh,
  onTriggerVfx,
  onShowBubble,
  onError,
  onClose,
}: ExternalHubPanelProps) {
  const [tab, setTab] = useState<"pet" | "study">(
    activePet?.category === "schedule" || activePet?.category === "study"
      ? "study"
      : "pet"
  );
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [connectors, setConnectors] = useState<PetConnectorsResult | null>(null);
  const [studyProfile, setStudyProfile] = useState<StudyProfileResult | null>(null);
  const [health, setHealth] = useState<HealthRuntimeResult | null>(null);

  // Study profile quiz state
  const [answers, setAnswers] = useState<("a" | "b" | "c")[]>(["a", "a", "a", "a"]);
  const [examDateInput, setExamDateInput] = useState("");
  const [isVacation, setIsVacation] = useState(false);

  // Study session logger state
  const [durationMin, setDurationMin] = useState<number>(30);
  const [isWarmup, setIsWarmup] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [hasProof, setHasProof] = useState(false);

  // PDF hash diff verification state
  const [pdfResult, setPdfResult] = useState<VerifyPdfResult | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const loadAll = useCallback(
    async (opts?: { nearby?: boolean; macCalendar?: boolean }) => {
      if (!activePet) return;
      setLoading(true);
      try {
        const [connRes, profRes, healthRes] = await Promise.all([
          getPetConnectors(nickname, activePet.id, opts),
          getStudyProfile(nickname, activePet.id),
          getHealthStatus().catch(() => null),
        ]);
        setConnectors(connRes);
        setStudyProfile(profRes);
        setExamDateInput(profRes.examDates[0] ?? "");
        setIsVacation(profRes.isVacation);
        if (healthRes) setHealth(healthRes);
        if (liveWeatherSync) {
          onSyncWeatherToScene(mapWeatherToScene(connRes.petCare.weather.weather), true);
        }
      } catch (err) {
        onError(formatApiError(err));
      } finally {
        setLoading(false);
      }
    },
    [nickname, activePet, liveWeatherSync, onSyncWeatherToScene, onError]
  );

  useEffect(() => {
    if (!open || !activePet) return;
    setTab(
      activePet.category === "schedule" || activePet.category === "study"
        ? "study"
        : "pet"
    );
    void loadAll();
  }, [open, activePet?.id]);

  if (!open) return null;

  if (!activePet) {
    return (
      <aside className="creator-panel ext-hub-panel pointer-auto" aria-label="외부 연동 허브">
        <div className="creator-panel__header">
          <div className="creator-panel__title font-pixel">
            <PixelIcon name="sparkle" size={14} />
            <span>외부 연동 · 케어/일정 허브</span>
          </div>
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost"
            onClick={onClose}
            aria-label="닫기"
          >
            <PixelIcon name="close" size={12} />
          </button>
        </div>
        <div className="creator-panel__body">
          <p className="font-copy" style={{ fontSize: 12.5 }}>
            먼저 상단에서 펫을 입양하거나 선택하면 Open-Meteo 산책 지수, 주변 동물병원, 학습 성향 진단, PDF 해시 인증을 바로 쓸 수 있어요.
          </p>
        </div>
      </aside>
    );
  }

  const handleAddIndoorRoutine = async () => {
    const alt = connectors?.petCare.walkSafety.indoorAlternative;
    if (!alt) return;
    setBusy("indoor");
    try {
      await createPetTask(nickname, activePet.id, {
        title: alt.title,
        difficulty: alt.difficulty,
      });
      onTriggerVfx(activePet.id, "celebrate");
      onShowBubble({
        petId: activePet.id,
        petName: activePet.name,
        text: `오늘 산책 대신 "${alt.title}" 루틴을 할 일에 넣어 뒀어!`,
        factBadge: "실내 루틴 추가",
        isThinking: false,
        isProactive: false,
      });
      await onRefresh();
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleCopyVetSummary = async () => {
    if (!connectors) return;
    try {
      await navigator.clipboard.writeText(connectors.petCare.vetSummary.markdownText);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      onError("클립보드 복사에 실패했어요.");
    }
  };

  const handleSaveProfile = async () => {
    setBusy("profile");
    try {
      const examDates = examDateInput.trim() ? [examDateInput.trim()] : [];
      const res = await saveStudyProfile(nickname, activePet.id, {
        answers,
        examDates,
        isVacation,
      });
      setStudyProfile(res);
      onShowBubble({
        petId: activePet.id,
        petName: activePet.name,
        text: `${res.studyTypeMeta?.label ?? "맞춤"} 성향으로 저장했어! 오늘 권장 집중 블록은 ${res.recommendedBlockMin}분이야.`,
        factBadge: MODE_LABELS[res.mode] ?? res.mode,
        isThinking: false,
        isProactive: false,
      });
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleLogStudySession = async () => {
    setBusy("session");
    try {
      const res = await logStudySession(nickname, activePet.id, {
        durationMin,
        warmup: isWarmup,
        favoriteSubject: isFavorite,
        proof: hasProof,
      });
      if (res.granted) {
        onTriggerVfx(activePet.id, "celebrate");
        onShowBubble({
          petId: activePet.id,
          petName: activePet.name,
          text: `${durationMin}분 학습 블록 완료! 서버 규칙으로 +${res.rewardPoints}P · +${res.rewardXp}XP를 지급했어!`,
          factBadge: `학습 보상 +${res.rewardPoints}P`,
          isThinking: false,
          isProactive: false,
        });
        await onRefresh();
      } else {
        onShowBubble({
          petId: activePet.id,
          petName: activePet.name,
          text: "오늘 5블록 상한에 도달했거나 5분 미만 블록이라 추가 보상은 쉬어 갈게!",
          factBadge: "보상 상한/조건",
          isThinking: false,
          isProactive: false,
        });
      }
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyPdf = async (file: File | null | undefined) => {
    if (!file) return;
    setBusy("pdf");
    try {
      const res = await verifyStudyPdf(nickname, activePet.id, file);
      setPdfResult(res);
      if (res.verified) {
        setHasProof(true);
        onTriggerVfx(activePet.id, "celebrate");
        onShowBubble({
          petId: activePet.id,
          petName: activePet.name,
          text: `로컬 PDF 해시 비교로 ${res.changedPages.length}페이지 필기 변화를 확인했어! 다음 학습 블록에 1.5배 인증을 자동으로 켜 둘게.`,
          factBadge: "PDF 로컬 인증 완료",
          isThinking: false,
          isProactive: false,
        });
      }
    } catch (err) {
      onError(formatApiError(err));
    } finally {
      setBusy(null);
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  };

  const walk = connectors?.petCare.walkSafety;
  const weather = connectors?.petCare.weather;
  const walkBadge = walk ? WALK_LEVEL_LABELS[walk.level] : null;
  const llm = health?.llm;

  return (
    <aside
      className="creator-panel ext-hub-panel pointer-auto"
      aria-label="외부 연동 · 케어/일정 허브"
    >
      <div className="creator-panel__header">
        <div>
          <div className="creator-panel__title font-pixel">
            <PixelIcon name="sparkle" size={14} />
            <span>외부 연동 · 케어/일정 허브</span>
          </div>
          <p className="creator-panel__sub font-copy">
            대상: <strong>{activePet.name}</strong> · Open-Meteo · OSM · PDF 로컬 해시 · .ics
          </p>
        </div>
        <div className="creator-panel__head-actions">
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost font-pixel"
            disabled={loading}
            onClick={() => void loadAll()}
          >
            {loading ? "..." : "새로고침"}
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost"
            onClick={onClose}
            aria-label="외부 연동 허브 닫기"
          >
            <PixelIcon name="close" size={12} />
          </button>
        </div>
      </div>

      <div
        className="creator-panel__tabs"
        style={{ gridTemplateColumns: "repeat(2, 1fr)" }}
        role="tablist"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "pet"}
          className={`creator-panel__tab font-pixel ${tab === "pet" ? "is-active" : ""}`}
          onClick={() => setTab("pet")}
        >
          반려동물 · 산책/병원
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "study"}
          className={`creator-panel__tab font-pixel ${tab === "study" ? "is-active" : ""}`}
          onClick={() => setTab("study")}
        >
          학습일정 · PDF/보상
        </button>
      </div>

      <div className="creator-panel__body">
        {tab === "pet" ? (
          <>
            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  Open-Meteo 실시간 산책 안전 지수
                </span>
                {walkBadge ? (
                  <span className={`status-tag ${walkBadge.cls} font-pixel`}>
                    {walkBadge.label} ({walk?.score}점)
                  </span>
                ) : null}
              </div>

              {weather && walk ? (
                <div className="ext-hub-stack font-copy">
                  <div className="ext-hub-metrics">
                    <span>기온 {weather.weather.temperatureC.toFixed(1)}°C</span>
                    <span>체감 {(weather.weather.apparentTempC ?? weather.weather.temperatureC).toFixed(1)}°C</span>
                    <span>강수 {(weather.weather.precipitationMm ?? 0).toFixed(1)}mm</span>
                    <span>UV {(weather.weather.uvIndex ?? 0).toFixed(1)}</span>
                  </div>
                  <p className="ext-hub-note">{walk.guidance}</p>
                  {walk.reasons.length > 0 ? (
                    <ul className="ext-hub-list">
                      {walk.reasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="ext-hub-btn-row">
                    <button
                      type="button"
                      className={`pixel-btn font-pixel ${liveWeatherSync ? "pixel-btn--mint" : "pixel-btn--ghost"}`}
                      onClick={() =>
                        onSyncWeatherToScene(
                          mapWeatherToScene(weather.weather),
                          !liveWeatherSync
                        )
                      }
                    >
                      3D 배경 날씨 동기화 {liveWeatherSync ? "ON" : "OFF"}
                    </button>
                    {walk.indoorAlternative ? (
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--amber font-pixel"
                        disabled={busy === "indoor"}
                        onClick={() => void handleAddIndoorRoutine()}
                      >
                        + 실내 노즈워크 루틴
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="ext-hub-note font-copy">기상 정보를 불러오는 중...</p>
              )}
            </div>

            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  OSM 주변 동물병원 · 응급 지도
                </span>
                <button
                  type="button"
                  className="creator-mini-toggle font-pixel"
                  disabled={loading}
                  onClick={() => void loadAll({ nearby: true })}
                >
                  주변 병원 조회
                </button>
              </div>
              <p className="ext-hub-note font-copy">
                수의학적 진단·처방 없이 응급 시 즉시 병원 연결만 지원합니다.
              </p>
              {connectors?.petCare.nearbyVets ? (
                connectors.petCare.nearbyVets.places.length > 0 ? (
                  <ul className="ext-hub-list font-copy">
                    {connectors.petCare.nearbyVets.places.slice(0, 5).map((p) => (
                      <li key={p.id}>
                        <a
                          href={p.mapUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ext-hub-link"
                        >
                          {p.name}
                        </a>{" "}
                        ({Math.round(p.distanceMeters)}m
                        {p.phone ? ` · ${p.phone}` : ""})
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="ext-hub-note font-copy">
                    반경 내 OSM 등록 병원이 없거나 오프라인 상태예요. 아래 지도로 바로 확인하세요.
                  </p>
                )
              ) : null}
              {connectors ? (
                <a
                  href={connectors.petCare.emergencyVetMapUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="pixel-btn pixel-btn--ghost font-pixel"
                  style={{ width: "100%", textAlign: "center", textDecoration: "none" }}
                >
                  OpenStreetMap 24시 동물병원 지도 열기
                </a>
              ) : null}
            </div>

            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  동물병원 문진 관찰 메모 (비의료)
                </span>
                <span className="status-tag status-tag--sky font-pixel">
                  {connectors?.petCare.vetSummary.totalEntries ?? 0}건 누적
                </span>
              </div>
              <p className="ext-hub-note font-copy">
                {connectors?.petCare.vetSummary.disclaimer ??
                  "보호자가 입력한 관찰 기록만 진료 참고용으로 자동 정리합니다."}
              </p>
              <div className="ext-hub-btn-row">
                <button
                  type="button"
                  className="pixel-btn pixel-btn--mint font-pixel"
                  onClick={() => void handleCopyVetSummary()}
                >
                  {copiedSummary ? "문진표 복사 완료!" : "문진 요약표 복사"}
                </button>
                {connectors ? (
                  <a
                    href={connectors.calendarExportUrl}
                    download
                    className="pixel-btn pixel-btn--ghost font-pixel"
                    style={{ textDecoration: "none" }}
                  >
                    접종·구충 .ics 저장
                  </a>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  오늘 학습 모드 · 한국 공휴일 자동 반영
                </span>
                {studyProfile ? (
                  <span className="status-tag status-tag--mint font-pixel">
                    {MODE_LABELS[studyProfile.mode] ?? studyProfile.mode}
                  </span>
                ) : null}
              </div>
              {studyProfile ? (
                <div className="ext-hub-stack font-copy">
                  <div className="ext-hub-metrics">
                    <span>오늘 {studyProfile.today}</span>
                    <span>{studyProfile.holidayName ?? "평일/일반일"}</span>
                    <span>권장 블록 {studyProfile.recommendedBlockMin}분</span>
                  </div>
                  {studyProfile.studyTypeMeta ? (
                    <p className="ext-hub-note">
                      <strong>{studyProfile.studyTypeMeta.label}:</strong>{" "}
                      {studyProfile.studyTypeMeta.coachingTip}
                    </p>
                  ) : null}
                  {connectors ? (
                    <a
                      href={connectors.calendarExportUrl}
                      download
                      className="pixel-btn pixel-btn--ghost font-pixel"
                      style={{ textAlign: "center", textDecoration: "none" }}
                    >
                      학습 블록 .ics 캘린더 내보내기
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                점진적 보상 공부 블록 기록 (결정론적 서버 지급)
              </div>
              <div className="creator-chip-row" style={{ marginBottom: 8 }}>
                {[5, 15, 30, 60, 90].map((min) => (
                  <button
                    key={min}
                    type="button"
                    className={`pixel-chip font-pixel ${durationMin === min ? "is-active" : ""}`}
                    onClick={() => setDurationMin(min)}
                  >
                    {min}분
                  </button>
                ))}
              </div>
              <div className="creator-chip-row" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className={`creator-mini-toggle font-pixel ${isWarmup ? "is-active" : ""}`}
                  onClick={() => setIsWarmup((v) => !v)}
                >
                  워밍업 {isWarmup ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  className={`creator-mini-toggle font-pixel ${isFavorite ? "is-active" : ""}`}
                  onClick={() => setIsFavorite((v) => !v)}
                >
                  선호과목 브리지 {isFavorite ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  className={`creator-mini-toggle font-pixel ${hasProof ? "is-active" : ""}`}
                  onClick={() => setHasProof((v) => !v)}
                >
                  인증 1.5배 {hasProof ? "ON" : "OFF"}
                </button>
              </div>
              <button
                type="button"
                className="pixel-btn pixel-btn--amber font-pixel"
                style={{ width: "100%" }}
                disabled={busy === "session"}
                onClick={() => void handleLogStudySession()}
              >
                {busy === "session" ? "보상 계산 중..." : `${durationMin}분 공부 블록 완료 기록`}
              </button>
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                iPad 필기 PDF 로컬 해시 Diff 인증
              </div>
              <p className="ext-hub-note font-copy">
                PDF 본문을 외부로 보내지 않고 페이지 해시만 비교해 필기 변화를 인증합니다.
              </p>
              <input
                ref={pdfInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only-input"
                onChange={(e) => void handleVerifyPdf(e.target.files?.[0])}
              />
              <button
                type="button"
                className="pixel-btn pixel-btn--mint font-pixel"
                style={{ width: "100%" }}
                disabled={busy === "pdf"}
                onClick={() => pdfInputRef.current?.click()}
              >
                {busy === "pdf" ? "로컬 해시 비교 중..." : "PDF 선택해 필기 변화 인증"}
              </button>
              {pdfResult ? (
                <p className="ext-hub-note font-copy" style={{ marginTop: 6 }}>
                  {pdfResult.note}
                </p>
              ) : null}
            </div>

            {studyProfile ? (
              <div className="creator-section">
                <div className="creator-section__title font-pixel">
                  3성향 진단 · 시험일/방학 설정
                </div>
                <div className="ext-hub-stack font-copy">
                  {studyProfile.questions.map((q, qIdx) => (
                    <div key={q.id} className="ext-hub-quiz-q">
                      <span className="ext-hub-quiz-label">{qIdx + 1}. {q.prompt}</span>
                      <div className="creator-chip-row">
                        {q.options.map((opt) => (
                          <button
                            key={opt.choice}
                            type="button"
                            className={`pixel-chip font-copy ${
                              answers[qIdx] === opt.choice ? "is-active" : ""
                            }`}
                            onClick={() =>
                              setAnswers((prev) => {
                                const next = [...prev];
                                next[qIdx] = opt.choice;
                                return next;
                              })
                            }
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <div className="ext-hub-btn-row">
                    <input
                      type="date"
                      className="pixel-input font-copy"
                      value={examDateInput}
                      onChange={(e) => setExamDateInput(e.target.value)}
                      aria-label="다음 시험일"
                    />
                    <button
                      type="button"
                      className={`creator-mini-toggle font-pixel ${isVacation ? "is-active" : ""}`}
                      onClick={() => setIsVacation((v) => !v)}
                    >
                      방학 {isVacation ? "ON" : "OFF"}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--mint font-pixel"
                    disabled={busy === "profile"}
                    onClick={() => void handleSaveProfile()}
                  >
                    {busy === "profile" ? "저장 중..." : "성향·시험일 저장"}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  로컬 앱 · 외부 Ollama 서버 연동 상태
                </span>
                <button
                  type="button"
                  className="creator-mini-toggle font-pixel"
                  disabled={loading}
                  onClick={() => void loadAll({ macCalendar: true })}
                >
                  macOS 캘린더 읽기
                </button>
              </div>
              <ul className="ext-hub-list font-copy">
                <li>
                  ActivityWatch:{" "}
                  <strong>
                    {connectors?.studyLocalProbes.activityWatch.available
                      ? "연결됨"
                      : "미실행 (수동·PDF 경로 활성)"}
                  </strong>
                </li>
                <li>
                  AnkiConnect:{" "}
                  <strong>
                    {connectors?.studyLocalProbes.ankiConnect.available
                      ? `연결됨 (오늘 ${connectors.studyLocalProbes.ankiConnect.reviewedToday ?? 0}장)`
                      : "미실행 (선택 연동)"}
                  </strong>
                </li>
                {connectors?.studyLocalProbes.macCalendar ? (
                  <li>
                    macOS 캘린더:{" "}
                    <strong>
                      {connectors.studyLocalProbes.macCalendar.status === "ok"
                        ? `${connectors.studyLocalProbes.macCalendar.events.length}건 불러옴`
                        : connectors.studyLocalProbes.macCalendar.status}
                    </strong>
                  </li>
                ) : null}
                {llm ? (
                  <li>
                    Ollama 대상:{" "}
                    <strong>
                      {llm.ollamaLocation === "external_server"
                        ? `외부 서버 (${llm.ollamaHost})`
                        : `환경변수 대기 (${llm.ollamaHost} · 외부 서버 주소로 변경 가능)`}
                    </strong>{" "}
                    · 모델 <code>{llm.ollamaModel}</code>
                  </li>
                ) : null}
              </ul>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
