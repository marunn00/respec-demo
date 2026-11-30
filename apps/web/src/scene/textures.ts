import * as THREE from "three";
import type { TimePeriod } from "../lib/types";

export type RoomThemeId =
  | "theme_study"
  | "theme_gym"
  | "theme_observatory"
  | "theme_rooftop"
  | "theme_teahouse"
  | "theme_cozy_loft";

export type WindowStyle =
  | "study_wood"
  | "gym_steel"
  | "observatory_brass"
  | "rooftop_teal"
  | "teahouse_lattice"
  | "loft_iron";

export interface ThemeVisualSpec {
  id: RoomThemeId;
  floorKind:
    | "planks_oak"
    | "gym_maple"
    | "star_tiles"
    | "terrace_deck"
    | "tatami"
    | "loft_birch";
  wallKind:
    | "study_wainscot"
    | "gym_panel"
    | "observatory_navy"
    | "rooftop_brick"
    | "teahouse_shoji"
    | "loft_brick";
  windowStyle: WindowStyle;
  windowColor: string;
  trimColor: string;
  baseSlabColor: string;
  backdropTint: string;
  skyTint: string;
}

export type FurnitureTexKind =
  | "wood_oak"
  | "wood_dark"
  | "wood_birch"
  | "wood_cedar"
  | "fabric_blue"
  | "fabric_cream"
  | "fabric_rose"
  | "fabric_camp"
  | "rug_check"
  | "books_row"
  | "screen_art"
  | "globe_map"
  | "leaf_monstera"
  | "stone_slate"
  | "terracotta"
  | "metal_steel"
  | "brass"
  | "coffee_red"
  | "water_cyan"
  | "paper_hanji"
  | "neon_face"
  | "yoga_teal"
  | "lamp_shade"
  | "crystal_facet";

const ROOM_THEMES: Record<RoomThemeId, ThemeVisualSpec> = {
  theme_study: {
    id: "theme_study",
    floorKind: "planks_oak",
    wallKind: "study_wainscot",
    windowStyle: "study_wood",
    windowColor: "#5c3b23",
    trimColor: "#754c2e",
    baseSlabColor: "#402819",
    backdropTint: "#1a1518",
    skyTint: "#ffe3ba",
  },
  theme_gym: {
    id: "theme_gym",
    floorKind: "gym_maple",
    wallKind: "gym_panel",
    windowStyle: "gym_steel",
    windowColor: "#37424d",
    trimColor: "#4a9366",
    baseSlabColor: "#263038",
    backdropTint: "#101a1c",
    skyTint: "#d2f5e3",
  },
  theme_observatory: {
    id: "theme_observatory",
    floorKind: "star_tiles",
    wallKind: "observatory_navy",
    windowStyle: "observatory_brass",
    windowColor: "#b89242",
    trimColor: "#2e3c66",
    baseSlabColor: "#141a30",
    backdropTint: "#0b1024",
    skyTint: "#89a8f5",
  },
  theme_rooftop: {
    id: "theme_rooftop",
    floorKind: "terrace_deck",
    wallKind: "rooftop_brick",
    windowStyle: "rooftop_teal",
    windowColor: "#487e80",
    trimColor: "#5f9ea0",
    baseSlabColor: "#363b40",
    backdropTint: "#101922",
    skyTint: "#b2e6e8",
  },
  theme_teahouse: {
    id: "theme_teahouse",
    floorKind: "tatami",
    wallKind: "teahouse_shoji",
    windowStyle: "teahouse_lattice",
    windowColor: "#593a24",
    trimColor: "#6e4b30",
    baseSlabColor: "#342419",
    backdropTint: "#171312",
    skyTint: "#f5dec0",
  },
  theme_cozy_loft: {
    id: "theme_cozy_loft",
    floorKind: "loft_birch",
    wallKind: "loft_brick",
    windowStyle: "loft_iron",
    windowColor: "#463d36",
    trimColor: "#8d7b68",
    baseSlabColor: "#3b322b",
    backdropTint: "#161419",
    skyTint: "#f5d8c8",
  },
};

export function resolveThemeSpec(themeId: string): ThemeVisualSpec {
  if (themeId in ROOM_THEMES) {
    return ROOM_THEMES[themeId as RoomThemeId];
  }
  return ROOM_THEMES.theme_cozy_loft;
}

