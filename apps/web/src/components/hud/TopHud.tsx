"use client";

import React, { useMemo } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import {
  nextTimeOverrideCycle,
  TIME_OVERRIDE_OPTIONS,
  type TimeOverrideMode,
} from "@/hooks/useClock";
import type { PetSummary } from "@/lib/pets";
import type { TimePeriod } from "@/lib/types";
import { PixelIcon, type PixelIconName } from "./PixelIcon";

export interface TopHudProps {
  nickname: string;
  points: number;
  pets: PetSummary[];
  activePetId: number | null;
  sceneMode: "hub" | "room";
  clockText: string;
  period: TimePeriod;
  periodLabel: string;
  timeOverride: TimeOverrideMode;
  hasDesktopBridge: boolean;
  desktopActivePetId: number | null;
  sseConnected: boolean;
  creatorOpen?: boolean;
  islandOpen?: boolean;
  connectorsOpen?: boolean;
  islandLevel?: number;
  residentCap?: number;
  onEnterHub: () => void;
  onSelectPet: (petId: number) => void;
  onOpenCreateModal: () => void;
  onChangeTimeOverride: (mode: TimeOverrideMode) => void;
  onTriggerProactive: () => void;
  onToggleCreator?: () => void;
  onToggleIsland?: () => void;
  onToggleConnectors?: () => void;
  onToggleDesktop: (petId: number) => void;
  onSwitchAccount: () => void;
}

const PERIOD_ICON_MAP: Record<TimePeriod, PixelIconName> = {
  morning: "morning",
  day: "day",
  sunset: "sunset",
  night: "night",
};

function PetPixelAvatar({ pet }: { pet: PetSummary }) {
  const src = useMemo(
    () => createPetSpriteDataUrl(pet.genome, pet.wearables, "idle", 0, 1),
    [pet.genome, pet.wearables]
  );

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={pet.name}
      width={24}
      height={24}
      className="pixelated top-hud__avatar-img"
      draggable={false}
    />
  );
}

