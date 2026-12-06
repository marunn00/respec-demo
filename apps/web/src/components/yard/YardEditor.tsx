"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { buyShopItem, formatApiError, getInventory } from "@/lib/apiClient";
import { CATALOG_ITEMS } from "@/lib/catalog";
import type { InventoryItemSummary } from "@/lib/inventory";
import { renderItemThumbnail } from "@/scene/village/itemThumbnailer";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { Skeleton } from "@/components/shell/Skeleton";
import { haptic } from "@/components/shell/haptics";
import { josa } from "@/components/shell/josa";
import { useVillage } from "@/components/home/VillageProvider";
import { fetchHouseDecor, saveHouseDecor } from "./yardApi";
import {
  availableYardStock,
  commitYard,
  draftFromHouseDecor,
  filterYardInventoryProps,
  findYardItemAt,
  formatYardError,
  initYardHistory,
  isYardDirty,
  moveYardItem,
  nearestEmptyYardTile,
  normalizeYardRotation,
  placeYardItem,
  redoYard,
  removeYardItem,
  resolveHouseSkinOptions,
  rotateYardItem,
  setHouseSkin,
  toHouseDecorPayload,
  undoYard,
  YARD_COLS,
  YARD_ROWS,
  yardSaveReaction,
  yardTileProblem,
  type YardDraft,
  type YardHistory,
  type YardRotation,
} from "./yardModel";
import { closeYard, useYardEditorState } from "./yardStore";
import styles from "./yardEditor.module.css";

type Tab = "props" | "skins";

interface YardGhost {
  itemId: string;
  x: number;
  z: number;
  rotation: YardRotation;
}

export interface YardEditorProps {
  /** Controlled open override (when omitted, driven by `openYard(petId)`). */
  open?: boolean;
  /** Controlled petId override. */
  petId?: number | null;
  /** Controlled close handler (when omitted, closes global yard store). */
  onClose?: () => void;
  /** Mount into `#rs-overlay` / `document.body` (default true). Set false for isolated test renders. */
  portal?: boolean;
}

const EMPTY_DRAFT: YardDraft = { skinId: "skin_default", yard: [] };
const thumbMemoryCache = new Map<string, string | null>();

function itemName(itemId: string): string {
  if (itemId === "skin_default") return "기본 오두막";
  return CATALOG_ITEMS.find((c) => c.id === itemId)?.name ?? itemId;
}

function itemSwatchHex(itemId: string): string {
  if (itemId === "skin_default") return "#9b7b5b";
  return CATALOG_ITEMS.find((c) => c.id === itemId)?.paletteHex ?? "#8d7b68";
}

function ThumbBox({ id, label, thumb }: { id: string; label: string; thumb?: string | null }) {
  return (
    <span className={styles.thumbBox}>
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt={label} width={40} height={40} className={styles.thumbImg} />
      ) : (
        <span className={styles.swatch} style={{ background: itemSwatchHex(id) }} aria-hidden />
      )}
    </span>
  );
}

/**
 * Interactive Sea-Glass sheet for customizing a pet's house skin and 3x2 front yard.
 * Works either globally via `openYard(petId)` or with controlled `open`/`petId` props.
 */
