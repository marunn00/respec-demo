"use client";

import React, { useState } from "react";
import type { GoalCategory, PetSpecies } from "@/lib/contractTypes";

export interface GoalCreateSheetProps {
  visible?: boolean;
  onClose: () => void;
  onCreateGoal: (data: {
    category: GoalCategory;
    petSpecies: PetSpecies;
    petName: string;
    title?: string;
  }) => Promise<{ success: boolean; error?: string }>;
}

const CATEGORIES: {
  key: GoalCategory;
  name: string;
  desc: string;
  defaultSpecies: PetSpecies;
  defaultName: string;
  defaultTitle: string;
}[] = [
  {
    key: "study",
    name: "공부 / 학업",
    desc: "시험 합격, 어학, 전공 공부",
    defaultSpecies: "cat",
    defaultName: "모디",
    defaultTitle: "정보처리기사 4주 완성",
  },
  {
    key: "diet",
    name: "건강 / 운동",
    desc: "러닝, 홈트레이닝, 건강한 식습관",
    defaultSpecies: "dog",
    defaultName: "루비",
    defaultTitle: "10km 마라톤 완주",
  },
  {
    key: "cert",
    name: "자격 / 시험",
    desc: "국가기술자격증 및 전문 시험",
    defaultSpecies: "owl",
    defaultName: "올리",
    defaultTitle: "자격증 4주 단기 합격",
  },
  {
    key: "custom",
    name: "자유 목표",
    desc: "독서, 미라클 모닝 등 나만의 루틴",
    defaultSpecies: "rabbit",
    defaultName: "토토",
    defaultTitle: "매일 아침 루틴 완성",
  },
];

const SPECIES_OPTIONS: {
  key: PetSpecies;
  name: string;
  desc: string;
}[] = [
  { key: "cat", name: "고양이 (모디)", desc: "차분하고 꼼꼼한 공부 메이트" },
  { key: "dog", name: "강아지 (루비)", desc: "에너지 넘치고 든든한 페이스메이커" },
  { key: "owl", name: "부엉이 (올리)", desc: "지혜롭고 밤낮없이 챙겨주는 조언자" },
  { key: "rabbit", name: "토끼 (토토)", desc: "부지런하고 깡충깡충 실천하는 친구" },
];

