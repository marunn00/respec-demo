"use client";

import React, { useMemo, useState } from "react";
import {
  buildCreatorSampleLine,
  CAMERA_PRESET_SPECS,
  DEFAULT_CREATOR_CONFIG,
  formatMinuteClock,
  resolveCreatorTone,
  SPECIES_CREATOR_PRESETS,
  TONE_LABELS,
  type CreatorBackdropMode,
  type CreatorCameraPreset,
  type CreatorExpression,
  type CreatorProp,
  type CreatorRenderStyle,
  type CreatorStudioConfig,
  type CreatorToneId,
  type CreatorWeather,
} from "@/lib/creatorStudio";
import type { PetSummary } from "@/lib/pets";
import type { SpeciesId, TimePeriod } from "@/lib/types";
import { classifyTimePeriod } from "@/scene/clock";
import { VISUAL_REFERENCE_PROFILES } from "@/scene/renderReferences";
import { PixelIcon } from "../hud/PixelIcon";

export interface CreatorStudioPanelProps {
  open: boolean;
  activePet: PetSummary | null;
  period: TimePeriod;
  config: CreatorStudioConfig;
  initialTab?: "style" | "world" | "tone";
  onChange: (next: CreatorStudioConfig) => void;
  onPreviewBubble: (payload: {
    text: string;
    factBadge: string;
    toneLabel: string;
  }) => void;
  onClose: () => void;
}

const BACKDROP_MODES: { id: CreatorBackdropMode; title: string; desc: string }[] = [
  {
    id: "fairytale_harbor",
    title: "동화·판타지 해안 마을",
    desc: "북유럽 박공집 · 절벽 성채 · 물 반사 나무 부두",
  },
  {
    id: "classic_room",
    title: "기존 방 / 마인드 허브",
    desc: "원래 8×8 마이룸 & 테라리움 배경",
  },
];

const CAMERA_PRESET_LIST: CreatorCameraPreset[] = [
  "closeup",
  "portrait",
  "overview",
];

const RENDER_STYLES: { id: CreatorRenderStyle; title: string; desc: string }[] = [
  {
    id: "3d_distinct",
    title: "3D 직관 특징형",
    desc: "귀·주둥이·뿔·날개·꼬리 입체 조형",
  },
  {
    id: "chiikawa_sketch",
    title: "치이카와 낙서풍",
    desc: "듬성듬성 성의없는 손그림 지글",
  },
  {
    id: "pixel",
    title: "기존 픽셀 2.5D",
    desc: "원래 re:spec 픽셀 스프라이트",
  },
];

const ROOM_THEMES: { id: string; label: string }[] = [
  { id: "theme_cozy_loft", label: "코지 네오 로프트" },
  { id: "theme_study", label: "따뜻한 서재" },
  { id: "theme_gym", label: "홈트 스튜디오" },
  { id: "theme_rooftop", label: "루프탑 테라스" },
  { id: "theme_observatory", label: "밤하늘 천문대" },
  { id: "theme_teahouse", label: "신비한 사주 다실" },
];

const WEATHER_OPTIONS: { id: CreatorWeather; label: string }[] = [
  { id: "clear", label: "맑음" },
  { id: "petals", label: "파스텔 꽃잎" },
  { id: "rain", label: "보슬비" },
  { id: "fireflies", label: "반딧불이" },
  { id: "snow", label: "눈송이" },
];

const EXPR_OPTIONS: { id: CreatorExpression; label: string }[] = [
  { id: "happy", label: "미소" },
  { id: "sparkle", label: "반짝" },
  { id: "sleepy", label: "졸림" },
  { id: "shy", label: "수줍" },
  { id: "calm", label: "차분" },
];

const PROP_OPTIONS: { id: CreatorProp; label: string }[] = [
  { id: "auto", label: "종족 추천" },
  { id: "none", label: "없음" },
  { id: "ribbon", label: "리본" },
  { id: "beret", label: "베레모" },
  { id: "glasses", label: "안경" },
  { id: "scarf", label: "목도리" },
  { id: "flower", label: "꽃핀" },
  { id: "star", label: "별왕관" },
];

