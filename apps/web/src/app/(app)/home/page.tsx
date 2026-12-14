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
import { buildTodayCard, type TodayCardState } from "@/components/home/homeModel";
import { latestDiaryLines, todayRotation } from "@/components/home/lifeModel";
import { getPetDiary } from "@/lib/apiClient";
import type { PetDiaryEntryDto } from "@/lib/contracts";
import { useVillage } from "@/components/home/VillageProvider";
import { PushSoftAsk } from "@/components/home/PushSoftAsk";
import { useDeadlines } from "@/components/deadlines/useDeadlines";
import { DeadlineBlock, BriefCard } from "@/components/deadlines/DeadlineBlock";
import { nearestDeadline } from "@/components/deadlines/deadlineModel";
import { formatApiError } from "@/lib/apiClient";
import { HomePanel } from "@/components/home/HomePanel";
import { PetDock } from "@/components/home/PetDock";
import { PetRadio } from "@/components/home/PetRadio";
import { StartTutorial, tutorialPlan, type TutorialGroup } from "@/components/home/StartTutorial";
import { consumeFirstValue, markFirstValue } from "@/components/home/firstValue";
import { triggerProactiveGreeting } from "@/lib/apiClient";
import { categoryColor } from "@/components/home/petColors";
import { isEngaged, isIos, isStandalone } from "@/lib/pwa/installPrompt";

const MAX_LOTS = 4;
const INSTALL_SEEN = "respec.installCardSeen"; // localStorage: times shown (max 2)
const INSTALL_SESSION = "respec.installCardHidden"; // sessionStorage
const LAST_VISIT = "respec.lastVisitAt";

