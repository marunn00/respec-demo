"use client";

import React, { useState, useEffect, useCallback, use } from "react";
import { httpGameClient } from "@/lib/gameClient";
import type {
  GoalCategory,
  PetSpecies,
  GoalSummary,
  RoomPet,
  Task,
  PlanDraft,
  PetState,
  InterviewQuestion,
} from "@/lib/contractTypes";
import type {
  PlacedRoomItem,
  InventoryRoomItem,
  GuestbookEntry,
  UserData,
  RoomApiResponse,
} from "@/components/types";

// Scene, HUD, Bubble, Sheets
import { Scene } from "@/components/scene/Scene";
import { TopBar } from "@/components/hud/TopBar";
import { MissionCard } from "@/components/hud/MissionCard";
import { ActionBar, type ActiveTab } from "@/components/hud/ActionBar";
import { PetMenu } from "@/components/hud/PetMenu";
import { SpeechBubble } from "@/components/bubble/SpeechBubble";
import { placeBubble, getPetSceneRect } from "@/components/bubble/bubbleUtils";
import { ReplyChips } from "@/components/bubble/ReplyChips";
import { usePetBehavior } from "@/components/scene/usePetBehavior";
import { TasksDrawer } from "@/components/sheets/TasksDrawer";
import { PlanSheet } from "@/components/sheets/PlanSheet";
import { LogSheet, type LogMessage } from "@/components/sheets/LogSheet";
import { ShopSheet } from "@/components/sheets/ShopSheet";
import { InventorySheet } from "@/components/sheets/InventorySheet";
import { FriendsSheet } from "@/components/sheets/FriendsSheet";
import { GoalCreateSheet } from "@/components/sheets/GoalCreateSheet";
import { InterviewFlow } from "@/components/sheets/InterviewFlow";
import { ErrorBanner } from "@/components/ErrorBanner";

type SheetType =
  | "tasks"
  | "talk"
  | "plan"
  | "inventory"
  | "shop"
  | "friends"
  | "log"
  | "create_goal"
  | "interview"
  | null;

