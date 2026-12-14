"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { ShopItemDetailDto } from "@/lib/contracts";
import type { ShopCategoryKey, ShopDailyDealDetailDto } from "@/lib/decor/types";
import { useSession, useVillageName } from "@/components/shell/AppSession";
import { Icon } from "@/components/shell/Icon";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Skeleton } from "@/components/shell/Skeleton";
import { useToast } from "@/components/shell/Toast";
import { josa } from "@/components/shell/josa";
import { useVillage } from "@/components/home/VillageProvider";
import { openDecorStudio, type StudioScope } from "@/components/decor/decorStore";
import { buyShopCatalogItem, fetchShopCatalog, useItemThumbnails } from "@/components/decor/decorApi";
import { formatItemTileSize } from "@/components/decor/footprintBridge";
import {
  extractCloverShelf,
  filterShopItems,
  isSingleUnlockOwned,
  ownedBadgeText,
  placeNowLabelForItem,
  resolveShopItemPrice,
  SHOP_CATEGORY_TABS,
} from "./shopModel";
import styles from "./shopScreen.module.css";

function ItemThumb({
  item,
  thumb,
  size = 56,
}: {
  item: Pick<ShopItemDetailDto, "id" | "name" | "paletteHex">;
  thumb?: string | null;
  size?: number;
}) {
  if (thumb) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={thumb}
        alt={item.name}
        width={size}
        height={size}
        className={size >= 80 ? styles.detailThumbImg : styles.thumbImg}
      />
    );
  }
  return (
    <span
      className={styles.swatchFallback}
      style={{ background: item.paletteHex ?? "#8d7b68" }}
      aria-hidden
    />
  );
}

/**
 * Full-featured v4.1 Shop screen shared between the `/shop` standalone route and `ShopSheet`.
 * Offers 5 categories, daily deals, clover-only shelf, item detail modal, and immediate '바로 놓기'.
 */
