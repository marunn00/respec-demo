"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  buyShopItem,
  formatApiError,
  getInventory,
  getShop,
  mutatePetRoom,
} from "@/lib/apiClient";
import type { SpeechBubbleState } from "@/hooks/useGameState";
import type { InventoryItemSummary } from "@/lib/inventory";
import type { PetSummary } from "@/lib/pets";
import type { CatalogItem, CatalogItemType } from "@/lib/types";
import type { VfxKind } from "@/scene/petBillboard";
import { josa } from "@/components/shell/josa";
import { PixelIcon } from "../hud/PixelIcon";
import { WardrobePanel } from "./WardrobePanel";

export { buildPlanChecklistSummary } from "./GoalPanel";

export function classifyOwnershipLabel(item: {
  type: CatalogItemType;
  ownedQty: number;
  usedQty: number;
}): string {
  if (item.ownedQty <= 0) {
    return "미보유";
  }
  if (item.type === "room_theme") {
    return "보유 중 (전체 방 사용 가능)";
  }
  const available = item.ownedQty - item.usedQty;
  if (available > 0) {
    return `여유 ${available} / 보유 ${item.ownedQty}`;
  }
  return "모두 사용 중 (회수/이동 가능)";
}

export interface ShopPanelProps {
  nickname: string;
  points: number;
  pet: PetSummary | null;
  editMode: boolean;
  onEnterRoomEdit: () => void;
  onRefresh: () => Promise<void>;
  onTriggerVfx: (petId: number, kind: VfxKind) => void;
  onShowBubble: (next: Omit<SpeechBubbleState, "seq">) => void;
  onError: (msg: string) => void;
}

