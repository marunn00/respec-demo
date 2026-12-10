"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { FacingDirection } from "@respec/pixel-engine";
import { CATALOG_ITEMS, getCatalogItem } from "@/lib/catalog";
import type {
  DecorDragEvent,
  DecorInventoryItemDto,
  DecorRotation,
  DecorScope,
} from "@/lib/contracts";
import { isWallSnapItem, snapWallPlacement } from "@/lib/decor/footprint";
import type { ShopCategoryKey } from "@/lib/decor/types";
import type { PetSummary } from "@/lib/pets";
import type { WearableSlot } from "@/lib/types";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { Skeleton } from "@/components/shell/Skeleton";
import { haptic } from "@/components/shell/haptics";
import { josa } from "@/components/shell/josa";
import { useVillage } from "@/components/home/VillageProvider";
import { categoryColor } from "@/components/home/petColors";
import { measureWorldInsets } from "@/components/home/worldInsets";
import { studioScopeToShopCategory } from "@/components/shop/shopModel";
import {
  DecorSaveError,
  fetchDecorDraft,
  fetchDecorInventory,
  fetchShopCatalog,
  recallItemFromRoom,
  saveDecorDraftApi,
  savePetWearablesApi,
  useItemThumbnails,
} from "./decorApi";
import {
  clearDecorInitialItem,
  closeDecorStudio,
  setDecorStudioScope,
  useDecorStudioState,
  type StudioScope,
} from "./decorStore";
import { PetDressPreview } from "./PetDressPreview";
import { formatShortTileSize } from "./footprintBridge";
import {
  applyDropToDraft,
  commitStudio,
  computeStudioInsets,
  decorSaveReaction,
  filterOwnedThemes,
  filterRoomFurniture,
  filterWearablesForPet,
  filterYardProps,
  initStudioHistory,
  isGridFull,
  isPetDraftDirty,
  isPointInRect,
  isRoomDraftDirty,
  isYardDraftDirty,
  nearestFreeTile,
  nextDecorRotation,
  nextPetFacing,
  petDraftFromPet,
  placeStudioItem,
  redoStudio,
  remainingStock,
  removeStudioItem,
  resolveOwnedSkinOptions,
  roomDraftFromDto,
  roomDraftFromPet,
  rotateStudioItem,
  scopeForCatalogItem,
  studioTileProblem,
  toDecorDraftDto,
  undoStudio,
  yardDraftFromDto,
  type PetFilterKey,
  type PetStudioDraft,
  type RoomFilterKey,
  type RoomStudioDraft,
  type StudioHistory,
  type YardFilterKey,
  type YardStudioDraft,
} from "./studioModel";
import styles from "./decorStudio.module.css";

const EMPTY_ROOM: RoomStudioDraft = { themeId: "theme_cozy_loft", items: [] };
const EMPTY_YARD: YardStudioDraft = { skinId: "skin_default", items: [] };
const EMPTY_PET: PetStudioDraft = {
  wearables: { head: null, face: null, back: null },
  moveFromPet: {},
};