export default function RoomPage({
  params,
}: {
  params: Promise<{ nickname: string }>;
}) {
  const resolvedParams = use(params);
  const nickname = decodeURIComponent(resolvedParams.nickname || "demo");

  // Core Room State
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [userData, setUserData] = useState<UserData>({
    nickname,
    points: 0,
    petType: "study",
  });
  const [activeGoalId, setActiveGoalId] = useState<number | null>(null);
  const [goals, setGoals] = useState<GoalSummary[]>([]);
  const [pets, setPets] = useState<RoomPet[]>([]);
  const [placedItems, setPlacedItems] = useState<PlacedRoomItem[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryRoomItem[]>([]);
  const [, setGuestbook] = useState<GuestbookEntry[]>([]);
  const [streak, setStreak] = useState(0);
  const [todaySummary, setTodaySummary] = useState({ done: 0, total: 0 });

  // Tasks & Plan State
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activePlan, setActivePlan] = useState<PlanDraft | null>(null);
  const [activePetState, setActivePetState] = useState<PetState | null>(null);

  // Active Modals / Sheets
  const [activeSheet, setActiveSheet] = useState<SheetType>(null);
  const [selectedPet, setSelectedPet] = useState<RoomPet | null>(null);
  const [showPetMenu, setShowPetMenu] = useState(false);
  const [selectedInventoryItem, setSelectedInventoryItem] = useState<InventoryRoomItem | null>(null);
  const [interviewGoalId, setInterviewGoalId] = useState<number | null>(null);
  const [planningGoalId, setPlanningGoalId] = useState<number | null>(null);

  // Friends Cache State
  const [selectedFriend, setSelectedFriend] = useState<string>("jisu");
  const [friendRoomData, setFriendRoomData] = useState<RoomApiResponse | null>(null);

  // Chat / Dialogue State
  const [dialogueMessages, setDialogueMessages] = useState<LogMessage[]>([]);
  const [currentBubbleText, setCurrentBubbleText] = useState<string | null>(null);
  const [replyParts, setReplyParts] = useState<string[]>([]);
  const [replyPartIdx, setReplyPartIdx] = useState(0);
  const [chatInputText, setChatInputText] = useState("");
  const [isSendingChat, setIsSendingChat] = useState(false);

  // In-Room Interview State
  const [isInterviewing, setIsInterviewing] = useState(false);
  const [interviewStep, setInterviewStep] = useState(1);
  const [currentQuestion, setCurrentQuestion] = useState<InterviewQuestion | null>(null);
  const [flyingAnswer, setFlyingAnswer] = useState<string | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [thinkingCaption, setThinkingCaption] = useState("생각 중...");
  const [isPlanning, setIsPlanning] = useState(false);

  // Notices & Juice animations
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [flyingReward, setFlyingReward] = useState<string | null>(null);

  const showNotice = (text: string) => {
    setActionNotice(text);
    setTimeout(() => {
      setActionNotice(null);
    }, 2800);
  };

  // 1. Fetch Room Data
  const loadRoomData = useCallback(async () => {
    try {
      const room = await httpGameClient.getRoom(nickname);
      if (room && room.ok) {
        setHasError(false);
        setUserData({
          nickname: room.user.nickname,
          points: room.user.points,
          petType: "study",
        });
        setPets(room.pets || []);
        setActiveGoalId(room.activeGoalId);
        setPlacedItems(room.placed || []);
        setInventoryItems(room.inventory || []);
        setGuestbook(room.guestbook || []);
        setStreak(room.streak || 0);
        setTodaySummary(room.todaySummary || { done: 0, total: 0 });
      } else {
        setHasError(true);
      }
    } catch (err: unknown) {
      setHasError(true);
      setErrorMessage(err instanceof Error ? err.message : "서버와 연결할 수 없습니다.");
    }
  }, [nickname]);

  // 2. Fetch Goals List
  const loadGoals = useCallback(async () => {
    try {
      const res = await httpGameClient.listGoals(nickname);
      if (res && res.ok) {
        setGoals(res.goals);

        // If no active goal and user has drafts, or user has no goals
        const active = res.goals.find((g) => g.status === "active");
        if (active) {
          if (!activeGoalId) setActiveGoalId(active.id);
        } else {
          const draft = res.goals.find((g) => g.status === "interview" || g.status === "planning");
          if (draft && !activeSheet) {
            setInterviewGoalId(draft.id);
            setActiveSheet("interview");
          } else if (res.goals.length === 0 && !activeSheet) {
            // First time user with no goals: prompt pet adoption
            setActiveSheet("create_goal");
          }
        }
      }
    } catch {
      // Handled by room error banner
    }
  }, [nickname, activeGoalId, activeSheet]);

  // 3. Fetch Tasks for Active Goal
  const loadTasks = useCallback(async () => {
    if (!activeGoalId) return;
    try {
      const res = await httpGameClient.getTasks(nickname, activeGoalId);
      if (res && res.ok) {
        setTasks(res.tasks || []);
        setTodaySummary(res.summary || { done: 0, total: 0 });
      }
    } catch {
      // Silent error
    }
  }, [nickname, activeGoalId]);

  // 4. Fetch Plan for Active Goal
  const loadPlan = useCallback(async () => {
    if (!activeGoalId) return;
    try {
      const res = await httpGameClient.getGoal(activeGoalId, nickname);
      if (res && res.ok && res.plan) {
        setActivePlan(res.plan);
      }
    } catch {
      // Silent error
    }
  }, [nickname, activeGoalId]);

  // Polling Effect (every 3 seconds)
  useEffect(() => {
    let isMounted = true;

    loadRoomData();
    loadGoals();

    const interval = setInterval(() => {
      if (isMounted) {
        loadRoomData();
        loadGoals();
        if (activeGoalId) loadTasks();
      }
    }, 3000);

    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [loadRoomData, loadGoals, loadTasks, activeGoalId]);

  // When active goal changes, load tasks and plan
  useEffect(() => {
    if (activeGoalId) {
      loadTasks();
      loadPlan();
    }
  }, [activeGoalId, loadTasks, loadPlan]);

  // Handle switching active goal
  const handleSwitchGoal = async (goalId: number) => {
    try {
      const res = await httpGameClient.setActiveGoal(nickname, goalId);
      if (res.ok) {
        setActiveGoalId(goalId);
        showNotice("✨ 활성 목표를 변경했습니다!");
      }
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : "목표 전환에 실패했습니다.");
    }
  };

  // Handle completing a task
  const handleCompleteTask = async (taskId: number) => {
    try {
      const res = await httpGameClient.completeTask(nickname, taskId);
      if (res.ok) {
        if (res.alreadyCompleted) {
          showNotice("이미 완료된 실천 과제입니다.");
          return;
        }

        // Soundless reward juice
        setFlyingReward(`+${res.reward}P`);
        setTimeout(() => setFlyingReward(null), 1200);

        // Pet celebrates!
        setActivePetState("celebrate");
        setTimeout(() => setActivePetState(null), 2400);

        setStreak(res.streak);
        setUserData((prev) => ({ ...prev, points: res.points }));
        showNotice(`🎉 실천 완료! +${res.reward}P 획득 (연속 ${res.streak}일 달성)`);

        // Refresh tasks and room
        loadTasks();
        loadRoomData();
      }
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : "과제 완료 처리에 실패했습니다.");
    }
  };

  // Handle pet chat
  const handleSendChat = async (messageText?: string) => {
    const textToSend = messageText || chatInputText.trim();
    if (!textToSend || isSendingChat) return;

    setChatInputText("");
    setIsSendingChat(true);
    setActivePetState("talk");

    // Add user message to history
    const userLog: LogMessage = {
      role: "user",
      speakerName: nickname,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      content: textToSend,
    };
    setDialogueMessages((prev) => [...prev, userLog]);

    try {
      const res = await httpGameClient.chat(nickname, textToSend, activeGoalId || undefined);
      if (res.ok) {
        const parts = res.replyParts && res.replyParts.length > 0 ? res.replyParts : [res.reply];
        setReplyParts(parts);
        setReplyPartIdx(0);
        setCurrentBubbleText(parts[0]);

        const activePet = pets.find((p) => p.goalId === activeGoalId) || pets[0];
        const petLog: LogMessage = {
          role: "pet",
          speakerName: activePet?.petName || "펫",
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          content: res.reply,
        };
        setDialogueMessages((prev) => [...prev, petLog]);

        if (res.points !== undefined && res.points !== userData.points) {
          setUserData((prev) => ({ ...prev, points: res.points }));
        }
      }
    } catch {
      setCurrentBubbleText("잠시 생각 중이야... 조금 뒤에 다시 말해줘!");
    } finally {
      setIsSendingChat(false);
      setTimeout(() => setActivePetState(null), 3000);
    }
  };

  // Next reply part in multi-sentence dialogue
  const handleNextReplyPart = () => {
    if (replyPartIdx + 1 < replyParts.length) {
      const nextIdx = replyPartIdx + 1;
      setReplyPartIdx(nextIdx);
      setCurrentBubbleText(replyParts[nextIdx]);
    } else {
      setCurrentBubbleText(null);
      setReplyParts([]);
      setReplyPartIdx(0);
    }
  };

  // Furniture Placement Handlers
  const handleTileClick = async (gridX: number, gridY: number) => {
    if (!selectedInventoryItem) return;

    // Check if cell is occupied
    const occupied = placedItems.some((p) => p.x === gridX && p.y === gridY);
    if (occupied) {
      showNotice("⚠️ 이미 가구가 배치된 칸입니다.");
      return;
    }

    try {
      const res = await fetch("/api/room/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomItemId: selectedInventoryItem.id,
          x: gridX,
          y: gridY,
          isPlaced: true,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        showNotice("✨ 가구가 방에 배치되었습니다!");
        setSelectedInventoryItem(null);
        loadRoomData();
      } else {
        showNotice(data?.error || "⚠️ 가구 배치에 실패했습니다.");
      }
    } catch {
      showNotice("⚠️ 서버 연결에 실패했습니다.");
    }
  };

  const handleFurnitureClick = async (item: PlacedRoomItem) => {
    try {
      const res = await fetch("/api/room/place", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomItemId: item.id,
          x: null,
          y: null,
          isPlaced: false,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        showNotice("📦 가구를 보관함으로 회수했습니다.");
        loadRoomData();
      } else {
        showNotice(data?.error || "⚠️ 가구 회수에 실패했습니다.");
      }
    } catch {
      showNotice("⚠️ 서버 연결에 실패했습니다.");
    }
  };

  // Furniture Shop Buy Handler
  const handleBuyItem = async (itemCode: string) => {
    try {
      const res = await fetch("/api/shop/buy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname, itemCode }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        loadRoomData();
        return { success: true };
      }
      return { success: false, message: data?.error || "구매 실패" };
    } catch {
      return { success: false, message: "서버 오류" };
    }
  };

  // Friends & Guestbook Handlers
  const handleSelectFriend = async (friendNick: string) => {
    setSelectedFriend(friendNick);
    try {
      const room = await httpGameClient.getRoom(friendNick);
      if (room && room.ok) {
        setFriendRoomData(room as unknown as RoomApiResponse);
      }
    } catch {
      // Silent error
    }
  };

  const handleAddGuestbook = async (message: string) => {
    try {
      const res = await fetch("/api/guestbook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ownerNickname: selectedFriend,
          authorName: nickname,
          message,
        }),
      });

      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        handleSelectFriend(selectedFriend);
        return { success: true };
      }
      return { success: false, message: data?.error || "방명록 작성 실패" };
    } catch {
      return { success: false, message: "서버 오류" };
    }
  };

  // Goal Creation Handler
  const handleCreateGoal = async (data: {
    category: GoalCategory;
    petSpecies: PetSpecies;
    petName: string;
    title?: string;
  }) => {
    try {
      const res = await httpGameClient.createGoal({
        nickname,
        ...data,
      });

      if (res.ok && res.goal) {
        setActiveSheet(null);
        // Put pet in state immediately so it is rendered in the room scene during interview
        const adoptedPet: RoomPet = {
          goalId: res.goal.id,
          petSpecies: data.petSpecies,
          petName: data.petName,
          status: "interview",
          zone: { x: 2, y: 3 },
        };
        setPets([adoptedPet]);
        setActiveGoalId(res.goal.id);
        setIsInterviewing(true);
        setInterviewGoalId(res.goal.id);
        setPlanningGoalId(res.goal.id);
        setInterviewStep(1);
        setIsThinking(false);
        setIsPlanning(false);
        setActivePetState("talk");

        await loadGoals();
        await loadRoomData();

        // Fetch Question 1
        try {
          const qRes = await httpGameClient.interview(res.goal.id, nickname);
          if (qRes.next) {
            setCurrentQuestion(qRes.next);
            setCurrentBubbleText(qRes.next.question);
          }
        } catch {
          showNotice("⚠️ 인터뷰 질문을 불러오지 못했습니다.");
        }

        return { success: true };
      }
      return { success: false, error: "목표 생성 실패" };
    } catch (err: unknown) {
      return {
        success: false,
        error: err instanceof Error ? err.message : "목표 생성 중 오류가 발생했습니다.",
      };
    }
  };

  // In-Room Interview Answer Handler
  const handleSelectInterviewChoice = async (choiceLabel: string) => {
    if (!interviewGoalId || !currentQuestion) return;
    const qKey = currentQuestion.key;
    setFlyingAnswer(choiceLabel);
    setIsThinking(true);
    setThinkingCaption(`${activePet?.petName || "모디"}가 생각 중...`);
    setActivePetState("talk");

    const userLog: LogMessage = {
      role: "user",
      speakerName: nickname,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      content: choiceLabel,
    };
    setDialogueMessages((prev) => [...prev, userLog]);

    await new Promise((r) => setTimeout(r, 600));

    try {
      const res = await httpGameClient.interview(interviewGoalId, nickname, qKey, choiceLabel);
      if (res.done || !res.next) {
        // Complete interview -> generate plan
        setFlyingAnswer(null);
        setThinkingCaption(`${activePet?.petName || "모디"}가 로드맵을 설계 중...`);
        try {
          const planRes = await httpGameClient.getPlan(interviewGoalId, nickname);
          setActivePlan(planRes.plan);
          setIsThinking(false);
          setIsPlanning(true);
          setPlanningGoalId(interviewGoalId);
          setCurrentBubbleText(
            `"${planRes.plan.summary}"\n1단계: ${planRes.plan.phases[0]?.title} 등 총 ${planRes.plan.phases.length}단계 계획을 준비했어!`
          );

          const petLog: LogMessage = {
            role: "pet",
            speakerName: activePet?.petName || "모디",
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            content: planRes.plan.summary,
          };
          setDialogueMessages((prev) => [...prev, petLog]);
        } catch {
          setIsThinking(false);
          showNotice("⚠️ 계획 생성에 실패했습니다.");
        }
      } else {
        // Next question
        setFlyingAnswer(null);
        setIsThinking(false);
        setInterviewStep((prev) => prev + 1);
        setCurrentQuestion(res.next);
        setCurrentBubbleText(res.next.question);

        const petLog: LogMessage = {
          role: "pet",
          speakerName: activePet?.petName || "모디",
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          content: res.next.question,
        };
        setDialogueMessages((prev) => [...prev, petLog]);
      }
    } catch {
      setFlyingAnswer(null);
      setIsThinking(false);
      showNotice("⚠️ 질문을 불러오지 못했습니다.");
    }
  };

  // Plan Confirmation Handler
  const handleConfirmPlan = async () => {
    const targetGoalId = planningGoalId || interviewGoalId || activeGoalId || goals.find((g) => g.status === "planning")?.id;
    if (!targetGoalId) return;

    try {
      const res = await httpGameClient.confirmPlan(targetGoalId, nickname);
      if (res.ok) {
        showNotice(`🎉 계획 확정 완료! 50P 축하 보너스가 지급되었습니다.`);
        setFlyingReward("+50P");
        setTimeout(() => setFlyingReward(null), 2500);

        setPlanningGoalId(null);
        setIsInterviewing(false);
        setIsPlanning(false);
        setInterviewGoalId(null);
        setCurrentBubbleText(null);
        setActiveSheet(null);
        setActiveGoalId(targetGoalId);
        setActivePetState("celebrate");
        setTimeout(() => setActivePetState(null), 2500);

        loadRoomData();
        loadGoals();
        loadTasks();
      }
    } catch (err: unknown) {
      showNotice(err instanceof Error ? err.message : "계획 확정에 실패했습니다.");
    }
  };

  // Active pet & Active goal helpers
  const activeGoal = goals.find((g) => g.id === activeGoalId) || goals[0];
  const activePet = pets.find((p) => p.goalId === activeGoalId) || pets[0];
  const firstIncompleteTask = tasks.find((t) => t.status === "todo");

  // Autonomous Pet Behavior
  const petBehavior = usePetBehavior({
    initialX: activePet?.zone?.x ?? 2,
    initialY: activePet?.zone?.y ?? 3,
    overrideState: isInterviewing || currentBubbleText ? (activePetState === "celebrate" ? "celebrate" : "talk") : undefined,
    enabled: !!activePet,
  });

  const currentPetGridX = petBehavior.gridX;
  const currentPetGridY = petBehavior.gridY;
  const currentPetFacing = petBehavior.facing;
  const currentPetMoving = petBehavior.isMoving;
  const currentPetState = activePetState || petBehavior.state;

  // Speech bubble position relative to real pet position in room scene
  const petRect = getPetSceneRect(currentPetGridX, currentPetGridY);
  const bubblePlacement = placeBubble(
    petRect,
    { width: 260, height: 95 },
    { width: 390, height: 844 },
    {
      topHudHeight: 64,
      bottomHudHeight: isInterviewing ? 230 : 135,
      margin: 8,
    }
  );

  return (
    <div className="mobile-container" style={{ position: "relative" }}>
      {/* Floating Action Notice Toast */}
      {actionNotice && (
        <div
          style={{
            position: "absolute",
            top: 76,
            left: "50%",
            transform: "translateX(-50%)",
            background: "var(--px-ink)",
            color: "var(--px-lamp)",
            border: "2px solid var(--px-lamp)",
            boxShadow: "2px 2px 0 var(--px-ink)",
            padding: "8px 14px",
            fontSize: "12px",
            fontWeight: 800,
            zIndex: 1000,
            whiteSpace: "nowrap",
            textAlign: "center",
          }}
        >
          {actionNotice}
        </div>
      )}

      {/* Floating Reward Juice */}
      {flyingReward && (
        <div
          style={{
            position: "absolute",
            top: 140,
            left: "50%",
            transform: "translateX(-50%)",
            color: "var(--px-lamp)",
            textShadow: "2px 2px 0 var(--px-ink)",
            fontSize: "26px",
            fontWeight: 900,
            zIndex: 1001,
            animation: "bounce 0.6s infinite alternate ease-in-out",
          }}
        >
          {flyingReward}
        </div>
      )}

      {/* LAYER 1: Full-Screen 2D Room Scene */}
      <Scene
        furniture={placedItems}
        pets={pets}
        activeGoalId={activeGoalId}
        activePetState={currentPetState}
        activePetPos={{
          gridX: currentPetGridX,
          gridY: currentPetGridY,
          facing: currentPetFacing,
          isMoving: currentPetMoving,
        }}
        onTileClick={selectedInventoryItem ? handleTileClick : undefined}
        onFurnitureClick={handleFurnitureClick}
        onPetClick={(pet) => {
          setSelectedPet(pet);
          setShowPetMenu(true);
        }}
      >
        {/* In-Scene Speech Bubble */}
        {(currentBubbleText || isThinking) && (
          <SpeechBubble
            placement={bubblePlacement}
            speakerName={activePet?.petName || "모디"}
            stepBadge={isInterviewing ? (isPlanning ? "계획 확정" : `인터뷰 ${interviewStep}/3`) : "대화"}
            text={currentBubbleText || undefined}
            isThinking={isThinking}
            thinkingCaption={thinkingCaption}
            onClick={isInterviewing ? undefined : handleNextReplyPart}
          >
            {!isInterviewing && replyParts.length > 1 && (
              <div
                style={{
                  fontSize: "9.5px",
                  color: "var(--px-dark-grey)",
                  textAlign: "right",
                  marginTop: "4px",
                  cursor: "pointer",
                }}
                onClick={handleNextReplyPart}
              >
                ({replyPartIdx + 1}/{replyParts.length}) 탭하여 다음 ▶
              </div>
            )}
          </SpeechBubble>
        )}
      </Scene>

      {/* LAYER 2: HUD Overlays */}
      <div className="hud-layer">
        {/* Inline Server Error Banner */}
        {hasError && <ErrorBanner message={errorMessage || undefined} />}

        {/* Top Bar */}
        <TopBar
          goals={goals.filter((g) => g.status === "active")}
          activeGoalId={activeGoalId}
          points={userData.points}
          streak={streak}
          onSwitchGoal={handleSwitchGoal}
          onAddGoal={() => setActiveSheet("create_goal")}
          onOpenLog={() => setActiveSheet("log")}
        />

        {/* Bottom Interface: Either ReplyChips (docked during interview) or MissionCard + ActionBar */}
        {isInterviewing ? (
          isPlanning && activePlan ? (
            <div className="hud-interactive" style={{ width: "100%" }}>
              <ReplyChips
                mode="confirm"
                onConfirmPlan={handleConfirmPlan}
                onModifyPlan={() => setActiveSheet("plan")}
              />
            </div>
          ) : currentQuestion ? (
            <div className="hud-interactive" style={{ width: "100%" }}>
              <ReplyChips
                mode="choices"
                title={`${activePet?.petName || "모디"}의 질문에 답하기`}
                stepInfo={`질문 ${interviewStep}/3`}
                options={currentQuestion.options || []}
                flyingText={flyingAnswer}
                onSelectChoice={handleSelectInterviewChoice}
              />
            </div>
          ) : null
        ) : (
          <div style={{ marginTop: "auto", marginBottom: "6px" }}>
            {firstIncompleteTask ? (
              <MissionCard
                title={firstIncompleteTask.title}
                progressText={`오늘 과제 (${todaySummary.done}/${todaySummary.total})`}
                rewardText={`+${firstIncompleteTask.points}P`}
                isCompleted={false}
                onCardClick={() => setActiveSheet("tasks")}
                onComplete={() => handleCompleteTask(firstIncompleteTask.id)}
              />
            ) : activeGoal ? (
              <MissionCard
                title="오늘의 모든 과제를 완수했습니다!"
                progressText={`달성 완료 (${todaySummary.done}/${todaySummary.total})`}
                rewardText="완료됨"
                isCompleted={true}
                onCardClick={() => setActiveSheet("tasks")}
              />
            ) : (
              <div
                onClick={() => setActiveSheet("create_goal")}
                role="button"
                tabIndex={0}
                className="today-mission-card"
                style={{ cursor: "pointer" }}
              >
                <span className="mission-badge">목표 없음</span>
                <div className="mission-text-col">
                  <div className="mission-title">새 펫을 입양하고 목표를 설정해보세요!</div>
                  <div className="mission-sub">
                    <span>탭하여 입양 시작하기</span>
                    <span>·</span>
                    <span style={{ color: "var(--px-lamp)" }}>+50P 보너스</span>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Action Tab Bar */}
            <ActionBar
              activeTab={
                activeSheet === "tasks"
                  ? "tasks"
                  : activeSheet === "inventory" || activeSheet === "shop"
                  ? "decorate"
                  : activeSheet === "friends"
                  ? "friends"
                  : activeSheet === "plan"
                  ? "plan"
                  : null
              }
              onTabSelect={(tab) => {
                if (tab === "talk") {
                  if (currentBubbleText) {
                    setCurrentBubbleText(null);
                  } else {
                    handleSendChat("안녕! 오늘 공부 준비됐어?");
                  }
                } else if (tab === "decorate") {
                  setActiveSheet("inventory");
                } else {
                  setActiveSheet(tab);
                }
              }}
            />
          </div>
        )}
      </div>

      {/* Pet Interaction Menu (When pet is tapped) */}
      {showPetMenu && selectedPet && (
        <div
          className="modal-backdrop"
          onClick={() => setShowPetMenu(false)}
          style={{ background: "rgba(0,0,0,0.3)" }}
        >
          <div
            style={{
              position: "absolute",
              bottom: 120,
              left: "50%",
              transform: "translateX(-50%)",
              width: "280px",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <PetMenu
              visible={true}
              onTalk={() => {
                setShowPetMenu(false);
                handleSendChat("안녕! 오늘 계획 점검해줄래?");
              }}
              onPet={() => {
                setShowPetMenu(false);
                setActivePetState("celebrate");
                showNotice(`${selectedPet.petName}를 쓰다듬었습니다! 💕`);
                setTimeout(() => setActivePetState(null), 2000);
              }}
              onTasks={() => {
                setShowPetMenu(false);
                setActiveSheet("tasks");
              }}
            />
          </div>
        </div>
      )}

      {/* SHEETS & MODALS */}

      {/* 1. Tasks Drawer */}
      <TasksDrawer
        visible={activeSheet === "tasks"}
        petName={activePet?.petName || "펫"}
        tasks={tasks}
        onClose={() => setActiveSheet(null)}
        onToggleTask={handleCompleteTask}
      />

      {/* 2. Plan Sheet */}
      {activePlan && (
        <PlanSheet
          visible={activeSheet === "plan"}
          goalTitle={activeGoal?.title || "목표 계획"}
          plan={activePlan}
          currentPhaseIndex={1}
          onClose={() => setActiveSheet(null)}
          canConfirm={!!planningGoalId || activeGoal?.status === "planning" || goals.some((g) => g.status === "planning")}
          onConfirmPlan={handleConfirmPlan}
        />
      )}

      {/* 3. Inventory Sheet */}
      <InventorySheet
        visible={activeSheet === "inventory"}
        inventory={inventoryItems}
        selectedItem={selectedInventoryItem}
        onSelectItem={(item) => {
          setSelectedInventoryItem(item);
          if (item) {
            setActiveSheet(null);
            showNotice("방의 빈 칸을 탭해 가구를 배치하세요!");
          }
        }}
        onOpenShop={() => setActiveSheet("shop")}
        onClose={() => setActiveSheet(null)}
      />

      {/* 4. Shop Sheet */}
      <ShopSheet
        visible={activeSheet === "shop"}
        userPoints={userData.points}
        onClose={() => setActiveSheet(null)}
        onBuy={handleBuyItem}
      />

      {/* 5. Friends Sheet */}
      <FriendsSheet
        visible={activeSheet === "friends"}
        myNickname={nickname}
        selectedFriend={selectedFriend}
        onSelectFriend={handleSelectFriend}
        placedItems={friendRoomData?.placed || []}
        guestbook={friendRoomData?.guestbook || []}
        onAddGuestbook={handleAddGuestbook}
        onClose={() => setActiveSheet(null)}
      />

      {/* 6. Chat Log Sheet */}
      <LogSheet
        visible={activeSheet === "log"}
        petName={activePet?.petName || "펫"}
        messages={dialogueMessages}
        onClose={() => setActiveSheet(null)}
      />

      {/* 7. Goal / Pet Adoption Sheet */}
      <GoalCreateSheet
        visible={activeSheet === "create_goal"}
        onClose={() => setActiveSheet(null)}
        onCreateGoal={handleCreateGoal}
      />
    </div>
  );
}
