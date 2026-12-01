import * as THREE from "three";
import {
  renderPetToCanvas,
  type AnimState,
  type FacingDirection,
  type SpeciesId,
  type FormStage,
  type PetGenome,
} from "../../../../packages/pixel-engine/src/index";

const colors = {
  pine: "#386957",
  dark: "#303f37",
  sage: "#9caf8f",
  wall: "#cad1ab",
  wood: "#b48254",
  maple: "#dfb67c",
  walnut: "#885f46",
  cream: "#f3e4c4",
  red: "#ad5b49",
  blue: "#7797a0",
  brass: "#d2a24e",
  ink: "#293c38",
};
const emptyWearables = { head: null, face: null, back: null };
export function paintPet(
  canvas: HTMLCanvasElement,
  species: SpeciesId = "fox",
  form: FormStage = 2,
  state: AnimState = "idle",
  frame = 0,
  facing: FacingDirection = "front",
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const genome: PetGenome = {
    species,
    formStage: form,
    paletteId: species === "dragon" ? "cobalt" : "default",
    rarity: form === 3 ? "shiny" : form === 1 ? "common" : "rare",
    traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "bright", effect: "none" },
    archetype: "동반자",
  };
  renderPetToCanvas(ctx, genome, emptyWearables, state, frame, 1, facing);
}

const textures = new Map<string, THREE.CanvasTexture>();
function spriteFrame(
  species: SpeciesId,
  form: FormStage,
  state: AnimState,
  frame: number,
  facing: FacingDirection,
) {
  const key = [species, form, state, frame, facing].join("/");
  let texture = textures.get(key);
  if (!texture) {
    const image = document.createElement("canvas");
    image.width = image.height = 64;
    paintPet(image, species, form, state, frame, facing);
    texture = new THREE.CanvasTexture(image);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    textures.set(key, texture);
  }
  return texture;
}
const cube = new THREE.BoxGeometry(1, 1, 1);
type Color = string;
type Box = {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: Color;
  rz: number;
  ry: number;
  rx: number;
};
class Model {
  group = new THREE.Group();
  boxes: Box[] = [];
  pets: THREE.Sprite[] = [];
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: Color,
    rz = 0,
    ry = 0,
    rx = 0,
  ) {
    this.boxes.push({ x, y, z, w, h, d, color, rz, ry, rx });
  }
  finish() {
    const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(cube, material, this.boxes.length);
    const transform = new THREE.Object3D();
    this.boxes.forEach((b, i) => {
      transform.position.set(b.x, b.y, b.z);
      transform.scale.set(b.w, b.h, b.d);
      transform.rotation.set(b.rx, b.ry, b.rz);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
      mesh.setColorAt(i, new THREE.Color(b.color));
    });
    this.group.add(mesh);
  }
  cylinder(
    x: number,
    y: number,
    z: number,
    top: number,
    bottom: number,
    h: number,
    color: Color,
    sides = 12,
  ) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(top, bottom, h, sides),
      new THREE.MeshLambertMaterial({ color, flatShading: true }),
    );
    mesh.position.set(x, y, z);
    this.group.add(mesh);
  }
  pet(x: number, ground: number, z: number, size: number, form: FormStage = 2, species: SpeciesId = "fox") {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: spriteFrame(species, form, "idle", 0, "front"),
        transparent: true,
        alphaTest: 0.25,
        depthWrite: false,
      }),
    );
    sprite.position.set(x, ground + size * 0.5, z);
    sprite.scale.set(size, size, 1);
    sprite.userData = { base: sprite.position.clone(), size, form, species };
    this.group.add(sprite);
    this.pets.push(sprite);
    return sprite;
  }
}

function contactTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 63);
  g.addColorStop(0, "rgba(46,57,44,.32)");
  g.addColorStop(0.48, "rgba(47,60,46,.20)");
  g.addColorStop(1, "rgba(47,60,46,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
function shadow(m: Model, tex: THREE.Texture, x: number, y: number, z: number, w: number, d: number) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  m.group.add(mesh);
}

