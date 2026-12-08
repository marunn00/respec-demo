/**
 * Dedicated Web Worker for off-thread 2D pixel-pet height/normal EDT, palette ramp,
 * selective outline, and 512×384 GPU atlas packing so pet spawn never stalls the main thread.
 */
import {
  packPetLitAtlasData,
  type PackedPetLitAtlas,
  type PetGenome,
  type PetWearables,
} from "@respec/pixel-engine";

export interface PetLitWorkerRequest {
  jobId: number;
  lookKey: string;
  genome: PetGenome;
  wearables: PetWearables;
}

export interface PetLitWorkerResponse {
  jobId: number;
  lookKey: string;
  ok: true;
  atlas: PackedPetLitAtlas;
}

export interface PetLitWorkerError {
  jobId: number;
  lookKey: string;
  ok: false;
  error: string;
}

const workerScope = globalThis as unknown as {
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
  addEventListener: (type: "message", cb: (ev: MessageEvent<PetLitWorkerRequest>) => void) => void;
};

if (typeof workerScope.addEventListener === "function" && typeof document === "undefined") {
  workerScope.addEventListener("message", (ev: MessageEvent<PetLitWorkerRequest>) => {
    const req = ev.data;
    if (!req || typeof req.jobId !== "number") return;
    try {
      const atlas = packPetLitAtlasData(req.genome, req.wearables);
      const res: PetLitWorkerResponse = {
        jobId: req.jobId,
        lookKey: req.lookKey,
        ok: true,
        atlas,
      };
      workerScope.postMessage(res, [
        atlas.color.buffer,
        atlas.litA.buffer,
        atlas.litB.buffer,
        atlas.ramp.buffer,
        atlas.topRatios.buffer,
        atlas.widthRatios.buffer,
        atlas.bottomRatios.buffer,
      ]);
    } catch (err) {
      const errMsg: PetLitWorkerError = {
        jobId: req.jobId,
        lookKey: req.lookKey,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
      workerScope.postMessage(errMsg);
    }
  });
}
