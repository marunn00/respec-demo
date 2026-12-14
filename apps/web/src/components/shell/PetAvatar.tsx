"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPetSpriteDataUrl } from "@respec/pixel-engine";
import type { AnimState, FacingDirection } from "@respec/pixel-engine";
import type { PetCategory, PetGenome, PetWearables, SpeciesId } from "@/lib/types";

const EMPTY_WEAR: PetWearables = { head: null, face: null, back: null };
const cache = new Map<string, string>();

export function previewGenome(species: string, formStage = 1): PetGenome {
  return {
    species: species as SpeciesId,
    formStage: (Math.min(3, Math.max(1, formStage)) as 1 | 2 | 3),
    paletteId: "default",
    rarity: "common",
    traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
    archetype: "",
  };
}

/** Cached sprite data URL. Rendering a frame encodes a PNG, so never do it twice for the same input. */
export function petSpriteUrl(
  genome: PetGenome,
  wearables: PetWearables = EMPTY_WEAR,
  state: AnimState = "idle",
  frame = 0,
  facing: FacingDirection = "front"
): string {
  const key = `${JSON.stringify(genome)}|${JSON.stringify(wearables)}|${state}|${frame}|${facing}`;
  const hit = cache.get(key);
  if (hit) return hit;
  let url = "";
  try {
    url = createPetSpriteDataUrl(genome, wearables, state, frame, 2, facing);
  } catch {
    url = "";
  }
  cache.set(key, url);
  return url;
}

export function categoryTone(category: PetCategory | string): "saju" | "meal" | "weather" | "exercise" | "study" | "book" | "brand" {
  if (category === "saju" || category === "compat" || category === "love" || category === "custom_life") return "saju";
  if (category === "meal" || category === "diet") return "meal";
  if (category === "weather") return "weather";
  if (category === "exercise") return "exercise";
  if (category === "book") return "book";
  if (category === "study") return "study";
  return "brand";
}

export interface PetAvatarProps {
  genome?: PetGenome;
  species?: string;
  formStage?: number;
  wearables?: PetWearables | null;
  category?: PetCategory | string;
  size?: number;
  state?: AnimState;
  facing?: FacingDirection;
  /** Cycle animation frames (idle breathing etc). */
  animate?: boolean;
  /** Draw on a soft tinted tile. */
  tile?: boolean;
  className?: string;
  alt?: string;
}

export function PetAvatar({
  genome,
  species,
  formStage,
  wearables,
  category = "custom",
  size = 48,
  state = "idle",
  facing = "front",
  animate = false,
  tile = true,
  className,
  alt = "",
}: PetAvatarProps) {
  const g = useMemo(
    // species-only previews (pickers, showcases) show the grown look; a real pet passes its own stage
    () => genome ?? previewGenome(species ?? "spirit", formStage ?? 2),
    [genome, species, formStage]
  );
  const [frame, setFrame] = useState(0);
  const frames = state === "walk" || state === "happy" ? 4 : 2;

  useEffect(() => {
    if (!animate) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setFrame((f) => (f + 1) % frames), state === "idle" ? 520 : 180);
    return () => window.clearInterval(id);
  }, [animate, frames, state]);

  const src = petSpriteUrl(g, wearables ?? EMPTY_WEAR, state, animate ? frame : 0, facing);
  const tone = categoryTone(category);

  return (
    <span
      className={`rs-avatar ${g.species === "rabbit" ? "rs-avatar--rabbit" : ""} ${tile ? `rs-avatar--tile rs-tone-${tone}` : ""} ${g.formStage === 1 ? "rs-avatar--stage1" : ""} ${className ?? ""}`}
      style={{ width: size, height: size }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} width={size} height={size} draggable={false} className="rs-avatar__img" />
      ) : null}
    </span>
  );
}