/**
 * Applies strict nearest-neighbor pixel filtering and sRGB color space to any Three.js texture.
 */
export function configurePixelTexture<T extends THREE.Texture>(
  texture: T,
  repeatX = 1,
  repeatY = 1
): T {
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (repeatX !== 1 || repeatY !== 1) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
  } else {
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
  }
  texture.needsUpdate = true;
  return texture;
}

function createPixelCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
}

function drawWoodPlanks(
  ctx: CanvasRenderingContext2D,
  base: string,
  light: string,
  shadow: string,
  seam: string
): void {
  px(ctx, 0, 0, 16, 16, base);
  for (let row = 0; row < 4; row++) {
    const y = row * 4;
    px(ctx, 0, y + 3, 16, 1, seam);
    px(ctx, 0, y, 16, 1, light);
    const joinX = (row * 6 + 3) % 16;
    px(ctx, joinX, y, 1, 4, seam);
    px(ctx, (joinX + 5) % 16, y + 1, 3, 1, shadow);
    px(ctx, (joinX + 10) % 16, y + 2, 2, 1, light);
  }
}

function drawFloorPattern(
  ctx: CanvasRenderingContext2D,
  kind: ThemeVisualSpec["floorKind"]
): void {
  switch (kind) {
    case "planks_oak":
      drawWoodPlanks(ctx, "#9e6b43", "#b57f54", "#855733", "#5e3a20");
      break;
    case "gym_maple":
      drawWoodPlanks(ctx, "#cfa878", "#dfb98a", "#ba9262", "#8e6c45");
      // Subtle athletic border accent pixel ticks
      px(ctx, 0, 0, 16, 1, "#5da978");
      break;
    case "star_tiles":
      px(ctx, 0, 0, 16, 16, "#252f4d");
      px(ctx, 1, 1, 14, 14, "#2c385c");
      px(ctx, 0, 0, 16, 1, "#1b2238");
      px(ctx, 0, 0, 1, 16, "#1b2238");
      // Gold corner & center star inlay
      px(ctx, 7, 7, 2, 2, "#d9b45a");
      px(ctx, 7, 5, 1, 1, "#8ea7e6");
      px(ctx, 8, 10, 1, 1, "#8ea7e6");
      px(ctx, 5, 8, 1, 1, "#8ea7e6");
      px(ctx, 10, 7, 1, 1, "#8ea7e6");
      break;
    case "terrace_deck":
      px(ctx, 0, 0, 16, 16, "#65747d");
      px(ctx, 0, 0, 8, 8, "#72828c");
      px(ctx, 8, 8, 8, 8, "#72828c");
      px(ctx, 0, 7, 16, 1, "#48545c");
      px(ctx, 7, 0, 1, 16, "#48545c");
      px(ctx, 2, 2, 2, 1, "#899aa4");
      px(ctx, 10, 10, 2, 1, "#899aa4");
      break;
    case "tatami":
      px(ctx, 0, 0, 16, 16, "#b8ad7e");
      for (let y = 0; y < 16; y += 2) {
        px(ctx, 0, y, 16, 1, "#a69b6c");
      }
      for (let x = 0; x < 16; x += 4) {
        px(ctx, x, 1, 2, 1, "#c4ba8b");
      }
      // Brocade border
      px(ctx, 0, 0, 16, 2, "#394834");
      px(ctx, 0, 14, 16, 2, "#394834");
      px(ctx, 3, 0, 1, 1, "#c7a354");
      px(ctx, 11, 15, 1, 1, "#c7a354");
      break;
    case "loft_birch":
      drawWoodPlanks(ctx, "#b8916d", "#cca581", "#a37b58", "#78583c");
      break;
  }
}

