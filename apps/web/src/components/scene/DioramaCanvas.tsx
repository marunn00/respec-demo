"use client";

import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { TimeOverrideMode } from "@/hooks/useClock";
import type { VfxTriggerEvent } from "@/hooks/useGameState";
import type { CreatorStudioConfig } from "@/lib/creatorStudio";
import type { IslandLevel } from "@/lib/island";
import type { PetSummary } from "@/lib/pets";
import type { SpeciesId } from "@/lib/types";
import {
  DioramaEngine,
  type DioramaSceneData,
  type HouseTransitionOverlayState,
  type PetScreenAnchor,
  type SceneFurniture,
  type ScenePet,
} from "@/scene/DioramaEngine";
import { PixelIcon } from "../hud/PixelIcon";

export interface DioramaCanvasHandle {
  enterPetHouse: (
    petId: number,
    petName: string,
    petSpecies: SpeciesId,
    onMidpoint: () => void,
    onComplete?: () => void
  ) => void;
  exitPetHouse: (onMidpoint: () => void) => void;
  resetCamera: () => void;
}

export interface DioramaCanvasProps {
  mode: "hub" | "room";
  islandLevel?: IslandLevel;
  pets: PetSummary[];
  activePetId: number | null;
  editMode: boolean;
  timeOverride: TimeOverrideMode;
  creatorConfig?: CreatorStudioConfig | null;
  vfxEvent: VfxTriggerEvent | null;
  bubblePetId: number | null;
  onPetClick: (petId: number) => void;
  onTileClick?: (x: number, y: number) => void;
  onAnchorChange?: (
    anchor: PetScreenAnchor | null,
    viewport: { width: number; height: number }
  ) => void;
}

export const DioramaCanvas = forwardRef<DioramaCanvasHandle, DioramaCanvasProps>(
  function DioramaCanvas(
    {
      mode,
      islandLevel = 1,
      pets,
      activePetId,
      editMode,
      timeOverride,
      creatorConfig = null,
      vfxEvent,
      bubblePetId,
      onPetClick,
      onTileClick,
      onAnchorChange,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const engineRef = useRef<DioramaEngine | null>(null);
    const [webglError, setWebglError] = useState(false);
    const [transitionOverlay, setTransitionOverlay] =
      useState<HouseTransitionOverlayState | null>(null);

    const onPetClickRef = useRef(onPetClick);
    const onTileClickRef = useRef(onTileClick);
    const onAnchorChangeRef = useRef(onAnchorChange);

    useImperativeHandle(ref, () => ({
      enterPetHouse: (petId, petName, petSpecies, onMidpoint, onComplete) => {
        if (engineRef.current) {
          engineRef.current.startHouseEntryTransition(
            petId,
            petName,
            petSpecies,
            onMidpoint,
            onComplete
          );
        } else {
          onMidpoint();
          onComplete?.();
        }
      },
      exitPetHouse: (onMidpoint) => {
        if (engineRef.current) {
          engineRef.current.startExitHouseTransition(onMidpoint);
        } else {
          onMidpoint();
        }
      },
      resetCamera: () => {
        engineRef.current?.resetCamera();
      },
    }));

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
          onBubbleAnchorChange: (anchor, viewport) =>
            onAnchorChangeRef.current?.(anchor, viewport),
          onHouseTransitionChange: (state) => setTransitionOverlay(state),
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
      const displayPets = mode === "room" && activePet ? [activePet] : pets;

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

      const overrideTheme =
        creatorConfig?.enabled && creatorConfig.overrideThemeId
          ? creatorConfig.overrideThemeId
          : null;

      const sceneData: DioramaSceneData = {
        mode,
        islandLevel,
        themeId:
          overrideTheme ??
          (mode === "room" && activePet?.room?.themeId
            ? activePet.room.themeId
            : "theme_cozy_loft"),
        pets: scenePets,
        furniture,
        activePetId: activePet?.id,
        editMode,
      };

      engine.setSceneData(sceneData);
    }, [
      mode,
      islandLevel,
      pets,
      activePetId,
      editMode,
      creatorConfig?.enabled,
      creatorConfig?.overrideThemeId,
    ]);

    useEffect(() => {
      engineRef.current?.setTimeOverride(timeOverride);
    }, [timeOverride]);

    useEffect(() => {
      engineRef.current?.setCreatorConfig(creatorConfig ?? null);
    }, [creatorConfig]);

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
            mode === "hub"
              ? "동화 항구 마을 섬 디오라마"
              : "알록달록한 캐릭터 집 내부 디오라마"
          }
        />

        {transitionOverlay && transitionOverlay.opacity > 0.01 ? (
          <div
            className="house-transition-veil"
            style={{
              opacity: transitionOverlay.opacity,
              background: `radial-gradient(circle at 50% 50%, #fffdf5 0%, ${transitionOverlay.accentColor}dd 55%, #2b2442ee 100%)`,
            }}
            aria-live="polite"
          >
            <div className="house-transition-badge">
              <span className="house-transition-badge__sub font-pixel">
                {transitionOverlay.phase === "exiting"
                  ? "동화 항구 섬으로 이동"
                  : transitionOverlay.houseTitle}
              </span>
              <strong className="house-transition-badge__title font-copy">
                {transitionOverlay.phase === "exiting"
                  ? "알록달록 마을 섬으로 나가는 중..."
                  : `${transitionOverlay.petName}의 집으로 들어가는 중...`}
              </strong>
            </div>
          </div>
        ) : null}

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
);

