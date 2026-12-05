"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { enablePush } from "@/lib/pwa/push";
import { isIosUa, isStandalone, readPwaEnv, shouldShowPushPrompt } from "@/lib/pwa/installPrompt";

const HIDE_KEY = "respec.pushCardHidden";

/** Inbox top card: turn on push where it works; on iPhone Safari (not installed) guide to install instead. */
export function PushPromptCard() {
  const { nickname } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const [mode, setMode] = useState<"push" | "install" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(HIDE_KEY) === "1") return;
    } catch {
      // ignore
    }
    const env = readPwaEnv();
    if (shouldShowPushPrompt(env)) setMode("push");
    else if (isIosUa(env.userAgent, env.maxTouchPoints) && !isStandalone() && env.notificationPermission !== "granted") setMode("install");
  }, []);

  if (!mode || !nickname) return null;

  const hide = () => {
    try {
      window.localStorage.setItem(HIDE_KEY, "1");
    } catch {
      // ignore
    }
    setMode(null);
  };

  return (
    <div className="rs-prompt-card">
      <span className="rs-prompt-card__icon">
        <Icon name="bell" size={22} />
      </span>
      <div className="rs-prompt-card__text">
        <strong>{mode === "push" ? "펫이 먼저 연락하면 알려 드릴까요?" : "홈 화면에 추가하면 알림을 받아요"}</strong>
        <span>{mode === "push" ? "밤 11시부터 아침 7시까지는 조용히 있을게요." : "아이폰은 앱으로 설치해야 알림이 와요."}</span>
      </div>
      <div className="rs-prompt-card__actions">
        <button
          type="button"
          className="rs-btn rs-btn--primary rs-btn--sm"
          disabled={busy}
          onClick={async () => {
            if (mode === "install") {
              sheets.openInstall();
              return;
            }
            setBusy(true);
            try {
              const r = await enablePush(nickname);
              if (r === "subscribed") {
                toast.show("알림을 켰어요", "success");
                hide();
              } else if (r === "denied") {
                toast.show("브라우저 설정에서 알림을 허용해 주세요", "error");
                hide();
              } else if (r === "server_unavailable") {
                toast.show("알림 서버 준비 중이에요. 앱 안 소식으로 먼저 알려 드릴게요.");
                hide();
              } else {
                toast.show("이 브라우저는 알림을 지원하지 않아요", "error");
                hide();
              }
            } finally {
              setBusy(false);
            }
          }}
        >
          {mode === "push" ? "켜기" : "방법 보기"}
        </button>
        <button type="button" className="rs-icon-btn" aria-label="닫기" onClick={hide}>
          <Icon name="close" size={18} />
        </button>
      </div>
    </div>
  );
}
