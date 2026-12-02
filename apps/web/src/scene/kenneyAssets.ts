import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { applyIllustratedLook, INK_COLOR } from "./illustratedStyle";

export type KenneyAssetKey =
  | "town/stall-red"
  | "town/stall-green"
  | "town/stall-bench"
  | "town/cart"
  | "town/lantern"
  | "town/fountain-round-detail"
  | "town/chimney"
  | "town/banner-red"
  | "town/banner-green"
  | "town/balcony-wall-fence"
  | "town/windmill"
  | "town/fence"
  | "town/hedge"
  | "town/wall-window-shutters"
  | "nature/tree_detailed"
  | "nature/tree_detailed_fall"
  | "nature/tree_oak"
  | "nature/tree_pineRoundA"
  | "nature/plant_bushDetailed"
  | "nature/flower_purpleA"
  | "nature/flower_redA"
  | "nature/flower_yellowA"
  | "nature/rock_largeA"
  | "nature/rock_largeB"
  | "nature/mushroom_redGroup"
  | "watercraft/boat-sail-a"
  | "watercraft/boat-sail-b"
  | "watercraft/boat-fishing-small"
  | "watercraft/boat-row-large";

export interface KenneyPlacement {
  asset: KenneyAssetKey;
  pos: [number, number, number];
  rotY?: number;
  scale?: number | [number, number, number];
  outlineThickness?: number;
  outlineColor?: string;
  /** Optional callback to attach animations (e.g. bobbing sailboats) once loaded. */
  onMounted?: (root: THREE.Group) => void;
}

const prototypeCache = new Map<KenneyAssetKey, Promise<THREE.Group | null>>();
let sharedLoader: GLTFLoader | null = null;

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}

function loadPrototype(key: KenneyAssetKey): Promise<THREE.Group | null> {
  if (typeof window === "undefined" || typeof fetch === "undefined") {
    return Promise.resolve(null);
  }
  const existing = prototypeCache.get(key);
  if (existing) return existing;

  const url = `/models/kenney/${key}.glb`;
  const promise = new Promise<THREE.Group | null>((resolve) => {
    getLoader().load(
      url,
      (gltf) => {
        const scene = gltf.scene;
        // Auto-ground prototype cleanly so y = 0 sits at the exact bottom of the mesh
        scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(scene);
        if (Number.isFinite(box.min.y)) {
          scene.position.y -= box.min.y;
        }
        const wrapper = new THREE.Group();
        wrapper.add(scene);
        resolve(wrapper);
      },
      undefined,
      () => resolve(null)
    );
  });
  prototypeCache.set(key, promise);
  return promise;
}

/**
 * Asynchronously mounts CC0 Kenney GLB models into `parent` with warm storybook cel-shading
 * and caramel outlines. Returns a cancel/dispose function so scene rebuilds never leak.
 */
export function mountKenneyPlacements(
  parent: THREE.Object3D,
  placements: readonly KenneyPlacement[]
): () => void {
  let cancelled = false;
  const mountedGroups: THREE.Group[] = [];
  const createdMaterials: THREE.Material[] = [];

  for (const p of placements) {
    void loadPrototype(p.asset).then((proto) => {
      if (cancelled || !proto) return;
      const clone = proto.clone(true);
      clone.position.set(p.pos[0], p.pos[1], p.pos[2]);
      clone.rotation.y = p.rotY ?? 0;
      if (Array.isArray(p.scale)) {
        clone.scale.set(p.scale[0], p.scale[1], p.scale[2]);
      } else {
        const s = p.scale ?? 1;
        clone.scale.setScalar(s);
      }

      clone.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });

      const mats = applyIllustratedLook(clone, {
        outlineThickness: p.outlineThickness ?? 0.016,
        outlineColor: p.outlineColor ?? INK_COLOR,
        toonify: true,
      });
      createdMaterials.push(...mats);

      parent.add(clone);
      mountedGroups.push(clone);
      p.onMounted?.(clone);
    });
  }

  return () => {
    cancelled = true;
    for (const g of mountedGroups) {
      g.parent?.remove(g);
    }
    for (const m of createdMaterials) {
      m.dispose();
    }
    mountedGroups.length = 0;
    createdMaterials.length = 0;
  };
}
