"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { currentPushState, enablePush } from "@/lib/pwa/push";
import { isIos, isStandalone } from "@/lib/pwa/installPrompt";

export function NotificationSettings() {
  const { nickname } = useSession();
  const sheets = useSheets();
  const toast = useToast();
  const [state, setState] = useState<"on" | "off" | "denied" | "unsupported" | "loading">("loading");
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setIos(isIos());
    setInstalled(isStandalone());
    currentPushState().then(setState);
  }, []);

  const needsInstall = ios && !installed;
  const label =
    state === "on"
      ? "켜짐"
      : state === "denied"
        ? "브라우저에서 막힘"
        : state === "unsupported" || needsInstall
          ? needsInstall
            ? "홈 화면 추가 필요"
            : "지원 안 함"
          : "꺼짐";

  return (
    <div className="rs-group">
      <h3 className="rs-group__title">알림 · 앱</h3>
      <button
        type="button"
        className="rs-row"
        disabled={busy || state === "on" || state === "loading"}
        onClick={async () => {
          if (!nickname) return;
          if (needsInstall) {
            sheets.openInstall();
            return;
          }
          if (state === "denied") {
            toast.show("브라우저 사이트 설정에서 알림을 허용해 주세요");
            return;
          }
          setBusy(true);
          try {
            const r = await enablePush(nickname);
            if (r === "subscribed") toast.show("알림을 켰어요", "success");
            else if (r === "server_unavailable") toast.show("알림 서버 준비 중이에요. 앱 안 소식으로 알려 드릴게요.");
            else if (r === "denied") toast.show("알림을 허용하지 않았어요", "error");
            setState(await currentPushState());
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="rs-row__icon">
          <Icon name="bell" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>펫 소식 알림</strong>
          <small>밤 11시~아침 7시에는 앱 안에만 조용히 쌓여요</small>
        </span>
        <span className={`rs-row__value ${state === "on" ? "is-on" : ""}`}>{label}</span>
      </button>
      <button type="button" className="rs-row" onClick={() => sheets.openInstall()}>
        <span className="rs-row__icon">
          <Icon name="download" size={20} />
        </span>
        <span className="rs-row__text">
          <strong>홈 화면에 추가</strong>
          <small>앱처럼 바로 열기</small>
        </span>
        <span className="rs-row__value">{installed ? "설치됨" : ""}</span>
        <Icon name="chevron" size={16} className="rs-row__chev" />
      </button>
    </div>
  );
}
