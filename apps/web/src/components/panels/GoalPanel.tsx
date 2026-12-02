"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  adjustGoalPlan,
  completeTask,
  confirmGoalPlan,
  createGoalPlan,
  createPetTask,
  deleteTask,
  formatApiError,
  getPetPlan,
  getPetSchedule,
  savePetSchedule,
} from "@/lib/apiClient";
import type { SafetyModalState, SpeechBubbleState } from "@/hooks/useGameState";
import type { GoalPlanSummary } from "@/lib/llm/agent";
import type { GoalPlanDraft } from "@/lib/llm/templates";
import type { PetSummary } from "@/lib/pets";
import type { TaskSummary } from "@/lib/tasks";
import type { VfxKind } from "@/scene/petBillboard";
import { PixelIcon } from "../hud/PixelIcon";
import { shouldApplyAsyncResult } from "./EvolutionPanel";

export function buildPlanChecklistSummary(
  tasks: Array<{ status: string }>
): { done: number; total: number } {
  const total = tasks.length;
  const done = tasks.filter((task) => task.status === "done").length;
  return { done, total };
}

export interface NormalizedPlanPhase {
  phase: number;
  title: string;
  tasks: Array<{ title: string; difficulty?: number }>;
}

/** Ensures seeded or partial GoalPlan drafts always expose an array of tasks per phase. */
export function normalizePlanPhases(
  draft:
    | {
        phases?: Array<{
          phase?: number;
          title?: string;
          tasks?: Array<{ title: string; difficulty?: number }>;
        }>;
      }
    | null
    | undefined
): NormalizedPlanPhase[] {
  if (!draft || !Array.isArray(draft.phases)) {
    return [];
  }
  return draft.phases.map((p, idx) => ({
    phase: typeof p.phase === "number" ? p.phase : idx + 1,
    title: typeof p.title === "string" ? p.title : `Phase ${idx + 1}`,
    tasks: Array.isArray(p.tasks) ? p.tasks : [],
  }));
}

export function createInitialGoalPanelState(): {
  plan: GoalPlanSummary | null;
  draft: GoalPlanDraft | null;
  tasks: TaskSummary[];
  goalTitleInput: string;
  adjustInput: string;
  newTaskTitle: string;
  reflectionText: string;
  proofFile: File | null;
} {
  return {
    plan: null,
    draft: null,
    tasks: [],
    goalTitleInput: "",
    adjustInput: "",
    newTaskTitle: "",
    reflectionText: "",
    proofFile: null,
  };
}

export interface GoalPanelProps {
  nickname: string;
  pet: PetSummary | null;
  pets: PetSummary[];
  proofTask: TaskSummary | null;
  refreshKey?: number;
  onProofTaskChange: (task: TaskSummary | null) => void;
  onSelectPet: (petId: number) => void;
  onRefresh: () => Promise<void>;
  onTriggerVfx: (petId: number, kind: VfxKind) => void;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onTriggerSafety: (modal: SafetyModalState) => void;
  onError: (msg: string) => void;
}

const WEEKLY_PRESETS = ["매일 20분", "주 3회 1시간", "주 5회 30분", "주말 집중"];