export function ShopScreen({
  mode = "page",
  initialPetId,
  initialCategory = "room_furniture",
  onAfterPlaceNow,
  onBack,
}: {
  mode?: "page" | "sheet";
  initialPetId?: number | null;
  initialCategory?: ShopCategoryKey;
  onAfterPlaceNow?: (petId: number, scope: StudioScope, itemId: string) => void;
  onBack?: () => void;
}) {
  const villageName = useVillageName();
  const { nickname, user, pets, refresh } = useSession();
  const village = useVillage();
  const toast = useToast();

  const [selectedPetId, setSelectedPetId] = useState<number | null>(initialPetId ?? pets[0]?.id ?? null);
  useEffect(() => {
    if (initialPetId && pets.some((p) => p.id === initialPetId)) {
      setSelectedPetId(initialPetId);
    } else if (!selectedPetId && pets[0]) {
      setSelectedPetId(pets[0].id);
    }
  }, [initialPetId, pets, selectedPetId]);

  const activePet = pets.find((p) => p.id === selectedPetId) ?? pets[0] ?? null;

  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<ShopItemDetailDto[]>([]);
  const [dailyDeals, setDailyDeals] = useState<ShopDailyDealDetailDto[]>([]);
  const [points, setPoints] = useState<number>(user?.points ?? 0);
  const [clovers, setClovers] = useState<number>(0);

  const [category, setCategory] = useState<ShopCategoryKey>(initialCategory);
  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  const [query, setQuery] = useState("");
  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [busyBuy, setBusyBuy] = useState(false);
  const [boughtReady, setBoughtReady] = useState<{ itemId: string; scope: StudioScope } | null>(null);

  const loadShop = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchShopCatalog(nickname ?? undefined);
      setItems(data.items);
      setDailyDeals(data.dailyDeals ?? []);
      setPoints(data.wallet?.points ?? data.points ?? user?.points ?? 0);
      setClovers(data.wallet?.clovers ?? data.clovers ?? 0);
    } catch {
      toast.show("상점 목록을 불러오지 못했어요.", "error");
    } finally {
      setLoading(false);
    }
  }, [nickname, toast, user?.points]);

  useEffect(() => {
    void loadShop();
  }, [loadShop]);

  useEffect(() => {
    if (!detailItemId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setDetailItemId(null);
        setBoughtReady(null);
      }
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [detailItemId]);

  const allIds = useMemo(() => items.map((it) => it.id), [items]);
  const thumbs = useItemThumbnails(village.api, allIds, allIds.length > 0, 64);

  const dealItems = useMemo(() => {
    const dealIds = new Set(dailyDeals.map((d) => d.itemId));
    return items.filter((it) => dealIds.has(it.id));
  }, [items, dailyDeals]);

  const cloverItems = useMemo(() => extractCloverShelf(items), [items]);
  const filteredGrid = useMemo(() => filterShopItems(items, category, query), [items, category, query]);

  const detailItem = useMemo(
    () => (detailItemId ? items.find((i) => i.id === detailItemId) ?? null : null),
    [items, detailItemId]
  );

  const handlePlaceNow = useCallback(
    (itemId: string, scope: StudioScope) => {
      const targetPetId = activePet?.id ?? pets[0]?.id;
      if (!targetPetId) {
        toast.show("먼저 함께할 펫을 입양해 주세요.");
        return;
      }
      setDetailItemId(null);
      setBoughtReady(null);
      if (onAfterPlaceNow) {
        onAfterPlaceNow(targetPetId, scope, itemId);
      } else {
        openDecorStudio({ petId: targetPetId, scope, initialItemId: itemId });
      }
    },
    [activePet?.id, onAfterPlaceNow, pets, toast]
  );

  const handleBuy = async (item: ShopItemDetailDto) => {
    if (!nickname) {
      toast.show("먼저 로그인해 주세요.");
      return;
    }
    const priceInfo = resolveShopItemPrice(item, dailyDeals);
    setBusyBuy(true);
    try {
      const res = await buyShopCatalogItem(nickname, item.id, priceInfo.isDeal);
      setPoints(res.wallet?.points ?? res.points);
      setClovers(res.wallet?.clovers ?? res.clovers);
      if (activePet) village.playReaction(activePet.id, "happy");
      setBoughtReady({ itemId: item.id, scope: res.readyScope });
      toast.show(`${josa(item.name, "을/를")} 샀어요`, {
        tone: "success",
        action: {
          label: placeNowLabelForItem(item),
          onClick: () => handlePlaceNow(item.id, res.readyScope),
        },
      });
      await Promise.all([loadShop(), refresh()]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "구매하지 못했어요.";
      toast.show(msg, "error");
    } finally {
      setBusyBuy(false);
    }
  };

  const renderDetailModal = () => {
    if (!detailItem) return null;
    const priceInfo = resolveShopItemPrice(detailItem, dailyDeals);
    const singleOwned = isSingleUnlockOwned(detailItem);
    const affordable =
      priceInfo.currency === "clovers" ? clovers >= priceInfo.price : points >= priceInfo.price;
    const justBought = boughtReady?.itemId === detailItem.id;
    const previewWearables =
      detailItem.type === "wearable" && detailItem.slot && activePet
        ? { ...activePet.wearables, [detailItem.slot]: detailItem.id }
        : null;

    const modalNode = (
      <div
        className={`rs-scope ${styles.detailScrim}`}
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setDetailItemId(null);
            setBoughtReady(null);
          }
        }}
      >
        <div className={styles.detailModal} role="dialog" aria-modal="true" aria-label={detailItem.name}>
          <div className={styles.detailTop}>
            <div>
              <h3 className={styles.detailTitle}>{detailItem.name}</h3>
              {priceInfo.isDeal ? (
                <span className={styles.sectionSub}>오늘의 {priceInfo.discountPct}% 할인</span>
              ) : null}
            </div>
            <button
              type="button"
              className="rs-icon-btn"
              aria-label="닫기"
              onClick={() => {
                setDetailItemId(null);
                setBoughtReady(null);
              }}
            >
              <Icon name="close" size={20} />
            </button>
          </div>

          <div className={styles.detailHero}>
            <div className={styles.detailThumbBox}>
              <ItemThumb item={detailItem} thumb={thumbs[detailItem.id]} size={92} />
            </div>
            {previewWearables && activePet ? (
              <PetAvatar
                genome={activePet.genome}
                wearables={previewWearables}
                category={activePet.category}
                size={88}
                animate
              />
            ) : null}
          </div>

          <div className={styles.detailMetaGrid}>
            <div className={styles.metaTile}>
              <span className={styles.metaLabel}>크기</span>
              <span className={styles.metaVal}>{formatItemTileSize(detailItem)}</span>
            </div>
            <div className={styles.metaTile}>
              <span className={styles.metaLabel}>가격</span>
              <span className={styles.metaVal}>
                {priceInfo.currency === "clovers"
                  ? `네잎 ${priceInfo.price}`
                  : `${priceInfo.price.toLocaleString()} P`}
              </span>
            </div>
            <div className={styles.metaTile}>
              <span className={styles.metaLabel}>가진 개수</span>
              <span className={styles.metaVal}>
                {detailItem.type === "room_theme"
                  ? detailItem.ownedCount > 0
                    ? "보유 중"
                    : "미보유"
                  : `${detailItem.ownedCount}개`}
              </span>
            </div>
          </div>

          <p className={styles.detailDesc}>{detailItem.description}</p>

          <div className={styles.detailActions}>
            {justBought && boughtReady ? (
              <>
                <p className={styles.postBuyNote}>가방에 넣었어요. 지금 바로 꾸미기에 쓸 수 있어요.</p>
                <button
                  type="button"
                  className="rs-btn rs-btn--primary rs-btn--block"
                  onClick={() => handlePlaceNow(detailItem.id, boughtReady.scope)}
                >
                  {placeNowLabelForItem(detailItem)}
                </button>
              </>
            ) : null}

            {singleOwned && !justBought ? (
              <button
                type="button"
                className="rs-btn rs-btn--soft rs-btn--block"
                onClick={() =>
                  handlePlaceNow(detailItem.id, detailItem.kind === "house_skin" ? "yard" : "room")
                }
              >
                {placeNowLabelForItem(detailItem)}
              </button>
            ) : (
              <button
                type="button"
                className={`rs-btn ${justBought ? "rs-btn--soft" : "rs-btn--primary"} rs-btn--block`}
                disabled={busyBuy || !affordable}
                onClick={() => void handleBuy(detailItem)}
              >
                {busyBuy
                  ? "사는 중…"
                  : !affordable
                    ? priceInfo.currency === "clovers"
                      ? "네잎이 부족해요"
                      : "포인트가 부족해요"
                    : priceInfo.currency === "clovers"
                      ? `네잎 ${priceInfo.price}개로 사기`
                      : `${priceInfo.price.toLocaleString()} P로 사기`}
              </button>
            )}
          </div>
        </div>
      </div>
    );
    return typeof document !== "undefined"
      ? createPortal(modalNode, document.querySelector<HTMLElement>(".rs-root") ?? document.body)
      : modalNode;
  };

  return (
    <div className={mode === "page" ? styles.pageShell : styles.shopWrap}>
      {mode === "page" ? (
        <header className={styles.pageTop}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {onBack ? (
              <button type="button" className="rs-icon-btn" aria-label="뒤로" onClick={onBack}>
                <Icon name="back" size={20} />
              </button>
            ) : null}
            <h1 className={styles.pageTitle}>{villageName} 상점</h1>
          </div>
          {activePet ? (
            <button
              type="button"
              className="rs-btn rs-btn--soft rs-btn--sm"
              onClick={() => handlePlaceNow("", "room")}
            >
              <Icon name="pencil" size={16} /> 꾸미기 스튜디오
            </button>
          ) : null}
        </header>
      ) : null}

      <div className={styles.walletBar}>
        <div className={styles.walletChips}>
          <span className={styles.pointChip} aria-label="보유 포인트">
            <Icon name="star" size={14} /> {points.toLocaleString()} P
          </span>
          <span className={styles.cloverChip} aria-label="보유 네잎클로버">
            <Icon name="leaf" size={14} /> 네잎 {clovers.toLocaleString()}
          </span>
        </div>
        <p className={styles.earnHint}>
          P는 끼니·물·할 일을 기록하면 모여요 (사진을 붙이면 1.5배). 네잎은 마을에서 줍거나 도감을 채우면 생겨요.
        </p>

        {pets.length > 1 ? (
          <div className={styles.petPills} role="group" aria-label="꾸밀 펫 고르기">
            {pets.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`${styles.petPill} ${p.id === activePet?.id ? styles.petPillActive : ""}`}
                onClick={() => setSelectedPetId(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className={styles.searchRow}>
        <input
          type="search"
          className={styles.searchInput}
          placeholder="가구·옷·테마 이름 찾기"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="상점 아이템 검색"
        />
      </div>

      {loading && items.length === 0 ? (
        <div className={styles.shopWrap}>
          <Skeleton height={116} radius={18} />
          <Skeleton height={180} radius={18} />
        </div>
      ) : (
        <>
          {/* Today's deals */}
          {dealItems.length > 0 && !query.trim() ? (
            <section className={styles.section} aria-label="오늘의 할인">
              <div className={styles.sectionHead}>
                <h3>오늘의 할인</h3>
                <span className={styles.sectionSub}>자정까지 20%</span>
              </div>
              <div className={styles.shelfRow}>
                {dealItems.map((item) => {
                  const p = resolveShopItemPrice(item, dailyDeals);
                  const ownedLabel = ownedBadgeText(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={styles.shelfCard}
                      onClick={() => {
                        setBoughtReady(null);
                        setDetailItemId(item.id);
                      }}
                    >
                      <span className={styles.dealBadge}>-{p.discountPct}%</span>
                      {ownedLabel ? <span className={styles.ownedCorner}>{ownedLabel}</span> : null}
                      <div className={styles.thumbWrap}>
                        <ItemThumb item={item} thumb={thumbs[item.id]} size={48} />
                      </div>
                      <span className={styles.itemName}>{item.name}</span>
                      <div className={styles.priceRow}>
                        <span className={styles.strikePrice}>{p.originalPrice}P</span>
                        <span className={styles.priceTag}>{p.price} P</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Clover-only shelf */}
          {cloverItems.length > 0 && !query.trim() ? (
            <section className={styles.section} aria-label="네잎 전용">
              <div className={styles.sectionHead}>
                <h3>네잎 전용</h3>
                <span className={styles.sectionSub}>함께한 날에 모은 네잎</span>
              </div>
              <div className={styles.shelfRow}>
                {cloverItems.map((item) => {
                  const ownedLabel = ownedBadgeText(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`${styles.shelfCard} ${styles.cloverCard}`}
                      onClick={() => {
                        setBoughtReady(null);
                        setDetailItemId(item.id);
                      }}
                    >
                      {ownedLabel ? <span className={styles.ownedCorner}>{ownedLabel}</span> : null}
                      <div className={styles.thumbWrap}>
                        <ItemThumb item={item} thumb={thumbs[item.id]} size={48} />
                      </div>
                      <span className={styles.itemName}>{item.name}</span>
                      <span className={styles.priceTag}>
                        <Icon name="leaf" size={12} /> {item.price}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Category tabs & grid */}
          <section className={styles.section} aria-label="카테고리별 상품">
            <div className={styles.catBar} role="tablist" aria-label="상점 카테고리">
              {SHOP_CATEGORY_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={category === t.key}
                  className={`${styles.catChip} ${category === t.key ? styles.catChipActive : ""}`}
                  onClick={() => setCategory(t.key)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {filteredGrid.length > 0 ? (
              <div className={styles.grid}>
                {filteredGrid.map((item) => {
                  const p = resolveShopItemPrice(item, dailyDeals);
                  const ownedLabel = ownedBadgeText(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={styles.itemCard}
                      onClick={() => {
                        setBoughtReady(null);
                        setDetailItemId(item.id);
                      }}
                    >
                      {p.isDeal ? <span className={styles.dealBadge}>할인</span> : null}
                      {ownedLabel ? <span className={styles.ownedCorner}>{ownedLabel}</span> : null}
                      <div className={styles.thumbWrap}>
                        <ItemThumb item={item} thumb={thumbs[item.id]} size={56} />
                      </div>
                      <span className={styles.itemName}>{item.name}</span>
                      <div className={styles.priceRow}>
                        {p.isDeal ? <span className={styles.strikePrice}>{p.originalPrice}P</span> : null}
                        <span className={styles.priceTag}>
                          {p.currency === "clovers" ? (
                            <>
                              <Icon name="leaf" size={12} /> {p.price}
                            </>
                          ) : (
                            `${p.price} P`
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={styles.emptyBox}>찾는 이름의 상품이 없어요.</div>
            )}
          </section>
        </>
      )}

      {renderDetailModal()}
    </div>
  );
}
