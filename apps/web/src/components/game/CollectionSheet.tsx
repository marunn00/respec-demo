"use client";

import { useVillageName } from "@/components/shell/AppSession";
import React, { useEffect, useMemo, useState } from "react";
import type { CollectionKind } from "@/lib/contracts";
import { BottomSheet } from "@/components/shell/BottomSheet";
import { useGame } from "./GameProvider";
import { COLLECTION_KIND_LABELS, collectionStats, mergeCollectionCatalog, SEASON_LABELS } from "./gameModel";
import { GameItemThumb } from "./GiftClaimSheet";
import s from "./game.module.css";

const FILTER_ORDER: Array<CollectionKind | "all"> = [
  "all",
  "seasonal",
  "creature",
  "constellation",
  "food",
  "keepsake",
  "saju_card",
];

const KIND_ICONS: Record<CollectionKind, string> = {
  creature: "sparkle",
  constellation: "moon",
  seasonal: "sun",
  food: "leaf",
  keepsake: "gift",
  saju_card: "star",
};

/** 「별숲 도감」 BottomSheet showing collected entries with memos and undiscovered hint cards. */
export function CollectionSheet() {
  const village = useVillageName();
  const { activeSheet, collections, closeSheet } = useGame();
  const open = activeSheet?.kind === "collection";
  const initialFilter = activeSheet?.kind === "collection" ? activeSheet.filter : "all";
  const [filter, setFilter] = useState<CollectionKind | "all">(initialFilter);

  useEffect(() => {
    if (open) setFilter(initialFilter);
  }, [open, initialFilter]);

  const stats = useMemo(
    () => (collections ? collectionStats(collections) : { collectedCount: 0, totalCount: 0, byKind: {} }),
    [collections]
  );

  const ownedMap = useMemo(() => {
    const map = new Map<string, NonNullable<typeof collections>["entries"][number]>();
    for (const entry of collections?.entries ?? []) {
      map.set(entry.itemKey, entry);
    }
    return map;
  }, [collections]);

  const visibleItems = useMemo(() => {
    if (!collections) return [];
    const merged = mergeCollectionCatalog(collections);
    const list = filter === "all" ? merged : merged.filter((item) => item.kind === filter);
    return [...list].sort((a, b) => Number(ownedMap.has(b.itemKey)) - Number(ownedMap.has(a.itemKey)));
  }, [collections, filter, ownedMap]);

  return (
    <BottomSheet open={open} onClose={closeSheet} snaps={[0.6, 0.92]} title={`${village} 도감`}>
      <div className={s.collectionSheet}>
        <div className={s.collectionSummary}>
          <span>모은 조각</span>
          <strong>
            {stats.collectedCount} / {stats.totalCount}
          </strong>
        </div>

        <div className="rs-chips" role="tablist" aria-label="도감 분류">
          {FILTER_ORDER.map((k) => {
            const label = k === "all" ? "전체" : COLLECTION_KIND_LABELS[k];
            const selected = filter === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`rs-chip ${selected ? "is-on" : ""}`}
                onClick={() => setFilter(k)}
              >
                {label}
              </button>
            );
          })}
        </div>

        {visibleItems.length ? (
          <div className={s.collectionGrid}>
            {visibleItems.map((item) => {
              const found = ownedMap.get(item.itemKey);
              const stars = "★".repeat(item.rarity);
              return (
                <article
                  key={item.itemKey}
                  className={`${s.collectionCard} ${found ? "" : s.isMissing}`}
                >
                  <div className={s.collectionThumbRow}>
                    {found ? (
                      <GameItemThumb
                        itemKey={item.itemKey}
                        alt={item.name}
                        size={44}
                        thumbClassName={s.collectionThumb}
                        fallbackClassName={s.collectionIconTile}
                        fallbackIcon={KIND_ICONS[item.kind]}
                      />
                    ) : (
                      <span className={s.collectionIconTile} aria-hidden>
                        ?
                      </span>
                    )}
                    <span className={s.collectionRarity} aria-label={`희귀도 ${item.rarity}`}>
                      {stars}
                    </span>
                  </div>
                  <h3 className={s.collectionTitle}>{found ? item.name : "아직 못 찾은 조각"}</h3>
                  <p className={s.collectionHint}>
                    {found
                      ? found.note || `${COLLECTION_KIND_LABELS[item.kind]}${found.count > 1 ? ` · ${found.count}개` : ""}`
                      : item.hint}
                  </p>
                  {!found && item.seasonal ? (
                    <span className={s.collectionRarity}>{SEASON_LABELS[item.seasonal]} 계절</span>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="rs-help">이 분류에는 아직 등록된 조각이 없어요.</p>
        )}
      </div>
    </BottomSheet>
  );
}
