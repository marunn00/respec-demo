/**
 * Assembles the island (terrain, nature, houses/props) into a THREE.Scene and drives
 * time-of-day lighting, sky, water palette and ambient life.
 */
import * as THREE from "three";
import type { LightingState } from "../clock";
import type { VillageLayout } from "./layout";
import { buildTerrain, type TerrainBuild } from "./terrain";
import { buildNature, type NatureBuild } from "./nature";
import { buildProps, type HouseDecorInput, type PlazaClashVisual, type PropsBuild } from "./houses";
import { createWorldUniforms, type WorldUniforms } from "./worldShader";
import type { Season } from "../../lib/contracts";
import type { SunState } from "./sunModel";
import type { WeatherMix } from "./weatherState";
import { PrecipLayer } from "./weatherFx";
import { AmbientLife } from "./ambientLife";

export interface Palette {
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  fog: THREE.Color;
  sun: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  waterDeep: THREE.Color;
  waterMid: THREE.Color;
  waterShallow: THREE.Color;
  foam: THREE.Color;
  glow: number;
  night: number;
  stars: number;
  cloud: number;
}

const C = (h: string) => new THREE.Color(h);

/** Hand-tuned looks per period; realtime lighting blends between them. */
const LOOKS: Record<LightingState["period"], Omit<Palette, "glow">> = {
  morning: {
    skyTop: C("#7fb4e6"),
    skyHorizon: C("#ffd9b8"),
    fog: C("#cfe0ea"),
    sun: C("#ffe2b8"),
    sunIntensity: 2.3,
    hemiSky: C("#d8e8ff"),
    hemiGround: C("#8a7a5a"),
    hemiIntensity: 1.55,
    waterDeep: C("#2f7fb2"),
    waterMid: C("#46a8cc"),
    waterShallow: C("#86d8d4"),
    foam: C("#f6fbff"),
    night: 0,
    stars: 0,
    cloud: 0.2,
  },
  day: {
    skyTop: C("#5aa8ec"),
    skyHorizon: C("#cfeaff"),
    fog: C("#bfe0f2"),
    sun: C("#fff5e2"),
    sunIntensity: 2.6,
    hemiSky: C("#e4f0ff"),
    hemiGround: C("#7d8a5a"),
    hemiIntensity: 1.7,
    waterDeep: C("#2a86bd"),
    waterMid: C("#3eb0d4"),
    waterShallow: C("#86e0d6"),
    foam: C("#ffffff"),
    night: 0,
    stars: 0,
    cloud: 0.24,
  },
  sunset: {
    skyTop: C("#5d5a9e"),
    skyHorizon: C("#ffa575"),
    fog: C("#e9a88f"),
    sun: C("#ffb27a"),
    sunIntensity: 2.0,
    hemiSky: C("#ffc6a8"),
    hemiGround: C("#5a4a5a"),
    hemiIntensity: 1.3,
    waterDeep: C("#3a5f9a"),
    waterMid: C("#6a7fb2"),
    waterShallow: C("#e2a596"),
    foam: C("#ffe6d6"),
    night: 0.25,
    stars: 0.1,
    cloud: 0.12,
  },
  night: {
    skyTop: C("#0b1330"),
    skyHorizon: C("#27386a"),
    fog: C("#1c2a52"),
    sun: C("#a9c0ff"),
    sunIntensity: 1.15,
    hemiSky: C("#7088d0"),
    hemiGround: C("#262a48"),
    hemiIntensity: 1.3,
    waterDeep: C("#102a52"),
    waterMid: C("#1b3d6e"),
    waterShallow: C("#2f5e88"),
    foam: C("#a9c4ee"),
    night: 1,
    stars: 1,
    cloud: 0,
  },
};

const ORDER: LightingState["period"][] = ["morning", "day", "sunset", "night"];

export function paletteFor(l: LightingState): Palette {
  const look = LOOKS[l.period];
  // Blend toward the next period's look near the boundary using windowGlow as a soft cue.
  const out: Palette = {
    skyTop: look.skyTop.clone(),
    skyHorizon: look.skyHorizon.clone(),
    fog: look.fog.clone(),
    sun: look.sun.clone(),
    sunIntensity: look.sunIntensity,
    hemiSky: look.hemiSky.clone(),
    hemiGround: look.hemiGround.clone(),
    hemiIntensity: look.hemiIntensity,
    waterDeep: look.waterDeep.clone(),
    waterMid: look.waterMid.clone(),
    waterShallow: look.waterShallow.clone(),
    foam: look.foam.clone(),
    glow: l.windowGlow,
    night: look.night,
    stars: look.stars,
    cloud: look.cloud,
  };
  void ORDER;
  return out;
}