export function ShopPanel({
  nickname,
  points,
  pet,
  editMode,
  onEnterRoomEdit,
  onRefresh,
  onTriggerVfx,
  onShowBubble,
  onError,
}: ShopPanelProps) {
  const [tab, setTab] = useState<"pet" | "room">("pet");
  const [loading, setLoading] = useState(false);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItemSummary[]>([]);
  const [currentPoints, setCurrentPoints] = useState(points);
  const [busyId, setBusyId] = useState<string | null>(null);

  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  useEffect(() => {
    setCurrentPoints(points);
  }, [points]);

  const loadShopAndInventory = useCallback(
    async (isCancelled?: () => boolean) => {
      setLoading(true);
      try {
        const [shopRes, invRes] = await Promise.all([
          getShop(nickname),
          getInventory(nickname),
        ]);
        if (isCancelled?.()) return;
        setCatalog(shopRes.items);
        setInventory(invRes.items);
        setCurrentPoints(invRes.points);
      } catch (err) {
        if (!isCancelled?.()) {
          onErrorRef.current(formatApiError(err));
        }
      } finally {
        if (!isCancelled?.()) {
          setLoading(false);
        }
      }
    },
    [nickname]
  );

  useEffect(() => {
    let cancelled = false;
    void loadShopAndInventory(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadShopAndInventory]);

  const inventoryMap = new Map(inventory.map((i) => [i.itemId, i]));

  const handleBuy = async (item: CatalogItem) => {
    setBusyId(`buy-${item.id}`);
    try {
      const res = await buyShopItem(nickname, item.id);
      setCurrentPoints(res.points);
      if (pet) {
        onTriggerVfx(pet.id, "celebrate");
        onShowBubble({
          petId: pet.id,
          petName: pet.name,
          text: `"${item.name}" 구매 완료! 바로 써 보자!`,
          factBadge: `-${item.price}P`,
          isThinking: false,
          isProactive: false,
        });
      }
      await Promise.all([loadShopAndInventory(), onRefresh()]);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleApplyTheme = async (themeId: string, themeName: string) => {
    if (!pet) return;
    setBusyId(`theme-${themeId}`);
    try {
      await mutatePetRoom(nickname, pet.id, { action: "set_theme", themeId });
      const trimmedTheme = themeName.trim();
      const ro = trimmedTheme ? josa(trimmedTheme, "으로/로").slice(trimmedTheme.length) : "로";
      onShowBubble({
        petId: pet.id,
        petName: pet.name,
        text: `방 테마를 "${themeName}"${ro} 바꿨어! 분위기가 확 달라졌지?`,
        factBadge: "테마 변경",
        isThinking: false,
        isProactive: false,
      });
      await Promise.all([loadShopAndInventory(), onRefresh()]);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRecallFurniture = async (
    invItem: InventoryItemSummary
  ) => {
    if (!pet) return;
    const roomUsage = invItem.usedIn.find((u) => u.locationType === "room");
    if (!roomUsage || !roomUsage.placementId) return;
    setBusyId(`recall-${invItem.itemId}`);
    try {
      await mutatePetRoom(nickname, pet.id, {
        action: "recall",
        placementId: roomUsage.placementId,
        itemId: invItem.itemId,
        fromPetId: roomUsage.petId,
      });
      await Promise.all([loadShopAndInventory(), onRefresh()]);
    } catch (err) {
      onErrorRef.current(formatApiError(err));
    } finally {
      setBusyId(null);
    }
  };

  const wearableItems = catalog.filter((i) => i.type === "wearable");
  const themeItems = catalog.filter((i) => i.type === "room_theme");
  const furnitureItems = catalog.filter((i) => i.type === "furniture");

  return (
    <div className="panel-section">
      {/* Points Header + 2 Tabs */}
      <div className="panel-card">
        <div className="panel-card__row">
          <div className="shop-points font-pixel">
            <PixelIcon name="coin" size={14} />
            <span>보유 포인트: {currentPoints} P</span>
          </div>
          {pet ? (
            <button
              type="button"
              className={`pixel-btn font-pixel ${
                editMode ? "pixel-btn--mint" : "pixel-btn--amber"
              }`}
              onClick={onEnterRoomEdit}
            >
              <PixelIcon name="edit" size={14} />
              <span>{editMode ? "8×8 편집 중" : "8×8 방 배치 편집"}</span>
            </button>
          ) : null}
        </div>
      </div>

      <div className="track-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "pet"}
          className={`track-tab font-pixel ${tab === "pet" ? "is-active" : ""}`}
          onClick={() => setTab("pet")}
        >
          <PixelIcon name="sparkle" size={14} />
          <span>펫 꾸미기</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "room"}
          className={`track-tab font-pixel ${tab === "room" ? "is-active" : ""}`}
          onClick={() => setTab("room")}
        >
          <PixelIcon name="hub" size={14} />
          <span>펫방 꾸미기</span>
        </button>
      </div>

      {loading && catalog.length === 0 ? (
        <p className="panel-card__meta font-copy">상점 목록을 불러오는 중...</p>
      ) : null}

      {tab === "pet" ? (
        <>
          <WardrobePanel
            nickname={nickname}
            pet={pet}
            inventory={inventory}
            onUpdated={async () => {
              await Promise.all([loadShopAndInventory(), onRefresh()]);
            }}
            onShowBubble={onShowBubble}
            onError={onError}
          />

          <div className="panel-card">
            <div className="panel-card__eyebrow font-pixel">
              악세서리 상점 ({wearableItems.length})
            </div>
            <div className="shop-list">
              {wearableItems.map((item) => {
                const inv = inventoryMap.get(item.id);
                const ownedQty = inv?.ownedQty ?? 0;
                const usedQty = inv?.usedQty ?? 0;
                const ownershipLabel = classifyOwnershipLabel({
                  type: item.type,
                  ownedQty,
                  usedQty,
                });
                const canAfford = currentPoints >= item.price;

                return (
                  <div key={item.id} className="shop-item-card">
                    <div className="shop-item-card__info">
                      <div className="shop-item-card__head">
                        <span
                          className="color-swatch"
                          style={{
                            backgroundColor: item.paletteHex ?? "#62d2c8",
                          }}
                        />
                        <strong className="font-copy">{item.name}</strong>
                        <span className="status-tag status-tag--amber font-pixel">
                          {item.price}P
                        </span>
                      </div>
                      <p className="shop-item-card__desc font-copy">
                        {item.description}
                      </p>
                      <div className="shop-item-card__meta font-pixel">
                        <span
                          className={`status-tag ${
                            ownedQty > 0 ? "status-tag--mint" : ""
                          }`}
                        >
                          {ownershipLabel}
                        </span>
                      </div>
                    </div>

                    <div className="shop-item-card__actions">
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--mint font-pixel"
                        disabled={!canAfford || busyId !== null}
                        onClick={() => void handleBuy(item)}
                      >
                        {ownedQty > 0 ? "추가 구매" : "구매"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Room Themes */}
          <div className="panel-card">
            <div className="panel-card__eyebrow font-pixel">
              방 테마 (1회 해금 시 모든 방 공유)
            </div>
            <div className="shop-list">
              {themeItems.map((item) => {
                const inv = inventoryMap.get(item.id);
                const ownedQty = inv?.ownedQty ?? 0;
                const usedQty = inv?.usedQty ?? 0;
                const ownershipLabel = classifyOwnershipLabel({
                  type: item.type,
                  ownedQty,
                  usedQty,
                });
                const isApplied = pet?.room?.themeId === item.id;
                const canAfford = currentPoints >= item.price;

                return (
                  <div key={item.id} className="shop-item-card">
                    <div className="shop-item-card__info">
                      <div className="shop-item-card__head">
                        <span
                          className="color-swatch"
                          style={{
                            backgroundColor: item.paletteHex ?? "#8d7b68",
                          }}
                        />
                        <strong className="font-copy">{item.name}</strong>
                        {ownedQty === 0 ? (
                          <span className="status-tag status-tag--amber font-pixel">
                            {item.price}P
                          </span>
                        ) : null}
                      </div>
                      <p className="shop-item-card__desc font-copy">
                        {item.description}
                      </p>
                      <div className="shop-item-card__meta font-pixel">
                        <span
                          className={`status-tag ${
                            ownedQty > 0 ? "status-tag--mint" : ""
                          }`}
                        >
                          {ownershipLabel}
                        </span>
                      </div>
                    </div>

                    <div className="shop-item-card__actions">
                      {ownedQty > 0 ? (
                        <button
                          type="button"
                          className={`pixel-btn font-pixel ${
                            isApplied ? "pixel-btn--ghost" : "pixel-btn--mint"
                          }`}
                          disabled={isApplied || !pet || busyId !== null}
                          onClick={() =>
                            void handleApplyTheme(item.id, item.name)
                          }
                        >
                          {isApplied ? "적용 중" : "테마 적용"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="pixel-btn pixel-btn--amber font-pixel"
                          disabled={!canAfford || busyId !== null}
                          onClick={() => void handleBuy(item)}
                        >
                          해금 ({item.price}P)
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Furniture Catalog (Duplicate Buy Allowed) */}
          <div className="panel-card">
            <div className="panel-card__row">
              <span className="panel-card__eyebrow font-pixel">
                가구 상점 ({furnitureItems.length})
              </span>
              {pet ? (
                <button
                  type="button"
                  className="pixel-btn pixel-btn--mint font-pixel"
                  onClick={onEnterRoomEdit}
                >
                  8×8 타일에 배치하기
                </button>
              ) : null}
            </div>

            <div className="shop-list" style={{ marginTop: 8 }}>
              {furnitureItems.map((item) => {
                const inv = inventoryMap.get(item.id);
                const ownedQty = inv?.ownedQty ?? 0;
                const usedQty = inv?.usedQty ?? 0;
                const availableQty = inv?.availableQty ?? 0;
                const ownershipLabel = classifyOwnershipLabel({
                  type: item.type,
                  ownedQty,
                  usedQty,
                });
                const canAfford = currentPoints >= item.price;
                const firstUsedRoom = inv?.usedIn.find(
                  (u) => u.locationType === "room"
                );

                return (
                  <div key={item.id} className="shop-item-card">
                    <div className="shop-item-card__info">
                      <div className="shop-item-card__head">
                        <span
                          className="color-swatch"
                          style={{
                            backgroundColor: item.paletteHex ?? "#9e6b43",
                          }}
                        />
                        <strong className="font-copy">{item.name}</strong>
                        <span className="status-tag status-tag--amber font-pixel">
                          {item.price}P
                        </span>
                        {item.emitsLight ? (
                          <span className="status-tag status-tag--sky font-pixel">
                            조명
                          </span>
                        ) : null}
                      </div>
                      <p className="shop-item-card__desc font-copy">
                        {item.description}
                      </p>
                      <div className="shop-item-card__meta font-pixel">
                        <span
                          className={`status-tag ${
                            ownedQty > 0 ? "status-tag--mint" : ""
                          }`}
                        >
                          {ownershipLabel}
                        </span>
                        {ownedQty > 0 && availableQty === 0 && firstUsedRoom ? (
                          <span className="status-tag status-tag--amber">
                            {firstUsedRoom.petName} 방에서 사용 중
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="shop-item-card__actions">
                      <button
                        type="button"
                        className="pixel-btn pixel-btn--mint font-pixel"
                        disabled={!canAfford || busyId !== null}
                        onClick={() => void handleBuy(item)}
                      >
                        {ownedQty > 0 ? "추가 구매" : "구매"}
                      </button>
                      {inv &&
                      ownedQty > 0 &&
                      availableQty === 0 &&
                      firstUsedRoom ? (
                        <button
                          type="button"
                          className="pixel-btn pixel-btn--ghost font-pixel"
                          disabled={busyId !== null}
                          onClick={() => void handleRecallFurniture(inv)}
                        >
                          회수
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
