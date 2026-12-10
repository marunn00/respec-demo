"use client";

/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/apps/web/src/components/Onboarding.tsx).
 * Their 9-step 펫 만들기, compressed into the sheet with one question per screen:
 * 과목 → Q1 학교 → Q2 목적 → Q3 설명 → Q4 경험 → Q5 진단(문항마다 한 장) → 수준 → 목표 → 기간·수준 → 하루 시간 → 커리큘럼 → 확인.
 * Their "이름·외형" step is gone: this pet already has a name and a fox body in the village.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  formatApiError,
  studyCurriculum,
  studyDiagnostic,
  studyGoalCandidates,
  studySetup,
  type StudySetupProfileDto,
  type StudySourceDto,
  type StudyStateDto,
  type StudyUnitDraftDto,
} from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { josa } from "@/components/shell/josa";
import { JudgeBadge } from "./JudgeBadge";
import {
  DAYS,
  GRADE_DEFAULTS,
  GRADE_KO,
  KIND_KO,
  LEVEL_KO,
  PERIODS,
  SUBJECTS,
  newKey,
  regroup,
  swap,
} from "./studyModel";
import styles from "./studySheet.module.css";

type School = "middle" | "high" | "univ" | "none";
type Purpose = "school" | "entrance" | "career" | "hobby";
type Explain = "easy" | "textbook" | "expert";
type Experience = "none" | "little" | "some";
type Grade = keyof typeof GRADE_KO;
type Level = keyof typeof LEVEL_KO;
interface Candidate {
  title: string;
  kind: string;
  levels: string[];
}
interface Question {
  difficulty: string;
  question: string;
  choices: string[];
  answerIndex: number;
}

/** pet-domain decideGradeStage: 학교 답이 기본, 안 다니면 목적·설명으로 정한다. */
function decideGradeStage(school: School, purpose: Purpose, explain: Explain): Grade {
  if (school !== "none") return school;
  if (purpose === "entrance") return "high";
  if (purpose === "career" || explain === "expert") return "univ";
  return "middle";
}
/** pet-domain decideLevel: 진단은 불이익을 주지 않는다. */
function decideLevel(experience: Experience, correct: number | null): Level {
  if (experience === "none") return "beginner";
  if (correct === null) return experience === "some" ? "basic" : "beginner";
  if (correct >= 3) return "intermediate";
  if (correct >= 1) return "basic";
  return "beginner";
}
/** pet-domain checkFeasibility (preview only; the server re-checks). */
function checkFeasibility(totalMinutes: number, periodDays: number, studyDaysPerWeek: number, dailyMinutes: number) {
  const studyDays = Math.max(1, Math.floor((periodDays / 7) * studyDaysPerWeek));
  const availableMinutes = studyDays * dailyMinutes;
  const neededDailyMinutes = Math.ceil(totalMinutes / studyDays / 5) * 5;
  return { ok: totalMinutes <= availableMinutes * 1.1, neededDailyMinutes };
}

type StepId =
  | "subject"
  | "school"
  | "purpose"
  | "explain"
  | "experience"
  | `diag${number}`
  | "level"
  | "goals"
  | "period"
  | "daily"
  | "curriculum"
  | "confirm";