function clonePalette(p: Omit<Palette, "glow">, glow: number): Palette {
  return {
    skyTop: p.skyTop.clone(),
    skyHorizon: p.skyHorizon.clone(),
    fog: p.fog.clone(),
    sun: p.sun.clone(),
    sunIntensity: p.sunIntensity,
    hemiSky: p.hemiSky.clone(),
    hemiGround: p.hemiGround.clone(),
    hemiIntensity: p.hemiIntensity,
    waterDeep: p.waterDeep.clone(),
    waterMid: p.waterMid.clone(),
    waterShallow: p.waterShallow.clone(),
    foam: p.foam.clone(),
    glow,
    night: p.night,
    stars: p.stars,
    cloud: p.cloud,
  };
}

const COLOR_KEYS = ["skyTop", "skyHorizon", "fog", "sun", "hemiSky", "hemiGround", "waterDeep", "waterMid", "waterShallow", "foam"] as const;

/** Desaturate + dim a colour (cloud cover, storms). */
function grey(c: THREE.Color, amount: number, dim: number): void {
  const l = c.r * 0.299 + c.g * 0.587 + c.b * 0.114;
  c.r += (l - c.r) * amount;
  c.g += (l - c.g) * amount;
  c.b += (l - c.b) * amount;
  c.multiplyScalar(dim);
}

/**
 * Continuous palette from the real sun and the weather:
 *  low morning sun → "morning" look rising into "day"; golden hours pull toward the warm
 *  "sunset" look (dawn more lightly than dusk); blue hour / twilight / night toward "night".
 *  Cloud cover flattens and desaturates, thunder darkens, fog thickens.
 */
export function paletteForSun(sun: SunState, w: WeatherMix): Palette {
  const e = sun.elevation;
  const s01 = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const p = clonePalette(sun.morning ? LOOKS.morning : LOOKS.day, sun.glow);
  if (sun.morning) lerpPalette(p, clonePalette(LOOKS.day, sun.glow), s01(6, 24, e));
  lerpPalette(p, clonePalette(LOOKS.sunset, sun.glow), sun.golden * (sun.morning ? 0.55 : 1) * (1 - sun.night));
  lerpPalette(p, clonePalette(LOOKS.night, sun.glow), sun.night);
  p.glow = sun.glow;
  // weather
  const c = Math.max(w.cloud, w.fog * 0.8);
  const storm = w.thunder;
  for (const k of COLOR_KEYS) grey(p[k], c * 0.5 + storm * 0.2, 1 - c * 0.18 - storm * 0.28);
  p.sunIntensity *= 1 - 0.62 * c - 0.2 * storm;
  p.hemiIntensity *= 1 + 0.12 * c - 0.15 * storm;
  p.cloud = Math.min(0.6, 0.12 + 0.45 * w.cloud) * (1 - sun.night);
  if (w.fog > 0.01) {
    const mist = new THREE.Color("#c8d0d8").multiplyScalar(0.35 + 0.65 * (1 - sun.night));
    p.fog.lerp(mist, w.fog * 0.85);
    p.skyHorizon.lerp(mist, w.fog * 0.7);
  }
  if (w.snow > 0.01) p.skyHorizon.lerp(new THREE.Color("#dfe6ee").multiplyScalar(1 - 0.6 * sun.night), w.snow * 0.4);
  // overcast: lanterns and windows come on earlier
  p.glow = Math.max(p.glow, Math.min(1, c * 0.45 + storm * 0.5));
  return p;
}

function lerpPalette(cur: Palette, target: Palette, k: number): void {
  const cols: (keyof Palette)[] = ["skyTop", "skyHorizon", "fog", "sun", "hemiSky", "hemiGround", "waterDeep", "waterMid", "waterShallow", "foam"];
  for (const c of cols) (cur[c] as THREE.Color).lerp(target[c] as THREE.Color, k);
  cur.sunIntensity += (target.sunIntensity - cur.sunIntensity) * k;
  cur.hemiIntensity += (target.hemiIntensity - cur.hemiIntensity) * k;
  cur.glow += (target.glow - cur.glow) * k;
  cur.night += (target.night - cur.night) * k;
  cur.stars += (target.stars - cur.stars) * k;
  cur.cloud += (target.cloud - cur.cloud) * k;
}

export class VillageWorld {
  readonly scene = new THREE.Scene();
  readonly uniforms: WorldUniforms = createWorldUniforms();
  readonly content = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  layout: VillageLayout | null = null;
  terrain: TerrainBuild | null = null;
  nature: NatureBuild | null = null;
  props: PropsBuild | null = null;
  ambient: AmbientLife | null = null;

