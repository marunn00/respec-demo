"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { enablePush } from "@/lib/pwa/push";
import { isIosUa, isStandalone, readPwaEnv, shouldShowPushPrompt } from "@/lib/pwa/installPrompt";

const HIDE_KEY = "respec.inboxCardHiddenUntil";

function hiddenNow(): boolean {
  try {
    return Number(window.localStorage.getItem(HIDE_KEY) ?? "0") > Date.now();
  } catch {
    return false;
  }
}

/**
 * Inbox info card (UX §7.7): iPhone Safari (not installed) → install guide, hidden 7 days on close.
 * Other browsers that can push → a plain "알림 켜기" card. Installed iOS gets the pet's soft ask instead.
 */
export function PushPromptCard() {
  const { nickname } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const [mode, setMode] = useState<"push" | "install" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (hiddenNow()) return;
    const env = readPwaEnv();
    const ios = isIosUa(env.userAgent, env.maxTouchPoints);
    if (ios && !isStandalone()) setMode("install");
    else if (!ios && shouldShowPushPrompt(env)) setMode("push");
  }, []);

  if (!mode || !nickname) return null;

  const hide = () => {
    try {
      window.localStorage.setItem(HIDE_KEY, String(Date.now() + 7 * 86_400_000));
    } catch {
      // ignore
    }
    setMode(null);
  };

  return (
    <div className="rs-prompt-card">
      <span className="rs-prompt-card__icon">
        <Icon name={mode === "install" ? "download" : "bell"} size={22} />
      </span>
      <div className="rs-prompt-card__text" style={{ wordBreak: "keep-all" }}>
        <strong>{mode === "install" ? "홈 화면에 추가하면 소식을 알림으로 받아요" : "펫 소식을 알림으로 받을까요?"}</strong>
        <span>밤 11시부터 아침 7시까지는 조용히 있을게요</span>
      </div>
      <div className="rs-prompt-card__actions">
        <button
          type="button"
          className="rs-btn rs-btn--soft rs-btn--sm"
          disabled={busy}
          onClick={async () => {
            if (mode === "install") {
              sheets.openInstall();
              return;
            }
            setBusy(true);
            try {
              const r = await enablePush(nickname);
              if (r === "subscribed") toast.show("알림을 켰어요", "success");
              else if (r === "denied") toast.show("브라우저 설정에서 알림을 허용해 주세요");
              else if (r === "server_unavailable") toast.show("알림 서버 준비 중이에요. 앱 안 소식으로 알려 드릴게요");
              hide();
            } finally {
              setBusy(false);
            }
          }}
        >
          {mode === "install" ? "방법 보기" : "켜기"}
        </button>
        <button type="button" className="rs-icon-btn" aria-label="닫기" onClick={hide}>
          <Icon name="close" size={18} />
        </button>
      </div>
    </div>
  );
}