function drawWallPattern(
  ctx: CanvasRenderingContext2D,
  kind: ThemeVisualSpec["wallKind"]
): void {
  switch (kind) {
    case "study_wainscot":
      px(ctx, 0, 0, 32, 32, "#dfd1ba");
      for (let x = 0; x < 32; x += 4) {
        px(ctx, x, 0, 1, 20, "#d4c3a7");
      }
      px(ctx, 0, 20, 32, 2, "#754c2e");
      px(ctx, 0, 22, 32, 10, "#8f5e3b");
      for (let x = 2; x < 32; x += 8) {
        px(ctx, x, 24, 5, 6, "#754c2e");
        px(ctx, x + 1, 25, 3, 4, "#9d6b46");
      }
      break;
    case "gym_panel":
      px(ctx, 0, 0, 32, 32, "#cfd8dc");
      px(ctx, 0, 0, 32, 2, "#b5c2c8");
      for (let x = 0; x < 32; x += 8) {
        px(ctx, x, 0, 1, 32, "#b8c6cc");
      }
      px(ctx, 0, 21, 32, 3, "#4a9366");
      px(ctx, 0, 22, 32, 1, "#62b581");
      px(ctx, 0, 24, 32, 8, "#aebcc2");
      break;
    case "observatory_navy":
      px(ctx, 0, 0, 32, 32, "#1c2544");
      for (let x = 0; x < 32; x += 8) {
        px(ctx, x, 0, 1, 32, "#161d38");
      }
      px(ctx, 0, 21, 32, 1, "#c7a14a");
      px(ctx, 0, 22, 32, 10, "#243059");
      px(ctx, 6, 6, 1, 1, "#e8cd78");
      px(ctx, 19, 10, 1, 1, "#89a8f5");
      px(ctx, 27, 5, 1, 1, "#e8cd78");
      break;
    case "rooftop_brick":
      px(ctx, 0, 0, 32, 32, "#874b40");
      for (let y = 0; y < 32; y += 4) {
        px(ctx, 0, y + 3, 32, 1, "#5c3029");
        const offset = (y / 4) % 2 === 0 ? 0 : 4;
        for (let x = offset; x < 32; x += 8) {
          px(ctx, x, y, 1, 3, "#5c3029");
          px(ctx, x + 2, y + 1, 3, 1, "#9e5c50");
        }
      }
      px(ctx, 0, 0, 32, 2, "#5f9ea0");
      break;
    case "teahouse_shoji":
      px(ctx, 0, 0, 32, 32, "#ebe1ca");
      for (let x = 0; x < 32; x += 8) {
        px(ctx, x, 0, 1, 23, "#6e4b30");
      }
      for (let y = 0; y < 23; y += 7) {
        px(ctx, 0, y, 32, 1, "#6e4b30");
      }
      px(ctx, 0, 23, 32, 9, "#593a24");
      px(ctx, 0, 24, 32, 1, "#7a5336");
      break;
    case "loft_brick":
      px(ctx, 0, 0, 32, 32, "#cfc2b2");
      px(ctx, 0, 20, 32, 1, "#8d7b68");
      px(ctx, 0, 21, 32, 11, "#a6927d");
      for (let y = 21; y < 32; y += 4) {
        px(ctx, 0, y + 3, 32, 1, "#7d6b59");
        const offset = (y % 8 === 1) ? 0 : 4;
        for (let x = offset; x < 32; x += 8) {
          px(ctx, x, y, 1, 3, "#7d6b59");
        }
      }
      break;
  }
}