export function GoalCreateSheet({
  visible = true,
  onClose,
  onCreateGoal,
}: GoalCreateSheetProps) {
  const [selectedCategory, setSelectedCategory] = useState<GoalCategory>("study");
  const [selectedSpecies, setSelectedSpecies] = useState<PetSpecies>("cat");
  const [petName, setPetName] = useState("모디");
  const [title, setTitle] = useState("정보처리기사 4주 완성");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!visible) return null;

  const handleCategoryChange = (cat: GoalCategory) => {
    setSelectedCategory(cat);
    const catData = CATEGORIES.find((c) => c.key === cat);
    if (catData) {
      setSelectedSpecies(catData.defaultSpecies);
      setPetName(catData.defaultName);
      setTitle(catData.defaultTitle);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!petName.trim()) {
      setErrorMessage("펫의 이름을 입력해주세요!");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await onCreateGoal({
        category: selectedCategory,
        petSpecies: selectedSpecies,
        petName: petName.trim(),
        title: title.trim() || undefined,
      });

      if (!res.success) {
        setErrorMessage(res.error || "목표 생성에 실패했습니다.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-sheet" style={{ maxHeight: "88vh" }}>
        {/* Header */}
        <div className="sheet-header">
          <div className="sheet-title">
            <img
              src="/assets/icon_plus.png"
              alt=""
              className="icon-pixel-md"
              style={{ marginRight: 6 }}
            />
            <span>새 목표 & 펫 입양하기</span>
          </div>
          <button
            type="button"
            className="btn-sheet-close"
            onClick={onClose}
            title="닫기"
          >
            <img src="/assets/icon_close.png" alt="닫기" className="icon-pixel-sm" />
          </button>
        </div>

        {errorMessage && (
          <div
            style={{
              padding: "8px 12px",
              background: "var(--px-peach)",
              borderBottom: "1px solid var(--px-ink)",
              fontSize: "11.5px",
              fontWeight: 700,
              color: "var(--px-ink)",
              textAlign: "center",
            }}
          >
            ⚠️ {errorMessage}
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="sheet-scroll-body" style={{ padding: "14px" }}>
          {/* Step 1: Category */}
          <div style={{ marginBottom: "16px" }}>
            <label
              style={{
                display: "block",
                fontSize: "12px",
                fontWeight: 800,
                color: "var(--px-ink)",
                marginBottom: "6px",
              }}
            >
              1. 달성하고 싶은 목표 분야를 선택하세요
            </label>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: 8,
              }}
            >
              {CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.key;
                return (
                  <div
                    key={cat.key}
                    onClick={() => handleCategoryChange(cat.key)}
                    role="button"
                    tabIndex={0}
                    style={{
                      padding: "8px 10px",
                      background: isSelected ? "var(--px-honey)" : "var(--px-cream)",
                      border: isSelected ? "2px solid var(--px-ink)" : "1px solid var(--px-ink)",
                      boxShadow: isSelected ? "2px 2px 0 var(--px-ink)" : "none",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ fontWeight: 800, fontSize: "12px", color: "var(--px-ink)" }}>
                      {cat.name}
                    </div>
                    <div style={{ fontSize: "10px", color: "var(--px-dark-grey)", marginTop: 2 }}>
                      {cat.desc}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 2: Pet Species */}
          <div style={{ marginBottom: "16px" }}>
            <label
              style={{
                display: "block",
                fontSize: "12px",
                fontWeight: 800,
                color: "var(--px-ink)",
                marginBottom: "6px",
              }}
            >
              2. 함께할 펫 친구를 골라주세요
            </label>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, 1fr)",
                gap: 8,
              }}
            >
              {SPECIES_OPTIONS.map((sp) => {
                const isSelected = selectedSpecies === sp.key;
                return (
                  <div
                    key={sp.key}
                    onClick={() => setSelectedSpecies(sp.key)}
                    role="button"
                    tabIndex={0}
                    style={{
                      padding: "8px",
                      background: isSelected ? "var(--px-lamp)" : "var(--px-cream)",
                      border: isSelected ? "2px solid var(--px-ink)" : "1px solid var(--px-ink)",
                      boxShadow: isSelected ? "2px 2px 0 var(--px-ink)" : "none",
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        background: "var(--px-white)",
                        border: "1px solid var(--px-ink)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      <img
                        src={`/assets/pet_${sp.key}_idle.png`}
                        alt=""
                        style={{
                          width: 38,
                          height: 38,
                          objectFit: "cover",
                          objectPosition: "0 0",
                          imageRendering: "pixelated",
                        }}
                      />
                    </div>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: "11.5px", color: "var(--px-ink)" }}>
                        {sp.name}
                      </div>
                      <div style={{ fontSize: "9.5px", color: "var(--px-dark-grey)" }}>
                        {sp.desc}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Step 3: Pet Name & Goal Title */}
          <div style={{ marginBottom: "16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: 800,
                  color: "var(--px-ink)",
                  marginBottom: "4px",
                }}
              >
                3. 펫 이름
              </label>
              <input
                type="text"
                value={petName}
                onChange={(e) => setPetName(e.target.value)}
                placeholder="펫 이름을 지어주세요 (예: 모디)"
                maxLength={12}
                disabled={isSubmitting}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  fontSize: "12px",
                  border: "1px solid var(--px-ink)",
                  outline: "none",
                  fontFamily: "inherit",
                }}
              />
            </div>

            <div>
              <label
                style={{
                  display: "block",
                  fontSize: "12px",
                  fontWeight: 800,
                  color: "var(--px-ink)",
                  marginBottom: "4px",
                }}
              >
                4. 목표 제목
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="목표 제목 (예: 정보처리기사 4주 완성)"
                maxLength={30}
                disabled={isSubmitting}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  fontSize: "12px",
                  border: "1px solid var(--px-ink)",
                  outline: "none",
                  fontFamily: "inherit",
                }}
              />
            </div>
          </div>

          {/* Submit */}
          <button
            type="submit"
            disabled={isSubmitting || !petName.trim()}
            style={{
              width: "100%",
              padding: "12px",
              background: "var(--px-honey)",
              color: "var(--px-ink)",
              border: "2px solid var(--px-ink)",
              boxShadow: "2px 2px 0 var(--px-ink)",
              fontWeight: 900,
              fontSize: "13px",
              cursor: isSubmitting ? "wait" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <img src="/assets/icon_check.png" alt="" className="icon-pixel-sm" />
            <span>{isSubmitting ? "입양 진행 중..." : "펫 입양하고 목표 인터뷰 시작하기"}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
