"use client";

import React, { useEffect, useState } from "react";
import { addMealWater, formatApiError, getExerciseToday, getLifeReadings, getMealToday, getPetTasks, type ExerciseHomeDto, type MealTodayDto } from "@/lib/apiClient";
import { useToast } from "@/components/shell/Toast";
import { haptic } from "@/components/shell/haptics";
import { useVillage } from "./VillageProvider";
import type { LifeReadingSummary } from "@/lib/life";
import type { TaskSummary } from "@/lib/tasks";
import type { PetSummary } from "@/lib/pets";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { Icon } from "@/components/shell/Icon";
import { MEAL_SLOT_LABEL } from "@/components/meal/mealModel";
import { WeatherPetCard } from "@/components/weather/WeatherPetCard";
import { useLifeState } from "@/hooks/useLifeState";
import { AgendaList } from "./AgendaList";
import { DiaryFeed } from "./LifeWidgets";
import { isExerciseCategory, isMealCategory, isSajuCategory } from "./homeModel";
import { ReadingCard, type useReadingStatus } from "@/components/reading/ReadingCard";
import { recordPanelFor } from "./PetQuickActions";

type MealReady = Extract<MealTodayDto, { needsSetup: false }>;

function MealToday({ pet }: { pet: PetSummary }) {
  const { nickname, lastEvent, refresh } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const village = useVillage();
  const [today, setToday] = useState<MealTodayDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [bump, setBump] = useState(0);
  const tick = lastEvent && (lastEvent.type === "meal_logged" || lastEvent.type === "water_logged") ? lastEvent : null;
  const drink = async () => {
    if (!nickname || busy) return;
    setBusy(true);
    try {
      const res = await addMealWater(nickname, pet.id);
      haptic("success");
      village.playReaction(pet.id, "drink");
      toast.show(res.reward ? `물 목표 달성! +${res.reward.rewardPoints}P` : "물 한 잔 기록했어요", "success");
      setBump((n) => n + 1);
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!nickname) return;
    let cancelled = false;
    void getMealToday(nickname, pet.id)
      .then((r) => !cancelled && setToday(r.today))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nickname, pet.id, tick, bump]);
  if (!today) return <div className="rs-precord__card is-loading" />;
  if (today.needsSetup) {
    return (
      <section className="rs-precord__card">
        <h3>오늘의 식단</h3>
        <p className="rs-precord__muted">키와 활동량을 알려 주면 오늘 식단을 같이 볼 수 있어요.</p>
        <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => sheets.openPanel("meal", pet.id)}>
          식단 설정하기
        </button>
      </section>
    );
  }
  const t = today as MealReady;
  const cups = Math.floor(t.water.ml / Math.max(1, t.profile.cupMl));
  const goalCups = Math.max(1, Math.round(t.water.goalMl / Math.max(1, t.profile.cupMl)));
  return (
    <section className="rs-precord__card">
      <div className="rs-precord__head">
        <h3>나의 오늘 식단</h3>
        <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel("meal", pet.id)}>
          자세히 <Icon name="chevron" size={14} />
        </button>
      </div>
      <div className="rs-precord__stats">
        <div>
          <span>식사</span>
          <strong>
            {t.profile.showKcal && t.totals.kcal !== null ? `${Math.round(t.totals.kcal).toLocaleString()}kcal` : `${t.logs.length}번`}
          </strong>
          {t.profile.showKcal && t.targets.min && t.targets.max ? (
            <small>
              목표 {t.targets.min.toLocaleString()}~{t.targets.max.toLocaleString()}
            </small>
          ) : null}
        </div>
        <div>
          <span>물</span>
          <strong>
            {cups} / {goalCups}잔
          </strong>
          <small>{t.water.ml.toLocaleString()}mL</small>
        </div>
      </div>
      {/* recording lives right here in the meal pet's room (2026-12-10) */}
      <div className="rs-precord__actions">
        <button type="button" className="rs-btn rs-btn--primary" onClick={() => sheets.openPanel("meal", pet.id)}>
          <Icon name="pencil" size={17} /> 식사 기록
        </button>
        <button type="button" className="rs-btn rs-btn--soft" onClick={() => sheets.openChat(pet.id, { action: "camera" })}>
          <Icon name="camera" size={17} /> 사진
        </button>
        <button type="button" className="rs-btn rs-btn--soft" disabled={busy} onClick={() => void drink()}>
          <Icon name="water" size={17} /> +1잔
        </button>
      </div>
      {t.logs.length ? (
        <ul className="rs-precord__list">
          {t.logs.map((l) => (
            <li key={l.id}>
              <span className="rs-precord__tag">{MEAL_SLOT_LABEL[l.slot]}</span>
              <span>{l.items.map((i) => i.name).join(", ")}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rs-precord__muted">아직 오늘 먹은 기록이 없어요. 대화로 “점심에 김밥 먹었어”처럼 남겨 보세요.</p>
      )}
    </section>
  );
}

/** 운동 펫 (eunji 프로토타입): 오늘 목표 하나 + 이번 주 횟수 · 연속 주. 인증은 운동 시트에서. */
function ExerciseToday({ pet }: { pet: PetSummary }) {
  const { nickname, lastEvent } = useSession();
  const sheets = useSheets();
  const [home, setHome] = useState<ExerciseHomeDto | null>(null);
  const tick = lastEvent && lastEvent.type === "pet_progressed" ? lastEvent : null;
  useEffect(() => {
    if (!nickname) return;
    let cancelled = false;
    void getExerciseToday(nickname, pet.id)
      .then((r) => !cancelled && setHome(r.today))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [nickname, pet.id, tick]);
  if (!home) return <div className="rs-precord__card is-loading" />;
  if (home.needsSetup) {
    return (
      <section className="rs-precord__card">
        <h3>오늘의 운동</h3>
        <p className="rs-precord__muted">같이 할 운동을 정해 주세요. 탭 세 번이면 돼요.</p>
        <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => sheets.openPanel("exercise", pet.id)}>
          운동 정하기
        </button>
      </section>
    );
  }
  const done = home.status === "done-main" || home.status === "done-planB";
  return (
    <section className="rs-precord__card">
      <div className="rs-precord__head">
        <h3>오늘의 운동</h3>
        <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel("exercise", pet.id)}>
          자세히 <Icon name="chevron" size={14} />
        </button>
      </div>
      <div className="rs-precord__stats">
        <div>
          <span>이번 주</span>
          <strong>
            {home.week.done} / {home.week.target}번
          </strong>
          {home.streakWeeks ? <small>연속 {home.streakWeeks}주</small> : null}
        </div>
        <div>
          <span>오늘</span>
          <strong>{done ? "인증 완료" : home.status === "sick" || home.status === "painHold" ? "쉬는 날" : home.status === "planB" ? "플랜 B" : "아직"}</strong>
          <small>{home.status === "planB" ? home.today.planB : home.profile.goal}</small>
        </div>
      </div>
      {!done && home.status !== "sick" && home.status !== "painHold" ? (
        <div className="rs-precord__actions">
          <button type="button" className="rs-btn rs-btn--primary" onClick={() => sheets.openPanel("exercise", pet.id)}>
            <Icon name="camera" size={17} /> 인증하기
          </button>
        </div>
      ) : null}
    </section>
  );
}

