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
  onClick?: (e: React.MouseEvent) => void;
}

export function PetSprite({
  species,
  name,
  gridX,
  gridY,
  isActive = false,
  state = "idle",
  onClick,
}: PetSpriteProps) {
  const isTalking = state === "talk";

  // Task 2 placeholder sprite path:
  // Cat uses pet_study_talk / pet_study_idle, others use study with CSS tint or specific species assets if present
  const defaultSprite = isTalking ? "/assets/pet_study_talk.png" : "/assets/pet_study_idle.png";

  const speciesClass =
    species === "dog"
      ? "coral-pet pet-dog"
      : species === "owl"
      ? "owl-pet pet-owl"
      : species === "rabbit"
      ? "rabbit-pet pet-rabbit"
      : "pet-cat";

  return (
    <div
      className="pet-container"
      style={{
        left: `${gridX * 45}px`,
        top: `${gridY * 45}px`,
        zIndex: gridY * 8 + gridX + 2,
      }}
      onClick={onClick}
      title={`${name} (${species}) - 탭하여 상호작용`}
      role="button"
      tabIndex={0}
    >
      <div className="pet-shadow" />
      {isActive && <div className="pet-active-halo" />}
      <img
        src={defaultSprite}
        alt={`${name} sprite`}
        className={`pet-img ${speciesClass}`}
      />
    </div>
  );
}
