"use client";

import React, { useEffect, useState } from "react";
import { formatApiError, getPushPublicKey } from "@/lib/apiClient";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { currentPushState, enablePush } from "@/lib/pwa/push";
import { isIos, isStandalone } from "@/lib/pwa/installPrompt";
import { fetchPetPreferences, patchPetPreferences } from "@/components/chat/v4AgentApi";
import { AgentPreferencesSection } from "./AgentPreferencesSection";
import styles from "./meAgent.module.css";

type PushState = "on" | "off" | "denied" | "unsupported" | "loading";

function pushOffKey(nickname: string): string {
  return `respec.v4.pushOff.${nickname}`;
}

function formatHourKo(hour: number): string {
  if (hour === 0) return "밤 12시";
  if (hour < 12) return `오전 ${hour}시`;
  if (hour === 12) return "낮 12시";
  return `오후 ${hour - 12}시`;
}

/** 나 › 알림 · 조용한 시간 · 자율도 · 기억 · 앱. */
export function NotificationSettings() {
  const { nickname, pets } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const [state, setState] = useState<PushState>("loading");
  const [localOff, setLocalOff] = useState(false);
  const [needsInstall, setNeedsInstall] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  const [quietStart, setQuietStart] = useState(23);
  const [quietEnd, setQuietEnd] = useState(7);
  const [quietOpen, setQuietOpen] = useState(false);

  useEffect(() => {
    const standalone = isStandalone();
    setInstalled(standalone);
    setNeedsInstall(isIos() && !standalone);
    void currentPushState().then(setState);
    void getPushPublicKey()
      .then((k) => setServerReady(Boolean(k)))
      .catch(() => setServerReady(false));
  }, []);

  useEffect(() => {
    if (!nickname) return;
    try {
      setLocalOff(window.localStorage.getItem(pushOffKey(nickname)) === "1");
    } catch {
      setLocalOff(false);
    }
    const firstPetId = pets[0]?.id;
    if (firstPetId) {
      void fetchPetPreferences(nickname, firstPetId).then((p) => {
        setQuietStart(p.quietStartHour);
        setQuietEnd(p.quietEndHour);
      });
    }
  }, [nickname, pets]);

  const effectiveOn = state === "on" && !localOff;
  const needsInstallLike = isIos();
  const disabled = needsInstall || state === "denied" || state === "unsupported" || state === "loading";
  const hint = needsInstall
    ? "홈 화면에 추가한 뒤 켤 수 있어요"
    : state === "denied"
      ? needsInstallLike
        ? "iPhone 설정 > 알림 > re:spec에서 켜 주세요"
        : "브라우저 주소창의 사이트 설정에서 알림을 허용해 주세요"
      : state === "unsupported"
        ? "이 브라우저는 알림을 지원하지 않아요"
        : serverReady === false
          ? "앱 안에서 새 소식을 바로 알려 드려요"
          : effectiveOn
            ? "아침 기운, 점심 안부 같은 소식이 와요"
            : "알림이 꺼져 있어요 · 켜면 먼저 소식을 전해요";

  const togglePush = async () => {
    if (!nickname || busy) return;
    setBusy(true);
    try {
      if (effectiveOn) {
        try {
          window.localStorage.setItem(pushOffKey(nickname), "1");
        } catch {
          // ignore
        }
        setLocalOff(true);
        if (typeof navigator !== "undefined" && navigator.serviceWorker) {
          const reg = await navigator.serviceWorker.getRegistration();
          const sub = await reg?.pushManager?.getSubscription();
          if (sub) await sub.unsubscribe().catch(() => false);
        }
        setState(await currentPushState());
        toast.show("알림을 껐어요", "success");
      } else {
        try {
          window.localStorage.removeItem(pushOffKey(nickname));
        } catch {
          // ignore
        }
        setLocalOff(false);
        const r = await enablePush(nickname);
        if (r === "subscribed") toast.show("알림을 켰어요", "success");
        else if (r === "denied") toast.show("알림을 허용하지 않았어요");
        else if (r === "server_unavailable") {
          setServerReady(false);
          toast.show("지금은 앱 안 소식으로 알려 드릴게요");
        }
        setState(await currentPushState());
      }
    } finally {
      setBusy(false);
    }
  };

  const saveQuietHours = async (start: number, end: number) => {
    const prevStart = quietStart;
    const prevEnd = quietEnd;
    setQuietStart(start);
    setQuietEnd(end);
    if (!nickname) return;
    try {
      await Promise.all(
        pets.map((p) => patchPetPreferences(nickname, p.id, { quietStartHour: start, quietEndHour: end }))
      );
      toast.show(`조용한 시간을 ${formatHourKo(start)} ~ ${josa(formatHourKo(end), "으로/로")} 바꿨어요`, "success");
    } catch (err) {
      setQuietStart(prevStart);
      setQuietEnd(prevEnd);
      toast.show(formatApiError(err), "error");
    }
  };

  return (
    <>
      <div className="rs-group" id="notifications">
        <h3 className="rs-group__title">알림</h3>
        <div className="rs-row">
          <span className="rs-row__icon">
            <Icon name="bell" size={20} />
          </span>
          <span className="rs-row__text">
            <strong>펫이 먼저 연락하기</strong>
            <small>{hint}</small>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={effectiveOn}
            aria-label="펫이 먼저 연락하기"
            className={`rs-switch ${effectiveOn ? "is-on" : ""}`}
            disabled={disabled || busy || (serverReady === false && !effectiveOn)}
            onClick={() => void togglePush()}
          >
            <i />
          </button>
        </div>

        <button
          type="button"
          className="rs-row"
          aria-expanded={quietOpen}
          onClick={() => setQuietOpen((o) => !o)}
        >
          <span className="rs-row__icon">
            <Icon name="moon" size={20} />
          </span>
          <span className="rs-row__text">
            <strong>조용한 시간</strong>
            <small>이 시간엔 먼저 연락하지 않아요</small>
          </span>
          <span className="rs-row__value">
            {formatHourKo(quietStart)} ~ {formatHourKo(quietEnd)}
          </span>
          <Icon name="chevron" size={16} className="rs-row__chev" />
        </button>

        {quietOpen ? (
          <div className={styles.quietEditor}>
            <div className={styles.quietSelects}>
              <select
                className={styles.select}
                aria-label="조용한 시간 시작"
                value={quietStart}
                onChange={(e) => void saveQuietHours(Number(e.target.value), quietEnd)}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {formatHourKo(h)}부터
                  </option>
                ))}
              </select>
              <span style={{ fontSize: "var(--fs-13)", color: "var(--muted)" }}>~</span>
              <select
                className={styles.select}
                aria-label="조용한 시간 끝"
                value={quietEnd}
                onChange={(e) => void saveQuietHours(quietStart, Number(e.target.value))}
              >
                {Array.from({ length: 24 }, (_, h) => (
                  <option key={h} value={h}>
                    {formatHourKo(h)}까지
                  </option>
                ))}
              </select>
            </div>
            <div className="rs-chips rs-chips--wrap">
              {[
                [23, 7, "밤 11시 ~ 아침 7시"],
                [22, 8, "밤 10시 ~ 아침 8시"],
                [0, 6, "밤 12시 ~ 아침 6시"],
              ].map(([s, e, label]) => (
                <button
                  key={String(label)}
                  type="button"
                  className={`rs-chip ${quietStart === s && quietEnd === e ? "is-on" : ""}`}
                  style={{ minHeight: 44 }}
                  onClick={() => void saveQuietHours(Number(s), Number(e))}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <h3 className="rs-group__title">앱</h3>
        <button type="button" className="rs-row" onClick={() => sheets.openInstall()}>
          <span className="rs-row__icon">
            <Icon name="download" size={20} />
          </span>
          <span className="rs-row__text">
            <strong>홈 화면에 추가하기</strong>
          </span>
          {installed ? (
            <span className="rs-row__value is-on">
              설치됨 <Icon name="check" size={14} stroke={2.4} />
            </span>
          ) : (
            <Icon name="chevron" size={16} className="rs-row__chev" />
          )}
        </button>
      </div>

      <AgentPreferencesSection />
    </>
  );
}
