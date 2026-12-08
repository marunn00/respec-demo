"use client";

import React, { useEffect, useRef, useState } from "react";
import type { TimeOverrideMode } from "@/hooks/useClock";
import type { VfxTriggerEvent } from "@/hooks/useGameState";
import type { PetSummary } from "@/lib/pets";
import {
  DioramaEngine,
  type DioramaSceneData,
  type PetScreenAnchor,
  type SceneFurniture,
  type ScenePet,
} from "@/scene/DioramaEngine";
import type { WaterGaugeInfo } from "@/scene/mealScene";
import { PixelIcon } from "../hud/PixelIcon";

export type MealActionEvent =
  | { seq: number; petId: number; kind: "drink" }
  | { seq: number; petId: number; kind: "eat"; foods: string[] };

export interface DioramaCanvasProps {
  mode: "hub" | "room";
  pets: PetSummary[];
  activePetId: number | null;
  editMode: boolean;
  timeOverride: TimeOverrideMode;
  vfxEvent: VfxTriggerEvent | null;
  bubblePetId: number | null;
  onPetClick: (petId: number) => void;
  onTileClick?: (x: number, y: number) => void;
  onFurnitureClick?: (itemId: string, placementId: number | null) => void;
  /** 식단 펫 연출 이벤트 (seq가 바뀔 때마다 한 번 재생) */
  mealAction?: MealActionEvent | null;
  /** 식단 펫 방 워터 디스펜서 게이지 */
  waterGauge?: WaterGaugeInfo | null;
  onAnchorChange?: (
    anchor: PetScreenAnchor | null,
    viewport: { width: number; height: number }
  ) => void;
}

export function DioramaCanvas({
  mode,
  pets,
  activePetId,
  editMode,
  timeOverride,
  vfxEvent,
  bubblePetId,
  onPetClick,
  onTileClick,
  onFurnitureClick,
  mealAction = null,
  waterGauge = null,
  onAnchorChange,
}: DioramaCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DioramaEngine | null>(null);
  const [webglError, setWebglError] = useState(false);

  const onPetClickRef = useRef(onPetClick);
  const onTileClickRef = useRef(onTileClick);
  const onFurnitureClickRef = useRef(onFurnitureClick);
  useEffect(() => {
    onFurnitureClickRef.current = onFurnitureClick;
  }, [onFurnitureClick]);
  const onAnchorChangeRef = useRef(onAnchorChange);

  useEffect(() => {
    onPetClickRef.current = onPetClick;
  }, [onPetClick]);

  useEffect(() => {
    onTileClickRef.current = onTileClick;
  }, [onTileClick]);

  useEffect(() => {
    onAnchorChangeRef.current = onAnchorChange;
  }, [onAnchorChange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let engine: DioramaEngine;
    try {
      engine = new DioramaEngine(el, {
        onPetClick: (petId) => onPetClickRef.current(petId),
        onTileClick: (x, y) => onTileClickRef.current?.(x, y),
        onFurnitureClick: (itemId, placementId) => onFurnitureClickRef.current?.(itemId, placementId),
        onBubbleAnchorChange: (anchor, viewport) =>
          onAnchorChangeRef.current?.(anchor, viewport),
      });
      engineRef.current = engine;
      setWebglError(false);
    } catch {
      setWebglError(true);
      return;
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setBubbleAnchorTarget(bubblePetId);
  }, [bubblePetId]);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;

    const activePet =
      pets.find((p) => p.id === activePetId) ?? pets[0] ?? null;
    const displayPets =
      mode === "room" && activePet ? [activePet] : pets;

    const scenePets: ScenePet[] = displayPets.map((pet) => ({
      id: pet.id,
      name: pet.name,
      genome: pet.genome,
      wearables: pet.wearables,
      mood: pet.mood,
      species: pet.species,
      formStage: pet.formStage,
      track: pet.track,
      category: pet.category,
    }));

    const furniture: SceneFurniture[] =
      mode === "room" && activePet?.room
        ? activePet.room.furniture.map((f) => ({
            id: f.id,
            itemId: f.itemId,
            x: f.x,
            y: f.y,
            rotation: f.rotation,
          }))
        : [];

    const sceneData: DioramaSceneData = {
      mode,
      themeId:
        mode === "room" && activePet?.room?.themeId
          ? activePet.room.themeId
          : "theme_cozy_loft",
      pets: scenePets,
      furniture,
      activePetId: activePet?.id,
      editMode,
    };

    engine.setSceneData(sceneData);
  }, [mode, pets, activePetId, editMode]);

  useEffect(() => {
    engineRef.current?.setTimeOverride(timeOverride);
  }, [timeOverride]);

  useEffect(() => {
    if (!vfxEvent) return;
    engineRef.current?.triggerVfx(vfxEvent.petId, vfxEvent.kind);
  }, [vfxEvent]);

  useEffect(() => {
    if (!mealAction) return;
    engineRef.current?.playMealAction(
      mealAction.petId,
      mealAction.kind === "eat" ? { kind: "eat", foods: mealAction.foods } : { kind: "drink" }
    );
  }, [mealAction]);

  // 방이 다시 그려질 때(모드/가구 변경)도 게이지를 다시 붙이도록 sceneData 이후에 실행
  useEffect(() => {
    engineRef.current?.setWaterGauge(waterGauge);
  }, [waterGauge, mode, pets, activePetId, editMode]);

  return (
    <div className="diorama-stage">
      <div
        ref={containerRef}
        className="diorama-canvas-host"
        aria-label={
          mode === "hub" ? "2.5D 마인드 허브 디오라마" : "2.5D 마이룸 디오라마"
        }
      />

      {webglError ? (
        <div className="diorama-fallback font-pixel">
          <p>3D 테라리움 캔버스를 초기화할 수 없어요.</p>
          <p className="font-copy">
            브라우저의 WebGL 가속 설정을 확인해 주세요.
          </p>
        </div>
      ) : (
        <button
          type="button"
          className="camera-reset-btn pointer-auto font-pixel"
          aria-label="카메라 시점 초기화"
          title="카메라 시점 초기화"
          onClick={() => engineRef.current?.resetCamera()}
        >
          <PixelIcon name="cameraReset" size={14} />
        </button>
      )}
    </div>
  );
}
