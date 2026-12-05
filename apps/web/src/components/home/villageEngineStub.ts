/**
 * Temporary VillageEngineApi implementation on top of the existing DioramaEngine hub/room,
 * used until W3's `createVillageEngine` (src/scene/village) is merged.
 * The coordinator swaps the import in ./getVillageEngine.ts; nothing else references this file.
 */
import type { VillageEngineApi, VillagePetInput } from "@/lib/contracts";
import type { TimePeriod } from "@/lib/types";
import { DioramaEngine, type DioramaSceneData, type ScenePet } from "@/scene/DioramaEngine";
import { previewGenome } from "@/components/shell/PetAvatar";

export function createVillageEngineStub(
  canvas: HTMLCanvasElement,
  _opts: { reducedMotion: boolean }
): VillageEngineApi {
  const host = canvas.parentElement ?? document.body;
  canvas.style.display = "none";

  const petTap = new Set<(id: number) => void>();
  const houseTap = new Set<(id: number) => void>();
  const lotTap = new Set<() => void>();

  let pets: VillagePetInput[] = [];
  let mode: "hub" | "room" = "hub";
  let roomPetId: number | null = null;

  const engine = new DioramaEngine(host, {
    onPetClick: (petId) => {
      petTap.forEach((cb) => cb(petId));
    },
  });

  const render = () => {
    const shown = mode === "room" && roomPetId !== null ? pets.filter((p) => p.id === roomPetId) : pets;
    const scenePets: ScenePet[] = shown.map((p) => ({
      id: p.id,
      name: p.name,
      genome: previewGenome(p.species, p.formStage),
      wearables: { head: null, face: null, back: null },
      mood: "neutral",
      species: p.species as ScenePet["species"],
      formStage: p.formStage as ScenePet["formStage"],
      category: p.category,
    }));
    const data: DioramaSceneData = {
      mode,
      themeId: "theme_cozy_loft",
      pets: scenePets,
      furniture: [],
      activePetId: roomPetId ?? undefined,
    };
    engine.setSceneData(data);
  };
  render();

  const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

  return {
    setVillagePets(next) {
      pets = next;
      render();
    },
    async focusHouse() {
      await wait(200);
    },
    async enterRoom(petId) {
      mode = "room";
      roomPetId = petId;
      render();
      await wait(300);
    },
    async exitRoom() {
      mode = "hub";
      roomPetId = null;
      render();
      await wait(300);
    },
    onPetTap(cb) {
      petTap.add(cb);
      return () => petTap.delete(cb);
    },
    onHouseTap(cb) {
      houseTap.add(cb);
      return () => houseTap.delete(cb);
    },
    onEmptyLotTap(cb) {
      lotTap.add(cb);
      return () => lotTap.delete(cb);
    },
    setTimeOverride(period: TimePeriod | null) {
      engine.setTimeOverride(period ?? "realtime");
    },
    playReaction(petId, kind) {
      if (kind === "eat") engine.playMealAction(petId, { kind: "eat", foods: [] });
      else if (kind === "drink") engine.playMealAction(petId, { kind: "drink" });
      else engine.triggerVfx(petId, kind === "levelup" ? "levelup" : "celebrate");
    },
    dispose() {
      engine.dispose();
      petTap.clear();
      houseTap.clear();
      lotTap.clear();
    },
  };
}