function floor(m: Model, w: number, d: number) {
  m.box(0, -0.1, 0, w + 0.04, 0.24, d + 0.04, colors.walnut);
  m.box(0, 0.04, 0, w, 0.08, d, colors.maple);
  const boards = 10,
    colorsOfWood = ["#c89d70", "#d8af7d", "#ce9f6c", "#dcb483"];
  for (let i = 0; i < boards; i++) {
    const z = -d / 2 + ((i + 0.5) * d) / boards;
    const split = ((i % 3) - 1) * 0.67,
      left = w / 2 + split;
    m.box(-w / 2 + left / 2, 0.092, z, left - 0.019, 0.025, d / boards - 0.018, colorsOfWood[i % 4]);
    m.box(
      split + (w / 2 - split) / 2,
      0.092,
      z,
      w / 2 - split - 0.019,
      0.025,
      d / boards - 0.018,
      colorsOfWood[(i + 1) % 4],
    );
  }
}
function book(m: Model, x: number, y: number, z: number, w: number, h: number, d: number, col: string) {
  m.box(x, y + 0.02, z, w, 0.04, d, col);
  m.box(x, y + h * 0.5 + 0.02, z, w * 0.97, h, d * 0.97, colors.cream);
  m.box(x, y + h + 0.035, z, w, 0.035, d, col);
  m.box(x - w / 2 + 0.018, y + h * 0.5 + 0.02, z, 0.04, h + 0.045, d, col);
}
function plant(m: Model, x: number, y: number, z: number, scale: number) {
  m.cylinder(x, y + 0.18 * scale, z, 0.25 * scale, 0.17 * scale, 0.36 * scale, colors.red);
  m.cylinder(x, y + 0.37 * scale, z, 0.28 * scale, 0.27 * scale, 0.1 * scale, colors.red);
  m.cylinder(x, y + 0.424 * scale, z, 0.225 * scale, 0.225 * scale, 0.018 * scale, colors.walnut);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4,
      dx = Math.sin(a),
      dz = Math.cos(a),
      h = (0.46 + (i % 3) * 0.1) * scale;
    m.box(
      x + dx * 0.11 * scale,
      y + 0.43 * scale + h * 0.38,
      z + dz * 0.11 * scale,
      0.055 * scale,
      h * 0.8,
      0.055 * scale,
      colors.pine,
      -dx * 0.23,
      0,
      dz * 0.23,
    );
    m.box(
      x + dx * 0.21 * scale,
      y + 0.43 * scale + h * 0.68,
      z + dz * 0.21 * scale,
      0.2 * scale,
      0.4 * scale,
      0.09 * scale,
      i % 2 ? colors.pine : "#779763",
      -dx * 0.68,
      a,
      dz * 0.32,
    );
  }
}
function desk(m: Model, x: number, z: number, w: number, d: number, y: number) {
  for (const dx of [-1, 1])
    for (const dz of [-1, 1])
      m.box(x + dx * (w / 2 - 0.12), y * 0.48, z + dz * (d / 2 - 0.1), 0.12, y, 0.12, colors.walnut);
  m.box(x, y + 0.01, z, w, 0.14, d, colors.maple);
  m.box(x, y - 0.13, z + 0.05, w - 0.19, 0.18, d - 0.17, colors.wood);
}
function rug(m: Model, x: number, z: number, w: number, d: number) {
  m.box(x, 0.123, z, w, 0.034, d, colors.cream);
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 8; j++) {
      const c = (i % 2) + (j % 2),
        t = ["#d2d6a5", "#9bb38a", "#648c75"][c];
      m.box(
        x - w / 2 + ((i + 0.5) * w) / 12,
        0.151,
        z - d / 2 + ((j + 0.5) * d) / 8,
        w / 12 + 0.001,
        0.018,
        d / 8 + 0.001,
        t,
      );
    }
  for (let i = 0; i < 16; i++)
    for (const s of [-1, 1])
      m.box(
        x - w / 2 + ((i + 0.5) * w) / 16,
        0.126,
        z + s * (d / 2 + 0.042),
        0.042,
        0.035,
        0.085,
        colors.cream,
      );
}
function room(m: Model, tex: THREE.Texture) {
  floor(m, 4.8, 3.7);
  m.box(0, 1.36, -1.82, 4.82, 2.73, 0.16, colors.wall);
  m.box(-2.35, 0.87, 0, 0.14, 1.74, 3.64, "#a8b899");
  m.box(0, 2.76, -1.82, 4.88, 0.1, 0.22, colors.maple);
  m.box(-2.35, 1.78, 0, 0.21, 0.1, 3.69, colors.maple);
  for (let i = 0; i < 15; i++) m.box(-2.27 + i * 0.325, 0.41, -1.71, 0.014, 0.65, 0.028, "#97a487");
  for (let i = 0; i < 11; i++) m.box(-2.265, 0.41, -1.6 + i * 0.32, 0.022, 0.65, 0.016, "#8e9e84");
  m.box(0, 0.77, -1.7, 4.7, 0.085, 0.085, "#9eae8f");
  m.box(-2.25, 0.77, 0, 0.09, 0.085, 3.6, "#879e82");
  m.box(0, 0.2, -1.68, 4.7, 0.17, 0.1, colors.wood);
  m.box(-2.23, 0.2, 0, 0.1, 0.17, 3.5, colors.wood);
  // Deep window reveal, sash, paper sky and cloud reflections.
  m.box(0.16, 1.8, -1.67, 2.05, 1.46, 0.14, colors.walnut);
  m.box(0.16, 1.8, -1.58, 1.86, 1.27, 0.09, "#85acb4");
  m.box(0.16, 1.46, -1.525, 1.82, 0.52, 0.012, "#b2cfca");
  m.box(-0.33, 1.99, -1.52, 0.49, 0.09, 0.016, "#e1e9d6");
  m.box(-0.27, 2.06, -1.52, 0.25, 0.08, 0.016, "#e1e9d6");
  m.box(0.56, 1.85, -1.52, 0.4, 0.07, 0.016, "#d1e0d1");
  m.box(0.16, 1.8, -1.49, 0.065, 1.34, 0.11, colors.cream);
  m.box(0.16, 1.8, -1.49, 1.94, 0.065, 0.11, colors.cream);
  m.box(0.16, 1.092, -1.51, 2.18, 0.09, 0.38, colors.maple);
  // A little botanical print on the wall uses the same pigment as the plant.
  m.box(1.72, 1.91, -1.68, 0.54, 0.7, 0.08, colors.walnut);
  m.box(1.72, 1.91, -1.63, 0.43, 0.58, 0.035, colors.cream);
  m.box(1.72, 1.88, -1.606, 0.028, 0.32, 0.012, colors.pine, 0.12);
  m.box(1.66, 1.92, -1.6, 0.12, 0.057, 0.012, colors.pine, -0.4);
  m.box(1.78, 1.99, -1.6, 0.12, 0.058, 0.012, colors.pine, 0.4);
  rug(m, 0.27, 0.42, 2.55, 1.61);
  desk(m, 0.48, -1.02, 2.36, 0.83, 0.86);
  book(m, 0.45, 0.947, -1.01, 0.6, 0.055, 0.38, colors.red);
  book(m, 0.4, 1.045, -1.02, 0.48, 0.04, 0.32, colors.pine);
  m.cylinder(1.17, 1.07, -0.99, 0.105, 0.085, 0.24, colors.cream);
  m.cylinder(1.17, 1.195, -0.99, 0.08, 0.08, 0.012, colors.walnut);
  // A reading lamp, a stool, a shelf at seated eye height.
  m.cylinder(-0.42, 0.97, -1.07, 0.19, 0.2, 0.07, colors.pine);
  m.box(-0.42, 1.22, -1.07, 0.05, 0.48, 0.05, colors.brass);
  m.cylinder(-0.42, 1.5, -1.07, 0.12, 0.27, 0.19, colors.pine);
  desk(m, 0.85, -0.21, 0.54, 0.45, 0.46);
  m.box(-1.72, 0.53, -0.93, 0.8, 0.86, 0.66, colors.wood);
  m.box(-1.72, 0.53, -0.58, 0.67, 0.66, 0.025, colors.walnut);
  for (let i = 0; i < 5; i++)
    m.box(
      -2.0 + i * 0.125,
      0.45,
      -0.54,
      0.1,
      0.48 + (i % 2) * 0.12,
      0.23,
      [colors.sage, colors.red, colors.cream, colors.blue, colors.pine][i],
      i === 4 ? -0.1 : 0,
    );
  plant(m, -1.65, 1.0, -0.89, 0.66);
  plant(m, 1.87, 0.11, -0.85, 1.07);
  shadow(m, tex, 0.32, 0.168, 0.6, 1.35, 0.64);
  m.pet(0.32, 0.125, 0.65, 1.7);
  shadow(m, tex, 0.35, -0.24, 0.12, 7.0, 5.5);
}

