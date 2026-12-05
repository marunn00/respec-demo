"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Skeleton } from "@/components/shell/Skeleton";
import { josa } from "@/components/shell/josa";
import { HomeHeader } from "@/components/home/HomeHeader";
import { RoomView } from "@/components/home/RoomView";
import { TodayCard } from "@/components/home/TodayCard";
import { buildTodayCard } from "@/components/home/homeModel";
import { useVillage } from "@/components/home/VillageProvider";
import { PushSoftAsk } from "@/components/home/PushSoftAsk";
import { categoryColor } from "@/components/home/petColors";
import { isIos, isStandalone } from "@/lib/pwa/installPrompt";

const MAX_LOTS = 4;
const INSTALL_SEEN = "respec.installCardSeen"; // localStorage: times shown (max 2)
const INSTALL_SESSION = "respec.installCardHidden"; // sessionStorage
const LAST_VISIT = "respec.lastVisitAt";

function readInstallEligible(): boolean {
  try {
    if (!isIos() || isStandalone()) return false;
    if (window.sessionStorage.getItem(INSTALL_SESSION)) return false;
    return Number(window.localStorage.getItem(INSTALL_SEEN) ?? "0") < 2;
  } catch {
    return false;
  }
}

function readReunion(): boolean {
  try {
    const flag = window.sessionStorage.getItem("respec.reunion");
    if (flag !== null) return flag === "1";
    const last = Number(window.localStorage.getItem(LAST_VISIT) ?? "0");
    const reunion = last > 0 && Date.now() - last > 3 * 86_400_000;
    window.sessionStorage.setItem("respec.reunion", reunion ? "1" : "0");
    window.localStorage.setItem(LAST_VISIT, String(Date.now()));
    return reunion;
  } catch {
    return false;
  }
}

export default function HomePage() {
  const router = useRouter();
  const { pets, lifeStates, threads, now, loading, devClock } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const village = useVillage();
  const [installEligible, setInstallEligible] = useState(false);
  const [reunion, setReunion] = useState(false);
  const handledQuery = useRef(false);

  useEffect(() => {
    setInstallEligible(readInstallEligible());
    setReunion(readReunion());
  }, []);

  // Deep links: ?welcome= (after adoption), ?chat=, ?room=
  useEffect(() => {
    if (handledQuery.current || loading || !village.api) return;
    const q = new URLSearchParams(window.location.search);
    const welcome = Number(q.get("welcome"));
    const chat = Number(q.get("chat"));
    const room = Number(q.get("room"));
    if (!welcome && !chat && !room) {
      handledQuery.current = true;
      return;
    }
    handledQuery.current = true;
    router.replace("/home");
    const find = (id: number) => pets.find((p) => p.id === id);
    if (welcome) {
      const pet = find(welcome);
      if (!pet) return;
      void (async () => {
        await village.api?.focusHouse(welcome);
        await village.api?.playHouseBuild(welcome);
        toast.show(`${josa(pet.name, "이/가")} 이사 왔어요`, "success");
        village.playReaction(welcome, "happy");
      })();
    } else if (chat) {
      if (find(chat)) sheets.openChat(chat);
      else toast.show("찾을 수 없는 펫이에요", "error");
    } else if (room) {
      const pet = find(room);
      if (pet) void village.enterRoom(room, categoryColor(pet.category));
      else toast.show("찾을 수 없는 펫이에요", "error");
    }
  }, [loading, pets, village, sheets, toast, router]);

  const card = useMemo(
    () => buildTodayCard({ pets, lifeStates, threads, now, showInstall: installEligible, reunion }),
    [pets, lifeStates, threads, now, installEligible, reunion]
  );

  const roomPet = pets.find((p) => p.id === village.roomPetId) ?? null;
  if (roomPet) return <RoomView pet={roomPet} />;

  const cardPet = card.petId ? pets.find((p) => p.id === card.petId) ?? null : null;

  return (
    <div className="rs-home">
      <HomeHeader now={now} devClock={devClock.overridden} canAdopt={!loading && pets.length > 0 && pets.length < MAX_LOTS} />
      <div className="rs-home__spacer" />
      <PushSoftAsk />
      <div className="rs-home__dock">
        {loading ? (
          <div className="rs-todaycard is-skeleton" data-interactive>
            <Skeleton width={40} height={40} radius={14} />
            <Skeleton width="70%" height={14} />
          </div>
        ) : (
          <TodayCard
            card={card}
            pet={cardPet}
            onOpen={() => {
              if (card.kind === "unread" && card.petId) sheets.openChat(card.petId);
              else if (card.kind === "reunion") router.push("/inbox");
              else sheets.openToday();
            }}
            onInstall={() => {
              try {
                window.localStorage.setItem(INSTALL_SEEN, String(Number(window.localStorage.getItem(INSTALL_SEEN) ?? "0") + 1));
                window.sessionStorage.setItem(INSTALL_SESSION, "1");
              } catch {
                // ignore
              }
              setInstallEligible(false);
              sheets.openInstall();
            }}
            onInstallLater={() => {
              try {
                window.localStorage.setItem(INSTALL_SEEN, String(Number(window.localStorage.getItem(INSTALL_SEEN) ?? "0") + 1));
                window.sessionStorage.setItem(INSTALL_SESSION, "1");
              } catch {
                // ignore
              }
              setInstallEligible(false);
            }}
          />
        )}
      </div>
    </div>
  );
}
