"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "@/components/shell/Toast";
import {
  addClassBlock,
  deleteClassBlock,
  formatApiError,
  listClassBlocks,
  parseTimetableFile,
  saveClassBlocks,
  type ClassBlockDto,
  type ClassBlockInput,
  type TimetableParseResult,
} from "@/lib/apiClient";

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

function toMin(v: string): number {
  const [h, m] = v.split(":").map(Number);
  return h * 60 + m;
}

function blockLine(b: ClassBlockInput): string {
  return `${DAYS[b.weekday]} ${hhmm(b.startMin)}~${hhmm(b.endMin)} ${b.subject}${b.location ? ` (${b.location})` : ""}`;
}

export function TimetableSection({
  nickname,
  refreshKey = 0,
  onChanged,
}: {
  nickname: string;
  refreshKey?: number;
  onChanged?: () => void | Promise<void>;
}) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [blocks, setBlocks] = useState<ClassBlockDto[] | null>(null);
  const [preview, setPreview] = useState<TimetableParseResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [weekday, setWeekday] = useState(1);
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("10:30");
  const [subject, setSubject] = useState("");
  const [location, setLocation] = useState("");
  const [showAdd, setShowAdd] = useState(false);

  const load = useCallback(async () => {
    try {
      setBlocks((await listClassBlocks(nickname)).blocks);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  }, [nickname, toast]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    try {
      const message = await fn();
      if (message) toast.show(message, "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const onFile = (file: File | undefined) =>
    file &&
    run(async () => {
      const res = await parseTimetableFile(nickname, file);
      setPreview(res);
      if (res.needsManualEntry) return "이미지에서 시간표를 읽지 못했어요. 아래에서 직접 입력해 주세요";
    });

  const confirm = () =>
    run(async () => {
      if (!preview) return;
      const res = await saveClassBlocks(nickname, preview.blocks, preview.source);
      setBlocks(res.blocks);
      setPreview(null);
      await onChanged?.();
      return `수업 ${res.blocks.length}개를 저장했어요`;
    });

  const add = () =>
    run(async () => {
      await addClassBlock(nickname, { weekday, startMin: toMin(start), endMin: toMin(end), subject, location: location.trim() || null });
      setSubject("");
      setLocation("");
      await load();
      await onChanged?.();
    });

  const remove = (id: number) =>
    run(async () => {
      await deleteClassBlock(nickname, id);
      await load();
    });

  const sorted = (blocks ?? []).slice().sort((a, b) => DAY_ORDER.indexOf(a.weekday) - DAY_ORDER.indexOf(b.weekday) || a.startMin - b.startMin);

  return (
    <section className="rs-card rs-connect__sec" aria-label="시간표">
      <h2>시간표</h2>
      <p className="rs-help">수업 시간은 회의 후보와 시작 시간 추천에서 ‘바쁜 시간’으로만 쓰여요. 과목명은 친구에게 보이지 않아요</p>
      <input ref={fileRef} type="file" accept=".ics,.txt,.csv,text/calendar,text/plain,image/png,image/jpeg,image/webp" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
      <div className="rs-connect__files">
        <button type="button" className="rs-btn rs-btn--soft" disabled={busy} onClick={() => fileRef.current?.click()}>
          시간표 올리기
        </button>
      </div>
      <p className="rs-help">.ics(매주 반복 일정), .txt/.csv(“월 09:00~10:30 자료구조 (공학관 301)” 형식), 이미지를 올릴 수 있어요</p>

      {preview ? (
        <div className="rs-card rs-card--soft rs-connect__sec" aria-label="시간표 확인">
          <h3>이렇게 읽었어요. 맞나요?</h3>
          {preview.blocks.length > 0 ? (
            <ul className="rs-connect__feeds">
              {preview.blocks.map((b, i) => (
                <li key={i}>
                  <span>{blockLine(b)}</span>
                  <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => setPreview({ ...preview, blocks: preview.blocks.filter((_, j) => j !== i) })}>
                    빼기
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rs-help">읽은 수업이 없어요</p>
          )}
          {preview.rejected.length > 0 ? <p className="rs-help">읽지 못한 줄 {preview.rejected.length}개: {preview.rejected.slice(0, 3).join(" / ")}</p> : null}
          <p className="rs-help">저장하면 펫이 수업 시간을 회의와 시작 시간 추천에서 빼 주고, 과목마다 교수님 연락처를 자동으로 연결해요. 지금 등록된 시간표는 이 내용으로 바뀌어요</p>
          <div className="rs-connect__files">
            <button type="button" className="rs-btn rs-btn--primary" disabled={busy || preview.blocks.length === 0} onClick={confirm}>
              이대로 저장
            </button>
            <button type="button" className="rs-btn rs-btn--soft" disabled={busy} onClick={() => setPreview(null)}>
              취소
            </button>
          </div>
        </div>
      ) : null}

      {blocks === null ? null : sorted.length === 0 ? (
        <p className="rs-help">등록된 수업이 아직 없어요</p>
      ) : (
        <ul className="rs-connect__feeds">
          {sorted.map((b) => (
            <li key={b.id}>
              <span>{blockLine(b)}</span>
              <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" disabled={busy} aria-label={`${b.subject} 지우기`} onClick={() => remove(b.id)}>
                지우기
              </button>
            </li>
          ))}
        </ul>
      )}

      <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" aria-expanded={showAdd} onClick={() => setShowAdd((v) => !v)}>
        {showAdd ? "직접 추가 접기" : "직접 추가"}
      </button>
      {showAdd ? (
      <div className="rs-field">
        <div className="rs-chips rs-chips--wrap">
          {DAY_ORDER.map((d) => (
            <button key={d} type="button" className={`rs-chip${weekday === d ? " is-on" : ""}`} aria-pressed={weekday === d} onClick={() => setWeekday(d)}>
              {DAYS[d]}
            </button>
          ))}
        </div>
        <div className="rs-connect__files">
          <input className="rs-input" type="time" aria-label="시작 시각" value={start} onChange={(e) => setStart(e.target.value)} />
          <input className="rs-input" type="time" aria-label="종료 시각" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
        <input className="rs-input" placeholder="과목명" aria-label="과목명" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <input className="rs-input" placeholder="강의실 (선택)" aria-label="강의실" value={location} onChange={(e) => setLocation(e.target.value)} />
        <button type="button" className="rs-btn rs-btn--primary" disabled={busy || !subject.trim() || !start || !end} onClick={add}>
          수업 추가
        </button>
      </div>
      ) : null}
    </section>
  );
}
