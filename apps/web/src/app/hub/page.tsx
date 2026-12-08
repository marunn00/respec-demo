"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BottomNav } from "@/components/hud/BottomNav";
import { computeHubSafeInsets, PetBubble } from "@/components/hud/PetBubble";
import { PixelIcon, type PixelIconName } from "@/components/hud/PixelIcon";
import { TopHud } from "@/components/hud/TopHud";
import { PetCreateModal } from "@/components/modals/PetCreateModal";
import { SafetyModal } from "@/components/modals/SafetyModal";
import { ChatHistoryPanel } from "@/components/panels/ChatHistoryPanel";
import { EvolutionPanel } from "@/components/panels/EvolutionPanel";
import {
  FriendsPanel,
  type FriendCompatState,
} from "@/components/panels/FriendsPanel";
import { GoalPanel } from "@/components/panels/GoalPanel";
import { LifePanel } from "@/components/panels/LifePanel";
import { MealPanel } from "@/components/panels/MealPanel";
import {
  nextRoomRotation,
  RoomEditorBar,
} from "@/components/panels/RoomEditorBar";
import { ShopPanel } from "@/components/panels/ShopPanel";
import { SideDrawer } from "@/components/panels/SideDrawer";
import { DioramaCanvas, type MealActionEvent } from "@/components/scene/DioramaCanvas";
import { useClock } from "@/hooks/useClock";
import {
  type PanelKey,
  type SafetyModalState,
  shouldShowEmptyHubCta,
  useGameState,
} from "@/hooks/useGameState";
import {
  addMealWater,
  formatApiError,
  getMealToday,
  getFriendDetail,
  getInventory,
  mutatePetRoom,
} from "@/lib/apiClient";
import type { FriendDetailResult } from "@/lib/friends";
import type { InventoryItemSummary } from "@/lib/inventory";
import type { PlacedFurnitureItem } from "@/lib/pets";
import type { TaskSummary } from "@/lib/tasks";
import type { PetScreenAnchor } from "@/scene/DioramaEngine";
import type { WaterGaugeInfo } from "@/scene/mealScene";

const STORAGE_NICKNAME_KEY = "respec.nickname";

const PANEL_META: Record<
  PanelKey,
  { title: string; icon: PixelIconName; subtitle: string }
> = {
  goal: {
    title: "오늘 할 일 & 목표 플랜",
    icon: "goal",
    subtitle: "AI 목표 플랜 수립, 체크리스트 및 +50% 인증 보너스",
  },
  life: {
    title: "라이프 · 사주 · 궁합",
    icon: "life",
    subtitle: "만세력 오행 분석, 일일 사주·연애 리딩 및 궁합 풀이",
  },
  evolution: {
    title: "진화 도감 & 성장 기록",
    icon: "evolve",
    subtitle: "Form I → II → III 행동 기반 진화와 Evolution Dex",
  },
  shop: {
    title: "상점 · 옷장 · 마이룸 꾸미기",
    icon: "shop",
    subtitle: "악세서리 착용, 방 테마 해금 및 8×8 가구 배치",
  },
  friends: {
    title: "친구 마당 & 방명록",
    icon: "friends",
    subtitle: "친구 방 방문, 사주 궁합 비교 및 방명록 소통",
  },
  meal: {
    title: "식단 · 물 · 체중",
    icon: "goal",
    subtitle: "한 줄 식단 기록, 물 잔 채우기, 체중 추세와 주간 분석 (로컬 LLM)",
  },
  chat: {
    title: "대화 기록 & 분석 노트",
    icon: "chat",
    subtitle: "지난 대화와 펫의 분석 리포트를 가독성 있게 다시 보기",
  },
};