function calendar(m: Model, tex: THREE.Texture) {
  const board = colors.pine;
  m.box(0, 0.1, 0, 3.85, 0.2, 1.62, board);
  m.box(0, 1.27, -0.45, 3.67, 2.33, 0.17, board, 0, 0, -0.1);
  m.box(0, 1.28, -0.23, 3.49, 2.2, 0.12, colors.cream, 0, 0, -0.1);
  m.box(0, 2.2, -0.14, 3.49, 0.39, 0.1, colors.red, 0, 0, -0.1);
  for (let c = 0; c < 6; c++) {
    m.box(-1.47 + c * 0.58, 2.43, -0.23, 0.09, 0.28, 0.18, colors.ink);
    for (let row = 0; row < 3; row++) {
      const x = -1.43 + c * 0.56,
        y = 1.78 - row * 0.46,
        z = -0.095 + (1.8 - y) * 0.1;
      m.box(x, y, z, 0.34, 0.3, 0.035, row === 2 && c > 1 ? "#d8d3bc" : "#bdc9ae");
      if (row < 1 || (row === 1 && c < 3)) {
        m.box(x - 0.055, y - 0.014, z + 0.027, 0.052, 0.12, 0.018, board, 0.78);
        m.box(x + 0.036, y + 0.022, z + 0.029, 0.051, 0.2, 0.018, board, -0.63);
      }
    }
  }
  book(m, 1.48, 0.07, 0.77, 1.15, 0.11, 0.76, colors.red);
  book(m, 1.52, 0.235, 0.75, 0.92, 0.07, 0.62, colors.sage);

  shadow(m, tex, 0, -0.038, 0.1, 5.8, 3.6);
}
function computer(m: Model, tex: THREE.Texture) {
  m.box(0, 0.05, 0, 4.8, 0.2, 3.04, colors.walnut);
  m.box(0, 0.18, 0, 4.86, 0.12, 3.06, colors.maple);
  const x = -0.4,
    z = -0.48;
  m.box(x, 0.33, z, 1.32, 0.18, 0.74, colors.dark);
  m.box(x, 0.63, z, 0.29, 0.58, 0.3, colors.sage);
  m.box(x, 1.59, z, 2.9, 1.94, 0.29, "#adb39b");
  m.box(x, 1.62, z + 0.17, 2.66, 1.58, 0.07, colors.ink);
  m.box(x, 1.62, z + 0.213, 2.49, 1.41, 0.018, "#606f64");
  m.box(x, 0.96, z + 0.196, 0.07, 0.035, 0.09, colors.brass);
  m.box(-0.31, 0.34, 0.69, 1.62, 0.12, 0.56, colors.cream);
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 11; c++)
      m.box(
        -1.02 + c * 0.14,
        0.416,
        0.52 + 0.15 * r,
        0.102,
        0.032,
        0.09,
        r === 2 && c > 1 && c < 8 ? colors.sage : colors.blue,
      );
  plant(m, -1.89, 0.25, -0.66, 0.75);
  book(m, 1.53, 0.26, -0.87, 0.82, 0.08, 0.66, colors.red);
  shadow(m, tex, 1.37, 0.255, 0.45, 1.18, 0.75);
  m.pet(1.37, 0.25, 0.48, 1.52);
  shadow(m, tex, 0, -0.07, 0.06, 6.6, 4.5);
}
function memories(m: Model, tex: THREE.Texture) {
  floor(m, 4.18, 2.75);
  m.box(0, 1.52, -0.95, 3.62, 2.62, 0.18, colors.walnut);
  m.box(0, 1.52, -0.84, 3.46, 2.45, 0.05, "#c39c72");
  m.box(0, 2.55, -0.78, 3.2, 0.025, 0.04, colors.pine, -0.045);
  // Two mounted keepsakes: an open study book and a walk in the hills.
  const cards: THREE.Group[] = [];
  [-0.84, 0.76].forEach((x, i) => {
    const card = new Model();
    const y = i ? 1.61 : 1.73;
    card.box(x, y, -0.72, 1.19, 1.48, 0.09, colors.cream, i ? 0.045 : -0.055);
    card.box(x, y + 0.12, -0.655, 1.0, 0.95, 0.033, i ? "#91afa9" : "#8caa98");
    if (i) {
      card.box(x, y - 0.12, -0.626, 0.98, 0.43, 0.02, colors.sage);
      card.box(x - 0.16, y - 0.05, -0.605, 0.48, 0.39, 0.02, colors.pine, 0.45);
      card.box(x + 0.25, y + 0.41, -0.6, 0.18, 0.18, 0.02, colors.brass);
    } else {
      card.box(x - 0.18, y + 0.07, -0.62, 0.37, 0.43, 0.02, colors.cream, 0.12);
      card.box(x + 0.18, y + 0.07, -0.62, 0.37, 0.43, 0.02, colors.cream, -0.12);
      for (let j = 0; j < 3; j++)
        card.box(x + 0.17, y + 0.18 - j * 0.1, -0.6, 0.21, 0.021, 0.016, colors.sage, -0.12);
    }
    card.finish();
    const pivot = new THREE.Group();
    pivot.position.set(x, y + 0.72, -0.7);
    card.group.position.copy(pivot.position).multiplyScalar(-1);
    pivot.add(card.group);
    m.group.add(pivot);
    cards.push(pivot);
    m.box(x - 0.09, y + 0.76, -0.647, 0.14, 0.29, 0.09, colors.maple, 0.07);
  });
  rug(m, 0.38, 0.53, 2.52, 1.03);
  shadow(m, tex, 0.2, 0.17, 0.6, 1.4, 0.75);
  m.pet(0.2, 0.14, 0.62, 1.47);
  plant(m, -1.52, 0.11, -0.15, 0.83);
  shadow(m, tex, 0, -0.24, 0.18, 6.6, 4.5);
  return cards;
}

