"use client";

import React, { useState } from "react";
import { SPECIES_CREATOR_PRESETS } from "@/lib/creatorStudio";
import type { IslandStateSummary } from "@/lib/islandServer";
import type { PetSummary } from "@/lib/pets";
import { SPECIES_HOUSE_PALETTES } from "@/scene/fairytaleHouseInterior";
import { PixelIcon } from "../hud/PixelIcon";

export interface IslandPanelProps {
  open: boolean;
  island: IslandStateSummary | null;
  pets: PetSummary[];
  busy: boolean;
  onExpandIsland: () => Promise<void>;
  onInviteResident: (residentId: string) => Promise<void>;
  onVisitResidentHouse: (petId: number) => void;
  onOpenCustomAdopt: () => void;
  onOpenEarnPoints: () => void;
  onClose: () => void;
  initialTab?: "expand" | "residents";
}

export function IslandPanel({
  open,
  island,
  pets,
  busy,
  onExpandIsland,
  onInviteResident,
  onVisitResidentHouse,
  onOpenCustomAdopt,
  onOpenEarnPoints,
  onClose,
  initialTab = "expand",
}: IslandPanelProps) {
  const [tab, setTab] = useState<"expand" | "residents">(initialTab);

  if (!open || !island) return null;

  const canExpand =
    island.nextTier !== null && island.points >= island.nextTier.cost;
  const hasFreeSlot = island.currentResidents < island.residentCap;

  return (
    <aside
      className="creator-panel island-panel pointer-auto"
      aria-label="동화 섬 확장 및 주민 초대"
    >
      <div className="creator-panel__header">
        <div>
          <div className="creator-panel__title font-pixel">
            <PixelIcon name="sparkle" size={14} />
            <span>동화 섬 확장 · 주민 마을</span>
          </div>
          <p className="creator-panel__sub font-copy">
            보상 포인트로 더 넓은 섬을 열고 알록달록한 집의 새 주민을 초대해 보세요
          </p>
        </div>
        <button
          type="button"
          className="pixel-btn pixel-btn--ghost"
          onClick={onClose}
          aria-label="섬 패널 닫기"
        >
          <PixelIcon name="close" size={12} />
        </button>
      </div>

      <div className="island-summary-bar">
        <div className="island-summary-pill">
          <span className="font-copy">현재 섬</span>
          <strong className="font-pixel">Lv.{island.islandLevel}</strong>
        </div>
        <div className="island-summary-pill">
          <span className="font-copy">주민 정원</span>
          <strong className="font-pixel">
            {island.currentResidents} / {island.residentCap}명
          </strong>
        </div>
        <div className="island-summary-pill is-gold">
          <span className="font-copy">보유 보상</span>
          <strong className="font-pixel">
            {island.points.toLocaleString()}P
          </strong>
        </div>
      </div>

      <div className="creator-panel__tabs island-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "expand"}
          className={`creator-tab font-pixel ${tab === "expand" ? "is-active" : ""}`}
          onClick={() => setTab("expand")}
        >
          1. 섬 넓히기 ({island.islandLevel}/4)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "residents"}
          className={`creator-tab font-pixel ${tab === "residents" ? "is-active" : ""}`}
          onClick={() => setTab("residents")}
        >
          2. 주민 초대 · 집 방문
        </button>
      </div>

      <div className="creator-panel__body">
        {tab === "expand" ? (
          <>
            {island.nextTier ? (
              <div className="creator-section island-next-card">
                <div className="creator-section__head">
                  <span className="creator-section__title font-pixel">
                    다음 섬 확장: {island.nextTier.title}
                  </span>
                  <span className="island-cost-badge font-pixel">
                    {island.nextTier.cost}P
                  </span>
                </div>
                <p className="font-copy island-desc">
                  {island.nextTier.subtitle}
                </p>
                <div className="island-unlock-chip font-copy">
                  {island.nextTier.unlocksLabel}
                </div>
                <ul className="island-landmarks font-copy">
                  {island.nextTier.landmarks.map((lm) => (
                    <li key={lm}>+ {lm}</li>
                  ))}
                </ul>

                {canExpand ? (
                  <button
                    type="button"
                    className="pixel-btn pixel-btn--mint font-pixel"
                    style={{ width: "100%", marginTop: 8 }}
                    disabled={busy}
                    onClick={() => void onExpandIsland()}
                  >
                    {busy
                      ? "섬을 넓히는 중..."
                      : `${island.nextTier.cost}P로 ${island.nextTier.title} 열기!`}
                  </button>
                ) : (
                  <div className="island-shortage-box">
                    <p className="font-copy">
                      보상이{" "}
                      <strong>
                        {(island.nextTier.cost - island.points).toLocaleString()}P
                      </strong>{" "}
                      더 필요해요. 루틴 완료·사진 인증(+15P)으로 모아 보세요!
                    </p>
                    <button
                      type="button"
                      className="pixel-btn pixel-btn--amber font-pixel"
                      style={{ width: "100%" }}
                      onClick={onOpenEarnPoints}
                    >
                      할 일 · 인증으로 보상 모으기
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="creator-section island-next-card">
                <div className="creator-section__title font-pixel">
                  최고 단계 동화 군도(Lv.4) 완성!
                </div>
                <p className="font-copy island-desc">
                  꽃언덕·풍차·무지개 다리·수정 분수·동화 등대까지 모든 섬이 열렸어요. 이제 최대{" "}
                  <strong>16명의 주민</strong>을 자유롭게 모아 보세요.
                </p>
              </div>
            )}

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                전체 섬 확장 단계
              </div>
              <div className="island-tier-list">
                {island.tiers.map((tier) => {
                  const unlocked = island.islandLevel >= tier.level;
                  return (
                    <div
                      key={tier.level}
                      className={`island-tier-row ${unlocked ? "is-unlocked" : ""}`}
                    >
                      <div className="island-tier-row__top">
                        <strong className="font-pixel">{tier.title}</strong>
                        <span className="font-pixel">
                          {unlocked ? "해금 완료" : `${tier.cost}P`}
                        </span>
                      </div>
                      <div className="font-copy island-tier-row__sub">
                        {tier.unlocksLabel}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="creator-section">
              <div className="creator-section__head">
                <span className="creator-section__title font-pixel">
                  우리 섬 주민 ({pets.length}/{island.residentCap})
                </span>
                <button
                  type="button"
                  className="creator-mini-toggle font-pixel is-active"
                  disabled={!hasFreeSlot}
                  onClick={onOpenCustomAdopt}
                >
                  + 직접 만들기
                </button>
              </div>
              <div className="island-resident-list">
                {pets.map((pet) => {
                  const house = SPECIES_HOUSE_PALETTES[pet.species];
                  return (
                    <div key={pet.id} className="island-resident-card">
                      <div className="island-resident-card__info">
                        <span
                          className="island-house-dot"
                          style={{ background: house.doorColor }}
                        />
                        <div>
                          <strong className="font-pixel">{pet.name}</strong>
                          <div className="font-copy island-resident-card__meta">
                            {SPECIES_CREATOR_PRESETS[pet.species].label} ·{" "}
                            {house.name}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--mint font-pixel"
                        onClick={() => onVisitResidentHouse(pet.id)}
                      >
                        집 놀러가기
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="creator-section">
              <div className="creator-section__title font-pixel">
                보상으로 새 동화 주민 초대하기
              </div>
              {!hasFreeSlot ? (
                <div className="creator-note font-copy" style={{ marginBottom: 8 }}>
                  주민 정원이 가득 찼어요! <strong>1. 섬 넓히기</strong> 탭에서 보상으로 섬을 확장하면 더 많은 주민을 초대할 수 있어요.
                </div>
              ) : null}
              <div className="island-offer-grid">
                {island.residentOffers.map((offer) => {
                  const canAfford = island.points >= offer.cost;
                  return (
                    <div
                      key={offer.id}
                      className={`island-offer-card ${offer.invited ? "is-invited" : ""}`}
                    >
                      <div className="island-offer-card__head">
                        <span
                          className="island-house-dot"
                          style={{ background: offer.houseHex }}
                        />
                        <strong className="font-pixel">{offer.name}</strong>
                        <span className="island-cost-badge font-pixel">
                          {offer.invited ? "입주 완료" : `${offer.cost}P`}
                        </span>
                      </div>
                      <div className="font-copy island-offer-card__house">
                        {SPECIES_CREATOR_PRESETS[offer.species].label} ·{" "}
                        {offer.houseColorLabel}
                      </div>
                      <p className="font-copy island-offer-card__bio">
                        {offer.tagline}
                      </p>
                      <button
                        type="button"
                        className={`pixel-btn font-pixel ${
                          offer.invited
                            ? "pixel-btn--ghost"
                            : canAfford && hasFreeSlot
                              ? "pixel-btn--mint"
                              : "pixel-btn--amber"
                        }`}
                        style={{ width: "100%" }}
                        disabled={busy || offer.invited || !hasFreeSlot || !canAfford}
                        onClick={() => void onInviteResident(offer.id)}
                      >
                        {offer.invited
                          ? "이미 우리 섬 주민이에요"
                          : !hasFreeSlot
                            ? "섬 확장 후 초대 가능"
                            : !canAfford
                              ? `${offer.cost - island.points}P 부족`
                              : `${offer.cost}P로 주민 초대`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
