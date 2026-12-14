"use client";

import React from "react";
import { josa } from "@/components/shell/josa";
import { useSession } from "@/components/shell/AppSession";
import { useSheets } from "@/components/shell/sheetsContext";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { haptic } from "@/components/shell/haptics";
import { useLifeState } from "@/hooks/useLifeState";
import type { PetSummary } from "@/lib/pets";
import { nextPlanLine } from "./homeModel";
import { categoryColor, categoryLabel } from "./petColors";
import { useVillage } from "./VillageProvider";

function DockCard({ pet, solo }: { pet: PetSummary; solo: boolean }) {
  const { now, threads } = useSession();
  const sheets = useSheets();
  const village = useVillage();
  const life = useLifeState(pet.id);
  const next = nextPlanLine(life, now);
  const thought = life?.activity?.thought?.trim() || null;
  const unread = threads.find((t) => t.petId === pet.id)?.unread ?? 0;

  // 찾기: bring the pet into view (name tag shows); tapping the pet itself opens its sheet
  const find = () => {
    haptic("tap");
    void village.api?.panToPet(pet.id, 0.45);
  };

  return (
    <article
      className={`rs-dock-pet ${solo ? "is-solo" : ""}`}
      style={{ "--pet-color": categoryColor(pet.category) } as React.CSSProperties}
    >
      <button type="button" className="rs-dock-pet__main" onClick={find} aria-label={`${pet.name} 있는 곳 보기`}>
        <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={42} animate />
        <span className="rs-dock-pet__text">
          <span className="rs-dock-pet__name">
            <strong className="rs-pixel">{pet.name}</strong>
            <small>{categoryLabel(pet.category)}</small>
          </span>
          {/* no moment-to-moment activity label here: it often disagreed with what the sprite was doing (2026-12-10) */}
          <span className="rs-dock-pet__doing">
            <span>{thought ? `“${thought}”` : next ? `다음 ${next}` : `${pet.name}는 마을에 있어요`}</span>
          </span>
          {thought && next ? <span className="rs-dock-pet__next">다음 {next}</span> : null}
        </span>
        <span className="rs-dock-pet__find" aria-hidden>
          <Icon name="locate" size={16} stroke={2.2} />
        </span>
      </button>
      <button type="button" className="rs-dock-pet__talk" onClick={() => sheets.openChat(pet.id)} aria-label={`${josa(pet.name, "와/과")} 대화`}>
        <Icon name="chat" size={18} stroke={2.2} />
        {solo ? <span>대화</span> : null}
        {unread ? <i className="rs-badge rs-badge--amber">{unread > 9 ? "9+" : unread}</i> : null}
      </button>
    </article>
  );
}

/**
 * Phones & tablets: the desktop bento's pet tile, folded into the bottom dock (audit P1).
 * Tapping the pet pans the camera to it and opens its action ring; 대화 opens the chat directly.
 */
export function PetDock() {
  const { pets, loading } = useSession();
  if (loading || pets.length === 0) return null;
  return (
    <section className={`rs-dock-pets ${pets.length > 1 ? "is-multi" : ""}`} aria-label="내 펫">
      {pets.map((p) => (
        <DockCard key={p.id} pet={p} solo={pets.length === 1} />
      ))}
    </section>
  );
}
