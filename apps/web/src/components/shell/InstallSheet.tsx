"use client";

import React, { useEffect, useState } from "react";
import { BottomSheet } from "./BottomSheet";
import { Icon } from "./Icon";
import {
  canPromptInstall,
  dismissInstall,
  isIos,
  isStandalone,
  onInstallAvailabilityChange,
  promptInstall,
} from "@/lib/pwa/installPrompt";

/** "홈 화면에 추가" guide. iOS gets the share-sheet walkthrough (web push needs the installed app there). */
export function InstallSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [canPrompt, setCanPrompt] = useState(false);

  useEffect(() => {
    setIos(isIos());
    setInstalled(isStandalone());
    setCanPrompt(canPromptInstall());
    const off = onInstallAvailabilityChange(() => setCanPrompt(canPromptInstall()));
    return () => {
      off();
    };
  }, [open]);

  return (
    <BottomSheet open={open} onClose={onClose} snaps={[0.6]} ariaLabel="홈 화면에 추가">
      <div className="rs-install">
        <div className="rs-install__icon">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/icon-192.png" alt="" width={64} height={64} />
        </div>
        <h3>re:spec을 홈 화면에 두세요</h3>
        <p>
          {installed
            ? "이미 앱으로 설치되어 있어요. 펫이 보내는 알림도 받을 수 있어요."
            : ios
              ? "아이폰에서는 홈 화면에 추가해야 펫이 먼저 보내는 알림을 받을 수 있어요."
              : "앱처럼 바로 열리고, 펫이 먼저 보내는 소식을 알림으로 받아요."}
        </p>

        {installed ? null : ios ? (
          <ol className="rs-install__steps">
            <li>
              <span className="rs-install__step-ico">
                <Icon name="share" size={20} />
              </span>
              <div>
                <strong>Safari 아래쪽 공유 버튼</strong>을 눌러요
              </div>
            </li>
            <li>
              <span className="rs-install__step-ico">
                <Icon name="addSquare" size={20} />
              </span>
              <div>
                목록에서 <strong>홈 화면에 추가</strong>를 골라요
              </div>
            </li>
            <li>
              <span className="rs-install__step-ico rs-install__step-ico--text">추가</span>
              <div>
                오른쪽 위 <strong>추가</strong>를 누르면 끝이에요
              </div>
            </li>
          </ol>
        ) : canPrompt ? null : null}
        {!installed && ios ? <p className="rs-install__note">설치 후에는 이름만 다시 입력하면 이어져요</p> : null}
        {installed || ios ? null : canPrompt ? (
          <button
            type="button"
            className="rs-btn rs-btn--primary rs-btn--block"
            onClick={async () => {
              const ok = await promptInstall();
              if (ok) onClose();
            }}
          >
            <Icon name="download" size={20} /> 앱 설치하기
          </button>
        ) : (
          <ol className="rs-install__steps">
            <li>
              <span className="rs-install__step-ico">
                <Icon name="more" size={20} />
              </span>
              <div>
                브라우저 메뉴에서 <strong>앱 설치</strong> 또는 <strong>홈 화면에 추가</strong>를 눌러요
              </div>
            </li>
          </ol>
        )}

        {!installed ? (
          <button
            type="button"
            className="rs-btn rs-btn--ghost rs-btn--block"
            onClick={() => {
              dismissInstall();
              onClose();
            }}
          >
            나중에 할게요
          </button>
        ) : null}
      </div>
    </BottomSheet>
  );
}
