"use client";

import React from "react";
import type { PlacedRoomItem } from "@/components/types";
import type { RoomPet, PetState } from "@/lib/contractTypes";
import { FurnitureLayer } from "./FurnitureLayer";
import { PetSprite } from "./PetSprite";

export interface SceneProps {
  furniture: PlacedRoomItem[];
  landingItemIds?: number[];
  pets: RoomPet[];
  activeGoalId: number | null;
  activePetState?: PetState;
  activePetPos?: { gridX: number; gridY: number; facing: "left" | "right"; isMoving?: boolean };
  onPetClick?: (pet: RoomPet) => void;
  onTileClick?: (x: number, y: number) => void;
  onFurnitureClick?: (item: PlacedRoomItem) => void;
  children?: React.ReactNode;
}

export function Scene({
  furniture,
  landingItemIds,
  pets,
  activeGoalId,
  activePetState = "idle",
  activePetPos,
  onPetClick,
  onTileClick,
  onFurnitureClick,
  children,
}: SceneProps) {
  // Edge test adjustments: if pets collide with furniture coords, hide the furniture beneath
  const petCoords = pets.map((p) =>
    p.goalId === activeGoalId && activePetPos ? { x: activePetPos.gridX, y: activePetPos.gridY } : p.zone
  );

  const handleTilemapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!onTileClick) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const gridX = Math.floor(clickX / 45);
    const gridY = Math.floor(clickY / 45);
    if (gridX >= 0 && gridX < 8 && gridY >= 0 && gridY < 8) {
      onTileClick(gridX, gridY);
    }
  };

  return (
    <div className="room-scene-layer">
      {/* 1. 상부 뒷벽 */}
      <div className="room-wall">
        <div className="wall-top-trim" />

        {/* 창문 & 구름 */}
        <div className="pixel-window">
          <div className="window-sky" />
          <div className="window-cloud" />
          <div className="window-frame-cross" />
        </div>
        <div className="window-sill" />

        {/* 벽 선반 & 책/화분 */}
        <div className="pixel-wall-shelf" />
        <div className="shelf-books">
          <div className="shelf-book" style={{ height: "14px", background: "var(--px-terracotta)" }} />
          <div className="shelf-book" style={{ height: "17px", background: "var(--px-denim)" }} />
          <div className="shelf-book" style={{ height: "12px", background: "var(--px-green-leaf)" }} />
        </div>
        <svg className="shelf-succulent" viewBox="0 0 14 16" shapeRendering="crispEdges">
          <rect x="2" y="8" width="10" height="8" fill="var(--px-wood-mid)" />
          <rect x="3" y="10" width="8" height="5" fill="var(--px-oak)" />
          <rect x="5" y="3" width="4" height="6" fill="var(--px-green-leaf)" />
          <rect x="3" y="5" width="2" height="4" fill="var(--px-green-dark)" />
          <rect x="9" y="5" width="2" height="4" fill="var(--px-green-dark)" />
        </svg>

        {/* 벽 액자 */}
        <div className="pixel-wall-frame">
          <svg width="46" height="52" viewBox="0 0 24 28" shapeRendering="crispEdges">
            <rect x="2" y="2" width="20" height="24" fill="#ede4d1" />
            <polygon points="12,6 5,20 19,20" fill="var(--px-dark-grey)" />
            <polygon points="12,6 9,12 15,12" fill="var(--px-white)" />
            <rect x="11" y="4" width="2" height="4" fill="var(--px-ink)" />
            <polygon points="13,4 17,5 13,7" fill="var(--px-oak)" />
          </svg>
        </div>
      </div>

      {/* 걸레받이 몰딩 */}
      <div className="room-baseboard" />

      {/* 2. 하부 바닥 타일 */}
      <div className="room-floor-layer" />
      <div className="room-floor-tint" />

      {/* 창문 햇살 광선 */}
      <div className="sunlight-beam" />

      {/* 3. 8x8 놓기 가능 구역 */}
      <div
        className="room-tilemap"
        id="tilemap"
        onClick={handleTilemapClick}
        style={{ cursor: onTileClick ? "pointer" : "default" }}
      >
        <FurnitureLayer
          items={furniture}
          landingItemIds={landingItemIds}
          onItemClick={onFurnitureClick}
        />

        {pets.map((pet) => {
          const isActive = pet.goalId === activeGoalId;
          const currentX = isActive && activePetPos ? activePetPos.gridX : pet.zone.x;
          const currentY = isActive && activePetPos ? activePetPos.gridY : pet.zone.y;
          const flipX = isActive && activePetPos ? activePetPos.facing === "left" : false;
          const isMoving = isActive && activePetPos ? activePetPos.isMoving : false;

          return (
            <PetSprite
              key={pet.goalId}
              goalId={pet.goalId}
              species={pet.petSpecies}
              name={pet.petName}
              gridX={currentX}
              gridY={currentY}
              flipX={flipX}
              isMoving={isMoving}
              isActive={isActive}
              state={isActive ? activePetState : "idle"}
              onClick={(e) => {
                e.stopPropagation();
                onPetClick?.(pet);
              }}
            />
          );
        })}
      </div>

      {children}
    </div>
  );
}
