"use client";

import React from "react";
import type { PetSpecies, PetState } from "@/lib/contractTypes";

export interface PetSpriteProps {
  goalId: number;
  species: PetSpecies;
  name: string;
  gridX: number;
  gridY: number;
  isActive?: boolean;
  state?: PetState;
  flipX?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

export function PetSprite({
  species,
  name,
  gridX,
  gridY,
  isActive = false,
  state = "idle",
  flipX = false,
  onClick,
}: PetSpriteProps) {
  const validSpecies: PetSpecies =
    species === "dog" || species === "owl" || species === "rabbit" || species === "cat"
      ? species
      : "cat";
  const validState: PetState =
    state === "talk" || state === "walk" || state === "rest" || state === "celebrate" || state === "idle"
      ? state
      : "idle";

  const spriteUrl = `/assets/pet_${validSpecies}_${validState}.png`;

  return (
    <div
      className="pet-container"
      style={{
        left: `${gridX * 45}px`,
        top: `${gridY * 45}px`,
        zIndex: gridY * 8 + gridX + 2,
      }}
      onClick={onClick}
      title={`${name} (${validSpecies}) - 탭하여 상호작용`}
      role="button"
      tabIndex={0}
    >
      <div className="pet-shadow" />
      {isActive && <div className="pet-active-halo" />}
      <div
        className={`pet-sprite-anim state-${validState} species-${validSpecies}`}
        style={{
          backgroundImage: `url(${spriteUrl})`,
          transform: flipX ? "scaleX(-1)" : undefined,
        }}
        role="img"
        aria-label={`${name} (${validSpecies}) ${validState}`}
      />
    </div>
  );
}