function drawMaterialPattern(
  ctx: CanvasRenderingContext2D,
  kind: FurnitureTexKind
): void {
  switch (kind) {
    case "wood_oak":
      drawWoodPlanks(ctx, "#9e6b43", "#b37c4d", "#845532", "#694124");
      break;
    case "wood_dark":
      drawWoodPlanks(ctx, "#66432b", "#7a5136", "#543521", "#3e2616");
      break;
    case "wood_birch":
      drawWoodPlanks(ctx, "#cfa77e", "#dfb992", "#b89068", "#946f4c");
      break;
    case "wood_cedar":
      drawWoodPlanks(ctx, "#7d4f32", "#915d3d", "#663e25", "#4c2c19");
      break;
    case "fabric_blue":
      px(ctx, 0, 0, 16, 16, "#7b8fa8");
      for (let y = 0; y < 16; y += 2) {
        for (let x = (y / 2) % 2; x < 16; x += 2) {
          px(ctx, x, y, 1, 1, "#8fa4bf");
        }
      }
      break;
    case "fabric_cream":
      px(ctx, 0, 0, 16, 16, "#ece5d5");
      for (let y = 0; y < 16; y += 2) {
        px(ctx, 0, y, 16, 1, "#dfd6c2");
      }
      break;
    case "fabric_rose":
      px(ctx, 0, 0, 16, 16, "#d47d8c");
      for (let y = 0; y < 16; y += 2) {
        for (let x = (y / 2) % 2; x < 16; x += 2) {
          px(ctx, x, y, 1, 1, "#e395a2");
        }
      }
      // Tiny embroidered star in center
      px(ctx, 7, 6, 2, 4, "#f7e3a1");
      px(ctx, 6, 7, 4, 2, "#f7e3a1");
      break;
    case "fabric_camp":
      px(ctx, 0, 0, 16, 16, "#c78f4a");
      px(ctx, 0, 3, 16, 2, "#d9a562");
      px(ctx, 0, 11, 16, 2, "#b37b39");
      break;
    case "rug_check":
      px(ctx, 0, 0, 16, 16, "#c96f53");
      px(ctx, 2, 2, 12, 12, "#d98266");
      for (let y = 3; y < 13; y += 2) {
        for (let x = 3; x < 13; x += 2) {
          if (((x + y) / 2) % 2 === 0) {
            px(ctx, x, y, 2, 2, "#ecd7b7");
          }
        }
      }
      px(ctx, 0, 0, 16, 1, "#994c35");
      px(ctx, 0, 15, 16, 1, "#994c35");
      break;
    case "books_row":
      px(ctx, 0, 0, 16, 16, "#3b281c");
      px(ctx, 1, 2, 3, 13, "#c9584b");
      px(ctx, 4, 3, 2, 12, "#5882a6");
      px(ctx, 6, 1, 3, 14, "#5d9c6b");
      px(ctx, 9, 4, 3, 11, "#d9a74a");
      px(ctx, 12, 2, 3, 13, "#7f689e");
      // Book label stripes
      px(ctx, 2, 5, 1, 3, "#f2e7cf");
      px(ctx, 7, 4, 1, 2, "#f2e7cf");
      px(ctx, 13, 6, 1, 3, "#f2e7cf");
      break;
    case "screen_art":
      px(ctx, 0, 0, 16, 16, "#dfd3b8");
      // Soft mountain ink silhouettes + plum blossom dots
      px(ctx, 2, 11, 5, 4, "#8a8576");
      px(ctx, 7, 9, 7, 6, "#757063");
      px(ctx, 3, 10, 3, 1, "#9e9887");
      px(ctx, 9, 8, 3, 1, "#8a8576");
      // Branch & blossoms
      px(ctx, 1, 4, 7, 1, "#593e2e");
      px(ctx, 5, 3, 1, 1, "#d97b89");
      px(ctx, 8, 4, 1, 1, "#e69ca8");
      px(ctx, 3, 5, 1, 1, "#d97b89");
      break;
    case "globe_map":
      px(ctx, 0, 0, 16, 16, "#467599");
      px(ctx, 2, 3, 4, 5, "#6aa368");
      px(ctx, 3, 8, 3, 4, "#5d945b");
      px(ctx, 9, 4, 5, 4, "#77b074");
      px(ctx, 11, 9, 3, 3, "#6aa368");
      px(ctx, 0, 0, 16, 1, "#d7e8f5");
      px(ctx, 0, 15, 16, 1, "#d7e8f5");
      break;
    case "leaf_monstera":
      px(ctx, 0, 0, 16, 16, "#417a49");
      px(ctx, 1, 1, 14, 14, "#4e8f58");
      px(ctx, 7, 1, 2, 14, "#6cb376");
      px(ctx, 2, 4, 4, 1, "#2f5c36");
      px(ctx, 10, 5, 4, 1, "#2f5c36");
      px(ctx, 2, 9, 4, 1, "#2f5c36");
      px(ctx, 10, 10, 4, 1, "#2f5c36");
      break;
    case "stone_slate":
      px(ctx, 0, 0, 16, 16, "#55606e");
      px(ctx, 2, 2, 5, 4, "#626f7f");
      px(ctx, 9, 8, 5, 5, "#4a5461");
      break;
    case "terracotta":
      px(ctx, 0, 0, 16, 16, "#b86342");
      px(ctx, 0, 0, 16, 3, "#cc7452");
      px(ctx, 0, 3, 16, 1, "#964c30");
      break;
    case "metal_steel":
      px(ctx, 0, 0, 16, 16, "#8894a0");
      px(ctx, 1, 1, 14, 2, "#a5b2bf");
      px(ctx, 1, 13, 14, 2, "#6c7782");
      break;
    case "brass":
      px(ctx, 0, 0, 16, 16, "#cfa246");
      px(ctx, 1, 1, 14, 2, "#e8c26b");
      px(ctx, 1, 13, 14, 2, "#9e772b");
      break;
    case "coffee_red":
      px(ctx, 0, 0, 16, 16, "#c95348");
      px(ctx, 1, 1, 14, 2, "#e06c60");
      px(ctx, 4, 6, 8, 4, "#d9dfe6");
      px(ctx, 6, 7, 4, 2, "#353d47");
      break;
    case "water_cyan":
      px(ctx, 0, 0, 16, 16, "#68b5d6");
      px(ctx, 2, 2, 3, 10, "#97d5f0");
      px(ctx, 6, 10, 7, 2, "#5199b8");
      break;
    case "paper_hanji":
      px(ctx, 0, 0, 16, 16, "#f2e5c2");
      px(ctx, 0, 0, 16, 1, "#d1b379");
      px(ctx, 0, 15, 16, 1, "#d1b379");
      px(ctx, 3, 5, 10, 1, "#e8d5a7");
      px(ctx, 3, 10, 10, 1, "#e8d5a7");
      break;
    case "neon_face":
      px(ctx, 0, 0, 16, 16, "#151c29");
      px(ctx, 1, 1, 14, 14, "#1b2436");
      // Teal lightning / star pixel sign
      px(ctx, 7, 2, 2, 12, "#62d2c8");
      px(ctx, 3, 7, 10, 2, "#62d2c8");
      px(ctx, 5, 5, 6, 6, "#8af2e8");
      px(ctx, 6, 6, 4, 4, "#e6fffc");
      break;
    case "yoga_teal":
      px(ctx, 0, 0, 16, 16, "#4ca393");
      px(ctx, 1, 1, 14, 1, "#62bdac");
      px(ctx, 1, 14, 14, 1, "#3b8779");
      px(ctx, 3, 6, 10, 1, "#5bb5a4");
      break;
    case "lamp_shade":
      px(ctx, 0, 0, 16, 16, "#f3cf7a");
      for (let x = 0; x < 16; x += 3) {
        px(ctx, x, 0, 1, 16, "#dba94d");
      }
      px(ctx, 0, 14, 16, 2, "#c78e34");
      break;
    case "crystal_facet":
      px(ctx, 0, 0, 16, 16, "#6788db");
      px(ctx, 2, 2, 5, 5, "#9bb8ff");
      px(ctx, 4, 4, 2, 2, "#dce8ff");
      px(ctx, 9, 9, 5, 5, "#4c69b5");
      break;
  }
}

