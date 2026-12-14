"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  addMealWater,
  createLifeReading,
  formatApiError,
  getLifeReadings,
  getMealToday,
  ApiClientError,
  type MealTodayDto,
} from "@/lib/apiClient";
import type { LifeReadingSummary } from "@/lib/life";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { Skeleton, LoadingLine } from "@/components/shell/Skeleton";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { haptic } from "@/components/shell/haptics";
import { josa } from "@/components/shell/josa";
import { useVillage } from "@/components/home/VillageProvider";
import { isMealCategory, isSajuCategory } from "@/components/home/homeModel";
import { WeekGlance } from "@/components/records/WeekGlance";
import { DateStrip, type DayCell } from "@/components/records/DateStrip";
import { MealRing } from "@/components/records/MealRing";
import { MealCards } from "@/components/records/MealCards";
import { buildDateStripDays, kstDateString } from "@/components/records/recordsModel";
import { WeeklyRecapCard } from "@/components/records/WeeklyRecapCard";
import { WeeklyRecapSheet } from "@/components/records/WeeklyRecapSheet";
import { WeatherPetCard } from "@/components/weather/WeatherPetCard";
import { WeatherRow } from "@/components/weather/WeatherRow";
import { SajuTimeline } from "@/components/records/SajuTimeline";
import { ReadingRecord } from "@/components/reading/ReadingCard";
import { ExerciseWeek } from "@/components/records/ExerciseWeek";
import { SajuTodaySummary } from "@/components/saju/SajuTodaySummary";

type MealReady = Extract<MealTodayDto, { needsSetup: false }>;

const STATUS_TEXT: Record<string, string> = {
  none: "기록이 없는 날이에요",
  under: "조금 적게 먹은 날이에요",
  in: "알맞게 먹은 날이에요",
  over: "넉넉하게 먹은 날이에요",
};

