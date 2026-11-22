"use client";

import React, { useState, useEffect } from "react";
import type { GameClient, PlanResult } from "@/lib/gameClient";
import type { InterviewQuestion, PlanDraft, GoalSummary } from "@/lib/contractTypes";
import { ReplyChips } from "@/components/bubble/ReplyChips";

export interface InterviewFlowProps {
  client: GameClient;
  nickname: string;
  goalId: number;
  petName: string;
  petSpecies: string;
  onPlanReady: (plan: PlanDraft) => void;
  onClose: () => void;
  onError: (error: string) => void;
}

export function InterviewFlow({
  client,
  nickname,
  goalId,
  petName,
  petSpecies,
  onPlanReady,
  onClose,
  onError,
}: InterviewFlowProps) {
  const [currentQuestion, setCurrentQuestion] = useState<InterviewQuestion | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isThinking, setIsThinking] = useState(false);
  const [customAnswer, setCustomAnswer] = useState("");
  const [history, setHistory] = useState<{ question: string; answer: string }[]>([]);

  // Load first / next question
  const fetchNextQuestion = async (key?: string, answer?: string) => {
    try {
      setIsLoading(true);
      const res = await client.interview(goalId, nickname, key, answer);
      if (res.done || !res.next) {
        // Interview complete -> generate plan
        setIsThinking(true);
        setCurrentQuestion(null);
        try {
          const planRes: PlanResult = await client.getPlan(goalId, nickname);
          setIsThinking(false);
          onPlanReady(planRes.plan);
        } catch (err: unknown) {
          setIsThinking(false);
          onError(err instanceof Error ? err.message : "계획 생성 중 오류가 발생했습니다.");
        }
        return;
      }

      setCurrentQuestion(res.next);
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : "인터뷰 질문을 가져오지 못했습니다.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNextQuestion();
  }, [goalId]);

  const handleSelectOption = async (optionLabel: string) => {
    if (!currentQuestion) return;
    const qText = currentQuestion.question;
    const qKey = currentQuestion.key;
    setHistory((prev) => [...prev, { question: qText, answer: optionLabel }]);
    await fetchNextQuestion(qKey, optionLabel);
  };

  const handleCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customAnswer.trim();
    if (!trimmed || !currentQuestion) return;
    const qText = currentQuestion.question;
    const qKey = currentQuestion.key;
    setCustomAnswer("");
    setHistory((prev) => [...prev, { question: qText, answer: trimmed }]);
    await fetchNextQuestion(qKey, trimmed);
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
              src={`/assets/pet_${petSpecies}_talk.png`}
              alt=""
              style={{
                width: 20,
                height: 20,
                objectFit: "cover",
                objectPosition: "0 0",
                imageRendering: "pixelated",
                marginRight: 6,
              }}
            />
            <span>{petName}와의 맞춤 계획 인터뷰</span>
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

        {/* Scroll Body */}
        <div className="sheet-scroll-body" style={{ padding: "14px" }}>
          {/* Previous Questions & Answers */}
          {history.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: "12px" }}>
              {history.map((h, i) => (
                <div
                  key={i}
                  style={{
                    fontSize: "11px",
                    background: "var(--px-white)",
                    border: "1px dashed var(--px-grey)",
                    padding: "6px 8px",
                  }}
                >
                  <div style={{ color: "var(--px-dark-grey)" }}>Q: {h.question}</div>
                  <div style={{ fontWeight: 800, color: "var(--px-oak)", marginTop: 2 }}>
                    A: {h.answer}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Current Question / Thinking */}
          {isThinking ? (
            <div
              style={{
                textAlign: "center",
                padding: "30px 10px",
                background: "var(--px-cream)",
                border: "2px solid var(--px-ink)",
              }}
            >
              <div
                style={{
                  width: 56,
                  height: 56,
                  margin: "0 auto 12px",
                  position: "relative",
                  animation: "bounce 0.8s infinite alternate ease-in-out",
                }}
              >
                <img
                  src={`/assets/pet_${petSpecies}_talk.png`}
                  alt=""
                  style={{
                    width: 56,
                    height: 56,
                    objectFit: "cover",
                    objectPosition: "0 0",
                    imageRendering: "pixelated",
                  }}
                />
              </div>
              <div style={{ fontSize: "13px", fontWeight: 800, color: "var(--px-ink)", marginBottom: 4 }}>
                {petName}가 최적의 단계별 계획을 설계하고 있어요!
              </div>
              <div style={{ fontSize: "11px", color: "var(--px-dark-grey)" }}>
                규칙과 일정을 조합해 현실적인 로드맵을 만들고 있습니다...
              </div>
            </div>
          ) : isLoading ? (
            <div style={{ textAlign: "center", padding: "20px 0", color: "var(--px-dark-grey)", fontSize: "12px" }}>
              질문을 불러오는 중...
            </div>
          ) : currentQuestion ? (
            <div
              style={{
                background: "var(--px-cream)",
                border: "2px solid var(--px-ink)",
                padding: "12px",
                boxShadow: "2px 2px 0 var(--px-ink)",
              }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: "12px" }}>
                <img
                  src={`/assets/pet_${petSpecies}_talk.png`}
                  alt=""
                  style={{
                    width: 40,
                    height: 40,
                    objectFit: "cover",
                    objectPosition: "0 0",
                    imageRendering: "pixelated",
                    border: "1px solid var(--px-ink)",
                    background: "var(--px-white)",
                  }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: "11px", color: "var(--px-wood-mid)", fontWeight: 700 }}>
                    {petName}
                  </div>
                  <div style={{ fontSize: "12.5px", fontWeight: 800, color: "var(--px-ink)", marginTop: 2, lineHeight: 1.4 }}>
                    &quot;{currentQuestion.question}&quot;
                  </div>
                </div>
              </div>

              {/* Options */}
              {currentQuestion.options && currentQuestion.options.length > 0 && (
                <div style={{ marginTop: "10px" }}>
                  <div style={{ fontSize: "10.5px", fontWeight: 700, color: "var(--px-dark-grey)", marginBottom: 6 }}>
                    선택지 중 하나를 골라보세요:
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {currentQuestion.options.map((opt, oIdx) => (
                      <button
                        key={oIdx}
                        type="button"
                        onClick={() => handleSelectOption(opt.label)}
                        style={{
                          padding: "8px 12px",
                          background: "var(--px-white)",
                          border: "1px solid var(--px-ink)",
                          boxShadow: "1px 1px 0 var(--px-ink)",
                          fontSize: "11.5px",
                          fontWeight: 700,
                          cursor: "pointer",
                          color: "var(--px-ink)",
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Free Text Input */}
              <form onSubmit={handleCustomSubmit} style={{ marginTop: "14px", display: "flex", gap: 6 }}>
                <input
                  type="text"
                  value={customAnswer}
                  onChange={(e) => setCustomAnswer(e.target.value)}
                  placeholder="직접 입력하기 (예: 주 3회 1시간)"
                  maxLength={50}
                  style={{
                    flex: 1,
                    padding: "8px 10px",
                    fontSize: "11px",
                    border: "1px solid var(--px-ink)",
                    outline: "none",
                    fontFamily: "inherit",
                  }}
                />
                <button
                  type="submit"
                  disabled={!customAnswer.trim()}
                  style={{
                    padding: "8px 14px",
                    background: customAnswer.trim() ? "var(--px-honey)" : "var(--px-grey)",
                    color: "var(--px-ink)",
                    border: "1px solid var(--px-ink)",
                    boxShadow: customAnswer.trim() ? "1px 1px 0 var(--px-ink)" : "none",
                    fontSize: "11px",
                    fontWeight: 800,
                    cursor: customAnswer.trim() ? "pointer" : "not-allowed",
                  }}
                >
                  답변
                </button>
              </form>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
