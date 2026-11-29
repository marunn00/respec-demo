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
import { PixelIcon } from "../hud/PixelIcon";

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
  onAnchorChange,
}: DioramaCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DioramaEngine | null>(null);
  const [webglError, setWebglError] = useState(false);

  const onPetClickRef = useRef(onPetClick);
  const onTileClickRef = useRef(onTileClick);
  const onAnchorChangeRef = useRef(onAnchorChange);
  const bubblePetIdRef = useRef(bubblePetId);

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
    bubblePetIdRef.current = bubblePetId;
  }, [bubblePetId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let engine: DioramaEngine;
    try {
      engine = new DioramaEngine(el, {
        onPetClick: (petId) => onPetClickRef.current(petId),
        onTileClick: (x, y) => onTileClickRef.current?.(x, y),
      });
      engineRef.current = engine;
      setWebglError(false);
    } catch {
      setWebglError(true);
      return;
    }

    let rafId = 0;
    let lastX = -9999;
    let lastY = -9999;
    let lastVis = false;
    let lastW = 0;
    let lastH = 0;

    const syncAnchor = () => {
      const targetPetId = bubblePetIdRef.current;
      const w = el.clientWidth || window.innerWidth;
      const h = el.clientHeight || window.innerHeight;
      if (targetPetId !== null && engineRef.current) {
        const next = engineRef.current.getPetScreenAnchor(targetPetId);
        const nx = next ? Math.round(next.x) : -1;
        const ny = next ? Math.round(next.y) : -1;
        const nvis = Boolean(next?.visible);
        if (
          Math.abs(nx - lastX) >= 2 ||
          Math.abs(ny - lastY) >= 2 ||
          nvis !== lastVis ||
          Math.abs(w - lastW) >= 2 ||
          Math.abs(h - lastH) >= 2
        ) {
          lastX = nx;
          lastY = ny;
          lastVis = nvis;
          lastW = w;
          lastH = h;
          onAnchorChangeRef.current?.(next, { width: w, height: h });
        }
      } else if (lastVis || Math.abs(w - lastW) >= 2 || Math.abs(h - lastH) >= 2) {
        lastVis = false;
        lastW = w;
        lastH = h;
        onAnchorChangeRef.current?.(null, { width: w, height: h });
      }
      rafId = window.requestAnimationFrame(syncAnchor);
    };
    rafId = window.requestAnimationFrame(syncAnchor);

    return () => {
      window.cancelAnimationFrame(rafId);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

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
