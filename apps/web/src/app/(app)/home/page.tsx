"use client";

import React, { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { Skeleton } from "@/components/shell/Skeleton";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { josa } from "@/components/shell/josa";
import { HomeHeader } from "@/components/home/HomeHeader";
import { RoomView } from "@/components/home/RoomView";
import { TodayCard } from "@/components/home/TodayCard";
import { buildHomeModel } from "@/components/home/homeModel";
import { useVillage } from "@/components/home/VillageProvider";

export default function HomePage() {
  const router = useRouter();
  const { pets, lifeStates, threads, now, unread, loading, devClock } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const village = useVillage();
  const model = useMemo(() => buildHomeModel({ pets, lifeStates, threads, now }), [pets, lifeStates, threads, now]);
  const welcomed = useRef(false);

  // Fresh adoption: greet and fly to the new house.
  useEffect(() => {
    if (welcomed.current || loading) return;
    const id = Number(new URLSearchParams(window.location.search).get("welcome"));
    if (!id) return;
    const pet = pets.find((p) => p.id === id);
    if (!pet) return;
    welcomed.current = true;
    toast.show(`${josa(pet.name, "이/가")} 마을에 이사 왔어요`, "success");
    void village.api?.focusHouse(id);
    village.playReaction(id, "happy");
    router.replace("/home");
  }, [loading, pets, toast, village, router]);

  const roomPet = pets.find((p) => p.id === village.roomPetId) ?? null;
  if (roomPet) return <RoomView pet={roomPet} />;

  return (
    <div className="rs-home">
      <HomeHeader now={now} unread={unread} devClock={devClock.overridden} />

      <div className="rs-home__spacer" />

      <section className="rs-home__feed" aria-label="오늘 펫 소식">
        <div className="rs-home__feed-head" data-interactive>
          <h2>오늘 펫 소식</h2>
          {!model.isEmpty ? (
            <Link href="/adopt" className="rs-text-btn">
              <Icon name="plus" size={16} stroke={2.2} /> 새 펫
            </Link>
          ) : null}
        </div>

        {loading ? (
          <div className="rs-home__cards" data-interactive>
            <div className="rs-today is-skeleton">
              <Skeleton width={48} height={48} radius={16} />
              <div style={{ flex: 1, display: "grid", gap: 8 }}>
                <Skeleton width="40%" height={14} />
                <Skeleton width="85%" height={14} />
                <Skeleton width="60%" height={12} />
              </div>
            </div>
          </div>
        ) : model.showAdoptCta ? (
          <div className="rs-empty-hero" data-interactive>
            <div className="rs-empty-hero__pets">
              <PetAvatar species="spirit" category="saju" size={64} animate />
              <PetAvatar species="panda" category="meal" size={64} animate />
            </div>
            <h3>아직 마을이 조용해요</h3>
            <p>첫 펫을 데려오면 빈 집터에 집이 지어지고, 펫이 먼저 말을 걸어요.</p>
            <Link href="/adopt" className="rs-btn rs-btn--primary rs-btn--block">
              첫 펫 데려오기
            </Link>
          </div>
        ) : (
          <div className="rs-home__cards" data-interactive>
            {model.cards.map((card) => {
              const pet = pets.find((p) => p.id === card.petId);
              if (!pet) return null;
              return (
                <TodayCard
                  key={card.petId}
                  card={card}
                  pet={pet}
                  onOpen={() => sheets.openChat(pet.id)}
                  onAvatar={() => sheets.openPet(pet.id)}
                />
              );
            })}
            <Link href="/adopt" className="rs-today rs-today--add">
              <span className="rs-today__add-icon">
                <Icon name="plus" size={22} stroke={2.2} />
              </span>
              <span>
                <strong>새 펫 데려오기</strong>
                <small>빈 집터가 기다리고 있어요</small>
              </span>
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
