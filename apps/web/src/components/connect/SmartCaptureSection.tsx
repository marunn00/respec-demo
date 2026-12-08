"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/shell/Toast";
import {
  captureText,
  formatApiError,
  getConnectorStatus,
  saveClassBlocks,
  type ClassBlockInput,
  type ConnectorStatusDto,
} from "@/lib/apiClient";

const DAYS = ["일", "월", "화", "수", "목", "금", "토"];

function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

function onOff(v: boolean | null): string {
  return v === null ? "" : v ? "연결됨" : "꺼져 있음";
}

export function SmartCaptureSection({
  nickname,
  petId,
  onChanged,
}: {
  nickname: string;
  petId: number | null;
  onChanged: () => void | Promise<void>;
}) {
  const toast = useToast();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ConnectorStatusDto | null>(null);
  const [pending, setPending] = useState<ClassBlockInput[] | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      setStatus((await getConnectorStatus(nickname)).status);
    } catch {
      setStatus(null);
    }
  }, [nickname]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    try {
      const message = await fn();
      if (message) toast.show(message, "success");
      await onChanged();
      await loadStatus();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const send = () =>
    run(async () => {
      if (petId === null) return;
      const { capture } = await captureText(nickname, petId, text);
      if (capture.kind === "timetable") {
        setPending(capture.blocks);
        return;
      }
      setText("");
      if (capture.kind === "feed_url") {
        if (capture.feed.lastError) {
          toast.show("주소는 저장했지만 캘린더를 불러오지 못했어요. 아래 LMS 목록에서 다시 동기화해 주세요", "error");
          return;
        }
        return `캘린더를 연결했어요. 새 마감 ${capture.sync.created}개를 찾았어요`;
      }
      return capture.drafts.length ? `마감 후보 ${capture.drafts.length}개를 아래에서 확인해 주세요` : "마감으로 보이는 문장을 찾지 못했어요";
    });

  const confirmTimetable = () =>
    run(async () => {
      if (!pending) return;
      const res = await saveClassBlocks(nickname, pending, "text");
      setPending(null);
      setText("");
      return `수업 ${res.blocks.length}개를 저장했어요`;
    });

  return (
    <section className="rs-card rs-connect__sec" aria-label="펫에게 바로 건네기">
      <h2>펫에게 바로 건네기</h2>
      <p className="rs-help">캘린더 주소, 시간표, 메일·카톡 내용을 그대로 붙여 넣으면 펫이 알아서 분류해요</p>
      <textarea
        className="rs-input rs-connect__textarea"
        placeholder="여기에 붙여 넣기"
        aria-label="펫에게 건넬 내용"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setPending(null);
        }}
      />
      <button type="button" className="rs-btn rs-btn--primary" disabled={petId === null || !text.trim() || busy} onClick={send}>
        {busy ? "읽는 중…" : "건네기"}
      </button>

      {pending ? (
        <div className="rs-card rs-card--soft rs-connect__sec" aria-label="시간표 확인">
          <h3>시간표로 읽었어요. 저장할까요?</h3>
          <ul className="rs-connect__feeds">
            {pending.map((b, i) => (
              <li key={i}>
                <span>
                  {DAYS[b.weekday]} {hhmm(b.startMin)}~{hhmm(b.endMin)} {b.subject}
                  {b.location ? ` (${b.location})` : ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="rs-help">저장하면 지금 등록된 시간표가 바뀌고, 수업 시간은 회의·시작 시간에서 빼 드려요</p>
          <div className="rs-connect__files">
            <button type="button" className="rs-btn rs-btn--primary" disabled={busy} onClick={confirmTimetable}>
              이대로 저장
            </button>
            <button type="button" className="rs-btn rs-btn--soft" disabled={busy} onClick={() => setPending(null)}>
              취소
            </button>
          </div>
        </div>
      ) : null}

      {status ? (
        <div className="rs-chips rs-chips--wrap" aria-label="연결 상태">
          <span className="rs-badge">LMS {status.lms.feedCount ? `${status.lms.feedCount}개` : "없음"}</span>
          <span className="rs-badge">캘린더 {status.calendar.active ? "구독 중" : "미구독"}</span>
          <span className="rs-badge">시간표 {status.timetable.blockCount}칸</span>
          <span className="rs-badge">날씨 {status.weather.locationSet ? status.weather.locationName : "미설정"}</span>
          {status.runtimeMode === "local" ? (
            <>
              <span className="rs-badge">ActivityWatch {onOff(status.local.activityWatch)}</span>
              <span className="rs-badge">Anki {onOff(status.local.anki)}</span>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
