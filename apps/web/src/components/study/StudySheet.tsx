"use client";

/**
 * Ported from LeesuY008(이수용)'s study-pet MVP (branch LEESUYONG, study-pet/apps/web/src/components/Home.tsx,
 * Teacher.tsx, JudgeBadge.tsx, Settings.tsx) into a re:spec Sea-Glass sheet.
 *
 * First open with no study plan → their 펫 만들기 (StudySetup). Otherwise their Home: 오늘 분량 card,
 * 함께 공부 타이머 (5분 넘게 벗어난 시간은 뺀다), 10분 모드, 펫에게 가르치기, 복귀 퀘스트, 성장 막대
 * (일용 → 이룡 → 삼룡), 다시 볼 곳, 미니 선생님 모드. The settings area carries marunn00's 공부 리듬
 * section (components/connect/StudyProfileSection.tsx) so one study pet shows both people's work.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteStudyData,
  formatApiError,
  getStudyState,
  studyReflection,
  studyResolveReview,
  studySeenStage,
  studyTeach,
  studyTenMinute,
  studyTimerFinish,
  studyTimerStart,
  type StudyEvaluationDto,
  type StudyReadyStateDto,
  type StudySourceDto,
  type StudyStateDto,
  type StudyTeachResultDto,
} from "@/lib/apiClient";
import type { PetSummary } from "@/lib/pets";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { PixelIcon } from "@/components/shell/PixelIcon";
import { josa } from "@/components/shell/josa";
import { LoadingLine, Skeleton } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { StudyProfileSection } from "@/components/connect/StudyProfileSection";
import { JudgeBadge } from "./JudgeBadge";
import { StudySetup } from "./StudySetup";
import { StudyTeacher } from "./StudyTeacher";
import { MODE_LABEL, NEED_TEXT, STAGE_NAMES, STAGE_ROMAN, moodToAnim, newKey, type StudyMood } from "./studyModel";
import styles from "./studySheet.module.css";

export function StudySheet({ open, petId, onClose }: { open: boolean; petId: number | null; onClose: () => void }) {
  const { nickname, pets, refresh } = useSession();
  const toast = useToast();
  const pet = pets.find((p) => p.id === petId) ?? pets.find((p) => p.category === "study") ?? null;
  const [state, setState] = useState<StudyStateDto | null>(null);
  const resolvedPetId = pet?.id ?? null;
  const isStudy = pet?.category === "study";

  const load = useCallback(async () => {
    if (!nickname || !resolvedPetId || !isStudy) return;
    try {
      setState((await getStudyState(nickname, resolvedPetId)).state);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  }, [nickname, resolvedPetId, isStudy, toast]);

  useEffect(() => {
    if (!open) return;
    setState(null);
    void load();
  }, [open, load]);

  const body = () => {
    if (!pet || !isStudy) {
      return (
        <div className={styles.card}>
          <p className={styles.mutedNote}>공부 펫을 데려오면 오늘 분량과 공부 인정을 한곳에서 볼 수 있어요.</p>
        </div>
      );
    }
    if (!state || !nickname) {
      return (
        <div className={styles.sheet}>
          <LoadingLine text="오늘 분량을 불러오는 중이에요" />
          <Skeleton height={120} radius={22} />
          <Skeleton height={200} radius={22} />
        </div>
      );
    }
    if (state.needsSetup) {
      return (
        <StudySetup
          nickname={nickname}
          pet={pet}
          onDone={(s) => {
            setState(s);
            void refresh();
          }}
        />
      );
    }
    return (
      <StudyHome
        nickname={nickname}
        pet={pet}
        state={state}
        setState={setState}
        refresh={async () => {
          await load();
          await refresh();
        }}
        onDeleted={() => {
          setState(null);
          void load();
          void refresh();
        }}
      />
    );
  };

  const title = pet ? `${pet.name}의 공부` : "공부";
  return (
    <BottomSheet open={open} onClose={onClose} snaps={[0.92]} title={title} ariaLabel={title}>
      {body()}
    </BottomSheet>
  );
}

function StudyHome({
  nickname,
  pet,
  state,
  setState,
  refresh,
  onDeleted,
}: {
  nickname: string;
  pet: PetSummary;
  state: StudyReadyStateDto;
  setState: (s: StudyStateDto) => void;
  refresh: () => Promise<void>;
  onDeleted: () => void;
}) {
  const toast = useToast();
  const sheets = useSheets();
  const { pet: info, today, stats, next } = state;
  const [mood, setMood] = useState<StudyMood>(info.sleeping ? "sleep" : "idle");
  const [bubble, setBubble] = useState<{ text: string; source?: StudySourceDto } | null>(null);
  const [teacherOpen, setTeacherOpen] = useState(false);
  const done = today.status === "recognized";

  useEffect(() => {
    if (!bubble) setMood(done ? "happy" : info.sleeping ? "sleep" : "idle");
  }, [done, info.sleeping, bubble]);

  const show = useCallback((text: string, m: StudyMood, source?: StudySourceDto) => {
    setBubble({ text, source });
    setMood(m);
  }, []);

  const onEvaluation = async (ev: StudyEvaluationDto, reply?: string, source?: StudySourceDto) => {
    if (ev.recognized && ev.awarded.length > 0) {
      const parts = ["돌아온 횟수 +1", "달성 점수 +1"];
      if (ev.awarded.includes("weekly")) parts.push("주간 목표 달성 +5");
      if (ev.awarded.includes("milestone")) parts.push("마일스톤 완료 +20");
      show(`${reply ? `${reply} ` : ""}오늘 공부 인정! ${parts.join(" · ")}`, "celebrate", source);
    }
    await refresh();
  };

  const tenMinute = async () => {
    try {
      setState((await studyTenMinute(nickname, pet.id, today.id)).state);
      show("좋아, 오늘은 10분만 하자. 이것도 돌아온 날이야.", "comforting");
    } catch (e) {
      toast.show(formatApiError(e), "error");
    }
  };

  const ackStage = async () => {
    try {
      await studySeenStage(nickname, pet.id);
      await refresh();
    } catch (e) {
      toast.show(formatApiError(e), "error");
    }
  };

  const resolveReview = async (id: number) => {
    try {
      setState((await studyResolveReview(nickname, pet.id, id)).state);
    } catch (e) {
      toast.show(formatApiError(e), "error");
    }
  };

  const wipe = async () => {
    const answer = await sheets.confirm({
      title: "공부 기록을 지울까요?",
      body: "커리큘럼, 오늘 분량, 성장 원장이 모두 지워지고 처음 설정부터 다시 해요.",
      confirmLabel: "지우기",
      cancelLabel: "취소",
      tone: "danger",
    });
    if (answer !== "confirm") return;
    try {
      await deleteStudyData(nickname, pet.id);
      onDeleted();
    } catch (e) {
      toast.show(formatApiError(e), "error");
    }
  };

  const stage = info.stage;
  const activeUnits = state.units.filter((u) => !u.skipped);

  return (
    <div className={styles.sheet}>
      {info.stageUp ? (
        <div className={styles.banner} role="status">
          <PetAvatar genome={pet.genome} wearables={pet.wearables} formStage={stage} category="study" size={56} state="happy" animate />
          <div className={styles.diag}>
            <p>
              <strong>{pet.name}</strong>
              {josa(pet.name, "이/가").slice(pet.name.length)} <strong>{info.stageName}</strong>
              {josa(info.stageName, "으로/로").slice(info.stageName.length)} 자랐어! 돌아온 횟수와 이룬 목표가 둘 다 쌓였어.
            </p>
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" style={{ alignSelf: "flex-start" }} onClick={() => void ackStage()}>
              고마워
            </button>
          </div>
        </div>
      ) : null}

      <section className={styles.card} aria-labelledby="study-pet-name">
        <div className={styles.petRow}>
          <PetAvatar genome={pet.genome} wearables={pet.wearables} formStage={stage} category="study" size={88} state={moodToAnim(mood)} animate alt={pet.name} />
          <div>
            <h3 id="study-pet-name" className={styles.petName}>
              {pet.name}
              <span className={styles.stageTag}>
                형태 {STAGE_ROMAN[stage]} · {info.stageName}
              </span>
            </h3>
            <p className={styles.mutedNote}>{info.subject} 공부 펫</p>
            <div className={styles.speech} aria-live="polite">
              <p>{bubble?.text ?? state.greeting}</p>
              {bubble?.source ? <JudgeBadge source={bubble.source} /> : null}
            </div>
          </div>
        </div>
      </section>

      <section className={`${styles.card} ${styles.cardLamp}`} aria-labelledby="study-today">
        <div className={styles.cardHeader}>
          <h3 id="study-today" className={styles.title}>
            {MODE_LABEL[today.mode]}
          </h3>
          <div className={styles.tags}>
            <span className={`${styles.tag} ${styles.tagLamp}`}>{today.minutes}분</span>
            {!today.studyDay ? <span className={`${styles.tag} ${styles.tagSoft}`}>쉬는 요일 · 해도 돼</span> : null}
            {done ? (
              <span className={`${styles.tag} ${styles.tagOk}`}>
                <PixelIcon name="check" size={12} /> 인정됨
              </span>
            ) : null}
          </div>
        </div>
        <p className={styles.todayText}>{today.text}</p>
        <EvidenceChecklist state={state} />
        {!done && today.status === "later" ? <p className={styles.mutedNote}>오늘은 여기까지. 내일 이어서 하자. 깎이는 건 없어.</p> : null}
        {!done && today.status === "open" ? (
          <>
            <Timer nickname={nickname} petId={pet.id} state={state} onDone={(ev) => void onEvaluation(ev)} onMood={show} />
            <Evidence
              nickname={nickname}
              petId={pet.id}
              state={state}
              onResult={(r) => {
                if (r.reply) show(r.reply, (r.emotion as StudyMood) ?? "happy", r.source);
                void onEvaluation(r.evaluation, r.reply, r.source);
              }}
              onMood={show}
            />
            {today.mode === "normal" ? (
              <button type="button" className="rs-btn rs-btn--ghost" onClick={() => void tenMinute()}>
                오늘은 바빠 · 10분 모드로 줄이기
              </button>
            ) : null}
          </>
        ) : null}
      </section>

      {teacherOpen && state.teacher ? (
        <StudyTeacher
          nickname={nickname}
          pet={pet}
          stage={stage}
          sessionId={state.teacher.id}
          onClose={() => {
            setTeacherOpen(false);
            void refresh();
          }}
        />
      ) : state.teacher ? (
        <section className={`${styles.card} ${styles.cardLamp}`} aria-labelledby="study-teacher-call">
          <div className={styles.cardHeader}>
            <h3 id="study-teacher-call" className={styles.title}>
              <PixelIcon name="lightbulb" size={16} /> 미니 선생님 모드가 열렸어
            </h3>
          </div>
          <p className={styles.mutedNote}>
            마일스톤 {state.teacher.milestone}을(를) 마쳤어! 이번엔 네가 선생님이야. 한 문제만 가르쳐 줄래?
          </p>
          <button type="button" className="rs-btn rs-btn--primary" onClick={() => setTeacherOpen(true)}>
            선생님 되기
          </button>
        </section>
      ) : null}

      <section className={styles.card} aria-labelledby="study-growth">
        <h3 id="study-growth" className={styles.title}>
          자라는 정도
        </h3>
        <div className={styles.stageLadder} aria-label="성장 단계">
          {[1, 2, 3].map((s) => (
            <div key={s} className={`${styles.stageStep} ${s === stage ? styles.stageNow : ""}`} aria-current={s === stage ? "step" : undefined}>
              <strong>{STAGE_NAMES[s]}</strong>
              <span>형태 {STAGE_ROMAN[s]}</span>
            </div>
          ))}
        </div>
        <Bar label="돌아온 횟수" value={stats.returns} max={next?.returns ?? stats.returns} unit="회" />
        <Bar label="목표 달성 점수" value={stats.points} max={next?.points ?? stats.points} unit="점" />
        <Bar label="마일스톤" value={stats.milestonesDone} max={next?.milestones ?? stats.milestonesTotal} unit="개" />
        <p className={styles.mutedNote}>
          {next ? `${STAGE_NAMES[next.stage]}까지: 세 막대가 모두 차야 자라요. 연속 일수는 세지 않아요.` : "가장 큰 형태까지 자랐어요!"}
        </p>
      </section>

      {state.reviews.length > 0 ? (
        <section className={styles.card} aria-labelledby="study-review">
          <h3 id="study-review" className={styles.title}>
            다시 볼 곳
          </h3>
          <ul className={styles.plainList}>
            {state.reviews.map((r) => (
              <li key={r.id} className={styles.reviewItem}>
                <span>{r.concept}</span>
                <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => void resolveReview(r.id)}>
                  다시 봤어
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <details className={styles.card}>
        <summary>
          <span className={styles.title}>
            <PixelIcon name="book" size={16} /> 커리큘럼
          </span>
          <span className={styles.eyebrow}>
            {activeUnits.filter((u) => u.done).length} / {activeUnits.length}단원
          </span>
        </summary>
        <p className={styles.mutedNote}>목표: {state.goals.map((x) => `${x.title}(${x.targetLevel})`).join(", ")}</p>
        <ol className={styles.units}>
          {activeUnits.map((u) => (
            <li key={u.id} className={`${styles.unit} ${u.done ? styles.unitDone : u.id === today.unitId ? styles.unitCurrent : ""}`}>
              <span className={styles.unitTitle}>
                {u.done ? "✓ " : u.id === today.unitId ? "▶ " : ""}
                {u.title}
              </span>
              <span className={styles.unitMeta}>
                마일스톤 {u.milestone} · {u.sessionsDone}/{u.sessionsNeeded}회
              </span>
            </li>
          ))}
        </ol>
      </details>

      <details className={styles.card}>
        <summary>
          <span className={styles.title}>
            <PixelIcon name="clock" size={16} /> 공부 리듬 · 설정
          </span>
          <span className={styles.eyebrow}>시험일 · 집중 블록</span>
        </summary>
        {/* marunn00's study rhythm (petMemory "study_profile"), shown in the chat prompt too */}
        <StudyProfileSection nickname={nickname} petId={pet.id} />
        <p className={styles.mutedNote}>
          판단은 이 기기 모델(Raon → Ollama)이 하고, 꺼져 있으면 규칙 템플릿이 해요. 규칙 버전 {state.rulesVersion}.
        </p>
        <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" style={{ alignSelf: "flex-start" }} onClick={() => void wipe()}>
          공부 기록 지우기
        </button>
      </details>
    </div>
  );
}