export default function RecordsPage() {
  const { nickname, pets, loading: sessionLoading, refresh, now } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const village = useVillage();
  const mealPets = pets.filter((p) => isMealCategory(p.category));
  const sajuPets = pets.filter((p) => isSajuCategory(p.category));
  const weatherPets = pets.filter((p) => p.category === "weather");
  const exercisePet = pets.find((p) => p.category === "exercise") ?? null;
  const [mealPetId, setMealPetId] = useState<number | null>(null);
  const [today, setToday] = useState<MealTodayDto | null>(null);
  const [readings, setReadings] = useState<LifeReadingSummary[] | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [recapOpen, setRecapOpen] = useState(false);

  const sajuPet = sajuPets[0] ?? null;
  const weatherPet = weatherPets[0] ?? null;

  useEffect(() => {
    const q = Number(new URLSearchParams(window.location.search).get("pet"));
    const pick = mealPets.find((p) => p.id === q);
    if (pick && mealPetId === null) setMealPetId(pick.id);
  }, [mealPets, mealPetId]);

  const mealPet = mealPets.find((p) => p.id === mealPetId) ?? mealPets[0] ?? null;
  const effectiveMealPetId = mealPet?.id ?? null;
  const sajuPetId = sajuPet?.id ?? null;

  const loadMeal = useCallback(async () => {
    if (!nickname || !effectiveMealPetId) return;
    try {
      const res = await getMealToday(nickname, effectiveMealPetId);
      setToday(res.today);
      const fromUrl = new URLSearchParams(window.location.search).get("date");
      setSelected((s) => s || (fromUrl && /^\d{4}-\d{2}-\d{2}$/.test(fromUrl) ? fromUrl : res.today.date));
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  }, [nickname, effectiveMealPetId, toast]);

  const loadSaju = useCallback(async () => {
    if (!nickname || !sajuPetId) {
      setReadings([]);
      return;
    }
    try {
      const res = await getLifeReadings(nickname, sajuPetId);
      setReadings(res.readings);
    } catch {
      setReadings([]);
    }
  }, [nickname, sajuPetId]);

  useEffect(() => {
    void loadMeal();
  }, [loadMeal]);
  useEffect(() => {
    void loadSaju();
  }, [loadSaju]);

  const ready = today && !today.needsSetup ? (today as MealReady) : null;
  const days: DayCell[] = useMemo(
    () => buildDateStripDays(now, ready?.week ?? null),
    [now, ready]
  );
  const todayDate = today?.date ?? days[days.length - 1]?.date ?? kstDateString(now);
  const isToday = !selected || selected === todayDate;
  const selectedDay = days.find((d) => d.date === selected);

  const drink = async () => {
    if (!nickname || !mealPet) return;
    setBusy("water");
    try {
      await addMealWater(nickname, mealPet.id);
      haptic("success");
      village.playReaction(mealPet.id, "drink");
      toast.show("물 한 잔 기록했어요", "success");
      await loadMeal();
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const readToday = async () => {
    if (!nickname || !sajuPet) return;
    setBusy("saju");
    try {
      const out = await createLifeReading(nickname, sajuPet.id, { kind: "saju" });
      haptic("success");
      village.playReaction(sajuPet.id, "happy");
      if (out.rewarded && out.rewardPoints) toast.show(`오늘의 기운 +${out.rewardPoints} 포인트`, "success");
      await loadSaju();
      void refresh();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "birthdate_required_for_saju") {
        toast.show("나 탭에서 생일을 먼저 적어 주세요", "error");
      } else {
        toast.show(formatApiError(err), "error");
      }
    } finally {
      setBusy(null);
    }
  };

  const loading = sessionLoading || (mealPet && !today) || readings === null;
  const kstToday = kstDateString(now);
  const sajuToday = readings?.find((r) => r.kind === "saju" && r.sajuData.dailyFortune?.date === kstToday);

  return (
    <div className="rs-scroll">
      <header className="rs-page-head">
        <h1>기록</h1>
        {mealPets.length > 1 ? (
          <div className="rs-seg">
            {mealPets.map((p) => (
              <button key={p.id} type="button" className={p.id === effectiveMealPetId ? "is-on" : ""} onClick={() => setMealPetId(p.id)}>
                {p.name}
              </button>
            ))}
          </div>
        ) : null}
      </header>

      <DateStrip
        days={days}
        selected={selected || todayDate}
        today={todayDate}
        onSelect={(d) => {
          setSelected(d);
          const url = new URL(window.location.href);
          url.searchParams.set("date", d);
          window.history.replaceState(window.history.state, "", url.pathname + url.search);
        }}
      />

      {loading ? (
        <div className="rs-stack">
          <LoadingLine text="이번 주 기록을 모으는 중이에요" />
          <Skeleton height={164} radius={24} />
          <Skeleton height={72} radius={20} />
          <Skeleton height={72} radius={20} />
        </div>
      ) : (
        <div className="rs-stack rs-stack--lg">
          <WeeklyRecapCard now={now} onOpen={() => setRecapOpen(true)} />
          {/* Meal */}
          {!mealPet ? (
            <section className="rs-card rs-empty-card">
              <PetAvatar species="panda" category="meal" size={56} animate />
              <div>
                <h3>식단 펫이 아직 없어요</h3>
                <p>식단 펫을 데려오면 끼니와 물 기록이 여기에 쌓여요.</p>
              </div>
              <Link href="/adopt" className="rs-btn rs-btn--soft rs-btn--sm">
                데려오기
              </Link>
            </section>
          ) : today?.needsSetup ? (
            <section className="rs-card rs-empty-card">
              <PetAvatar genome={mealPet.genome} category="meal" size={56} animate />
              <div>
                <h3>식단 설정을 마쳐 주세요</h3>
                <p>키와 활동량을 알려 주면 {josa(mealPet.name, "이/가")} 하루 범위를 계산해요.</p>
              </div>
              <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => sheets.openPanel("meal", mealPet.id)}>
                설정하기
              </button>
            </section>
          ) : ready && isToday ? (
            <>
              <WeekGlance
                week={ready.week}
                today={todayDate}
                selected={selected || todayDate}
                onSelect={(d) => {
                  setSelected(d);
                  const url = new URL(window.location.href);
                  url.searchParams.set("date", d);
                  window.history.replaceState(window.history.state, "", url.pathname + url.search);
                }}
              />
              <section className="rs-section">
                <MealRing
                  showKcal={ready.profile.showKcal}
                  kcal={ready.totals.kcal}
                  min={ready.targets.min}
                  max={ready.targets.max}
                  mealsLogged={new Set(ready.logs.filter((l) => l.slot !== "snack").map((l) => l.slot)).size}
                  waterMl={ready.water.ml}
                  waterGoal={ready.water.goalMl}
                  cupMl={ready.profile.cupMl}
                  status={ready.status}
                />
                <div className="rs-water-row">
                  {/* the same glasses as the chat board and meal sheet: one per cup of the user's cup size */}
                  <div className="rs-water-cups" aria-label={`물 ${Math.floor(ready.water.ml / Math.max(1, ready.profile.cupMl))}잔 / ${Math.max(1, Math.round(ready.water.goalMl / Math.max(1, ready.profile.cupMl)))}잔`}>
                    {Array.from({ length: Math.min(12, Math.max(1, Math.round(ready.water.goalMl / Math.max(1, ready.profile.cupMl)))) }, (_, i) => (
                      <i key={i} className={i < Math.floor(ready.water.ml / Math.max(1, ready.profile.cupMl)) ? "is-full" : ""} />
                    ))}
                  </div>
                  <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => void drink()} disabled={busy === "water"}>
                    <Icon name="water" size={16} /> 한 잔
                  </button>
                </div>
              </section>

              <section className="rs-section">
                <div className="rs-section__head">
                  <h2>{josa(mealPet.name, "와/과")} 식단</h2>
                  <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel("meal", mealPet.id)}>
                    자세히 <Icon name="chevron" size={14} />
                  </button>
                </div>
                <MealCards
                  logs={ready.logs}
                  showKcal={ready.profile.showKcal}
                  onAdd={() => sheets.openPanel("meal", mealPet.id)}
                  onOpen={() => sheets.openPanel("meal", mealPet.id)}
                />
              </section>
            </>
          ) : (
            <section className="rs-card rs-day-summary">
              <h3>{Number(selected.slice(5, 7))}월 {Number(selected.slice(8, 10))}일</h3>
              <p>{STATUS_TEXT[selectedDay?.status ?? "none"]}</p>
              <span className={`rs-pill ${selectedDay?.waterDone ? "is-good" : ""}`}>
                <Icon name="water" size={14} /> {selectedDay?.waterDone ? "물 목표 달성" : "물 한 잔 더 해볼까요"}
              </span>
              <button type="button" className="rs-text-btn" onClick={() => sheets.openPanel("meal", mealPet.id)}>
                주간 리포트 보기 <Icon name="chevron" size={14} />
              </button>
            </section>
          )}

          {/* Exercise (eunji's exercise-pet): weekly ring + week streak, next to meal */}
          {exercisePet ? <ExerciseWeek pet={exercisePet} /> : null}

          {isToday ? pets.filter(p => p.category === "book").map(p => <ReadingRecord key={p.id} pet={p} />) : null}

          {/* Weather */}
          <section className="rs-section">
            <div className="rs-section__head">
              <h2>{weatherPet ? `${josa(weatherPet.name, "와/과")} 날씨` : "날씨"}</h2>
              <button type="button" className="rs-text-btn" onClick={() => sheets.openWeather()}>
                예보 자세히 <Icon name="chevron" size={14} />
              </button>
            </div>
            {weatherPet ? (
              <WeatherPetCard pet={weatherPet} />
            ) : (
              <>
                <WeatherRow />
                <div className="rs-card rs-empty-card">
                  <PetAvatar species="penguin" category="weather" size={56} animate />
                  <div>
                    <h3>날씨 펫이 아직 없어요</h3>
                    <p>날씨 펫을 데려오면 오늘 하늘 한마디와 외출 팁을 챙겨 줘요.</p>
                  </div>
                  <Link href="/adopt" className="rs-btn rs-btn--soft rs-btn--sm">
                    데려오기
                  </Link>
                </div>
              </>
            )}
          </section>

          {/* Saju */}
          <section className="rs-section">
            <div className="rs-section__head">
              <h2>{sajuPet ? `${josa(sajuPet.name, "와/과")} 사주` : "사주"}</h2>
              {sajuPet ? (
                <button type="button" className="rs-text-btn" onClick={() => sheets.openSaju(sajuPet.id, "chart")}>
                  원국과 궁합 <Icon name="chevron" size={14} />
                </button>
              ) : null}
            </div>
            {!sajuPet ? (
              <div className="rs-card rs-empty-card">
                <PetAvatar species="spirit" category="saju" size={56} animate />
                <div>
                  <h3>사주 펫이 아직 없어요</h3>
                  <p>사주 펫은 매일 아침 오늘의 기운을 먼저 알려 줘요.</p>
                </div>
                <Link href="/adopt" className="rs-btn rs-btn--soft rs-btn--sm">
                  데려오기
                </Link>
              </div>
            ) : (
              <>
                {nickname && isToday ? (
                  <SajuTodaySummary nickname={nickname} petId={sajuPet.id} onDetail={() => sheets.openSaju(sajuPet.id, "today")} />
                ) : null}
                {!sajuToday && isToday ? (
                  <button type="button" className="rs-cta-card" onClick={() => void readToday()} disabled={busy === "saju"}>
                    <Icon name="sparkle" size={22} />
                    <span>
                      <strong>{busy === "saju" ? "기운을 읽는 중" : "오늘의 기운 보기"}</strong>
                      <small>{josa(sajuPet.name, "이/가")} 만세력으로 오늘 하루를 읽어 줘요</small>
                    </span>
                    <Icon name="chevron" size={18} />
                  </button>
                ) : null}
                {readings && readings.length ? (
                  <SajuTimeline readings={readings} />
                ) : (
                  <p className="rs-help">아직 오늘의 기운 기록이 없어요.</p>
                )}
              </>
            )}
          </section>
        </div>
      )}
      <WeeklyRecapSheet open={recapOpen} now={now} onClose={() => setRecapOpen(false)} />
    </div>
  );
}
