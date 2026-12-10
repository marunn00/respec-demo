"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "@/components/shell/AppSession";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { haptic } from "@/components/shell/haptics";
import { useVillage } from "./VillageProvider";
import { measureWorldInsets } from "./worldInsets";

interface Arrow {
  id: number;
  x: number;
  y: number;
  angle: number;
}

const EDGE = 30; // px from the visible area's edge to the marker's centre

/** Pure: where to pin the edge marker for a pet anchored at (px, py) outside the visible box. */
export function edgeMarker(
  px: number,
  py: number,
  box: { left: number; top: number; right: number; bottom: number }
): { x: number; y: number; angle: number } | null {
  // a pet half under the rail or the dock is still "on screen": only mark pets clearly out of view
  const slack = 28;
  const inside =
    px >= box.left - slack && px <= box.right + slack && py >= box.top - slack && py <= box.bottom + slack;
  if (inside) return null;
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  const dx = px - cx;
  const dy = py - cy;
  const hx = (box.right - box.left) / 2 - EDGE;
  const hy = (box.bottom - box.top) / 2 - EDGE;
  const k = Math.min(Math.abs(dx) > 0 ? hx / Math.abs(dx) : Infinity, Math.abs(dy) > 0 ? hy / Math.abs(dy) : Infinity);
  return { x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}

/** Edge markers for pets that wandered off screen (audit P0: 입양 직후 펫이 화면 밖). Tap to pan to the pet. */
export function PetLocator() {
  const { pets } = useSession();
  const village = useVillage();
  const [arrows, setArrows] = useState<Arrow[]>([]);

  useEffect(() => {
    const api = village.api;
    if (!api || village.roomPetId || !pets.length) {
      setArrows([]);
      return;
    }
    const tick = () => {
      const ins = measureWorldInsets();
      const box = {
        left: ins.left,
        top: ins.top,
        right: window.innerWidth - ins.right,
        bottom: window.innerHeight - ins.bottom,
      };
      const next: Arrow[] = [];
      for (const p of pets) {
        const a = api.getPetScreenAnchor(p.id);
        if (!a || (!a.visible && !a.radius)) continue; // inside its house: nothing to point at
        const m = edgeMarker(a.x, a.y, box);
        if (m) next.push({ id: p.id, ...m });
      }
      setArrows((prev) =>
        prev.length === next.length &&
        prev.every((a, i) => a.id === next[i].id && Math.abs(a.x - next[i].x) < 2 && Math.abs(a.y - next[i].y) < 2)
          ? prev
          : next
      );
    };
    tick();
    const id = window.setInterval(tick, 300);
    return () => window.clearInterval(id);
  }, [village.api, village.roomPetId, pets]);

  if (!arrows.length) return null;
  return (
    <div className="rs-locator" aria-label="화면 밖 펫">
      {arrows.map((a) => {
        const pet = pets.find((p) => p.id === a.id);
        if (!pet) return null;
        return (
          <button
            key={a.id}
            type="button"
            className="rs-locator__pin"
            style={{ left: a.x, top: a.y, "--angle": `${a.angle}rad` } as React.CSSProperties}
            aria-label={`${pet.name} 있는 곳으로 가기`}
            onClick={() => {
              haptic("tap");
              void village.api?.panToPet(a.id, 0.45);
            }}
          >
            <i className="rs-locator__arrow" aria-hidden />
            <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={28} tile={false} />
          </button>
        );
      })}
    </div>
  );
}
