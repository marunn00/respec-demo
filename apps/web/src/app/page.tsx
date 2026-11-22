"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";

export default function HomePage() {
  const [nickname, setNickname] = useState("");
  const [birthYear, setBirthYear] = useState<string>("2000");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const router = useRouter();

  const handleEnter = async (targetNick: string, targetBirthYear?: string) => {
    const trimmed = targetNick.trim();
    if (!trimmed) {
      setErrorMessage("닉네임을 입력해주세요.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const yearNum = targetBirthYear ? parseInt(targetBirthYear, 10) : undefined;

    try {
      const res = await fetch("/api/users/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: trimmed,
          birthYear: !isNaN(yearNum as number) ? yearNum : undefined,
        }),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || (data && data.ok === false)) {
        if (data?.error === "birthyear_required") {
          setErrorMessage("신규 가입 시 출생연도(태어난 해)를 입력해야 합니다.");
        } else if (data?.error === "under_age") {
          setErrorMessage("만 14세 미만은 법령에 따라 서비스 이용이 제한됩니다.");
        } else {
          setErrorMessage(data?.error || "입장 중 오류가 발생했습니다.");
        }
        setIsSubmitting(false);
        return;
      }

      router.push(`/room/${encodeURIComponent(trimmed)}`);
    } catch {
      setErrorMessage("서버에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.");
      setIsSubmitting(false);
    }
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleEnter(nickname, birthYear);
  };

  return (
    <div
      className="mobile-container"
      style={{
        justifyContent: "center",
        background: "var(--px-cream)",
        fontFamily: "var(--font-family)",
      }}
    >
      <div
        style={{
          padding: "32px 20px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
        }}
      >
        {/* Pixel Pet Logo Header */}
        <div style={{ marginBottom: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              margin: "0 auto 12px",
              background: "var(--px-white)",
              border: "2px solid var(--px-ink)",
              boxShadow: "2px 2px 0 var(--px-ink)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <img
              src="/assets/pet_cat_idle.png"
              alt="re:spec pet"
              style={{
                width: 56,
                height: 56,
                objectFit: "cover",
                objectPosition: "0 0",
                imageRendering: "pixelated",
              }}
            />
          </div>
          <h1
            style={{
              fontSize: 24,
              fontWeight: 900,
              color: "var(--px-ink)",
              letterSpacing: "-0.5px",
              marginBottom: 4,
            }}
          >
            re:spec <span style={{ color: "var(--px-oak)" }}>리스펙</span>
          </h1>
          <p style={{ fontSize: 12, color: "var(--px-dark-grey)", lineHeight: 1.5 }}>
            목표 맞춤 펫과 함께하는
            <br />
            나만의 2D 레트로 픽셀 마이룸
          </p>
        </div>

        {/* Pet Greeting Bubble */}
        <div
          style={{
            backgroundColor: "var(--px-white)",
            border: "2px solid var(--px-ink)",
            boxShadow: "2px 2px 0 var(--px-ink)",
            padding: "12px 14px",
            marginBottom: 20,
            width: "100%",
            textAlign: "left",
          }}
        >
          <div style={{ fontSize: "11px", fontWeight: 700, color: "var(--px-oak)", marginBottom: 2 }}>
            모디 (공부펫)
          </div>
          <p
            style={{
              fontSize: 12,
              color: "var(--px-ink)",
              fontWeight: 600,
              lineHeight: 1.4,
            }}
          >
            &quot;안녕! 목표를 정하고 실천 과제를 완수해 방을 멋지게 꾸며봐!&quot;
          </p>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div
            style={{
              width: "100%",
              padding: "10px 12px",
              marginBottom: 16,
              background: "var(--px-peach)",
              border: "2px solid var(--px-ink)",
              boxShadow: "2px 2px 0 var(--px-ink)",
              fontSize: "11.5px",
              fontWeight: 700,
              color: "var(--px-ink)",
              textAlign: "left",
            }}
          >
            ⚠️ {errorMessage}
          </div>
        )}

        {/* Enter Form */}
        <form onSubmit={onSubmit} style={{ width: "100%", marginBottom: 16 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ textAlign: "left" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "11.5px",
                  fontWeight: 800,
                  color: "var(--px-ink)",
                  marginBottom: 4,
                }}
              >
                닉네임
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="닉네임을 입력하세요 (예: demo)"
                maxLength={20}
                disabled={isSubmitting}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  border: "2px solid var(--px-ink)",
                  boxShadow: "1px 1px 0 var(--px-ink)",
                  fontSize: 13,
                  outline: "none",
                  fontWeight: 700,
                  color: "var(--px-ink)",
                  backgroundColor: "var(--px-white)",
                  fontFamily: "inherit",
                }}
              />
            </div>

            <div style={{ textAlign: "left" }}>
              <label
                style={{
                  display: "block",
                  fontSize: "11.5px",
                  fontWeight: 800,
                  color: "var(--px-ink)",
                  marginBottom: 4,
                }}
              >
                출생연도 (만 14세 이상)
              </label>
              <input
                type="number"
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                placeholder="태어난 해 (예: 2000)"
                min={1920}
                max={2026}
                disabled={isSubmitting}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  border: "2px solid var(--px-ink)",
                  boxShadow: "1px 1px 0 var(--px-ink)",
                  fontSize: 13,
                  outline: "none",
                  fontWeight: 700,
                  color: "var(--px-ink)",
                  backgroundColor: "var(--px-white)",
                  fontFamily: "inherit",
                }}
              />
              <span style={{ fontSize: "10px", color: "var(--px-dark-grey)", marginTop: 2, display: "block" }}>
                * 만 14세 이상 회원만 이용 가능하며 나이에 맞는 목표를 제공합니다.
              </span>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !nickname.trim()}
              style={{
                width: "100%",
                padding: "12px",
                backgroundColor: nickname.trim() ? "var(--px-honey)" : "var(--px-grey)",
                color: "var(--px-ink)",
                border: "2px solid var(--px-ink)",
                boxShadow: nickname.trim() ? "2px 2px 0 var(--px-ink)" : "none",
                fontSize: 13,
                fontWeight: 900,
                cursor: nickname.trim() ? "pointer" : "not-allowed",
                marginTop: 4,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              }}
            >
              <img src="/assets/icon_check.png" alt="" className="icon-pixel-sm" />
              <span>{isSubmitting ? "입장 중..." : "마이룸 입장하기"}</span>
            </button>
          </div>
        </form>

        {/* Quick Demo Button */}
        <div style={{ width: "100%" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              margin: "10px 0",
              color: "var(--px-grey)",
            }}
          >
            <div style={{ flex: 1, height: 1, backgroundColor: "var(--px-grey)" }} />
            <span style={{ fontSize: 11, color: "var(--px-dark-grey)" }}>또는 바로 체험</span>
            <div style={{ flex: 1, height: 1, backgroundColor: "var(--px-grey)" }} />
          </div>

          <button
            onClick={() => handleEnter("demo", "1995")}
            disabled={isSubmitting}
            style={{
              width: "100%",
              padding: "10px",
              border: "1px solid var(--px-ink)",
              boxShadow: "1px 1px 0 var(--px-ink)",
              backgroundColor: "var(--px-white)",
              color: "var(--px-ink)",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            시연용 계정(demo)으로 바로 입장
          </button>
        </div>

        {/* Quick links to sample rooms */}
        <div style={{ marginTop: 20, display: "flex", gap: 12, fontSize: 11 }}>
          <button
            onClick={() => handleEnter("jisu", "1998")}
            style={{
              color: "var(--px-oak)",
              textDecoration: "underline",
              background: "none",
              border: "none",
              cursor: "pointer",
              fontWeight: 700,
            }}
          >
            지수(jisu) 방 보기
          </button>
          <span style={{ color: "var(--px-grey)" }}>·</span>
          <button
            onClick={() => handleEnter("hyunwoo", "1997")}
            style={{
              color: "var(--px-oak)",
              textDecoration: "underline",
              background: "none",
              border: "none",
              cursor: "pointer",
              fontWeight: 700,
            }}
          >
            현우(hyunwoo) 방 보기
          </button>
        </div>
      </div>
    </div>
  );
}