export function GoalPanel({
  nickname,
  pet,
  pets,
  proofTask,
  refreshKey = 0,
  onProofTaskChange,
  onSelectPet,
  onRefresh,
  onTriggerVfx,
  onShowBubble,
  onTriggerSafety,
  onError,
}: GoalPanelProps) {
  const initialState = useMemo(() => createInitialGoalPanelState(), []);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<GoalPlanSummary | null>(initialState.plan);
  const [draft, setDraft] = useState<GoalPlanDraft | null>(initialState.draft);
  const [tasks, setTasks] = useState<TaskSummary[]>(initialState.tasks);

  const [goalTitleInput, setGoalTitleInput] = useState(
    initialState.goalTitleInput
  );
  const [weeklyPace, setWeeklyPace] = useState("매일 20분");
  const [adjustInput, setAdjustInput] = useState(initialState.adjustInput);
  const [newTaskTitle, setNewTaskTitle] = useState(initialState.newTaskTitle);
  const [newTaskDifficulty, setNewTaskDifficulty] = useState<1 | 2 | 3>(1);

  const [reflectionText, setReflectionText] = useState(
    initialState.reflectionText
  );
  const [proofFile, setProofFile] = useState<File | null>(
    initialState.proofFile
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [showPlanSetup, setShowPlanSetup] = useState(false);
  const [scheduleText, setScheduleText] = useState("");
  const [scheduleSubjects, setScheduleSubjects] = useState("");
  const [scheduleFileName, setScheduleFileName] = useState<string | null>(null);
  const [scheduleFilePath, setScheduleFilePath] = useState<string | null>(null);
  const [scheduleNotice, setScheduleNotice] = useState<string | null>(null);
  const [scheduleDragOver, setScheduleDragOver] = useState(false);
  const scheduleFileRef = useRef<HTMLInputElement | null>(null);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onProofTaskChangeRef = useRef(onProofTaskChange);
  onProofTaskChangeRef.current = onProofTaskChange;
  const activePetIdRef = useRef<number | null>(pet?.id ?? null);
  activePetIdRef.current = pet?.id ?? null;

  useEffect(() => {
    const reset = createInitialGoalPanelState();
    setPlan(reset.plan);
    setDraft(reset.draft);
    setTasks(reset.tasks);
    setGoalTitleInput(reset.goalTitleInput);
    setAdjustInput(reset.adjustInput);
    setNewTaskTitle(reset.newTaskTitle);
    setReflectionText(reset.reflectionText);
    setProofFile(reset.proofFile);
    setShowPlanSetup(false);
    setScheduleText("");
    setScheduleSubjects("");
    setScheduleFileName(null);
    setScheduleFilePath(null);
    setScheduleNotice(null);
    onProofTaskChangeRef.current(null);
  }, [pet?.id]);

  const isCompanion = pet?.category === "companion";
  const isSchedule = pet?.category === "schedule";
  const canManageTasks = Boolean(
    pet && (pet.track === "goal" || pet.category === "companion")
  );

  const loadData = useCallback(
    async (isCancelled?: () => boolean) => {
      if (!pet || !canManageTasks) {
        setPlan(null);
        setDraft(null);
        setTasks([]);
        return;
      }
      const requestPetId = pet.id;
      setLoading(true);
      try {
        const [res, schedRes] = await Promise.all([
          getPetPlan(nickname, requestPetId),
          pet.category === "schedule"
            ? getPetSchedule(nickname, requestPetId).catch(() => null)
            : Promise.resolve(null),
        ]);
        if (
          isCancelled?.() ||
          !shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          return;
        }
        setPlan(res.plan);
        setDraft(res.plan?.plan ?? null);
        setTasks(res.tasks);
        setShowPlanSetup(!isCompanion && !res.plan);
        if (res.plan?.goalTitle) {
          const nextTitle = res.plan.goalTitle;
          setGoalTitleInput((prev) => prev || nextTitle);
        }
        if (schedRes?.schedule) {
          setScheduleText(schedRes.schedule.timetableSummary);
          setScheduleSubjects(schedRes.schedule.focusSubjects);
          setScheduleFileName(schedRes.schedule.fileName);
          setScheduleFilePath(schedRes.schedule.filePath);
        }
      } catch (err) {
        if (
          !isCancelled?.() &&
          shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          onErrorRef.current(formatApiError(err));
        }
      } finally {
        if (
          !isCancelled?.() &&
          shouldApplyAsyncResult(requestPetId, activePetIdRef.current)
        ) {
          setLoading(false);
        }
      }
    },
    [nickname, pet, canManageTasks, isCompanion]
  );

  useEffect(() => {
    let cancelled = false;
    void loadData(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [pet?.id, pet?.track, nickname, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSafetyBlock = (res: {
    safetyBlocked?: boolean;
    safetyKind?: "crisis" | "eating_disorder" | "minor_diet";
    message?: string;
    reason?: string;
  }): boolean => {
    if (!res.safetyBlocked) return false;
    onTriggerSafety({
      open: true,
      kind:
        res.safetyKind === "eating_disorder" || res.safetyKind === "minor_diet"
          ? "eating_disorder"
          : "crisis",
      message:
        res.message ||
        res.reason ||
        "안전 정책상 해당 목표는 생성할 수 없습니다. 건강한 습관 목표를 선택해 주세요.",
    });
    return true;
  };

  if (!pet) {
    return (
      <div className="panel-empty font-copy">
        <p>먼저 상단에서 AI 펫을 입양하거나 선택해 주세요.</p>
      </div>
    );
  }

  if (!canManageTasks) {
    const goalPets = pets.filter(
      (p) => p.track === "goal" || p.category === "companion"
    );
    return (
      <div className="panel-section">
        <div className="panel-notice font-copy">
          <p style={{ margin: 0 }}>
            현재 선택한 <strong>{pet.name}</strong>은 라이프(사주·궁합) 트랙 펫이에요.
          </p>
          <p style={{ margin: "6px 0 0", color: "var(--text-muted)" }}>
            목표 플랜과 오늘 할 일은 목표 트랙 또는 반려동물·공부 동반자 펫에서 관리할 수 있습니다.
          </p>
        </div>
        {goalPets.length > 0 ? (
          <div className="field-block">
            <span className="field-label font-pixel">루틴 관리 펫으로 전환</span>
            <div className="chip-grid">
              {goalPets.map((gp) => (
                <button
                  key={gp.id}
                  type="button"
                  className="pixel-chip font-pixel"
                  onClick={() => onSelectPet(gp.id)}
                >
                  {gp.name} (Lv.{gp.level})
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  // Sub-view: Proof Bonus (+50%) Modal/Drawer
  if (proofTask) {
    const handleSubmitProof = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!reflectionText.trim() && !proofFile) {
        onErrorRef.current("한 줄 소감 또는 인증 이미지 중 하나 이상 입력해 주세요.");
        return;
      }
      setBusyAction(`proof-${proofTask.id}`);
      try {
        const res = await completeTask(nickname, proofTask.id, {
          reflectionText: reflectionText.trim() || undefined,
          proofImage: proofFile,
        });
        onTriggerVfx(pet.id, "celebrate");
        onShowBubble({
          petId: pet.id,
          petName: pet.name,
          text: `"${proofTask.title}" 인증 완료! +${res.rewardPoints}P, +${res.rewardXp}XP 보너스를 받았어!`,
          factBadge: "인증 보너스 +50%",
          isThinking: false,
          isProactive: false,
        });
        setReflectionText("");
        setProofFile(null);
        onProofTaskChange(null);
        await Promise.all([loadData(), onRefresh()]);
      } catch (err) {
        onErrorRef.current(formatApiError(err));
      } finally {
        setBusyAction(null);
      }
    };

    return (
      <form className="panel-section" onSubmit={handleSubmitProof}>
        <div className="panel-card panel-card--accent">
          <div className="panel-card__eyebrow font-pixel">
            인증 보너스 +50%
          </div>
          <h3 className="panel-card__title font-copy">{proofTask.title}</h3>
          <p className="panel-card__meta font-copy">
            기본 {proofTask.points}P → 인증 시 최대{" "}
            {Math.round(proofTask.points * 1.5)}P + 보너스 XP 지급
          </p>
        </div>

        <label className="field-block">
          <span className="field-label font-pixel">한 줄 소감 / 실행 메모</span>
          <textarea
            className="pixel-input font-copy"
            rows={3}
            maxLength={300}
            value={reflectionText}
            onChange={(e) => setReflectionText(e.target.value)}
            placeholder="오늘 실행하면서 느낀 점이나 달성 기록을 한 줄로 남겨 보세요."
          />
        </label>

        <div className="field-block">
          <span className="field-label font-pixel">
            인증 사진 (PNG / JPEG / WebP)
          </span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="pixel-file-input font-copy"
            onChange={(e) => setProofFile(e.target.files?.[0] ?? null)}
          />
          {proofFile ? (
            <div className="file-pill font-copy">
              <span>{proofFile.name}</span>
              <button
                type="button"
                className="pixel-btn pixel-btn--ghost"
                style={{ padding: "0 10px" }}
                onClick={() => setProofFile(null)}
              >
                제거
              </button>
            </div>
          ) : null}
        </div>

        <div className="panel-actions-row">
          <button
            type="button"
            className="pixel-btn pixel-btn--ghost font-pixel"
            onClick={() => onProofTaskChange(null)}
            disabled={busyAction !== null}
          >
            취소
          </button>
          <button
            type="submit"
            className="pixel-btn pixel-btn--amber font-pixel"
            disabled={busyAction !== null}
          >
            <PixelIcon name="sparkle" size={14} />
            <span>
              {busyAction === `proof-${proofTask.id}`
                ? "인증 등록 중..."
                : "인증 완료 +50% 받기"}
            </span>
          </button>
        </div>
      </form>
    );
  }

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = goalTitleInput.trim() || `${pet.name} 목표 달성`;
    setBusyAction("create-plan");
    try {
      const res = await createGoalPlan(nickname, pet.id, {
        goalTitle: title,
        answers: {
          weeklyPace,
          focusNote: title,
        },
      });
      if (handleSafetyBlock(res)) return;
      if (res.plan) setPlan(res.plan);
      if (res.draft) setDraft(res.draft);
      setShowPlanSetup(false);
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: `"${title}" 맞춤 플랜 초안을 만들었어! 단계별 할 일을 확인하고 확정해 보자.`,
        factBadge: "플랜 초안 생성",
        isThinking: false,
        isProactive: false,
      });
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleAdjustPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const instruction = adjustInput.trim();
    if (!instruction) return;
    setBusyAction("adjust-plan");
    try {
      const res = await adjustGoalPlan(nickname, pet.id, instruction, plan?.id);
      if (handleSafetyBlock(res)) return;
      if (res.plan) setPlan(res.plan);
      if (res.draft) setDraft(res.draft);
      setAdjustInput("");
      await loadData();
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmPlan = async () => {
    if (!draft && !plan) return;
    setBusyAction("confirm-plan");
    try {
      const res = await confirmGoalPlan(nickname, pet.id, {
        plan: draft ?? undefined,
        planId: plan?.id,
      });
      if (handleSafetyBlock(res)) return;
      if (res.plan) setPlan(res.plan);
      setTasks(res.tasks);
      onTriggerVfx(pet.id, "celebrate");
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: `목표 플랜을 확정했어! 오늘부터 ${res.tasks.length}개 할 일을 하나씩 깨 보자!`,
        factBadge: "플랜 확정",
        isThinking: false,
        isProactive: false,
      });
      await onRefresh();
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title) return;
    setBusyAction("add-task");
    try {
      await createPetTask(nickname, pet.id, {
        title,
        difficulty: newTaskDifficulty,
      });
      setNewTaskTitle("");
      await Promise.all([loadData(), onRefresh()]);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleQuickComplete = async (task: TaskSummary) => {
    setBusyAction(`done-${task.id}`);
    try {
      const res = await completeTask(nickname, task.id);
      onTriggerVfx(pet.id, "celebrate");
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: `"${task.title}" 완료! +${res.rewardPoints}P, +${res.rewardXp}XP를 얻었어!`,
        factBadge: res.evolvedEligible ? "진화 가능!" : "태스크 완료",
        isThinking: false,
        isProactive: false,
      });
      await Promise.all([loadData(), onRefresh()]);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    setBusyAction(`del-${taskId}`);
    try {
      await deleteTask(nickname, taskId);
      await Promise.all([loadData(), onRefresh()]);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleScheduleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setBusyAction("schedule-file");
    setScheduleNotice("시간표 파일 분석 중...");
    try {
      const res = await savePetSchedule(nickname, pet.id, {
        file,
        timetableSummary: scheduleText.trim() || undefined,
        focusSubjects: scheduleSubjects.trim() || undefined,
      });
      setScheduleText(res.schedule.timetableSummary);
      setScheduleSubjects(res.schedule.focusSubjects);
      setScheduleFileName(res.schedule.fileName);
      setScheduleFilePath(res.schedule.filePath);
      const ocrStatus = "parsedFile" in res ? res.parsedFile?.ocrStatus : undefined;
      setScheduleNotice(
        ocrStatus === "vision"
          ? "이미지에서 시간표를 읽어 저장했어요. 필요하면 수정 후 저장해 주세요."
          : ocrStatus === "parsed"
            ? "시간표 파일 내용을 불러와 저장했어요."
            : "이미지 파일을 첨부했어요. 핵심 일정만 아래에 적어 저장하면 더 정확해요."
      );
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: "시간표 파일을 확인해 저장했어! 이제 채팅에서 빈 시간 공부 추천을 바로 물어봐도 돼.",
        factBadge: "시간표 저장됨",
        isThinking: false,
        isProactive: false,
      });
    } catch (err) {
      setScheduleNotice(null);
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyAction(null);
      if (scheduleFileRef.current) scheduleFileRef.current.value = "";
    }
  };

  const handleSchedulePaste = (e: React.ClipboardEvent) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const fileItem = items.find(
      (item) => item.kind === "file" && Boolean(item.getAsFile())
    );
    if (fileItem) {
      const file = fileItem.getAsFile();
      if (file) {
        e.preventDefault();
        void handleScheduleFile(file);
      }
    }
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction("schedule-save");
    setScheduleNotice(null);
    try {
      const res = await savePetSchedule(nickname, pet.id, {
        timetableSummary: scheduleText.trim(),
        focusSubjects: scheduleSubjects.trim(),
        fileName: scheduleFileName,
        filePath: scheduleFilePath,
      });
      setScheduleText(res.schedule.timetableSummary);
      setScheduleSubjects(res.schedule.focusSubjects);
      setScheduleFileName(res.schedule.fileName);
      setScheduleFilePath(res.schedule.filePath);
      setScheduleNotice("시간표를 저장했어요.");
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyAction(null);
    }
  };

  const summary = buildPlanChecklistSummary(tasks);
  const progressPct =
    summary.total > 0 ? Math.round((summary.done / summary.total) * 100) : 0;

  return (
    <div className="panel-section">
      {/* Summary Header */}
      <div className="panel-card">
        <div className="panel-card__row">
          <div>
            <div className="panel-card__eyebrow font-pixel">
              {pet.name} · Lv.{pet.level} · {pet.streak}일 연속
            </div>
            <h3 className="panel-card__title font-copy">
              {plan?.goalTitle ??
                (isCompanion
                  ? "반려동물 돌봄 & 훈련 루틴"
                  : isSchedule
                    ? "학교·학원 시간표 맞춤 추천"
                    : "아직 설정된 목표 플랜이 없어요")}
            </h3>
          </div>
          {!isCompanion ? (
            <button
              type="button"
              className="pixel-btn pixel-btn--ghost font-pixel"
              onClick={() => setShowPlanSetup((prev) => !prev)}
            >
              <PixelIcon name="edit" size={14} />
              <span>{showPlanSetup ? "닫기" : "새 플랜"}</span>
            </button>
          ) : null}
        </div>

        <div className="pixel-progress" style={{ marginTop: 8 }}>
          <div className="pixel-progress__meta font-pixel">
            <span>오늘 체크리스트</span>
            <span>
              {summary.done} / {summary.total} ({progressPct}%)
            </span>
          </div>
          <div className="pixel-progress__track">
            <div
              className="pixel-progress__fill"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* School / Academy Timetable Card */}
      {isSchedule ? (
        <form className="panel-card" onSubmit={handleSaveSchedule}>
          <div className="panel-card__eyebrow font-pixel">
            학교·학원 시간표 파일 붙여넣기 · 첨부
          </div>
          <div
            className={`schedule-dropzone ${scheduleDragOver ? "is-drag-over" : ""}`}
            onPaste={handleSchedulePaste}
            onDragOver={(e) => {
              e.preventDefault();
              setScheduleDragOver(true);
            }}
            onDragLeave={() => setScheduleDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setScheduleDragOver(false);
              void handleScheduleFile(e.dataTransfer.files?.[0]);
            }}
          >
            <div className="schedule-dropzone__bar">
              <span className="font-copy" style={{ fontSize: 12 }}>
                시간표 이미지·CSV·TXT·ICS 파일을 드래그하거나 Cmd+V로 붙여넣으세요
              </span>
              <input
                ref={scheduleFileRef}
                type="file"
                accept="image/*,.txt,.csv,.ics,.md,.json"
                className="sr-only-input"
                onChange={(e) => void handleScheduleFile(e.target.files?.[0])}
              />
              <button
                type="button"
                className="pixel-btn pixel-btn--ghost font-pixel"
                disabled={busyAction !== null}
                onClick={() => scheduleFileRef.current?.click()}
              >
                {busyAction === "schedule-file" ? "분석 중..." : "+ 파일 첨부"}
              </button>
            </div>

            {scheduleFileName ? (
              <div className="file-pill font-copy">
                <span>{scheduleFileName}</span>
                <button
                  type="button"
                  className="pixel-btn pixel-btn--ghost"
                  style={{ padding: "0 8px" }}
                  onClick={() => {
                    setScheduleFileName(null);
                    setScheduleFilePath(null);
                  }}
                >
                  제거
                </button>
              </div>
            ) : null}

            {scheduleFilePath ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={scheduleFilePath}
                alt="저장된 시간표 이미지"
                className="schedule-dropzone__thumb"
              />
            ) : null}

            <textarea
              className="pixel-input font-copy schedule-textarea"
              value={scheduleText}
              onChange={(e) => setScheduleText(e.target.value)}
              onPaste={handleSchedulePaste}
              placeholder="예: 평일 09~16시 학교, 월수금 18~20시 수학학원, 화목 17~19시 영어학원"
              maxLength={1500}
              aria-label="학교·학원 시간표 내용"
            />
          </div>

          <input
            type="text"
            className="pixel-input font-copy"
            value={scheduleSubjects}
            onChange={(e) => setScheduleSubjects(e.target.value)}
            placeholder="집중 과목·목표 (예: 수학 복습, 영단어)"
            maxLength={120}
            aria-label="집중 과목"
          />

          {scheduleNotice ? (
            <p className="panel-card__meta font-copy" style={{ margin: 0 }}>
              {scheduleNotice}
            </p>
          ) : null}

          <button
            type="submit"
            className="pixel-btn pixel-btn--mint font-pixel"
            disabled={busyAction !== null}
          >
            {busyAction === "schedule-save" ? "저장 중..." : "시간표 저장"}
          </button>
        </form>
      ) : null}

      {/* Onboarding Quick Setup / AI Plan Generator */}
      {!isCompanion && showPlanSetup ? (
        <form className="panel-card" onSubmit={handleGeneratePlan}>
          <div className="panel-card__eyebrow font-pixel">
            목표 온보딩 빠른 설정
          </div>
          <label className="field-block">
            <span className="field-label font-pixel">달성하고 싶은 목표</span>
            <input
              type="text"
              className="pixel-input font-copy"
              maxLength={80}
              value={goalTitleInput}
              onChange={(e) => setGoalTitleInput(e.target.value)}
              placeholder="예: 정보처리기사 필기 한 번에 합격하기"
            />
          </label>

          <div className="field-block">
            <span className="field-label font-pixel">희망 루틴 강도</span>
            <div className="chip-grid">
              {WEEKLY_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`pixel-chip font-pixel ${
                    weeklyPace === preset ? "is-active" : ""
                  }`}
                  onClick={() => setWeeklyPace(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            className="pixel-btn pixel-btn--mint font-pixel"
            disabled={busyAction !== null}
          >
            <PixelIcon name="sparkle" size={14} />
            <span>
              {busyAction === "create-plan"
                ? "AI 플랜 설계 중..."
                : "AI 목표 플랜 생성"}
            </span>
          </button>
        </form>
      ) : null}

      {/* Draft / Active Plan Preview & Adjustment */}
      {draft ? (
        <div className="panel-card">
          <div className="panel-card__row">
            <span className="panel-card__eyebrow font-pixel">
              {plan?.status === "draft" ? "플랜 초안 (미확정)" : "활성 로드맵"}
            </span>
            {plan?.status === "draft" ? (
              <button
                type="button"
                className="pixel-btn pixel-btn--mint font-pixel"
                onClick={handleConfirmPlan}
                disabled={busyAction !== null}
              >
                {busyAction === "confirm-plan"
                  ? "확정 중..."
                  : "플랜 확정 & 할 일 등록"}
              </button>
            ) : null}
          </div>

          {draft.advice ? (
            <p className="panel-card__meta font-copy" style={{ margin: "6px 0" }}>
              {draft.advice}
            </p>
          ) : null}

          <div className="plan-phase-list">
            {normalizePlanPhases(draft).map((phase) => (
              <div key={phase.phase} className="plan-phase-item">
                <div className="plan-phase-item__head font-pixel">
                  Phase {phase.phase}. {phase.title}
                </div>
                {phase.tasks.length > 0 ? (
                  <ul className="plan-phase-item__tasks font-copy">
                    {phase.tasks.map((t, idx) => (
                      <li key={`${phase.phase}-${idx}`}>
                        <span>{t.title}</span>
                        <span className="diff-tag font-pixel">
                          Lv.{t.difficulty ?? 1}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>

          <form className="inline-form" onSubmit={handleAdjustPlan}>
            <input
              type="text"
              className="pixel-input font-copy"
              maxLength={200}
              value={adjustInput}
              onChange={(e) => setAdjustInput(e.target.value)}
              placeholder="예: 난이도를 조금 낮추고 주말 복습을 넣어줘"
            />
            <button
              type="submit"
              className="pixel-btn font-pixel"
              disabled={busyAction !== null || !adjustInput.trim()}
            >
              {busyAction === "adjust-plan" ? "조정 중..." : "조정"}
            </button>
          </form>
        </div>
      ) : null}

      {/* Today Tasks Checklist + Quick Add */}
      <div className="panel-card">
        <div className="panel-card__eyebrow font-pixel">오늘 할 일 목록</div>

        <form className="task-add-form" onSubmit={handleAddTask}>
          <input
            type="text"
            className="pixel-input font-copy"
            maxLength={120}
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
            placeholder="직접 할 일 추가..."
          />
          <div className="task-add-form__controls">
            <div className="diff-select" role="group" aria-label="난이도">
              {([1, 2, 3] as const).map((diff) => (
                <button
                  key={diff}
                  type="button"
                  className={`pixel-chip font-pixel ${
                    newTaskDifficulty === diff ? "is-active" : ""
                  }`}
                  onClick={() => setNewTaskDifficulty(diff)}
                >
                  {diff === 1 ? "쉬움" : diff === 2 ? "보통" : "도전"}
                </button>
              ))}
            </div>
            <button
              type="submit"
              className="pixel-btn pixel-btn--mint font-pixel"
              disabled={busyAction !== null || !newTaskTitle.trim()}
            >
              <PixelIcon name="plus" size={14} />
              <span>추가</span>
            </button>
          </div>
        </form>

        {loading ? (
          <p className="panel-card__meta font-copy">할 일을 불러오는 중...</p>
        ) : tasks.length === 0 ? (
          <p className="panel-card__meta font-copy">
            등록된 할 일이 아직 없어요. AI 플랜을 확정하거나 직접 할 일을 추가해 보세요.
          </p>
        ) : (
          <div className="task-list">
            {tasks.map((task) => {
              const isDone = task.status === "done";
              return (
                <div
                  key={task.id}
                  className={`task-row ${isDone ? "is-done" : ""}`}
                >
                  <div className="task-row__info">
                    <div className="task-row__title font-copy">
                      {task.title}
                    </div>
                    <div className="task-row__meta font-pixel">
                      <span>+{task.points}P</span>
                      <span>·</span>
                      <span>난이도 {task.difficulty}</span>
                      {isDone ? (
                        <span className="status-tag status-tag--mint">완료</span>
                      ) : null}
                      {task.proofImagePath || task.reflectionText ? (
                        <span className="status-tag status-tag--amber">
                          인증됨
                        </span>
                      ) : null}
                    </div>
                    {task.reflectionText ? (
                      <p className="task-row__reflection font-copy">
                        메모: {task.reflectionText}
                      </p>
                    ) : null}
                  </div>

                  {!isDone ? (
                    <div className="task-row__actions">
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--mint font-pixel"
                        disabled={busyAction !== null}
                        onClick={() => void handleQuickComplete(task)}
                      >
                        완료
                      </button>
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--amber font-pixel"
                        disabled={busyAction !== null}
                        onClick={() => {
                          setReflectionText("");
                          setProofFile(null);
                          onProofTaskChange(task);
                        }}
                      >
                        인증 보너스 +50%
                      </button>
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--ghost icon-only-btn"
                        aria-label="할 일 삭제"
                        disabled={busyAction !== null}
                        onClick={() => void handleDeleteTask(task.id)}
                      >
                        <PixelIcon name="close" size={12} />
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
