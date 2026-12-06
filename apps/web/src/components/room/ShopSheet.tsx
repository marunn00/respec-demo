"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import {
  buyShopItem,
  formatApiError,
  getInventory,
  getShop,
  mutatePetRoom,
  updatePetWearable,
} from "@/lib/apiClient";
import type { InventoryItemSummary } from "@/lib/inventory";
import type { CatalogItem, WearableSlot } from "@/lib/types";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useSession } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";
import { Skeleton } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { useVillage } from "@/components/home/VillageProvider";
import { categoryColor } from "@/components/home/petColors";
import styles from "./shopSheet.module.css";

const SLOT_KO: Record<WearableSlot, string> = {
  head: "머리",
  face: "얼굴",
  back: "등",
};

/** Native Sea-Glass shop & wardrobe sheet. Enters room decor directly in the village shell. */
export function ShopSheet({
  open,
  petId,
  onClose,
}: {
  open: boolean;
  petId: number | null;
  onClose: () => void;
}) {
  const { nickname, user, pets, refresh } = useSession();
  const village = useVillage();
  const toast = useToast();
  const pet = pets.find((p) => p.id === petId) ?? pets[0] ?? null;

  const [tab, setTab] = useState<"pet" | "room">("pet");
  const [loading, setLoading] = useState(false);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItemSummary[]>([]);
  const [points, setPoints] = useState<number>(user?.points ?? 0);
  const [clovers, setClovers] = useState<number | undefined>(undefined);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string | null>>({});

  const load = useCallback(async () => {
    if (!nickname) return;
    setLoading(true);
    try {
      const [shopRes, invRes] = await Promise.all([getShop(nickname), getInventory(nickname)]);
      const rawShop = shopRes as typeof shopRes & { clovers?: number };
      setCatalog(shopRes.items);
      setInventory(invRes.items);
      setPoints(rawShop.points ?? invRes.points);
      if (typeof rawShop.clovers === "number") setClovers(rawShop.clovers);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setLoading(false);
    }
  }, [nickname, toast]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  useEffect(() => {
    const engine = village.api;
    const fn = engine?.renderItemThumbnail?.bind(engine);
    if (!open || !fn || catalog.length === 0) return;
    let cancelled = false;
    void (async () => {
      const entries = await Promise.all(
        catalog.map(async (c) => {
          try {
            return [c.id, await fn(c.id, 64)] as const;
          } catch {
            return [c.id, null] as const;
          }
        })
      );
      if (!cancelled) setThumbs(Object.fromEntries(entries));
    })();
    return () => {
      cancelled = true;
    };
  }, [open, village.api, catalog]);

  const invMap = useMemo(() => new Map(inventory.map((i) => [i.itemId, i])), [inventory]);

  const enterRoomDecor = async () => {
    if (!pet) return;
    onClose();
    if (village.roomPetId !== pet.id) {
      await village.enterRoom(pet.id, categoryColor(pet.category));
    }
    village.setDecorOn(true);
  };

  const handleBuy = async (item: CatalogItem) => {
    if (!nickname) return;
    setBusyId(`buy-${item.id}`);
    try {
      const res = await buyShopItem(nickname, item.id);
      setPoints(res.points);
      if (pet) village.playReaction(pet.id, "happy");
      toast.show(`${josa(item.name, "을/를")} 샀어요`, "success");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleEquip = async (slot: WearableSlot, itemId: string | null, moveFromPetId?: number) => {
    if (!nickname || !pet) return;
    setBusyId(`wear-${slot}-${itemId ?? "none"}`);
    try {
      await updatePetWearable(nickname, pet.id, { slot, itemId, moveFromPetId });
      await Promise.all([load(), refresh()]);
      toast.show(itemId ? "착용했어요" : "벗었어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleTheme = async (themeId: string) => {
    if (!nickname || !pet) return;
    setBusyId(`theme-${themeId}`);
    try {
      await mutatePetRoom(nickname, pet.id, { action: "set_theme", themeId });
      await Promise.all([load(), refresh()]);
      toast.show("방 테마를 바꿨어요", "success");
    } catch (err) {
      toast.show(formatApiError(err), "error");
    } finally {
      setBusyId(null);
    }
  };

  const wearables = catalog.filter((c) => c.type === "wearable");
  const themes = catalog.filter((c) => c.type === "room_theme");
  const furniture = catalog.filter((c) => c.type === "furniture");
  const ownedWearables = inventory.filter((i) => i.type === "wearable" && i.ownedQty > 0);

  return (
    <BottomSheet open={open} onClose={onClose} snaps={[0.92]} title="꾸미기 · 상점" ariaLabel="꾸미기 상점">
      <div className={styles.sheet}>
        <div className={styles.topBar}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span className={styles.points}>
              <Icon name="star" size={14} /> {points.toLocaleString()} P
            </span>
            {typeof clovers === "number" ? (
              <span
                className={styles.points}
                style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}
              >
                <Icon name="leaf" size={14} /> 네잎 {clovers.toLocaleString()}
              </span>
            ) : null}
          </div>
          {pet ? (
            <button type="button" className="rs-btn rs-btn--soft rs-btn--sm" onClick={() => void enterRoomDecor()}>
              <Icon name="pencil" size={16} /> 방에서 꾸미기
            </button>
          ) : null}
        </div>

        <div className={styles.tabs} role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "pet"}
            className={`${styles.tabBtn} ${tab === "pet" ? styles.tabBtnActive : ""}`}
            onClick={() => setTab("pet")}
          >
            옷장 · 소품
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "room"}
            className={`${styles.tabBtn} ${tab === "room" ? styles.tabBtnActive : ""}`}
            onClick={() => setTab("room")}
          >
            방 테마 · 가구
          </button>
        </div>

        {loading && catalog.length === 0 ? (
          <div className={styles.sheet}>
            <Skeleton height={96} radius={20} />
            <Skeleton height={160} radius={20} />
          </div>
        ) : tab === "pet" ? (
          <>
            {pet ? (
              <div className={styles.card}>
                <span className={styles.eyebrow}>{pet.name}의 옷장</span>
                <div className={styles.wardrobeHero}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={createPetSpriteDataUrl(pet.genome, pet.wearables, "idle", 0, 2)}
                    alt={pet.name}
                    width={64}
                    height={64}
                    className={styles.thumbImg}
                  />
                  <div className={styles.slotList}>
                    {(["head", "face", "back"] as const).map((slot) => {
                      const eq = pet.wearables[slot];
                      const name = eq ? invMap.get(eq)?.name ?? eq : "비어 있어요";
                      return (
                        <div key={slot} className={styles.slotRow}>
                          <span>
                            <small>{SLOT_KO[slot]}</small> · {name}
                          </span>
                          {eq ? (
                            <button
                              type="button"
                              className="rs-btn rs-btn--ghost rs-btn--sm"
                              disabled={busyId !== null}
                              onClick={() => void handleEquip(slot, null)}
                            >
                              해제
                            </button>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
                {ownedWearables.length > 0 ? (
                  <div className={styles.itemList}>
                    {ownedWearables.map((it) => {
                      const slot: WearableSlot = it.slot ?? "head";
                      const equippedHere = pet.wearables[slot] === it.itemId;
                      const other = it.usedIn.find((u) => u.locationType === "wearable" && u.petId !== pet.id);
                      return (
                        <div key={it.itemId} className={styles.itemRow}>
                          <ItemThumb itemId={it.itemId} paletteHex={it.paletteHex} thumb={thumbs[it.itemId]} name={it.name} />
                          <div className={styles.itemBody}>
                            <strong>{it.name}</strong>
                            <small>
                              {SLOT_KO[slot]} · 보유 {it.ownedQty}개
                              {!equippedHere && it.availableQty === 0 && other ? ` (${other.petName} 착용 중)` : ""}
                            </small>
                          </div>
                          <div className={styles.itemActions}>
                            {equippedHere ? (
                              <button
                                type="button"
                                className="rs-btn rs-btn--ghost rs-btn--sm"
                                disabled={busyId !== null}
                                onClick={() => void handleEquip(slot, null)}
                              >
                                벗기기
                              </button>
                            ) : it.availableQty > 0 ? (
                              <button
                                type="button"
                                className="rs-btn rs-btn--primary rs-btn--sm"
                                disabled={busyId !== null}
                                onClick={() => void handleEquip(slot, it.itemId)}
                              >
                                입히기
                              </button>
                            ) : other ? (
                              <button
                                type="button"
                                className="rs-btn rs-btn--soft rs-btn--sm"
                                disabled={busyId !== null}
                                onClick={() => void handleEquip(slot, it.itemId, other.petId)}
                              >
                                가져와 입히기
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className={styles.mutedNote}>아직 가진 소품이 없어요. 아래에서 마음에 드는 걸 골라 보세요.</p>
                )}
              </div>
            ) : null}

            <div className={styles.card}>
              <span className={styles.eyebrow}>소품 상점</span>
              <div className={styles.itemList}>
                {wearables.map((item) => {
                  const inv = invMap.get(item.id);
                  const isClover = item.currency === "clovers";
                  const canAfford = isClover ? (clovers ?? 0) >= item.price : points >= item.price;
                  const priceText = isClover ? `${item.price} 네잎` : `${item.price}P`;
                  return (
                    <div key={item.id} className={styles.itemRow}>
                      <ItemThumb itemId={item.id} paletteHex={item.paletteHex} thumb={thumbs[item.id]} name={item.name} />
                      <div className={styles.itemBody}>
                        <strong>{item.name}</strong>
                        <small>{item.description}</small>
                      </div>
                      <button
                        type="button"
                        className="rs-btn rs-btn--soft rs-btn--sm"
                        disabled={!canAfford || busyId !== null}
                        onClick={() => void handleBuy(item)}
                      >
                        {isClover ? <Icon name="leaf" size={13} /> : null}
                        {inv && inv.ownedQty > 0 ? `${priceText} · 추가` : priceText}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className={styles.card}>
              <span className={styles.eyebrow}>방 테마 (한 번 열면 모든 방에서 써요)</span>
              <div className={styles.itemList}>
                {themes.map((item) => {
                  const inv = invMap.get(item.id);
                  const owned = (inv?.ownedQty ?? 0) > 0;
                  const applied = pet?.room?.themeId === item.id;
                  const isClover = item.currency === "clovers";
                  const canAfford = isClover ? (clovers ?? 0) >= item.price : points >= item.price;
                  return (
                    <div key={item.id} className={styles.itemRow}>
                      <ItemThumb itemId={item.id} paletteHex={item.paletteHex} thumb={thumbs[item.id]} name={item.name} />
                      <div className={styles.itemBody}>
                        <strong>{item.name}</strong>
                        <small>{item.description}</small>
                      </div>
                      {owned ? (
                        <button
                          type="button"
                          className={`rs-btn rs-btn--sm ${applied ? "rs-btn--ghost" : "rs-btn--primary"}`}
                          disabled={applied || !pet || busyId !== null}
                          onClick={() => void handleTheme(item.id)}
                        >
                          {applied ? "적용 중" : "바꾸기"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="rs-btn rs-btn--soft rs-btn--sm"
                          disabled={!canAfford || busyId !== null}
                          onClick={() => void handleBuy(item)}
                        >
                          {isClover ? <Icon name="leaf" size={13} /> : null}
                          {isClover ? `${item.price} 네잎` : `${item.price}P`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.card}>
              <span className={styles.eyebrow}>가구 상점</span>
              <div className={styles.itemList}>
                {furniture.map((item) => {
                  const inv = invMap.get(item.id);
                  const owned = inv?.ownedQty ?? 0;
                  const isClover = item.currency === "clovers";
                  const canAfford = isClover ? (clovers ?? 0) >= item.price : points >= item.price;
                  return (
                    <div key={item.id} className={styles.itemRow}>
                      <ItemThumb itemId={item.id} paletteHex={item.paletteHex} thumb={thumbs[item.id]} name={item.name} />
                      <div className={styles.itemBody}>
                        <strong>{item.name}</strong>
                        <small>
                          {item.description}
                          {owned > 0 ? ` · 보유 ${owned}개` : ""}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="rs-btn rs-btn--soft rs-btn--sm"
                        disabled={!canAfford || busyId !== null}
                        onClick={() => void handleBuy(item)}
                      >
                        {isClover ? <Icon name="leaf" size={13} /> : null}
                        {isClover ? `${item.price} 네잎` : `${item.price}P`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
}

function ItemThumb({
  itemId,
  paletteHex,
  thumb,
  name,
}: {
  itemId: string;
  paletteHex?: string;
  thumb?: string | null;
  name: string;
}) {
  if (thumb) {
    return (
      <div className={styles.thumbWrap}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumb} alt={name} width={40} height={40} className={styles.thumbImg} />
      </div>
    );
  }
  let hue = 0;
  for (const ch of itemId) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  return (
    <div className={styles.thumbWrap}>
      <span className={styles.swatch} style={{ backgroundColor: paletteHex ?? `hsl(${hue} 45% 62%)` }} aria-hidden />
    </div>
  );
}