const SPECIES_LIST: SpeciesId[] = [
  "lumi",
  "shiba",
  "cat",
  "fox",
  "owl",
  "dragon",
  "spirit",
];

const TIME_PRESETS: { label: string; minute: number | null }[] = [
  { label: "실시간", minute: null },
  { label: "새벽 06:10", minute: 370 },
  { label: "아침 08:30", minute: 510 },
  { label: "낮 14:00", minute: 840 },
  { label: "노을 18:15", minute: 1095 },
  { label: "밤 22:30", minute: 1350 },
];

export function CreatorStudioPanel({
  open,
  activePet,
  period,
  config,
  initialTab = "style",
  onChange,
  onPreviewBubble,
  onClose,
}: CreatorStudioPanelProps) {
  const [tab, setTab] = useState<"style" | "world" | "tone">(initialTab);
  const [customLine, setCustomLine] = useState("");
  const [copied, setCopied] = useState(false);

  const effectiveSpecies: SpeciesId =
    config.overrideSpecies ?? activePet?.species ?? "lumi";
  const preset = SPECIES_CREATOR_PRESETS[effectiveSpecies];
  const effectivePeriod: TimePeriod =
    config.timeMinute !== null ? classifyTimePeriod(config.timeMinute) : period;
  const resolvedTone = resolveCreatorTone(effectiveSpecies, config);

  const exportJson = useMemo(
    () =>
      JSON.stringify(
        {
          species: effectiveSpecies,
          silhouette: preset.silhouetteNote,
          recommendedTone: TONE_LABELS[resolvedTone],
          speechPoint: preset.speechPoint,
          recommendedTheme: preset.recommendedThemeId,
          creatorConfig: config,
        },
        null,
        2
      ),
    [effectiveSpecies, preset, resolvedTone, config]
  );

  if (!open) return null;

  const patch = (partial: Partial<CreatorStudioConfig>) => {
    onChange({ ...config, ...partial });
  };

  const handleSelectSpecies = (species: SpeciesId | null) => {
    if (!species) {
      patch({ overrideSpecies: null });
      return;
    }
    const sp = SPECIES_CREATOR_PRESETS[species];
    if (config.autoBindPreset) {
      patch({
        enabled: true,
        overrideSpecies: species,
        overrideThemeId: sp.recommendedThemeId,
        weather: sp.defaultWeather,
        prop: "auto",
        personalityTone: "auto",
      });
    } else {
      patch({ enabled: true, overrideSpecies: species });
    }
  };

  const handleApplyRecommendedSet = () => {
    patch({
      enabled: true,
      pastelFairytaleBg: true,
      overrideThemeId: preset.recommendedThemeId,
      weather: preset.defaultWeather,
      prop: "auto",
      personalityTone: "auto",
    });
    const sample = buildCreatorSampleLine(
      effectiveSpecies,
      { ...config, personalityTone: "auto" },
      "time",
      effectivePeriod
    );
    onPreviewBubble({
      text: sample.text,
      factBadge: `${sample.toneLabel} · 추천 세트 적용`,
      toneLabel: sample.toneLabel,
    });
  };

  const handleTriggerSample = (sit: "time" | "done" | "miss" | "domain") => {
    const sample = buildCreatorSampleLine(
      effectiveSpecies,
      config,
      sit,
      effectivePeriod
    );
    onPreviewBubble({
      text: sample.text,
      factBadge: `${sample.toneLabel} · ${
        config.speechLevel === "casual" ? "반말" : "해요체"
      }`,
      toneLabel: sample.toneLabel,
    });
  };

  const handleCopyJson = () => {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(exportJson);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <aside
      className="creator-panel pointer-auto"
      aria-label="re:spec 제작자 툴"
    >
      <div className="creator-panel__header">
        <div>
          <div className="creator-panel__title font-pixel">
            <PixelIcon name="sparkle" size={14} />
            <span>제작자 툴 · 3D &amp; 치이카와 스튜디오</span>
          </div>
          <p className="creator-panel__sub font-copy">
            동화·판타지 해안 마을 근접 시점 · 3D 직관 특징 · 치이카와 낙서풍 · 24h 조명
          </p>
        </div>
        <div className="creator-panel__head-actions">
          <button
            type="button"
            className={`pixel-chip font-pixel ${config.enabled ? "is-active" : ""}`}
            onClick={() => patch({ enabled: !config.enabled })}
          >
            {config.enabled ? "적용 ON" : "적용 OFF"}
          </button>
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost"
            onClick={onClose}
            aria-label="제작자 툴 닫기"
          >
            <PixelIcon name="close" size={12} />
          </button>
        </div>
      </div>

      <div className="creator-panel__tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "style"}
          className={`creator-tab font-pixel ${tab === "style" ? "is-active" : ""}`}
          onClick={() => setTab("style")}
        >
          1. 캐릭터·테마
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "world"}
          className={`creator-tab font-pixel ${tab === "world" ? "is-active" : ""}`}
          onClick={() => setTab("world")}
        >
          2. 동화배경·시점
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "tone"}
          className={`creator-tab font-pixel ${tab === "tone" ? "is-active" : ""}`}
          onClick={() => setTab("tone")}
        >
          3. 성격·말풍선
        </button>
      </div>

      <div className="creator-panel__body">
        {tab === "style" ? (
          <>
            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                렌더 디자인 테마 (즉시 비교)
              </div>
              <div className="creator-style-grid">
                {RENDER_STYLES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`creator-style-btn ${
                      config.enabled && config.renderStyle === item.id
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => patch({ enabled: true, renderStyle: item.id })}
                  >
                    <strong className="font-pixel">{item.title}</strong>
                    <span className="font-copy">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  종족 7종 미리보기 (실제 DB 변경 없음)
                </span>
                <button
                  type="button"
                  className={`creator-mini-toggle font-pixel ${
                    config.autoBindPreset ? "is-active" : ""
                  }`}
                  onClick={() =>
                    patch({ autoBindPreset: !config.autoBindPreset })
                  }
                >
                  추천 톤·배경 연동 {config.autoBindPreset ? "ON" : "OFF"}
                </button>
              </div>
              <div className="creator-chip-row">
                <button
                  type="button"
                  className={`pixel-chip font-pixel ${
                    config.overrideSpecies === null ? "is-active" : ""
                  }`}
                  onClick={() => handleSelectSpecies(null)}
                >
                  내 펫 그대로
                </button>
                {SPECIES_LIST.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    className={`pixel-chip font-pixel ${
                      config.overrideSpecies === sp ? "is-active" : ""
                    }`}
                    onClick={() => handleSelectSpecies(sp)}
                  >
                    {SPECIES_CREATOR_PRESETS[sp].label}
                  </button>
                ))}
              </div>
              <div className="creator-note font-copy">
                <strong>직관 특징:</strong> {preset.silhouetteNote}
                <br />
                <strong>추천 조합:</strong> {preset.toneLabel} ·{" "}
                {preset.recommendedThemeLabel}
              </div>
              <button
                type="button"
                className="pixel-btn pixel-btn--mint font-pixel"
                style={{ width: "100%", marginTop: 6 }}
                onClick={handleApplyRecommendedSet}
              >
                {preset.label} 추천 톤·찰떡 배경 한 번에 적용
              </button>
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                표정 · 시그니처 소품
              </div>
              <div className="creator-chip-row" style={{ marginBottom: 8 }}>
                {EXPR_OPTIONS.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    className={`pixel-chip font-pixel ${
                      config.expression === ex.id ? "is-active" : ""
                    }`}
                    onClick={() => patch({ enabled: true, expression: ex.id })}
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
              <div className="creator-chip-row">
                {PROP_OPTIONS.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    className={`pixel-chip font-pixel ${
                      config.prop === pr.id ? "is-active" : ""
                    }`}
                    onClick={() => patch({ enabled: true, prop: pr.id })}
                  >
                    {pr.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                형태 · 낙서 듬성듬성 세부 조정
              </div>
              <label className="creator-slider">
                <span>캐릭터 크기</span>
                <input
                  type="range"
                  min={75}
                  max={145}
                  value={config.petScale}
                  onChange={(e) =>
                    patch({ enabled: true, petScale: Number(e.target.value) })
                  }
                />
                <strong>{config.petScale}%</strong>
              </label>
              <label className="creator-slider">
                <span>종족 특징 강조</span>
                <input
                  type="range"
                  min={75}
                  max={140}
                  value={config.featureSharpness}
                  onChange={(e) =>
                    patch({
                      enabled: true,
                      featureSharpness: Number(e.target.value),
                    })
                  }
                />
                <strong>{config.featureSharpness}%</strong>
              </label>
              <label className="creator-slider">
                <span>낙서 듬성듬성</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={config.sketchWobble}
                  onChange={(e) =>
                    patch({
                      enabled: true,
                      sketchWobble: Number(e.target.value),
                    })
                  }
                />
                <strong>{config.sketchWobble}%</strong>
              </label>
            </div>
          </>
        ) : null}

        {tab === "world" ? (
          <>
            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                아트 레퍼런스 · 렌더링 무드 (기존 프로젝트 기준)
              </div>
              <div className="creator-style-grid" style={{ gridTemplateColumns: "1fr" }}>
                {(Object.values(VISUAL_REFERENCE_PROFILES)).map((refItem) => (
                  <button
                    key={refItem.id}
                    type="button"
                    className={`creator-style-btn ${
                      config.enabled && config.renderReference === refItem.id
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() =>
                      patch({
                        enabled: true,
                        renderReference: refItem.id,
                        timeMinute:
                          refItem.suggestedTimeMinute ?? config.timeMinute,
                      })
                    }
                  >
                    <strong className="font-pixel">{refItem.title}</strong>
                    <span className="font-copy">
                      {refItem.referenceSources} — {refItem.summary}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                배경 월드 · 컨셉 선택
              </div>
              <div
                className="creator-style-grid"
                style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}
              >
                {BACKDROP_MODES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`creator-style-btn ${
                      config.enabled && config.backdropMode === item.id
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() =>
                      patch({ enabled: true, backdropMode: item.id })
                    }
                  >
                    <strong className="font-pixel">{item.title}</strong>
                    <span className="font-copy">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                가까운 동화 시점 (카메라 구도 · 거리 · 각도)
              </div>
              <div className="creator-style-grid" style={{ marginBottom: 8 }}>
                {CAMERA_PRESET_LIST.map((presetId) => {
                  const spec = CAMERA_PRESET_SPECS[presetId];
                  return (
                    <button
                      key={presetId}
                      type="button"
                      className={`creator-style-btn ${
                        config.cameraPreset === presetId ? "is-active" : ""
                      }`}
                      onClick={() =>
                        patch({
                          enabled: true,
                          cameraPreset: presetId,
                          cameraDistance: spec.distance,
                          cameraPitchDeg: spec.pitchDeg,
                        })
                      }
                    >
                      <strong className="font-pixel">{spec.label}</strong>
                      <span className="font-copy">{spec.desc}</span>
                    </button>
                  );
                })}
              </div>
              <label className="creator-slider">
                <span>시점 거리</span>
                <input
                  type="range"
                  min={4}
                  max={14}
                  step={0.2}
                  value={config.cameraDistance}
                  onChange={(e) =>
                    patch({
                      enabled: true,
                      cameraDistance: Number(e.target.value),
                    })
                  }
                />
                <strong>{config.cameraDistance.toFixed(1)}m</strong>
              </label>
              <label className="creator-slider">
                <span>눈높이 각도</span>
                <input
                  type="range"
                  min={8}
                  max={38}
                  step={1}
                  value={config.cameraPitchDeg}
                  onChange={(e) =>
                    patch({
                      enabled: true,
                      cameraPitchDeg: Number(e.target.value),
                    })
                  }
                />
                <strong>{config.cameraPitchDeg}°</strong>
              </label>
            </div>

            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  파스텔 동화 하늘 · 기존 방 테마
                </span>
                <button
                  type="button"
                  className={`creator-mini-toggle font-pixel ${
                    config.pastelFairytaleBg ? "is-active" : ""
                  }`}
                  onClick={() =>
                    patch({
                      enabled: true,
                      pastelFairytaleBg: !config.pastelFairytaleBg,
                    })
                  }
                >
                  파스텔 동화 {config.pastelFairytaleBg ? "ON" : "OFF"}
                </button>
              </div>
              <div className="creator-chip-row">
                <button
                  type="button"
                  className={`pixel-chip font-pixel ${
                    config.overrideThemeId === null ? "is-active" : ""
                  }`}
                  onClick={() => patch({ overrideThemeId: null })}
                >
                  현재 방 테마
                </button>
                {ROOM_THEMES.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    className={`pixel-chip font-pixel ${
                      config.overrideThemeId === th.id ? "is-active" : ""
                    }`}
                    onClick={() =>
                      patch({
                        enabled: true,
                        backdropMode: "classic_room",
                        overrideThemeId: th.id,
                      })
                    }
                  >
                    {th.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  24시간 연속 시간대 ({config.timeMinute !== null ? formatMinuteClock(config.timeMinute) : "실시간"})
                </span>
                <button
                  type="button"
                  className={`creator-mini-toggle font-pixel ${
                    config.timeAutoPlay ? "is-active" : ""
                  }`}
                  onClick={() =>
                    patch({
                      enabled: true,
                      timeMinute: config.timeMinute ?? 480,
                      timeAutoPlay: !config.timeAutoPlay,
                    })
                  }
                >
                  {config.timeAutoPlay ? "타임랩스 정지" : "24h 자동 흐름"}
                </button>
              </div>
              <label className="creator-slider">
                <span>시각 (0~24시)</span>
                <input
                  type="range"
                  min={0}
                  max={1439}
                  value={config.timeMinute ?? 840}
                  onChange={(e) =>
                    patch({
                      enabled: true,
                      timeAutoPlay: false,
                      timeMinute: Number(e.target.value),
                    })
                  }
                />
                <strong>
                  {config.timeMinute !== null
                    ? formatMinuteClock(config.timeMinute)
                    : "실시간"}
                </strong>
              </label>
              <div className="creator-chip-row" style={{ marginTop: 6 }}>
                {TIME_PRESETS.map((tp) => (
                  <button
                    key={tp.label}
                    type="button"
                    className={`pixel-chip font-pixel ${
                      config.timeMinute === tp.minute ? "is-active" : ""
                    }`}
                    onClick={() =>
                      patch({
                        enabled: true,
                        timeAutoPlay: false,
                        timeMinute: tp.minute,
                      })
                    }
                  >
                    {tp.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                날씨 입자 · 조명 강도
              </div>
              <div className="creator-chip-row" style={{ marginBottom: 8 }}>
                {WEATHER_OPTIONS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    className={`pixel-chip font-pixel ${
                      config.weather === w.id ? "is-active" : ""
                    }`}
                    onClick={() => patch({ enabled: true, weather: w.id })}
                  >
                    {w.label}
                  </button>
                ))}
              </div>
              <label className="creator-slider">
                <span>입자 밀도</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={config.particleDensity}
                  onChange={(e) =>
                    patch({
                      enabled: true,
                      particleDensity: Number(e.target.value),
                    })
                  }
                />
                <strong>{config.particleDensity}%</strong>
              </label>
              <label className="creator-slider">
                <span>햇살·하늘 빛</span>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={config.sunIntensity}
                  onChange={(e) =>
                    patch({
                      enabled: true,
                      sunIntensity: Number(e.target.value),
                    })
                  }
                />
                <strong>{config.sunIntensity}%</strong>
              </label>
              <label className="creator-slider">
                <span>램프·창문 빛</span>
                <input
                  type="range"
                  min={30}
                  max={160}
                  value={config.lampGlow}
                  onChange={(e) =>
                    patch({ enabled: true, lampGlow: Number(e.target.value) })
                  }
                />
                <strong>{config.lampGlow}%</strong>
              </label>
            </div>
          </>
        ) : null}

        {tab === "tone" ? (
          <>
            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                추천 성격 톤 &amp; 말투 레벨
              </div>
              <div className="creator-chip-row" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className={`pixel-chip font-pixel ${
                    config.personalityTone === "auto" ? "is-active" : ""
                  }`}
                  onClick={() => patch({ personalityTone: "auto" })}
                >
                  종족 추천 ({preset.toneLabel})
                </button>
                {(
                  Object.keys(TONE_LABELS) as Exclude<CreatorToneId, "auto">[]
                ).map((tid) => (
                  <button
                    key={tid}
                    type="button"
                    className={`pixel-chip font-pixel ${
                      config.personalityTone === tid ? "is-active" : ""
                    }`}
                    onClick={() => patch({ personalityTone: tid })}
                  >
                    {TONE_LABELS[tid]}
                  </button>
                ))}
              </div>
              <div className="creator-chip-row">
                <button
                  type="button"
                  className={`pixel-chip font-pixel ${
                    config.speechLevel === "casual" ? "is-active" : ""
                  }`}
                  onClick={() => patch({ speechLevel: "casual" })}
                >
                  친근한 반말
                </button>
                <button
                  type="button"
                  className={`pixel-chip font-pixel ${
                    config.speechLevel === "polite" ? "is-active" : ""
                  }`}
                  onClick={() => patch({ speechLevel: "polite" })}
                >
                  부드러운 해요체
                </button>
              </div>
              <div className="creator-note font-copy">
                <strong>말투 포인트:</strong> {preset.speechPoint}
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                실제 펫 말풍선 즉시 테스트
              </div>
              <div className="creator-chip-row" style={{ marginBottom: 8 }}>
                <button
                  type="button"
                  className="pixel-btn font-pixel"
                  onClick={() => handleTriggerSample("time")}
                >
                  시간대 인사
                </button>
                <button
                  type="button"
                  className="pixel-btn font-pixel"
                  onClick={() => handleTriggerSample("done")}
                >
                  루틴 완료
                </button>
                <button
                  type="button"
                  className="pixel-btn font-pixel"
                  onClick={() => handleTriggerSample("miss")}
                >
                  실패 위로
                </button>
                <button
                  type="button"
                  className="pixel-btn font-pixel"
                  onClick={() => handleTriggerSample("domain")}
                >
                  돌봄·일정
                </button>
              </div>
              <div className="creator-custom-row">
                <input
                  type="text"
                  className="pixel-input font-copy"
                  placeholder="직접 말풍선 대사 입력..."
                  value={customLine}
                  onChange={(e) => setCustomLine(e.target.value)}
                />
                <button
                  type="button"
                  className="pixel-btn pixel-btn--mint font-pixel"
                  onClick={() => {
                    if (!customLine.trim()) return;
                    onPreviewBubble({
                      text: customLine.trim(),
                      factBadge: `${TONE_LABELS[resolvedTone]} · 제작자 테스트`,
                      toneLabel: TONE_LABELS[resolvedTone],
                    });
                  }}
                >
                  띄우기
                </button>
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  제작자 설정 JSON
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="pixel-btn font-pixel"
                    onClick={() =>
                      onChange({ ...DEFAULT_CREATOR_CONFIG, enabled: true })
                    }
                  >
                    초기화
                  </button>
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--mint font-pixel"
                    onClick={handleCopyJson}
                  >
                    {copied ? "복사됨!" : "JSON 복사"}
                  </button>
                </div>
              </div>
              <pre className="creator-json">{exportJson}</pre>
            </div>
          </>
        ) : null}
      </div>
    </aside>
  );
}