export function YardEditor(props: YardEditorProps = {}) {
  const store = useYardEditorState();
  const isControlled = props.open !== undefined;
  const open = isControlled ? Boolean(props.open) : store.open;
  const petId = isControlled ? (props.petId ?? null) : store.petId;
  const dismiss = useCallback(() => {
    if (isControlled) props.onClose?.();
    else closeYard();
  }, [isControlled, props]);

  const { nickname, pets, user, refresh } = useSession();
  const { api, roomPetId, exitRoom, playReaction, say } = useVillage();
  const sheets = useSheets();
  const toast = useToast();

  const pet = useMemo(() => pets.find((p) => p.id === petId) ?? null, [pets, petId]);

  const [host, setHost] = useState<HTMLElement | null>(null);
  const [tab, setTab] = useState<Tab>("props");
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [original, setOriginal] = useState<YardDraft>(EMPTY_DRAFT);
  const [history, setHistory] = useState<YardHistory>(() => initYardHistory(EMPTY_DRAFT));
  const [inventory, setInventory] = useState<InventoryItemSummary[] | null>(null);
  const [points, setPoints] = useState<number>(user?.points ?? 0);

  const [ghost, setGhost] = useState<YardGhost | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [targetTile, setTargetTile] = useState<{ x: number; z: number } | null>(null);
  const [moving, setMoving] = useState(false);
  const [shake, setShake] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});

  const seq = useRef(0);
  const lastPlacedItemRef = useRef<string | null>(null);
  const originalRef = useRef<YardDraft>(original);
  originalRef.current = original;
  const savedOnExitRef = useRef(false);
  const petIdRef = useRef<number | null>(petId);
  petIdRef.current = petId;
  const apiRef = useRef(api);
  apiRef.current = api;

  const draft = history.present;
  const applyDraft = useCallback((next: YardDraft) => {
    setSaveError(null);
    setHistory((h) => commitYard(h, next));
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    setHost(document.getElementById("rs-overlay") ?? document.body);
  }, []);

  // Load current house-decor + inventory and enter camera house-front edit mode.
  const hydrate = useCallback(
    async (activePetId: number, signal?: AbortSignal) => {
      if (!nickname) {
        setLoadError("닉네임 정보를 확인하지 못했어요. 다시 입장해 주세요.");
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const [decor, inv] = await Promise.all([
          fetchHouseDecor(nickname, activePetId, signal),
          getInventory(nickname).catch(() => null),
        ]);
        if (signal?.aborted) return;
        const init = draftFromHouseDecor(decor);
        setOriginal(init);
        setHistory(initYardHistory(init));
        if (inv) {
          setInventory(inv.items);
          setPoints(inv.points);
        } else {
          setInventory([]);
        }
        setLoaded(true);
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
        setLoadError(formatYardError(err));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [nickname]
  );

  useEffect(() => {
    if (!open || !petId) return;
    const ctrl = new AbortController();
    savedOnExitRef.current = false;
    setLoaded(false);
    setSaveError(null);
    setLoadError(null);
    setGhost(null);
    setSelectedKey(null);
    setTargetTile(null);
    setMoving(false);
    lastPlacedItemRef.current = null;

    let cancelled = false;
    const enterEdit = async () => {
      if (roomPetId !== null) {
        await exitRoom();
      }
      if (!cancelled) {
        apiRef.current?.setYardEditMode?.(petId);
      }
    };
    void enterEdit();
    void hydrate(petId, ctrl.signal);

    return () => {
      cancelled = true;
      ctrl.abort();
      apiRef.current?.setYardGhost?.(null);
      apiRef.current?.setYardEditMode?.(null);
      if (!savedOnExitRef.current) {
        apiRef.current?.setHouseDecor?.(petId, toHouseDecorPayload(originalRef.current));
      }
    };
    // Only re-initialize session lifecycle when open/petId changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, petId]);

  // Keep engine focused when api attaches after open.
  useEffect(() => {
    if (!open || !petId || !api || roomPetId !== null) return;
    api.setYardEditMode?.(petId);
  }, [open, petId, api, roomPetId]);

  // Live preview of house skin & placed yard props.
  useEffect(() => {
    if (!open || !petId || !loaded) return;
    api?.setHouseDecor?.(petId, toHouseDecorPayload(draft));
  }, [open, petId, loaded, api, draft]);

  const ghostProblem = useMemo(
    () => (ghost ? yardTileProblem(draft, ghost.x, ghost.z) : null),
    [draft, ghost]
  );

  useEffect(() => {
    if (!open) return;
    api?.setYardGhost?.(ghost ? { ...ghost, valid: !ghostProblem } : null);
  }, [open, api, ghost, ghostProblem]);

  // Unified handler for tapping any 3x2 yard tile (from 3D raycast OR in-sheet map).
  const stateRef = useRef({ draft, ghost, selectedKey, moving });
  stateRef.current = { draft, ghost, selectedKey, moving };

  const handleTileTap = useCallback(
    (x: number, z: number) => {
      const s = stateRef.current;
      setSaveError(null);
      if (s.ghost) {
        setGhost({ ...s.ghost, x, z });
        setTargetTile({ x, z });
        haptic("tap");
        return;
      }
      if (s.selectedKey && s.moving) {
        const problem = yardTileProblem(s.draft, x, z, s.selectedKey);
        if (problem) {
          setShake((n) => n + 1);
          haptic("warn");
          toast.show(`여기에 둘 수 없어요 · ${problem}`);
          return;
        }
        applyDraft(moveYardItem(s.draft, s.selectedKey, x, z));
        setTargetTile({ x, z });
        setMoving(false);
        haptic("tap");
        return;
      }
      const hit = findYardItemAt(s.draft, x, z);
      setTargetTile({ x, z });
      if (hit) {
        setSelectedKey(hit.key);
        setMoving(false);
      } else {
        setSelectedKey(null);
        setMoving(false);
      }
      haptic("tap");
    },
    [applyDraft, toast]
  );

  useEffect(() => {
    if (!open || !api?.onYardTileTap) return;
    return api.onYardTileTap((x, z) => handleTileTap(x, z));
  }, [open, api, handleTileTap]);

  const yardProps = useMemo(() => filterYardInventoryProps(inventory ?? []), [inventory]);
  const skinOptions = useMemo(() => resolveHouseSkinOptions(inventory ?? []), [inventory]);

  // Render crisp 64px pixel-art thumbnails for all yard props & house skins via engine renderItemThumbnail.
  useEffect(() => {
    if (!open) return;
    const ids = new Set<string>();
    for (const s of skinOptions) ids.add(s.id);
    for (const p of yardProps) ids.add(p.itemId);
    for (const p of draft.yard) ids.add(p.itemId);

    const list = [...ids];
    const cachedBatch: Record<string, string | null> = {};
    const missing: string[] = [];
    for (const id of list) {
      if (thumbMemoryCache.has(id)) {
        cachedBatch[id] = thumbMemoryCache.get(id) ?? null;
      } else {
        missing.push(id);
      }
    }
    if (Object.keys(cachedBatch).length > 0) {
      setThumbs((prev) => ({ ...prev, ...cachedBatch }));
    }
    if (missing.length === 0) return;

    let cancelled = false;
    void (async () => {
      const next: Record<string, string | null> = {};
      for (const id of missing) {
        if (cancelled) return;
        try {
          const url = api?.renderItemThumbnail
            ? await api.renderItemThumbnail(id, 64)
            : await renderItemThumbnail(id, 64);
          if (url) {
            thumbMemoryCache.set(id, url);
            next[id] = url;
          }
        } catch {
          // Leave uncached on transient failure so subsequent renders can retry.
        }
      }
      if (!cancelled && Object.keys(next).length > 0) {
        setThumbs((prev) => ({ ...prev, ...next }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, api, skinOptions, yardProps, draft.yard]);

  const dirty = useMemo(() => isYardDirty(original, draft), [original, draft]);

  const handleCancel = useCallback(async () => {
    if (!dirty) {
      dismiss();
      return;
    }
    const answer = await sheets.confirm({
      title: "마당 꾸민 내용을 버릴까요?",
      body: "저장하지 않은 집 외관과 마당 배치가 원래대로 돌아가요.",
      confirmLabel: "버리기",
      cancelLabel: "계속 꾸미기",
      tone: "danger",
    });
    if (answer === "confirm") {
      if (petIdRef.current) {
        apiRef.current?.setHouseDecor?.(petIdRef.current, toHouseDecorPayload(originalRef.current));
      }
      dismiss();
    }
  }, [dirty, dismiss, sheets]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void handleCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, handleCancel]);

  const startPlacing = (itemId: string) => {
    setSaveError(null);
    setSelectedKey(null);
    setMoving(false);
    const preferred =
      targetTile && !yardTileProblem(draft, targetTile.x, targetTile.z)
        ? targetTile
        : nearestEmptyYardTile(draft) ?? targetTile ?? { x: 1, z: 0 };
    setGhost({ itemId, x: preferred.x, z: preferred.z, rotation: 0 });
    setTargetTile(preferred);
    haptic("tap");
  };

  const confirmGhost = () => {
    if (!ghost || ghostProblem) {
      setShake((n) => n + 1);
      haptic("warn");
      return;
    }
    seq.current += 1;
    const key = `y${Date.now()}-${seq.current}`;
    applyDraft(placeYardItem(draft, ghost.itemId, ghost.x, ghost.z, ghost.rotation, key));
    lastPlacedItemRef.current = ghost.itemId;
    setGhost(null);
    setTargetTile(null);
    setSelectedKey(key);
    haptic("tap");
  };

  const handleSkinTap = async (skinId: string, price: number, skinTitle: string, owned: boolean) => {
    setSaveError(null);
    if (owned) {
      applyDraft(setHouseSkin(draft, skinId));
      haptic("tap");
      return;
    }
    if (!nickname) return;
    if (points < price) {
      toast.show(`포인트가 ${price - points}P 부족해요. 상점에서 포인트를 모아 구매할 수 있어요.`);
      return;
    }
    const ans = await sheets.confirm({
      title: `${josa(skinTitle, "을/를")} ${price}P에 살까요?`,
      body: "구매 후 바로 집 앞 외관에 적용할 수 있어요.",
      confirmLabel: "사기",
      cancelLabel: "취소",
    });
    if (ans !== "confirm") return;
    try {
      await buyShopItem(nickname, skinId);
      haptic("success");
      const inv = await getInventory(nickname).catch(() => null);
      if (inv) {
        setInventory(inv.items);
        setPoints(inv.points);
      }
      applyDraft(setHouseSkin(draft, skinId));
      void refresh();
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  };

  const handleSave = async () => {
    if (!petId || !nickname || saving || !loaded) return;
    setSaving(true);
    setSaveError(null);
    try {
      const payload = toHouseDecorPayload(draft);
      const res = await saveHouseDecor(nickname, petId, payload);
      const nextDraft = draftFromHouseDecor(res.houseDecor);
      savedOnExitRef.current = true;
      setOriginal(nextDraft);
      setHistory(initYardHistory(nextDraft));
      api?.setHouseDecor?.(petId, res.houseDecor);
      playReaction(petId, "happy");
      say(petId, yardSaveReaction(lastPlacedItemRef.current, original.skinId !== draft.skinId));
      haptic("success");
      toast.show("집 외관과 마당을 저장했어요", "success");
      await refresh();
      dismiss();
    } catch (err) {
      haptic("warn");
      setShake((n) => n + 1);
      setSaveError(formatYardError(err));
    } finally {
      setSaving(false);
    }
  };

  if (!open || !petId) return null;

  const selectedItem = draft.yard.find((it) => it.key === selectedKey) ?? null;

  const overlay = (
    <div
      className={styles.yardOverlay}
      role="dialog"
      aria-modal="false"
      aria-label={`${pet?.name ?? "펫"}의 마당 꾸미기`}
    >
      <header className={styles.topBar} data-interactive>
        <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => void handleCancel()}>
          취소
        </button>
        <div className={styles.titleGroup}>
          <h2 className={styles.title}>{pet ? `${pet.name}의 마당 꾸미기` : "마당 꾸미기"}</h2>
          <span className={styles.subtitle}>
            {itemName(draft.skinId)} · 소품 {draft.yard.length}/6
          </span>
        </div>
        <button
          type="button"
          className="rs-btn rs-btn--primary rs-btn--sm"
          disabled={!loaded || saving || (!dirty && !saveError)}
          onClick={() => void handleSave()}
        >
          {saving ? "저장 중…" : "저장"}
        </button>
      </header>

      <div className={styles.subControls} data-interactive>
        <div className={styles.historyRow}>
          <button
            type="button"
            className="rs-icon-btn rs-icon-btn--glass"
            aria-label="실행 취소"
            disabled={history.past.length === 0}
            onClick={() => setHistory(undoYard)}
          >
            <Icon name="undo" size={19} />
          </button>
          <button
            type="button"
            className="rs-icon-btn rs-icon-btn--glass"
            aria-label="다시 실행"
            disabled={history.future.length === 0}
            onClick={() => setHistory(redoYard)}
          >
            <Icon name="redo" size={19} />
          </button>
        </div>
        <span className={styles.frontBadge}>
          <Icon name="village" size={14} /> 집 앞 3×2 마당
        </span>
      </div>

      {loadError ? (
        <div className={styles.errorBanner} role="alert" data-interactive>
          <div className={styles.errorText}>
            <strong>불러오기 실패</strong>
            <span>{loadError}</span>
          </div>
          <div className={styles.errorActions}>
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              onClick={() => petId && void hydrate(petId)}
            >
              다시 불러오기
            </button>
          </div>
        </div>
      ) : null}

      {saveError ? (
        <div className={styles.errorBanner} role="alert" data-interactive>
          <div className={styles.errorText}>
            <strong>저장하지 못했어요</strong>
            <span>{saveError}</span>
          </div>
          <div className={styles.errorActions}>
            <button
              type="button"
              className="rs-btn rs-btn--primary rs-btn--sm"
              disabled={saving}
              onClick={() => void handleSave()}
            >
              다시 시도
            </button>
            <button
              type="button"
              className="rs-btn rs-btn--ghost rs-btn--sm"
              aria-label="오류 닫기"
              onClick={() => setSaveError(null)}
            >
              닫기
            </button>
          </div>
        </div>
      ) : null}

      <div className={styles.spacer} />

      {ghost ? (
        <div
          className={`${styles.toolCard} ${ghostProblem ? styles.toolCardInvalid : ""}`}
          key={`ghost-${shake}`}
          data-interactive
        >
          <span className={styles.toolLabel}>
            {ghostProblem
              ? `여기에 놓을 수 없어요 · ${ghostProblem}`
              : `${itemName(ghost.itemId)} (${ghost.x + 1}, ${ghost.z + 1}) · 마당 칸을 눌러 옮겨요`}
          </span>
          <div className={styles.toolRow}>
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              onClick={() =>
                setGhost({ ...ghost, rotation: normalizeYardRotation(ghost.rotation + 90) })
              }
            >
              <Icon name="rotate" size={17} /> 회전 ({ghost.rotation}°)
            </button>
            <button
              type="button"
              className="rs-btn rs-btn--ghost rs-btn--sm"
              onClick={() => setGhost(null)}
            >
              안 놓기
            </button>
            <button
              type="button"
              className="rs-btn rs-btn--primary rs-btn--sm"
              disabled={Boolean(ghostProblem)}
              onClick={confirmGhost}
            >
              여기에 놓기
            </button>
          </div>
        </div>
      ) : selectedItem ? (
        <div className={styles.toolCard} key={`sel-${shake}`} data-interactive>
          <span className={styles.toolLabel}>
            {moving
              ? "옮길 빈 마당 칸을 눌러 주세요"
              : `${itemName(selectedItem.itemId)} (${selectedItem.x + 1}, ${selectedItem.z + 1})`}
          </span>
          <div className={styles.toolRow}>
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              onClick={() => applyDraft(rotateYardItem(draft, selectedItem.key))}
            >
              <Icon name="rotate" size={17} /> 회전 ({selectedItem.rotation}°)
            </button>
            <button
              type="button"
              className={`rs-btn rs-btn--soft rs-btn--sm ${moving ? styles.toolBtnActive : ""}`}
              onClick={() => setMoving((m) => !m)}
            >
              <Icon name="move" size={17} /> 이동
            </button>
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              onClick={() => {
                applyDraft(removeYardItem(draft, selectedItem.key));
                setSelectedKey(null);
                setMoving(false);
                haptic("tap");
              }}
            >
              <Icon name="close" size={17} /> 빼기
            </button>
          </div>
        </div>
      ) : null}

      <section className={styles.drawer} data-interactive>
        <div className={styles.yardMapSection}>
          <div className={styles.yardMapHead}>
            <span>앞마당 칸 누르기 (3×2)</span>
            <span className={styles.yardMapDoor}>집 현관 앞 ▲</span>
          </div>
          <div className={styles.yardGrid} role="grid" aria-label="3x2 마당 배치 칸">
            {Array.from({ length: YARD_ROWS }, (_, z) =>
              Array.from({ length: YARD_COLS }, (_, x) => {
                const placed = findYardItemAt(draft, x, z);
                const isGhostHere = ghost?.x === x && ghost?.z === z;
                const isSelected = Boolean(placed && placed.key === selectedKey);
                const isTarget = !placed && !isGhostHere && targetTile?.x === x && targetTile?.z === z;
                const displayId = isGhostHere ? ghost!.itemId : placed?.itemId ?? null;
                const thumb = displayId ? thumbs[displayId] : null;
                const cellClass = [
                  styles.yardCell,
                  placed ? styles.yardCellOccupied : "",
                  isSelected ? styles.yardCellSelected : "",
                  isTarget ? styles.yardCellTarget : "",
                  isGhostHere
                    ? ghostProblem
                      ? styles.yardCellGhostInvalid
                      : styles.yardCellGhostValid
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ");

                return (
                  <button
                    key={`${x}-${z}`}
                    type="button"
                    role="gridcell"
                    aria-label={
                      placed
                        ? `마당 (${x + 1}, ${z + 1}) ${itemName(placed.itemId)}`
                        : `마당 (${x + 1}, ${z + 1}) 빈 칸`
                    }
                    className={cellClass}
                    onClick={() => handleTileTap(x, z)}
                  >
                    {thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={thumb} alt="" width={22} height={22} className={styles.yardCellThumb} />
                    ) : null}
                    <span className={styles.yardCellLabel}>
                      {isGhostHere
                        ? `배치 · ${itemName(ghost!.itemId)}`
                        : placed
                          ? itemName(placed.itemId)
                          : `${x + 1},${z + 1}`}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className={styles.tabs} role="tablist" aria-label="마당 꾸미기 분류">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "props"}
            className={tab === "props" ? styles.tabActive : ""}
            onClick={() => setTab("props")}
          >
            마당 소품
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "skins"}
            className={tab === "skins" ? styles.tabActive : ""}
            onClick={() => setTab("skins")}
          >
            집 외관
          </button>
          <span className={styles.pointsPill}>{points.toLocaleString()}P</span>
        </div>

        <div className={styles.drawerItems}>
          {loading || inventory === null ? (
            Array.from({ length: 5 }, (_, i) => <Skeleton key={i} width={96} height={106} radius={16} />)
          ) : tab === "props" ? (
            yardProps.length > 0 ? (
              yardProps.map((it) => {
                const left = availableYardStock(it.itemId, it.availableQty, original, draft);
                const placedHere = left <= 0;
                const otherUsed = it.usedIn.find((u) => u.petId !== petId);
                return (
                  <button
                    key={it.itemId}
                    type="button"
                    className={`${styles.card} ${placedHere ? styles.cardOut : ""} ${otherUsed && placedHere ? styles.cardElsewhere : ""}`}
                    disabled={placedHere}
                    onClick={() => startPlacing(it.itemId)}
                  >
                    <ThumbBox id={it.itemId} label={it.name} thumb={thumbs[it.itemId]} />
                    <span className={styles.name}>{it.name}</span>
                    {left > 0 ? <span className={styles.qty}>{left}</span> : null}
                    {placedHere ? (
                      <span className={`${styles.pill} ${otherUsed ? styles.pillAccent : styles.pillMuted}`}>
                        {otherUsed ? `${otherUsed.petName} 마당` : "배치됨"}
                      </span>
                    ) : (
                      <span className={`${styles.pill} ${styles.pillBrand}`}>놓기</span>
                    )}
                  </button>
                );
              })
            ) : (
              <div className={styles.emptyState}>
                <span>보유한 마당 소품이 없어요. 상점에서 벤치나 연등을 골라 보세요.</span>
                <button
                  type="button"
                  className="rs-btn rs-btn--soft rs-btn--sm"
                  onClick={() => {
                    dismiss();
                    sheets.openPanel("shop", petId);
                  }}
                >
                  상점 열기
                </button>
              </div>
            )
          ) : (
            skinOptions.map((skin) => {
              const current = draft.skinId === skin.id;
              return (
                <button
                  key={skin.id}
                  type="button"
                  className={`${styles.card} ${current ? styles.cardCurrent : ""} ${!skin.owned ? styles.cardLocked : ""}`}
                  onClick={() => void handleSkinTap(skin.id, skin.price, skin.name, skin.owned)}
                >
                  <ThumbBox id={skin.id} label={skin.name} thumb={thumbs[skin.id]} />
                  <span className={styles.name}>{skin.name}</span>
                  {current ? (
                    <span className={`${styles.pill} ${styles.pillBrand}`}>적용 중</span>
                  ) : !skin.owned ? (
                    <span className={`${styles.pill} ${styles.pillAccent}`}>{skin.price}P 구매</span>
                  ) : (
                    <span className={`${styles.pill} ${styles.pillMuted}`}>보유 중</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </section>
    </div>
  );

  if (props.portal === false) return overlay;
  if (!host) return null;
  return createPortal(overlay, host);
}
