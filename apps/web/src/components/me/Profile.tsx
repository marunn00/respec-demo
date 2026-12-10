"use client";

import React, { useEffect, useState } from "react";
import { enterUser, formatApiError } from "@/lib/apiClient";
import { useSession } from "@/components/shell/AppSession";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { GenderSeg } from "@/components/onboarding/BirthStep";

export interface BirthSummaryInput {
  birthDate: string | null;
  birthTime?: string | null;
  birthHour?: number | null;
  birthMinute?: number | null;
  birthCalendar?: "solar" | "lunar" | null;
  birthIsLeapMonth?: boolean | null;
}

/** Pure formatter preserving calendar, leap month, and exact HH:MM. */
export function formatBirthSummary(input: BirthSummaryInput): string {
  if (!input.birthDate) return "사주용 생일·시간 알려 주기";
  const cal = input.birthCalendar === "lunar" ? (input.birthIsLeapMonth ? "음력(윤달)" : "음력") : "양력";
  let timeLabel = "시각 미상";
  if (input.birthHour !== null && input.birthHour !== undefined) {
    const mm = String(input.birthMinute ?? 0).padStart(2, "0");
    timeLabel = `${String(input.birthHour).padStart(2, "0")}:${mm}`;
  } else if (input.birthTime) {
    timeLabel = input.birthTime;
  }
  return `${input.birthDate} ${cal} ${timeLabel}`;
}

/** "12월 3일" from a YYYY-MM-DD birth date (calendar noted when lunar). */
export function birthdayLabel(birthDate: string | null | undefined, calendar?: string | null): string | null {
  if (!birthDate) return null;
  const m = Number(birthDate.slice(5, 7));
  const d = Number(birthDate.slice(8, 10));
  if (!m || !d) return null;
  return `${calendar === "lunar" ? "음력 " : ""}${m}월 ${d}일`;
}

/** 나 › basic profile (2026-12-10): name, birthday, village. Saju-only details (time, lunar) live in the saju pet. */
export function Profile() {
  const { user, pets } = useSession();
  const [editing, setEditing] = useState(false);
  if (!user) return null;
  const lead = pets[0];
  const bday = birthdayLabel(user.birthDate, user.birthCalendar);
  return (
    <section className="rs-profile">
      <div className="rs-profile__avatar">
        {lead ? <PetAvatar genome={lead.genome} wearables={lead.wearables} category={lead.category} size={64} animate /> : null}
      </div>
      <div className="rs-profile__text">
        <h2>{user.nickname}</h2>
        <button type="button" className="rs-profile__birth" onClick={() => setEditing(true)}>
          {bday ? `생일 ${bday}` : "생일 알려 주기"} · {user.villageName || "별숲"} 마을
          <Icon name="chevron" size={14} />
        </button>
      </div>
      <ProfileEditSheet open={editing} onClose={() => setEditing(false)} />
    </section>
  );
}

function ProfileEditSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refresh } = useSession();
  const toast = useToast();
  const [date, setDate] = useState(user?.birthDate ?? "");
  const [gender, setGender] = useState<"female" | "male" | null>(user?.gender ?? null);
  const [village, setVillage] = useState(user?.villageName ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    setDate(user.birthDate ?? "");
    setGender(user.gender ?? null);
    setVillage(user.villageName ?? "");
  }, [open, user]);

  if (!user) return null;
  const lunar = user.birthCalendar === "lunar";
  return (
    <BottomSheet open={open} onClose={onClose} snaps={[0.6, 0.92]} title="프로필">
      <div className="rs-stack">
        <div className="rs-field">
          <label className="rs-field__label" htmlFor="me-village">
            마을 이름
          </label>
          <div className="rs-input-unit">
            <input
              id="me-village"
              className="rs-input"
              value={village}
              maxLength={8}
              placeholder="별숲"
              onChange={(e) => setVillage(e.target.value)}
            />
            <span>마을</span>
          </div>
        </div>
        <div className="rs-field">
          <label className="rs-field__label" htmlFor="me-birthdate">
            생일
          </label>
          {lunar ? (
            <p className="rs-help">사주 펫에 음력 생일({birthdayLabel(user.birthDate, "lunar")})로 저장돼 있어요. 사주 펫 화면에서 바꿀 수 있어요.</p>
          ) : (
            <input
              id="me-birthdate"
              type="date"
              className="rs-input"
              value={date}
              min={`${user.birthYear}-01-01`}
              max={`${user.birthYear}-12-31`}
              onChange={(e) => setDate(e.target.value)}
            />
          )}
          <p className="rs-help">생일에는 펫들이 마을에서 축하해 줘요. 태어난 해({user.birthYear})는 바꿀 수 없어요.</p>
        </div>
        <GenderSeg value={gender} onChange={setGender} label="성별 (선택)" />
        <button
          type="button"
          className="rs-btn rs-btn--primary rs-btn--block"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await enterUser({
                nickname: user.nickname,
                ...(!lunar && date && date !== user.birthDate ? { birthDate: date, birthCalendar: "solar" as const } : {}),
                gender,
                villageName: village.trim() || null,
              });
              await refresh();
              toast.show("프로필을 저장했어요", "success");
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

/** Saju pet: birth date with calendar (양력/음력/윤달) and the hour and minute of birth. */
export function SajuBirthSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return <BirthEditSheet open={open} onClose={onClose} />;
}

function BirthEditSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user, refresh } = useSession();
  const toast = useToast();
  const [date, setDate] = useState(user?.birthDate ?? "");
  const [calendar, setCalendar] = useState<"solar" | "lunar">(user?.birthCalendar === "lunar" ? "lunar" : "solar");
  const [isLeapMonth, setIsLeapMonth] = useState(Boolean(user?.birthIsLeapMonth));
  const [hour, setHour] = useState(user?.birthHour === null || user?.birthHour === undefined ? "" : String(user.birthHour));
  const [minute, setMinute] = useState(
    user?.birthHour === null || user?.birthHour === undefined ? "0" : String(user?.birthMinute ?? 0)
  );
  const [gender, setGender] = useState<"female" | "male" | null>(user?.gender ?? null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    setDate(user.birthDate ?? "");
    setCalendar(user.birthCalendar === "lunar" ? "lunar" : "solar");
    setIsLeapMonth(Boolean(user.birthIsLeapMonth));
    const hasHour = user.birthHour !== null && user.birthHour !== undefined;
    setHour(hasHour ? String(user.birthHour) : "");
    setMinute(hasHour ? String(user.birthMinute ?? 0) : "0");
    setGender(user.gender ?? null);
  }, [open, user]);

  if (!user) return null;
  const minuteOptions = Array.from(
    new Set([
      ...Array.from({ length: 12 }, (_, i) => i * 5),
      ...(minute !== "" && Number.isInteger(Number(minute)) ? [Number(minute)] : []),
    ])
  ).sort((a, b) => a - b);

  return (
    <BottomSheet open={open} onClose={onClose} snaps={[0.6, 0.92]} title="사주용 생일과 태어난 시간">
      <div className="rs-stack">
        <p className="rs-help">사주 펫이 오늘의 기운과 궁합을 계산할 때 써요. 태어난 해({user.birthYear})는 바꿀 수 없어요.</p>
        <div className="rs-field">
          <span className="rs-field__label">양력/음력</span>
          <div className="rs-seg rs-seg--block" role="radiogroup" aria-label="양력 음력">
            {(["solar", "lunar"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={calendar === c}
                className={calendar === c ? "is-on" : ""}
                onClick={() => {
                  setCalendar(c);
                  if (c === "solar") setIsLeapMonth(false);
                }}
              >
                {c === "solar" ? "양력" : "음력"}
              </button>
            ))}
          </div>
          {calendar === "lunar" ? (
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                minHeight: "44px",
                fontSize: "var(--fs-13)",
                color: "var(--ink-2)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={isLeapMonth}
                onChange={(e) => setIsLeapMonth(e.target.checked)}
                style={{ width: "18px", height: "18px" }}
              />
              <span>윤달이에요</span>
            </label>
          ) : null}
        </div>
        <div className="rs-field">
          <label className="rs-field__label" htmlFor="me-birthdate">
            생일 ({calendar === "lunar" ? (isLeapMonth ? "음력 윤달" : "음력") : "양력"})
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
        <div className="rs-time-row">
          <div className="rs-field">
            <label className="rs-field__label" htmlFor="me-birthhour">
              태어난 시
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
          <div className="rs-field">
            <label className="rs-field__label" htmlFor="me-birthminute">
              분
            </label>
            <select
              id="me-birthminute"
              className="rs-input"
              value={minute}
              onChange={(e) => setMinute(e.target.value)}
              disabled={hour === ""}
            >
              {minuteOptions.map((m) => (
                <option key={m} value={String(m)}>
                  {m}분
                </option>
              ))}
            </select>
          </div>
        </div>
        <GenderSeg value={gender} onChange={setGender} />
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
                birthMinute: hour === "" ? null : minute === "" ? 0 : Number(minute),
                birthCalendar: calendar,
                birthIsLeapMonth: calendar === "lunar" ? isLeapMonth : false,
                gender,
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
