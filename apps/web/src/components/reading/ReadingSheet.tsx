// Ported from Anita909’s ReSpec reading pet (Anita909/Projects@4d9f44f). See docs/team/anita909/.
"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  addReadingQuizText,
  answerReadingQuiz,
  formatApiError,
  getReadingToday,
  postReadingLog,
  saveReadingBook,
  saveReadingReminder,
  shelveReadingBook,
  type ReadingLogDto,
  type ReadingTodayDto,
} from "@/lib/apiClient";
import { spineColor } from "@/lib/reading/model";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Skeleton } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { prepareMealPhoto } from "@/components/meal/mealModel";
import { isBookCategory } from "@/components/home/homeModel";
import { currentPushState, enablePush } from "@/lib/pwa/push";
import styles from "./readingSheet.module.css";

type Method = "summary" | "photo" | "manual";

const METHOD_LABEL: Record<Method, string> = {
  photo: "사진 인증",
  summary: "감상 요약",
  manual: "완료만",
};

/** 이름 뒤 주격 조사: 책콩 → "책콩이", 토토 → "토토가" */
function nameGa(name: string): string {
  const c = name.charCodeAt(name.length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? `${name}이` : `${name}가`;
}

function addDays(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00+09:00`);
  d.setUTCDate(d.getUTCDate() + days);
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
}

/**
 * 책장 (기획 1.2 책장 채우기): 다 읽은 책은 "책장에 꽂기"를 눌러 직접 꽂고, 꽂은 순서대로 쌓인다.
 * 읽는 중인 책은 진행률만큼 채워진 채 기대어 있다.
 */
export function Bookshelf({
  today,
  onShelve,
  busy,
  newId,
}: {
  today: ReadingTodayDto;
  onShelve?: (bookId: number) => void;
  busy?: boolean;
  newId?: number | null;
}) {
  const slots = Math.max(8, today.shelf.length + 2);
  return (
    <section className={styles.shelfCard} aria-label="책장">
      <div className={styles.shelfHead}>
        <strong>책장</strong>
        <span>완독 {today.shelf.length}권</span>
      </div>
      {today.pending.map((b) => (
        <div key={b.id} className={styles.pending}>
          <span className={styles.cover} style={{ background: spineColor(b.title) }}>
            {b.title.slice(0, 1)}
          </span>
          <span className={styles.pendingText}>
            <strong>{b.title}</strong>
            <small>다 읽었어요! 책장 빈칸에 꽂아 주세요.</small>
          </span>
          {onShelve ? (
            <button type="button" className="rs-btn rs-btn--primary rs-btn--sm" disabled={busy} onClick={() => onShelve(b.id)}>
              책장에 꽂기
            </button>
          ) : null}
        </div>
      ))}
      <div className={styles.shelf}>
        {today.shelf.map((b, i) => (
          <span
            key={b.id}
            className={`${styles.spine} ${b.id === newId ? styles.spineNew : ""}`}
            style={{ background: spineColor(b.title), height: `${70 + ((b.totalPages + i * 7) % 4) * 8}%` }}
            title={`${b.title} (${b.totalPages}쪽)`}
          >
            <em>{b.title}</em>
          </span>
        ))}
        {today.book ? (
          <span className={`${styles.spine} ${styles.spineReading}`} title={`${today.book.title} 읽는 중`}>
            <i style={{ height: `${today.book.percent}%` }} />
            <em>{today.book.title}</em>
          </span>
        ) : null}
        {today.pending.length ? <span className={styles.slotGlow} aria-hidden="true" /> : null}
        {Array.from({ length: Math.max(0, slots - today.shelf.length - (today.book ? 1 : 0)) }).map((_, i) => (
          <span key={`e${i}`} className={styles.spineEmpty} />
        ))}
      </div>
      <div className={styles.shelfBoard} />
    </section>
  );
}

function BookSetup({
  today,
  busy,
  onSave,
  onCancel,
}: {
  today: ReadingTodayDto;
  busy: boolean;
  onSave: (b: { title: string; totalPages: number; currentPage?: number; targetDate: string; reminderTime: string }) => void;
  onCancel?: () => void;
}) {
  const b = today.book;
  const [title, setTitle] = useState(b?.title ?? "");
  const [total, setTotal] = useState(b ? String(b.totalPages) : "");
  const [current, setCurrent] = useState("");
  const [target, setTarget] = useState(b?.targetDate ?? addDays(today.date, 13));
  const [reminder, setReminder] = useState(b?.reminderTime ?? "21:00");
  const valid = title.trim().length > 0 && Number(total) > (b?.currentPage ?? Number(current))
    && Number(total) <= 5000 && target >= today.date && !!reminder;
  return (
    <section className={styles.card}>
      <h3 className={styles.cardTitle}>{b ? "책 정보 고치기" : "어떤 책을 읽을까?"}</h3>
      <label className={styles.field}>
        <span>책 제목</span>
        <input className="rs-input" value={title} maxLength={60} placeholder="예: 어린 왕자" onChange={(e) => setTitle(e.target.value)} />
      </label>
      <div className={styles.row2}>
        <label className={styles.field}>
          <span>전체 쪽수</span>
          <input className="rs-input" inputMode="numeric" value={total} placeholder="예: 160" onChange={(e) => setTotal(e.target.value.replace(/\D/g, ""))} />
        </label>
        {!b ? (
          <label className={styles.field}>
            <span>이미 읽은 쪽 (선택)</span>
            <input className="rs-input" inputMode="numeric" value={current} placeholder="0" onChange={(e) => setCurrent(e.target.value.replace(/\D/g, ""))} />
          </label>
        ) : null}
      </div>
      <div className={styles.row2}>
        <label className={styles.field}>
          <span>다 읽을 날</span>
          <input className="rs-input" type="date" value={target} min={today.date} onChange={(e) => setTarget(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span>독서 알림</span>
          <input className="rs-input" type="time" value={reminder} onChange={(e) => setReminder(e.target.value)} />
        </label>
      </div>
      <div className={styles.actions}>
        {onCancel ? (
          <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={onCancel}>
            취소
          </button>
        ) : null}
        <button
          type="button"
          className="rs-btn rs-btn--primary rs-btn--sm"
          disabled={!valid || busy}
          onClick={() =>
            onSave({
              title: title.trim(),
              totalPages: Number(total),
              currentPage: current ? Number(current) : undefined,
              targetDate: target,
              reminderTime: reminder,
            })
          }
        >
          {b ? "저장" : "이 책으로 시작"}
        </button>
      </div>
    </section>
  );
}

/** 독서 알림: 정한 시각에 오늘 분량을 펫이 먼저 알려 준다 (펫 소식 + 휴대폰 푸시). */
function ReminderCard({
  book,
  petName,
  busy,
  onSave,
}: {
  book: NonNullable<ReadingTodayDto["book"]>;
  petName: string;
  busy: boolean;
  onSave: (r: { on: boolean; time: string }) => void;
}) {
  const { nickname } = useSession();
  const toast = useToast();
  const [time, setTime] = useState(book.reminderTime);
  const [push, setPush] = useState<"on" | "off" | "denied" | "unsupported">("off");
  useEffect(() => {
    setTime(book.reminderTime);
  }, [book.reminderTime]);
  useEffect(() => {
    void currentPushState().then(setPush);
  }, []);
  const turnOnPush = async () => {
    if (!nickname) return;
    const r = await enablePush(nickname);
    if (r === "subscribed") {
      setPush("on");
      toast.show("휴대폰 알림을 켰어요", "success");
    } else {
      toast.show(r === "denied" ? "브라우저에서 알림이 막혀 있어요" : "이 기기에서는 펫 소식으로만 알려 줄게요", "default");
    }
  };
  return (
    <section className={styles.card} aria-label="독서 알림">
      <div className={styles.remindHead}>
        <span className={styles.bell} aria-hidden>
          <svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1Z" /></svg>
        </span>
        <div className={styles.bookInfo}>
          <strong>독서 알림</strong>
          <span>{book.reminderOn ? `매일 ${book.reminderTime}, 아직 안 읽었으면 ${nameGa(petName)} 알려 줘요` : "꺼져 있어요"}</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={book.reminderOn}
          aria-label="독서 알림 켜기"
          className={`${styles.switch} ${book.reminderOn ? styles.switchOn : ""}`}
          disabled={busy}
          onClick={() => onSave({ on: !book.reminderOn, time })}
        >
          <i />
        </button>
      </div>
      {book.reminderOn ? (
        <div className={styles.remindRow}>
          <input className="rs-input" type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="알림 시각" />
          <button
            type="button"
            className="rs-btn rs-btn--ghost rs-btn--sm"
            disabled={busy || time === book.reminderTime || !time}
            onClick={() => onSave({ on: true, time })}
          >
            시간 저장
          </button>
          {push === "on" ? (
            <span className={styles.pushOn}>휴대폰 알림 켜짐</span>
          ) : push === "unsupported" ? null : (
            <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => void turnOnPush()}>
              휴대폰 알림도 받기
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** 사진으로 인증한 날들. */
function PhotoDiary({ photos }: { photos: ReadingTodayDto["photos"] }) {
  if (!photos.length) return null;
  return (
    <section className={styles.card} aria-label="독서 사진 일기">
      <h3 className={styles.cardTitle}>독서 사진 일기</h3>
      <ul className={styles.photoGrid}>
        {photos.map((p) => (
          <li key={p.id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.photoPath} alt={`${p.date} ${p.toPage}쪽 사진`} loading="lazy" />
            <span>
              {p.date.slice(5).replace("-", "/")} · {p.toPage}쪽
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function QuizCard({
  log,
  onAnswer,
  onText,
  result,
  busy,
}: {
  log: ReadingLogDto;
  onAnswer: (i: number) => void;
  onText: (t: string) => void;
  result: { correct: boolean; reply: string; answer: string } | null;
  busy: boolean;
}) {
  const [text, setText] = useState("");
  if (!log.quiz) {
    if (log.method !== "photo") return null;
    return (
      <section className={styles.card}>
        <h3 className={styles.cardTitle}>독서 퀴즈 받기</h3>
        <p className={styles.help}>사진 속 글자를 읽지 못했어요. 오늘 읽은 쪽에서 한두 문장을 옮겨 적으면 그걸로 문제를 내요.</p>
        <textarea className={styles.textarea} rows={3} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="책에 나온 문장을 그대로 적어 주세요" />
        <div className={styles.actions}>
          <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={busy || text.trim().length < 15} onClick={() => onText(text)}>
            퀴즈 만들기
          </button>
        </div>
      </section>
    );
  }
  const done = log.quiz.tried || Boolean(result);
  return (
    <section className={`${styles.card} ${styles.quiz}`} aria-label="독서 퀴즈">
      <h3 className={styles.cardTitle}>독서 퀴즈</h3>
      <p className={styles.quizQ}>{log.quiz.question}</p>
      <div className={styles.choices}>
        {log.quiz.choices.map((c, i) => (
          <button
            key={i}
            type="button"
            className={`${styles.choice} ${result && c === result.answer ? styles.choiceRight : ""}`}
            disabled={done || busy}
            onClick={() => onAnswer(i)}
          >
            {c}
          </button>
        ))}
      </div>
      {result ? <p className={result.correct ? styles.good : styles.bad}>{result.reply}</p> : log.quiz.tried ? <p className={styles.help}>{log.quiz.solved ? "맞힌 퀴즈예요." : "이미 푼 퀴즈예요."}</p> : null}
    </section>
  );
}

export function ReadingBody({ petId }: { petId: number | null }) {
  const { nickname, pets, refresh } = useSession();
  const toast = useToast();
  const pet = pets.find((p) => p.id === petId) ?? pets.find((p) => isBookCategory(p.category)) ?? null;
  const [today, setToday] = useState<ReadingTodayDto | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [method, setMethod] = useState<Method>("photo");
  const [toPage, setToPage] = useState("");
  const [summary, setSummary] = useState("");
  const [quote, setQuote] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [bubble, setBubble] = useState<{ text: string; tone: "good" | "retry" | "plain" } | null>(null);
  const [lastLog, setLastLog] = useState<ReadingLogDto | null>(null);
  const [quizResult, setQuizResult] = useState<{ correct: boolean; reply: string; answer: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const replyRef = useRef<HTMLElement | null>(null);
  const [newSpine, setNewSpine] = useState<number | null>(null);

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => {
    if (bubble) replyRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [bubble]);

  const id = pet?.id;
  const load = useCallback(async () => {
    if (!nickname || !id) return;
    setFailed(false);
    try {
      const res = await getReadingToday(nickname, id);
      setToday(res.today);
      const last = res.today.todayLogs.find(l => l.method === "photo" && !l.quiz?.tried);
      setLastLog(last ?? null);
    } catch (err) {
      setFailed(true);
      toast.show(formatApiError(err), "error");
    }
  }, [nickname, id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!pet) return <p className={styles.help}>독서 펫이 아직 없어요.</p>;
  if (!today && failed) return <button type="button" className="rs-btn rs-btn--soft" onClick={() => void load()}>서재 다시 열기</button>;
  if (!today) {
    return (
      <div className={styles.sheet}>
        <Skeleton height={120} radius={22} />
        <Skeleton height={180} radius={22} />
      </div>
    );
  }

  const saveBook = async (b: Parameters<typeof saveReadingBook>[2]) => {
    if (!nickname) return;
    setBusy(true);
    try {
      const res = await saveReadingBook(nickname, pet.id, b);
      setToday(res.today);
      setEditing(false);
      setBubble(null);
      toast.show(`「${b.title}」 등록했어요`, "success");
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!nickname || !today.book) return;
    setBusy(true);
    setQuizResult(null);
    try {
      const page = toPage ? Number(toPage) : null;
      const prepared = method === "photo" && photo ? (await prepareMealPhoto(photo)) ?? photo : null;
      const res = await postReadingLog(
        nickname,
        pet.id,
        { method, toPage: page, summary: method === "summary" ? summary : undefined, quote: quote || undefined },
        prepared
      );
      const r = res.result;
      setToday(r.today);
      if (r.verdict === "retry") {
        setBubble({ text: r.feedback, tone: "retry" });
        return;
      }
      const finishLine = r.finished?.bonusPoints ? ` (완독 +${r.finished.bonusPoints}P)` : "";
      const rewardLine = r.reward ? ` (+${r.reward.points}P${r.reward.bonusApplied ? ", 인증 보너스" : ""})` : "";
      setBubble({ text: r.feedback + rewardLine + finishLine, tone: r.verdict === "pass" ? "good" : "plain" });
      setLastLog(r.log);
      setSummary("");
      setQuote("");
      setToPage("");
      setPhoto(null);
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const saveReminder = async (r: { on: boolean; time: string }) => {
    if (!nickname) return;
    setBusy(true);
    try {
      const res = await saveReadingReminder(nickname, pet.id, r);
      setToday(res.today);
      toast.show(r.on ? `매일 ${r.time}에 알려 줄게요` : "독서 알림을 껐어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const shelve = async (bookId: number) => {
    if (!nickname) return;
    setBusy(true);
    try {
      const res = await shelveReadingBook(nickname, pet.id, bookId);
      setToday(res.today);
      setNewSpine(bookId);
      setBubble({ text: res.reply, tone: "good" });
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const answer = async (i: number) => {
    if (!nickname || !lastLog) return;
    setBusy(true);
    try {
      const res = await answerReadingQuiz(nickname, pet.id, lastLog.id, i);
      setQuizResult(res.answer);
      setLastLog({ ...lastLog, quiz: lastLog.quiz ? { ...lastLog.quiz, tried: true, solved: res.answer.correct } : null });
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const quizText = async (t: string) => {
    if (!nickname || !lastLog) return;
    setBusy(true);
    try {
      const res = await addReadingQuizText(nickname, pet.id, lastLog.id, t);
      setLastLog(res.log);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const book = today.book;
  const taskDone = today.readToday;
  const canSubmit =
    !busy &&
    (method === "summary" ? summary.trim().length > 0 && toPage !== "" : method === "photo" ? Boolean(photo) : toPage !== "");

  return (
    <div className={styles.sheet}>
      <section className={styles.hero}>
        {/* Show the original rabbit illustration in the reading guide during the first growth stage. */}
        {pet.species === "rabbit" && pet.genome.formStage === 1
          ? <PetAvatar species="rabbit" category="book" size={72} alt="책을 든 독서 토끼" />
          : <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={72} animate />}
        <div className={styles.heroText}>
          <strong>{pet.name}</strong>
          <p className={styles.say}>
            {(today.pending.length
              ? `「${today.pending[0].title}」 다 읽었어! 아래 책장에 꽂아 줄래?`
              : !book
                ? "읽고 싶은 책 있어? 제목이랑 쪽수만 알려 주면 하루 분량을 정해 줄게."
                : taskDone
                  ? "오늘 읽은 곳에 책갈피를 꽂았어. 어떤 장면이 마음에 남았어?"
                  : `오늘은 ${book.plan.fromPage}쪽부터 ${book.plan.toPage}쪽까지 어때? 다 읽으면 어떤 내용이었는지 들려줘.`)}
          </p>
        </div>
      </section>

      {(!book && !today.pending.length) || editing ? (
        <BookSetup today={today} busy={busy} onSave={(b) => void saveBook(b)} onCancel={book ? () => setEditing(false) : undefined} />
      ) : book ? (
        <>
          <section className={styles.card} aria-label="읽는 책">
            <div className={styles.bookHead}>
              <span className={styles.cover} style={{ background: spineColor(book.title) }}>
                {book.title.slice(0, 1)}
              </span>
              <div className={styles.bookInfo}>
                <strong>{book.title}</strong>
                <span>
                  {book.currentPage} / {book.totalPages}쪽 · {book.targetDate.slice(5).replace("-", "/")}까지
                </span>
              </div>
              <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => setEditing(true)}>
                고치기
              </button>
            </div>
            <div className={styles.bar} role="progressbar" aria-label="완독까지" aria-valuenow={book.percent} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${book.percent}%` }} />
            </div>
            <div className={styles.todayLine}>
              <span className={`${styles.badge} ${styles[`badge_${book.plan.difficulty}`]}`}>{book.difficultyLabel}</span>
              <span>
                {taskDone ? `오늘 ${book.currentPage}쪽까지 읽었어요` : `오늘 ${book.plan.pagesPerDay}쪽 (${book.plan.fromPage}~${book.plan.toPage}쪽) · 남은 ${book.plan.daysLeft}일`}
              </span>
              <span className={styles.points}>{today.task?.status === "done" ? "오늘 보상 받음" : `${book.plan.points}P`}</span>
            </div>
            {today.streak > 1 ? <p className={styles.help}>{today.streak}일째 이어서 읽는 중</p> : null}
          </section>

          <ReminderCard book={book} petName={pet.name} busy={busy} onSave={(r) => void saveReminder(r)} />

          <section className={styles.card} aria-label="독서 인증">
            <h3 className={styles.cardTitle}>읽은 만큼 인증하기</h3>
            <div className={styles.tabs} role="tablist">
              {(Object.keys(METHOD_LABEL) as Method[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={method === m}
                  className={`${styles.tabBtn} ${method === m ? styles.tabBtnActive : ""}`}
                  onClick={() => setMethod(m)}
                >
                  {METHOD_LABEL[m]}
                </button>
              ))}
            </div>
            {method === "summary" ? (
              <>
                <textarea
                  className={styles.textarea}
                  rows={3}
                  maxLength={800}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="읽은 내용을 두세 문장으로 들려주세요"
                />
                <p className={styles.help}>오늘 읽은 장면과 느낀 점을 들려주세요. 첫 기록에서 감상 확인을 통과하면 보상이 50% 늘어요.</p>
              </>
            ) : method === "photo" ? (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                />
                <input ref={albumRef} type="file" accept="image/*" hidden onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
                {preview ? (
                  <div className={styles.photoPreview}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={preview} alt="인증할 페이지 사진" />
                    <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => setPhoto(null)}>
                      다시 찍기
                    </button>
                  </div>
                ) : (
                  <div className={styles.photoBtns}>
                    <button type="button" className={styles.camera} onClick={() => fileRef.current?.click()}>
                      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden><path fill="currentColor" d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3Zm3 5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9Zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z" /></svg>
                      카메라로 마지막 쪽 찍기
                    </button>
                    <button type="button" className={styles.photoPick} onClick={() => albumRef.current?.click()}>
                      앨범에서 고르기
                    </button>
                  </div>
                )}
                <p className={styles.help}>쪽 번호가 보이게 찍어 주세요. 사진은 독서 사진 일기에 저장되고, 읽어 낸 문장으로 퀴즈를 만들어요. 같은 사진은 한 번만 쓸 수 있어요.</p>
              </>
            ) : (
              <p className={styles.help}>읽은 쪽수만 남겨도 돼요. 하루 첫 기록이라면 기본 보상을 받아요.</p>
            )}
            <div className={styles.row2}>
              <label className={styles.field}>
                <span>어디까지 읽었나요{method === "photo" ? " (비우면 사진에서 찾기)" : ""}</span>
                <input
                  className="rs-input"
                  inputMode="numeric"
                  value={toPage}
                  placeholder={`${book.plan.toPage}`}
                  onChange={(e) => setToPage(e.target.value.replace(/\D/g, ""))}
                />
              </label>
            </div>
            <label className={styles.field}>
              <span>인상 깊은 문장 (선택, {nameGa(pet.name)} 기억해요)</span>
              <input className="rs-input" value={quote} maxLength={200} onChange={(e) => setQuote(e.target.value)} placeholder="마음에 남은 한 줄" />
            </label>
            <div className={styles.actions}>
              <button type="button" className="rs-btn rs-btn--primary rs-btn--block" disabled={!canSubmit} onClick={() => void submit()}>
                {busy ? "확인하는 중…" : "인증하기"}
              </button>
            </div>
          </section>

        </>
      ) : null}

      {bubble ? (
        <section ref={replyRef} className={`${styles.reply} ${styles[`reply_${bubble.tone}`]}`} aria-live="polite">
          <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={44} />
          <p>{bubble.text}</p>
        </section>
      ) : null}
      {lastLog ? <QuizCard key={lastLog.id} log={lastLog} busy={busy} result={quizResult} onAnswer={(i) => void answer(i)} onText={(t) => void quizText(t)} /> : null}

      <Bookshelf today={today} busy={busy} newId={newSpine} onShelve={(id) => void shelve(id)} />

      <PhotoDiary photos={today.photos} />

      {today.quotes.length ? (
        <section className={styles.card} aria-label="기억한 문장">
          <h3 className={styles.cardTitle}>{nameGa(pet.name)} 기억하는 문장</h3>
          <ul className={styles.quotes}>
            {today.quotes.map((q) => (
              <li key={q.id}>“{q.quote}”</li>
            ))}
          </ul>
        </section>
      ) : null}

      {today.recent.length ? (
        <section className={styles.card} aria-label="최근 기록">
          <h3 className={styles.cardTitle}>최근 기록</h3>
          <ul className={styles.logs}>
            {today.recent.map((l) => (
              <li key={l.id}>
                <span className={styles.logDate}>{l.date.slice(5).replace("-", "/")}</span>
                <span className={styles.logMain}>
                  <strong>
                    {l.fromPage}~{l.toPage}쪽 · {METHOD_LABEL[l.method]}
                    {l.verdict === "unchecked" ? " (대체 인증)" : ""}
                  </strong>
                  {l.summary ? <small>{l.summary}</small> : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

export function ReadingSheet({ open, petId, onClose }: { open: boolean; petId: number | null; onClose: () => void }) {
  return (
    <BottomSheet open={open} onClose={onClose} snaps={[0.6, 0.92]} initialSnap={0.92} title="독서" className="rs-sheet--reading">
      {open ? <ReadingBody petId={petId} /> : null}
    </BottomSheet>
  );
}