export class TextureRegistry {
  private cache = new Map<string, THREE.CanvasTexture>();

  getFloorTexture(themeId: string): THREE.CanvasTexture {
    const spec = resolveThemeSpec(themeId);
    const key = `floor:${spec.floorKind}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(16, 16);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      drawFloorPattern(ctx, spec.floorKind);
    }
    const repeat = spec.floorKind === "tatami" || spec.floorKind === "star_tiles" ? 4 : 8;
    const texture = configurePixelTexture(new THREE.CanvasTexture(canvas), repeat, repeat);
    this.cache.set(key, texture);
    return texture;
  }

  getHubFloorTexture(): THREE.CanvasTexture {
    const key = "floor:hub_mosaic";
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(32, 32);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      px(ctx, 0, 0, 32, 32, "#1f283d");
      for (let y = 0; y < 32; y += 8) {
        for (let x = 0; x < 32; x += 8) {
          const alt = ((x + y) / 8) % 2 === 0;
          px(ctx, x, y, 7, 7, alt ? "#26314a" : "#222c42");
          px(ctx, x + 1, y + 1, 2, 1, "#314061");
        }
      }
      // Subtle moss-teal & gold terrarium speck
      px(ctx, 15, 15, 2, 2, "#59b8a8");
      px(ctx, 7, 23, 1, 1, "#d9b45a");
    }
    const texture = configurePixelTexture(new THREE.CanvasTexture(canvas), 6, 6);
    this.cache.set(key, texture);
    return texture;
  }

  getWallTexture(themeId: string): THREE.CanvasTexture {
    const spec = resolveThemeSpec(themeId);
    const key = `wall:${spec.wallKind}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(32, 32);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      drawWallPattern(ctx, spec.wallKind);
    }
    const texture = configurePixelTexture(new THREE.CanvasTexture(canvas), 4, 1);
    this.cache.set(key, texture);
    return texture;
  }

  getMaterialTexture(kind: FurnitureTexKind): THREE.CanvasTexture {
    const key = `mat:${kind}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(16, 16);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      drawMaterialPattern(ctx, kind);
    }
    const texture = configurePixelTexture(new THREE.CanvasTexture(canvas));
    this.cache.set(key, texture);
    return texture;
  }

  getPetShadowTexture(): THREE.CanvasTexture {
    const key = "misc:pet_shadow";
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(16, 16);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, 16, 16);
      // Stepped pixel oval shadow
      px(ctx, 4, 4, 8, 8, "rgba(10, 14, 24, 0.85)");
      px(ctx, 2, 6, 12, 4, "rgba(10, 14, 24, 0.85)");
      px(ctx, 3, 5, 10, 6, "rgba(10, 14, 24, 0.85)");
    }
    const texture = configurePixelTexture(new THREE.CanvasTexture(canvas));
    this.cache.set(key, texture);
    return texture;
  }

  getSkyWindowTexture(): THREE.CanvasTexture {
    const key = "window:sky";
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(64, 48);
    const texture = configurePixelTexture(new THREE.CanvasTexture(canvas));
    this.cache.set(key, texture);
    return texture;
  }

  getLightShaftTexture(): THREE.CanvasTexture {
    const key = "fx:light_shaft";
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(32, 64);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.72)");
      grad.addColorStop(0.55, "rgba(255, 255, 255, 0.28)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0.0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 64);
      // Soft side feathering
      ctx.globalCompositeOperation = "destination-in";
      const hGrad = ctx.createLinearGradient(0, 0, 32, 0);
      hGrad.addColorStop(0, "rgba(255,255,255,0)");
      hGrad.addColorStop(0.18, "rgba(255,255,255,1)");
      hGrad.addColorStop(0.82, "rgba(255,255,255,1)");
      hGrad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, 0, 32, 64);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.cache.set(key, texture);
    return texture;
  }

  getLightPoolTexture(): THREE.CanvasTexture {
    const key = "fx:light_pool";
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(32, 32);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createRadialGradient(16, 16, 2, 16, 16, 16);
      grad.addColorStop(0, "rgba(255, 255, 255, 0.65)");
      grad.addColorStop(0.6, "rgba(255, 255, 255, 0.22)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    this.cache.set(key, texture);
    return texture;
  }

  getAmbientParticleTexture(): THREE.CanvasTexture {
    const key = "fx:ambient_particle";
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = createPixelCanvas(4, 4);
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, 4, 4);
      ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
      ctx.fillRect(1, 0, 2, 4);
      ctx.fillRect(0, 1, 4, 2);
      ctx.fillStyle = "rgba(255, 255, 255, 1)";
      ctx.fillRect(1, 1, 2, 2);
    }
    const texture = configurePixelTexture(new THREE.CanvasTexture(canvas));
    this.cache.set(key, texture);
    return texture;
  }

  updateSkyWindowTexture(
    texture: THREE.CanvasTexture,
    period: TimePeriod,
    themeId: string
  ): void {
    const canvas = texture.image as HTMLCanvasElement;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const w = canvas.width;
    const h = canvas.height;

    const drawCloud = (x: number, y: number, bw: number, topCol: string, baseCol: string) => {
      px(ctx, x, y + 2, bw, 3, baseCol);
      px(ctx, x + 2, y, bw - 4, 3, topCol);
      px(ctx, x + 4, y - 1, Math.max(2, bw - 8), 1, topCol);
    };

    if (period === "morning") {
      px(ctx, 0, 0, w, 12, "#6faee8");
      px(ctx, 0, 12, w, 12, "#95caf5");
      px(ctx, 0, 24, w, 12, "#c8e0f2");
      px(ctx, 0, 36, w, 12, "#f7cfa1");
      // Rising sun with soft pixel halo
      px(ctx, 43, 21, 10, 10, "#ffd475");
      px(ctx, 45, 23, 6, 6, "#fff0ad");
      px(ctx, 46, 24, 4, 4, "#fffbe0");
      drawCloud(6, 11, 16, "#fff7ed", "#f0d4c2");
      drawCloud(25, 18, 12, "#fffbf5", "#f2dcc7");
    } else if (period === "day") {
      px(ctx, 0, 0, w, 14, "#479ae3");
      px(ctx, 0, 14, w, 14, "#66b5f2");
      px(ctx, 0, 28, w, 12, "#8fd0f7");
      px(ctx, 0, 40, w, 8, "#bde3fa");
      // Radiant high sun
      px(ctx, 43, 5, 8, 8, "#ffe885");
      px(ctx, 45, 7, 4, 4, "#fff8cf");
      drawCloud(5, 10, 18, "#ffffff", "#d7ecfa");
      drawCloud(30, 22, 16, "#ffffff", "#dcedfa");
      drawCloud(15, 31, 12, "#f7fcff", "#d4eaf7");
    } else if (period === "sunset") {
      px(ctx, 0, 0, w, 10, "#3b3a70");
      px(ctx, 0, 10, w, 10, "#7a4475");
      px(ctx, 0, 20, w, 10, "#c75866");
      px(ctx, 0, 30, w, 10, "#eb8959");
      px(ctx, 0, 40, w, 8, "#f7be6d");
      // Setting sun dipping on horizon
      px(ctx, 26, 30, 12, 8, "#ffd06b");
      px(ctx, 28, 28, 8, 10, "#ffea99");
      drawCloud(6, 16, 15, "#f59d7d", "#b55d6d");
      drawCloud(42, 13, 15, "#f29472", "#9e516b");
    } else {
      // Night
      px(ctx, 0, 0, w, 16, "#080e24");
      px(ctx, 0, 16, w, 16, "#0f1938");
      px(ctx, 0, 32, w, 16, "#182652");
      // Crescent moon with soft aura
      px(ctx, 44, 7, 10, 10, "#f7eab0");
      px(ctx, 48, 7, 6, 6, "#080e24");
      const stars: [number, number, string][] = [
        [7, 6, "#ffffff"],
        [15, 14, "#c2d8ff"],
        [28, 8, "#ffe8a3"],
        [12, 26, "#ffffff"],
        [33, 21, "#c2d8ff"],
        [56, 26, "#ffe8a3"],
        [22, 12, "#ffffff"],
        [39, 12, "#fff5cc"],
        [5, 34, "#c2d8ff"],
      ];
      for (const [sx, sy, col] of stars) {
        px(ctx, sx, sy, 1, 1, col);
      }
      if (themeId === "theme_observatory") {
        px(ctx, 18, 9, 2, 2, "#89a8f5");
        px(ctx, 23, 7, 2, 2, "#ffe8a3");
        px(ctx, 29, 11, 2, 2, "#89a8f5");
      }
    }

    // Distant silhouette layer matching theme atmosphere
    if (themeId === "theme_rooftop") {
      const bCol1 = period === "night" ? "#0c1221" : "#3a4554";
      const bCol2 = period === "night" ? "#090e1a" : "#2d3745";
      px(ctx, 0, 38, 11, 10, bCol1);
      px(ctx, 12, 34, 10, 14, bCol2);
      px(ctx, 24, 40, 14, 8, bCol1);
      px(ctx, 40, 35, 12, 13, bCol2);
      px(ctx, 53, 39, 11, 9, bCol1);
      if (period === "night" || period === "sunset") {
        px(ctx, 4, 41, 2, 2, "#f2cf72");
        px(ctx, 16, 38, 2, 2, "#62d2c8");
        px(ctx, 45, 39, 2, 2, "#f2cf72");
        px(ctx, 56, 42, 2, 2, "#f2cf72");
      }
    } else if (themeId === "theme_teahouse") {
      const hill = period === "night" ? "#111b2e" : period === "sunset" ? "#63384d" : "#4b6966";
      px(ctx, 0, 41, 28, 7, hill);
      px(ctx, 32, 42, 32, 6, hill);
      px(ctx, 10, 39, 12, 3, hill);
      px(ctx, 44, 40, 12, 3, hill);
    } else {
      const ridge =
        period === "night"
          ? "#0d1630"
          : period === "sunset"
            ? "#5c334a"
            : "#5c7a8c";
      px(ctx, 0, 43, w, h - 43, ridge);
      px(ctx, 8, 41, 10, 2, ridge);
      px(ctx, 42, 40, 12, 3, ridge);
    }

    texture.needsUpdate = true;
  }

  dispose(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
  }
}
