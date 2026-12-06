"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buyShopItem, formatApiError, getInventory, getShop, mutatePetRoom } from "@/lib/apiClient";
import { CATALOG_ITEMS, getCatalogItemMeta } from "@/lib/catalog";
import type { InventoryItemSummary, RoomMutationAction } from "@/lib/inventory";
import type { PetSummary } from "@/lib/pets";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { useToast } from "@/components/shell/Toast";
import { Icon } from "@/components/shell/Icon";
import { Skeleton } from "@/components/shell/Skeleton";
import { haptic } from "@/components/shell/haptics";
import { josa } from "@/components/shell/josa";
import { useVillage } from "@/components/home/VillageProvider";
import {
  availableInDraft,
  commit,
  decorReaction,
  diffOps,
  draftFromRoom,
  initHistory,
  isDirty,
  moveItem,
  nearestEmptyTile,
  placeItem,
  redo,
  resolveDecorItemTap,
  rotateItem,
  setTheme,
  storeItem,
  tileProblem,
  undo,
  type DecorHistory,
  type Rotation,
} from "./decorModel";
import styles from "./decorV4.module.css";

type Tab = "furniture" | "theme" | "shop";

interface Ghost {
  itemId: string;
  x: number;
  y: number;
  rotation: Rotation;
}

const thumbCache = new Map<string, string | null>();

