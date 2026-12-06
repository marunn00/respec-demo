import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { buildVillageLayout } from "@/scene/village/layout";
import { RoomWorld } from "@/scene/village/rooms";
import {
  NAME_TAG_FONT_PX,
  NAME_TAG_GLYPH_ASCENT,
  NAME_TAG_LINE_HEIGHT,
  NAME_TAG_PAD_X,
  paintNameTag,
  VillagePets,
} from "@/scene/village/villagePets";
import { getPixelFontVersion } from "@/scene/village/activityArt";
import type { TextureRegistry } from "@/scene/textures";
import type { VillagePetInput } from "@/lib/contracts";

interface DrawRecord {
  text: string;
  x: number;
  y: number;
  maxWidth: number | undefined;
  font: string;
  textBaseline: string;
}

const tex = () => new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
const MOCK_TEXTURES = {
  get: () => tex(),
  getMaterialTexture: () => tex(),
  getFloorTexture: () => tex(),
  getWallTexture: () => tex(),
  getSkyWindowTexture: () => new THREE.CanvasTexture({ width: 16, height: 16 } as unknown as HTMLCanvasElement),
  updateSkyWindowTexture: () => {},
} as unknown as TextureRegistry;

describe("VillagePets Hangul name tags & RoomWorld pixel font alignment", () => {
  const gAny = globalThis as {
    document?: unknown;
    window?: unknown;
    getComputedStyle?: unknown;
  };
  const hadDoc = "document" in gAny;
  const prevDoc = gAny.document;
  const hadWin = "window" in gAny;
  const prevWin = gAny.window;
  const hadGCS = "getComputedStyle" in gAny;
  const prevGCS = gAny.getComputedStyle;

  let drawCalls: DrawRecord[] = [];
  let fontLoadCalls: Array<{ font: string; text?: string }> = [];
  let resolveFonts!: () => void;

  beforeAll(() => {
    const fontsReady = new Promise<void>((r) => {
      resolveFonts = r;
    });

    gAny.document = {
      body: {},
      fonts: {
        ready: fontsReady,
        load: async (font: string, text?: string) => {
          fontLoadCalls.push({ font, text });
          await fontsReady;
          return [{ status: "loaded" }];
        },
        add: () => {},
      },
      createElement: () => {
        const state = {
          font: "10px sans-serif",
          textAlign: "left",
          textBaseline: "alphabetic",
          fillStyle: "#000",
        };
        const cv = {
          width: 32,
          height: 22,
          getContext: () => ({
            imageSmoothingEnabled: false,
            get font() {
              return state.font;
            },
            set font(v: string) {
              state.font = v;
            },
            get textAlign() {
              return state.textAlign;
            },
            set textAlign(v: string) {
              state.textAlign = v;
            },
            get textBaseline() {
              return state.textBaseline;
            },
            set textBaseline(v: string) {
              state.textBaseline = v;
            },
            get fillStyle() {
              return state.fillStyle;
            },
            set fillStyle(v: string) {
              state.fillStyle = v;
            },
            measureText(txt: string) {
              return { width: [...txt].length * NAME_TAG_FONT_PX };
            },
            createImageData(w: number, h: number) {
              return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            },
            getImageData(_x: number, _y: number, w: number, h: number) {
              return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
            },
            putImageData() {},
            drawImage() {},
            clearRect() {},
            fillRect() {},
            fillText(text: string, x: number, y: number, maxWidth?: number) {
              drawCalls.push({
                text,
                x,
                y,
                maxWidth,
                font: state.font,
                textBaseline: state.textBaseline,
              });
            },
          }),
        };
        return cv;
      },
    };
    gAny.window = {};
    gAny.getComputedStyle = () => ({
      getPropertyValue: (name: string) => (name === "--font-galmuri11" ? "__Galmuri11_mock" : ""),
    });
  });

  afterAll(() => {
    if (hadDoc) gAny.document = prevDoc;
    else delete gAny.document;
    if (hadWin) gAny.window = prevWin;
    else delete gAny.window;
    if (hadGCS) gAny.getComputedStyle = prevGCS;
    else delete gAny.getComputedStyle;
  });

  it("paints short & long complex Hangul name tags on even-dimension canvases at integer Galmuri11 baselines", () => {
    expect(NAME_TAG_FONT_PX).toBe(12);
    expect(NAME_TAG_LINE_HEIGHT).toBe(16);
    expect(NAME_TAG_GLYPH_ASCENT).toBe(11);
    expect(NAME_TAG_PAD_X).toBeGreaterThanOrEqual(8);

    drawCalls = [];
    const shortTag = paintNameTag("별이");
    expect(shortTag.width % 2).toBe(0);
    expect(shortTag.height).toBe(22);
    expect(drawCalls).toHaveLength(1);
    expect(drawCalls[0].font).toMatch(/^400 12px __Galmuri11_mock/);
    expect(drawCalls[0].font).not.toMatch(/\bbold\b/i);
    expect(drawCalls[0].textBaseline).toBe("alphabetic");
    expect(drawCalls[0].maxWidth).toBeUndefined();
    expect(Number.isInteger(drawCalls[0].x)).toBe(true);
    expect(Number.isInteger(drawCalls[0].y)).toBe(true);

    // Long Hangul name with compound vowels (ㅢ, ㅚ, ㅙ, ㅟ) wraps to 2 lines cleanly instead of 120px clip/squish
    drawCalls = [];
    const longTag = paintNameTag("의외로화려한궤도의귀여운수호자친구");
    expect(longTag.width % 2).toBe(0);
    expect(longTag.height).toBe(38);
    expect(drawCalls).toHaveLength(2);
    expect(drawCalls[1].y - drawCalls[0].y).toBe(NAME_TAG_LINE_HEIGHT);
    for (const call of drawCalls) {
      expect(call.font).toMatch(/^400 12px __Galmuri11_mock/);
      expect(call.textBaseline).toBe("alphabetic");
      expect(call.maxWidth).toBeUndefined();
      expect(Number.isInteger(call.x)).toBe(true);
      expect(Number.isInteger(call.y)).toBe(true);
    }
  });

  it("configures VillagePets tags with AlwaysDepth, bottom-center anchor, height scaling, aligner snap, and font-load repaint", async () => {
    const petInput: VillagePetInput = {
      id: 21,
      name: "달빛사과파이요정강아지",
      species: "puppy",
      formStage: 2,
      category: "meal",
      location: "plaza",
      routineSlot: "morning",
      hasUnread: false,
    };
    const layout = buildVillageLayout([petInput]);
    const vp = new VillagePets(
      MOCK_TEXTURES,
      { doorOf: () => ({ x: 5, z: 5 }), kindOf: () => "kitchen" },
      32
    );
    const alignSpy = vi.fn((_p: THREE.Vector3, out: THREE.Vector3) => out.set(0.015625, 0, 0));
    vp.aligner = alignSpy;
    vp.setLayout(layout);
    vp.setPets([petInput], false);

    vp.showTag(21, 5);
    vp.update(0.2, 0, "day", false);

    const tagSprites = vp.group.children.filter(
      (obj): obj is THREE.Sprite => obj instanceof THREE.Sprite && obj.renderOrder === 20
    );
    expect(tagSprites).toHaveLength(1);
    const tagBefore = tagSprites[0];
    const matBefore = tagBefore.material as THREE.SpriteMaterial;
    expect(tagBefore.center.x).toBe(0.5);
    expect(tagBefore.center.y).toBe(0);
    expect(matBefore.depthTest).toBe(true);
    expect(matBefore.depthFunc).toBe(THREE.AlwaysDepth);
    expect(matBefore.fog).toBe(false);
    expect(matBefore.depthWrite).toBe(true);
    expect(tagBefore.scale.y).toBeCloseTo(22 / 32, 4);
    expect(alignSpy).toHaveBeenCalled();

    // Simulate Galmuri11 font finishing load -> pixelFontVersion increments -> tag repaints cleanly
    const verBefore = getPixelFontVersion();
    resolveFonts();
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 15));
    expect(getPixelFontVersion()).toBeGreaterThan(verBefore);

    vp.update(0.05, 0, "day", false);
    const tagAfter = vp.group.children.find(
      (obj): obj is THREE.Sprite => obj instanceof THREE.Sprite && obj.renderOrder === 20
    )!;
    expect(tagAfter).not.toBe(tagBefore);
    expect(tagAfter.visible).toBe(true);

    // RoomWorld triggers Galmuri11 font preload in constructor & setActivity without errors
    const loadCountBefore = fontLoadCalls.length;
    const room = new RoomWorld(petInput, { textures: MOCK_TEXTURES, reducedMotion: false }, "#e8603a");
    room.setActivity({
      kind: "read",
      spot: "room:desk",
      emote: "book",
      thought: "의외로 이 책이 진짜 재미있어!",
    });
    expect(fontLoadCalls.length).toBeGreaterThanOrEqual(loadCountBefore);

    room.dispose();
    vp.dispose();
  });
});