export function TopHud({
  nickname,
  points,
  pets,
  activePetId,
  sceneMode,
  clockText,
  period,
  periodLabel,
  timeOverride,
  hasDesktopBridge,
  desktopActivePetId,
  sseConnected,
  creatorOpen = false,
  islandOpen = false,
  connectorsOpen = false,
  islandLevel = 1,
  residentCap = 8,
  onEnterHub,
  onSelectPet,
  onOpenCreateModal,
  onChangeTimeOverride,
  onTriggerProactive,
  onToggleCreator,
  onToggleIsland,
  onToggleConnectors,
  onToggleDesktop,
  onSwitchAccount,
}: TopHudProps) {
  const targetPet =
    pets.find((p) => p.id === activePetId) ?? pets[0] ?? null;
  const isTargetOnDesktop =
    targetPet !== null && desktopActivePetId === targetPet.id;

  return (
    <header className="top-hud pointer-auto" aria-label="상단 상태 바">
      <div className="top-hud__row top-hud__row--main">
        <div className="top-hud__left">
          {sceneMode === "room" ? (
            <button
              type="button"
              className="pixel-btn pixel-btn--ghost top-hud__hub-btn font-pixel"
              onClick={onEnterHub}
              title="동화 마을 섬으로 나가기"
            >
              <PixelIcon name="hub" size={14} />
              <span>마을 섬</span>
            </button>
          ) : (
            <button
              type="button"
              className="pixel-pill top-hud__brand font-pixel"
              onClick={onSwitchAccount}
              title={`${nickname} 계정 변경`}
            >
              <PixelIcon name="hub" size={14} />
              <span>HUB</span>
              <span
                className={`sse-dot ${sseConnected ? "sse-dot--on" : ""}`}
                title={sseConnected ? "실시간 동기화 중" : "대기 중"}
              />
            </button>
          )}

          <div className="top-hud__pets" role="tablist" aria-label="내 펫 목록">
            {pets.map((pet) => {
              const selected =
                pet.id === activePetId && sceneMode === "room";
              const focusedInHub =
                pet.id === activePetId && sceneMode === "hub";
              return (
                <button
                  key={pet.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`top-hud__pet-chip ${
                    selected
                      ? "is-active"
                      : focusedInHub
                        ? "is-focused"
                        : ""
                  }`}
                  title={`${pet.name} (Lv.${pet.level})`}
                  onClick={() => onSelectPet(pet.id)}
                >
                  <PetPixelAvatar pet={pet} />
                  <span className="top-hud__pet-lv font-pixel">
                    {pet.level}
                  </span>
                </button>
              );
            })}

            {pets.length < residentCap ? (
              <button
                type="button"
                className="top-hud__add-btn"
                aria-label="새 AI 펫 입양하기"
                title={`새 주민 입양하기 (${pets.length}/${residentCap})`}
                onClick={onOpenCreateModal}
              >
                <PixelIcon name="plus" size={14} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="top-hud__right">
          <div className="top-hud__points font-pixel" title="보유 포인트">
            <PixelIcon name="coin" size={14} />
            <span>{points.toLocaleString()}P</span>
          </div>
        </div>
      </div>

      <div className="top-hud__row top-hud__row--sub">
        <div className="top-hud__clock-group">
          <button
            type="button"
            className="top-hud__time-cycle-btn font-pixel"
            aria-label={`시간대 조명 전환 (현재 ${
              TIME_OVERRIDE_OPTIONS.find((o) => o.key === timeOverride)?.label ??
              "실시간"
            })`}
            onClick={() =>
              onChangeTimeOverride(nextTimeOverrideCycle(timeOverride))
            }
          >
            <PixelIcon name={PERIOD_ICON_MAP[period]} size={13} />
            <span>
              {clockText} {periodLabel}
            </span>
            <span className="top-hud__time-mode-pill">
              {TIME_OVERRIDE_OPTIONS.find((o) => o.key === timeOverride)?.label ??
                "실시간"}
            </span>
          </button>

          <span className="top-hud__clock font-pixel">
            <PixelIcon name={PERIOD_ICON_MAP[period]} size={12} />
            <span>
              {clockText} {periodLabel}
            </span>
          </span>

          <div
            className="top-hud__time-tabs"
            role="group"
            aria-label="시간대 조명 전환"
          >
            {TIME_OVERRIDE_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                className={`top-hud__time-btn font-pixel ${
                  timeOverride === opt.key ? "is-active" : ""
                }`}
                onClick={() => onChangeTimeOverride(opt.key)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="top-hud__actions">
          {onToggleIsland ? (
            <button
              type="button"
              className={`top-hud__action-btn font-pixel ${
                islandOpen ? "is-desktop-on" : ""
              }`}
              onClick={onToggleIsland}
              title="보상으로 섬 확장 및 새 주민 초대"
            >
              <PixelIcon name="hub" size={12} />
              <span>
                섬 확장 Lv.{islandLevel} ({pets.length}/{residentCap})
              </span>
            </button>
          ) : null}

          {onToggleConnectors ? (
            <button
              type="button"
              className={`top-hud__action-btn font-pixel ${
                connectorsOpen ? "is-desktop-on" : ""
              }`}
              onClick={onToggleConnectors}
              title="외부 연동 · 산책 안전 지수 · 병원 문진표 · 학습 성향 · PDF 인증"
            >
              <PixelIcon name="sparkle" size={12} />
              <span>외부연동</span>
            </button>
          ) : null}

          {onToggleCreator ? (
            <button
              type="button"
              className={`top-hud__action-btn font-pixel ${
                creatorOpen ? "is-desktop-on" : ""
              }`}
              onClick={onToggleCreator}
              title="제작자 툴 (3D · 치이카와 낙서 · 24시간 파스텔 배경)"
            >
              <PixelIcon name="edit" size={12} />
              <span>제작자 툴</span>
            </button>
          ) : null}

          {targetPet ? (
            <button
              type="button"
              className="top-hud__action-btn font-pixel"
              onClick={onTriggerProactive}
              title="펫의 선톡 인사 테스트"
            >
              <PixelIcon name="sparkle" size={12} />
              <span>선톡 테스트</span>
            </button>
          ) : null}

          {hasDesktopBridge && targetPet ? (
            <button
              type="button"
              className={`top-hud__action-btn font-pixel ${
                isTargetOnDesktop ? "is-desktop-on" : ""
              }`}
              onClick={() => onToggleDesktop(targetPet.id)}
            >
              <PixelIcon name="desktop" size={12} />
              <span>
                {isTargetOnDesktop ? "집어넣기" : "바탕화면 꺼내기"}
              </span>
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
}
