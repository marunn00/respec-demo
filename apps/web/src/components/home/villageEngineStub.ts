/**
 * Temporary VillageEngineApi implementation on top of the existing DioramaEngine hub/room,
 * used until W3's `createVillageEngine` (src/scene/village) is merged.
 * The coordinator swaps the import in ./getVillageEngine.ts; nothing else references this file.
 * New P0 methods are approximations: panToPet/playHouseBuild resolve after a short delay,
 * decor preview renders the draft as real furniture, the ghost is drawn as a furniture piece.
 */
import type { VillageEngineApi, VillagePetInput } from "@/lib/contracts";
import type { TimePeriod } from "@/lib/types";
import { DioramaEngine, type DioramaSceneData, type SceneFurniture, type ScenePet } from "@/scene/DioramaEngine";
import { previewGenome } from "@/components/shell/PetAvatar";

type Rot = 0 | 90 | 180 | 270;
interface DraftItem {
  key: string;
  itemId: string;
  x: number;
  y: number;
  rotation: Rot;
}

export function createVillageEngineStub(canvas: HTMLCanvasElement, _opts: { reducedMotion: boolean }): VillageEngineApi {
  const host = canvas.parentElement ?? document.body;
  canvas.style.display = "none";

  const petTap = new Set<(id: number) => void>();
  const houseTap = new Set<(id: number) => void>();
  const lotTap = new Set<() => void>();
  const decorTile = new Set<(x: number, y: number) => void>();
  const decorItem = new Set<(key: string) => void>();

  let pets: VillagePetInput[] = [];
  let mode: "hub" | "room" = "hub";
  let roomPetId: number | null = null;
  let decorOn = false;
  let preview: { themeId: string | null; items: DraftItem[] } = { themeId: null, items: [] };
  let ghost: { itemId: string; x: number; y: number; rotation: Rot; valid: boolean } | null = null;

  const engine = new DioramaEngine(host, {
    onPetClick: (petId) => petTap.forEach((cb) => cb(petId)),
    onTileClick: (x, y) => {
      if (decorOn) decorTile.forEach((cb) => cb(x, y));
    },
    onFurnitureClick: (_itemId, placementId) => {
      if (placementId === null) return;
      const item = preview.items[placementId - 1];
      if (item) decorItem.forEach((cb) => cb(item.key));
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
    const furniture: SceneFurniture[] =
      mode === "room"
        ? preview.items.map((it, i) => ({ id: i + 1, itemId: it.itemId, x: it.x, y: it.y, rotation: it.rotation }))
        : [];
    if (mode === "room" && ghost) furniture.push({ itemId: ghost.itemId, x: ghost.x, y: ghost.y, rotation: ghost.rotation });
    const data: DioramaSceneData = {
      mode,
      themeId: mode === "room" && preview.themeId ? preview.themeId : "theme_cozy_loft",
      pets: scenePets,
      furniture,
      activePetId: roomPetId ?? undefined,
      editMode: mode === "room" && decorOn,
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
      await wait(150);
    },
    async enterRoom(petId) {
      mode = "room";
      roomPetId = petId;
      render();
      await wait(250);
    },
    async exitRoom() {
      mode = "hub";
      roomPetId = null;
      decorOn = false;
      ghost = null;
      render();
      await wait(250);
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
    getPetScreenAnchor(petId) {
      const a = engine.getPetScreenAnchor(petId);
      if (!a) return null;
      // the diorama reports the top of the head; the ring centers on the body
      return { x: a.x, y: a.y + 34, visible: a.visible };
    },
    async panToPet() {
      await wait(0);
    },
    async playHouseBuild(petId) {
      engine.triggerVfx(petId, "celebrate");
      await wait(900);
    },
    setDecorMode(on) {
      decorOn = on;
      if (!on) ghost = null;
      render();
    },
    setDecorGhost(g) {
      ghost = g;
      render();
    },
    setDecorPreview(draft) {
      preview = { themeId: draft.themeId, items: draft.items.map((i) => ({ ...i })) };
      render();
    },
    selectDecorItem() {
      // no outline support in the old engine
    },
    onDecorTileTap(cb) {
      decorTile.add(cb);
      return () => decorTile.delete(cb);
    },
    onDecorItemTap(cb) {
      decorItem.add(cb);
      return () => decorItem.delete(cb);
    },
    dispose() {
      engine.dispose();
      petTap.clear();
      houseTap.clear();
      lotTap.clear();
      decorTile.clear();
      decorItem.clear();
    },
  };
}