function SajuToday({ pet }: { pet: PetSummary }) {
  const { nickname } = useSession();
  const sheets = useSheets();
  const [readings, setReadings] = useState<LifeReadingSummary[] | null>(null);
  useEffect(() => {
    if (!nickname) return;
    void getLifeReadings(nickname, pet.id)
      .then((r) => setReadings(r.readings))
      .catch(() => setReadings([]));
  }, [nickname, pet.id]);
  const latest = readings?.[0] ?? null;
  return (
    <section className="rs-precord__card">
      <div className="rs-precord__head">
        <h3>오늘의 기운</h3>
        <button type="button" className="rs-text-btn" onClick={() => sheets.openSaju(pet.id, "today")}>
          자세히 <Icon name="chevron" size={14} />
        </button>
      </div>
      {latest ? (
        <p className="rs-precord__lead">{latest.summaryText}</p>
      ) : (
        <p className="rs-precord__muted">{readings ? "아직 받은 기운이 없어요. '오늘 기운'을 눌러 보세요." : "불러오는 중…"}</p>
      )}
      {readings && readings.length > 1 ? (
        <ul className="rs-precord__list">
          {readings.slice(1, 4).map((r) => (
            <li key={r.id}>
              <span className="rs-precord__tag">{r.createdAt.slice(5, 10).replace("-", "/")}</span>
              <span>{r.summaryText}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function GoalToday({ pet }: { pet: PetSummary }) {
  const { nickname } = useSession();
  const sheets = useSheets();
  const [tasks, setTasks] = useState<TaskSummary[] | null>(null);
  useEffect(() => {
    if (!nickname) return;
    void getPetTasks(nickname, pet.id)
      .then((r) => setTasks(r.tasks))
      .catch(() => setTasks([]));
  }, [nickname, pet.id]);
  const open = (tasks ?? []).filter((t) => t.status !== "done").slice(0, 5);
  const done = (tasks ?? []).filter((t) => t.status === "done").length;
  return (
    <section className="rs-precord__card">
      <div className="rs-precord__head">
        <h3>나의 할 일</h3>
        <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel(recordPanelFor(pet), pet.id)}>
          자세히 <Icon name="chevron" size={14} />
        </button>
      </div>
      <p className="rs-precord__muted">끝낸 일 {done}개</p>
      {open.length ? (
        <ul className="rs-precord__list">
          {open.map((t) => (
            <li key={t.id}>
              <span className="rs-precord__tag">할 일</span>
              <span>{t.title}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** Inside a pet's room, the side panel shows that pet's own records first: today, plan, diary. */
export function PetRecords({ pet, reading }: { pet: PetSummary; reading: ReturnType<typeof useReadingStatus> }) {
  const { now } = useSession();
  const life = useLifeState(pet.id);
  return (
    <div className="rs-precord">
      {isMealCategory(pet.category) ? (
        <MealToday pet={pet} />
      ) : pet.category === "book" ? (
        <ReadingCard pet={pet} status={reading} />
      ) : isExerciseCategory(pet.category) ? (
        <ExerciseToday pet={pet} />
      ) : isSajuCategory(pet.category) ? (
        <SajuToday pet={pet} />
      ) : pet.category === "weather" ? (
        <section className="rs-precord__card">
          <WeatherPetCard pet={pet} />
        </section>
      ) : (
        <GoalToday pet={pet} />
      )}
      <section className="rs-precord__card">
        <AgendaList name={pet.name} state={life} now={now} />
      </section>
      <section className="rs-precord__card">
        <DiaryFeed petId={pet.id} petName={pet.name} now={now} max={6} />
      </section>
    </div>
  );
}
