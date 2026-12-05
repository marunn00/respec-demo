/**
 * Single seam between the app shell and the 3D village engine (W3, src/scene/village).
 * `./villageEngineStub` (old DioramaEngine) implements the same contract and can be swapped in here.
 */
import type { VillageEngineApi } from "@/lib/contracts";
import { createVillageEngine } from "@/scene/village/VillageApi";

export function getVillageEngine(canvas: HTMLCanvasElement, opts: { reducedMotion: boolean }): VillageEngineApi {
  return createVillageEngine(canvas, opts);
}
