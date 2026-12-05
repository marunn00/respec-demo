"use client";

import React, { useEffect, useState } from "react";
import { getPushPublicKey } from "@/lib/apiClient";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { currentPushState, enablePush } from "@/lib/pwa/push";
import { isIos, isStandalone } from "@/lib/pwa/installPrompt";

type PushState = "on" | "off" | "denied" | "unsupported" | "loading";

/** 나 › 알림 · 앱 (UX §7.9). Safari tab on iPhone: toggle disabled + install hint, never asks permission. */
export function NotificationSettings() {
  const { nickname } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const [state, setState] = useState<PushState>("loading");
  const [needsInstall, setNeedsInstall] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [serverReady, setServerReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const standalone = isStandalone();
    setInstalled(standalone);
    setNeedsInstall(isIos() && !standalone);
    void currentPushState().then(setState);
    void getPushPublicKey()
      .then((k) => setServerReady(Boolean(k)))
      .catch(() => setServerReady(false));
  }, []);

  const needsInstallLike = isIos();
  const disabled = needsInstall || state === "denied" || state === "unsupported" || serverReady === false || state === "loading";
  const hint = needsInstall
    ? "홈 화면에 추가한 뒤 켤 수 있어요"
    : state === "denied"
      ? needsInstallLike
        ? "iPhone 설정 > 알림 > re:spec에서 켜 주세요"
        : "브라우저 주소창의 사이트 설정에서 알림을 허용해 주세요"
      : state === "unsupported"
        ? "이 브라우저는 알림을 지원하지 않아요"
        : serverReady === false
          ? "알림 서버 준비 중"
          : "아침 기운, 점심 안부 같은 소식이 와요";

  return (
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
          aria-checked={state === "on"}
          aria-label="펫이 먼저 연락하기"
          className={`rs-switch ${state === "on" ? "is-on" : ""}`}
          disabled={disabled || busy || state === "on"}
          onClick={async () => {
            if (!nickname) return;
            setBusy(true);
            try {
              const r = await enablePush(nickname);
              if (r === "subscribed") toast.show("알림을 켰어요", "success");
              else if (r === "denied") toast.show("알림을 허용하지 않았어요");
              else if (r === "server_unavailable") setServerReady(false);
              setState(await currentPushState());
            } finally {
              setBusy(false);
            }
          }}
        >
          <i />
        </button>
      </div>
      <div className="rs-row is-static">
        <span className="rs-row__icon">
          <Icon name="moon" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>조용한 시간</strong>
        </span>
        <span className="rs-row__value">밤 11시 ~ 아침 7시</span>
      </div>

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
  );
}