  private season: Season = "spring";
  private festivalId: string | null = null;
  private windKmh = 8;
  private snowCover = 0;
  private thunder = 0;
  private houseDecor = new Map<number, HouseDecorInput>();
  private plazaClash: PlazaClashVisual | null = null;

  private sky: THREE.Mesh;
  private skyUniforms: { uTop: { value: THREE.Color }; uHorizon: { value: THREE.Color }; uStars: { value: number }; uTime: { value: number } };
  private current: Palette | null = null;
  private target: Palette | null = null;
  private sunDir = new THREE.Vector3(0.45, 1, 0.55).normalize();
  private targetSunDir = new THREE.Vector3(0.45, 1, 0.55).normalize();

  constructor() {
    this.scene.add(this.content);
    this.scene.fog = new THREE.Fog("#bfe0f2", 40, 95);
    this.skyUniforms = {
      uTop: { value: C("#5aa8ec") },
      uHorizon: { value: C("#cfeaff") },
      uStars: { value: 0 },
      uTime: this.uniforms.uTime,
    };
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon;
        uniform float uStars, uTime;
        varying vec3 vDir;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          float y = clamp(vDir.y, -0.2, 1.0);
          vec3 col = mix(uHorizon, uTop, smoothstep(-0.02, 0.55, y));
          if (uStars > 0.01) {
            vec2 cell = floor(vec2(atan(vDir.z, vDir.x) * 90.0, vDir.y * 90.0));
            float r = h(cell);
            float tw = 0.6 + 0.4 * sin(uTime * 2.0 + r * 40.0);
            col += step(0.985, r) * tw * uStars * smoothstep(0.02, 0.25, y) * vec3(0.9, 0.95, 1.0);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
        }
      `,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(150, 24, 12), skyMat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this.hemi = new THREE.HemisphereLight("#e4f0ff", "#7d8a5a", 1.7);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#fff5e2", 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -16;
    sc.right = 16;
    sc.top = 16;
    sc.bottom = -16;
    sc.near = 1;
    sc.far = 70;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 2;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.scene.add(this.rain.mesh, this.snow.mesh, this.splash.mesh);
  }

  build(layout: VillageLayout): void {
    this.clear();
    this.layout = layout;
    const empty = layout.lots.filter((l) => l.houseKind === "empty");
    this.terrain = buildTerrain(layout, this.uniforms, empty);
    this.props = buildProps(layout, this.uniforms);
    this.nature = buildNature(layout, this.uniforms, { veggies: this.props.veggies });
    this.ambient = new AmbientLife(layout);
    this.splash.setHeightMap(this.terrain.heightMap, layout.size);
    this.terrain.setSeason(this.season);
    this.nature.setSeason(this.season);
    this.props.setSeason(this.season, this.festivalId);
    for (const [petId, dec] of this.houseDecor) this.props.setHouseDecor(petId, dec, { animate: false });
    if (this.plazaClash) this.props.setPlazaClash(this.plazaClash);
    this.content.add(this.terrain.group, this.props.group, this.nature.group, this.ambient.group);
    if (this.current) this.applyPalette(this.current);
  }

  setHouseDecor(
    petId: number,
    decor: HouseDecorInput,
    opts?: {
      animate?: boolean;
      crossFade?: boolean;
      reducedMotion?: boolean;
      onLand?: (worldPos: THREE.Vector3, itemId: string) => void;
    }
  ): void {
    this.houseDecor.set(petId, {
      skinId: decor.skinId,
      yard: decor.yard?.map((y) => ({ ...y })),
    });
    this.props?.setHouseDecor(petId, decor, opts);
  }

  getHouseSkinId(petId: number): string {
    return this.houseDecor.get(petId)?.skinId ?? "skin_default";
  }

  setPlazaClash(state: PlazaClashVisual | null): void {
    this.plazaClash = state ? { ...state } : null;
    this.props?.setPlazaClash(this.plazaClash);
  }

  setSeason(s: { season: Season; solarTermKey: string; festivalId: string | null }): void {
    this.season = s.season;
    this.festivalId = s.festivalId;
    this.terrain?.setSeason(s.season);
    this.nature?.setSeason(s.season);
    this.props?.setSeason(s.season, s.festivalId);
    void s.solarTermKey;
  }

  clear(): void {
    this.splash.setHeightMap(null);
    this.terrain?.dispose();
    this.props?.dispose();
    this.nature?.dispose();
    this.ambient?.dispose();
    this.content.clear();
    this.terrain = this.props = this.nature = this.ambient = null;
  }

  /** weather particle layers (added to the scene, updated from the engine) */
  readonly rain = new PrecipLayer("rain");
  readonly snow = new PrecipLayer("snow");
  readonly splash = new PrecipLayer("splash");
  /** fog amount 0..1 (engine scales fog near/far with it) */
  fogAmount = 0;

  /** Continuous sun + weather (replaces setLighting's 4 fixed looks). */
  setSun(sun: SunState, weather: WeatherMix, instant: boolean): void {
    const pal = paletteForSun(sun, weather);
    this.target = pal;
    this.targetSunDir.set(sun.dir[0], sun.dir[1], sun.dir[2]).normalize();
    this.fogAmount = weather.fog;
    this.windKmh = weather.wind;
    this.snowCover = weather.snowCover;
    this.thunder = weather.thunder;
    if (!this.current || instant) {
      this.current = paletteForSun(sun, weather);
      this.sunDir.copy(this.targetSunDir);
    }
    const u = this.uniforms;
    u.uWet.value = weather.wet;
    u.uSnowCover.value = weather.snowCover;
    if (this.current) u.uSkyCol.value.copy(this.current.skyHorizon);
    u.uSnowLight.value = 0.45 + 0.55 * (1 - sun.night) * (1 - weather.cloud * 0.25);
    const wm = this.terrain?.waterMaterial;
    if (wm) {
      wm.uniforms.uRain.value = weather.rain;
      wm.uniforms.uMist.value = weather.fog;
    }
  }

  setLighting(l: LightingState, instant: boolean): void {
    this.target = paletteFor(l);
    // Sun direction: keep it high and from the front so the camera-facing facades are lit.
    const [sx, sy, sz] = l.sunPosition;
    const dir = new THREE.Vector3(sx * 0.6, Math.max(sy, 9), Math.abs(sz) + 6).normalize();
    if (l.period === "night") dir.set(-0.35, 1, 0.45).normalize();
    this.targetSunDir.copy(dir);
    if (!this.current || instant) {
      this.current = paletteFor(l);
      this.sunDir.copy(dir);
    }
  }

  update(dt: number, t: number, reducedMotion: boolean, px = 1 / 32): Palette | null {
    this.uniforms.uTime.value = t;
    if (this.current && this.target) {
      const k = 1 - Math.exp(-dt * 2.5);
      lerpPalette(this.current, this.target, k);
      this.sunDir.lerp(this.targetSunDir, k).normalize();
      this.applyPalette(this.current);
    }
    const p = this.current;
    if (p) {
      this.props?.update(dt, t, p.glow, p.night, reducedMotion, px);
      this.nature?.update(dt, t, p.night, reducedMotion, px);
      this.ambient?.update(dt, {
        time: t,
        night: p.night,
        windKmh: this.windKmh,
        snowCover: this.snowCover,
        thunder: this.thunder,
        season: this.season,
        reducedMotion,
      });
    }
    return p;
  }

  get skyColor(): THREE.Color | null {
    return this.current?.skyHorizon ?? this.target?.skyHorizon ?? null;
  }

  private applyPalette(p: Palette): void {
    this.skyUniforms.uTop.value.copy(p.skyTop);
    this.skyUniforms.uHorizon.value.copy(p.skyHorizon);
    this.skyUniforms.uStars.value = p.stars;
    (this.scene.fog as THREE.Fog).color.copy(p.fog);
    this.sun.color.copy(p.sun);
    this.sun.intensity = p.sunIntensity;
    this.uniforms.uSunLum.value = (p.sun.r * 0.299 + p.sun.g * 0.587 + p.sun.b * 0.114) * p.sunIntensity;
    this.sun.position.copy(this.sunDir).multiplyScalar(40);
    this.sun.target.position.set(0, 0, 0);
    this.hemi.color.copy(p.hemiSky);
    this.hemi.groundColor.copy(p.hemiGround);
    this.hemi.intensity = p.hemiIntensity;
    this.uniforms.uCloud.value = p.cloud;
    const wm = this.terrain?.waterMaterial;
    if (wm) {
      wm.uniforms.uDeep.value.copy(p.waterDeep);
      wm.uniforms.uMid.value.copy(p.waterMid);
      wm.uniforms.uShallow.value.copy(p.waterShallow);
      wm.uniforms.uFoam.value.copy(p.foam);
      wm.uniforms.uGlint.value.setRGB(1, 1, 1).lerp(p.foam, p.night * 0.6);
      wm.uniforms.fogColor.value.copy(p.fog);
    }
  }

  dispose(): void {
    this.clear();
    this.rain.dispose();
    this.snow.dispose();
    this.splash.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.sun.shadow.map?.dispose();
  }
}
