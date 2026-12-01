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

function createGlowParticleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,248,224,1)");
    grad.addColorStop(0.42, "rgba(245,198,92,0.65)");
    grad.addColorStop(1, "rgba(245,198,92,0)");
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

const CHAPTER_SPACING = 14;

export interface StageOptions {
  onFacingSpin?: (facing: FacingDirection) => void;
}

interface HubRig {
  group: THREE.Group;
  coreCrystal: THREE.Mesh;
  orbs: { mesh: THREE.Mesh; ringRadius: number; angle: number; speed: number; yTilt: number }[];
  petSprites: { mesh: THREE.Mesh; baseY: number; phase: number }[];
}

export class Deck3DStage {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 140);
  private ambientLight = new THREE.AmbientLight(0x88a4dc, 0.9);
  private keyLight = new THREE.DirectionalLight(0xffe7bc, 1.35);
  private fillLight = new THREE.PointLight(0x6da9ff, 0.85, 24);

  private progress = 0;
  private localYaw = 0;
  private targetLocalYaw = 0;
  private mouseX = 0;
  private mouseY = 0;
  private isDragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragMoved = false;
  private options: StageOptions;

  // Star corridor & story horizon thread
  private stars: THREE.Points | null = null;
  private storyNodes: THREE.Mesh[] = [];

  // Landmarks placed cleanly along X = chapterIndex * CHAPTER_SPACING
  private introHub: HubRig | null = null;
  private finaleHub: HubRig | null = null;

  private pedestalGroup = new THREE.Group();
  private pedestalDisc: THREE.Mesh | null = null;
  private pedestalBillboard: THREE.Mesh | null = null;
  private pedestalPet: "fox" | "shiba" | "dragon" | "spirit" = "fox";
  private pedestalFacing: FacingDirection = "front";
  private pedestalTargetAngle = 0;

  private roomGroup = new THREE.Group();
  private roomWindowPane: THREE.Mesh | null = null;
  private roomShaft: THREE.Mesh | null = null;
  private roomPool: THREE.Mesh | null = null;
  private roomLampLight: THREE.PointLight | null = null;
  private roomLampShade: THREE.Mesh | null = null;
  private roomPetMesh: THREE.Mesh | null = null;
  private roomTime: RoomTime = "day";
  private evoPillar: THREE.Mesh | null = null;
  private evoSparks: THREE.Points | null = null;
  private evoSparkMat: THREE.PointsMaterial | null = null;
  private evoSparkOffsets: Float32Array = new Float32Array(0);
  private evoTimer = 0;

  private camPosCurr = new THREE.Vector3(0, 2.2, 8.6);
  private lookAtCurr = new THREE.Vector3(0, 0.25, 0);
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

    this.scene.background = new THREE.Color("#0c1220");
    this.scene.fog = new THREE.FogExp2("#0c1220", 0.022);

    this.scene.add(this.ambientLight);
    this.keyLight.position.set(12, 14, 10);
    this.scene.add(this.keyLight);
    this.fillLight.position.set(0, 4, -4);
    this.scene.add(this.fillLight);

    this.buildCorridor();
    this.introHub = this.createMindHubAt(2.45, 0.15, 0, 1.02);
    this.buildPedestalAt(4 * CHAPTER_SPACING - 2.35, -0.3, 0);
    this.buildRoomAt(6 * CHAPTER_SPACING - 2.15, -0.35, 0);
    this.finaleHub = this.createMindHubAt(10 * CHAPTER_SPACING + 2.55, 0.15, 0, 1.02);

    this.bindEvents();
    this.onResize();
    this.animate();
  }

  private buildCorridor(): void {
    // 260 starlight / firefly particles spanning X = -12 to X = 156
    const count = 260;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = -12 + Math.random() * 168;
      positions[i * 3 + 1] = -2.4 + Math.random() * 7.8;
      positions[i * 3 + 2] = -2.2 - Math.random() * 11;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({
      size: 0.22,
      map: createGlowParticleTexture(),
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.scene.add(this.stars);

    // Continuous 3D golden horizon story curve below slide copy height
    const pts: THREE.Vector3[] = [];
    for (let x = -8; x <= 152; x += 2) {
      pts.push(new THREE.Vector3(x, -2.72 + Math.sin(x * 0.11) * 0.12, -2.5));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 180, 0.014, 6, false);
    const tubeMat = new THREE.MeshBasicMaterial({
      color: "#f5b841",
      transparent: true,
      opacity: 0.22,
    });
    this.scene.add(new THREE.Mesh(tubeGeo, tubeMat));

    // Chapter glow waypoints along the lower horizon curve
    const nodeGeo = new THREE.SphereGeometry(0.058, 12, 12);
    for (let i = 0; i < 11; i++) {
      const wx = i * CHAPTER_SPACING;
      const wy = -2.72 + Math.sin(wx * 0.11) * 0.12;
      const mat = new THREE.MeshBasicMaterial({
        color: "#f5b841",
        transparent: true,
        opacity: 0.45,
      });
      const node = new THREE.Mesh(nodeGeo, mat);
      node.position.set(wx, wy, -2.5);
      this.scene.add(node);
      this.storyNodes.push(node);
    }
  }

  private createMindHubAt(x: number, y: number, z: number, scale: number): HubRig {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.scale.setScalar(scale);

    const baseStone = new THREE.Mesh(
      new THREE.CylinderGeometry(2.25, 1.3, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: "#28334f", roughness: 0.85, metalness: 0.1 })
    );
    baseStone.position.y = -0.58;
    group.add(baseStone);

    const underCone = new THREE.Mesh(
      new THREE.ConeGeometry(1.3, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: "#1c243b", roughness: 0.9 })
    );
    underCone.rotation.x = Math.PI;
    underCone.position.y = -1.55;
    group.add(underCone);

    const mossDeck = new THREE.Mesh(
      new THREE.CylinderGeometry(2.32, 2.28, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: "#3d6e5f", roughness: 0.75, metalness: 0.08 })
    );
    mossDeck.position.y = -0.04;
    group.add(mossDeck);

    const rimRing = new THREE.Mesh(
      new THREE.TorusGeometry(2.36, 0.032, 8, 48),
      new THREE.MeshStandardMaterial({
        color: "#f5b841",
        emissive: "#b57a1c",
        emissiveIntensity: 0.65,
        metalness: 0.5,
      })
    );
    rimRing.rotation.x = Math.PI / 2;
    rimRing.position.y = 0.07;
    group.add(rimRing);

    const coreCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.44, 0),
      new THREE.MeshStandardMaterial({
        color: "#ffea9f",
        emissive: "#f5b841",
        emissiveIntensity: 0.95,
        roughness: 0.2,
        metalness: 0.25,
      })
    );
    coreCrystal.position.set(0, 1.02, 0);
    group.add(coreCrystal);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.58, 0.32, 8),
      new THREE.MeshStandardMaterial({ color: "#384669", roughness: 0.5 })
    );
    plinth.position.y = 0.22;
    group.add(plinth);

    const orbs: HubRig["orbs"] = [];
    const trackConfigs = [
      { radius: 2.75, color: "#f08a4b", tilt: 0.22, speed: 0.42 },
      { radius: 3.0, color: "#52c98a", tilt: -0.28, speed: 0.34 },
      { radius: 3.22, color: "#59a5f5", tilt: 0.16, speed: 0.27 },
      { radius: 2.58, color: "#b088f9", tilt: -0.18, speed: 0.5 },
    ];
    trackConfigs.forEach((cfg, idx) => {
      const orbitRing = new THREE.Mesh(
        new THREE.TorusGeometry(cfg.radius, 0.014, 8, 64),
        new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.34 })
      );
      orbitRing.rotation.x = Math.PI / 2 + cfg.tilt;
      orbitRing.position.y = 0.92;
      group.add(orbitRing);

      for (let k = 0; k < 2; k++) {
        const orb = new THREE.Mesh(
          new THREE.SphereGeometry(0.135, 16, 16),
          new THREE.MeshStandardMaterial({
            color: cfg.color,
            emissive: cfg.color,
            emissiveIntensity: 0.75,
            roughness: 0.18,
          })
        );
        group.add(orb);
        orbs.push({
          mesh: orb,
          ringRadius: cfg.radius,
          angle: idx * 1.3 + k * Math.PI,
          speed: cfg.speed,
          yTilt: cfg.tilt,
        });
      }
    });

    const petSprites: HubRig["petSprites"] = [];
    const slots: { species: "fox" | "shiba" | "dragon" | "spirit"; pos: [number, number, number]; facing: FacingDirection }[] = [
      { species: "fox", pos: [-1.1, 0.62, 0.9], facing: "front" },
      { species: "shiba", pos: [1.16, 0.62, 0.84], facing: "left" },
      { species: "dragon", pos: [1.0, 0.62, -0.9], facing: "front" },
      { species: "spirit", pos: [-1.0, 0.75, -0.85], facing: "right" },
    ];
    slots.forEach((slot, i) => {
      const hero = HERO_PETS[slot.species];
      const tex = getPixelTexture(slot.species, 2, slot.facing, hero.wearables, "idle", 0);
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(1.16, 1.16),
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.4,
          side: THREE.DoubleSide,
        })
      );
      plane.position.set(slot.pos[0], slot.pos[1], slot.pos[2]);
      group.add(plane);
      petSprites.push({ mesh: plane, baseY: slot.pos[1], phase: i * 1.4 });
    });

    this.scene.add(group);
    return { group, coreCrystal, orbs, petSprites };
  }

  private buildPedestalAt(x: number, y: number, z: number): void {
    this.pedestalGroup.position.set(x, y, z);
    this.pedestalGroup.scale.setScalar(0.92);

    this.pedestalDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.42, 1.6, 0.34, 6),
      new THREE.MeshStandardMaterial({
        color: "#2b3757",
        roughness: 0.52,
        metalness: 0.28,
      })
    );
    this.pedestalDisc.position.y = -0.22;
    this.pedestalGroup.add(this.pedestalDisc);

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const notch = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.08, 0.24),
        new THREE.MeshStandardMaterial({
          color: i === 0 ? "#f5b841" : "#6b82b8",
          emissive: i === 0 ? "#f5b841" : "#2b3a63",
          emissiveIntensity: i === 0 ? 0.85 : 0.2,
        })
      );
      notch.position.set(Math.sin(ang) * 1.35, -0.05, Math.cos(ang) * 1.35);
      notch.rotation.y = ang;
      this.pedestalDisc.add(notch);
    }

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.032, 8, 48),
      new THREE.MeshStandardMaterial({
        color: "#f5b841",
        emissive: "#d68d1e",
        emissiveIntensity: 0.72,
      })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -0.06;
    this.pedestalGroup.add(ring);

    const tex = getPixelTexture("fox", 2, "front", HERO_PETS.fox.wearables, "idle", 0);
    this.pedestalBillboard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 2.5),
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      })
    );
    this.pedestalBillboard.position.y = 1.15;
    this.pedestalGroup.add(this.pedestalBillboard);

    this.scene.add(this.pedestalGroup);
  }

  private buildRoomAt(x: number, y: number, z: number): void {
    this.roomGroup.position.set(x, y, z);
    this.roomGroup.rotation.set(0.08, 0.44, 0);
    this.roomGroup.scale.setScalar(1.0);

    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.24, 3.4),
      new THREE.MeshStandardMaterial({ color: "#262134", roughness: 0.8 })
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

    const wallMat = new THREE.MeshStandardMaterial({ color: "#d9cdb8", roughness: 0.88 });
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(3.3, 2.15, 0.14), wallMat);
    backWall.position.set(0, 1.07, -1.62);
    this.roomGroup.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.15, 3.3), wallMat);
    leftWall.position.set(-1.62, 1.07, 0);
    this.roomGroup.add(leftWall);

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

    this.roomShaft = new THREE.Mesh(
      new THREE.ConeGeometry(0.84, 1.85, 4, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#ffe7a3",
        transparent: true,
        opacity: 0.15,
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

    const rug = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.025, 1.05),
      new THREE.MeshStandardMaterial({ color: "#c96f53", roughness: 0.92 })
    );
    rug.position.set(0.2, 0.02, 0.35);
    this.roomGroup.add(rug);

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

    const shelf = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 1.35, 0.95),
      new THREE.MeshStandardMaterial({ color: "#6e472c", roughness: 0.75 })
    );
    shelf.position.set(-1.32, 0.68, -0.75);
    this.roomGroup.add(shelf);

    const petTex = getPixelTexture("fox", 2, "front", HERO_PETS.fox.wearables, "idle", 0);
    this.roomPetMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.26, 1.26),
      new THREE.MeshBasicMaterial({
        map: petTex,
        transparent: true,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
      })
    );
    this.roomPetMesh.position.set(0.12, 0.65, 0.25);
    this.roomGroup.add(this.roomPetMesh);

    this.evoPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.6, 2.15, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#ffd96b",
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.evoPillar.position.set(0.12, 1.08, 0.25);
    this.roomGroup.add(this.evoPillar);

    const sparkCount = 36;
    const sparkPos = new Float32Array(sparkCount * 3);
    this.evoSparkOffsets = new Float32Array(sparkCount * 2);
    for (let i = 0; i < sparkCount; i++) {
      const ang = (i / sparkCount) * Math.PI * 2;
      const rad = 0.22 + (i % 4) * 0.12;
      sparkPos[i * 3] = 0.12 + Math.cos(ang) * rad;
      sparkPos[i * 3 + 1] = 0.15 + (i % 6) * 0.32;
      sparkPos[i * 3 + 2] = 0.25 + Math.sin(ang) * rad;
      this.evoSparkOffsets[i * 2] = ang;
      this.evoSparkOffsets[i * 2 + 1] = rad;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
    this.evoSparkMat = new THREE.PointsMaterial({
      size: 0.18,
      map: createGlowParticleTexture(),
      color: "#ffea99",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.evoSparks = new THREE.Points(sparkGeo, this.evoSparkMat);
    this.roomGroup.add(this.evoSparks);

    this.scene.add(this.roomGroup);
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
    if (Math.abs(dx) > 4) this.dragMoved = true;
    this.dragStartX = ev.clientX;
    this.dragStartY = ev.clientY;

    this.targetLocalYaw += dx * 0.009;

    if (Math.round(this.progress) === 4 && this.dragMoved) {
      const normalized =
        ((this.targetLocalYaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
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
        this.pedestalTargetAngle = this.targetLocalYaw;
        this.updatePedestalTexture();
        this.options.onFacingSpin?.(nextFacing);
      }
    }
  };

  private onPointerUp = (): void => {
    this.isDragging = false;
  };

  public setProgress(progress: number): void {
    const prevChapter = Math.round(this.progress);
    this.progress = Math.max(0, Math.min(10, progress));
    if (Math.round(this.progress) !== prevChapter) {
      this.targetLocalYaw = 0;
    }
  }

  public setSlide(slideNumber: number): void {
    this.setProgress(slideNumber - 1);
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
    this.targetLocalYaw = angleMap[facing];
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
    this.evoTimer = 1.8;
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

  private animateHubRig(rig: HubRig | null, t: number, extraYaw: number, celebration = false): void {
    if (!rig) return;
    rig.group.rotation.y = extraYaw + (this.reducedMotion ? 0 : Math.sin(t * 0.25) * 0.14);
    if (!this.reducedMotion) {
      rig.coreCrystal.rotation.y = t * 0.7;
      rig.coreCrystal.position.y = 1.02 + Math.sin(t * 1.8) * 0.08;
    }
    rig.orbs.forEach((o) => {
      const a = o.angle + (this.reducedMotion ? 0 : t * o.speed);
      o.mesh.position.set(
        Math.cos(a) * o.ringRadius,
        0.92 + Math.sin(a) * Math.sin(o.yTilt) * o.ringRadius,
        Math.sin(a) * o.ringRadius
      );
    });
    rig.petSprites.forEach((p) => {
      p.mesh.quaternion.copy(this.camera.quaternion);
      if (!this.reducedMotion) {
        const bounce = celebration ? 0.095 : 0.045;
        p.mesh.position.y = p.baseY + Math.abs(Math.sin(t * 2.3 + p.phase)) * bounce;
      }
    });
  }

  private animate = (): void => {
    if (this.disposed || !this.renderer) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    this.localYaw += (this.targetLocalYaw - this.localYaw) * 0.1;

    const worldX = this.progress * CHAPTER_SPACING;
    const parallaxX = this.reducedMotion ? 0 : this.mouseX * 0.18;
    const parallaxY = this.reducedMotion ? 0 : -this.mouseY * 0.11;

    // Gentle camera Z & Y breathing per landmark chapter
    const dPedestal = Math.max(0, 1 - Math.abs(this.progress - 4));
    const dRoom = Math.max(0, 1 - Math.abs(this.progress - 6));
    const targetZ = 8.75 - dPedestal * 2.35 - dRoom * 2.15;
    const targetY = 2.05 - dPedestal * 0.45 + dRoom * 0.35 + parallaxY;
    const targetLookY = 0.25 + dPedestal * 0.18;

    this.camPosCurr.set(worldX + parallaxX, targetY, targetZ);
    this.lookAtCurr.set(worldX, targetLookY, 0);
    this.camera.position.copy(this.camPosCurr);
    this.camera.lookAt(this.lookAtCurr);
    this.fillLight.position.set(worldX - 4, 4, 4);

    // Subtle atmospheric sky temperature shift along the journey
    const bgHexes = [
      "#0c1220", // 1 Cover
      "#0d1424", // 2 Problem
      "#0e1824", // 3 Concept
      "#0f1726", // 4 Flow
      "#0c1322", // 5 3D Pets
      "#0e1624", // 6 Curriculum
      "#101729", // 7 3D Room (overridden when night)
      "#0d1526", // 8 Arch
      "#0c1220", // 9 Demo
      "#0f1724", // 10 Plan
      "#11172a", // 11 Finale
    ];
    const i0 = Math.floor(this.progress);
    const i1 = Math.min(10, i0 + 1);
    const frac = this.progress - i0;
    const targetBg = new THREE.Color(bgHexes[i0]).lerp(new THREE.Color(bgHexes[i1]), frac);

    if (dRoom > 0.35) {
      const roomLightMap: Record<
        RoomTime,
        { bg: string; win: string; shaft: string; shaftOp: number; lamp: number; amb: string; ambInt: number; key: string; keyInt: number }
      > = {
        morning: {
          bg: "#151d32",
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
          bg: "#101729",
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
          bg: "#191529",
          win: "#ff8c5a",
          shaft: "#ff9b5e",
          shaftOp: 0.22,
          lamp: 0.6,
          amb: "#c996b8",
          ambInt: 0.78,
          key: "#ff9a62",
          keyInt: 1.25,
        },
        night: {
          bg: "#090e1c",
          win: "#243b6b",
          shaft: "#8cb0ff",
          shaftOp: 0.08,
          lamp: 2.9,
          amb: "#6b82ba",
          ambInt: 0.56,
          key: "#7ca2e8",
          keyInt: 0.62,
        },
      };
      const rl = roomLightMap[this.roomTime];
      targetBg.lerp(new THREE.Color(rl.bg), dRoom);
      this.ambientLight.color.lerp(new THREE.Color(rl.amb), 0.1);
      this.ambientLight.intensity += (rl.ambInt - this.ambientLight.intensity) * 0.1;
      this.keyLight.color.lerp(new THREE.Color(rl.key), 0.1);
      this.keyLight.intensity += (rl.keyInt - this.keyLight.intensity) * 0.1;

      if (this.roomWindowPane) {
        (this.roomWindowPane.material as THREE.MeshBasicMaterial).color.lerp(new THREE.Color(rl.win), 0.1);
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
        const targetEm = this.roomTime === "night" ? 1.5 : this.roomTime === "sunset" ? 0.65 : 0.12;
        lm.emissiveIntensity += (targetEm - lm.emissiveIntensity) * 0.12;
      }
    } else {
      this.ambientLight.color.lerp(new THREE.Color("#8ea7db"), 0.08);
      this.ambientLight.intensity += (0.9 - this.ambientLight.intensity) * 0.08;
      this.keyLight.color.lerp(new THREE.Color("#ffe5b8"), 0.08);
      this.keyLight.intensity += (1.35 - this.keyLight.intensity) * 0.08;
    }

    (this.scene.background as THREE.Color).lerp(targetBg, 0.1);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(targetBg, 0.1);
    }

    // Highlight active story waypoint on horizon thread
    this.storyNodes.forEach((node, idx) => {
      const near = Math.max(0, 1 - Math.abs(this.progress - idx));
      const mat = node.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.25 + near * 0.7;
      const sc = 0.75 + near * 0.75;
      node.scale.setScalar(sc);
    });

    if (this.progress < 1.8) {
      this.animateHubRig(this.introHub, t, this.localYaw * 0.7, false);
    }
    if (this.progress > 8.2) {
      this.animateHubRig(this.finaleHub, t, this.localYaw * 0.7 + (this.reducedMotion ? 0 : t * 0.12), true);
    }

    if (this.progress > 2.2 && this.progress < 5.8) {
      if (this.pedestalDisc) {
        this.pedestalDisc.rotation.y += (this.pedestalTargetAngle - this.pedestalDisc.rotation.y) * 0.12;
      }
      if (this.pedestalBillboard) {
        this.pedestalBillboard.quaternion.copy(this.camera.quaternion);
        if (!this.reducedMotion) {
          this.pedestalBillboard.position.y = 1.15 + Math.sin(t * 2.4) * 0.05;
        }
      }
    }

    if (this.progress > 4.2 && this.progress < 7.8) {
      this.roomGroup.rotation.y = 0.44 + this.localYaw * 0.35;
      if (this.roomPetMesh) {
        this.roomPetMesh.quaternion.copy(this.camera.quaternion);
        if (!this.reducedMotion) {
          const hop = this.evoTimer > 0 ? 0.2 : 0.045;
          this.roomPetMesh.position.y = 0.65 + Math.abs(Math.sin(t * (this.evoTimer > 0 ? 8 : 2.5))) * hop;
        }
      }
      if (this.evoPillar && this.evoSparks && this.evoSparkMat) {
        const pm = this.evoPillar.material as THREE.MeshBasicMaterial;
        if (this.evoTimer > 0) {
          this.evoTimer = Math.max(0, this.evoTimer - dt);
          pm.opacity = Math.min(0.62, this.evoTimer * 0.48);
          this.evoPillar.rotation.y += dt * 3;
          this.evoSparkMat.opacity = Math.min(0.95, this.evoTimer * 0.75);
          const posAttr = this.evoSparks.geometry.getAttribute("position") as THREE.BufferAttribute;
          for (let i = 0; i < posAttr.count; i++) {
            const ang = this.evoSparkOffsets[i * 2] + t * 2.2;
            const rad = this.evoSparkOffsets[i * 2 + 1];
            const y = (posAttr.getY(i) + dt * 1.4) % 2.1;
            posAttr.setXYZ(i, 0.12 + Math.cos(ang) * rad, y, 0.25 + Math.sin(ang) * rad);
          }
          posAttr.needsUpdate = true;
        } else {
          pm.opacity = 0;
          this.evoSparkMat.opacity = 0;
        }
      }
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
