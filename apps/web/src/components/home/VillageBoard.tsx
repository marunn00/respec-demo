"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSession, useVillageName } from "@/components/shell/AppSession";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSheets } from "@/components/shell/sheetsContext";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { useGame } from "@/components/game/GameProvider";
import { buildRadioItems } from "./radioModel";
import { GROWTH_THRESHOLDS, GROWTH_UNLOCKS, toNextLevel, villageLevel, villageScore } from "./villageGrowth";

/** The plaza notice board: how the village is growing, today's news, and 오늘의 한판. */
export function VillageBoard() {
  const [open, setOpen] = useState(false);
  const { user, pets, lifeStates, threads, now } = useSession();
  const village = useVillageName();
  const sheets = useSheets();
  const game = useGame();

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener("respec:open-board", onOpen);
    return () => window.removeEventListener("respec:open-board", onOpen);
  }, []);

  const score = villageScore({ createdAt: user?.createdAt, pets, now });
  const level = villageLevel(score);
  const left = toNextLevel(score);
  const floor = GROWTH_THRESHOLDS[level];
  const ceil = left === null ? floor : GROWTH_THRESHOLDS[level + 1];
  const pct = left === null ? 100 : Math.round(((score - floor) / Math.max(1, ceil - floor)) * 100);
  const news = useMemo(
    () => buildRadioItems({ pets, lifeStates, threads, diary: {}, now, max: 6 }),
    [pets, lifeStates, threads, now]
  );
  const clashPet = pets[0] ?? null;

  return (
    <BottomSheet open={open} onClose={() => setOpen(false)} snaps={[0.6, 0.92]} title={`${village} 마을 게시판`}>
      <div className="rs-board">
        <section className="rs-board__card">
          <div className="rs-board__lv">
            <strong>{level + 1}단계 마을</strong>
            <span>{left === null ? "다 자란 마을이에요" : `다음 단계까지 ${left}`}</span>
          </div>
          <div className="rs-board__bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <i style={{ width: `${pct}%` }} />
          </div>
          <p className="rs-board__hint">
            {left === null
              ? "꽃, 가로등, 분수, 숲까지 모두 생겼어요."
              : `다음 단계: ${GROWTH_UNLOCKS[level + 1] ?? ""}. 함께한 날이 지나고, 펫이 늘고, 펫이 자랄수록 마을도 자라요.`}
          </p>
        </section>

        {clashPet ? (
          <button
            type="button"
            className="rs-board__clash"
            onClick={() => {
              setOpen(false);
              game.openClash();
            }}
          >
            <PetAvatar genome={clashPet.genome} wearables={clashPet.wearables} category={clashPet.category} size={40} />
            <span>
              <strong>{game.clash?.alreadyPlayed ? "오늘의 한판 결과" : "오늘의 한판"}</strong>
              <small>오늘의 기운·식사·날씨·도감 카드로 별을 모으는 1분 놀이</small>
            </span>
            <Icon name="chevron" size={18} />
          </button>
        ) : null}

        <section className="rs-board__card">
          <h3>오늘의 마을 소식</h3>
          {news.length ? (
            <ul className="rs-board__news">
              {news.map((n) => {
                const pet = pets.find((p) => p.id === n.petId);
                return (
                  <li key={n.key}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        sheets.openPet(n.petId);
                      }}
                    >
                      {pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={28} tile={false} /> : null}
                      <span>{n.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rs-board__hint">아직 오늘 소식이 없어요.</p>
          )}
        </section>
      </div>
    </BottomSheet>
  );
}