const clamp = THREE.MathUtils.clamp,
  lerp = THREE.MathUtils.lerp;
const ease = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b);
function band(t: number, a: number, b: number, c: number, d: number) {
  return ease(a, b, t) * (1 - ease(c, d, t));
}
function place(m: Model, amount: number, x: number, y: number, z: number, scale = 1) {
  m.group.visible = amount > 0.001;
  m.group.scale.setScalar(Math.max(0.0001, amount * scale));
  m.group.position.set(x, y, z);
}
function makeModel(build: (m: Model) => void) {
  const m = new Model();
  build(m);
  m.finish();
  return m;
}
function pedestal(m: Model, hub: boolean) {
  m.cylinder(0, 0.06, 0, hub ? 1.92 : 1.44, hub ? 1.82 : 1.33, 0.18, colors.walnut, 40);
  m.cylinder(0, 0.18, 0, hub ? 1.86 : 1.39, hub ? 1.91 : 1.43, 0.065, colors.brass, 40);
  m.cylinder(0, 0.27, 0, hub ? 1.82 : 1.35, hub ? 1.85 : 1.38, 0.14, colors.pine, 40);
  if (hub) {
    const pets: SpeciesId[] = ["fox", "shiba", "dragon", "spirit"];
    pets.forEach((sp, i) => {
      const a = (i * Math.PI) / 2 + 0.35,
        x = Math.sin(a) * 1.12,
        z = Math.cos(a) * 1.12;
      m.cylinder(x, 0.37, z, 0.48, 0.5, 0.065, colors.sage, 20);
      m.pet(x, 0.38, z, 1.34, 2, sp);
    });
    m.cylinder(0, 0.44, 0, 0.27, 0.4, 0.18, colors.brass);
  } else {
    m.cylinder(0, 0.36, 0, 1.12, 1.17, 0.06, "#a8bba4", 40);
    m.pet(0, 0.39, 0, 2.2, 1);
  }
}
function notebook(m: Model) {
  desk(m, 0, 0, 3.8, 2.15, 0.23);
  book(m, -0.05, 0.32, 0, 2.77, 0.09, 1.54, colors.pine);
  for (const side of [-1, 1]) {
    m.box(side * 0.65, 0.51, 0, 1.29, 0.08, 1.45, colors.cream, side * 0.055);
    for (let r = 0; r < 5; r++)
      m.box(
        side * 0.66,
        0.565 + side * 0.002,
        0.52 - r * 0.22,
        0.87 - (r % 2) * 0.23,
        0.015,
        0.025,
        colors.sage,
        side * 0.055,
      );
  }
  m.box(0.63, 0.62, 0.08, 0.11, 0.1, 1.52, colors.brass, 0, 0.52);
  m.box(0.98, 0.62, 0.72, 0.07, 0.07, 0.16, colors.walnut, 0, 0.52);
}
function proof(m: Model, index: number) {
  m.cylinder(0, 0.05, 0, 0.78, 0.72, 0.12, colors.sage, 22);
  if (index === 0) {
    book(m, -0.21, 0.13, 0.13, 0.75, 0.16, 0.65, colors.pine);
    m.cylinder(0.32, 0.36, -0.03, 0.27, 0.27, 0.28, colors.red);
    m.cylinder(0.32, 0.52, -0.03, 0.195, 0.195, 0.045, colors.cream);
    m.box(0.32, 0.55, -0.03, 0.035, 0.02, 0.25, colors.ink, 0, 0.45);
  } else if (index === 1) {
    for (let i = 0; i < 3; i++) {
      const h = 0.17 * (i + 1);
      m.box(-0.36 + i * 0.32, 0.12 + h / 2, 0, 0.34, h, 0.77, i % 2 ? colors.pine : colors.wood);
    }
    m.box(0.32, 0.71, 0, 0.31, 0.14, 0.49, colors.red);
    m.box(0.32, 0.67, 0.24, 0.31, 0.06, 0.19, colors.cream);
  } else {
    m.box(0, 0.55, -0.14, 0.94, 0.84, 0.1, colors.cream);
    m.box(0, 0.91, -0.07, 0.94, 0.15, 0.07, colors.red);
    for (let i = 0; i < 6; i++)
      m.box(-0.3 + (i % 3) * 0.3, 0.69 - Math.floor(i / 3) * 0.2, -0.06, 0.16, 0.11, 0.02, colors.sage);
    m.box(0.15, 0.15, 0.23, 0.6, 0.045, 0.56, colors.cream);
    for (let i = 0; i < 3; i++) m.box(0.14, 0.18, 0.09 + i * 0.12, 0.32, 0.015, 0.02, colors.ink);
  }
}
// Authored camera knots include the moment between the two reading positions.
// Each coordinate is in the shared room space; the desk's display contains the original room.
type Pose = [number, number[], number[], number, number, number];
const poses: Pose[] = [
  [0, [6.1, 5.7, 8.3], [0, 1.05, 0], 31, 0.735, 0.48],
  [0.45, [3.9, 3.55, 6.5], [0.03, 1.27, -0.42], 29, 0.53, 0.5],
  [1, [2.2, 2.6, 6.85], [0.18, 1.06, -0.4], 31, 0.73, 0.46],
  [1.5, [-2.0, 5, 6.3], [0.2, 0.92, -0.25], 32, 0.5, 0.5],
  [2, [3.4, 5.2, 7], [0.1, 0.74, 0.05], 31, 0.74, 0.48],
  [2.5, [5.5, 6.7, 6.8], [-0.15, 1, -0.55], 35, 0.5, 0.48],
  [3, [4.4, 3.65, 7.6], [0, 1.02, -0.2], 34, 0.75, 0.48],
  [3.5, [2.4, 2.44, 5.5], [-0.18, 1, -0.38], 33, 0.51, 0.5],
  [4, [2.3, 2.6, 5.9], [0.12, 1.28, 0.44], 30, 0.75, 0.395],
  [4.5, [0.62, 1.95, 4.9], [0.02, 1.34, 0.06], 29, 0.53, 0.5],
  [5, [3.1, 3.15, 7.6], [0, 1.06, 0.06], 34, 0.745, 0.48],
  [5.5, [4.8, 4.45, 9.0], [0, 1.08, 0], 35, 0.5, 0.5],
  [6, [4.8, 6.9, 8.75], [1.78, 0.49, 0.81], 35, 0.885, 0.65],
  [6.5, [2.7, 4.6, 7.6], [1.75, 0.58, 0.6], 32, 0.5, 0.5],
  [7, [3.1, 3.86, 7.9], [1.68, 0.55, 0.22], 33, 0.86, 0.58],
  [7.5, [0, 3.8, 7.55], [0.9, 1.1, -0.48], 33, 0.52, 0.48],
  [8, [4.2, 3.85, 7.55], [0.15, 1.24, -0.25], 32, 0.75, 0.48],
  [8.5, [-1.0, 3.12, 6.65], [0.1, 1.48, -0.35], 30, 0.52, 0.49],
  [9, [3.6, 4.9, 8.2], [0, 1, 0.08], 34, 0.75, 0.48],
  [9.5, [4.8, 6.7, 8.6], [0, 1.0, 0], 32, 0.54, 0.5],
  [10, [7.8, 7.0, 10.6], [0, 0.92, 0], 35, 0.862, 0.69],
];
function path3(column: 1 | 2) {
  return new THREE.CatmullRomCurve3(
    poses.map((k) => new THREE.Vector3().fromArray(k[column])),
    false,
    "catmullrom",
    0.4,
  );
}
export function createStage(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!context) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(32, 1, 0.1, 90);
  const ambient = new THREE.HemisphereLight("#fff7e5", "#b4bcaa", 1.5);
  const sun = new THREE.DirectionalLight("#ffebce", 2.3);
  sun.position.set(-3, 7, 5);
  const fill = new THREE.DirectionalLight("#c8e0e9", 0.7);
  fill.position.set(6, 3, -4);
  scene.add(ambient, sun, fill);
  const tex = contactTexture();
  const study = makeModel((m) => room(m, tex)),
    planner = makeModel((m) => calendar(m, tex));
  const hub = makeModel((m) => pedestal(m, true)),
    plinth = makeModel((m) => pedestal(m, false));
  const mac = makeModel((m) => computer(m, tex)),
    diary = makeModel(notebook);
  const proofs = [0, 1, 2].map((i) => makeModel((m) => proof(m, i)));
  let photos: THREE.Group[] = [];
  const board = makeModel((m) => {
    photos = memories(m, tex);
  });
  const models = [study, hub, plinth, mac, diary, ...proofs, board];
  scene.add(...models.map((m) => m.group));
  study.group.add(planner.group);
  // On the live window, emissive sky, pixel stars and the lamp all share one daylight parameter.
  const skyMat = new THREE.MeshBasicMaterial(),
    sky = new THREE.Mesh(new THREE.PlaneGeometry(1.82, 1.25), skyMat);
  sky.position.set(0.16, 1.8, -1.509);
  study.group.add(sky);
  const daylight = new THREE.Color("#a5cbd0"),
    darkness = new THREE.Color("#263550");
  const stars = makeModel((m) => {
    for (const [x, y] of [
      [-0.52, 2.1],
      [-0.36, 1.82],
      [-0.15, 2.27],
      [0.33, 1.69],
      [0.64, 1.91],
      [0.87, 2.12],
    ])
      m.box(x, y, -1.504, 0.038, 0.038, 0.008, colors.cream);
    m.box(0.48, 2.1, -1.503, 0.18, 0.16, 0.008, "#fbdf9f");
    m.box(0.55, 2.16, -1.494, 0.12, 0.1, 0.008, "#263550");
  });
  stars.group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) o.material = new THREE.MeshBasicMaterial();
  });
  study.group.add(stars.group);
  const dayClouds = makeModel((m) => {
    m.box(-0.27, 1.98, -1.502, 0.42, 0.074, 0.008, "#e9eff0");
    m.box(-0.19, 2.04, -1.502, 0.21, 0.07, 0.008, "#e9eff0");
  });
  study.group.add(dayClouds.group);
  const lamp = new THREE.PointLight("#ffc477", 0, 6, 1.6);
  lamp.position.set(-0.41, 1.36, -0.92);
  study.group.add(lamp);
  const bulbMat = new THREE.MeshBasicMaterial({ color: "#ffe6a6" }),
    bulb = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), bulbMat);
  bulb.position.copy(lamp.position);
  study.group.add(bulb);
  const blendPet = plinth.pets[0].clone();
  blendPet.material = plinth.pets[0].material.clone();
  blendPet.material.alphaTest = 0.005;
  plinth.pets[0].material.alphaTest = 0.005;
  blendPet.renderOrder = 1;
  plinth.group.add(blendPet);
  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.21),
    new THREE.MeshBasicMaterial({ color: "#d9df94" }),
  );
  beacon.position.y = 0.78;
  hub.group.add(beacon);
  const beaconLight = new THREE.PointLight("#ebdb9a", 1.0, 3);
  beaconLight.position.y = 0.95;
  hub.group.add(beaconLight);
  const motes = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const chip = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.045, 0.045),
      new THREE.MeshBasicMaterial({ color: i % 2 ? colors.brass : colors.sage }),
    );
    motes.add(chip);
  }
  plinth.group.add(motes);
  const arc = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.48, 1.37, -0.23),
    new THREE.Vector3(1.44, 2.18, -0.07),
    new THREE.Vector3(1.32, 0.65, 0.49),
  );
  const wire = new THREE.Mesh(
    new THREE.TubeGeometry(arc, 26, 0.009, 6, false),
    new THREE.MeshBasicMaterial({ color: "#c0d7a1" }),
  );
  const pulse = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.068),
    new THREE.MeshBasicMaterial({ color: "#fff1af" }),
  );
  mac.group.add(wire, pulse);
  const track = path3(1),
    aim = path3(2),
    look = new THREE.Vector3(),
    delta = new THREE.Vector3();
  const orbitAxis = new THREE.Vector3(0, 1, 0),
    projected = new THREE.Vector3();
  let width = 0,
    height = 0,
    stats = {},
    frames = 0;
  const daySun = new THREE.Color("#ffebce"),
    nightSun = new THREE.Color("#9baecb");
  function render(
    t: number,
    sec: number,
    controls: {
      intro: number;
      turn: number;
      pointerX: number;
      pointerY: number;
      night: number;
      form: number;
      reduced: boolean;
    },
  ) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (w !== width || h !== height) {
      renderer.setSize(w, h, false);
      width = w;
      height = h;
    }
    const clock = controls.reduced ? 0 : sec;
    const calendarFocus = band(t, 0.14, 0.91, 1.08, 1.69),
      hubAmount = band(t, 1.15, 1.97, 2.12, 2.86);
    const plinthAmount = band(t, 3.54, 3.97, 4.2, 4.75),
      monitorAmount = band(t, 4.58, 5.06, 5.62, 5.99);
    const fold = ease(4.45, 5.0, t) * (1 - ease(9.24, 9.84, t));
    const deskAmount = band(t, 5.62, 6, 6.28, 6.92),
      domainAmount = band(t, 6.32, 6.96, 7.25, 7.8);
    const memoryAmount = band(t, 7.38, 7.99, 8.61, 9.12),
      demoAmount = band(t, 8.62, 9.1, 9.26, 9.85);
    const restRoom = 1 - ease(5.65, 6.0, t) * (1 - ease(8.61, 9.0, t));
    const roomPresence = restRoom * (1 - hubAmount * 0.995) * (1 - plinthAmount * 0.995);
    const closing = ease(9.25, 10, t);
    const roomScale =
      roomPresence * (1 - 0.34 * calendarFocus) * lerp(1, 0.435, fold) * lerp(1, 0.71, closing);
    study.group.visible = roomScale > 0.004;
    study.group.position.set(-0.4 * fold, 0.97 * fold, 0.05 * fold);
    study.group.scale.set(
      Math.max(0.0001, roomScale),
      Math.max(0.0001, roomScale),
      Math.max(0.0001, roomScale * lerp(1, 0.24, fold)),
    );
    study.group.rotation.y = -0.025 * fold;
    planner.group.scale.setScalar(lerp(0.15, 0.91, calendarFocus));
    planner.group.position.set(0.84 - 0.5 * calendarFocus, 0.93, -1.0 + 0.43 * calendarFocus);
    place(hub, hubAmount, 0.1, 0, 0.05);
    hub.group.rotation.y = 0.18 * t + Math.sin(clock * 0.16) * 0.15;
    beacon.position.y = 0.8 + Math.sin(clock * 1.6) * 0.06;
    beacon.rotation.y = clock * 0.4;
    place(plinth, plinthAmount, 0.1, 0, 0.4);
    plinth.group.rotation.y = (t - 4) * 0.8;
    place(mac, Math.max(monitorAmount, demoAmount), 0, 0, -1.4 * (1 - fold));
    place(diary, deskAmount, 1.75, 0, 0.8, 0.79);
    proofs.forEach((m, i) => {
      const dx = i - 1;
      place(
        m,
        domainAmount,
        1.7 + dx * 0.89,
        0.16 + Math.sin(clock * 0.95 + i) * 0.04,
        0.2 + Math.abs(dx) * 0.32,
        0.72,
      );
    });
    place(board, memoryAmount, 0.15, 0, -0.2);
    photos.forEach((photo, i) => {
      const settle = ease(7.37 + i * 0.075, 8.18 + i * 0.1, t);
      photo.rotation.z = (1 - settle) * (0.42 - i * 0.86) + Math.sin(clock * 0.65 + i) * 0.014;
      photo.rotation.x = (1 - settle) * 0.34;
    });
    const night = clamp(
      controls.night * band(t, 2.54, 2.96, 3.52, 3.97) +
        band(t, 3.04, 3.49, 3.59, 3.99) +
        fold * monitorAmount * 0.3,
      0,
      1,
    );
    const cool = calendarFocus * 0.26;
    ambient.intensity = 1.45 - night * 1.16;
    sun.intensity = 2.15 - night * 2.04 - cool * 0.5;
    fill.intensity = 0.65 - night * 0.3;
    sun.color.copy(daySun).lerp(nightSun, Math.max(night, cool));
    sun.position.set(-3 + Math.sin(t * 0.64) * 1.35, 6.7 - night * 4.8, 4.3);
    skyMat.color.copy(daylight).lerp(darkness, night);
    lamp.intensity = night * 5.6;
    bulb.scale.setScalar(0.1 + 0.9 * night);
    stars.group.scale.setScalar(0.001 + 0.999 * night);
    stars.group.position.set(0.46 * (1 - night), 2.1 * (1 - night), -1.505 * (1 - night));
    dayClouds.group.scale.setScalar(1 - 0.999 * night);
    dayClouds.group.position.set(-0.25 * night, 2.0 * night, -1.502 * night);
    const autoForm = lerp(1, 2, ease(3.62, 4, t)) + ease(4, 4.38, t);
    const evolution = clamp(autoForm + (controls.form - 2) * band(t, 3.7, 3.99, 4.12, 4.42), 1, 3);
    motes.children.forEach((chip, i) => {
      const a = i * 2.4 + clock * 0.48;
      chip.position.set(
        Math.sin(a) * 1.0,
        0.73 + (i % 3) * 0.29 + Math.sin(a * 2) * 0.07,
        Math.cos(a) * 0.71,
      );
    });
    arc.getPointAt((clock * 0.56) % 1, pulse.position);
    const cameraT = (() => {
      let i = 0;
      while (i < poses.length - 2 && poses[i + 1][0] < t) i++;
      return i + clamp((t - poses[i][0]) / (poses[i + 1][0] - poses[i][0]), 0, 1);
    })();
    const j = Math.min(poses.length - 2, Math.floor(cameraT)),
      blend = ease(0, 1, cameraT - j);
    const knot = (i: 3 | 4 | 5) => lerp(poses[j][i], poses[j + 1][i], blend);
    const u = cameraT / (poses.length - 1);
    track.getPoint(u, camera.position);
    aim.getPoint(u, look);
    const portrait = w / h < 1.06,
      anchor = portrait ? 0.5 : knot(4),
      anchorY = portrait ? 0.51 : knot(5);
    delta
      .copy(camera.position)
      .sub(look)
      .applyAxisAngle(orbitAxis, controls.turn * 0.45 + controls.pointerX * 0.047 + controls.intro * 0.28);
    delta.y += controls.pointerY * 0.14 + controls.intro * 0.51;
    const resting = Math.cos(t * Math.PI) ** 4;
    delta.multiplyScalar(1 + resting * 0.13 + controls.intro * 0.12);
    if (!portrait && w / h < 1.87) delta.multiplyScalar(1.87 / (w / h));
    if (portrait) delta.multiplyScalar(1.22);
    camera.position.copy(look).add(delta);
    camera.aspect = w / h;
    camera.fov = knot(3);
    camera.setViewOffset(w, h, w * (0.5 - anchor), h * (0.5 - anchorY), w, h);
    camera.lookAt(look);
    camera.updateMatrixWorld();
    let observedFrame = 0,
      direction: FacingDirection = "front",
      state: AnimState = "idle";
    for (const model of models) {
      if (!model.group.visible) continue;
      model.pets.forEach((pet, i) => {
        const base = pet.userData.base,
          isMac = model === mac,
          isBoard = model === board;
        const cycle = clock % 7.2;
        const mode: AnimState = isMac ? (cycle < 4 ? "walk" : "happy") : isBoard ? "happy" : "idle";
        const facing: FacingDirection = isMac
          ? cycle < 2
            ? "right"
            : cycle < 4
              ? "left"
              : "front"
          : model === hub
            ? (["front", "left", "back", "right"] as const)[(i + Math.floor((clock + 1) / 5)) % 4]
            : controls.turn > 0.65
              ? "left"
              : t > 0.6 && t < 1.57
                ? "back"
                : "front";
        const frame = Math.floor(clock * (mode === "idle" ? 2 : 5)) % (mode === "idle" ? 2 : 4);
        pet.material.map = spriteFrame(
          pet.userData.species,
          model === plinth ? (Math.floor(evolution) as FormStage) : pet.userData.form,
          mode,
          frame,
          facing,
        );
        pet.position.copy(base);
        if (isMac) pet.position.x += cycle < 4 ? Math.sin((cycle * Math.PI) / 4) * 0.44 : 0;
        pet.position.y +=
          mode === "happy" ? Math.max(0, Math.sin(clock * 3.6)) * 0.095 : Math.sin(clock * 2.0 + i) * 0.018;
        const grow = model === plinth ? 0.78 + evolution * 0.13 : 1;
        pet.scale.setScalar(pet.userData.size * grow);
        if (model === plinth) {
          const fractional = evolution - Math.floor(evolution);
          pet.material.opacity = 1 - fractional;
          blendPet.visible = fractional > 0.001;
          if (blendPet.visible) {
            blendPet.material.map = spriteFrame(
              "fox",
              Math.ceil(evolution) as FormStage,
              mode,
              frame,
              facing,
            );
            blendPet.material.opacity = fractional;
            blendPet.scale.copy(pet.scale);
            blendPet.position.copy(pet.position);
          }
        }
        if (model !== hub || i === 0) {
          observedFrame = frame;
          direction = facing;
          state = mode;
        }
      });
    }
    renderer.render(scene, camera);
    frames++;
    const focal =
      t < 1.6
        ? study
        : t < 2.55
          ? hub
          : t < 3.6
            ? study
            : t < 4.58
              ? plinth
              : t < 5.88
                ? mac
                : t < 6.55
                  ? diary
                  : t < 7.6
                    ? proofs[1]
                    : t < 8.88
                      ? board
                      : t < 9.5
                        ? mac
                        : study;
    projected.copy(focal.group.position).project(camera);
    stats = {
      frames,
      projection: "PerspectiveCamera",
      t,
      camera: camera.position.toArray(),
      lookAt: look.toArray(),
      fov: camera.fov,
      night,
      lamp: lamp.intensity,
      form: evolution,
      roomScale,
      roomDepth: study.group.scale.z,
      monitor: monitorAmount,
      petFrame: observedFrame,
      facing: direction,
      state,
      turn: controls.turn,
      focusX: (projected.x + 1) * 0.5,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      width: canvas.width,
      height: canvas.height,
    };
  }
  return { render, stats: () => stats };
}