function EvidenceChecklist({ state }: { state: StudyReadyStateDto }) {
  const { today, evidence } = state;
  const contentOnly = today.mode !== "normal";
  const content = evidence.content || evidence.reflection;
  return (
    <ul className={styles.checklist} aria-label="인정 조건">
      {!contentOnly ? (
        <li className={evidence.time ? styles.ok : ""}>
          <span className={styles.checkBox}>{evidence.time ? <PixelIcon name="check" size={12} /> : null}</span>
          시간 증거 (타이머)
        </li>
      ) : null}
      <li className={content ? styles.ok : ""}>
        <span className={styles.checkBox}>{content ? <PixelIcon name="check" size={12} /> : null}</span>
        내용 증거 (펫에게 가르치기)
      </li>
    </ul>
  );
}

function Bar({ label, value, max, unit }: { label: string; value: number; max: number; unit: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 100;
  return (
    <div className={styles.bar}>
      <div className={styles.barLabel}>
        <span>{label}</span>
        <span>
          {value} / {max}
          {unit}
        </span>
      </div>
      <div className={styles.barTrack} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
        <div className={styles.barFill} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ---------- 함께 공부 타이머 ----------

function Timer({
  nickname,
  petId,
  state,
  onDone,
  onMood,
}: {
  nickname: string;
  petId: number;
  state: StudyReadyStateDto;
  onDone: (e: StudyEvaluationDto) => void;
  onMood: (t: string, m: StudyMood) => void;
}) {
  const { today, evidence } = state;
  const toast = useToast();
  const [minutes, setMinutes] = useState(today.minutes);
  const [session, setSession] = useState<{ id: number; started: number; planned: number } | null>(null);
  const [tick, setTick] = useState(() => Date.now());
  const away = useRef<{ since: number | null; segments: number[] }>({ since: null, segments: [] });
  const [awayNote, setAwayNote] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    const t = setInterval(() => setTick(Date.now()), 1000);
    const onVis = () => {
      if (document.hidden) away.current.since = Date.now();
      else if (away.current.since) {
        const sec = Math.round((Date.now() - away.current.since) / 1000);
        away.current.segments.push(sec);
        away.current.since = null;
        if (sec > 300) {
          setAwayNote(`${Math.round(sec / 60)}분 동안 다른 곳에 있었어. 그 시간은 공부 시간에서 뺄게.`);
          onMood("어? 다시 왔구나. 이어서 하자.", "curious");
        }
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [session, onMood]);

  if (evidence.time || today.mode !== "normal") return null;

  const start = async () => {
    try {
      const r = await studyTimerStart(nickname, petId, today.id, minutes);
      away.current = { since: null, segments: [] };
      setAwayNote(null);
      setSession({ id: r.sessionId, started: Date.now(), planned: minutes });
      onMood("나도 옆에서 같이 공부할게.", "thinking");
    } catch (e) {
      toast.show(formatApiError(e), "error");
    }
  };

  const finish = async () => {
    if (!session) return;
    try {
      const r = await studyTimerFinish(nickname, petId, session.id, away.current.segments, newKey());
      setSession(null);
      if (r.valid) onMood(NEED_TEXT.content, "curious");
      else onMood(`${Math.round(r.effectiveSeconds / 60)}분 했어. 조금만 더 채우면 시간 증거가 돼. 다시 켜 볼까?`, "comforting");
      onDone(r.evaluation);
    } catch (e) {
      toast.show(formatApiError(e), "error");
    }
  };

  const left = session ? Math.max(0, session.planned * 60 - Math.round((tick - session.started) / 1000)) : 0;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  if (!session) {
    return (
      <div className={styles.diag}>
        <div className={styles.chips} role="group" aria-label="타이머 시간">
          {[...new Set([today.minutes, 25, 50])].map((m) => (
            <button key={m} type="button" className={`${styles.chip} ${minutes === m ? styles.chipOn : ""}`} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>
              {m}분
            </button>
          ))}
          <label className={styles.chip} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span className={styles.visuallyHidden}>직접 정하기 (분)</span>
            <input
              type="number"
              min={5}
              max={120}
              value={minutes}
              style={{ width: 44, border: 0, background: "transparent", font: "inherit", color: "inherit" }}
              onChange={(e) => setMinutes(Math.max(5, Math.min(120, Number(e.target.value) || 5)))}
            />
            분
          </label>
        </div>
        <button type="button" className="rs-btn rs-btn--primary" onClick={() => void start()}>
          <PixelIcon name="hourglass" size={16} /> 함께 공부 시작
        </button>
      </div>
    );
  }
  return (
    <div className={styles.timerRun}>
      <p className={styles.timerClock} aria-live="off">
        {mm}:{ss}
      </p>
      <p className={styles.mutedNote}>앱을 5분 넘게 벗어나면 그 시간은 빼고 세요.</p>
      {awayNote ? <p className={styles.hint}>{awayNote}</p> : null}
      <button type="button" className="rs-btn rs-btn--primary" onClick={() => void finish()}>
        {left === 0 ? "다 했어!" : "여기까지 할게"}
      </button>
    </div>
  );
}

// ---------- 내용 증거 ----------

function Evidence({
  nickname,
  petId,
  state,
  onResult,
  onMood,
}: {
  nickname: string;
  petId: number;
  state: StudyReadyStateDto;
  onResult: (r: StudyTeachResultDto) => void;
  onMood: (t: string, m: StudyMood, s?: StudySourceDto) => void;
}) {
  const { today, evidence } = state;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const keyRef = useRef(newKey());

  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo);
  }, [photo]);

  if (evidence.content) return null;
  const habit = state.goals[0]?.kind === "habit" && today.mode === "normal";

  const submit = async () => {
    setBusy(true);
    setErr(null);
    onMood("음… 생각하는 중이야.", "thinking");
    try {
      if (habit) {
        const r = await studyReflection(nickname, petId, today.id, text.trim(), keyRef.current);
        keyRef.current = newKey();
        onResult({
          duplicate: false,
          evaluation: r.evaluation,
          verdict: r.accepted ? "recognized" : "retry",
          reply: r.accepted ? "돌아봐 줘서 고마워!" : "한 줄만 조금 더 써 줄래?",
          emotion: r.accepted ? "happy" : "curious",
        });
        if (r.accepted) setText("");
      } else {
        const r = await studyTeach(nickname, petId, today.id, text.trim(), keyRef.current);
        keyRef.current = newKey();
        onResult(r);
        if (r.verdict !== "retry") setText("");
      }
    } catch (e) {
      setErr(formatApiError(e) || "보내지 못했어요. 다시 해 볼까요?");
      onMood("잠깐 문제가 생겼어. 다시 보내 줄래?", "comforting");
    } finally {
      setBusy(false);
    }
  };

  const onPhoto = (f: File | undefined) => {
    if (!f) return;
    // 사진은 이 브라우저 안에서만 미리 보고, 어디에도 보내지 않는다
    setPhoto(URL.createObjectURL(f));
    onMood("사진은 이 기기 밖으로 보내지 않아. 지금은 사진 속 글자를 읽을 기기 모델이 없어서, 오늘 배운 걸 한 줄로 알려 줄래?", "curious");
  };

  return (
    <div className={styles.diag}>
      <label className={styles.fieldLabel}>
        {habit ? "오늘 공부 한 줄 돌아보기" : `펫에게 가르치기 · 오늘 배운 ${josa(today.concept ?? "것", "을/를")} 네 말로 한두 문장`}
        <textarea
          className={styles.input}
          rows={3}
          maxLength={habit ? 200 : 400}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={habit ? "예: 오늘은 집중이 잘 됐다" : `예: ${today.concept ?? "오늘 배운 것"}은(는) …라는 뜻이야. 예를 들면 …`}
        />
      </label>
      <div className={styles.actions}>
        <button type="button" className="rs-btn rs-btn--primary" disabled={busy || !text.trim()} onClick={() => void submit()}>
          {busy ? "펫이 듣는 중…" : "펫에게 말하기"}
        </button>
        {!habit ? (
          <label className="rs-btn rs-btn--ghost">
            <PixelIcon name="camera" size={16} /> 필기 사진
            <input type="file" accept="image/*" capture="environment" className={styles.visuallyHidden} onChange={(e) => onPhoto(e.target.files?.[0])} />
          </label>
        ) : null}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photo ? <img className={styles.photoPreview} src={photo} alt="방금 고른 필기 사진 (이 기기에서만 보임)" /> : null}
      {today.teachAttempts === 1 ? <p className={styles.hint}>한 번만 더 말해 주면 돼. 범위 안이면 조금 틀려도 인정이야.</p> : null}
      {err ? (
        <p className={styles.errorNote} role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}
