"use client";

import React, { useState } from "react";
import { enterUser, formatApiError } from "@/lib/apiClient";
import { useSession } from "@/components/shell/AppSession";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";

function birthLabel(date: string | null, hour: number | null): string {
  if (!date) return "생일 미입력";
  const [y, m, d] = date.split("-");
  const h = hour === null ? "시간 모름" : `${hour < 12 ? "오전" : "오후"} ${hour % 12 === 0 ? 12 : hour % 12}시`;
  return `${y}년 ${Number(m)}월 ${Number(d)}일 · ${h}`;
}

export function Profile() {
  const { user, pets, today } = useSession();
  const [editing, setEditing] = useState(false);
  if (!user) return null;
  const lead = pets[0];
  return (
    <section className="rs-profile">
      <div className="rs-profile__avatar">
        {lead ? <PetAvatar genome={lead.genome} wearables={lead.wearables} category={lead.category} size={64} animate /> : null}
      </div>
      <div className="rs-profile__text">
        <h2>{user.nickname}</h2>
        <button type="button" className="rs-profile__birth" onClick={() => setEditing(true)}>
          {birthLabel(user.birthDate, user.birthHour)}
          <Icon name="pencil" size={13} />
        </button>
      </div>
      <dl className="rs-profile__stats">
        <div>
          <dt>포인트</dt>
          <dd>{user.points.toLocaleString()}</dd>
        </div>
        <div>
          <dt>펫</dt>
          <dd>{pets.length}</dd>
        </div>
        <div>
          <dt>오늘 완료</dt>
          <dd>{today?.completedToday ?? 0}</dd>
        </div>
      </dl>
      <BirthEditSheet open={editing} onClose={() => setEditing(false)} />
    </section>
  );
}

function BirthEditSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refresh } = useSession();
  const toast = useToast();
  const [date, setDate] = useState(user?.birthDate ?? "");
  const [hour, setHour] = useState(user?.birthHour === null || user?.birthHour === undefined ? "" : String(user.birthHour));
  const [busy, setBusy] = useState(false);
  if (!user) return null;
  return (
    <BottomSheet open={open} onClose={onClose} snaps={[0.6]} title="생일 · 태어난 시간">
      <div className="rs-stack">
        <p className="rs-help">사주 펫이 오늘의 기운과 궁합을 계산할 때 써요. 태어난 해({user.birthYear})는 바꿀 수 없어요.</p>
        <div className="rs-field">
          <label className="rs-field__label" htmlFor="me-birthdate">
            생일 (양력)
          </label>
          <input
            id="me-birthdate"
            type="date"
            className="rs-input"
            value={date}
            min={`${user.birthYear}-01-01`}
            max={`${user.birthYear}-12-31`}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>
        <div className="rs-field">
          <label className="rs-field__label" htmlFor="me-birthhour">
            태어난 시간
          </label>
          <select id="me-birthhour" className="rs-input" value={hour} onChange={(e) => setHour(e.target.value)}>
            <option value="">잘 몰라요</option>
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={String(h)}>
                {h < 12 ? `오전 ${h === 0 ? 12 : h}시` : `오후 ${h === 12 ? 12 : h - 12}시`}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="rs-btn rs-btn--primary rs-btn--block"
          disabled={busy || !date}
          onClick={async () => {
            setBusy(true);
            try {
              await enterUser({
                nickname: user.nickname,
                birthDate: date,
                birthHour: hour === "" ? null : Number(hour),
                birthMinute: hour === "" ? null : 0,
                birthCalendar: "solar",
              });
              await refresh();
              toast.show("생일을 저장했어요", "success");
              onClose();
            } catch (err) {
              toast.show(formatApiError(err), "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          저장
        </button>
      </div>
    </BottomSheet>
  );
}
