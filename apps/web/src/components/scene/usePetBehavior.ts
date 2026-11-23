"use client";

import { useState, useEffect, useRef } from "react";
import type { PetState } from "@/lib/contractTypes";

export interface PetBehaviorOptions {
  initialX: number;
  initialY: number;
  roamRadius?: number;
  minX?: number;
  maxX?: number;
  minY?: number;
  maxY?: number;
  blockedCoords?: { x: number; y: number }[];
  overrideState?: PetState;
  enabled?: boolean;
}

export interface PetBehaviorResult {
  gridX: number;
  gridY: number;
  facing: "left" | "right";
  state: PetState;
  isMoving: boolean;
}

export function usePetBehavior({
  initialX,
  initialY,
  roamRadius = 1,
  minX = 1,
  maxX = 6,
  minY = 1,
  maxY = 6,
  blockedCoords = [],
  overrideState,
  enabled = true,
}: PetBehaviorOptions): PetBehaviorResult {
  const [gridX, setGridX] = useState(initialX);
  const [gridY, setGridY] = useState(initialY);
  const [facing, setFacing] = useState<"left" | "right">("right");
  const [internalState, setInternalState] = useState<PetState>("idle");
  const [isMoving, setIsMoving] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  // Position and move state refs for stable interval execution
  const posRef = useRef({ x: initialX, y: initialY });
  const blockedRef = useRef(blockedCoords);
  blockedRef.current = blockedCoords;
  const isMovingRef = useRef(false);
  const moveTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Sync position if initialX or initialY changes significantly (e.g. new pet loaded)
  useEffect(() => {
    posRef.current = { x: initialX, y: initialY };
    setGridX(initialX);
    setGridY(initialY);
  }, [initialX, initialY]);

  // prefers-reduced-motion listener
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.("change", handler);
    return () => mq.removeEventListener?.("change", handler);
  }, []);

  // Autonomous wandering loop
  useEffect(() => {
    if (!enabled || reducedMotion || overrideState) {
      if (moveTimerRef.current) clearTimeout(moveTimerRef.current);
      isMovingRef.current = false;
      setIsMoving(false);
      return;
    }

    const interval = setInterval(() => {
      if (isMovingRef.current) return;

      const curr = posRef.current;
      const stepOptions = [
        { dx: -1, dy: 0 },
        { dx: 1, dy: 0 },
        { dx: 0, dy: -1 },
        { dx: 0, dy: 1 },
      ];

      // Filter valid candidates within bounds, roamRadius, and not occupied by furniture
      const validSteps = stepOptions
        .map((s) => ({
          x: curr.x + s.dx,
          y: curr.y + s.dy,
          dx: s.dx,
        }))
        .filter(
          (t) =>
            t.x >= minX &&
            t.x <= maxX &&
            t.y >= minY &&
            t.y <= maxY &&
            Math.abs(t.x - initialX) <= roamRadius &&
            Math.abs(t.y - initialY) <= roamRadius &&
            !blockedRef.current.some((b) => b.x === t.x && b.y === t.y)
        );

      if (validSteps.length === 0) {
        // Can't move anywhere, stay idle or rest
        setInternalState(Math.random() < 0.3 ? "rest" : "idle");
        return;
      }

      // Pick a target step
      const target = validSteps[Math.floor(Math.random() * validSteps.length)];

      // Turn facing direction
      if (target.dx < 0) setFacing("left");
      else if (target.dx > 0) setFacing("right");

      // Start walk animation & transition
      posRef.current = { x: target.x, y: target.y };
      setGridX(target.x);
      setGridY(target.y);
      setIsMoving(true);
      isMovingRef.current = true;
      setInternalState("walk");

      if (moveTimerRef.current) clearTimeout(moveTimerRef.current);
      moveTimerRef.current = setTimeout(() => {
        setIsMoving(false);
        isMovingRef.current = false;
        // After step completes, either rest or idle
        setInternalState(Math.random() < 0.35 ? "rest" : "idle");
      }, 1200);
    }, 2400);

    return () => {
      clearInterval(interval);
      if (moveTimerRef.current) clearTimeout(moveTimerRef.current);
    };
  }, [enabled, reducedMotion, overrideState, initialX, initialY, roamRadius, minX, maxX, minY, maxY]);

  const effectiveState: PetState = overrideState || internalState;

  return {
    gridX,
    gridY,
    facing,
    state: effectiveState,
    isMoving,
  };
}
