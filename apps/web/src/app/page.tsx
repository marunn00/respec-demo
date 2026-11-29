"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import { PixelIcon } from "@/components/hud/PixelIcon";
import { enterUser, formatApiError } from "@/lib/apiClient";
import type { PetGenome } from "@/lib/types";

const STORAGE_NICKNAME_KEY = "respec.nickname";

const DEMO_USERS = [
  { nickname: "demo", label: "demo", desc: "공부·다이어트·사주 펫" },
  { nickname: "jisu", label: "jisu", desc: "친구·방명록 데모" },
  { nickname: "minsu", label: "minsu", desc: "여행·천문대 데모" },
] as const;

const HERO_GENOME: PetGenome = {
  species: "fox",
  formStage: 2,
  paletteId: "ember",
  rarity: "rare",
  traits: {
    headGear: "none",
    tailBack: "tail_2",
    auraWing: "spark",
    eyes: "star",
    effect: "sparkle",
  },
  archetype: "집중 탐구자",
};

export default function EntryPage() {
  const router = useRouter();
  const [nickname, setNickname] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [birthHour, setBirthHour] = useState("");
  const [showSajuFields, setShowSajuFields] = useState(false);
  const [savedNickname, setSavedNickname] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const heroSpriteSrc = useMemo(
    () =>
      createPetSpriteDataUrl(
        HERO_GENOME,
        { head: null, face: null, back: null },
        "happy",
        0,
        1
      ),
    []
  );

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_NICKNAME_KEY);
      if (stored && stored.trim()) {
        setSavedNickname(stored.trim());
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const currentYear = new Date().getFullYear();

  const submitEntry = async (payload: {
    nickname: string;
    birthYear?: number;
    birthDate?: string | null;
    birthHour?: number | null;
  }) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await enterUser(payload);
      try {
        window.localStorage.setItem(STORAGE_NICKNAME_KEY, res.user.nickname);
      } catch {
        // Ignore storage access errors
      }
      router.push(`/hub?nickname=${encodeURIComponent(res.user.nickname)}`);
    } catch (err) {
      setError(formatApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nickname.trim();
    if (!trimmed) {
      setError("닉네임을 입력해 주세요.");
      return;
    }

    let parsedYear: number | undefined;
    if (birthYear.trim() !== "") {
      const y = Number(birthYear.trim());
      if (!Number.isInteger(y) || y < 1900 || y > currentYear) {
        setError(`출생연도는 1900~${currentYear} 사이의 숫자로 입력해 주세요.`);
        return;
      }
      if (currentYear - y < 14) {
        setError(
          "만 14세 미만은 보호자 동의 및 안전 정책상 이용할 수 없어요."
        );
        return;
      }
      parsedYear = y;
    }

    let parsedHour: number | null | undefined = undefined;
    if (birthHour.trim() !== "") {
      const h = Number(birthHour.trim());
      if (!Number.isInteger(h) || h < 0 || h > 23) {
        setError("태어난 시각은 0~23시 사이로 입력해 주세요.");
        return;
      }
      parsedHour = h;
    }

    await submitEntry({
      nickname: trimmed,
      birthYear: parsedYear,
      birthDate: birthDate.trim() ? birthDate.trim() : undefined,
      birthHour: parsedHour,
    });
  };

  return (
    <main className="entry-page">
      <section className="entry-card" aria-labelledby="entry-title">
        <div className="entry-hero">
          <div className="entry-hero__sprite-box">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={heroSpriteSrc}
              alt="re:spec 픽셀 펫 마스코트"
              width={48}
              height={48}
              className="pixelated"
              draggable={false}
            />
          </div>
          <div>
            <h1 id="entry-title" className="entry-hero__title font-pixel">
              re:spec v2
            </h1>
            <p className="entry-hero__sub font-copy">
              내 머릿속 목표와 일상을 함께 살아가는 2.5D 멀티 AI 펫 테라리움
            </p>
          </div>
        </div>

        {savedNickname ? (
          <button
            type="button"
            className="pixel-btn pixel-btn--amber font-pixel"
            disabled={submitting}
            onClick={() => void submitEntry({ nickname: savedNickname })}
          >
            <PixelIcon name="hub" size={14} />
            <span>최근 접속({savedNickname})으로 바로 이어하기</span>
          </button>
        ) : null}

        <div className="entry-demo-row">
          <span className="field-label font-pixel">
            라이브 데모 계정 원클릭 전환
          </span>
          <div className="entry-demo-chips">
            {DEMO_USERS.map((demo) => (
              <button
                key={demo.nickname}
                type="button"
                className="entry-demo-chip"
                disabled={submitting}
                onClick={() => void submitEntry({ nickname: demo.nickname })}
              >
                <span className="font-pixel" style={{ color: "#f3c15a" }}>
                  @{demo.label}
                </span>
                <small className="font-copy">{demo.desc}</small>
              </button>
            ))}
          </div>
        </div>

        <form className="entry-form" onSubmit={handleSubmit}>
          <div className="entry-row-2">
            <div className="field-block">
              <label
                htmlFor="entry-nickname"
                className="field-label font-pixel"
              >
                닉네임 *
              </label>
              <input
                id="entry-nickname"
                type="text"
                className="pixel-input font-copy"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="예: demo 또는 새 닉네임"
                maxLength={20}
                required
              />
            </div>

            <div className="field-block">
              <label
                htmlFor="entry-birthyear"
                className="field-label font-pixel"
              >
                출생연도 (만 14세+)
              </label>
              <input
                id="entry-birthyear"
                type="number"
                inputMode="numeric"
                className="pixel-input font-copy"
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                placeholder="예: 1998"
                min={1900}
                max={currentYear}
              />
            </div>
          </div>

          <button
            type="button"
            className="pixel-btn pixel-btn--ghost font-pixel"
            style={{ justifyContent: "space-between" }}
            onClick={() => setShowSajuFields((prev) => !prev)}
          >
            <span>사주·궁합용 생년월일/시 입력 (선택)</span>
            <PixelIcon name="chevronRight" size={12} />
          </button>

          {showSajuFields ? (
            <div className="entry-row-2">
              <div className="field-block">
                <label
                  htmlFor="entry-birthdate"
                  className="field-label font-pixel"
                >
                  생년월일 (양력)
                </label>
                <input
                  id="entry-birthdate"
                  type="date"
                  className="pixel-input font-copy"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
              </div>

              <div className="field-block">
                <label
                  htmlFor="entry-birthhour"
                  className="field-label font-pixel"
                >
                  태어난 시각 (0~23시)
                </label>
                <input
                  id="entry-birthhour"
                  type="number"
                  inputMode="numeric"
                  className="pixel-input font-copy"
                  value={birthHour}
                  onChange={(e) => setBirthHour(e.target.value)}
                  placeholder="모르면 비워두기"
                  min={0}
                  max={23}
                />
              </div>
            </div>
          ) : null}

          <p className="entry-age-note font-copy">
            안내: 만 14세 미만은 안전 및 개인정보 보호 정책상 입장이 제한됩니다.
            신규 닉네임은 출생연도 확인 후 바로 테라리움이 생성됩니다.
          </p>

          {error ? (
            <p className="inline-error font-copy" role="alert">
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            className="pixel-btn pixel-btn--mint font-pixel"
            disabled={submitting}
          >
            <PixelIcon name="sparkle" size={14} />
            <span>{submitting ? "입장 중..." : "테라리움 입장하기"}</span>
          </button>
        </form>
      </section>
    </main>
  );
}
