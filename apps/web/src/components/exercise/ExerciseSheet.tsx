"use client";

/**
 * Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
 *
 * 운동 펫 시트: "설정은 탭 3번, 하루는 버튼 1개."
 *  - 처음: 종목 → 요즘 얼마나 → 플랜 확인 (쉽게 / 어렵게 / 횟수 바꾸기)
 *  - 하루: 오늘 카드 하나 (인증하기 · 플랜 B · 아파서 쉬기), 2주 달력, 플랜 조정
 * 모든 계산과 LLM은 서버(/api/pets/[id]/exercise/*)에서. 시간은 서버의 서울 시계를 쓴다.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  adjustExercisePlanApi,
  completeExerciseSelf,
  formatApiError,
  getExerciseToday,
  judgeExerciseSport,
  markExerciseSickApi,
  respondExerciseSuggestionApi,
  resumeExerciseApi,
  saveExerciseReflectionApi,
  setExerciseModeApi,
  setupExercise,
  verifyExercisePhotoApi,
  type ExerciseCompleteResult,
  type ExerciseHomeDto,
} from "@/lib/apiClient";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { PixelIcon } from "@/components/shell/PixelIcon";
import { LoadingLine } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { isExerciseCategory } from "@/components/home/homeModel";
import { prepareMealPhoto } from "@/components/meal/mealModel";
import { SafetyModal } from "@/components/modals/SafetyModal";
import {
  LADDER,
  MAX_LEVEL,
  MAX_WEEKLY,
  SPORTS,
  START,
  START_ANSWERS,
  goalHint,
  goalText,
  type ExerciseSport,
  type StartAnswer,
} from "@/lib/exercise/rules";
import styles from "./exerciseSheet.module.css";

type Home = Extract<ExerciseHomeDto, { needsSetup: false }>;
type Setup = {
  step: 1 | 2 | 3;
  sport: ExerciseSport | null;
  sportName: string;
  custom: string;
  showCustom: boolean;
  answer: StartAnswer | null;
  level: number;
  weekly: number;
  msg: string;
};
const BLANK_SETUP: Setup = { step: 1, sport: null, sportName: "", custom: "", showCustom: false, answer: null, level: 2, weekly: 2, msg: "" };
const DOW = ["월", "화", "수", "목", "금", "토", "일"];

export function ExerciseSheet({ open, petId, onClose }: { open: boolean; petId: number | null; onClose: () => void }) {
  const { nickname, pets, refresh } = useSession();
  const toast = useToast();
  const pet = pets.find((p) => p.id === petId) ?? pets.find((p) => isExerciseCategory(p.category)) ?? null;
  const resolvedPetId = pet && isExerciseCategory(pet.category) ? pet.id : null;

  const [home, setHome] = useState<ExerciseHomeDto | null>(null);
  const [line, setLine] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [photoFail, setPhotoFail] = useState(false);
  const [note, setNote] = useState("");
  const [setup, setSetup] = useState<Setup>(BLANK_SETUP);
  const [press, setPress] = useState(false);
  const [safety, setSafety] = useState<{ text: string; kind: "emergency" | "crisis" | "eating_disorder" } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const photoKind = useRef<"main" | "planB" | undefined>(undefined);
  const longPress = useRef<number | null>(null);

  const apply = useCallback((today: ExerciseHomeDto, say?: string | null) => {
    setHome(today);
    if (!today.needsSetup) setNote(today.today.note ?? "");
    if (say !== undefined) setLine(say);
  }, []);

  const load = useCallback(async () => {
    if (!nickname || !resolvedPetId) return;
    try {
      const res = await getExerciseToday(nickname, resolvedPetId);
      apply(res.today, res.today.needsSetup ? null : res.today.greet);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  }, [nickname, resolvedPetId, apply, toast]);

  useEffect(() => {
    if (!open) return;
    setHome(null);
    setLine(null);
    setPhotoFail(false);
    setPress(false);
    setSetup(BLANK_SETUP);
    void load();
  }, [open, load]);

  /** 서버 동작 하나: 바쁜 표시 → 결과로 화면·말풍선 갱신 */
  const act = async <T extends { line: string; today: ExerciseHomeDto }>(key: string, fn: () => Promise<T>, after?: (r: T) => void) => {
    if (!nickname || !resolvedPetId || busy) return;
    setBusy(key);
    try {
      const r = await fn();
      apply(r.today, r.line);
      after?.(r);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const celebrate = (r: ExerciseCompleteResult | undefined) => {
    if (!r || r.already || !r.granted) return;
    toast.show(`+${r.granted.points}P · 경험치 +${r.granted.xp}${r.levelUp ? ` · Lv.${r.levelUp}!` : ""}`, "success");
    void refresh();
  };

  const certify = (kind?: "main" | "planB") => {
    photoKind.current = kind;
    fileRef.current?.click();
  };

  const onPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !nickname || !resolvedPetId) return;
    setBusy("photo");
    setPhotoFail(false);
    setLine("사진 보는 중…");
    try {
      // 1024px JPEG로 줄인다 (전송량 · 개인정보 최소화). 서버는 확인 직후 버린다.
      const small = (await prepareMealPhoto(f, 1024)) ?? f;
      const r = await verifyExercisePhotoApi(nickname, resolvedPetId, small, photoKind.current);
      apply(r.today, r.line);
      if (r.photoFail) setPhotoFail(true);
      else celebrate(r.result);
    } catch (err) {
      setLine("사진을 열 수 없어. 다른 사진으로 해 볼래?");
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const anyway = (kind?: "main" | "planB") =>
    act("self", () => completeExerciseSelf(nickname!, resolvedPetId!, kind), (r) => {
      setPhotoFail(false);
      celebrate(r.result);
    });

  /* ───────── 처음 설정: 탭 3번 ───────── */

  const sportNameOf = (s: Setup) => (s.sport === "custom" ? s.sportName : SPORTS.find((x) => x[0] === s.sport)?.[1] ?? "");

  const submitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = setup.custom.trim();
    if (!v || !nickname || !resolvedPetId) return;
    setBusy("sport");
    setSetup((s) => ({ ...s, msg: "" }));
    try {
      const r = await judgeExerciseSport(nickname, resolvedPetId, v);
      if (r.safetyBlocked) {
        setSafety({ text: r.message ?? "", kind: r.safetyLevel === "emergency" ? "emergency" : r.safetyLevel === "eating" ? "eating_disorder" : "crisis" });
      } else if (!r.isExercise) {
        setSetup((s) => ({ ...s, msg: r.message ?? "음… 어떤 운동인지 잘 모르겠어! 다시 적어 줄래?" }));
      } else {
        setSetup((s) => ({ ...s, sport: "custom", sportName: r.name ?? v, step: 2 }));
      }
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const startPlan = () =>
    act(
      "setup",
      () =>
        setupExercise(nickname!, resolvedPetId!, {
          sport: setup.sport!,
          sportName: setup.sport === "custom" ? setup.sportName : undefined,
          answer: setup.answer!,
          level: setup.level,
          weekly: setup.weekly,
        }),
      (r) => {
        setSetup(BLANK_SETUP);
        if (!r.today.needsSetup) setLine(r.today.greet);
      }
    );

  const renderSetup = () => {
    const s = setup;
    return (
      <div className={styles.setup}>
        <div className={styles.setupHead}>
          {pet ? <PetAvatar genome={pet.genome} category="exercise" size={64} animate /> : null}
          <span className={styles.step}>{s.step} / 3</span>
        </div>
        {s.step === 1 ? (
          <>
            <h3 className={styles.setupTitle}>어떤 운동을 같이 할까?</h3>
            <div className={styles.choices}>
              {SPORTS.map(([id, label]) => (
                <button key={id} type="button" className={styles.choice} onClick={() => setSetup({ ...s, sport: id, step: 2 })}>
                  {label}
                </button>
              ))}
              <button type="button" className={styles.choice} onClick={() => setSetup({ ...s, showCustom: true })}>
                + 기타 직접 입력
              </button>
            </div>
            {s.showCustom ? (
              <form className={styles.inputRow} onSubmit={submitCustom}>
                <input
                  className={styles.input}
                  value={s.custom}
                  autoFocus
                  maxLength={30}
                  placeholder="예: 클라이밍, 배드민턴"
                  onChange={(e) => setSetup({ ...s, custom: e.target.value })}
                />
                <button type="submit" className="rs-btn rs-btn--primary" disabled={busy === "sport" || !s.custom.trim()}>
                  {busy === "sport" ? "보는 중…" : "다음"}
                </button>
              </form>
            ) : null}
            {s.msg ? <p className={styles.note}>{s.msg}</p> : null}
          </>
        ) : s.step === 2 ? (
          <>
            <h3 className={styles.setupTitle}>요즘 운동 얼마나 해?</h3>
            <div className={`${styles.choices} ${styles.choicesOne}`}>
              {START_ANSWERS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={styles.choice}
                  onClick={() => setSetup({ ...s, answer: id, level: START[id].level, weekly: START[id].weekly, step: 3 })}
                >
                  {label}
                </button>
              ))}
            </div>
            <button type="button" className="rs-text-btn" onClick={() => setSetup({ ...s, step: 1 })}>
              ← 종목 다시 고르기
            </button>
          </>
        ) : (
          <>
            <h3 className={styles.setupTitle}>이렇게 해 보자!</h3>
            <div className={styles.plan}>
              <div className={styles.goal}>
                {goalText(s.sport!, sportNameOf(s), s.level)} · 일주일에 {s.weekly}번
              </div>
              {goalHint(s.sport!) ? <div className={styles.muted}>({goalHint(s.sport!)})</div> : null}
              <div>
                바쁜 날엔 <b>3분 몸풀기</b>만 해도 인정!
              </div>
              <p className={styles.note}>아프면 쉬고, 의사에게 운동 주의를 들었다면 그 안내를 먼저 따라 줘.</p>
            </div>
            <button type="button" className={`rs-btn rs-btn--primary ${styles.big}`} disabled={busy === "setup"} onClick={startPlan}>
              이대로 시작
            </button>
            <div className={styles.rowCenter}>
              <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={s.level <= 1} onClick={() => setSetup({ ...s, level: s.level - 1 })}>
                쉽게
              </button>
              <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={s.level >= MAX_LEVEL} onClick={() => setSetup({ ...s, level: s.level + 1 })}>
                어렵게
              </button>
              <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => setSetup({ ...s, weekly: s.weekly >= MAX_WEEKLY ? 1 : s.weekly + 1 })}>
                횟수 바꾸기
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  /* ───────── 하루: 버튼 하나 ───────── */

  const todayCard = (h: Home) => {
    const s = h.status;
    const b = Boolean(busy);
    const certifyBtn = (label = "인증하기", kind?: "main" | "planB") => (
      <button type="button" className={`rs-btn rs-btn--primary ${styles.big}`} disabled={b} onClick={() => certify(kind)}>
        <PixelIcon name="camera" size={18} />
        {busy === "photo" ? "확인 중…" : label}
      </button>
    );
    const anywayBtn = (kind?: "main" | "planB") => (
      <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={b} onClick={() => anyway(kind)}>
        그래도 했어
      </button>
    );

    if (s === "painHold") {
      return (
        <section className={`${styles.card} ${styles.cardWarn}`}>
          <h3 className={styles.title}>운동 제안을 잠깐 멈췄어요</h3>
          <p className={styles.muted}>통증이 계속된다면 병원에서 진료를 받아 보세요. 괜찮아지면 다시 시작할 수 있어요.</p>
          <div className={styles.row}>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={b} onClick={() => act("resume", () => resumeExerciseApi(nickname!, resolvedPetId!))}>
              괜찮아졌어, 다시 시작
            </button>
          </div>
        </section>
      );
    }
    if (photoFail) {
      return (
        <section className={styles.card}>
          <p className={styles.say}>사진이 잘 안 보여!</p>
          <div className={styles.row}>
            <button type="button" className={`rs-btn rs-btn--primary ${styles.grow}`} disabled={b} onClick={() => certify(photoKind.current)}>
              다시 올리기
            </button>
            {anywayBtn(photoKind.current)}
          </div>
        </section>
      );
    }
    if (s === "sick") {
      return (
        <section className={styles.card}>
          <h3 className={styles.title}>오늘은 쉬는 날</h3>
          <p className={styles.muted}>이번 주 횟수를 1번 줄여 뒀어요. 푹 쉬어요.</p>
        </section>
      );
    }
    if (s === "done-main" || s === "done-planB") {
      return (
        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h3 className={styles.title}>
              <PixelIcon name="check" size={18} className={styles.accent} /> 오늘 인증 완료
            </h3>
            <span className={styles.pill}>{s === "done-planB" ? "플랜 B" : "메인"}</span>
          </div>
          <form
            className={styles.inputRow}
            onSubmit={(e) => {
              e.preventDefault();
              void act("note", () => saveExerciseReflectionApi(nickname!, resolvedPetId!, note.trim() || null));
            }}
          >
            <input className={styles.input} value={note} maxLength={100} placeholder="한 줄 회고 (쓰고 싶을 때만)" onChange={(e) => setNote(e.target.value)} />
            <button type="submit" className="rs-btn rs-btn--soft rs-btn--sm" disabled={b}>
              저장
            </button>
          </form>
          {s === "done-planB" ? (
            <div className={styles.row}>
              <span className={`${styles.muted} ${styles.grow}`}>메인({h.profile.goal})도 했다면</span>
              <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={b} onClick={() => certify("main")}>
                사진 인증
              </button>
              {anywayBtn("main")}
            </div>
          ) : null}
        </section>
      );
    }
    if (s === "planB") {
      return (
        <section className={`${styles.card} ${styles.cardToday}`}>
          <span className={styles.eyebrow}>{h.returnDay ? "다시 시작하는 날 · 3분만" : "오늘은 가볍게 · 3분 이하"}</span>
          <div className={styles.row}>
            <b className={`${styles.goalLine} ${styles.grow}`}>{h.today.planB}</b>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={b} onClick={() => act("mode", () => setExerciseModeApi(nickname!, resolvedPetId!, "planB", true))}>
              다른 거
            </button>
          </div>
          <p className={styles.muted}>불편한 동작은 억지로 하지 마세요.</p>
          {certifyBtn()}
          <div className={styles.rowCenter}>
            {anywayBtn()}
            {!h.returnDay ? (
              <button type="button" className="rs-text-btn" disabled={b} onClick={() => act("mode", () => setExerciseModeApi(nickname!, resolvedPetId!, "main"))}>
                원래 목표로
              </button>
            ) : null}
          </div>
        </section>
      );
    }
    return (
      <section className={`${styles.card} ${styles.cardToday}`}>
        <span className={styles.eyebrow}>오늘 목표{h.profile.hint ? ` · ${h.profile.hint}` : ""}</span>
        <div className={styles.goalLine}>{h.profile.goal}</div>
        {certifyBtn()}
        <div className={styles.rowCenter}>
          <button type="button" className="rs-text-btn" disabled={b} onClick={() => act("mode", () => setExerciseModeApi(nickname!, resolvedPetId!, "planB"))}>
            오늘은 가볍게
          </button>
        </div>
      </section>
    );
  };

  const sick = () => {
    setPress(false);
    void act("sick", () => markExerciseSickApi(nickname!, resolvedPetId!, false));
  };

  const renderHome = (h: Home) => {
    const w = h.week;
    return (
      <div className={styles.sheet}>
        <div className={styles.petRow}>
          <button
            type="button"
            className={styles.petBtn}
            aria-label={`${h.petName} (길게 누르면 아파서 쉬기)`}
            onPointerDown={() => {
              longPress.current = window.setTimeout(() => setPress(true), 600);
            }}
            onPointerUp={() => longPress.current && window.clearTimeout(longPress.current)}
            onPointerLeave={() => longPress.current && window.clearTimeout(longPress.current)}
            onContextMenu={(e) => e.preventDefault()}
            onClick={() => !press && setLine(h.greet)}
          >
            {pet ? <PetAvatar genome={pet.genome} wearables={pet.wearables} category="exercise" size={72} animate state={line && h.status.startsWith("done") ? "happy" : "idle"} /> : null}
          </button>
          <div className={styles.bubble} aria-live="polite">
            {line ?? h.greet}
          </div>
        </div>
        {press ? (
          <div className={styles.press}>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={sick}>
              아파서 쉬기
            </button>
            <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => setPress(false)}>
              닫기
            </button>
          </div>
        ) : null}

        {h.suggestion ? (
          <section className={`${styles.card} ${styles.cardAsk}`}>
            <p className={styles.say}>
              <b>{h.petName}: </b>“{h.suggestion.message}”
            </p>
            <div className={styles.row}>
              <button type="button" className="rs-btn rs-btn--primary rs-btn--sm" disabled={Boolean(busy)} onClick={() => act("ask", () => respondExerciseSuggestionApi(nickname!, resolvedPetId!, h.suggestion!.id, true))}>
                좋아
              </button>
              <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={Boolean(busy)} onClick={() => act("ask", () => respondExerciseSuggestionApi(nickname!, resolvedPetId!, h.suggestion!.id, false))}>
                그대로
              </button>
            </div>
          </section>
        ) : null}

        {todayCard(h)}

        {h.status !== "sick" && h.status !== "painHold" && !press ? (
          <button type="button" className={`rs-text-btn ${styles.sickLink}`} disabled={Boolean(busy)} onClick={sick}>
            아파서 쉬기
          </button>
        ) : null}

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h3 className={styles.title}>이번 주 {w.done}/{w.target}번</h3>
            {h.streakWeeks ? <span className={styles.pill}>연속 {h.streakWeeks}주</span> : null}
          </div>
          {w.sick ? <p className={styles.muted}>아파서 {w.sick}번 줄였어요</p> : null}
          <span className={styles.eyebrow}>최근 2주 (요일을 정하지 않고 주간 횟수만 세요)</span>
          <div className={styles.cal} role="grid" aria-label="최근 2주 운동 기록">
            {DOW.map((d) => (
              <div key={d} className={styles.calDow}>
                {d}
              </div>
            ))}
            {h.calendar.map((c) => (
              <div key={c.date} className={styles.calCell} role="gridcell" aria-label={`${c.date} ${c.state === "main" ? "메인" : c.state === "planB" ? "플랜 B" : c.state === "sick" ? "아파서 쉼" : "쉬는 날"}`}>
                <i
                  className={[
                    styles.calDot,
                    c.state === "main" ? styles.calMain : c.state === "planB" ? styles.calLight : c.state === "sick" ? styles.calSick : "",
                    c.today ? styles.calToday : "",
                    c.future ? styles.calFuture : "",
                  ].join(" ")}
                />
                {Number(c.date.slice(8))}
              </div>
            ))}
          </div>
          <p className={styles.legend}>
            <i className={`${styles.key} ${styles.calMain}`} /> 메인 <i className={`${styles.key} ${styles.calLight}`} /> 플랜 B{" "}
            <i className={`${styles.key} ${styles.calSick}`} /> 아파서 쉼 · 빈칸은 펫도 쉬는 날
          </p>
        </section>

        <section className={styles.card}>
          <span className={styles.eyebrow}>{h.petName}의 플랜</span>
          <div className={styles.goal}>
            {h.profile.goal} · 일주일에 {h.profile.weekly}번
          </div>
          <p className={styles.muted}>바쁜 날엔 3분 몸풀기만 해도 인정</p>
          <div className={styles.row}>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={Boolean(busy) || h.profile.level <= 1} onClick={() => act("plan", () => adjustExercisePlanApi(nickname!, resolvedPetId!, "easier"))}>
              쉽게
            </button>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={Boolean(busy) || h.profile.level >= h.profile.maxLevel} onClick={() => act("plan", () => adjustExercisePlanApi(nickname!, resolvedPetId!, "harder"))}>
              어렵게
            </button>
            <span className={styles.grow} />
            <span className={styles.muted}>횟수</span>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" aria-label="횟수 줄이기" disabled={Boolean(busy) || h.profile.weekly <= 1} onClick={() => act("plan", () => adjustExercisePlanApi(nickname!, resolvedPetId!, "weekly", h.profile.weekly - 1))}>
              −
            </button>
            <b>{h.profile.weekly}</b>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" aria-label="횟수 늘리기" disabled={Boolean(busy) || h.profile.weekly >= h.profile.maxWeekly} onClick={() => act("plan", () => adjustExercisePlanApi(nickname!, resolvedPetId!, "weekly", h.profile.weekly + 1))}>
              +
            </button>
          </div>
          <p className={styles.promise}>난이도를 낮춰도 펫은 작아지지 않아요.</p>
          <p className={styles.ladder}>
            단계 {h.profile.level}/{h.profile.maxLevel} · {LADDER[h.profile.sport].map((v) => (h.profile.unit === "km" ? `${v}km` : `${v}분`)).join(" → ")}
          </p>
        </section>
      </div>
    );
  };

  const renderBody = () => {
    if (!pet || !resolvedPetId) return <p className={styles.muted}>운동 펫을 먼저 데려와 주세요.</p>;
    if (!home) return <LoadingLine text="운동 기록을 불러오는 중…" />;
    if (home.needsSetup) return renderSetup();
    return renderHome(home);
  };

  return (
    <>
      <BottomSheet open={open} onClose={onClose} snaps={[0.92]} title={pet ? `${pet.name}의 운동` : "운동"} ariaLabel={pet ? `${pet.name}의 운동` : "운동"}>
        {renderBody()}
        <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onPhoto} />
      </BottomSheet>
      <SafetyModal open={Boolean(safety)} kind={safety?.kind ?? "emergency"} message={safety?.text ?? ""} onClose={() => setSafety(null)} />
    </>
  );
}
