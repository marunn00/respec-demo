"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buyShopItem, formatApiError, getInventory, mutatePetRoom } from "@/lib/apiClient";
import { CATALOG_ITEMS } from "@/lib/catalog";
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
  rotateItem,
  setTheme,
  storeItem,
  tileProblem,
  undo,
  type DecorHistory,
  type Rotation,
} from "./decorModel";

type Tab = "furniture" | "theme" | "shop";

interface Ghost {
  itemId: string;
  x: number;
  y: number;
  rotation: Rotation;
}

/** Swatch color for an item card (catalog palette, else a stable hue). */
function swatch(itemId: string): string {
  const hex = CATALOG_ITEMS.find((c) => c.id === itemId)?.paletteHex;
  if (hex) return hex;
  let h = 0;
  for (const ch of itemId) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 62%)`;
}

/**
 * Room decorating P0 (UX spec §8.1/§8.4): 취소·저장 bar, undo/redo, drawer (가구·벽지·바닥·상점),
 * tap-to-place with a valid/invalid preview, selection toolbar (회전·이동·보관), one batch save.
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
  const [tab, setTab] = useState<Tab>("furniture");
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [shake, setShake] = useState(0);
  const seq = useRef(0);
  const draft = history.present;
  const lastPlaced = useRef<string | null>(null);

  const loadInventory = useCallback(async () => {
    if (!nickname) return;
    try {
      const res = await getInventory(nickname);
      setInventory(res.items);
      setPoints(res.points);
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
    api?.setDecorPreview({ themeId: draft.themeId, items: draft.items.map(({ key, itemId, x, y, rotation }) => ({ key, itemId, x, y, rotation })) });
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
      // tapping the tile under a placed item selects it (engines may report the floor first)
      const hit = s.draft.items.find((it) => it.x === x && it.y === y);
      setSelected(hit ? hit.key : null);
      setMoving(false);
    });
    const offItem = api.onDecorItemTap((key) => {
      const s = stateRef.current;
      if (s.ghost) {
        // tapping a placed item while placing moves the preview onto it → shows "여기엔 놓을 수 없어요" (QA P2-26)
        const hit = s.draft.items.find((it) => it.key === key);
        if (hit) setGhost({ ...s.ghost, x: hit.x, y: hit.y });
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
      // UX §8.1: the pet says one line in a speech bubble (not a chat-log style toast)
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
      api?.setDecorPreview({ themeId: original.themeId, items: original.items.map(({ key, itemId, x, y, rotation }) => ({ key, itemId, x, y, rotation })) });
      onExit();
    }
  };

  const furniture = (inventory ?? []).filter((i) => i.type === "furniture" && i.ownedQty > 0);
  const themes = (inventory ?? []).filter((i) => i.type === "room_theme" && i.ownedQty > 0);
  const ownedIds = new Set((inventory ?? []).filter((i) => i.ownedQty > 0).map((i) => i.itemId));
  const shop = CATALOG_ITEMS.filter((c) => (c.type === "furniture" || c.type === "room_theme") && !ownedIds.has(c.id));
  const selItem = draft.items.find((i) => i.key === selected) ?? null;
  const itemName = (id: string) => CATALOG_ITEMS.find((c) => c.id === id)?.name ?? id;

  const buy = async (itemId: string, price: number, name: string) => {
    if (!nickname) return;
    if (points < price) {
      toast.show(`포인트가 ${price - points}P 모자라요. 밥 기록이나 오늘 기운 보기로 모을 수 있어요`);
      return;
    }
    const a = await sheets.confirm({ title: `${josa(name, "을/를")} ${price}P에 살까요?`, confirmLabel: "사기" });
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
        <button type="button" className="rs-icon-btn rs-icon-btn--glass" aria-label="실행 취소" disabled={!history.past.length} onClick={() => setHistory(undo)}>
          <Icon name="undo" size={20} />
        </button>
        <button type="button" className="rs-icon-btn rs-icon-btn--glass" aria-label="다시 실행" disabled={!history.future.length} onClick={() => setHistory(redo)}>
          <Icon name="redo" size={20} />
        </button>
      </div>

      <div className="rs-decor__spacer" />

      {ghost ? (
        <div className={`rs-decor__tool ${ghostProblem ? "is-invalid" : ""}`} key={`g${shake}`} data-interactive>
          <span className="rs-decor__tool-label">
            {ghostProblem ? `여기엔 놓을 수 없어요 · ${ghostProblem}` : `${itemName(ghost.itemId)} · 바닥을 눌러 옮겨요`}
          </span>
          <div className="rs-decor__tool-row">
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => setGhost({ ...ghost, rotation: ((ghost.rotation + 90) % 360) as Rotation })}>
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
          <span className="rs-decor__tool-label">{moving ? "옮길 바닥을 눌러 주세요" : itemName(selItem.itemId)}</span>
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

      <section className="rs-drawer" data-interactive>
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
        <div className="rs-drawer__items">
          {inventory === null ? (
            Array.from({ length: 4 }, (_, i) => <Skeleton key={i} width={76} height={88} radius={16} />)
          ) : tab === "furniture" ? (
            furniture.length ? (
              furniture.map((it) => {
                const left = availableInDraft(it.itemId, it.availableQty, original, draft);
                const elsewhere = left <= 0 && it.usedIn.some((u) => u.petId !== pet.id);
                return (
                  <button
                    key={it.itemId}
                    type="button"
                    className={`rs-item ${left <= 0 ? "is-out" : ""}`}
                    disabled={left <= 0}
                    onClick={() => startPlacing(it.itemId)}
                  >
                    <span className="rs-item__swatch" style={{ background: swatch(it.itemId) }} />
                    <span className="rs-item__name">{it.name}</span>
                    {left > 0 ? <span className="rs-item__qty">{left}</span> : null}
                    {elsewhere ? <span className="rs-item__note">다른 방에 있어요</span> : null}
                  </button>
                );
              })
            ) : (
              <p className="rs-drawer__empty">가진 가구가 없어요. 상점에서 골라 보세요.</p>
            )
          ) : tab === "theme" ? (
            themes.map((it) => (
              <button
                key={it.itemId}
                type="button"
                className={`rs-item ${draft.themeId === it.itemId ? "is-current" : ""}`}
                onClick={() => apply(setTheme(draft, it.itemId))}
              >
                <span className="rs-item__swatch" style={{ background: swatch(it.itemId) }} />
                <span className="rs-item__name">{it.name}</span>
                {draft.themeId === it.itemId ? <span className="rs-item__note">사용 중</span> : null}
              </button>
            ))
          ) : (
            shop.map((c) => (
              <button key={c.id} type="button" className={`rs-item ${points < c.price ? "is-pricey" : ""}`} onClick={() => void buy(c.id, c.price, c.name)}>
                <span className="rs-item__swatch" style={{ background: swatch(c.id) }} />
                <span className="rs-item__name">{c.name}</span>
                <span className="rs-item__price">{c.price}P</span>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
