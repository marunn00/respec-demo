/**
 * Single seam between the app shell and the 3D village engine.
 * At merge, the coordinator replaces the stub import below with:
 *   import { createVillageEngine } from "@/scene/village/VillageApi";
 */
import type { VillageEngineApi } from "@/lib/contracts";
import { createVillageEngineStub as createVillageEngine } from "./villageEngineStub";

export function getVillageEngine(canvas: HTMLCanvasElement, opts: { reducedMotion: boolean }): VillageEngineApi {
  return createVillageEngine(canvas, opts);
}
