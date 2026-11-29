"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BottomNav } from "@/components/hud/BottomNav";
import { PetBubble } from "@/components/hud/PetBubble";
import { PixelIcon, type PixelIconName } from "@/components/hud/PixelIcon";
import { TopHud } from "@/components/hud/TopHud";
import { PetCreateModal } from "@/components/modals/PetCreateModal";
import { SafetyModal } from "@/components/modals/SafetyModal";
import { DioramaCanvas } from "@/components/scene/DioramaCanvas";
import { useClock } from "@/hooks/useClock";
import { type PanelKey, useGameState } from "@/hooks/useGameState";
import type { PetScreenAnchor } from "@/scene/DioramaEngine";

const STORAGE_NICKNAME_KEY = "respec.nickname";

const PANEL_META: Record<
  PanelKey,
  { title: string; icon: PixelIconName; subtitle: string }
> = {
  goal: {
    title: "오늘 할 일 & 목표 플랜",
    icon: "goal",
    subtitle: "목표 계획 수립, 태스크 체크 및 인증 보상이 연결되는 슬롯입니다.",
  },
  life: {
    title: "라이프 · 사주 · 궁합",
    icon: "life",
    subtitle: "만세력 사주 풀이 및 일일 운세 리딩이 연결되는 슬롯입니다.",
  },
  evolution: {
    title: "진화 도감 & 성장 기록",
    icon: "evolve",
    subtitle: "Form I → II → III 행동 기반 진화와 착용 악세서리 슬롯입니다.",
  },
  shop: {
    title: "가구 상점 & 마이룸 꾸미기",
    icon: "shop",
    subtitle: "8×8 타일 가구 배치와 테마·악세서리 인벤토리 슬롯입니다.",
  },
  friends: {
    title: "친구 마당 & 방명록",
    icon: "friends",
    subtitle: "친구 방 방문, 사주 궁합 비교 및 방명록 슬롯입니다.",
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

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get("nickname")?.trim();
    let resolved = fromQuery || null;

    if (!resolved) {
      try {
        resolved = window.localStorage.getItem(STORAGE_NICKNAME_KEY)?.trim() || null;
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

  const handlePetCanvasClick = useCallback(
    (petId: number) => {
      if (game.sceneMode === "hub") {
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
    [game]
  );

  const handleTileClick = useCallback(
    (x: number, y: number) => {
      if (!game.editMode || !game.activePet) return;
      game.showBubble({
        petId: game.activePet.id,
        petName: game.activePet.name,
        text: `(${x}, ${y}) 타일을 선택했어! 꾸미기 패널에서 가구를 배치할 수 있어.`,
        factBadge: "편집 모드",
        isThinking: false,
        isProactive: false,
      });
    },
    [game]
  );

  const handleTogglePanel = useCallback(
    (panel: PanelKey) => {
      game.setActivePanel((prev) => (prev === panel ? null : panel));
    },
    [game]
  );

  const handleSwitchAccount = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_NICKNAME_KEY);
    } catch {
      // Ignore storage errors
    }
    router.push("/");
  }, [router]);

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

  return (
    <main className="hub-shell">
      <DioramaCanvas
        mode={game.sceneMode}
        pets={game.pets}
        activePetId={game.activePetId}
        editMode={game.editMode}
        timeOverride={clock.timeOverride}
        vfxEvent={game.vfxEvent}
        bubblePetId={game.bubble?.petId ?? null}
        onPetClick={handlePetCanvasClick}
        onTileClick={handleTileClick}
        onAnchorChange={handleAnchorChange}
      />

      <div className="hud-layer pointer-none">
        <div>
          <TopHud
            nickname={nickname}
            points={game.user?.points ?? 0}
            pets={game.pets}
            activePetId={game.activePetId}
            sceneMode={game.sceneMode}
            clockText={clock.clockText}
            period={clock.lighting.period}
            periodLabel={clock.periodLabel}
            timeOverride={clock.timeOverride}
            hasDesktopBridge={game.hasDesktopBridge}
            desktopActivePetId={game.desktopActivePetId}
            sseConnected={game.sseConnected}
            onEnterHub={game.enterHub}
            onSelectPet={game.selectPet}
            onOpenCreateModal={() => game.setCreateModalOpen(true)}
            onChangeTimeOverride={clock.setTimeOverride}
            onTriggerProactive={() =>
              void game.triggerProactive(clock.lighting.period)
            }
            onToggleDesktop={(petId) => void game.toggleDesktop(petId)}
            onSwitchAccount={handleSwitchAccount}
          />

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

        {!game.loading && game.pets.length === 0 ? (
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

        <BottomNav
          activePet={game.activePet}
          activePanel={game.activePanel}
          todoCount={game.todaySummary?.todoCount ?? 0}
          submittingChat={game.submittingChat}
          onTogglePanel={handleTogglePanel}
          onSendChat={game.sendChat}
        />
      </div>

      {game.bubble ? (
        <PetBubble
          petName={game.bubble.petName}
          text={game.bubble.text}
          factBadge={game.bubble.factBadge}
          isThinking={game.bubble.isThinking}
          isProactive={game.bubble.isProactive}
          seq={game.bubble.seq}
          anchor={
            bubbleAnchor && bubbleAnchor.visible
              ? { x: bubbleAnchor.x, y: bubbleAnchor.y }
              : null
          }
          viewport={viewport}
          safeInsets={{ top: 96, bottom: 84 }}
          onDismiss={game.dismissBubble}
        />
      ) : null}

      {game.activePanel && activeMeta ? (
        <div
          className="panel-slot-overlay pointer-auto"
          role="dialog"
          aria-modal="true"
          aria-label={activeMeta.title}
          onClick={() => game.setActivePanel(null)}
        >
          <section
            className="panel-slot-sheet"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="panel-slot-sheet__header">
              <h2 className="panel-slot-sheet__title font-pixel">
                <PixelIcon name={activeMeta.icon} size={16} />
                <span>{activeMeta.title}</span>
              </h2>
              <button
                type="button"
                className="pixel-btn pixel-btn--ghost icon-only-btn"
                aria-label="패널 닫기"
                onClick={() => game.setActivePanel(null)}
              >
                <PixelIcon name="close" size={14} />
              </button>
            </header>

            <div className="panel-slot-sheet__body">
              <p className="font-copy" style={{ margin: 0, fontSize: 13 }}>
                {activeMeta.subtitle}
              </p>

              {game.activePet ? (
                <div
                  className="pixel-pill font-pixel"
                  style={{ justifyContent: "space-between", width: "100%" }}
                >
                  <span>
                    선택된 펫: {game.activePet.name} (Lv.{game.activePet.level})
                  </span>
                  <span>XP {game.activePet.xp}</span>
                </div>
              ) : null}

              {game.activePanel === "shop" ? (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className={`pixel-btn font-pixel ${
                      game.editMode ? "pixel-btn--mint" : ""
                    }`}
                    onClick={() => {
                      if (game.sceneMode === "hub" && game.activePet) {
                        game.enterPetRoom(game.activePet.id);
                      }
                      game.setEditMode((prev) => !prev);
                    }}
                  >
                    <PixelIcon name="edit" size={14} />
                    <span>
                      {game.editMode
                        ? "8×8 가구 편집 모드 켜짐"
                        : "8×8 가구 편집 모드 켜기"}
                    </span>
                  </button>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      <PetCreateModal
        open={game.createModalOpen}
        canClose={game.pets.length > 0}
        onClose={() => game.setCreateModalOpen(false)}
        onCreate={game.adoptPet}
      />

      <SafetyModal
        open={Boolean(game.safetyModal?.open)}
        kind={game.safetyModal?.kind ?? "crisis"}
        message={game.safetyModal?.message ?? ""}
        onClose={game.closeSafetyModal}
      />
    </main>
  );
}
