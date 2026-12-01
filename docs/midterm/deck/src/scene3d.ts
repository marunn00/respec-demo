import * as THREE from "three";
import {
  createPetSpriteDataUrl,
  type AnimState,
  type FacingDirection,
  type FormStage,
  type PetGenome,
  type PetWearables,
  type SpeciesId,
} from "../../../../packages/pixel-engine/src/index";

export type RoomTime = "morning" | "day" | "sunset" | "night";
export type LlmMode = "spark" | "ollama" | "template";

export interface HeroPetPreset {
  species: SpeciesId;
  name: string;
  trackLabel: string;
  genome: PetGenome;
  wearables: PetWearables;
}

export const HERO_PETS: Record<"fox" | "shiba" | "dragon" | "spirit", HeroPetPreset> = {
  fox: {
    species: "fox",
    name: "루미",
    trackLabel: "공부 · 자격증",
    genome: {
      species: "fox",
      formStage: 2,
      paletteId: "default",
      rarity: "rare",
      traits: {
        headGear: "horn_1",
        tailBack: "tail_2",
        auraWing: "wing_1",
        eyes: "bright",
        effect: "spark",
      },
      archetype: "새벽 집중형",
    },
    wearables: {
      head: "hat_beret",
      face: "glasses_round",
      back: "back_book",
    },
  },
  shiba: {
    species: "shiba",
    name: "탄이",
    trackLabel: "건강 · 루틴",
    genome: {
      species: "shiba",
      formStage: 2,
      paletteId: "default",
      rarity: "common",
      traits: {
        headGear: "none",
        tailBack: "tail_1",
        auraWing: "none",
        eyes: "default",
        effect: "leaf",
      },
      archetype: "꾸준한 루티너",
    },
    wearables: {
      head: "hat_cap",
      face: null,
      back: null,
    },
  },
  dragon: {
    species: "dragon",
    name: "카이",
    trackLabel: "경제 · 일정",
    genome: {
      species: "dragon",
      formStage: 2,
      paletteId: "cobalt",
      rarity: "epic",
      traits: {
        headGear: "crown_1",
        tailBack: "tail_2",
        auraWing: "wing_2",
        eyes: "radiant",
        effect: "flame",
      },
      archetype: "절약 전략가",
    },
    wearables: {
      head: "hat_crown",
      face: "glasses_sunglasses",
      back: "back_backpack",
    },
  },
  spirit: {
    species: "spirit",
    name: "아라",
    trackLabel: "힐링 · 사주",
    genome: {
      species: "spirit",
      formStage: 2,
      paletteId: "aurora",
      rarity: "shiny",
      traits: {
        headGear: "halo_1",
        tailBack: "ribbon_1",
        auraWing: "aura_2",
        eyes: "mystic",
        effect: "star",
      },
      archetype: "별빛 조언가",
    },
    wearables: {
      head: null,
      face: "face_monocle",
      back: "cape_star",
    },
  },
};

const spriteUrlCache = new Map<string, string>();
const textureCache = new Map<string, THREE.Texture>();

function makeDefaultGenome(species: SpeciesId, formStage: FormStage): PetGenome {
  const hero = (HERO_PETS as Record<string, HeroPetPreset | undefined>)[species];
  if (hero) {
    return {
      ...hero.genome,
      formStage,
      rarity: formStage === 3 ? "shiny" : formStage === 1 ? "common" : hero.genome.rarity,
    };
  }
  return {
    species,
    formStage,
    paletteId: "default",
    rarity: formStage === 3 ? "shiny" : "rare",
    traits: {
      headGear: "none",
      tailBack: "tail_1",
      auraWing: "wing_1",
      eyes: "bright",
      effect: "spark",
    },
    archetype: "동반자",
  };
}

export function getPetSpriteUrl(
  species: SpeciesId,
  formStage: FormStage = 2,
  facing: FacingDirection = "front",
  wearables?: PetWearables,
  state: AnimState = "idle",
  frameIndex = 0,
  scale = 2
): string {
  const hero = (HERO_PETS as Record<string, HeroPetPreset | undefined>)[species];
  const resolvedWearables: PetWearables = wearables ??
    hero?.wearables ?? { head: null, face: null, back: null };
  const key = [
    species,
    formStage,
    facing,
    resolvedWearables.head ?? "",
    resolvedWearables.face ?? "",
    resolvedWearables.back ?? "",
    state,
    frameIndex,
    scale,
  ].join("|");

  const existing = spriteUrlCache.get(key);
  if (existing) return existing;

  const url = createPetSpriteDataUrl(
    makeDefaultGenome(species, formStage),
    resolvedWearables,
    state,
    frameIndex,
    scale,
    facing
  );
  spriteUrlCache.set(key, url);
  return url;
}

function getPixelTexture(
  species: SpeciesId,
  formStage: FormStage,
  facing: FacingDirection,
  wearables?: PetWearables,
  state: AnimState = "idle",
  frameIndex = 0
): THREE.Texture {
  const url = getPetSpriteUrl(species, formStage, facing, wearables, state, frameIndex, 2);
  const existing = textureCache.get(url);
  if (existing) return existing;

  const img = new Image();
  const texture = new THREE.Texture(img);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  img.onload = () => {
    texture.needsUpdate = true;
  };
  img.src = url;
  textureCache.set(url, texture);
  return texture;
}

function createStarfieldTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,250,235,1)");
    grad.addColorStop(0.35, "rgba(255,224,140,0.65)");
    grad.addColorStop(1, "rgba(255,224,140,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlankFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    const step = 32;
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const checker = (x + y) % 2 === 0;
        ctx.fillStyle = checker ? "#9c6b43" : "#875a37";
        ctx.fillRect(x * step, y * step, step, step);
        ctx.strokeStyle = "rgba(45, 24, 14, 0.28)";
        ctx.strokeRect(x * step + 0.5, y * step + 0.5, step - 1, step - 1);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ModeConfig {
  camPos: THREE.Vector3;
  lookAt: THREE.Vector3;
  fov: number;
  bgColor: THREE.Color;
  fogDensity: number;
  ambientColor: THREE.Color;
  ambientIntensity: number;
  keyColor: THREE.Color;
  keyIntensity: number;
}

const MODE_CONFIGS: Record<number, ModeConfig> = {
  1: {
    camPos: new THREE.Vector3(0.4, 3.6, 8.8),
    lookAt: new THREE.Vector3(-2.1, 0.35, 0),
    fov: 40,
    bgColor: new THREE.Color("#0e1526"),
    fogDensity: 0.032,
    ambientColor: new THREE.Color("#88a4dc"),
    ambientIntensity: 0.85,
    keyColor: new THREE.Color("#ffe7bc"),
    keyIntensity: 1.35,
  },
  2: {
    camPos: new THREE.Vector3(0.3, 2.2, 10.2),
    lookAt: new THREE.Vector3(-1.8, -0.2, 0),
    fov: 42,
    bgColor: new THREE.Color("#0b1120"),
    fogDensity: 0.068,
    ambientColor: new THREE.Color("#6984bd"),
    ambientIntensity: 0.55,
    keyColor: new THREE.Color("#7ba7ff"),
    keyIntensity: 0.72,
  },
  3: {
    camPos: new THREE.Vector3(0.4, 2.4, 10.0),
    lookAt: new THREE.Vector3(-2.1, -0.1, 0),
    fov: 41,
    bgColor: new THREE.Color("#10172b"),
    fogDensity: 0.058,
    ambientColor: new THREE.Color("#9db4e6"),
    ambientIntensity: 0.72,
    keyColor: new THREE.Color("#ffd88a"),
    keyIntensity: 1.0,
  },
  4: {
    camPos: new THREE.Vector3(0, 3.2, 10.4),
    lookAt: new THREE.Vector3(0, 0.25, 0),
    fov: 42,
    bgColor: new THREE.Color("#0e1425"),
    fogDensity: 0.062,
    ambientColor: new THREE.Color("#7f9bd9"),
    ambientIntensity: 0.62,
    keyColor: new THREE.Color("#ffcf77"),
    keyIntensity: 0.85,
  },
  5: {
    camPos: new THREE.Vector3(0.1, 1.9, 6.2),
    lookAt: new THREE.Vector3(1.95, 0.68, 0),
    fov: 38,
    bgColor: new THREE.Color("#10172a"),
    fogDensity: 0.036,
    ambientColor: new THREE.Color("#a9c0f0"),
    ambientIntensity: 0.95,
    keyColor: new THREE.Color("#fff0cc"),
    keyIntensity: 1.4,
  },
  6: {
    camPos: new THREE.Vector3(0, 3.4, 9.2),
    lookAt: new THREE.Vector3(0, 0.35, 0),
    fov: 44,
    bgColor: new THREE.Color("#0c1324"),
    fogDensity: 0.052,
    ambientColor: new THREE.Color("#7495cf"),
    ambientIntensity: 0.62,
    keyColor: new THREE.Color("#74dfc8"),
    keyIntensity: 0.85,
  },
  7: {
    camPos: new THREE.Vector3(3.7, 3.55, 6.2),
    lookAt: new THREE.Vector3(2.15, 0.65, -0.3),
    fov: 39,
    bgColor: new THREE.Color("#131a2f"),
    fogDensity: 0.032,
    ambientColor: new THREE.Color("#a5b8e3"),
    ambientIntensity: 0.9,
    keyColor: new THREE.Color("#ffdca1"),
    keyIntensity: 1.3,
  },
  8: {
    camPos: new THREE.Vector3(0, 2.3, 9.4),
    lookAt: new THREE.Vector3(0, -0.2, 0),
    fov: 43,
    bgColor: new THREE.Color("#0c1222"),
    fogDensity: 0.055,
    ambientColor: new THREE.Color("#7697d1"),
    ambientIntensity: 0.58,
    keyColor: new THREE.Color("#69c8ff"),
    keyIntensity: 0.85,
  },
  9: {
    camPos: new THREE.Vector3(0, 2.6, 10.0),
    lookAt: new THREE.Vector3(0, 0.3, 0),
    fov: 44,
    bgColor: new THREE.Color("#0d1323"),
    fogDensity: 0.055,
    ambientColor: new THREE.Color("#7e97c9"),
    ambientIntensity: 0.55,
    keyColor: new THREE.Color("#f5b841"),
    keyIntensity: 0.75,
  },
  10: {
    camPos: new THREE.Vector3(0.1, 2.6, 8.8),
    lookAt: new THREE.Vector3(-0.3, 0.2, 0),
    fov: 42,
    bgColor: new THREE.Color("#0e1526"),
    fogDensity: 0.042,
    ambientColor: new THREE.Color("#8ea7db"),
    ambientIntensity: 0.78,
    keyColor: new THREE.Color("#ffd989"),
    keyIntensity: 1.15,
  },
  11: {
    camPos: new THREE.Vector3(0.2, 3.3, 9.1),
    lookAt: new THREE.Vector3(-2.55, 0.35, 0),
    fov: 40,
    bgColor: new THREE.Color("#11172a"),
    fogDensity: 0.028,
    ambientColor: new THREE.Color("#aac0ee"),
    ambientIntensity: 0.95,
    keyColor: new THREE.Color("#ffe194"),
    keyIntensity: 1.5,
  },
};

export interface StageOptions {
  onFacingSpin?: (facing: FacingDirection) => void;
}

export class Deck3DStage {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 100);
  private ambientLight = new THREE.AmbientLight(0x88a4dc, 0.85);
  private keyLight = new THREE.DirectionalLight(0xffe7bc, 1.35);
  private fillLight = new THREE.PointLight(0x6da9ff, 0.9, 18);

  private currentSlide = 1;
  private userYaw = 0;
  private targetYaw = 0;
  private userPitch = 0;
  private targetPitch = 0;
  private mouseX = 0;
  private mouseY = 0;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private options: StageOptions;

  // Starfield
  private stars: THREE.Points | null = null;
  private starMaterial: THREE.PointsMaterial | null = null;

  // Slide groups
  private hubGroup = new THREE.Group();
  private hubCoreCrystal: THREE.Mesh | null = null;
  private hubOrbs: { mesh: THREE.Mesh; ringRadius: number; angle: number; speed: number; yTilt: number }[] = [];
  private hubPetSprites: { mesh: THREE.Mesh; baseY: number; phase: number; species: SpeciesId }[] = [];

  private fragmentGroup = new THREE.Group();
  private fragmentClusters: { group: THREE.Group; basePos: THREE.Vector3; phase: number }[] = [];

  private loopGroup = new THREE.Group();
  private loopPods: { mesh: THREE.Mesh; ring: THREE.Mesh; light: THREE.PointLight }[] = [];
  private activeLoopStep = 0;

  private pedestalGroup = new THREE.Group();
  private pedestalDisc: THREE.Mesh | null = null;
  private pedestalRing: THREE.Mesh | null = null;
  private pedestalBillboard: THREE.Mesh | null = null;
  private pedestalPet: "fox" | "shiba" | "dragon" | "spirit" = "fox";
  private pedestalFacing: FacingDirection = "front";
  private pedestalTargetAngle = 0;

  private ambientGridGroup = new THREE.Group();
  private beacons: THREE.Mesh[] = [];

  private roomGroup = new THREE.Group();
  private roomWindowPane: THREE.Mesh | null = null;
  private roomShaft: THREE.Mesh | null = null;
  private roomPool: THREE.Mesh | null = null;
  private roomLampLight: THREE.PointLight | null = null;
  private roomLampShade: THREE.Mesh | null = null;
  private roomPetMesh: THREE.Mesh | null = null;
  private roomTime: RoomTime = "day";
  private roomEvoStage: FormStage = 2;
  private evoPillar: THREE.Mesh | null = null;
  private evoTimer = 0;

  private topologyGroup = new THREE.Group();
  private topoNodes: THREE.Mesh[] = [];
  private llmMode: LlmMode = "spark";

  private stonesGroup = new THREE.Group();
  private stonePlatforms: { group: THREE.Group; ring: THREE.Mesh; baseY: number }[] = [];
  private activeWeek = 0;

  private camPosCurr = new THREE.Vector3(0.4, 3.6, 8.8);
  private lookAtCurr = new THREE.Vector3(-2.1, 0.35, 0);
  private reducedMotion = false;
  private rafId = 0;
  private clock = new THREE.Clock();
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, options: StageOptions = {}) {
    this.canvas = canvas;
    this.options = options;
    this.reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      this.renderer = null;
      return;
    }

    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setSize(window.innerWidth, window.innerHeight, false);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.06;

    this.scene.background = new THREE.Color("#0e1526");
    this.scene.fog = new THREE.FogExp2("#0e1526", 0.032);

    this.scene.add(this.ambientLight);
    this.keyLight.position.set(5, 8, 6);
    this.scene.add(this.keyLight);
    this.fillLight.position.set(-4, 3, -3);
    this.scene.add(this.fillLight);

    this.buildStarfield();
    this.buildHubGroup();
    this.buildFragmentGroup();
    this.buildLoopGroup();
    this.buildPedestalGroup();
    this.buildAmbientGridGroup();
    this.buildRoomGroup();
    this.buildTopologyGroup();
    this.buildStonesGroup();

    this.applyVisibility();
    this.bindEvents();
    this.onResize();
    this.animate();
  }

  private buildStarfield(): void {
    const count = 110;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 24;
      positions[i * 3 + 1] = (Math.random() - 0.35) * 13;
      positions[i * 3 + 2] = -2 - Math.random() * 14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const tex = createStarfieldTexture();
    this.starMaterial = new THREE.PointsMaterial({
      size: 0.22,
      map: tex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(geo, this.starMaterial);
    this.scene.add(this.stars);
  }

  private buildHubGroup(): void {
    // Tiered dark stone & emerald moss floating island
    const baseStone = new THREE.Mesh(
      new THREE.CylinderGeometry(2.35, 1.35, 0.9, 8),
      new THREE.MeshStandardMaterial({ color: "#28334f", roughness: 0.85, metalness: 0.1 })
    );
    baseStone.position.y = -0.58;
    this.hubGroup.add(baseStone);

    const underCone = new THREE.Mesh(
      new THREE.ConeGeometry(1.35, 1.25, 8),
      new THREE.MeshStandardMaterial({ color: "#1c243b", roughness: 0.9 })
    );
    underCone.rotation.x = Math.PI;
    underCone.position.y = -1.6;
    this.hubGroup.add(underCone);

    const mossDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(2.42, 2.38, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: "#3d6e5f", roughness: 0.75, metalness: 0.08 })
    );
    mossDeck.position.y = -0.04;
    this.hubGroup.add(mossDeck);

    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.46, 0.035, 8, 48),
      new THREE.MeshStandardMaterial({
        color: "#f5b841",
        emissive: "#b57a1c",
        emissiveIntensity: 0.65,
        metalness: 0.5,
      })
    );
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.08;
    this.hubGroup.add(rimRing);

    // Core mind crystal
    this.hubCoreCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      new THREE.MeshStandardMaterial({
        color: "#ffea9f",
        emissive: "#f5b841",
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.25,
      })
    );
    this.hubCoreCrystal.position.set(0, 1.05, 0);
    this.hubGroup.add(this.hubCoreCrystal);

    // Pedestal under crystal
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.48, 0.62, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: "#384669", roughness: 0.5 })
    );
    plinth.position.y = 0.24;
    this.hubGroup.add(plinth);

    // Orbiting track rings & Memory Orbs
    const trackConfigs = [
      { radius: 2.9, color: "#f08a4b", tilt: 0.22, speed: 0.42 },
      { radius: 3.15, color: "#52c98a", tilt: -0.28, speed: 0.34 },
      { radius: 3.4, color: "#59a5f5", tilt: 0.16, speed: 0.27 },
      { radius: 2.7, color: "#b088f9", tilt: -0.18, speed: 0.5 },
    ];
    trackConfigs.forEach((cfg, idx) => {
      const orbitRing = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.radius, 0.014, 8, 64),
        new THREE.MeshBasicMaterial({
          color: cfg.color,
          transparent: true,
          opacity: 0.35,
        })
      );
      orbitRing.rotation.x = Math.PI / 2 + cfg.tilt;
      orbitRing.position.y = 0.95;
      this.hubGroup.add(orbitRing);

      for (let k = 0; k < 2; k++) {
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 16, 16),
          new THREE.MeshStandardMaterial({
            color: cfg.color,
            emissive: cfg.color,
            emissiveIntensity: 0.75,
            roughness: 0.18,
          })
        );
        this.hubGroup.add(orb);
        this.hubOrbs.push({
          mesh: orb,
          ringRadius: cfg.radius,
          angle: idx * 1.3 + k * Math.PI,
          speed: cfg.speed,
          yTilt: cfg.tilt,
        });
      }
    });

    // 4 real 64x64 pixel pets on the island
    const slots: { species: "fox" | "shiba" | "dragon" | "spirit"; pos: [number, number, number]; facing: FacingDirection }[] = [
      { species: "fox", pos: [-1.15, 0.65, 0.95], facing: "front" },
      { species: "shiba", pos: [1.22, 0.65, 0.88], facing: "left" },
      { species: "dragon", pos: [1.05, 0.65, -0.95], facing: "front" },
      { species: "spirit", pos: [-1.05, 0.78, -0.9], facing: "right" },
    ];
    slots.forEach((slot, i) => {
      const hero = HERO_PETS[slot.species];
      const tex = getPixelTexture(slot.species, 2, slot.facing, hero.wearables, "idle", 0);
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(1.18, 1.18),
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.4,
          side: THREE.DoubleSide,
        })
      );
      plane.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
      this.hubGroup.add(plane);
      this.hubPetSprites.push({
        mesh: plane,
        baseY: slot.pos[1],
        phase: i * 1.4,
        species: slot.species,
      });
    });

    this.scene.add(this.hubGroup);
  }

  private buildFragmentGroup(): void {
    const specs = [
      { color: "#f08a4b", pos: new THREE.Vector3(-0.3, 0.9, -1.8) },
      { color: "#52c98a", pos: new THREE.Vector3(2.8, 0.65, -1.5) },
      { color: "#59a5f5", pos: new THREE.Vector3(1.1, -1.35, -1.1) },
    ];
    specs.forEach((sp, idx) => {
      const g = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.95, 0.95),
        new THREE.MeshStandardMaterial({
          color: sp.color,
          emissive: sp.color,
          emissiveIntensity: 0.22,
          transparent: true,
          opacity: 0.42,
          roughness: 0.25,
        })
      );
      const wire = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 1.1, 1.1),
        new THREE.MeshBasicMaterial({
          color: sp.color,
          wireframe: true,
          transparent: true,
          opacity: 0.28,
        })
      );
      g.add(box, wire);
      g.position.copy(sp.pos);
      this.fragmentGroup.add(g);
      this.fragmentClusters.push({ group: g, basePos: sp.pos.clone(), phase: idx * 2.1 });
    });
    this.scene.add(this.fragmentGroup);
  }

  private buildLoopGroup(): void {
    const colors = ["#59a5f5", "#f08a4b", "#52c98a", "#f5b841"];
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.15, 0.02, 8, 72),
      new THREE.MeshBasicMaterial({ color: "#8fb3ff", transparent: true, opacity: 0.22 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.65;
    this.loopGroup.add(ring);

    colors.forEach((col, i) => {
      const angle = (i / 4) * Math.PI * 2 - Math.PI / 4;
      const x = Math.cos(angle) * 3.15;
      const z = Math.sin(angle) * 3.15 - 1.2;
      const pod = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.35,
          roughness: 0.2,
        })
      );
      pod.position.set(x, -1.25, z);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.48, 0.022, 8, 32),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.32 })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(x, -1.62, z);
      const light = new THREE.PointLight(col, 0.25, 4);
      light.position.set(x, -0.9, z);
      this.loopGroup.add(pod, halo, light);
      this.loopPods.push({ mesh: pod, ring: halo, light });
    });
    this.scene.add(this.loopGroup);
  }

  private buildPedestalGroup(): void {
    this.pedestalDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.48, 1.65, 0.34, 6),
      new THREE.MeshStandardMaterial({
        color: "#2b3757",
        roughness: 0.55,
        metalness: 0.25,
      })
    );
    this.pedestalDisc.position.y = -0.25;
    this.pedestalGroup.add(this.pedestalDisc);

    // Direction notch markers around hexagon
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const notch = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.08, 0.24),
        new THREE.MeshStandardMaterial({
          color: i === 0 ? "#f5b841" : "#6b82b8",
          emissive: i === 0 ? "#f5b841" : "#2b3a63",
          emissiveIntensity: i === 0 ? 0.8 : 0.2,
        })
      );
      notch.position.set(Math.sin(ang) * 1.4, -0.05, Math.cos(ang) * 1.4);
      notch.rotation.y = ang;
      this.pedestalDisc.add(notch);
    }

    this.pedestalRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.03, 8, 48),
      new THREE.MeshStandardMaterial({
        color: "#f5b841",
        emissive: "#d68d1e",
        emissiveIntensity: 0.7,
      })
    );
    this.pedestalRing.rotation.x = Math.PI / 2;
    this.pedestalRing.position.y = -0.1;
    this.pedestalGroup.add(this.pedestalRing);

    const tex = getPixelTexture("fox", 2, "front", HERO_PETS.fox.wearables, "idle", 0);
    this.pedestalBillboard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.35, 2.35),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      })
    );
    this.pedestalBillboard.position.y = 1.08;
    this.pedestalGroup.add(this.pedestalBillboard);

    this.scene.add(this.pedestalGroup);
  }

  private buildAmbientGridGroup(): void {
    const grid = new THREE.GridHelper(14, 18, "#3e5785", "#1c2844");
    grid.position.y = -1.15;
    this.ambientGridGroup.add(grid);

    const beaconColors = ["#52c98a", "#59a5f5", "#f08a4b", "#f5b841"];
    beaconColors.forEach((col, i) => {
      const m = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.16, 0.85, 6),
        new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: 0.65,
          transparent: true,
          opacity: 0.7,
        })
      );
      m.position.set(-3.6 + i * 2.4, -0.75, -1.8 + (i % 2) * 1.2);
      this.ambientGridGroup.add(m);
      this.beacons.push(m);
    });
    this.scene.add(this.ambientGridGroup);
  }

  private buildRoomGroup(): void {
    // Oak plank floor + diorama tray
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.24, 3.4),
      new THREE.MeshStandardMaterial({ color: "#282236", roughness: 0.8 })
    );
    tray.position.y = -0.13;
    this.roomGroup.add(tray);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshStandardMaterial({ map: createPlankFloorTexture(), roughness: 0.82 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.005;
    this.roomGroup.add(floor);

    // Back and left walls (HD-2D cutaway)
    const wallMat = new THREE.MeshStandardMaterial({ color: "#d9cdb8", roughness: 0.88 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.15, 0.14), wallMat);
    backWall.position.set(0, 1.07, -1.62);
    this.roomGroup.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.15, 3.3), wallMat);
    leftWall.position.set(-1.62, 1.07, 0);
    this.roomGroup.add(leftWall);

    // Window frame & sky pane on back wall
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.92, 0.06),
      new THREE.MeshStandardMaterial({ color: "#5c4030", roughness: 0.7 })
    );
    frame.position.set(-0.25, 1.28, -1.53);
    this.roomGroup.add(frame);

    this.roomWindowPane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.06, 0.76),
      new THREE.MeshBasicMaterial({ color: "#7cc8ff" })
    );
    this.roomWindowPane.position.set(-0.25, 1.28, -1.49);
    this.roomGroup.add(this.roomWindowPane);

    // Light shaft + floor light pool
    this.roomShaft = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 1.85, 4, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#ffe7a3",
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      })
    );
    this.roomShaft.position.set(-0.22, 0.68, -0.88);
    this.roomShaft.rotation.x = 0.62;
    this.roomGroup.add(this.roomShaft);

    this.roomPool = new THREE.Mesh(
      new THREE.CircleGeometry(0.75, 24),
      new THREE.MeshBasicMaterial({
        color: "#ffe9ab",
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      })
    );
    this.roomPool.rotation.x = -Math.PI / 2;
    this.roomPool.position.set(-0.15, 0.015, -0.35);
    this.roomGroup.add(this.roomPool);

    // Cozy rug
    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.025, 1.05),
      new THREE.MeshStandardMaterial({ color: "#c96f53", roughness: 0.92 })
    );
    rug.position.set(0.2, 0.02, 0.35);
    this.roomGroup.add(rug);

    // Oak desk + glowing night lamp
    const deskTop = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.09, 0.62),
      new THREE.MeshStandardMaterial({ color: "#8c5c38", roughness: 0.72 })
    );
    deskTop.position.set(0.75, 0.56, -1.12);
    this.roomGroup.add(deskTop);

    [-0.45, 0.45].forEach((dx) => {
      const leg = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.55, 0.52),
        new THREE.MeshStandardMaterial({ color: "#694228", roughness: 0.78 })
      );
      leg.position.set(0.75 + dx, 0.275, -1.12);
      this.roomGroup.add(leg);
    });

    const lampStem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.06, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: "#4a433d", metalness: 0.5 })
    );
    lampStem.position.set(1.05, 0.76, -1.15);
    this.roomGroup.add(lampStem);

    this.roomLampShade = new THREE.Mesh(
      new THREE.ConeGeometry(0.18, 0.2, 12),
      new THREE.MeshStandardMaterial({
        color: "#f7d488",
        emissive: "#ffaf38",
        emissiveIntensity: 0.15,
      })
    );
    this.roomLampShade.position.set(1.05, 0.94, -1.15);
    this.roomGroup.add(this.roomLampShade);

    this.roomLampLight = new THREE.PointLight("#ffad42", 0.1, 4.5);
    this.roomLampLight.position.set(1.05, 0.85, -1.05);
    this.roomGroup.add(this.roomLampLight);

    // Bookshelf against left wall
    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 1.35, 0.95),
      new THREE.MeshStandardMaterial({ color: "#6e472c", roughness: 0.75 })
    );
    shelf.position.set(-1.32, 0.68, -0.75);
    this.roomGroup.add(shelf);

    // Pet in room
    const petTex = getPixelTexture("fox", 2, "front", HERO_PETS.fox.wearables, "idle", 0);
    this.roomPetMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 1.22),
      new THREE.MeshBasicMaterial({
        map: petTex,
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      })
    );
    this.roomPetMesh.position.set(0.12, 0.63, 0.25);
    this.roomGroup.add(this.roomPetMesh);

    // Evolution golden light pillar (hidden until triggered)
    this.evoPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 2.2, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#ffd96b",
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.evoPillar.position.set(0.12, 1.12, 0.25);
    this.roomGroup.add(this.evoPillar);

    this.scene.add(this.roomGroup);
  }

  private buildTopologyGroup(): void {
    const positions = [
      new THREE.Vector3(-3.8, 1.2, -1.2),
      new THREE.Vector3(3.8, 1.1, -1.0),
      new THREE.Vector3(-3.2, -1.2, -0.8),
      new THREE.Vector3(3.3, -1.1, -0.9),
    ];
    positions.forEach((pos) => {
      const m = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.44, 0),
        new THREE.MeshStandardMaterial({
          color: "#59a5f5",
          emissive: "#59a5f5",
          emissiveIntensity: 0.5,
          wireframe: true,
        })
      );
      m.position.copy(pos);
      this.topologyGroup.add(m);
      this.topoNodes.push(m);
    });
    this.scene.add(this.topologyGroup);
  }

  private buildStonesGroup(): void {
    const colors = ["#59a5f5", "#f08a4b", "#52c98a", "#f5b841"];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group();
      const x = 0.95 + i * 0.95;
      const y = 1.62 + i * 0.2;
      const slab = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.34, 0.18, 6),
        new THREE.MeshStandardMaterial({
          color: "#2b3759",
          roughness: 0.6,
          metalness: 0.2,
        })
      );
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.48, 0.022, 8, 36),
        new THREE.MeshStandardMaterial({
          color: colors[i],
          emissive: colors[i],
          emissiveIntensity: 0.45,
        })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.09;
      g.add(slab, ring);
      g.position.set(x, y, -1.25);
      this.stonesGroup.add(g);
      this.stonePlatforms.push({ group: g, ring, baseY: y });
    }
    this.scene.add(this.stonesGroup);
  }

  private bindEvents(): void {
    window.addEventListener("resize", this.onResize);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointerup", this.onPointerUp);
  }

  private onResize = (): void => {
    if (!this.renderer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  };

  private onPointerDown = (ev: PointerEvent): void => {
    const target = ev.target as HTMLElement | null;
    if (
      target &&
      target.closest("button, a, input, select, .interactive, .hud-bar, .drawer, .modal-card")
    ) {
      return;
    }
    this.isDragging = true;
    this.dragMoved = false;
    this.dragStartX = ev.clientX;
    this.dragStartY = ev.clientY;
  };

  private onPointerMove = (ev: PointerEvent): void => {
    this.mouseX = (ev.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
    this.mouseY = (ev.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;

    if (!this.isDragging) return;
    const dx = ev.clientX - this.dragStartX;
    const dy = ev.clientY - this.dragStartY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
      this.dragMoved = true;
    }
    this.dragStartX = ev.clientX;
    this.dragStartY = ev.clientY;

    this.targetYaw += dx * 0.008;
    this.targetPitch = Math.max(-0.35, Math.min(0.45, this.targetPitch + dy * 0.004));

    if (this.currentSlide === 5 && this.dragMoved) {
      const normalized =
        ((this.targetYaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      let nextFacing: FacingDirection = "front";
      if (normalized >= Math.PI * 0.25 && normalized < Math.PI * 0.75) {
        nextFacing = "right";
      } else if (normalized >= Math.PI * 0.75 && normalized < Math.PI * 1.25) {
        nextFacing = "back";
      } else if (normalized >= Math.PI * 1.25 && normalized < Math.PI * 1.75) {
        nextFacing = "left";
      }
      if (nextFacing !== this.pedestalFacing) {
        this.pedestalFacing = nextFacing;
        this.updatePedestalTexture();
        this.options.onFacingSpin?.(nextFacing);
      }
    }
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  private applyVisibility(): void {
    const s = this.currentSlide;
    this.hubGroup.visible = s === 1 || s === 11;
    this.fragmentGroup.visible = s === 2 || s === 3;
    this.loopGroup.visible = s === 4;
    this.pedestalGroup.visible = s === 5;
    this.ambientGridGroup.visible = s === 6;
    this.roomGroup.visible = s === 7;
    this.topologyGroup.visible = s === 8;
    this.stonesGroup.visible = s === 10;
  }

  public setSlide(slideNumber: number): void {
    this.currentSlide = Math.max(1, Math.min(11, slideNumber));
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.applyVisibility();
  }

  public setLoopStep(stepIndex: number): void {
    this.activeLoopStep = Math.max(0, Math.min(3, stepIndex));
  }

  public setPedestalPet(species: "fox" | "shiba" | "dragon" | "spirit"): void {
    this.pedestalPet = species;
    this.updatePedestalTexture();
  }

  public setPedestalFacing(facing: FacingDirection): void {
    this.pedestalFacing = facing;
    const angleMap: Record<FacingDirection, number> = {
      front: 0,
      right: Math.PI / 2,
      back: Math.PI,
      left: -Math.PI / 2,
    };
    this.pedestalTargetAngle = angleMap[facing];
    this.targetYaw = angleMap[facing];
    this.updatePedestalTexture();
  }

  private updatePedestalTexture(): void {
    if (!this.pedestalBillboard) return;
    const hero = HERO_PETS[this.pedestalPet];
    const tex = getPixelTexture(
      hero.species,
      hero.genome.formStage,
      this.pedestalFacing,
      hero.wearables,
      "idle",
      0
    );
    const mat = this.pedestalBillboard.material as THREE.MeshBasicMaterial;
    mat.map = tex;
    mat.needsUpdate = true;
  }

  public setRoomTime(time: RoomTime): void {
    this.roomTime = time;
  }

  public triggerEvolution(stage: FormStage): void {
    this.roomEvoStage = stage;
    this.evoTimer = 1.6;
    if (this.roomPetMesh) {
      const wearables: PetWearables =
        stage === 1
          ? { head: null, face: null, back: null }
          : stage === 2
            ? { head: "hat_beret", face: "glasses_round", back: null }
            : { head: "hat_crown", face: "glasses_round", back: "cape_star" };
      const tex = getPixelTexture("fox", stage, "front", wearables, "happy", 0);
      const mat = this.roomPetMesh.material as THREE.MeshBasicMaterial;
      mat.map = tex;
      mat.needsUpdate = true;
    }
  }

  public setLlmMode(mode: LlmMode): void {
    this.llmMode = mode;
  }

  public setRoadmapWeek(weekIndex: number): void {
    this.activeWeek = Math.max(0, Math.min(3, weekIndex));
  }

  private animate = (): void => {
    if (this.disposed || !this.renderer) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    const cfg = MODE_CONFIGS[this.currentSlide] ?? MODE_CONFIGS[1];

    // Smooth camera & lighting interpolation
    this.userYaw += (this.targetYaw - this.userYaw) * 0.08;
    this.userPitch += (this.targetPitch - this.userPitch) * 0.08;

    const parallaxX = this.reducedMotion ? 0 : this.mouseX * 0.22;
    const parallaxY = this.reducedMotion ? 0 : -this.mouseY * 0.14;

    const desiredPos = cfg.camPos.clone();
    if (this.currentSlide === 1 || this.currentSlide === 11) {
      const r = 8.8;
      const baseYaw = this.currentSlide === 11 && !this.reducedMotion ? t * 0.14 : this.userYaw * 0.6;
      desiredPos.x = Math.sin(baseYaw) * r * 0.45 + cfg.camPos.x + parallaxX;
      desiredPos.y = cfg.camPos.y + this.userPitch * 2.2 + parallaxY;
    } else {
      desiredPos.x += parallaxX;
      desiredPos.y += parallaxY;
    }

    this.camPosCurr.lerp(desiredPos, 0.08);
    this.lookAtCurr.lerp(cfg.lookAt, 0.08);
    this.camera.position.copy(this.camPosCurr);
    this.camera.lookAt(this.lookAtCurr);
    if (Math.abs(this.camera.fov - cfg.fov) > 0.05) {
      this.camera.fov += (cfg.fov - this.camera.fov) * 0.08;
      this.camera.updateProjectionMatrix();
    }

    // Fog & Lights lerp (Slide 7 room time overrides mood cleanly)
    let targetBg = cfg.bgColor;
    let targetAmbColor = cfg.ambientColor;
    let targetAmbInt = cfg.ambientIntensity;
    let targetKeyColor = cfg.keyColor;
    let targetKeyInt = cfg.keyIntensity;

    if (this.currentSlide === 7) {
      const roomLightMap: Record<
        RoomTime,
        { bg: string; win: string; shaft: string; shaftOp: number; lamp: number; amb: string; ambInt: number; key: string; keyInt: number }
      > = {
        morning: {
          bg: "#19223a",
          win: "#ffcb91",
          shaft: "#ffd59c",
          shaftOp: 0.18,
          lamp: 0.05,
          amb: "#b9c7ef",
          ambInt: 0.92,
          key: "#ffd4a3",
          keyInt: 1.35,
        },
        day: {
          bg: "#151e34",
          win: "#7cc8ff",
          shaft: "#fff2c2",
          shaftOp: 0.16,
          lamp: 0.05,
          amb: "#b2c8f5",
          ambInt: 1.0,
          key: "#fff6dd",
          keyInt: 1.45,
        },
        sunset: {
          bg: "#1d1830",
          win: "#ff8c5a",
          shaft: "#ff9b5e",
          shaftOp: 0.22,
          lamp: 0.55,
          amb: "#c996b8",
          ambInt: 0.78,
          key: "#ff9a62",
          keyInt: 1.25,
        },
        night: {
          bg: "#0b1020",
          win: "#243b6b",
          shaft: "#8cb0ff",
          shaftOp: 0.08,
          lamp: 2.8,
          amb: "#6b82ba",
          ambInt: 0.56,
          key: "#7ca2e8",
          keyInt: 0.62,
        },
      };
      const rl = roomLightMap[this.roomTime];
      targetBg = new THREE.Color(rl.bg);
      targetAmbColor = new THREE.Color(rl.amb);
      targetAmbInt = rl.ambInt;
      targetKeyColor = new THREE.Color(rl.key);
      targetKeyInt = rl.keyInt;

      if (this.roomWindowPane) {
        (this.roomWindowPane.material as THREE.MeshBasicMaterial).color.lerp(
          new THREE.Color(rl.win),
          0.1
        );
      }
      if (this.roomShaft) {
        const sm = this.roomShaft.material as THREE.MeshBasicMaterial;
        sm.color.lerp(new THREE.Color(rl.shaft), 0.1);
        sm.opacity += (rl.shaftOp - sm.opacity) * 0.1;
      }
      if (this.roomPool) {
        const pm = this.roomPool.material as THREE.MeshBasicMaterial;
        pm.color.lerp(new THREE.Color(rl.shaft), 0.1);
        pm.opacity += (rl.shaftOp * 1.3 - pm.opacity) * 0.1;
      }
      if (this.roomLampLight) {
        this.roomLampLight.intensity += (rl.lamp - this.roomLampLight.intensity) * 0.12;
      }
      if (this.roomLampShade) {
        const lm = this.roomLampShade.material as THREE.MeshStandardMaterial;
        const targetEmissive = this.roomTime === "night" ? 1.5 : this.roomTime === "sunset" ? 0.65 : 0.12;
        lm.emissiveIntensity += (targetEmissive - lm.emissiveIntensity) * 0.12;
      }
    }

    (this.scene.background as THREE.Color).lerp(targetBg, 0.08);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(targetBg, 0.08);
      this.scene.fog.density += (cfg.fogDensity - this.scene.fog.density) * 0.08;
    }
    this.ambientLight.color.lerp(targetAmbColor, 0.08);
    this.ambientLight.intensity += (targetAmbInt - this.ambientLight.intensity) * 0.08;
    this.keyLight.color.lerp(targetKeyColor, 0.08);
    this.keyLight.intensity += (targetKeyInt - this.keyLight.intensity) * 0.08;

    // Gentle starfield drift
    if (this.stars && !this.reducedMotion) {
      this.stars.rotation.y = t * 0.015;
    }

    // Per-mode animations
    if (this.hubGroup.visible) {
      this.hubGroup.rotation.y = this.userYaw * 0.7 + (this.reducedMotion ? 0 : Math.sin(t * 0.25) * 0.14);
      if (this.hubCoreCrystal && !this.reducedMotion) {
        this.hubCoreCrystal.rotation.y = t * 0.7;
        this.hubCoreCrystal.position.y = 1.05 + Math.sin(t * 1.8) * 0.09;
      }
      this.hubOrbs.forEach((o) => {
        const a = o.angle + (this.reducedMotion ? 0 : t * o.speed);
        o.mesh.position.set(
          Math.cos(a) * o.ringRadius,
          0.95 + Math.sin(a) * Math.sin(o.yTilt) * o.ringRadius,
          Math.sin(a) * o.ringRadius
        );
      });
      this.hubPetSprites.forEach((p) => {
        p.mesh.quaternion.copy(this.camera.quaternion);
        if (!this.reducedMotion) {
          const bounce = this.currentSlide === 11 ? 0.11 : 0.05;
          p.mesh.position.y = p.baseY + Math.abs(Math.sin(t * 2.3 + p.phase)) * bounce;
        }
      });
    }

    if (this.fragmentGroup.visible) {
      const convergeFactor = this.currentSlide === 3 ? 0.42 : 1.0;
      this.fragmentClusters.forEach((c) => {
        const target = c.basePos.clone().multiplyScalar(convergeFactor);
        if (!this.reducedMotion) {
          target.y += Math.sin(t * 1.4 + c.phase) * 0.18;
          c.group.rotation.x += dt * 0.35;
          c.group.rotation.y += dt * 0.45;
        }
        c.group.position.lerp(target, 0.08);
      });
    }

    if (this.loopGroup.visible) {
      this.loopPods.forEach((p, idx) => {
        const active = idx === this.activeLoopStep;
        const mat = p.mesh.material as THREE.MeshStandardMaterial;
        const targetEm = active ? 1.4 : 0.35;
        mat.emissiveIntensity += (targetEm - mat.emissiveIntensity) * 0.12;
        const targetScale = active ? 1.35 : 0.9;
        p.mesh.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.12);
        p.light.intensity += ((active ? 1.6 : 0.2) - p.light.intensity) * 0.12;
        if (!this.reducedMotion) {
          p.mesh.rotation.y = t * (active ? 1.5 : 0.5);
        }
      });
    }

    if (this.pedestalGroup.visible) {
      if (this.pedestalDisc) {
        this.pedestalDisc.rotation.y += (this.pedestalTargetAngle - this.pedestalDisc.rotation.y) * 0.12;
      }
      if (this.pedestalBillboard) {
        this.pedestalBillboard.quaternion.copy(this.camera.quaternion);
        if (!this.reducedMotion) {
          this.pedestalBillboard.position.y = 1.08 + Math.sin(t * 2.4) * 0.05;
        }
      }
    }

    if (this.ambientGridGroup.visible && !this.reducedMotion) {
      this.beacons.forEach((b, i) => {
        b.position.y = -0.75 + Math.sin(t * 2 + i) * 0.08;
      });
    }

    if (this.roomGroup.visible) {
      this.roomGroup.rotation.y = this.userYaw * 0.4;
      if (this.roomPetMesh) {
        this.roomPetMesh.quaternion.copy(this.camera.quaternion);
        if (!this.reducedMotion) {
          const hop = this.evoTimer > 0 ? 0.22 : 0.05;
          this.roomPetMesh.position.y = 0.63 + Math.abs(Math.sin(t * (this.evoTimer > 0 ? 8 : 2.5))) * hop;
        }
      }
      if (this.evoPillar) {
        const pm = this.evoPillar.material as THREE.MeshBasicMaterial;
        if (this.evoTimer > 0) {
          this.evoTimer = Math.max(0, this.evoTimer - dt);
          pm.opacity = Math.min(0.65, this.evoTimer * 0.5);
          this.evoPillar.rotation.y += dt * 3;
        } else {
          pm.opacity = 0;
        }
      }
    }

    if (this.topologyGroup.visible) {
      const tintMap: Record<LlmMode, string> = {
        spark: "#59a5f5",
        ollama: "#52c98a",
        template: "#f5b841",
      };
      const tc = new THREE.Color(tintMap[this.llmMode]);
      this.topoNodes.forEach((n, i) => {
        const m = n.material as THREE.MeshStandardMaterial;
        m.color.lerp(tc, 0.1);
        m.emissive.lerp(tc, 0.1);
        if (!this.reducedMotion) {
          n.rotation.x += dt * 0.28;
          n.rotation.y += dt * 0.36;
          n.position.y += Math.sin(t * 1.4 + i) * 0.002;
        }
      });
    }

    if (this.stonesGroup.visible) {
      this.stonePlatforms.forEach((sp, i) => {
        const active = i === this.activeWeek;
        const rm = sp.ring.material as THREE.MeshStandardMaterial;
        rm.emissiveIntensity += ((active ? 1.5 : 0.35) - rm.emissiveIntensity) * 0.12;
        const targetY = sp.baseY + (active ? 0.18 : 0) + (this.reducedMotion ? 0 : Math.sin(t * 1.5 + i) * 0.04);
        sp.group.position.y += (targetY - sp.group.position.y) * 0.1;
      });
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerdown", this.onPointerDown);
    window.removeEventListener("pointerup", this.onPointerUp);
    this.renderer?.dispose();
  }
}

export function createStage(canvas: HTMLCanvasElement, options?: StageOptions): Deck3DStage {
  return new Deck3DStage(canvas, options);
}