export function StudySetup({
  nickname,
  pet,
  onDone,
}: {
  nickname: string;
  pet: PetSummary;
  onDone: (state: StudyStateDto) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [stepIdx, setStepIdx] = useState(0);

  const [subject, setSubject] = useState("");
  const [school, setSchool] = useState<School | null>(null);
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const [explain, setExplain] = useState<Explain | null>(null);
  const [experience, setExperience] = useState<Experience | null>(null);
  const [questions, setQuestions] = useState<Question[] | null | undefined>(undefined);
  const [diagMeta, setDiagMeta] = useState<{ key: string; source: StudySourceDto } | null>(null);
  const [answers, setAnswers] = useState<(number | null)[]>([null, null, null]);
  const [gradeOverride, setGradeOverride] = useState<Grade | null>(null);
  const [levelOverride, setLevelOverride] = useState<Level | null>(null);
  const [candidates, setCandidates] = useState<{ key: string; list: Candidate[]; source: StudySourceDto } | null>(null);
  const [picked, setPicked] = useState<Candidate[]>([]);
  const [custom, setCustom] = useState("");
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [periodDays, setPeriodDays] = useState(180);
  const [dueDate, setDueDate] = useState("");
  const [daily, setDaily] = useState<number | null>(null);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [units, setUnits] = useState<StudyUnitDraftDto[] | null>(null);
  const [unitsSource, setUnitsSource] = useState<StudySourceDto | undefined>();
  const [unitsKey, setUnitsKey] = useState("");
  const [newUnit, setNewUnit] = useState("");
  const [setupKey] = useState(newKey);

  const decidedGrade = school && purpose && explain ? decideGradeStage(school, purpose, explain) : null;
  const gradeStage: Grade = gradeOverride ?? decidedGrade ?? "high";
  const correct = questions ? answers.filter((a, i) => a !== null && a === questions[i]?.answerIndex).length : null;
  const level: Level = levelOverride ?? (experience ? decideLevel(experience, experience === "none" ? null : correct) : "beginner");
  const dailyMinutes = daily ?? GRADE_DEFAULTS[gradeStage].minDaily;

  const steps: StepId[] = useMemo(() => {
    const diag = experience && experience !== "none" && questions ? questions.map((_, i) => `diag${i}` as StepId) : [];
    return ["subject", "school", "purpose", "explain", "experience", ...diag, "level", "goals", "period", "daily", "curriculum", "confirm"];
  }, [experience, questions]);
  const step = steps[Math.min(stepIdx, steps.length - 1)];
  const goTo = (id: StepId) => setStepIdx(Math.max(0, steps.indexOf(id)));

  const profile: StudySetupProfileDto = useMemo(
    () => ({
      subject: subject.trim(),
      gradeStage,
      explainLevel: explain ?? "easy",
      level,
      purpose: purpose ?? "hobby",
      goals: picked.map((g) => ({
        title: g.title,
        kind: g.kind as StudySetupProfileDto["goals"][number]["kind"],
        targetLevel: targets[g.title] ?? g.levels[0],
      })),
      periodDays,
      dailyMinutes,
      studyDays: days,
    }),
    [subject, gradeStage, explain, level, purpose, picked, targets, periodDays, dailyMinutes, days]
  );

  const feas = useMemo(() => {
    if (!units) return null;
    const total = units.filter((u) => !u.skipped).reduce((a, u) => a + u.estMinutes, 0);
    return checkFeasibility(total, periodDays, days.length, dailyMinutes);
  }, [units, periodDays, days, dailyMinutes]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(formatApiError(e) || "잠시 문제가 생겼어요. 다시 해 볼까요?");
    } finally {
      setBusy(null);
    }
  };

  // 단계에 들어갈 때 필요한 것 불러오기
  useEffect(() => {
    if (step === "experience" && experience && experience !== "none") {
      const key = `${subject.trim()}|${gradeStage}`;
      if (diagMeta?.key !== key) {
        setQuestions(undefined);
        setAnswers([null, null, null]);
        void run("펫이 진단 문제를 만드는 중이에요", async () => {
          const r = await studyDiagnostic(nickname, pet.id, subject.trim(), gradeStage);
          setQuestions(r.questions);
          setDiagMeta({ key, source: r.source });
        });
      }
    }
    if (step === "goals") {
      const key = `${subject.trim()}|${purpose}`;
      if (candidates?.key !== key) {
        void run("펫이 목표 후보를 고르는 중이에요", async () => {
          const r = await studyGoalCandidates(nickname, pet.id, subject.trim(), purpose ?? "hobby");
          setCandidates({ key, list: r.candidates, source: r.source });
          setPicked([]);
        });
      }
    }
    if (step === "curriculum") {
      const key = JSON.stringify(profile);
      if (unitsKey !== key) {
        void run("펫이 커리큘럼을 짜는 중이에요 (이 기기 모델이면 30초쯤 걸려요)", async () => {
          const r = await studyCurriculum(nickname, pet.id, profile);
          setUnits(r.units);
          setUnitsSource(r.source);
          setUnitsKey(key);
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, experience]);

  const canNext = (() => {
    if (busy) return false;
    switch (step) {
      case "subject":
        return subject.trim().length > 0;
      case "school":
        return !!school;
      case "purpose":
        return !!purpose;
      case "explain":
        return !!explain;
      case "experience":
        return !!experience && (experience === "none" || questions !== undefined);
      case "goals":
        return picked.length > 0;
      case "period":
        return periodDays >= 7;
      case "daily":
        return days.length > 0;
      case "curriculum":
        return !!units && units.some((u) => !u.skipped);
      default:
        return true;
    }
  })();

  const togglePick = (c: Candidate) =>
    setPicked((p) => (p.some((x) => x.title === c.title) ? p.filter((x) => x.title !== c.title) : p.length >= 3 ? p : [...p, c]));

  const start = () =>
    run("공부 계획을 저장하는 중이에요", async () => {
      if (!units) return;
      const r = await studySetup(nickname, pet.id, profile, units, setupKey);
      onDone(r.state);
    });

  const diagIndex = step.startsWith("diag") ? Number(step.slice(4)) : -1;

  return (
    <div className={styles.sheet}>
      <div className={styles.progress} aria-label={`${stepIdx + 1} / ${steps.length}`}>
        {steps.map((s, i) => (
          <span key={s} className={`${styles.progressDot} ${i <= stepIdx ? styles.progressDotOn : ""}`} />
        ))}
      </div>
      <div className={styles.petRow}>
        <PetAvatar genome={pet.genome} wearables={pet.wearables} formStage={1} category="study" size={56} state={busy ? "talk" : "idle"} animate />
        <p className={styles.mutedNote}>
          {josa(pet.name, "이/가")} 묻고, 고르기만 하면 돼요. 직접 쓰는 건 과목 이름 하나뿐이에요.
        </p>
      </div>

      <section className={`${styles.card} ${styles.cardLamp}`} aria-live="polite">
        {step === "subject" ? (
          <>
            <h3 className={styles.question}>무슨 공부를 같이 할까?</h3>
            <input className={styles.input} value={subject} maxLength={40} onChange={(e) => setSubject(e.target.value)} placeholder="예: 일본어" aria-label="과목 이름" />
            <div className={styles.chips} role="group" aria-label="추천 과목">
              {SUBJECTS.map((s) => (
                <button key={s} type="button" className={`${styles.chip} ${subject === s ? styles.chipOn : ""}`} aria-pressed={subject === s} onClick={() => setSubject(s)}>
                  {s}
                </button>
              ))}
            </div>
          </>
        ) : null}

        {step === "school" ? (
          <>
            <h3 className={styles.question}>Q1. 지금 어느 학교 다녀?</h3>
            <Options value={school} onPick={setSchool} options={[["middle", "중학교"], ["high", "고등학교"], ["univ", "대학교"], ["none", "학교 안 다님"]]} />
          </>
        ) : null}

        {step === "purpose" ? (
          <>
            <h3 className={styles.question}>Q2. 이 공부, 어디에 쓰려고?</h3>
            <Options value={purpose} onPick={setPurpose} options={[["school", "학교 시험·내신"], ["entrance", "수능·입시"], ["career", "자격증·취업"], ["hobby", "취미·교양"]]} />
          </>
        ) : null}

        {step === "explain" ? (
          <>
            <h3 className={styles.question}>Q3. 어떤 설명이 편해?</h3>
            <Options value={explain} onPick={setExplain} options={[["easy", "쉬운 말과 예시"], ["textbook", "교과서처럼"], ["expert", "전문 용어 그대로"]]} />
          </>
        ) : null}

        {step === "experience" ? (
          <>
            <h3 className={styles.question}>Q4. {subject} 얼마나 해 봤어?</h3>
            <Options
              value={experience}
              onPick={(v) => {
                setExperience(v);
                setLevelOverride(null);
              }}
              options={[["none", "처음이야"], ["little", "조금 해 봤어"], ["some", "꽤 해 봤어"]]}
            />
            {experience && experience !== "none" && questions === null ? (
              <p className={styles.hint}>이 과목은 확실한 진단 문제를 준비하지 못했어요. 경험 답으로 정할게요.</p>
            ) : null}
            {experience && experience !== "none" && questions ? (
              <p className={styles.mutedNote}>다음 장부터 짧은 진단 3문항이에요. 모르면 &quot;모르겠어&quot;를 골라도 괜찮아요.</p>
            ) : null}
          </>
        ) : null}

        {diagIndex >= 0 && questions?.[diagIndex] ? (
          <div className={styles.diag}>
            <span className={styles.eyebrow}>
              Q5. 진단 {diagIndex + 1} / {questions.length} · {questions[diagIndex].difficulty === "easy" ? "쉬움" : questions[diagIndex].difficulty === "medium" ? "보통" : "어려움"}
            </span>
            <h3 className={styles.question}>{questions[diagIndex].question}</h3>
            <JudgeBadge source={diagMeta?.source} />
            <div className={styles.optionList} role="radiogroup">
              {[...questions[diagIndex].choices, "모르겠어"].map((c, ci) => {
                const val = ci === 4 ? -1 : ci;
                const on = answers[diagIndex] === val;
                return (
                  <button
                    key={ci}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    className={`${styles.option} ${on ? styles.optionOn : ""}`}
                    onClick={() => setAnswers((a) => a.map((x, xi) => (xi === diagIndex ? val : x)))}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {step === "level" ? (
          <>
            <h3 className={styles.question}>
              너는 {GRADE_KO[gradeStage]} 단계, {subject}는 {LEVEL_KO[level]} 수준이야.
            </h3>
            <p className={styles.mutedNote}>바꾸고 싶으면 골라 줘. 진단 결과로 불이익은 없어요.</p>
            <div className={styles.chips} role="group" aria-label="학년 단계">
              {(Object.keys(GRADE_KO) as Grade[]).map((k) => (
                <button key={k} type="button" className={`${styles.chip} ${gradeStage === k ? styles.chipOn : ""}`} aria-pressed={gradeStage === k} onClick={() => setGradeOverride(k)}>
                  {GRADE_KO[k]}
                </button>
              ))}
            </div>
            <div className={styles.chips} role="group" aria-label="현재 수준">
              {(Object.keys(LEVEL_KO) as Level[]).map((k) => (
                <button key={k} type="button" className={`${styles.chip} ${level === k ? styles.chipOn : ""}`} aria-pressed={level === k} onClick={() => setLevelOverride(k)}>
                  {LEVEL_KO[k]}
                </button>
              ))}
            </div>
          </>
        ) : null}

        {step === "goals" ? (
          <>
            <h3 className={styles.question}>{subject}로 뭘 하고 싶어?</h3>
            <p className={styles.mutedNote}>여러 개 골라도 돼, 최대 3개.</p>
            {candidates ? <JudgeBadge source={candidates.source} /> : null}
            <div className={styles.optionList}>
              {[...(candidates?.list ?? []), ...picked.filter((p) => !candidates?.list.some((c) => c.title === p.title))].map((c) => {
                const on = picked.some((p) => p.title === c.title);
                return (
                  <button
                    key={c.title}
                    type="button"
                    aria-pressed={on}
                    disabled={!on && picked.length >= 3}
                    className={`${styles.option} ${on ? styles.optionOn : ""}`}
                    onClick={() => togglePick(c)}
                  >
                    <span>{c.title}</span>
                    <span className={styles.eyebrow}>{KIND_KO[c.kind] ?? c.kind}</span>
                  </button>
                );
              })}
            </div>
            <div className={styles.row}>
              <input className={styles.input} style={{ flex: 1 }} value={custom} maxLength={60} onChange={(e) => setCustom(e.target.value)} placeholder="직접 추가 · 예: 일본 친구와 편지 쓰기" aria-label="목표 직접 추가" />
              <button
                type="button"
                className="rs-btn rs-btn--soft"
                disabled={!custom.trim() || picked.length >= 3}
                onClick={() => {
                  togglePick({ title: custom.trim(), kind: "skill", levels: ["입문", "기초", "중급", "고급"] });
                  setCustom("");
                }}
              >
                추가
              </button>
            </div>
            {picked.length >= 3 ? <p className={styles.hint}>목표는 3개까지예요. 너무 많으면 하루 분량이 커져요.</p> : null}
          </>
        ) : null}

        {step === "period" ? (
          <>
            <h3 className={styles.question}>기간은 얼마나 잡을까?</h3>
            <div className={styles.chips}>
              {PERIODS.map((p) => (
                <button
                  key={p.days}
                  type="button"
                  className={`${styles.chip} ${periodDays === p.days && !dueDate ? styles.chipOn : ""}`}
                  aria-pressed={periodDays === p.days && !dueDate}
                  onClick={() => {
                    setPeriodDays(p.days);
                    setDueDate("");
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <label className={styles.fieldLabel}>
              시험일처럼 날짜가 정해져 있으면
              <input
                className={styles.input}
                type="date"
                value={dueDate}
                onChange={(e) => {
                  setDueDate(e.target.value);
                  const d = Math.round((new Date(e.target.value).getTime() - Date.now()) / 86400000);
                  if (d >= 7) setPeriodDays(Math.min(730, d));
                }}
              />
            </label>
            {picked.map((goal) => (
              <div key={goal.title} className={styles.diag}>
                <span className={styles.eyebrow}>{goal.title}: 어디까지 갈까?</span>
                <div className={styles.chips}>
                  {goal.levels.map((l) => {
                    const on = (targets[goal.title] ?? goal.levels[0]) === l;
                    return (
                      <button key={l} type="button" className={`${styles.chip} ${on ? styles.chipOn : ""}`} aria-pressed={on} onClick={() => setTargets((t) => ({ ...t, [goal.title]: l }))}>
                        {l}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </>
        ) : null}

        {step === "daily" ? (
          <>
            <h3 className={styles.question}>하루에 얼마나 할까?</h3>
            <p className={styles.mutedNote}>
              {GRADE_KO[gradeStage]} 단계 기본은 {GRADE_DEFAULTS[gradeStage].minDaily}~{GRADE_DEFAULTS[gradeStage].maxDaily}분이에요.
            </p>
            <div className={styles.chips}>
              {[10, 20, 30, 60].map((m) => (
                <button key={m} type="button" className={`${styles.chip} ${dailyMinutes === m ? styles.chipOn : ""}`} aria-pressed={dailyMinutes === m} onClick={() => setDaily(m)}>
                  {m}분
                </button>
              ))}
            </div>
            <span className={styles.eyebrow}>공부할 요일</span>
            <div className={styles.chips}>
              {DAYS.map((d, i) => {
                const on = days.includes(i);
                return (
                  <button
                    key={d}
                    type="button"
                    className={`${styles.chip} ${on ? styles.chipOn : ""}`}
                    aria-pressed={on}
                    onClick={() => setDays((ds) => (on ? ds.filter((x) => x !== i) : [...ds, i].sort()))}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </>
        ) : null}

        {step === "curriculum" && units ? (
          <>
            <div className={styles.cardHeader}>
              <h3 className={styles.title}>{josa(pet.name, "이/가")} 짠 커리큘럼</h3>
              <JudgeBadge source={unitsSource} />
            </div>
            <p className={styles.mutedNote}>순서를 바꾸거나, 빼거나, 단원을 더할 수 있어요. 이 순서 괜찮아?</p>
            <ol className={styles.units}>
              {units.map((u, i) => (
                <li key={`${i}-${u.title}`} className={styles.unitEdit}>
                  <div className={styles.diag}>
                    <span className={`${styles.tag} ${styles.tagLamp}`} style={{ alignSelf: "flex-start" }}>
                      마일스톤 {u.milestone}
                    </span>
                    <input
                      className={styles.input}
                      aria-label={`${i + 1}단원 이름`}
                      value={u.title}
                      maxLength={60}
                      onChange={(e) => setUnits((us) => us!.map((x, xi) => (xi === i ? { ...x, title: e.target.value } : x)))}
                    />
                    <span className={styles.unitMeta}>
                      핵심 개념: {u.concepts.join(" · ")} · 약 {Math.max(1, Math.round(u.estMinutes / 60))}시간
                      {u.goalTags.length > 0 ? ` · ${u.goalTags.join(", ")}` : ""}
                    </span>
                  </div>
                  <div className={styles.unitEditActions}>
                    <button type="button" className={styles.iconBtn} disabled={i === 0} onClick={() => setUnits((us) => regroup(swap(us!, i, i - 1)))} aria-label={`${u.title} 위로`}>
                      ↑
                    </button>
                    <button type="button" className={styles.iconBtn} disabled={i === units.length - 1} onClick={() => setUnits((us) => regroup(swap(us!, i, i + 1)))} aria-label={`${u.title} 아래로`}>
                      ↓
                    </button>
                    <button type="button" className={styles.iconBtn} onClick={() => setUnits((us) => regroup(us!.filter((_, xi) => xi !== i)))} aria-label={`${u.title} 빼기`}>
                      빼기
                    </button>
                  </div>
                </li>
              ))}
            </ol>
            <div className={styles.row}>
              <input className={styles.input} style={{ flex: 1 }} value={newUnit} maxLength={60} onChange={(e) => setNewUnit(e.target.value)} placeholder="단원 더하기" aria-label="단원 더하기" />
              <button
                type="button"
                className="rs-btn rs-btn--soft"
                disabled={!newUnit.trim() || units.length >= 40}
                onClick={() => {
                  setUnits((us) =>
                    regroup([...us!, { title: newUnit.trim(), learn: "", concepts: [newUnit.trim()], estMinutes: us![0]?.estMinutes ?? 120, goalTags: [], milestone: 1, skipped: false }])
                  );
                  setNewUnit("");
                }}
              >
                더하기
              </button>
            </div>
            {feas && !feas.ok ? (
              <div className={styles.hint} role="status">
                <p style={{ margin: 0 }}>
                  이 기간에 다 하려면 하루 {feas.neededDailyMinutes}분 정도가 필요해. 목표 수준을 한 단계 낮추거나, 기간이나 하루 시간을 늘려 볼까?
                </p>
                <div className={styles.chips} style={{ marginTop: 8 }}>
                  <button type="button" className={styles.chip} onClick={() => setDaily(Math.min(120, feas.neededDailyMinutes))}>
                    하루 {Math.min(120, feas.neededDailyMinutes)}분으로
                  </button>
                  <button type="button" className={styles.chip} onClick={() => goTo("period")}>
                    기간·목표 수준 다시 고르기
                  </button>
                  <button type="button" className={styles.chip} onClick={() => goTo("confirm")}>
                    이대로 갈래
                  </button>
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {step === "confirm" ? (
          <>
            <h3 className={styles.question}>이렇게 시작할게</h3>
            <dl className={styles.summary}>
              <SummaryRow k="과목" v={subject} go={() => goTo("subject")} />
              <SummaryRow k="학년 단계 · 수준" v={`${GRADE_KO[gradeStage]} · ${LEVEL_KO[level]}`} go={() => goTo("level")} />
              <SummaryRow k="목표" v={profile.goals.map((x) => `${x.title}(${x.targetLevel})`).join(", ")} go={() => goTo("goals")} />
              <SummaryRow k="기간" v={dueDate ? `${dueDate}까지` : `${periodDays}일`} go={() => goTo("period")} />
              <SummaryRow k="하루" v={`${dailyMinutes}분 · ${days.map((d) => DAYS[d]).join("")}`} go={() => goTo("daily")} />
              <SummaryRow
                k="커리큘럼"
                v={`${units?.filter((u) => !u.skipped).length ?? 0}단원 · 마일스톤 ${new Set(units?.map((u) => u.milestone)).size}개`}
                go={() => goTo("curriculum")}
              />
            </dl>
          </>
        ) : null}

        {busy ? (
          <p className={styles.mutedNote} role="status">
            {busy}…
          </p>
        ) : null}
        {err ? (
          <p className={styles.errorNote} role="alert">
            {err}
          </p>
        ) : null}
      </section>

      <div className={styles.navBar}>
        <button type="button" className="rs-btn rs-btn--ghost" disabled={stepIdx === 0 || !!busy} onClick={() => setStepIdx((s) => s - 1)}>
          이전
        </button>
        {step !== "confirm" ? (
          <button type="button" className="rs-btn rs-btn--primary" disabled={!canNext} onClick={() => setStepIdx((s) => Math.min(steps.length - 1, s + 1))}>
            다음
          </button>
        ) : (
          <button type="button" className="rs-btn rs-btn--primary" disabled={!!busy || !units} onClick={() => void start()}>
            시작하고 오늘 분량 보기
          </button>
        )}
      </div>
    </div>
  );
}

function Options<T extends string>({ value, onPick, options }: { value: T | null; onPick: (v: T) => void; options: [T, string][] }) {
  return (
    <div className={styles.optionList} role="radiogroup">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          className={`${styles.option} ${value === v ? styles.optionOn : ""}`}
          onClick={() => onPick(v)}
        >
          {label}
          {value === v ? <span aria-hidden>✓</span> : null}
        </button>
      ))}
    </div>
  );
}

function SummaryRow({ k, v, go }: { k: string; v: string; go: () => void }) {
  return (
    <div className={styles.summaryRow}>
      <dt>{k}</dt>
      <dd>{v}</dd>
      <dd>
        <button type="button" className={styles.linkBtn} onClick={go}>
          바꾸기
        </button>
      </dd>
    </div>
  );
}