export default function HubPage() {
  const router = useRouter();
  const [nickname, setNickname] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [bubbleAnchor, setBubbleAnchor] = useState<PetScreenAnchor | null>(
    null
  );
  const [viewport, setViewport] = useState({ width: 390, height: 844 });

  // Nested sub-views for modal stack (ESC / backdrop pops top layer)
  const [proofTask, setProofTask] = useState<TaskSummary | null>(null);
  const [friendCompat, setFriendCompat] = useState<FriendCompatState | null>(
    null
  );
  const [guestbookTarget, setGuestbookTarget] = useState<string | null>(null);
  const [panelSafetyModal, setPanelSafetyModal] =
    useState<SafetyModalState | null>(null);

  // Room 8x8 edit state
  const [editorInventory, setEditorInventory] = useState<
    InventoryItemSummary[]
  >([]);
  const [selectedEditorItemId, setSelectedEditorItemId] = useState<
    string | null
  >(null);
  const [editorRotation, setEditorRotation] = useState<0 | 90 | 180 | 270>(0);
  const [selectedPlacedId, setSelectedPlacedId] = useState<number | null>(null);
  const [editorBusy, setEditorBusy] = useState(false);

  // Friend read-only room visit state
  const [visitingFriend, setVisitingFriend] =
    useState<FriendDetailResult | null>(null);
  const [visitingPetId, setVisitingPetId] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get("nickname")?.trim();
    let resolved = fromQuery || null;

    if (!resolved) {
      try {
        resolved =
          window.localStorage.getItem(STORAGE_NICKNAME_KEY)?.trim() || null;
      } catch {
        resolved = null;
      }
    } else {
      try {
        window.localStorage.setItem(STORAGE_NICKNAME_KEY, resolved);
      } catch {
        // Ignore storage write errors
      }
    }

    if (!resolved) {
      router.replace("/");
      return;
    }

    setNickname(resolved);
    setAuthChecked(true);
    setViewport({ width: window.innerWidth, height: window.innerHeight });

    const onResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [router]);

  const clock = useClock();
  const game = useGameState(nickname);
  const {
    setErrorBanner,
    refresh: refreshGameState,
    selectPet: selectGamePet,
    dismissBubble,
  } = game;

  const loadEditorInventory = useCallback(async () => {
    if (!nickname) return;
    try {
      const res = await getInventory(nickname);
      setEditorInventory(res.items);
    } catch (err) {
      setErrorBanner(formatApiError(err));
    }
  }, [nickname, setErrorBanner]);

  useEffect(() => {
    if (game.editMode && nickname) {
      void loadEditorInventory();
    }
  }, [game.editMode, nickname, loadEditorInventory]);

  const selectedPlaced = useMemo<PlacedFurnitureItem | null>(() => {
    if (selectedPlacedId === null || !game.activePet?.room) return null;
    return (
      game.activePet.room.furniture.find((f) => f.id === selectedPlacedId) ??
      null
    );
  }, [game.activePet, selectedPlacedId]);

  const handleAnchorChange = useCallback(
    (
      anchor: PetScreenAnchor | null,
      nextViewport: { width: number; height: number }
    ) => {
      setBubbleAnchor(anchor);
      setViewport(nextViewport);
    },
    []
  );

  const handleExitVisit = useCallback(() => {
    dismissBubble();
    setVisitingFriend(null);
    setVisitingPetId(null);
  }, [dismissBubble]);

  const handleEnterHub = useCallback(() => {
    handleExitVisit();
    dismissBubble();
    game.enterHub();
  }, [game, handleExitVisit, dismissBubble]);

  const handleSelectPet = useCallback(
    (petId: number) => {
      handleExitVisit();
      dismissBubble();
      setProofTask(null);
      setFriendCompat(null);
      setGuestbookTarget(null);
      setSelectedPlacedId(null);
      selectGamePet(petId);
    },
    [selectGamePet, handleExitVisit, dismissBubble]
  );

  const handlePanelRefresh = useCallback(async () => {
    await refreshGameState(true);
  }, [refreshGameState]);

  const { setMealDraft } = game;
  const handleMealDraftConsumed = useCallback(() => setMealDraft(null), [setMealDraft]);

  // 식단 펫 방 연출: 디스펜서 게이지 + 마시기/먹기 동작
  const [mealAction, setMealAction] = useState<MealActionEvent | null>(null);
  const [waterGauge, setWaterGauge] = useState<WaterGaugeInfo | null>(null);
  const mealSeqRef = useRef(0);
  const mealPetId = game.activePet?.category === "meal" && !visitingFriend ? game.activePet.id : null;
  const playMealDrink = useCallback(() => {
    if (mealPetId === null) return;
    mealSeqRef.current += 1;
    setMealAction({ seq: mealSeqRef.current, petId: mealPetId, kind: "drink" });
  }, [mealPetId]);
  const playMealEat = useCallback(
    (foods: { code: string; name: string }[]) => {
      if (mealPetId === null) return;
      mealSeqRef.current += 1;
      setMealAction({ seq: mealSeqRef.current, petId: mealPetId, kind: "eat", foods: foods.map((f) => f.name) });
    },
    [mealPetId]
  );
  useEffect(() => {
    if (mealPetId === null || !nickname) {
      setWaterGauge(null);
      return;
    }
    let alive = true;
    getMealToday(nickname, mealPetId)
      .then((res) => {
        if (!alive) return;
        setWaterGauge(
          res.today.needsSetup ? null : { ml: res.today.water.ml, goalMl: res.today.water.goalMl, cupMl: res.today.profile.cupMl }
        );
      })
      .catch(() => {
        if (alive) setWaterGauge(null);
      });
    return () => {
      alive = false;
    };
  }, [mealPetId, nickname, game.panelRefreshSeq]);

  // 식단 펫 방의 워터 디스펜서를 누르면 한 컵 기록
  const handleFurnitureClick = useCallback(
    async (itemId: string) => {
      const pet = game.activePet;
      if (visitingFriend || !nickname || !pet || pet.category !== "meal") return;
      if (itemId !== "water_station") return;
      try {
        const res = await addMealWater(nickname, pet.id);
        playMealDrink();
        setWaterGauge((g) => (g ? { ...g, ml: res.totalMl } : g));
        game.showBubble({
          petId: pet.id,
          petName: pet.name,
          text: res.reward ? "오늘 마실 만큼 다 마셨어! 고마워." : "꿀꺽! 시원하다.",
          factBadge: res.reward ? `물 목표 달성 · +${res.reward.rewardPoints}P` : `물 한 잔 · 오늘 ${res.totalMl}mL`,
          isThinking: false,
          isProactive: false,
        });
        if (res.reward) await refreshGameState(true);
      } catch (err) {
        setErrorBanner(formatApiError(err));
      }
    },
    [game, visitingFriend, nickname, refreshGameState, setErrorBanner, playMealDrink]
  );

  const handleShopRefresh = useCallback(async () => {
    await Promise.all([refreshGameState(true), loadEditorInventory()]);
  }, [refreshGameState, loadEditorInventory]);

  const handlePetCanvasClick = useCallback(
    (petId: number) => {
      if (visitingFriend) {
        const friendPet = visitingFriend.pets.find((p) => p.id === petId);
        if (friendPet) {
          game.showBubble({
            petId: friendPet.id,
            petName: friendPet.name,
            text: `${visitingFriend.friend.nickname}님의 방에 놀러 온 걸 환영해!`,
            factBadge: `${visitingFriend.friend.nickname}의 펫`,
            isThinking: false,
            isProactive: false,
          });
        }
        return;
      }

      if (game.sceneMode === "hub") {
        dismissBubble();
        game.enterPetRoom(petId);
        return;
      }
      const clicked = game.pets.find((p) => p.id === petId);
      if (clicked) {
        game.showBubble({
          petId: clicked.id,
          petName: clicked.name,
          text: `${clicked.name}의 방에 어서 와! 오늘도 같이 한 걸음씩 해 보자.`,
          factBadge: `Lv.${clicked.level} · Form ${clicked.formStage}`,
          isThinking: false,
          isProactive: false,
        });
      }
    },
    [game, visitingFriend, dismissBubble]
  );

  const handleTileClick = useCallback(
    async (x: number, y: number) => {
      if (
        visitingFriend ||
        !game.editMode ||
        !game.activePet ||
        !nickname ||
        editorBusy
      ) {
        return;
      }

      const existing = game.activePet.room?.furniture.find(
        (f) => f.x === x && f.y === y
      );
      if (existing) {
        setSelectedEditorItemId(null);
        setSelectedPlacedId(existing.id);
        return;
      }

      if (!selectedEditorItemId) {
        setSelectedPlacedId(null);
        game.showBubble({
          petId: game.activePet.id,
          petName: game.activePet.name,
          text: `(${x}, ${y}) 빈 타일이야. 아래 편집 바에서 배치할 가구를 먼저 선택해 줘!`,
          factBadge: "8×8 편집",
          isThinking: false,
          isProactive: false,
        });
        return;
      }

      const invItem = editorInventory.find(
        (i) => i.itemId === selectedEditorItemId
      );
      if (!invItem || invItem.ownedQty <= 0) {
        game.setErrorBanner("보유한 가구만 배치할 수 있어요.");
        return;
      }

      setEditorBusy(true);
      try {
        if (invItem.availableQty > 0) {
          await mutatePetRoom(nickname, game.activePet.id, {
            action: "place",
            itemId: invItem.itemId,
            x,
            y,
            rotation: editorRotation,
          });
        } else {
          const roomUsage = invItem.usedIn.find(
            (u) => u.locationType === "room"
          );
          if (!roomUsage) {
            game.setErrorBanner("다른 방에서 이동할 수 있는 가구가 없어요.");
            return;
          }
          await mutatePetRoom(nickname, game.activePet.id, {
            action: "move_place",
            fromPetId: roomUsage.petId,
            fromPlacementId: roomUsage.placementId,
            itemId: invItem.itemId,
            x,
            y,
            rotation: editorRotation,
          });
        }
        await Promise.all([game.refresh(true), loadEditorInventory()]);
      } catch (err) {
        game.setErrorBanner(formatApiError(err));
      } finally {
        setEditorBusy(false);
      }
    },
    [
      visitingFriend,
      game,
      nickname,
      editorBusy,
      selectedEditorItemId,
      editorInventory,
      editorRotation,
      loadEditorInventory,
    ]
  );

  const handleRotatePlaced = useCallback(
    async (placed: PlacedFurnitureItem) => {
      if (!nickname || !game.activePet || editorBusy) return;
      setEditorBusy(true);
      try {
        const nextRot = nextRoomRotation(placed.rotation);
        await mutatePetRoom(nickname, game.activePet.id, {
          action: "rotate",
          placementId: placed.id,
          rotation: nextRot,
        });
        await game.refresh(true);
      } catch (err) {
        game.setErrorBanner(formatApiError(err));
      } finally {
        setEditorBusy(false);
      }
    },
    [nickname, game, editorBusy]
  );

  const handleRemovePlaced = useCallback(
    async (placed: PlacedFurnitureItem) => {
      if (!nickname || !game.activePet || editorBusy) return;
      setEditorBusy(true);
      try {
        await mutatePetRoom(nickname, game.activePet.id, {
          action: "remove",
          placementId: placed.id,
        });
        setSelectedPlacedId(null);
        await Promise.all([game.refresh(true), loadEditorInventory()]);
      } catch (err) {
        game.setErrorBanner(formatApiError(err));
      } finally {
        setEditorBusy(false);
      }
    },
    [nickname, game, editorBusy, loadEditorInventory]
  );

  const handleApplyThemeInEditor = useCallback(
    async (themeId: string) => {
      if (!nickname || !game.activePet || editorBusy) return;
      setEditorBusy(true);
      try {
        await mutatePetRoom(nickname, game.activePet.id, {
          action: "set_theme",
          themeId,
        });
        await game.refresh(true);
      } catch (err) {
        game.setErrorBanner(formatApiError(err));
      } finally {
        setEditorBusy(false);
      }
    },
    [nickname, game, editorBusy]
  );

  const handleEnterRoomEdit = useCallback(() => {
    if (!game.activePet) return;
    handleExitVisit();
    dismissBubble();
    if (game.sceneMode === "hub") {
      game.enterPetRoom(game.activePet.id);
    }
    game.setEditMode(true);
    game.setActivePanel(null);
  }, [game, handleExitVisit, dismissBubble]);

  const handleVisitFriend = useCallback(
    async (friendNickname: string) => {
      if (!nickname) return;
      try {
        const detail = await getFriendDetail(friendNickname, nickname);
        dismissBubble();
        setVisitingFriend(detail);
        setVisitingPetId(
          detail.activePet?.id ?? detail.pets[0]?.id ?? null
        );
        game.setEditMode(false);
        game.setActivePanel(null);
        setFriendCompat(null);
        setGuestbookTarget(null);
      } catch (err) {
        game.setErrorBanner(formatApiError(err));
      }
    },
    [nickname, game, dismissBubble]
  );

  const handleTogglePanel = useCallback(
    (panel: PanelKey) => {
      setProofTask(null);
      setFriendCompat(null);
      setGuestbookTarget(null);
      game.setActivePanel((prev) => (prev === panel ? null : panel));
    },
    [game]
  );

  const handleCloseDrawer = useCallback(() => {
    setProofTask(null);
    setFriendCompat(null);
    setGuestbookTarget(null);
    game.setActivePanel(null);
  }, [game]);

  const hasSubView =
    (game.activePanel === "goal" && proofTask !== null) ||
    (game.activePanel === "friends" &&
      (friendCompat !== null || guestbookTarget !== null));

  const handleDrawerBack = useCallback(() => {
    if (game.activePanel === "goal" && proofTask !== null) {
      setProofTask(null);
      return;
    }
    if (game.activePanel === "friends") {
      if (friendCompat !== null) {
        setFriendCompat(null);
        return;
      }
      if (guestbookTarget !== null) {
        setGuestbookTarget(null);
      }
    }
  }, [game.activePanel, proofTask, friendCompat, guestbookTarget]);

  const handleSwitchAccount = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_NICKNAME_KEY);
    } catch {
      // Ignore storage errors
    }
    router.push("/");
  }, [router]);

  const activeSafetyModal = panelSafetyModal ?? game.safetyModal;
  const handleCloseSafetyModal = useCallback(() => {
    setPanelSafetyModal(null);
    game.closeSafetyModal();
  }, [game]);

  if (!authChecked || !nickname) {
    return (
      <main className="hub-shell" aria-busy="true">
        <div className="empty-hub-cta font-pixel">
          <span>테라리움을 불러오는 중...</span>
        </div>
      </main>
    );
  }

  const activeMeta = game.activePanel ? PANEL_META[game.activePanel] : null;
  const canvasMode = visitingFriend ? "room" : game.sceneMode;
  const canvasPets = visitingFriend ? visitingFriend.pets : game.pets;
  const canvasActivePetId = visitingFriend
    ? visitingPetId
    : game.activePetId;
  const canvasEditMode = visitingFriend ? false : game.editMode;
  const bubbleSafeInsets = computeHubSafeInsets({
    viewportWidth: viewport.width,
    viewportHeight: viewport.height,
    hasVisitingBanner: Boolean(visitingFriend),
    hasErrorBanner: Boolean(game.errorBanner),
    chatOpen: chatOpen && Boolean(game.activePet),
    editMode: canvasEditMode,
    hasDockedDrawer: Boolean(game.activePanel && activeMeta),
  });

  return (
    <main className="hub-shell">
      <DioramaCanvas
        mode={canvasMode}
        pets={canvasPets}
        activePetId={canvasActivePetId}
        editMode={canvasEditMode}
        timeOverride={clock.timeOverride}
        vfxEvent={game.vfxEvent}
        bubblePetId={game.bubble?.petId ?? null}
        onPetClick={handlePetCanvasClick}
        onTileClick={(x, y) => void handleTileClick(x, y)}
        onFurnitureClick={(itemId) => void handleFurnitureClick(itemId)}
        mealAction={mealAction}
        waterGauge={waterGauge}
        onAnchorChange={handleAnchorChange}
      />

      <div className="hud-layer pointer-none">
        <div>
          <TopHud
            nickname={nickname}
            points={game.user?.points ?? 0}
            pets={game.pets}
            activePetId={game.activePetId}
            sceneMode={visitingFriend ? "room" : game.sceneMode}
            clockText={clock.clockText}
            period={clock.lighting.period}
            periodLabel={clock.periodLabel}
            timeOverride={clock.timeOverride}
            hasDesktopBridge={game.hasDesktopBridge}
            desktopActivePetId={game.desktopActivePetId}
            sseConnected={game.sseConnected}
            onEnterHub={handleEnterHub}
            onSelectPet={handleSelectPet}
            onOpenCreateModal={() => game.setCreateModalOpen(true)}
            onChangeTimeOverride={clock.setTimeOverride}
            onTriggerProactive={() =>
              void game.triggerProactive(clock.lighting.period)
            }
            onToggleDesktop={(petId) => void game.toggleDesktop(petId)}
            onSwitchAccount={handleSwitchAccount}
          />

          {visitingFriend ? (
            <div className="visiting-banner pointer-auto" role="status">
              <div className="visiting-banner__left">
                <span className="status-tag status-tag--amber font-pixel">
                  방문 중 (읽기 전용)
                </span>
                <span className="font-copy">
                  <strong>{visitingFriend.friend.nickname}의 방 구경 중</strong>
                </span>
                {visitingFriend.pets.length > 1 ? (
                  <div className="visiting-banner__pets">
                    {visitingFriend.pets.map((fp) => (
                      <button
                        key={fp.id}
                        type="button"
                        className={`pixel-chip font-pixel ${
                          visitingPetId === fp.id ? "is-active" : ""
                        }`}
                        style={{ padding: "2px 10px" }}
                        onClick={() => {
                          dismissBubble();
                          setVisitingPetId(fp.id);
                        }}
                      >
                        {fp.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="visiting-banner__actions">
                <button
                  type="button"
                  className="pixel-btn font-pixel"
                  onClick={() => {
                    setGuestbookTarget(visitingFriend.friend.nickname);
                    game.setActivePanel("friends");
                  }}
                >
                  방명록
                </button>
                <button
                  type="button"
                  className="pixel-btn pixel-btn--amber font-pixel"
                  onClick={handleExitVisit}
                >
                  내 허브로 돌아가기
                </button>
              </div>
            </div>
          ) : null}

          {game.errorBanner ? (
            <div
              className="hud-error-banner pointer-auto"
              role="alert"
              aria-live="polite"
            >
              <div className="hud-error-banner__left">
                <PixelIcon name="alert" size={14} />
                <span className="font-copy">{game.errorBanner}</span>
              </div>
              <button
                type="button"
                className="hud-error-banner__close"
                aria-label="경고 닫기"
                onClick={game.clearErrorBanner}
              >
                <PixelIcon name="close" size={12} />
              </button>
            </div>
          ) : null}
        </div>

        {shouldShowEmptyHubCta({
          visitingFriend: Boolean(visitingFriend),
          loading: game.loading,
          hasUser: game.user !== null,
          petCount: game.pets.length,
        }) ? (
          <div className="empty-hub-cta pointer-auto">
            <h2 className="font-pixel" style={{ margin: 0, fontSize: 15 }}>
              아직 입양한 AI 펫이 없어요
            </h2>
            <p
              className="font-copy"
              style={{ margin: 0, fontSize: 13, color: "#98a8c6" }}
            >
              목표 트랙 또는 라이프(사주·궁합) 트랙의 첫 펫을 입양해 보세요.
            </p>
            <button
              type="button"
              className="pixel-btn pixel-btn--mint font-pixel"
              onClick={() => game.setCreateModalOpen(true)}
            >
              <PixelIcon name="plus" size={14} />
              <span>첫 AI 펫 입양하기</span>
            </button>
          </div>
        ) : null}

        <div className="bottom-stack pointer-none">
          {!visitingFriend &&
          game.editMode &&
          game.sceneMode === "room" &&
          game.activePet &&
          !game.activePanel ? (
            <RoomEditorBar
              pet={game.activePet}
              inventory={editorInventory}
              selectedItemId={selectedEditorItemId}
              rotation={editorRotation}
              selectedPlaced={selectedPlaced}
              busy={editorBusy}
              onSelectItemId={setSelectedEditorItemId}
              onCycleRotation={() =>
                setEditorRotation((prev) => nextRoomRotation(prev))
              }
              onApplyTheme={(themeId) =>
                void handleApplyThemeInEditor(themeId)
              }
              onSelectPlaced={(placed) =>
                setSelectedPlacedId(placed ? placed.id : null)
              }
              onRotatePlaced={(placed) => void handleRotatePlaced(placed)}
              onRemovePlaced={(placed) => void handleRemovePlaced(placed)}
              onOpenShop={() => game.setActivePanel("shop")}
              onExit={() => {
                setSelectedPlacedId(null);
                setSelectedEditorItemId(null);
                game.setEditMode(false);
              }}
            />
          ) : null}

          <BottomNav
            activePet={game.activePet}
            activePanel={game.activePanel}
            todoCount={game.todaySummary?.todoCount ?? 0}
            submittingChat={game.submittingChat}
            onChatOpenChange={setChatOpen}
            onOpenChatHistory={() => game.setActivePanel("chat")}
            onTogglePanel={handleTogglePanel}
            onSendChat={game.sendChat}
          />
        </div>
      </div>

      {game.bubble ? (
        <PetBubble
          petName={game.bubble.petName}
          text={game.bubble.text}
          factBadge={game.bubble.factBadge}
          isThinking={game.bubble.isThinking}
          isProactive={game.bubble.isProactive}
          actionLabel={game.bubble.actionTarget?.label ?? null}
          onAction={
            game.bubble.actionTarget
              ? () => {
                  const target = game.bubble?.actionTarget;
                  if (target) game.setActivePanel(target.panel);
                }
              : undefined
          }
          seq={game.bubble.seq}
          anchor={
            bubbleAnchor && bubbleAnchor.visible
              ? { x: bubbleAnchor.x, y: bubbleAnchor.y }
              : null
          }
          viewport={viewport}
          safeInsets={bubbleSafeInsets}
          onDismiss={game.dismissBubble}
        />
      ) : null}

      <SideDrawer
        open={Boolean(game.activePanel && activeMeta)}
        suppressed={Boolean(activeSafetyModal?.open) || game.createModalOpen}
        title={activeMeta?.title ?? ""}
        icon={activeMeta?.icon ?? "goal"}
        subtitle={activeMeta?.subtitle}
        hasSubView={hasSubView}
        onBack={handleDrawerBack}
        onClose={handleCloseDrawer}
      >
        {game.activePanel === "goal" ? (
          <GoalPanel
            key={game.activePet?.id ?? "none"}
            nickname={nickname}
            pet={game.activePet}
            pets={game.pets}
            proofTask={proofTask}
            refreshKey={game.panelRefreshSeq}
            onProofTaskChange={setProofTask}
            onSelectPet={handleSelectPet}
            onRefresh={handlePanelRefresh}
            onTriggerVfx={game.triggerVfx}
            onShowBubble={game.showBubble}
            onTriggerSafety={setPanelSafetyModal}
            onError={setErrorBanner}
          />
        ) : null}

        {game.activePanel === "life" ? (
          <LifePanel
            key={game.activePet?.id ?? "none"}
            nickname={nickname}
            user={game.user}
            pet={game.activePet}
            pets={game.pets}
            refreshKey={game.panelRefreshSeq}
            onSelectPet={handleSelectPet}
            onRefresh={handlePanelRefresh}
            onTriggerVfx={game.triggerVfx}
            onShowBubble={game.showBubble}
            onError={setErrorBanner}
          />
        ) : null}

        {game.activePanel === "meal" && nickname ? (
          <MealPanel
            key={game.activePet?.id ?? "none"}
            nickname={nickname}
            pet={game.activePet}
            draft={game.mealDraft}
            refreshKey={game.panelRefreshSeq}
            onDraftConsumed={handleMealDraftConsumed}
            onRefresh={handlePanelRefresh}
            onTriggerVfx={game.triggerVfx}
            onShowBubble={game.showBubble}
            onTriggerSafety={setPanelSafetyModal}
            onError={setErrorBanner}
            onMealServed={playMealEat}
            onWaterDrunk={playMealDrink}
            onWaterStatus={setWaterGauge}
          />
        ) : null}

        {game.activePanel === "chat" ? (
          <ChatHistoryPanel
            key={game.activePet?.id ?? "none"}
            nickname={nickname}
            pet={game.activePet}
            pets={game.pets}
            refreshKey={game.panelRefreshSeq}
            submittingChat={game.submittingChat}
            onSelectPet={handleSelectPet}
            onOpenPanel={(panel) => game.setActivePanel(panel)}
            onSendChat={game.sendChat}
            onError={setErrorBanner}
          />
        ) : null}

        {game.activePanel === "evolution" ? (
          <EvolutionPanel
            key={game.activePet?.id ?? "none"}
            nickname={nickname}
            pet={game.activePet}
            onRefresh={handlePanelRefresh}
            onTriggerVfx={game.triggerVfx}
            onShowBubble={game.showBubble}
            onError={setErrorBanner}
          />
        ) : null}

        {game.activePanel === "shop" ? (
          <ShopPanel
            nickname={nickname}
            points={game.user?.points ?? 0}
            pet={game.activePet}
            editMode={game.editMode}
            onEnterRoomEdit={handleEnterRoomEdit}
            onRefresh={handleShopRefresh}
            onTriggerVfx={game.triggerVfx}
            onShowBubble={game.showBubble}
            onError={setErrorBanner}
          />
        ) : null}

        {game.activePanel === "friends" ? (
          <FriendsPanel
            nickname={nickname}
            activePet={game.activePet}
            visitingFriend={visitingFriend}
            compatResult={friendCompat}
            guestbookTarget={guestbookTarget}
            onCompatResultChange={setFriendCompat}
            onGuestbookTargetChange={setGuestbookTarget}
            onVisitFriend={handleVisitFriend}
            onExitVisit={handleExitVisit}
            onRefresh={handlePanelRefresh}
            onShowBubble={game.showBubble}
            onError={setErrorBanner}
          />
        ) : null}
      </SideDrawer>

      <PetCreateModal
        open={game.createModalOpen}
        canClose={game.pets.length > 0}
        suppressed={Boolean(activeSafetyModal?.open)}
        onClose={() => game.setCreateModalOpen(false)}
        onCreate={game.adoptPet}
      />

      <SafetyModal
        open={Boolean(activeSafetyModal?.open)}
        kind={activeSafetyModal?.kind ?? "crisis"}
        message={activeSafetyModal?.message ?? ""}
        onClose={handleCloseSafetyModal}
      />
    </main>
  );
}
