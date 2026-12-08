"use client";

import React, { useState } from "react";
import { formatApiError } from "@/lib/apiClient";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { DEV_CLOCK_PRESETS, kstTodayAt, useDevClock } from "@/hooks/useDevClock";
import { formatKstClock } from "@/components/home/HomeHeader";

/** 시간 앞당기기 (only when the server runs with DEV_CLOCK=1). */
export function DevClockPanel() {
  const { clock, enabled, now, setClock } = useDevClock();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!enabled) return null;
  // which preset is in effect (within 2 h after it, since the dev clock keeps ticking)
  const nowMin = ((now.getUTCHours() + 9) % 24) * 60 + now.getUTCMinutes();
  const activePreset =
    DEV_CLOCK_PRESETS.map((p) => p.hhmm)
      .filter((hhmm) => {
        const [h, m] = hhmm.split(":").map(Number);
        const d = nowMin - (h * 60 + m);
        return d >= 0 && d < 120;
      })
      .pop() ?? null;

  const run = async (at: string | null, label: string) => {
    setBusy(true);
    try {
      await setClock(at);
      toast.show(at ? `${josa(label, "으로/로")} 시간을 옮겼어요` : "실제 시간으로 돌아왔어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rs-group rs-group--dev">
      <h3 className="rs-group__title">
        <Icon name="clock" size={14} /> 시간 앞당기기 <small>시연용</small>
      </h3>
      {clock.overridden ? (
        <p className="rs-help">
          지금 서버 시각 {formatKstClock(now)} (이동 중). 바꾸면 펫이 그 시각에 맞춰 바로 판단해요.
        </p>
      ) : (
        // with DEV_CLOCK=1 the server's life ticker waits until a time is chosen after each restart
        <p className="rs-devclock__wait" role="status">
          시간을 고르면 펫들이 움직이기 시작해요. 서버를 다시 켠 뒤에는 한 번 골라 주세요.
        </p>
      )}
      <div className="rs-chips rs-chips--wrap">
        {DEV_CLOCK_PRESETS.map((p) => (
          <button
            key={p.hhmm}
            type="button"
            className={`rs-chip ${clock.overridden && activePreset === p.hhmm ? "is-on" : ""}`}
            aria-pressed={clock.overridden && activePreset === p.hhmm}
            disabled={busy}
            onClick={() => void run(kstTodayAt(p.hhmm, new Date()), p.label)}
          >
            {p.label}
          </button>
        ))}
        <button type="button" className="rs-chip" disabled={busy || !clock.overridden} onClick={() => void run(null, "")}>
          실제 시간
        </button>
      </div>
    </div>
  );
}
