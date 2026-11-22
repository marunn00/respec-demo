"use client";

import React, { useState, useEffect, useCallback, useTransition, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { galmuri11 } from "@/lib/fonts";
import { mockGameClient } from "@/lib/mockGameClient";
import type { GoalSummary, RoomPet, Task, PlanDraft } from "@/lib/contractTypes";
import type { PlacedRoomItem } from "@/components/types";
import { Scene } from "@/components/scene/Scene";
import { TopBar } from "@/components/hud/TopBar";
import { MissionCard } from "@/components/hud/MissionCard";
import { ActionBar, type ActiveTab } from "@/components/hud/ActionBar";
import { PetMenu } from "@/components/hud/PetMenu";
import { SpeechBubble } from "@/components/bubble/SpeechBubble";
import { ReplyChips } from "@/components/bubble/ReplyChips";
import { useTypewriter } from "@/components/bubble/useTypewriter";
import { TasksDrawer } from "@/components/sheets/TasksDrawer";
import { PlanSheet } from "@/components/sheets/PlanSheet";
import { LogSheet, type LogMessage } from "@/components/sheets/LogSheet";
import { placeBubble, type Rect, type Size } from "@/components/bubble/bubbleUtils";

type HudScreenState =
  | "home"
  | "pet-menu"
  | "talk"
  | "thinking"
  | "reply"
  | "tasks"
  | "plan"
  | "log"
  | "bubble-edge";

const DIALOGUES = {
  home: "오늘도 정보처리기사 목표 힘내보자! 오늘 할 일이 1개 남았어.",
  petMenu: "무슨 이야기할까? 오늘 공부 계획이나 할 일을 점검해줄게!",
  talk: "평일에 하루 몇 시간 정도 공부에 쓸 수 있어? 네 패턴에 딱 맞는 계획을 짜줄게!",
  replySentence1:
    "네 패턴에 맞춰 '정처기 4주 완성 로드맵'을 설계했어! 2주차까지 단원별 기출 500제를 끝내는 구성이야.",
  replySentence2:
    "2주차까지 이렇게 해볼래? 하루 1시간 반이면 충분히 합격권이야. 이 계획으로 확정할래?",
};

const LOG_MESSAGES: LogMessage[] = [
  {
    role: "pet",
    speakerName: "모디",
    time: "10:14",
    content: "정보처리기사 자격증을 목표로 골랐구나! 이번 시험 꼭 한 번에 합격하자.",
  },
  {
    role: "user",
    speakerName: "나",
    time: "10:15",
    content: "응, 다음 달 필기시험이라 시간 맞춰 준비하고 싶어.",
  },
  {
    role: "pet",
    speakerName: "모디",
    time: "10:15",
    content: "평일에 하루 몇 시간 정도 공부에 쓸 수 있어? 네 패턴에 딱 맞는 계획을 짜줄게!",
  },
  {
    role: "user",
    speakerName: "나",
    time: "10:16",
    content: "매일 1~2시간 꾸준히 할 수 있어.",
  },
  {
    role: "pet",
    speakerName: "모디",
    time: "10:16",
    content: "좋아! 하루 1시간 반 기준 4주 완성 로드맵 초안을 만들었어. 2주차까지 기출 500제를 끝내보자.",
  },
];

const DEFAULT_FURNITURE: PlacedRoomItem[] = [
  { id: 1, itemCode: "item_lamp", x: 0, y: 0, isPlaced: true },
  { id: 2, itemCode: "item_desk", x: 1, y: 0, isPlaced: true },
  { id: 3, itemCode: "item_bed", x: 6, y: 0, isPlaced: true },
  { id: 4, itemCode: "item_rug", x: 4, y: 4, isPlaced: true },
  { id: 5, itemCode: "item_cat", x: 5, y: 4, isPlaced: true },
  { id: 6, itemCode: "item_plant", x: 6, y: 6, isPlaced: true },
];

const DEFAULT_PETS: RoomPet[] = [
  { goalId: 1, petSpecies: "cat", petName: "모디", status: "active", zone: { x: 3, y: 1 } },
  { goalId: 2, petSpecies: "dog", petName: "루비", status: "active", zone: { x: 2, y: 5 } },
];

const DEFAULT_GOALS: GoalSummary[] = [
  {
    id: 1,
    title: "정보처리기사 4주 완성",
    category: "study",
    petSpecies: "cat",
    petName: "모디",
    status: "active",
    progress: { done: 2, total: 3 },
  },
  {
    id: 2,
    title: "10km 마라톤 완주",
    category: "diet",
    petSpecies: "dog",
    petName: "루비",
    status: "active",
    progress: { done: 1, total: 2 },
  },
];

const DEFAULT_TASKS: Task[] = [
  {
    id: 101,
    goalId: 1,
    title: "기출 2023년 1회 1과목 풀기",
    phase: 2,
    dueDate: "2026-11-22",
    difficulty: 3,
    points: 30,
    status: "done",
    completedAt: "2026-11-22T09:30:00Z",
  },
  {
    id: 102,
    goalId: 1,
    title: "데이터베이스 정규화 개념 복습",
    phase: 2,
    dueDate: "2026-11-22",
    difficulty: 2,
    points: 20,
    status: "done",
    completedAt: "2026-11-22T10:15:00Z",
  },
  {
    id: 103,
    goalId: 1,
    title: "컴퓨터구조 3강 핵심 요약 노트",
    phase: 2,
    dueDate: "2026-11-22",
    difficulty: 2,
    points: 20,
    status: "todo",
    completedAt: null,
  },
];

const DEFAULT_PLAN: PlanDraft = {
  summary: "하루 1시간 반 기준 4주 완성 로드맵. 2주차까지 단원별 기출 500제를 끝내고 모의고사로 합격권 진입.",
  phases: [
    {
      index: 1,
      title: "1주차: 필기 전 과목 핵심 이론 다지기",
      weeks: 1,
      tasks: [
        { title: "소프트웨어 설계 핵심 정리", difficulty: 2 },
        { title: "데이터베이스 이론 요약", difficulty: 2 },
      ],
    },
    {
      index: 2,
      title: "2주차 (현재 단계): 단원별 기출문제 500제",
      weeks: 1,
      tasks: [
        { title: "기출 2023년 1회 1과목 풀기", difficulty: 3 },
        { title: "데이터베이스 정규화 개념 복습", difficulty: 2 },
        { title: "컴퓨터구조 3강 핵심 요약 노트", difficulty: 2 },
      ],
    },
    {
      index: 3,
      title: "3주차: 최신 3개년 오답 집중 분석",
      weeks: 1,
      tasks: [
        { title: "2022-2023 오답 노트 작성", difficulty: 2 },
        { title: "프로그래밍 언어 활용 코드 문제 풀기", difficulty: 3 },
      ],
    },
    {
      index: 4,
      title: "4주차: 실전 CBT 모의고사 3회 & 합격",
      weeks: 1,
      tasks: [
        { title: "CBT 모의고사 1회", difficulty: 3 },
        { title: "최종 취약 파트 총정리", difficulty: 2 },
      ],
    },
  ],
};

function DevHudContent() {
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  const [screenState, setScreenState] = useState<HudScreenState>("home");
  const [activeGoalId, setActiveGoalId] = useState<number>(1);
  const [goals, setGoals] = useState<GoalSummary[]>(DEFAULT_GOALS);
  const [furniture, setFurniture] = useState<PlacedRoomItem[]>(DEFAULT_FURNITURE);
  const [pets, setPets] = useState<RoomPet[]>(DEFAULT_PETS);
  const [tasks, setTasks] = useState<Task[]>(DEFAULT_TASKS);
  const [plan, setPlan] = useState<PlanDraft | null>(DEFAULT_PLAN);
  const [points, setPoints] = useState(1250);
  const [streak, setStreak] = useState(7);
  const [isMissionCompleted, setIsMissionCompleted] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Talk & Reply state
  const [replySentenceIdx, setReplySentenceIdx] = useState(0);
  const [flyingText, setFlyingText] = useState<string | null>(null);
  const [isStaticMode, setIsStaticMode] = useState(false);

  // Initialize data from mockGameClient if updated
  useEffect(() => {
    async function init() {
      const room = await mockGameClient.getRoom("demo");
      const goalList = await mockGameClient.listGoals("demo");
      const taskList = await mockGameClient.getTasks("demo");
      const planRes = await mockGameClient.getPlan(1, "demo");

      setFurniture(room.placed);
      setPets(room.pets);
      setGoals(goalList.goals);
      setTasks(taskList.tasks);
      setPlan(planRes.plan);
      setPoints(room.user.points);
      setStreak(room.streak);
      setActiveGoalId(room.activeGoalId || 1);
    }
    init();
  }, []);

  // Parse URL search params
  useEffect(() => {
    const stateParam = searchParams.get("state") as HudScreenState | null;
    const staticParam = searchParams.get("static") === "1" || searchParams.get("capture") === "1";

    if (staticParam) {
      setIsStaticMode(true);
      document.body.classList.add("capture-clean");
    } else {
      document.body.classList.remove("capture-clean");
    }

    if (stateParam) {
      setScreenState(stateParam);
      if (stateParam === "reply" && staticParam) {
        setReplySentenceIdx(1);
      }
    }
  }, [searchParams]);

  // Toast helper
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 1800);
  }, []);

  // Current Dialogue text
  const currentDialogueText =
    screenState === "home"
      ? DIALOGUES.home
      : screenState === "pet-menu"
      ? DIALOGUES.petMenu
      : screenState === "talk"
      ? DIALOGUES.talk
      : screenState === "reply"
      ? replySentenceIdx === 0
        ? DIALOGUES.replySentence1
        : DIALOGUES.replySentence2
      : "";

  const { visibleText } = useTypewriter(currentDialogueText, {
    enabled: !isStaticMode,
    prefersReducedMotion: isStaticMode,
  });

  const activeGoal = goals.find((g) => g.id === activeGoalId) || goals[0];
  const petName = activeGoal?.petName || "모디";
  const speakerColor = activeGoalId === 1 ? "var(--px-wood-mid)" : "var(--px-denim)";

  // Mission card text
  const missionTitle =
    activeGoalId === 1 ? "[모디] 기출 2023년 1회 1과목 풀기" : "[루비] 저녁 3km 가벼운 조깅";

  // Navigation handlers
  const goToState = (state: HudScreenState) => {
    startTransition(() => {
      setScreenState(state);
      if (state === "reply") {
        setReplySentenceIdx(isStaticMode ? 1 : 0);
      }
    });
  };

  const handleSwitchGoal = (goalId: number) => {
    setActiveGoalId(goalId);
  };

  const handleCompleteMission = () => {
    if (isMissionCompleted) {
      showToast("이미 오늘의 미션을 완료했습니다!");
      return;
    }
    setIsMissionCompleted(true);
    setPoints((prev) => prev + 30);
    showToast("+30P 완료! 오늘 과제를 달성했습니다 ⭐");
  };

  const handleSelectChoice = (choice: string) => {
    setFlyingText(choice.replace(/^[A-C]\.\s*/, ""));
    goToState("thinking");
    setTimeout(() => {
      setFlyingText(null);
      goToState("reply");
    }, 1800);
  };

  const handleConfirmPlan = () => {
    showToast("계획이 확정되었습니다! +50P 획득 🎉");
    setPoints((prev) => prev + 50);
    setTimeout(() => {
      goToState("home");
    }, 900);
  };

  const handleToggleTask = (taskId: number) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id === taskId) {
          const nextStatus = t.status === "done" ? "todo" : "done";
          if (nextStatus === "done") {
            setPoints((p) => p + t.points);
            showToast(`+${t.points}P 획득! 과제를 실천했습니다 ⭐`);
          }
          return { ...t, status: nextStatus };
        }
        return t;
      })
    );
  };

  // Determine pet positions and speech bubble placement
  const isEdge = screenState === "bubble-edge";
  const currentPets: RoomPet[] = isEdge
    ? [
        { goalId: 1, petSpecies: "cat", petName: "모디", status: "active", zone: { x: 2, y: 0 } },
        { goalId: 2, petSpecies: "dog", petName: "루비", status: "active", zone: { x: 7, y: 5 } },
      ]
    : pets;

  const viewport: Size = { width: 390, height: 844 };
  const bubbleSize: Size =
    screenState === "pet-menu"
      ? { width: 265, height: 135 }
      : screenState === "thinking"
      ? { width: 200, height: 60 }
      : screenState === "bubble-edge"
      ? { width: 240, height: 85 }
      : screenState === "reply"
      ? { width: 250, height: 95 }
      : screenState === "talk"
      ? { width: 250, height: 90 }
      : { width: 250, height: 75 };

  // Modi pet position
  const modiPet = currentPets.find((p) => p.goalId === 1) || { zone: { x: 3, y: 1 } };
  const modiRect: Rect = {
    x: 15 + modiPet.zone.x * 45,
    y: 266 + modiPet.zone.y * 45,
    width: 45,
    height: 45,
  };
  const modiPlacement = placeBubble(modiRect, bubbleSize, viewport, { topHudHeight: 64, bottomHudHeight: 140 });

  // Ruby pet position for edge state
  const rubyPet = currentPets.find((p) => p.goalId === 2) || { zone: { x: 7, y: 5 } };
  const rubyRect: Rect = {
    x: 15 + rubyPet.zone.x * 45,
    y: 266 + rubyPet.zone.y * 45,
    width: 45,
    height: 45,
  };
  const rubyPlacement = placeBubble(rubyRect, { width: 250, height: 85 }, viewport, { topHudHeight: 64, bottomHudHeight: 140 });

  const flyingDisplay = flyingText || (screenState === "thinking" ? "매일 1~2시간 꾸준히" : null);

  const isBubbleVisible =
    screenState === "home" ||
    screenState === "pet-menu" ||
    screenState === "talk" ||
    screenState === "thinking" ||
    screenState === "reply" ||
    screenState === "bubble-edge";

  const stepBadgeText =
    screenState === "home"
      ? "인사"
      : screenState === "pet-menu"
      ? "빠른 메뉴"
      : screenState === "talk"
      ? "목표 인터뷰"
      : screenState === "thinking"
      ? "생각 중..."
      : screenState === "reply"
      ? "계획 제안"
      : screenState === "bubble-edge"
      ? "상단 가장자리"
      : "";

  const activeTab: ActiveTab =
    screenState === "tasks"
      ? "tasks"
      : screenState === "talk" || screenState === "thinking" || screenState === "reply"
      ? "talk"
      : screenState === "plan"
      ? "plan"
      : null;

  return (
    <div className={`min-h-screen flex flex-col items-center bg-[#12101a] ${galmuri11.variable}`}>
      {/* State Switcher Bar (Dev preview only) */}
      <div className="state-switcher-bar">
        {(
          [
            ["1. home", "home"],
            ["2. pet-menu", "pet-menu"],
            ["3. talk", "talk"],
            ["4. thinking", "thinking"],
            ["5. reply", "reply"],
            ["6. tasks", "tasks"],
            ["7. plan", "plan"],
            ["8. log", "log"],
            ["9. bubble-edge", "bubble-edge"],
          ] as const
        ).map(([label, st]) => (
          <button
            key={st}
            type="button"
            className={`state-btn ${screenState === st ? "active" : ""}`}
            onClick={() => goToState(st)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* 390x844 Mobile Viewport Frame */}
      <div className="app-screen" id="appScreen">
        {/* Layer 0: Scene */}
        <Scene
          furniture={furniture}
          pets={currentPets}
          activeGoalId={activeGoalId}
          activePetState={screenState === "talk" || screenState === "reply" ? "talk" : "idle"}
          onPetClick={(pet) => {
            setActiveGoalId(pet.goalId);
            if (screenState === "home") goToState("pet-menu");
            else if (screenState === "pet-menu") goToState("home");
          }}
        />

        {/* Layer 2: Persistent HUD */}
        <div className="hud-layer">
          <TopBar
            goals={goals}
            activeGoalId={activeGoalId}
            points={points}
            streak={streak}
            onSwitchGoal={handleSwitchGoal}
            onAddGoal={() => showToast("새 목표 입양은 최대 3마리까지 가능합니다.")}
            onOpenLog={() => goToState("log")}
          />

          <div className="bottom-hud-container hud-interactive">
            <MissionCard
              title={missionTitle}
              progressText="2/3 달성"
              rewardText="보상 +30P"
              isCompleted={isMissionCompleted}
              onCardClick={() => goToState("tasks")}
              onComplete={handleCompleteMission}
            />

            <ActionBar
              activeTab={activeTab}
              onTabSelect={(tab) => {
                if (tab === "tasks") goToState("tasks");
                else if (tab === "talk") goToState("talk");
                else if (tab === "plan") goToState("plan");
                else if (tab === "decorate") showToast("가구 상점 꾸미기는 추후 업데이트 예정입니다.");
                else if (tab === "friends") showToast("친구 방명록 방문은 추후 업데이트 예정입니다.");
              }}
            />
          </div>
        </div>

        {/* Layer 3: Speech Bubble */}
        {isBubbleVisible && (
          <SpeechBubble
            speakerName={isEdge ? "모디" : petName}
            speakerColor={speakerColor}
            stepBadge={stepBadgeText}
            text={
              isEdge
                ? "위쪽 벽 근처에선 말풍선이 아래로 내려와서 상단 HUD에 안 가려져!"
                : isStaticMode
                ? currentDialogueText
                : visibleText
            }
            isThinking={screenState === "thinking"}
            placement={modiPlacement}
            showNextButton={screenState === "reply" && replySentenceIdx === 0}
            onNextSentence={() => setReplySentenceIdx(1)}
          >
            {screenState === "pet-menu" && (
              <PetMenu
                onTalk={() => goToState("talk")}
                onPet={() => {
                  showToast(`${petName}를 쓰다듬었습니다! (+5 친밀도) 💖`);
                }}
                onTasks={() => goToState("tasks")}
              />
            )}
          </SpeechBubble>
        )}

        {/* 2nd Bubble for bubble-edge test */}
        {isEdge && (
          <SpeechBubble
            speakerName="루비"
            speakerColor="var(--px-denim)"
            stepBadge="우측 가장자리"
            text="오른쪽 끝에선 말풍선이 왼쪽으로 꺾여서 390px 화면 밖으로 안 잘려!"
            placement={rubyPlacement}
            visible={true}
          />
        )}

        {/* Layer 3.5: Choice Dock & Reply Action Dock */}
        <ReplyChips
          mode={
            screenState === "talk"
              ? "choices"
              : screenState === "reply" && (replySentenceIdx === 1 || isStaticMode)
              ? "confirm"
              : "none"
          }
          flyingText={flyingDisplay}
          options={[
            { label: "A. 가볍게 하루 30분 ~ 1시간", tag: "여유" },
            { label: "B. 매일 1~2시간 꾸준히", tag: "추천" },
            { label: "C. 하루 3시간 이상 집중 몰입!", tag: "스파르타" },
          ]}
          onSelectChoice={handleSelectChoice}
          onConfirmPlan={handleConfirmPlan}
          onModifyPlan={() => goToState("talk")}
        />

        {/* Layer 4: Drawers & Sheets */}
        <TasksDrawer
          visible={screenState === "tasks"}
          petName={petName}
          tasks={tasks.filter((t) => t.goalId === activeGoalId)}
          onClose={() => goToState("home")}
          onToggleTask={handleToggleTask}
        />

        {plan && (
          <PlanSheet
            visible={screenState === "plan"}
            goalTitle={activeGoal?.title || "정보처리기사 4주 완성"}
            plan={plan}
            currentPhaseIndex={2}
            onClose={() => goToState("home")}
          />
        )}

        <LogSheet
          visible={screenState === "log"}
          petName={petName}
          messages={LOG_MESSAGES}
          onClose={() => goToState("home")}
        />

        {/* Toast popup */}
        {toastMessage && (
          <div className="juice-toast-popup" style={{ display: "block" }}>
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}

export default function DevHudPage() {
  return (
    <Suspense fallback={<div style={{ color: "#ffffff", padding: 20 }}>Loading re:spec HUD...</div>}>
      <DevHudContent />
    </Suspense>
  );
}