function readInstallEligible(): boolean {
  try {
    if (!isIos() || isStandalone() || !isEngaged()) return false;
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
  const { nickname, pets, lifeStates, threads, now, loading, devClock, lifeSeq, refreshInbox } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const village = useVillage();
  const [installEligible, setInstallEligible] = useState(false);
  const [reunion, setReunion] = useState(false);
  const handledQuery = useRef(false);
  const [tutorial, setTutorial] = useState<{ petId: number; plan: { general: boolean; group: TutorialGroup | null } } | null>(null);
  const dl = useDeadlines(nickname);
  const nearest = useMemo(() => nearestDeadline(dl.deadlines), [dl.deadlines]);

  useEffect(() => {
    setInstallEligible(readInstallEligible());
    setReunion(readReunion());
  }, []);

  // Deep links: ?welcome= (after adoption), ?chat=, ?room=
  useEffect(() => {
    if (handledQuery.current || loading || !village.api) return;
    const q = new URLSearchParams(window.location.search);
    const welcome = Number(q.get("welcome"));
    const room = Number(q.get("room"));
    // ?chat= / ?pet= / ?today= deep links are opened by SheetsHost (history-aware)
    if (!welcome && !room) {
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
        // frame the new house *and* the pet walking out of it, clear of the HUD (QA P1-9)
        await village.api?.panToPet(welcome, 0.5);
        toast.show(`${josa(pet.name, "이/가")} 이사 왔어요`, "success");
        village.playReaction(welcome, "happy");
        // the first pet ever gets the general tour; the first pet of each kind gets that kind's tips
        const plan = tutorialPlan(pet, pets);
        if (plan) window.setTimeout(() => setTutorial({ petId: welcome, plan }), 1400);
        // first value: the pet greets first, so a `!` appears above it and on the today card
        markFirstValue(welcome);
        if (nickname) {
          try {
            await triggerProactiveGreeting(nickname, welcome, { force: true });
          } catch {
            // the greeting is a nicety; the chat still opens with its own hello
          }
          await refreshInbox();
        }
      })();
    } else if (room) {
      const pet = find(room);
      if (pet) void village.enterRoom(room, categoryColor(pet.category));
      else toast.show("찾을 수 없는 펫이에요", "error");
    }
  }, [loading, pets, village, sheets, toast, router]);

  // Left the pet picker half-way: pick it back up once per visit instead of leaving an empty village.
  useEffect(() => {
    if (loading || !nickname || pets.length > 0) return;
    try {
      if (window.sessionStorage.getItem("respec.adoptResumed")) return;
      window.sessionStorage.setItem("respec.adoptResumed", "1");
    } catch {
      return;
    }
    router.replace("/adopt");
  }, [loading, nickname, pets.length, router]);

  const baseCard = useMemo(
    () => buildTodayCard({ pets, lifeStates, threads, now, showInstall: installEligible, reunion, deadline: nearest }),
    [pets, lifeStates, threads, now, installEligible, reunion, nearest]
  );

  // Newest diary lines across pets (hidden until the diary endpoint exists).
  const [diaryLines, setDiaryLines] = useState<{ petId: number; entry: PetDiaryEntryDto }[]>([]);
  const lifeSeqKey = JSON.stringify(lifeSeq);
  useEffect(() => {
    if (!nickname || !pets.length) return;
    let cancelled = false;
    Promise.all(pets.map(async (p) => [p.id, await getPetDiary(nickname, p.id, 2).catch(() => null)] as const)).then((rows) => {
      if (!cancelled) setDiaryLines(latestDiaryLines(Object.fromEntries(rows)));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nickname, pets.length, lifeSeqKey]);

  const rotation = useMemo(() => todayRotation(baseCard, diaryLines), [baseCard, diaryLines]);
  const [rotIdx, setRotIdx] = useState(0);
  useEffect(() => {
    setRotIdx(0);
    if (rotation.length < 2) return;
    const id = window.setInterval(() => setRotIdx((i) => (i + 1) % rotation.length), 6000);
    return () => window.clearInterval(id);
  }, [rotation.length, baseCard.kind]);
  const card = (rotation[rotIdx] ?? baseCard) as TodayCardState;

  const roomPet = pets.find((p) => p.id === village.roomPetId) ?? null;
  if (roomPet) return <RoomView pet={roomPet} />;

  const cardPet = card.petId ? pets.find((p) => p.id === card.petId) ?? null : null;

  const todayCard = loading ? (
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
          else if (card.kind === "diary" && card.petId) sheets.openPet(card.petId);
          else if (card.kind === "reunion") router.push("/inbox");
          else sheets.openToday();
        }}
        onStartDeadline={(taskId) =>
          void dl.start(taskId).then(
            () => toast.show("시작했어요. 알림으로 챙길게요", "success"),
            (err) => toast.show(formatApiError(err), "error")
          )
        }
        onSnoozeDeadline={(taskId) =>
          void dl.snooze(taskId).then(
            (left) => toast.show(`30분 뒤에 다시 알려 드려요 (오늘 ${left}번 남음)`, "success"),
            (err) => toast.show(formatApiError(err), "error")
          )
        }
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
    );

  return (
    <div className="rs-home">
      <div className="rs-home__hud">
        <HomeHeader now={now} devClock={devClock.overridden} canAdopt={!loading && pets.length > 0 && pets.length < MAX_LOTS} />
        {pets.length > 0 ? <PetRadio className="rs-radio--hud" /> : null}
        {/* phone/tablet HUD: deadlines only when there are some, so an empty week doesn't cover the village (PC panel keeps the full block) */}
        {dl.deadlines?.length ? (
          <div className="rs-home__deadlines">
            <DeadlineBlock state={dl} limit={3} />
            <BriefCard state={dl} />
          </div>
        ) : null}
        <div className="rs-home__spacer" />
        <div className="rs-home__dock">
          <PetDock />
          {todayCard}
        </div>
      </div>
      <div className="rs-home__panel">
        <HomePanel todayCard={todayCard} deadlines={dl} />
      </div>
      <PushSoftAsk />
      {tutorial && pets.find((p) => p.id === tutorial.petId) ? (
        <StartTutorial pet={pets.find((p) => p.id === tutorial.petId)!} plan={tutorial.plan} onDone={() => setTutorial(null)} />
      ) : null}
    </div>
  );
}
