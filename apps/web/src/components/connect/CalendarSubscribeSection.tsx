"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useToast } from "@/components/shell/Toast";
import { formatApiError, getCalendarExport, rotateCalendarExport } from "@/lib/apiClient";

export function CalendarSubscribeSection({ nickname }: { nickname: string }) {
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setUrl((await getCalendarExport(nickname)).url);
      setLoaded(true);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  }, [nickname, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const rotate = async () => {
    if (url && !window.confirm("새 주소를 받으면 지금 구독 중인 캘린더는 더 이상 갱신되지 않아요. 계속할까요?")) return;
    setBusy(true);
    try {
      setUrl((await rotateCalendarExport(nickname)).url);
      toast.show(url ? "새 주소를 만들었어요. 캘린더 앱에서 다시 구독해 주세요" : "구독 주소를 만들었어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.show("주소를 복사했어요", "success");
    } catch {
      toast.show("복사하지 못했어요. 주소를 길게 눌러 직접 복사해 주세요", "error");
    }
  };

  return (
    <section className="rs-card rs-connect__sec" aria-label="내 캘린더에 구독">
      <h2>내 캘린더에 구독</h2>
      <p className="rs-help">마감, 시작하기로 한 시간, 확정된 회의가 내 캘린더에 자동으로 나타나요. 주소를 아는 사람은 누구나 볼 수 있으니 공유하지 마세요</p>
      {loaded && url ? (
        <>
          <input className="rs-input" readOnly aria-label="구독 주소" value={url} onFocus={(e) => e.currentTarget.select()} />
          <div className="rs-connect__files">
            <button type="button" className="rs-btn rs-btn--primary" onClick={copy}>
              주소 복사
            </button>
            <a className="rs-btn rs-btn--soft" href={url.replace(/^https?:\/\//i, "webcal://")}>
              캘린더 앱에서 구독
            </a>
            <button type="button" className="rs-btn rs-btn--soft" disabled={busy} onClick={rotate}>
              새 주소로 바꾸기
            </button>
          </div>
        </>
      ) : loaded ? (
        <button type="button" className="rs-btn rs-btn--primary" disabled={busy} onClick={rotate}>
          구독 주소 만들기
        </button>
      ) : null}
      <p className="rs-help">
        Google 캘린더: 설정 → 다른 캘린더 추가 → URL로 추가에 붙여 넣기 (반영에 몇 시간 걸릴 수 있어요)
        <br />
        Apple 캘린더: 파일 → 새로운 캘린더 구독 → 주소 붙여 넣기
      </p>
    </section>
  );
}