function itemSwatch(itemId: string): string {
  const hex = CATALOG_ITEMS.find((c) => c.id === itemId)?.paletteHex;
  if (hex) return hex;
  let h = 0;
  for (const ch of itemId) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 42% 62%)`;
}

function DrawerThumb({
  itemId,
  name,
  thumb,
}: {
  itemId: string;
  name: string;
  thumb?: string | null;
}) {
  return (
    <span className={styles.thumbBox}>
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt={name} width={42} height={42} className={styles.thumbImg} />
      ) : (
        <span className={styles.swatch} style={{ background: itemSwatch(itemId) }} aria-hidden />
      )}
    </span>
  );
}

export interface DecorStudioProps {
  open: boolean;
  petId: number | null;
  scope: StudioScope;
  initialItemId?: string | null;
  hidden?: boolean;
  onScopeChange: (scope: StudioScope) => void;
  onOpenShop: (petId: number, category: ShopCategoryKey) => void;
  onClose: () => void;
}

/** Full-screen v4.1 Decor Studio (`방 / 마당 / 펫`) with drag & drop, undo/redo, and batch save. */
export function DecorStudio({
  open,
  petId,
  scope,
  initialItemId = null,
  hidden = false,
  onScopeChange,
  onOpenShop,
  onClose,
}: DecorStudioProps) {
  const { nickname, user, pets, refresh } = useSession();
  const { api, roomPetId, enterRoom, exitRoom, playReaction, say } = useVillage();
  const sheets = useSheets();
  const toast = useToast();

  const pet: PetSummary | null = useMemo(
    () => (petId ? pets.find((p) => p.id === petId) ?? null : pets[0] ?? null),
    [pets, petId]
  );

  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setPortalHost(document.querySelector<HTMLElement>(".rs-root") ?? document.body);
  }, []);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [itemErrorKeys, setItemErrorKeys] = useState<Record<string, string>>({});
  const [shake, setShake] = useState(0);

  const [points, setPoints] = useState<number>(user?.points ?? 0);
  const [clovers, setClovers] = useState<number>(0);
  const [inventory, setInventory] = useState<DecorInventoryItemDto[] | null>(null);

  const [origRoom, setOrigRoom] = useState<RoomStudioDraft>(EMPTY_ROOM);
  const [roomHistory, setRoomHistory] = useState<StudioHistory<RoomStudioDraft>>(() =>
    initStudioHistory(EMPTY_ROOM)
  );
  const [origYard, setOrigYard] = useState<YardStudioDraft>(EMPTY_YARD);
  const [yardHistory, setYardHistory] = useState<StudioHistory<YardStudioDraft>>(() =>
    initStudioHistory(EMPTY_YARD)
  );
  const [origPet, setOrigPet] = useState<PetStudioDraft>(EMPTY_PET);
  const [petHistory, setPetHistory] = useState<StudioHistory<PetStudioDraft>>(() =>
    initStudioHistory(EMPTY_PET)
  );

  const [roomFilter, setRoomFilter] = useState<RoomFilterKey>("all");
  const [yardFilter, setYardFilter] = useState<YardFilterKey>("props");
  const [petFilter, setPetFilter] = useState<PetFilterKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [petFacing, setPetFacing] = useState<FacingDirection>("front");

  // Drag & tap-to-pick state
  const [picked, setPicked] = useState<{ itemId: string; x: number; y: number; rotation: DecorRotation } | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [liveDrag, setLiveDrag] = useState<DecorDragEvent | null>(null);
  const [pointerOverDrawer, setPointerOverDrawer] = useState(false);

  const seqRef = useRef(0);
  const lastPlacedItemRef = useRef<string | null>(null);
  const topBarRef = useRef<HTMLElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const activeCanvasDragRef = useRef<{
    scope: DecorScope;
    itemId: string;
    sourceKey: string | null;
    rotation: DecorRotation;
  } | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const pointerSessionRef = useRef<{
    itemId: string;
    item: DecorInventoryItemDto;
    stockLeft: number;
    pointerId: number;
    startX: number;
    startY: number;
    dragging: boolean;
  } | null>(null);
  const liveDragRef = useRef<DecorDragEvent | null>(null);
  liveDragRef.current = liveDrag;
  const pointerOverDrawerRef = useRef(false);
  pointerOverDrawerRef.current = pointerOverDrawer;
  const switchingRoomRef = useRef(false);
  const suppressClickRef = useRef(false);
  const selectedKeyRef = useRef<string | null>(null);
  selectedKeyRef.current = selectedKey;
  /** A card whose last copy sits in another pet's room: the drop brings it over (no confirm step). */
  const recallOnDropRef = useRef<DecorInventoryItemDto | null>(null);

  const roomDraft = roomHistory.present;
  const yardDraft = yardHistory.present;
  const petDraft = petHistory.present;
  const roomDraftRef = useRef<RoomStudioDraft>(roomDraft);
  roomDraftRef.current = roomDraft;
  const yardDraftRef = useRef<YardStudioDraft>(yardDraft);
  yardDraftRef.current = yardDraft;

  const isRoomDirty = isRoomDraftDirty(origRoom, roomDraft);
  const isYardDirty = isYardDraftDirty(origYard, yardDraft);
  const isPetDirty = isPetDraftDirty(origPet.wearables, petDraft);

  const currentDirty = scope === "room" ? isRoomDirty : scope === "yard" ? isYardDirty : isPetDirty;
  const canUndo =
    scope === "room"
      ? roomHistory.past.length > 0
      : scope === "yard"
        ? yardHistory.past.length > 0
        : petHistory.past.length > 0;
  const canRedo =
    scope === "room"
      ? roomHistory.future.length > 0
      : scope === "yard"
        ? yardHistory.future.length > 0
        : petHistory.future.length > 0;

  const loadAll = useCallback(async () => {
    if (!nickname || !pet) return;
    setLoading(true);
    setSaveError(null);
    setItemErrorKeys({});
    try {
      const [roomRes, yardRes, invItems, shopRes] = await Promise.all([
        fetchDecorDraft(nickname, pet.id, "room").catch(() => null),
        fetchDecorDraft(nickname, pet.id, "yard").catch(() => null),
        fetchDecorInventory(nickname, "all"),
        fetchShopCatalog(nickname).catch(() => null),
      ]);
      const nextRoom = roomRes ? roomDraftFromDto(roomRes.draft) : roomDraftFromPet(pet.room);
      const nextYard = yardRes ? yardDraftFromDto(yardRes.draft) : EMPTY_YARD;
      const nextPet = petDraftFromPet(roomRes?.pet ?? pet);
      setOrigRoom(nextRoom);
      setRoomHistory(initStudioHistory(nextRoom));
      setOrigYard(nextYard);
      setYardHistory(initStudioHistory(nextYard));
      setOrigPet(nextPet);
      setPetHistory(initStudioHistory(nextPet));
      setInventory(invItems);
      if (shopRes) {
        setPoints(shopRes.wallet?.points ?? shopRes.points ?? user?.points ?? 0);
        setClovers(shopRes.wallet?.clovers ?? shopRes.clovers ?? 0);
      } else {
        setPoints(user?.points ?? 0);
      }
    } catch {
      setInventory([]);
      toast.show("꾸미기 정보를 불러오지 못했어요.", "error");
    } finally {
      setLoading(false);
    }
  }, [nickname, pet, toast, user?.points]);

  // Initial load when opened or target pet changes
  const prevOpenPetRef = useRef<{ open: boolean; petId: number | null }>({ open: false, petId: null });
  useEffect(() => {
    const prev = prevOpenPetRef.current;
    prevOpenPetRef.current = { open, petId: pet?.id ?? null };
    if (!open || !pet) return;
    if (!prev.open || prev.petId !== pet.id) {
      setSelectedKey(null);
      setPicked(null);
      setLiveDrag(null);
      setSearchQuery("");
      setPetFacing("front");
      void loadAll();
    }
  }, [open, pet, loadAll]);

  // Refresh inventory automatically upon returning from ShopSheet
  const wasHiddenRef = useRef(hidden);
  useEffect(() => {
    const wasHidden = wasHiddenRef.current;
    wasHiddenRef.current = hidden;
    if (open && wasHidden && !hidden && nickname) {
      void Promise.all([
        fetchDecorInventory(nickname, "all").then((it) => setInventory(it)).catch(() => {}),
        fetchShopCatalog(nickname)
          .then((s) => {
            setPoints(s.wallet?.points ?? s.points ?? 0);
            setClovers(s.wallet?.clovers ?? s.clovers ?? 0);
          })
          .catch(() => {}),
      ]);
    }
  }, [open, hidden, nickname]);

  // Apply initialItemId handed off from Shop ("바로 놓기")
  useEffect(() => {
    if (!open || hidden || loading || !initialItemId || !pet || !inventory) return;
    const item = getCatalogItem(initialItemId);
    clearDecorInitialItem();
    if (!item) return;

    const targetScope = scopeForCatalogItem(initialItemId);
    if (targetScope !== scope) onScopeChange(targetScope);

    if (item.type === "wearable" && item.slot) {
      const slot = item.slot;
      const otherPet = pets.find((p) => p.id !== pet.id && p.wearables[slot] === item.id);
      setPetHistory((h) =>
        commitStudio(h, {
          wearables: { ...h.present.wearables, [slot]: item.id },
          moveFromPet: {
            ...h.present.moveFromPet,
            ...(otherPet ? { [slot]: { petId: otherPet.id, petName: otherPet.name } } : { [slot]: undefined }),
          },
        })
      );
      setPetFilter(slot);
      toast.show(`${josa(item.name, "을/를")} 입혀 보았어요`);
      return;
    }

    if (item.type === "room_theme") {
      if (targetScope === "yard") {
        setYardFilter("skin");
        setYardHistory((h) => commitStudio(h, { ...h.present, skinId: item.id }));
        toast.show(`${josa(item.name, "을/를")} 미리 적용했어요`);
      } else {
        setRoomFilter("theme");
        setRoomHistory((h) => commitStudio(h, { ...h.present, themeId: item.id }));
        toast.show(`${josa(item.name, "을/를")} 미리 적용했어요`);
      }
      return;
    }

    const boardScope: DecorScope = targetScope === "yard" ? "yard" : "room";
    const activeItems = boardScope === "yard" ? yardDraft.items : roomDraft.items;
    const free = nearestFreeTile(boardScope, activeItems, item.id, 0);
    if (!free) {
      toast.show("놓을 빈 칸이 없어요. 가구를 넣은 뒤 다시 놓아 보세요.");
      return;
    }
    const initRot: DecorRotation =
      boardScope === "room" && isWallSnapItem(item.id)
        ? snapWallPlacement(item.id, free.x, free.y, 0).rotation
        : 0;
    if (boardScope === "yard") setYardFilter("props");
    else setRoomFilter("all");
    const shopKey = `new:${++seqRef.current}`;
    if (boardScope === "room") {
      setRoomHistory((h) => commitStudio(h, placeStudioItem(h.present, item.id, free.x, free.y, initRot, shopKey)));
    } else {
      setYardHistory((h) => commitStudio(h, placeStudioItem(h.present, item.id, free.x, free.y, initRot, shopKey)));
    }
    lastPlacedItemRef.current = item.id;
    setSelectedKey(shopKey);
  }, [
    open,
    hidden,
    loading,
    initialItemId,
    pet,
    inventory,
    scope,
    pets,
    roomDraft.items,
    yardDraft.items,
    onScopeChange,
    toast,
  ]);

  const syncedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) syncedKeyRef.current = null;
  }, [open]);
  // Camera + Engine Scope sync (v4.1 contracts + v4 fallbacks)
  useEffect(() => {
    if (!open || !pet || hidden) return;
    let cancelled = false;

    // Move between room and village only when the studio opens or its 방/마당 tab changes. If something
    // else took the user out of the room (e.g. the 마을 button), do not drag them back in: that looped
    // the room forever ("펫 방에서 마을로 못 나가는 버그", 2026-12-10).
    const key = `${pet.id}|${scope}`;
    const scopeChanged = syncedKeyRef.current !== key;
    syncedKeyRef.current = key;
    const syncEngine = async () => {
      if (!scopeChanged && !switchingRoomRef.current) {
        if (api?.setDecorScope) api.setDecorScope(scope === "room" || scope === "yard" ? { scope, petId: pet.id } : null);
        return;
      }
      if (scope === "room" && roomPetId !== pet.id && !switchingRoomRef.current) {
        switchingRoomRef.current = true;
        try {
          await enterRoom(pet.id, categoryColor(pet.category));
        } finally {
          switchingRoomRef.current = false;
        }
      } else if (scope === "yard" && roomPetId !== null && !switchingRoomRef.current) {
        switchingRoomRef.current = true;
        try {
          await exitRoom(categoryColor(pet.category));
        } finally {
          switchingRoomRef.current = false;
        }
      }
      if (cancelled || !api) return;
      if (api.setDecorScope) {
        api.setDecorScope(scope === "room" || scope === "yard" ? { scope, petId: pet.id } : null);
      } else if (scope === "room" || scope === "yard") {
        api.setDecorMode?.(scope === "room");
        api.setYardEditMode?.(scope === "yard" ? pet.id : null);
      } else {
        api.setDecorMode?.(false);
        api.setYardEditMode?.(null);
      }
    };

    void syncEngine();
    return () => {
      cancelled = true;
    };
  }, [open, hidden, scope, pet, api, roomPetId, enterRoom, exitRoom]);

  // Keep engine viewport insets synced to studio topBar + drawer while open
  useEffect(() => {
    if (!api?.setViewportInsets) return;
    if (!open || hidden) {
      api.setViewportInsets(measureWorldInsets(true));
      return;
    }
    const pushInsets = () => {
      api.setViewportInsets?.(
        computeStudioInsets(
          { width: window.innerWidth, height: window.innerHeight },
          {
            topBar: topBarRef.current?.getBoundingClientRect(),
            drawer: drawerRef.current?.getBoundingClientRect(),
            leftRail: document.querySelector(".rs-tabbar")?.getBoundingClientRect(),
          }
        )
      );
    };
    pushInsets();
    const raf = requestAnimationFrame(pushInsets);
    window.addEventListener("resize", pushInsets);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", pushInsets);
      api.setViewportInsets?.(measureWorldInsets(true));
    };
  }, [open, hidden, scope, api]);

  // Tear down engine decor mode when closing studio
  useEffect(() => {
    if (open) return;
    pointerSessionRef.current = null;
    activeCanvasDragRef.current = null;
    api?.cancelDecorDrag?.();
    api?.setDecorGhost?.(null);
    api?.setYardGhost?.(null);
    api?.setDecorSelection?.(null);
    if (api?.setDecorScope) {
      api.setDecorScope(null);
    } else {
      api?.setDecorMode?.(false);
      api?.setYardEditMode?.(null);
    }
  }, [open, api]);

  // Push live draft to engine
  useEffect(() => {
    if (!open || !pet || hidden) return;
    if (scope === "room") {
      api?.setDecorDraft?.(toDecorDraftDto("room", pet.id, roomDraft));
    } else if (scope === "yard") {
      api?.setDecorDraft?.(toDecorDraftDto("yard", pet.id, yardDraft));
    }
  }, [open, hidden, pet, scope, roomDraft, yardDraft, api]);

  // Push ghost preview for tap-to-pick fallback
  const pickedProblem =
    picked && (scope === "room" || scope === "yard")
      ? studioTileProblem(
          scope,
          scope === "room" ? roomDraft.items : yardDraft.items,
          picked.x,
          picked.y,
          undefined,
          picked.itemId,
          picked.rotation
        )
      : null;

  useEffect(() => {
    if (!open || hidden || scope === "pet") {
      api?.setDecorGhost?.(null);
      api?.setYardGhost?.(null);
      return;
    }
    if (scope === "room") {
      api?.setYardGhost?.(null);
      api?.setDecorGhost?.(picked ? { ...picked, valid: !pickedProblem } : null);
    } else {
      api?.setDecorGhost?.(null);
      api?.setYardGhost?.(
        picked
          ? {
              itemId: picked.itemId,
              x: picked.x,
              z: picked.y,
              rotation: picked.rotation,
              valid: !pickedProblem,
            }
          : null
      );
    }
  }, [open, hidden, scope, picked, pickedProblem, api]);

  // Selection sync (the engine draws the highlight; no floating toolbar any more)
  useEffect(() => {
    if (!open || hidden || scope === "pet") {
      api?.setDecorSelection?.(null);
      return;
    }
    api?.setDecorSelection?.(selectedKey);
  }, [open, hidden, scope, selectedKey, api]);

  const commitDraftMutation = useCallback(
    (targetScope: DecorScope, updater: (prev: RoomStudioDraft | YardStudioDraft) => RoomStudioDraft | YardStudioDraft) => {
      setItemErrorKeys({});
      setSaveError(null);
      if (targetScope === "room") {
        setRoomHistory((h) => commitStudio(h, updater(h.present) as RoomStudioDraft));
      } else {
        setYardHistory((h) => commitStudio(h, updater(h.present) as YardStudioDraft));
      }
    },
    []
  );

  // Subscribe to v4.1 engine drag/drop/pick events (+ legacy tap fallbacks)
  useEffect(() => {
    if (!open || !api || hidden || scope === "pet" || !pet) return;
    const offs: Array<() => void> = [];

    if (api.onDecorDragMove) {
      offs.push(
        api.onDecorDragMove((e) => {
          if (!e) {
            const ps = pointerSessionRef.current;
            const active = activeCanvasDragRef.current;
            if (ps?.dragging || active) {
              const pt = lastPointerRef.current;
              const over = isPointInRect(pt.x, pt.y, drawerRef.current?.getBoundingClientRect());
              setPointerOverDrawer(over);
              setLiveDrag({
                scope: active?.scope ?? (scope === "yard" ? "yard" : "room"),
                itemId: active?.itemId ?? ps?.itemId ?? "",
                sourceKey: active?.sourceKey ?? null,
                x: -1,
                y: -1,
                rotation: active?.rotation ?? 0,
                valid: false,
                clientX: pt.x,
                clientY: pt.y,
              });
            } else {
              setLiveDrag(null);
              setPointerOverDrawer(false);
            }
            return;
          }
          activeCanvasDragRef.current = {
            scope: e.scope,
            itemId: e.itemId,
            sourceKey: e.sourceKey,
            rotation: e.rotation,
          };
          lastPointerRef.current = { x: e.clientX, y: e.clientY };
          setLiveDrag(e);
          setPointerOverDrawer(isPointInRect(e.clientX, e.clientY, drawerRef.current?.getBoundingClientRect()));
        })
      );
    }

    if (api.onDecorDrop) {
      offs.push(
        api.onDecorDrop((e) => {
          activeCanvasDragRef.current = null;
          const overDrawer =
            isPointInRect(e.clientX, e.clientY, drawerRef.current?.getBoundingClientRect()) ||
            pointerOverDrawerRef.current;
          setLiveDrag(null);
          setPointerOverDrawer(false);

          if (e.sourceKey && overDrawer) {
            const baseDraft = e.scope === "room" ? roomDraftRef.current : yardDraftRef.current;
            const nextDraft = removeStudioItem(baseDraft, e.sourceKey);
            api.setDecorDraft?.(toDecorDraftDto(e.scope, pet.id, nextDraft));
            commitDraftMutation(e.scope, () => nextDraft);
            setSelectedKey((cur) => (cur === e.sourceKey ? null : cur));
            haptic("tap");
            toast.show("서랍에 넣었어요");
            return;
          }
          if (!e.sourceKey && overDrawer) {
            return;
          }

          const newKey = `new:${++seqRef.current}`;
          const baseDraft = e.scope === "room" ? roomDraftRef.current : yardDraftRef.current;
          const res = applyDropToDraft(e.scope, baseDraft, e, newKey);
          if (!res.accepted) {
            haptic("warn");
            setShake((n) => n + 1);
            toast.show(res.problem ?? "놓을 수 없는 자리예요");
            return;
          }

          api.setDecorDraft?.(toDecorDraftDto(e.scope, pet.id, res.draft));
          if (e.scope === "room") {
            setRoomHistory((h) => commitStudio(h, res.draft as RoomStudioDraft));
          } else {
            setYardHistory((h) => commitStudio(h, res.draft as YardStudioDraft));
          }
          lastPlacedItemRef.current = e.itemId;
          setSelectedKey(res.key);
          haptic("tap");
          setPicked(null);
          setItemErrorKeys({});
          const recall = recallOnDropRef.current;
          recallOnDropRef.current = null;
          if (recall && res.key && recall.itemId === e.itemId) void bringFromOtherRoomRef.current?.(recall, e.scope, res.key);
        })
      );
    }

    if (api.onDecorPickUp) {
      offs.push(
        api.onDecorPickUp((e) => {
          setPicked(null);
          if (e.dragging) {
            activeCanvasDragRef.current = {
              scope: e.scope,
              itemId: e.itemId,
              sourceKey: e.key,
              rotation: 0,
            };
            setSelectedKey(null);
            return;
          }
          activeCanvasDragRef.current = null;
          haptic("tap");
          if (selectedKeyRef.current === e.key) {
            // Second tap on the same piece turns it 90° (no toolbar button needed).
            commitDraftMutation(e.scope, (d) => rotateStudioItem(d, e.key));
            return;
          }
          setSelectedKey(e.key);
        })
      );
    }

    return () => {
      offs.forEach((off) => off());
    };
  }, [open, hidden, api, scope, pet, commitDraftMutation, toast]);

  // Cancel active drag cleanly if viewport resizes mid-drag
  useEffect(() => {
    if (!open) return;
    const onResize = () => {
      if (!pointerSessionRef.current?.dragging && !liveDragRef.current) return;
      pointerSessionRef.current = null;
      setLiveDrag(null);
      setPointerOverDrawer(false);
      api?.cancelDecorDrag?.();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [open, api]);

  const handleUndo = useCallback(() => {
    setSaveError(null);
    setItemErrorKeys({});
    if (scope === "room") setRoomHistory(undoStudio);
    else if (scope === "yard") setYardHistory(undoStudio);
    else setPetHistory(undoStudio);
  }, [scope]);

  const handleRedo = useCallback(() => {
    setSaveError(null);
    setItemErrorKeys({});
    if (scope === "room") setRoomHistory(redoStudio);
    else if (scope === "yard") setYardHistory(redoStudio);
    else setPetHistory(redoStudio);
  }, [scope]);

  const handleRotateSelected = useCallback(() => {
    if (scope === "pet") {
      setPetFacing((f) => nextPetFacing(f, 1));
      return;
    }
    if (liveDragRef.current) {
      api?.rotateDecorDrag?.();
      setLiveDrag((d) => (d ? { ...d, rotation: nextDecorRotation(d.rotation) } : d));
      return;
    }
    if (picked) {
      setPicked((p) => (p ? { ...p, rotation: nextDecorRotation(p.rotation) } : p));
      return;
    }
    if (selectedKey && (scope === "room" || scope === "yard")) {
      commitDraftMutation(scope, (d) => rotateStudioItem(d, selectedKey));
      haptic("tap");
    }
  }, [scope, api, picked, selectedKey, commitDraftMutation]);

  const handlePutAwaySelected = useCallback(() => {
    if (!selectedKey || scope === "pet") return;
    commitDraftMutation(scope, (d) => removeStudioItem(d, selectedKey));
    setSelectedKey(null);
    haptic("tap");
  }, [selectedKey, scope, commitDraftMutation]);

  const handleAttemptClose = useCallback(async () => {
    const anyDirty = isRoomDirty || isYardDirty || isPetDirty;
    if (anyDirty) {
      const answer = await sheets.confirm({
        title: "저장하지 않은 변경이 있어요",
        body: "변경한 배치를 저장하지 않고 나갈까요?",
        confirmLabel: "나가기",
        cancelLabel: "계속 꾸미기",
      });
      if (answer !== "confirm") return;
    }
    onClose();
  }, [isRoomDirty, isYardDirty, isPetDirty, sheets, onClose]);

  const handleSwitchScope = useCallback(
    async (next: StudioScope) => {
      if (next === scope) return;
      if (currentDirty) {
        const label = next === "room" ? "방" : next === "yard" ? "마당" : "펫";
        const answer = await sheets.confirm({
          title: "저장하지 않은 변경이 있어요",
          body: `저장하지 않고 ${label} 꾸미기로 이동할까요?`,
          confirmLabel: "이동하기",
          cancelLabel: "계속 꾸미기",
        });
        if (answer !== "confirm") return;
      }
      setPicked(null);
      setSelectedKey(null);
      setLiveDrag(null);
      setSearchQuery("");
      setSaveError(null);
      setItemErrorKeys({});
      onScopeChange(next);
    },
    [scope, currentDirty, sheets, onScopeChange]
  );

  // Global keyboard shortcuts inside studio
  useEffect(() => {
    if (!open || hidden) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (inInput) return;

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        handleRotateSelected();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedKey && scope !== "pet") {
          e.preventDefault();
          handlePutAwaySelected();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (liveDragRef.current) {
          api?.cancelDecorDrag?.();
          setLiveDrag(null);
          setPointerOverDrawer(false);
        } else if (picked) {
          setPicked(null);
        } else if (selectedKey) {
          setSelectedKey(null);
        } else {
          void handleAttemptClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    open,
    hidden,
    scope,
    picked,
    selectedKey,
    api,
    handleUndo,
    handleRedo,
    handleRotateSelected,
    handlePutAwaySelected,
    handleAttemptClose,
  ]);

  // Saving via BE-2's batch APIs
  const handleSave = async () => {
    if (!nickname || !pet || saving) return;
    setSaving(true);
    setSaveError(null);
    setItemErrorKeys({});
    try {
      if (scope === "room") {
        const res = await saveDecorDraftApi(pet.id, {
          nickname,
          scope: "room",
          themeId: roomDraft.themeId,
          items: roomDraft.items.map(({ key, itemId, x, y, rotation }) => ({
            key,
            itemId,
            x,
            y,
            rotation,
          })),
        });
        const cleanNext = roomDraftFromDto(res.draft);
        setOrigRoom(cleanNext);
        setRoomHistory(initStudioHistory(cleanNext));
        if (selectedKey && res.keyMap[selectedKey]) {
          setSelectedKey(res.keyMap[selectedKey]);
        }
        playReaction(pet.id, "happy");
        say(
          pet.id,
          decorSaveReaction("room", lastPlacedItemRef.current, roomDraft.themeId !== origRoom.themeId)
        );
        toast.show("방 배치를 저장했어요", "success");
      } else if (scope === "yard") {
        const res = await saveDecorDraftApi(pet.id, {
          nickname,
          scope: "yard",
          skinId: yardDraft.skinId,
          items: yardDraft.items.map(({ key, itemId, x, y, rotation }) => ({
            key,
            itemId,
            x,
            y,
            rotation,
          })),
        });
        const cleanNext = yardDraftFromDto(res.draft);
        setOrigYard(cleanNext);
        setYardHistory(initStudioHistory(cleanNext));
        if (selectedKey && res.keyMap[selectedKey]) {
          setSelectedKey(res.keyMap[selectedKey]);
        }
        playReaction(pet.id, "happy");
        say(
          pet.id,
          decorSaveReaction("yard", lastPlacedItemRef.current, yardDraft.skinId !== origYard.skinId)
        );
        toast.show("마당 배치를 저장했어요", "success");
      } else {
        const needsSwap = Object.values(petDraft.moveFromPet).some(Boolean);
        let result;
        try {
          result = await savePetWearablesApi(pet.id, {
            nickname,
            wearables: petDraft.wearables,
            swap: needsSwap,
          });
        } catch (err) {
          if (err instanceof DecorSaveError && err.code === "wearable_in_use") {
            const ans = await sheets.confirm({
              title: "다른 펫이 착용하고 있어요",
              body: "착용 중인 소품을 옮겨 입힐까요?",
              confirmLabel: "옮겨 입히기",
              cancelLabel: "취소",
            });
            if (ans !== "confirm") {
              setSaving(false);
              return;
            }
            result = await savePetWearablesApi(pet.id, {
              nickname,
              wearables: petDraft.wearables,
              swap: true,
            });
          } else {
            throw err;
          }
        }
        const savedNext = petDraftFromPet(result.pet);
        setOrigPet(savedNext);
        setPetHistory(initStudioHistory(savedNext));
        playReaction(pet.id, "happy");
        say(pet.id, decorSaveReaction("pet", null, true));
        toast.show(
          result.movedFrom.length > 0 ? "다른 펫의 소품을 옮겨 입혔어요" : "옷차림을 저장했어요",
          "success"
        );
      }
      await Promise.all([loadAll(), refresh()]);
    } catch (err) {
      if (err instanceof DecorSaveError) {
        setSaveError(err.themeError ?? err.skinError ?? err.message);
        if (err.itemErrors.length > 0) {
          const map: Record<string, string> = {};
          for (const ie of err.itemErrors) {
            if (ie.key) map[ie.key] = ie.message;
            if (ie.itemId) map[ie.itemId] = ie.message;
          }
          setItemErrorKeys(map);
          const firstKey = err.itemErrors[0]?.key;
          if (firstKey) setSelectedKey(firstKey);
        }
      } else {
        setSaveError("저장에 실패했어요. 잠시 후 다시 시도해 주세요.");
      }
      setShake((n) => n + 1);
    } finally {
      setSaving(false);
    }
  };

  /**
   * The last copy sits in another pet's room: take it from there in the same gesture
   * (the drop/tap already placed it here; on failure the placement is rolled back).
   */
  const bringFromOtherRoom = async (item: DecorInventoryItemDto, targetScope: DecorScope, placedKey: string) => {
    if (!nickname || !pet) return;
    const otherRoom = item.usedIn.find((u) => u.scope === "room" && u.petId !== pet.id);
    if (!otherRoom) return;
    try {
      await recallItemFromRoom(nickname, pet.id, otherRoom.placementId, item.itemId, otherRoom.petId);
      const inv = await fetchDecorInventory(nickname, "all").catch(() => null);
      if (inv) setInventory(inv);
      toast.show(`${otherRoom.petName} 방에서 ${josa(item.name, "을/를")} 가져왔어요`);
    } catch {
      commitDraftMutation(targetScope, (d) => removeStudioItem(d, placedKey));
      setSelectedKey(null);
      toast.show(`${otherRoom.petName} 방에서 가져오지 못했어요.`, "error");
    }
  };
  const bringFromOtherRoomRef = useRef(bringFromOtherRoom);
  const tapPickRef = useRef<((item: DecorInventoryItemDto, stockLeft: number) => void) | null>(null);
  bringFromOtherRoomRef.current = bringFromOtherRoom;

  /** Tap a card: it goes straight onto the nearest free tile and stays selected (drag it to fine-tune). */
  const handleTapPickItem = (item: DecorInventoryItemDto, stockLeft: number) => {
    if (scope !== "room" && scope !== "yard") return;
    const activeItems = scope === "room" ? roomDraft.items : yardDraft.items;
    const elsewhere =
      stockLeft <= 0 && scope === "room" ? item.usedIn.find((u) => u.scope === "room" && u.petId !== pet?.id) : null;
    if (stockLeft <= 0 && !elsewhere) {
      // Already in this room: point at it instead of doing nothing.
      const here = activeItems.find((it) => it.itemId === item.itemId);
      if (here) {
        setSelectedKey(here.key);
        haptic("tap");
      }
      return;
    }
    const free = nearestFreeTile(scope, activeItems, item.itemId, 0);
    if (!free) {
      setShake((n) => n + 1);
      toast.show("빈 칸이 없어요. 놓인 가구 하나를 서랍으로 끌어 넣어 보세요.");
      return;
    }
    const initRot: DecorRotation =
      scope === "room" && isWallSnapItem(item.itemId)
        ? snapWallPlacement(item.itemId, free.x, free.y, 0).rotation
        : 0;
    const newKey = `new:${++seqRef.current}`;
    commitDraftMutation(scope, (d) => placeStudioItem(d, item.itemId, free.x, free.y, initRot, newKey));
    lastPlacedItemRef.current = item.itemId;
    setPicked(null);
    setSelectedKey(newKey);
    haptic("tap");
    if (elsewhere) void bringFromOtherRoom(item, scope, newKey);
  };

  tapPickRef.current = handleTapPickItem;

  const handleTryWearable = (item: DecorInventoryItemDto) => {
    if (!pet) return;
    const slot = item.slot ?? getCatalogItem(item.itemId)?.slot;
    if (!slot) return;
    const isEquipped = petDraft.wearables[slot] === item.itemId;
    if (isEquipped) {
      setPetHistory((h) =>
        commitStudio(h, {
          wearables: { ...h.present.wearables, [slot]: null },
          moveFromPet: { ...h.present.moveFromPet, [slot]: undefined },
        })
      );
      return;
    }
    const otherWearer = item.usedIn.find((u) => u.scope === "wearable" && u.petId !== pet.id);
    const needTransfer = item.remainingQty <= 0 && Boolean(otherWearer);
    setPetHistory((h) =>
      commitStudio(h, {
        wearables: { ...h.present.wearables, [slot]: item.itemId },
        moveFromPet: {
          ...h.present.moveFromPet,
          [slot]: needTransfer && otherWearer ? { petId: otherWearer.petId, petName: otherWearer.petName } : undefined,
        },
      })
    );
    haptic("tap");
  };

  // Drawer card pointerdown -> drag or tap
  const handleCardPointerDown = (e: React.PointerEvent<HTMLButtonElement>, item: DecorInventoryItemDto, stockLeft: number) => {
    if (e.button > 0) return;
    if (scope === "pet") return;
    if (stockLeft <= 0) {
      const elsewhere = scope === "room" && item.usedIn.find((u) => u.scope === "room" && u.petId !== pet?.id);
      if (!elsewhere) return; // the plain click selects the piece already in this room
      recallOnDropRef.current = item;
    } else {
      recallOnDropRef.current = null;
    }
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    pointerSessionRef.current = {
      itemId: item.itemId,
      item,
      stockLeft,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dragging: false,
    };
    api?.beginDecorDrag?.(item.itemId, {
      clientX: e.clientX,
      clientY: e.clientY,
      pointerId: e.pointerId,
    });
  };

  useEffect(() => {
    if (!open || hidden) return;
    const onMove = (ev: PointerEvent) => {
      lastPointerRef.current = { x: ev.clientX, y: ev.clientY };
      const ps = pointerSessionRef.current;
      const active = activeCanvasDragRef.current;

      if (ps && ev.pointerId === ps.pointerId) {
        const dist = Math.hypot(ev.clientX - ps.startX, ev.clientY - ps.startY);
        if (!ps.dragging && dist > 8) {
          ps.dragging = true;
          setPicked(null);
          setSelectedKey(null);
          const currentScope: DecorScope = scope === "yard" ? "yard" : "room";
          setLiveDrag({
            scope: currentScope,
            itemId: ps.itemId,
            sourceKey: null,
            x: -1,
            y: -1,
            rotation: 0,
            valid: true,
            clientX: ev.clientX,
            clientY: ev.clientY,
          });
          setPointerOverDrawer(isPointInRect(ev.clientX, ev.clientY, drawerRef.current?.getBoundingClientRect()));
          return;
        }
      }

      if (ps?.dragging || active) {
        const over = isPointInRect(ev.clientX, ev.clientY, drawerRef.current?.getBoundingClientRect());
        setPointerOverDrawer(over);
        setLiveDrag((d) =>
          d && d.x < 0 ? { ...d, clientX: ev.clientX, clientY: ev.clientY } : d
        );
      }
    };

    const onEnd = (ev: PointerEvent) => {
      lastPointerRef.current = { x: ev.clientX, y: ev.clientY };
      const ps = pointerSessionRef.current;
      if (ps && ev.pointerId === ps.pointerId) {
        pointerSessionRef.current = null;
        activeCanvasDragRef.current = null;
        if (ps.dragging) {
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 80);
          if (!api?.onDecorDrop) {
            const item = inventory?.find((i) => i.itemId === ps.itemId);
            if (item && !pointerOverDrawerRef.current) {
              handleTapPickItem(item, 1);
            }
          }
        } else {
          // A press without movement is a tap: the engine holds the pointer, so the button's
          // click may never fire. Place the piece from here and swallow a late click.
          api?.cancelDecorDrag?.();
          recallOnDropRef.current = null;
          suppressClickRef.current = true;
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 120);
          tapPickRef.current?.(ps.item, ps.stockLeft);
        }
        setLiveDrag(null);
        setPointerOverDrawer(false);
        return;
      }

      if (activeCanvasDragRef.current) {
        activeCanvasDragRef.current = null;
        if (!api?.onDecorDrop) {
          setLiveDrag(null);
          setPointerOverDrawer(false);
        }
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hidden, scope, api, inventory]);

  // Compute drawer lists
  const roomFurnitureItems = useMemo(
    () => (inventory ? filterRoomFurniture(inventory, roomFilter, searchQuery) : []),
    [inventory, roomFilter, searchQuery]
  );
  const ownedThemes = useMemo(
    () => (inventory ? filterOwnedThemes(inventory, searchQuery) : []),
    [inventory, searchQuery]
  );
  const yardPropItems = useMemo(
    () => (inventory ? filterYardProps(inventory, searchQuery) : []),
    [inventory, searchQuery]
  );
  const yardSkinOptions = useMemo(() => {
    if (!inventory) return [];
    const allSkins = resolveOwnedSkinOptions(inventory);
    const q = searchQuery.trim().toLowerCase();
    return q ? allSkins.filter((s) => s.name.toLowerCase().includes(q)) : allSkins;
  }, [inventory, searchQuery]);
  const wearableItems = useMemo(
    () => (inventory ? filterWearablesForPet(inventory, petFilter, searchQuery) : []),
    [inventory, petFilter, searchQuery]
  );

  const thumbIds = useMemo(() => {
    const ids = new Set<string>();
    (inventory ?? []).forEach((it) => ids.add(it.itemId));
    yardSkinOptions.forEach((s) => ids.add(s.itemId));
    return Array.from(ids);
  }, [inventory, yardSkinOptions]);
  const thumbs = useItemThumbnails(api, thumbIds, open && !hidden, 64);

  const showSearchBox =
    scope === "room"
      ? (roomFilter === "theme" ? ownedThemes.length : roomFurnitureItems.length) >= 5 || searchQuery.length > 0
      : scope === "yard"
        ? yardPropItems.length >= 5 || searchQuery.length > 0
        : wearableItems.length >= 5 || searchQuery.length > 0;

  const selectedItem =
    selectedKey && scope !== "pet"
      ? (scope === "room" ? roomDraft.items : yardDraft.items).find((it) => it.key === selectedKey) ?? null
      : null;

  const fullGridNow =
    scope === "room"
      ? isGridFull("room", roomDraft.items)
      : scope === "yard"
        ? isGridFull("yard", yardDraft.items)
        : false;

  if (!open || !pet || !portalHost) return null;

  const overlayNode = (
    <div
      className={`rs-scope ${styles.studioOverlay} ${shake ? styles.isShaking : ""}`}
      data-hidden={hidden ? "true" : undefined}
      role="region"
      aria-label="꾸미기 스튜디오"
    >
      {/* Top Bar */}
      <header ref={topBarRef} className={styles.topBar}>
        <div className={styles.barLeft}>
          <button
            type="button"
            className="rs-icon-btn"
            aria-label="꾸미기 닫기"
            onClick={() => void handleAttemptClose()}
          >
            <Icon name="close" size={20} />
          </button>
          <span className={`${styles.petTag} rs-pixel`}>{pet.name}</span>
          <div className={styles.scopeTabs} role="tablist" aria-label="꾸미기 영역">
            {(
              [
                ["room", "방"],
                ["yard", "마당"],
                ["pet", "펫"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={scope === k}
                className={`${styles.scopeBtn} ${scope === k ? styles.scopeBtnActive : ""}`}
                onClick={() => void handleSwitchScope(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.barCenter}>
          <div className={styles.historyBtns}>
            <button
              type="button"
              className="rs-icon-btn"
              aria-label="되돌리기"
              disabled={!canUndo}
              onClick={handleUndo}
            >
              <Icon name="undo" size={18} />
            </button>
            <button
              type="button"
              className="rs-icon-btn"
              aria-label="다시하기"
              disabled={!canRedo}
              onClick={handleRedo}
            >
              <Icon name="redo" size={18} />
            </button>
          </div>

          <div className={styles.walletShopRow}>
            <button
              type="button"
              className={styles.walletPill}
              onClick={() => onOpenShop(pet.id, studioScopeToShopCategory(scope))}
              aria-label="보유 재화, 눌러서 상점 열기"
            >
              <span>{points.toLocaleString()}P</span>
              <span className={styles.walletSub}>네잎 {clovers}</span>
            </button>
            <button
              type="button"
              className={styles.shopChipBtn}
              onClick={() => onOpenShop(pet.id, studioScopeToShopCategory(scope))}
            >
              상점
            </button>
          </div>
        </div>

        <div className={styles.barRight}>
          <button
            type="button"
            className={styles.saveBtn}
            disabled={!currentDirty || saving}
            onClick={() => void handleSave()}
          >
            {saving ? "저장 중…" : "저장"}
          </button>
        </div>
      </header>

      {/* Center canvas overlay chrome */}
      <div className={styles.centerChrome}>
        <div className={styles.topNoticeStack}>
          {saveError ? (
            <div className={styles.errorPill} role="alert">
              <span>{saveError}</span>
              <button
                type="button"
                className="rs-btn rs-btn--sm rs-btn--soft"
                onClick={() => void handleSave()}
              >
                다시 시도
              </button>
            </div>
          ) : null}

          {fullGridNow && !picked && !liveDrag ? (
            <div className={styles.infoPill}>
              빈 칸이 없어요. 놓인 가구 하나를 서랍으로 끌어 넣어 보세요.
            </div>
          ) : null}

        </div>

        {scope === "pet" ? (
          <PetDressPreview
            pet={pet}
            draft={petDraft}
            facing={petFacing}
            onChangeFacing={setPetFacing}
            onUnequipSlot={(slot: WearableSlot) => {
              setPetHistory((h) =>
                commitStudio(h, {
                  wearables: { ...h.present.wearables, [slot]: null },
                  moveFromPet: { ...h.present.moveFromPet, [slot]: undefined },
                })
              );
            }}
            inventory={inventory ?? []}
          />
        ) : (
          <span />
        )}

        {scope !== "pet" ? (
          <p className={`${styles.hintLine} ${liveDrag && pointerOverDrawer ? styles.hintLineDrop : ""}`} role="status">
            {liveDrag
              ? pointerOverDrawer
                ? "놓으면 서랍에 넣어요"
                : liveDrag.sourceKey
                  ? "원하는 칸에 놓아요. 서랍으로 끌면 넣어요"
                  : "원하는 칸에 놓아요. 빨간 칸에는 놓을 수 없어요"
              : selectedItem
                ? "한 번 더 누르면 돌아가요. 끌어서 옮기고, 서랍으로 끌면 넣어요"
                : "카드를 누르거나 끌어서 놓아요"}
          </p>
        ) : null}
      </div>

      {/* Drag Ghost fallback when pointer starts over drawer before entering engine */}
      {liveDrag && liveDrag.x < 0 ? (
        <div
          className={`${styles.dragGhostPill} ${!liveDrag.valid ? styles.dragGhostPillInvalid : ""}`}
          style={{ left: liveDrag.clientX, top: liveDrag.clientY }}
        >
          <DrawerThumb
            itemId={liveDrag.itemId}
            name={getCatalogItem(liveDrag.itemId)?.name ?? liveDrag.itemId}
            thumb={thumbs[liveDrag.itemId]}
          />
          <span>{getCatalogItem(liveDrag.itemId)?.name ?? liveDrag.itemId}</span>
        </div>
      ) : null}

      {/* Bottom Drawer (<1024px) / Right Side Drawer (>=1024px) */}
      <section
        ref={drawerRef}
        className={`${styles.drawer} ${pointerOverDrawer ? styles.drawerDropReady : ""}`}
        aria-label="꾸미기 서랍"
      >
        <div className={styles.drawerHeader}>
          <div className={styles.filterChips} role="tablist" aria-label="서랍 분류">
            {scope === "room"
              ? (
                  [
                    ["all", "전체"],
                    ["furniture", "가구"],
                    ["light_plant", "조명·화분"],
                    ["theme", "벽지·바닥"],
                  ] as [RoomFilterKey, string][]
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="tab"
                    aria-selected={roomFilter === k}
                    className={`${styles.filterChip} ${roomFilter === k ? styles.filterChipActive : ""}`}
                    onClick={() => setRoomFilter(k)}
                  >
                    {label}
                  </button>
                ))
              : scope === "yard"
                ? (
                    [
                      ["props", "마당 소품"],
                      ["skin", "집 외관"],
                    ] as [YardFilterKey, string][]
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      role="tab"
                      aria-selected={yardFilter === k}
                      className={`${styles.filterChip} ${yardFilter === k ? styles.filterChipActive : ""}`}
                      onClick={() => setYardFilter(k)}
                    >
                      {label}
                    </button>
                  ))
                : (
                    [
                      ["all", "전체"],
                      ["head", "머리"],
                      ["face", "얼굴"],
                      ["back", "등"],
                    ] as [PetFilterKey, string][]
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      role="tab"
                      aria-selected={petFilter === k}
                      className={`${styles.filterChip} ${petFilter === k ? styles.filterChipActive : ""}`}
                      onClick={() => setPetFilter(k)}
                    >
                      {label}
                    </button>
                  ))}
          </div>

          {showSearchBox ? (
            <input
              type="search"
              className={styles.searchInput}
              placeholder="이름 찾기"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="서랍 아이템 검색"
            />
          ) : null}
        </div>

        <div className={styles.drawerItems}>
          {inventory === null || loading ? (
            Array.from({ length: 6 }, (_, i) => <Skeleton key={i} width={96} height={114} radius={16} />)
          ) : scope === "room" && roomFilter === "theme" ? (
            ownedThemes.length > 0 ? (
              ownedThemes.map((it) => {
                const current = roomDraft.themeId === it.itemId;
                return (
                  <button
                    key={it.itemId}
                    type="button"
                    className={`${styles.card} ${current ? styles.cardPicked : ""}`}
                    onClick={() => {
                      commitDraftMutation("room", (d) => ({ ...d, themeId: it.itemId }));
                      haptic("tap");
                    }}
                  >
                    <DrawerThumb itemId={it.itemId} name={it.name} thumb={thumbs[it.itemId]} />
                    <span className={styles.cardName}>{it.name}</span>
                    {current ? <span className={`${styles.statusTag} ${styles.statusTagBrand}`}>사용 중</span> : null}
                  </button>
                );
              })
            ) : (
              <div className={styles.emptyDrawer}>
                <span>가진 벽지·바닥이 없어요.</span>
                <button
                  type="button"
                  className="rs-btn rs-btn--soft rs-btn--sm"
                  onClick={() => onOpenShop(pet.id, "theme")}
                >
                  상점 보러 가기
                </button>
              </div>
            )
          ) : scope === "room" ? (
            roomFurnitureItems.length > 0 ? (
              roomFurnitureItems.map((it) => {
                const left = remainingStock(it.itemId, it.availableQty, origRoom.items, roomDraft.items);
                const otherRoom = left <= 0 ? it.usedIn.find((u) => u.scope === "room" && u.petId !== pet.id) : null;
                const elsewhere = Boolean(otherRoom);
                const placedHere = left <= 0 && !elsewhere;
                const isPicked = picked?.itemId === it.itemId;
                const hasErr = Boolean(itemErrorKeys[it.itemId]);
                return (
                  <button
                    key={it.itemId}
                    type="button"
                    aria-label={`${it.name}${placedHere ? ", 이 방에 놓여 있음" : elsewhere && otherRoom ? `, ${otherRoom.petName} 방에 있음` : ""}`}
                    onPointerDown={(e) => handleCardPointerDown(e, it, left)}
                    onClick={() => {
                      if (suppressClickRef.current) return;
                      handleTapPickItem(it, left);
                    }}
                    className={`${styles.card} ${isPicked ? styles.cardPicked : ""} ${
                      elsewhere ? styles.cardElsewhere : placedHere ? styles.cardOut : ""
                    } ${hasErr ? styles.cardError : ""}`}
                  >
                    {formatShortTileSize(it.itemId) !== "1×1" ? (
                      <span className={styles.sizeTag}>{formatShortTileSize(it.itemId)}</span>
                    ) : null}
                    {left > 1 ? <span className={styles.qtyBadge}>{left}</span> : null}
                    <DrawerThumb itemId={it.itemId} name={it.name} thumb={thumbs[it.itemId]} />
                    <span className={styles.cardName}>{it.name}</span>
                    {elsewhere && otherRoom ? (
                      <span className={styles.cardNote}>{otherRoom.petName} 방에 있어요</span>
                    ) : placedHere ? (
                      <span className={styles.cardNote}>놓여 있어요</span>
                    ) : null}
                  </button>
                );
              })
            ) : (
              <div className={styles.emptyDrawer}>
                <span>가진 방 가구가 없어요.</span>
                <button
                  type="button"
                  className="rs-btn rs-btn--soft rs-btn--sm"
                  onClick={() => onOpenShop(pet.id, "room_furniture")}
                >
                  상점 보러 가기
                </button>
              </div>
            )
          ) : scope === "yard" && yardFilter === "skin" ? (
            yardSkinOptions.map((skin) => {
              const current = yardDraft.skinId === skin.itemId;
              return (
                <button
                  key={skin.itemId}
                  type="button"
                  className={`${styles.card} ${current ? styles.cardPicked : ""}`}
                  onClick={() => {
                    commitDraftMutation("yard", (d) => ({ ...d, skinId: skin.itemId }));
                    haptic("tap");
                  }}
                >
                  <DrawerThumb itemId={skin.itemId} name={skin.name} thumb={thumbs[skin.itemId]} />
                  <span className={styles.cardName}>{skin.name}</span>
                  {current ? <span className={`${styles.statusTag} ${styles.statusTagBrand}`}>적용 중</span> : null}
                </button>
              );
            })
          ) : scope === "yard" ? (
            yardPropItems.length > 0 ? (
              yardPropItems.map((it) => {
                const left = remainingStock(it.itemId, it.availableQty, origYard.items, yardDraft.items);
                const otherYard = left <= 0 ? it.usedIn.find((u) => u.scope === "yard" && u.petId !== pet.id) : null;
                const placedHere = left <= 0;
                const isPicked = picked?.itemId === it.itemId;
                const hasErr = Boolean(itemErrorKeys[it.itemId]);
                return (
                  <button
                    key={it.itemId}
                    type="button"
                    onPointerDown={(e) => handleCardPointerDown(e, it, left)}
                    onClick={() => {
                      if (suppressClickRef.current) return;
                      handleTapPickItem(it, left);
                    }}
                    className={`${styles.card} ${isPicked ? styles.cardPicked : ""} ${
                      placedHere ? styles.cardOut : ""
                    } ${hasErr ? styles.cardError : ""}`}
                  >
                    {formatShortTileSize(it.itemId) !== "1×1" ? (
                      <span className={styles.sizeTag}>{formatShortTileSize(it.itemId)}</span>
                    ) : null}
                    {left > 1 ? <span className={styles.qtyBadge}>{left}</span> : null}
                    <DrawerThumb itemId={it.itemId} name={it.name} thumb={thumbs[it.itemId]} />
                    <span className={styles.cardName}>{it.name}</span>
                    {otherYard ? (
                      <span className={styles.cardNote}>{otherYard.petName} 마당에 있어요</span>
                    ) : placedHere ? (
                      <span className={styles.cardNote}>놓여 있어요</span>
                    ) : null}
                  </button>
                );
              })
            ) : (
              <div className={styles.emptyDrawer}>
                <span>가진 마당 소품이 없어요.</span>
                <button
                  type="button"
                  className="rs-btn rs-btn--soft rs-btn--sm"
                  onClick={() => onOpenShop(pet.id, "yard")}
                >
                  상점 보러 가기
                </button>
              </div>
            )
          ) : wearableItems.length > 0 ? (
            wearableItems.map((it) => {
              const slot = it.slot ?? getCatalogItem(it.itemId)?.slot;
              const wornHere = Boolean(slot && petDraft.wearables[slot] === it.itemId);
              const otherWearer = it.usedIn.find((u) => u.scope === "wearable" && u.petId !== pet.id);
              const inUseByOther = !wornHere && it.remainingQty <= 0 && Boolean(otherWearer);
              return (
                <button
                  key={it.itemId}
                  type="button"
                  onClick={() => handleTryWearable(it)}
                  className={`${styles.card} ${wornHere ? styles.cardPicked : ""} ${
                    inUseByOther ? styles.cardElsewhere : ""
                  }`}
                >
                  <DrawerThumb itemId={it.itemId} name={it.name} thumb={thumbs[it.itemId]} />
                  <span className={styles.cardName}>{it.name}</span>
                  {wornHere ? (
                    <span className={`${styles.statusTag} ${styles.statusTagBrand}`}>착용 중</span>
                  ) : inUseByOther && otherWearer ? (
                    <span className={`${styles.statusTag} ${styles.statusTagAccent}`}>
                      {otherWearer.petName} 착용 중
                    </span>
                  ) : null}
                </button>
              );
            })
          ) : (
            <div className={styles.emptyDrawer}>
              <span>가진 펫 옷이 없어요.</span>
              <button
                type="button"
                className="rs-btn rs-btn--soft rs-btn--sm"
                onClick={() => onOpenShop(pet.id, "wearable")}
              >
                상점 보러 가기
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );

  return createPortal(overlayNode, portalHost);
}

/** Global studio host mounted in SheetsHost so opening/closing works across Home, Room, and Shop. */
export function DecorStudioHost({
  shopOpen = false,
  onOpenShop,
}: {
  shopOpen?: boolean;
  onOpenShop: (petId: number, category: ShopCategoryKey) => void;
}) {
  const studio = useDecorStudioState();
  const village = useVillage();
  // Closing goes back to where the studio was opened (room or village, and the shop after "바로 배치"),
  // instead of leaving the user wherever the 방/마당 tabs moved the camera (2026-12-10 flow review).
  const origin = useRef<{ roomPetId: number | null; returnTo: "shop" | null; petId: number | null } | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (studio.open && !wasOpen.current) {
      origin.current = {
        roomPetId: studio.origin ? studio.origin.roomPetId : village.roomPetId,
        returnTo: studio.origin?.returnTo ?? null,
        petId: studio.petId,
      };
    }
    if (!studio.open && wasOpen.current && origin.current) {
      const o = origin.current;
      origin.current = null;
      const pet = o.roomPetId;
      if (pet !== village.roomPetId) {
        if (pet === null) void village.exitRoom();
        else void village.enterRoom(pet, "#4f8a6b");
      }
      if (o.returnTo === "shop" && o.petId) onOpenShop(o.petId, "room_furniture");
    }
    wasOpen.current = studio.open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studio.open]);
  // the app chrome (tab rail, radio, zoom) steps aside while decorating: × / Esc are the way out
  useEffect(() => {
    if (studio.open) document.documentElement.dataset.studio = "";
    else delete document.documentElement.dataset.studio;
  }, [studio.open]);
  return (
    <DecorStudio
      open={studio.open}
      petId={studio.petId}
      scope={studio.scope}
      initialItemId={studio.initialItemId}
      hidden={shopOpen}
      onScopeChange={setDecorStudioScope}
      onOpenShop={onOpenShop}
      onClose={closeDecorStudio}
    />
  );
}