/** Swatch color fallback for an item card when thumbnail rendering is unavailable. */
function swatch(itemId: string): string {
  const hex = CATALOG_ITEMS.find((c) => c.id === itemId)?.paletteHex;
  if (hex) return hex;
  let h = 0;
  for (const ch of itemId) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 62%)`;
}

function ItemVisual({ itemId, name, thumb }: { itemId: string; name: string; thumb?: string | null }) {
  return (
    <span className={styles.thumbBox}>
      {thumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={thumb} alt={name} width={40} height={40} className={styles.thumbImg} />
      ) : (
        <span className={styles.swatch} style={{ background: swatch(itemId) }} aria-hidden />
      )}
    </span>
  );
}

/**
 * Room decorating v4: 취소·저장 bar, undo/redo, real thumbnails, 3-col desktop drawer,
 * moving-mode overlap guard, and clear '다른 방에 있어요' recall flow.
 */
export function DecorEditor({ pet, onExit }: { pet: PetSummary; onExit: () => void }) {
  const { nickname, user, refresh } = useSession();
  const { api, playReaction, say } = useVillage();
  const sheets = useSheets();
  const toast = useToast();
  const original = useMemo(() => draftFromRoom(pet.room), [pet.room]);
  const [history, setHistory] = useState<DecorHistory>(() => initHistory(original));
  const [inventory, setInventory] = useState<InventoryItemSummary[] | null>(null);
  const [points, setPoints] = useState<number>(user?.points ?? 0);
  const [clovers, setClovers] = useState<number>(0);
  const [tab, setTab] = useState<Tab>("furniture");
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [shake, setShake] = useState(0);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});
  const seq = useRef(0);
  const draft = history.present;
  const lastPlaced = useRef<string | null>(null);

  const loadInventory = useCallback(async () => {
    if (!nickname) return;
    try {
      const [res, shopRes] = await Promise.all([getInventory(nickname), getShop(nickname).catch(() => null)]);
      setInventory(res.items);
      setPoints(res.points);
      const rawShop = shopRes as (typeof shopRes & { clovers?: number }) | null;
      if (rawShop && typeof rawShop.clovers === "number") setClovers(rawShop.clovers);
    } catch (err) {
      toast.show(formatApiError(err), "error");
      setInventory([]);
    }
  }, [nickname, toast]);

  useEffect(() => {
    void loadInventory();
  }, [loadInventory]);

  // Engine: decor mode on while mounted, draft rendered live.
  useEffect(() => {
    api?.setDecorMode(true);
    return () => {
      api?.setDecorGhost(null);
      api?.selectDecorItem(null);
      api?.setDecorMode(false);
    };
  }, [api]);

  useEffect(() => {
    api?.setDecorPreview({
      themeId: draft.themeId,
      items: draft.items.map(({ key, itemId, x, y, rotation }) => ({ key, itemId, x, y, rotation })),
    });
  }, [api, draft]);

  const ghostProblem = ghost ? tileProblem(draft, ghost.x, ghost.y) : null;
  useEffect(() => {
    api?.setDecorGhost(ghost ? { ...ghost, valid: !ghostProblem } : null);
  }, [api, ghost, ghostProblem]);

  useEffect(() => {
    api?.selectDecorItem(selected);
  }, [api, selected]);

  const apply = (next: typeof draft) => setHistory((h) => commit(h, next));

  // Taps coming from the 3D room.
  const stateRef = useRef({ ghost, selected, moving, draft });
  stateRef.current = { ghost, selected, moving, draft };
  useEffect(() => {
    if (!api) return;
    const offTile = api.onDecorTileTap((x, y) => {
      const s = stateRef.current;
      if (s.ghost) {
        setGhost({ ...s.ghost, x, y });
        return;
      }
      if (s.selected && s.moving) {
        const problem = tileProblem(s.draft, x, y, s.selected);
        if (problem) {
          setShake((n) => n + 1);
          haptic("warn");
          toast.show(`여기엔 놓을 수 없어요 · ${problem}`);
          return;
        }
        setHistory((h) => commit(h, moveItem(h.present, s.selected as string, x, y)));
        haptic("tap");
        setMoving(false);
        return;
      }
      const hit = s.draft.items.find((it) => it.x === x && it.y === y);
      setSelected(hit ? hit.key : null);
      setMoving(false);
    });
    const offItem = api.onDecorItemTap((key) => {
      const s = stateRef.current;
      const outcome = resolveDecorItemTap(
        { ghost: Boolean(s.ghost), selected: s.selected, moving: s.moving },
        key
      );
      if (outcome === "ghost_preview" && s.ghost) {
        const hit = s.draft.items.find((it) => it.key === key);
        if (hit) setGhost({ ...s.ghost, x: hit.x, y: hit.y });
        return;
      }
      if (outcome === "cancel_move") {
        setMoving(false);
        haptic("tap");
        return;
      }
      if (outcome === "blocked_overlap") {
        setShake((n) => n + 1);
        haptic("warn");
        toast.show("여기엔 놓을 수 없어요 · 다른 가구와 겹쳐요");
        return;
      }
      setSelected(key);
      setMoving(false);
      haptic("tap");
    });
    return () => {
      offTile();
      offItem();
    };
  }, [api, toast]);

  const startPlacing = (itemId: string) => {
    const tile = nearestEmptyTile(draft);
    if (!tile) {
      toast.show("방이 가득 찼어요. 하나를 보관해 주세요");
      return;
    }
    setSelected(null);
    setMoving(false);
    setGhost({ itemId, x: tile.x, y: tile.y, rotation: 0 });
  };

  const confirmGhost = () => {
    if (!ghost || ghostProblem) {
      setShake((n) => n + 1);
      haptic("warn");
      return;
    }
    seq.current += 1;
    const key = `n${Date.now()}-${seq.current}`;
    apply(placeItem(draft, ghost.itemId, ghost.x, ghost.y, ghost.rotation, key));
    lastPlaced.current = ghost.itemId;
    setGhost(null);
    haptic("tap");
  };

  const dirty = isDirty(original, draft);

  const save = async () => {
    if (!nickname || !dirty || saving) return;
    const ops = diffOps(original, draft);
    setSaving(true);
    try {
      await mutatePetRoom(nickname, pet.id, { action: "batch", ops } as RoomMutationAction);
      haptic("success");
      await refresh();
      toast.show("방을 저장했어요", "success");
      say(pet.id, decorReaction(lastPlaced.current));
      playReaction(pet.id, "happy");
      onExit();
    } catch (err) {
      toast.show(`저장하지 못했어요. ${formatApiError(err)}`, "error");
    } finally {
      setSaving(false);
    }
  };

  const cancel = async () => {
    if (!dirty) {
      onExit();
      return;
    }
    const a = await sheets.confirm({
      title: "꾸민 내용을 버릴까요?",
      confirmLabel: "버리기",
      cancelLabel: "계속 꾸미기",
      tone: "danger",
    });
    if (a === "confirm") {
      api?.setDecorPreview({
        themeId: original.themeId,
        items: original.items.map(({ key, itemId, x, y, rotation }) => ({ key, itemId, x, y, rotation })),
      });
      onExit();
    }
  };

  const furniture = useMemo(
    () =>
      (inventory ?? []).filter(
        (i) => i.type === "furniture" && i.ownedQty > 0 && getCatalogItemMeta(i.itemId).zone !== "yard"
      ),
    [inventory]
  );
  const themes = useMemo(
    () =>
      (inventory ?? []).filter(
        (i) => i.type === "room_theme" && i.ownedQty > 0 && getCatalogItemMeta(i.itemId).zone !== "yard"
      ),
    [inventory]
  );
  const ownedIds = useMemo(
    () => new Set((inventory ?? []).filter((i) => i.ownedQty > 0).map((i) => i.itemId)),
    [inventory]
  );
  const shop = useMemo(
    () =>
      CATALOG_ITEMS.filter(
        (c) =>
          (c.type === "furniture" || c.type === "room_theme") &&
          !ownedIds.has(c.id) &&
          getCatalogItemMeta(c.id).zone !== "yard"
      ),
    [ownedIds]
  );

  // Lazily render 64px pixel thumbnails via the 3D engine when available.
  useEffect(() => {
    // bind: the engine method reads `this` (unbound calls threw and left plain swatches)
    const renderThumb = api?.renderItemThumbnail?.bind(api);
    if (!renderThumb) return;
    const ids =
      tab === "furniture"
        ? furniture.map((f) => f.itemId)
        : tab === "theme"
          ? themes.map((t) => t.itemId)
          : shop.map((s) => s.id);
    const missing = ids.filter((id) => !thumbCache.has(id));
    if (missing.length === 0) {
      const cached: Record<string, string | null> = {};
      for (const id of ids) cached[id] = thumbCache.get(id) ?? null;
      setThumbs((prev) => ({ ...prev, ...cached }));
      return;
    }
    let cancelled = false;
    void (async () => {
      const next: Record<string, string | null> = {};
      for (const id of missing) {
        try {
          const url = await renderThumb(id, 64);
          thumbCache.set(id, url);
          next[id] = url;
        } catch {
          thumbCache.set(id, null);
          next[id] = null;
        }
      }
      if (!cancelled) setThumbs((prev) => ({ ...prev, ...next }));
    })();
    return () => {
      cancelled = true;
    };
  }, [api, tab, furniture, themes, shop]);

  const selItem = draft.items.find((i) => i.key === selected) ?? null;
  const itemName = (id: string) => CATALOG_ITEMS.find((c) => c.id === id)?.name ?? id;

  const recallFromOtherRoom = async (it: InventoryItemSummary) => {
    if (!nickname) return;
    const other = it.usedIn.find((u) => u.locationType === "room" && u.petId !== pet.id && u.placementId);
    if (!other || !other.placementId) return;
    const a = await sheets.confirm({
      title: `${other.petName} 방에서 가져올까요?`,
      body: `지금 ${other.petName} 방에 놓여 있는 ${josa(it.name, "을/를")} 이 방으로 옮겨 놓을 수 있어요.`,
      confirmLabel: "가져오기",
      cancelLabel: "취소",
    });
    if (a !== "confirm") return;
    try {
      await mutatePetRoom(nickname, pet.id, {
        action: "recall",
        placementId: other.placementId,
        itemId: it.itemId,
        fromPetId: other.petId,
      });
      await Promise.all([loadInventory(), refresh()]);
      toast.show(`${josa(it.name, "을/를")} 보관함으로 가져왔어요`, "success");
      startPlacing(it.itemId);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  };

  const buy = async (itemId: string, price: number, name: string, currency: "points" | "clovers" = "points") => {
    if (!nickname) return;
    const isClover = currency === "clovers";
    const balance = isClover ? clovers : points;
    if (balance < price) {
      toast.show(
        isClover
          ? `네잎클로버가 ${price - balance}개 부족해요. 펫이 산책이나 텃밭 활동 뒤 찾아와 줄 거예요`
          : `포인트가 ${price - points}P 모자라요. 밥 기록이나 오늘 기운 보기로 모을 수 있어요`
      );
      return;
    }
    const priceLabel = isClover ? `${price} 네잎` : `${price}P`;
    const a = await sheets.confirm({ title: `${josa(name, "을/를")} ${priceLabel}에 살까요?`, confirmLabel: "사기" });
    if (a !== "confirm") return;
    try {
      await buyShopItem(nickname, itemId);
      haptic("success");
      await loadInventory();
      void refresh();
      const item = CATALOG_ITEMS.find((c) => c.id === itemId);
      if (item?.type === "furniture") {
        setTab("furniture");
        startPlacing(itemId);
      } else {
        apply(setTheme(draft, itemId));
        setTab("theme");
      }
    } catch (err) {
      toast.show(formatApiError(err), "error");
    }
  };

  return (
    <div className="rs-decor">
      <header className="rs-decor__bar" data-interactive>
        <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => void cancel()}>
          취소
        </button>
        <h2>{pet.name}의 방 꾸미기</h2>
        <button type="button" className="rs-btn rs-btn--primary rs-btn--sm" disabled={!dirty || saving} onClick={() => void save()}>
          {saving ? "저장 중…" : "저장"}
        </button>
      </header>
      <div className="rs-decor__history" data-interactive>
        <button
          type="button"
          className="rs-icon-btn rs-icon-btn--glass"
          aria-label="실행 취소"
          disabled={!history.past.length}
          onClick={() => setHistory(undo)}
        >
          <Icon name="undo" size={20} />
        </button>
        <button
          type="button"
          className="rs-icon-btn rs-icon-btn--glass"
          aria-label="다시 실행"
          disabled={!history.future.length}
          onClick={() => setHistory(redo)}
        >
          <Icon name="redo" size={20} />
        </button>
      </div>

      <div className={styles.spacer} />

      {ghost ? (
        <div className={`rs-decor__tool ${ghostProblem ? "is-invalid" : ""}`} key={`g${shake}`} data-interactive>
          <span className="rs-decor__tool-label">
            {ghostProblem ? `여기엔 놓을 수 없어요 · ${ghostProblem}` : `${itemName(ghost.itemId)} · 바닥을 눌러 옮겨요`}
          </span>
          <div className="rs-decor__tool-row">
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              onClick={() => setGhost({ ...ghost, rotation: ((ghost.rotation + 90) % 360) as Rotation })}
            >
              <Icon name="rotate" size={18} /> 회전
            </button>
            <button type="button" className="rs-btn rs-btn--ghost rs-btn--sm" onClick={() => setGhost(null)}>
              안 놓기
            </button>
            <button type="button" className="rs-btn rs-btn--primary rs-btn--sm" disabled={Boolean(ghostProblem)} onClick={confirmGhost}>
              여기에 놓기
            </button>
          </div>
        </div>
      ) : selItem ? (
        <div className="rs-decor__tool" key={`s${shake}`} data-interactive>
          <span className="rs-decor__tool-label">{moving ? "옮길 빈 바닥을 눌러 주세요" : itemName(selItem.itemId)}</span>
          <div className="rs-decor__tool-row">
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => apply(rotateItem(draft, selItem.key))}>
              <Icon name="rotate" size={18} /> 회전
            </button>
            <button type="button" className={`rs-btn rs-btn--soft rs-btn--sm ${moving ? "is-on" : ""}`} onClick={() => setMoving((m) => !m)}>
              <Icon name="move" size={18} /> 이동
            </button>
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              onClick={() => {
                apply(storeItem(draft, selItem.key));
                setSelected(null);
                setMoving(false);
              }}
            >
              <Icon name="download" size={18} /> 보관
            </button>
          </div>
        </div>
      ) : null}

      <section className={styles.drawer} data-interactive>
        <div className="rs-drawer__tabs" role="tablist">
          {(
            [
              ["furniture", "가구"],
              ["theme", "벽지·바닥"],
              ["shop", "상점"],
            ] as [Tab, string][]
          ).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "is-on" : ""} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
          <span className="rs-drawer__points">{points.toLocaleString()}P</span>
        </div>
        <div className={styles.drawerItems}>
          {inventory === null ? (
            Array.from({ length: 6 }, (_, i) => <Skeleton key={i} width={92} height={112} radius={16} />)
          ) : tab === "furniture" ? (
            furniture.length ? (
              furniture.map((it) => {
                const left = availableInDraft(it.itemId, it.availableQty, original, draft);
                const otherRoom = left <= 0 ? it.usedIn.find((u) => u.locationType === "room" && u.petId !== pet.id) : null;
                const elsewhere = Boolean(otherRoom);
                const placedHere = left <= 0 && !elsewhere;
                return (
                  <button
                    key={it.itemId}
                    type="button"
                    className={`${styles.card} ${placedHere ? styles.cardOut : ""} ${elsewhere ? styles.cardElsewhere : ""}`}
                    disabled={placedHere}
                    onClick={() => (elsewhere ? void recallFromOtherRoom(it) : startPlacing(it.itemId))}
                  >
                    <ItemVisual itemId={it.itemId} name={it.name} thumb={thumbs[it.itemId]} />
                    <span className={styles.name}>{it.name}</span>
                    {left > 0 ? <span className={styles.qty}>{left}</span> : null}
                    {elsewhere ? (
                      <span className={`${styles.pill} ${styles.pillAccent}`} title={`${otherRoom?.petName} 방에 놓여 있어요`}>
                        다른 방에 있어요
                      </span>
                    ) : placedHere ? (
                      <span className={`${styles.pill} ${styles.pillMuted}`}>배치됨</span>
                    ) : null}
                  </button>
                );
              })
            ) : (
              <p className="rs-drawer__empty">가진 가구가 없어요. 상점에서 골라 보세요.</p>
            )
          ) : tab === "theme" ? (
            themes.map((it) => {
              const current = draft.themeId === it.itemId;
              return (
                <button
                  key={it.itemId}
                  type="button"
                  className={`${styles.card} ${current ? styles.cardCurrent : ""}`}
                  onClick={() => apply(setTheme(draft, it.itemId))}
                >
                  <ItemVisual itemId={it.itemId} name={it.name} thumb={thumbs[it.itemId]} />
                  <span className={styles.name}>{it.name}</span>
                  {current ? <span className={`${styles.pill} ${styles.pillBrand}`}>사용 중</span> : null}
                </button>
              );
            })
          ) : (
            shop.map((c) => {
              const isClover = c.currency === "clovers";
              const pricey = isClover ? clovers < c.price : points < c.price;
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`${styles.card} ${pricey ? styles.cardPricey : ""}`}
                  onClick={() => void buy(c.id, c.price, c.name, c.currency)}
                >
                  <ItemVisual itemId={c.id} name={c.name} thumb={thumbs[c.id]} />
                  <span className={styles.name}>{c.name}</span>
                  <span className={`${styles.pill} ${isClover ? styles.pillBrand : styles.pillAccent}`}>
                    {isClover ? `${c.price} 네잎` : `${c.price}P`}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
