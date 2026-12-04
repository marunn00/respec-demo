import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  renderPetToCanvas,
  type SpeciesId,
  type FormStage,
  type AnimState,
} from "../../../../packages/pixel-engine/src/index";

const paper = "#edf1eb",
  pine = "#527a57",
  sage = "#a2b982",
  grass = "#a9c27a";
const oak = "#b98854",
  maple = "#e2b980",
  walnut = "#76523e",
  cream = "#f5e5c4";
const clay = "#b86d52",
  warm = "#efa86a",
  brass = "#d4a255",
  slate = "#45636c";

const smooth = (n: number) => THREE.MathUtils.smoothstep(n, 0, 1);
const lerp = THREE.MathUtils.lerp;

export function paintPet(
  canvas: HTMLCanvasElement,
  species: SpeciesId,
  form: FormStage,
  state: AnimState = "idle",
  frame = 0,
) {
  const ctx = canvas.getContext("2d")!;
  renderPetToCanvas(
    ctx,
    {
      species,
      formStage: form,
      paletteId: "default",
      rarity: form === 3 ? "shiny" : "common",
      traits: { headGear: "none", tailBack: "tail_1", auraWing: "none", eyes: "default", effect: "none" },
      archetype: "동반자",
    },
    { head: null, face: null, back: null },
    state,
    frame,
    1,
    "front",
  );
}

const petFrames = new Map<string, THREE.CanvasTexture>();
function petFrame(species: SpeciesId, form: FormStage, happy: boolean, frame: number) {
  const key = [species, form, happy, frame].join("-");
  if (petFrames.has(key)) return petFrames.get(key)!;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  paintPet(canvas, species, form, happy ? "happy" : "idle", frame);
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, 64, 64).data;
  let top = 63,
    bottom = 0,
    left = 63,
    right = 0;
  for (let i = 0; i < 4096; i++) {
    if (pixels[i * 4 + 3] < 32) continue;
    const x = i % 64,
      y = Math.floor(i / 64);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  const width = right - left + 1,
    height = bottom - top + 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.offset.set(left / 64, (63 - bottom) / 64);
  texture.repeat.set(width / 64, height / 64);
  texture.userData.ratio = width / height;
  petFrames.set(key, texture);
  return texture;
}

function gable() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.5, 0);
  shape.lineTo(0, 1);
  shape.lineTo(0.5, 0);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  geometry.translate(0, -0.5, -0.5);
  return geometry;
}
function footpath() {
  // A broad bend between both porches narrows as it passes the pond.
  const path = new THREE.Shape();
  path.moveTo(-1.66, 0.52);
  path.bezierCurveTo(-1.56, 0.86, -0.70, 0.57, -0.34, 0.69);
  path.bezierCurveTo(0.24, 0.98, 0.91, 0.89, 1.42, 0.40);
  path.bezierCurveTo(1.91, -0.10, 2.00, -0.47, 1.73, -0.82);
  path.bezierCurveTo(1.38, -1.31, 0.58, -1.37, -0.10, -1.23);
  path.bezierCurveTo(-0.99, -1.11, -1.87, -0.78, -1.74, -0.34);
  path.bezierCurveTo(-1.65, -0.02, -1.39, 0.13, -1.66, 0.52);
  const geometry = new THREE.ShapeGeometry(path, 12);
  return geometry.rotateX(-Math.PI/2);
}
const platter = new THREE.LatheGeometry([
  new THREE.Vector2(0, -0.5), new THREE.Vector2(0.475, -0.5),
  new THREE.Vector2(0.498, -0.29), new THREE.Vector2(0.5, 0.25),
  new THREE.Vector2(0.487, 0.5), new THREE.Vector2(0, 0.5),
], 72);

const shape = {
  box: new RoundedBoxGeometry(1, 1, 1, 1, 0.027),
  platter, path: footpath(),
  round: new THREE.CylinderGeometry(0.5, 0.5, 1, 56),
  post: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
  pot: new THREE.CylinderGeometry(0.5, 0.36, 1, 10),
  leaf: new THREE.IcosahedronGeometry(0.5, 1),
  stone: new THREE.DodecahedronGeometry(0.5, 0),
  cone: new THREE.ConeGeometry(0.5, 1, 10),
  roof: gable(),
  arch: new THREE.TorusGeometry(0.5, 0.027, 7, 38, Math.PI),
  ring: new THREE.TorusGeometry(0.5, 0.018, 6, 64),
};
type Shape = keyof typeof shape;
type Instance = { matrix: THREE.Matrix4; color: THREE.Color };
const clayMaterial = new THREE.MeshStandardMaterial({
  roughness: 0.96,
  metalness: 0,
  flatShading: true,
});
const move = new THREE.Object3D();
class Miniature extends THREE.Group {
  batches = new Map<Shape, Instance[]>();
  pets: THREE.Sprite[] = [];
  part(
    geometry: Shape,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    move.position.set(x, y, z);
    move.scale.set(w, h, d);
    move.rotation.set(rx, ry, rz);
    move.updateMatrix();
    const instances = this.batches.get(geometry) || [];
    instances.push({ matrix: move.matrix.clone(), color: new THREE.Color(color) });
    this.batches.set(geometry, instances);
  }
  box(
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    this.part("box", color, x, y, z, w, h, d, rx, ry, rz);
  }
  finish() {
    for (const [key, instances] of this.batches) {
      const mesh = new THREE.InstancedMesh(shape[key], clayMaterial, instances.length);
      instances.forEach((part, i) => {
        mesh.setMatrixAt(i, part.matrix);
        mesh.setColorAt(i, part.color);
      });
      mesh.castShadow = mesh.receiveShadow = true;
      this.add(mesh);
    }
    this.batches.clear();
    return this;
  }
  pet(kind: SpeciesId, x: number, y: number, z: number, height: number, form: FormStage = 2, ground: number | null = y) {
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.13, depthWrite: false }),
    );
    sprite.center.set(0.5, 0);
    sprite.position.set(x, y, z);
    sprite.userData = { kind, form, height, floor: y };
    this.pets.push(sprite);
    this.add(sprite);
    if (ground !== null) shadow(this, x, ground + 0.008, z, height * 0.82, height * 0.38, 0.24);
    return sprite;
  }
}
let contact: THREE.CanvasTexture;
function shadow(
  group: THREE.Group,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  opacity = 0.18,
) {
  if (!contact) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!,
      g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, "#394d38");
    g.addColorStop(0.5, "rgba(57,77,56,.46)");
    g.addColorStop(1, "rgba(57,77,56,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    contact = new THREE.CanvasTexture(c);
    contact.colorSpace = THREE.SRGBColorSpace;
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshBasicMaterial({ map: contact, transparent: true, opacity, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, y, z);
  group.add(m);
}
function label(
  m: THREE.Group,
  text: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  back = cream,
  ink = pine,
) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 104;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, 512, 104);
  ctx.fillStyle = ink;
  ctx.font = "bold 58px Georgia";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 52, 486);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
  plaque.position.set(x, y, z);
  m.add(plaque);
  return plaque;
}
function disc(
  m: Miniature,
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d = w,
) {
  m.part("round", color, x, y, z, w, h, d);
}
function base(m: Miniature, w: number, d: number, top: string) {
  disc(m, walnut, 0, -0.19, 0, w * 0.94, 0.12, d * 0.94);
  m.part("platter", oak, 0, -0.09, 0, w, 0.23, d);
  m.part("platter", maple, 0, -0.005, 0, w * 0.998, 0.08, d * 0.998);

  disc(m, top, 0, 0.077, 0, w * 0.983, 0.116, d * 0.983);
  shadow(m, -0.03, -0.26, 0.08, w * 1.36, d * 1.37, 0.37);
}
function pineTree(m: Miniature, x: number, y: number, z: number, h: number) {
  m.part("post", walnut, x, y + h * 0.27, z, h * 0.12, h * 0.54, h * 0.12);
  ["#486c52", "#527a57", "#678f63"].forEach((c, i) =>
    m.part(
      "cone",
      c,
      x,
      y + h * (0.44 + 0.2 * i),
      z,
      h * (0.62 - 0.13 * i),
      h * 0.5,
      h * (0.62 - 0.13 * i),
    ),
  );
}
function tree(m: Miniature, x: number, y: number, z: number, h: number) {
  m.part("post", walnut, x, y + h * 0.3, z, h * 0.105, h * 0.59, h * 0.105);
  [
    [-0.16, 0.64, -0.05, 0.48],
    [0.12, 0.7, 0.01, 0.53],
    [-0.05, 0.9, -0.04, 0.49],
    [0.01, 0.68, 0.13, 0.44],
  ].forEach(([a, b, c, s], i) => {
    m.part(
      "leaf",
      ["#7c9c68", "#91ad70", "#a6bf82", "#87a66c"][i],
      x + h * a,
      y + h * b,
      z + h * c,
      h * s,
      h * s,
      h * s,
    );
  });
}
function planter(m: Miniature, x: number, y: number, z: number, s: number) {
  m.part("pot", clay, x, y + 0.15 * s, z, 0.44 * s, 0.31 * s, 0.44 * s);
  disc(m, "#d28b66", x, y + 0.31 * s, z, 0.46 * s, 0.07 * s);
  for (let i = 0; i < 7; i++) {
    const a = (i * Math.PI * 2) / 7;
    m.part(
      "leaf",
      i % 2 ? sage : pine,
      x + Math.sin(a) * 0.12 * s,
      y + (0.49 + 0.06 * (i % 2)) * s,
      z + Math.cos(a) * 0.12 * s,
      0.16 * s,
      0.46 * s,
      0.13 * s,
      Math.cos(a) * 0.48,
      0,
      -Math.sin(a) * 0.48,
    );
  }
}
function flowers(m: Miniature, x: number, z: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.399,
      r = 0.07 * Math.sqrt(i);
    m.part("post", pine, x + Math.cos(a) * r, 0.22, z + Math.sin(a) * r, 0.023, 0.18, 0.023);
    m.part(
      "stone",
      i % 3 ? cream : warm,
      x + Math.cos(a) * r,
      0.32 + (i % 2) * 0.035,
      z + Math.sin(a) * r,
      0.1,
      0.085,
      0.095,
    );
  }
}
function cottage(m: Miniature, x: number, z: number, s: number, roof: string) {
  const y = 0.137,
    w = s,
    h = s * 0.7,
    d = s * 0.9;
  m.box("#e6d8b5", x, y + h / 2, z, w, h, d);
  m.part("roof", roof, x, y + h + s * 0.25, z, w * 1.2, s * 0.52, d * 1.22);
  m.box(walnut, x, y + 0.27 * s, z + d / 2 + 0.008, s * 0.28, s * 0.55, 0.034);
  m.box("#b78b62", x, y + 0.26 * s, z + d / 2 + 0.012, s * 0.24, s * 0.52, 0.035);
  m.part("stone", brass, x+0.076*s, y+0.25*s, z+d/2+0.046, 0.035*s, 0.035*s, 0.025*s);
  for (const side of [-1, 1]) {
    const xx = x + side * w * 0.31;
    m.box(cream, xx, y + 0.41 * s, z + d / 2 + 0.022, s * 0.2, s * 0.23, 0.045);
    m.box("#759894", xx, y + 0.42 * s, z + d / 2 + 0.05, s * 0.135, s * 0.145, 0.018);
    m.box(cream, xx, y + 0.42 * s, z + d / 2 + 0.064, s * 0.018, s * 0.15, 0.014);
    m.box(maple, xx, y+0.29*s, z+d/2+0.047, s*0.25, s*0.035, s*0.10);
  }
  const sideWall=x+w/2;
  m.box(cream, sideWall+0.012, y+0.4*s, z-0.05*s, 0.035, 0.25*s, 0.24*s);
  for(const pane of [-1,1])
    m.box("#70918e", sideWall+0.034, y+0.4*s, z-0.05*s+pane*0.046*s, 0.018, 0.18*s, 0.074*s);
  m.box("#dac29a", x,y+0.047*s,z+d/2+0.2*s,0.46*s,0.09*s,0.24*s);
  m.box(cream, x, y + 0.13 * s, z + d / 2 + s * 0.095, s * 0.4, s * 0.11, s * 0.2);
  m.box(clay, x + w * 0.28, y + h + s * 0.38, z - 0.24 * d, s * 0.15, s * 0.38, s * 0.15);
  m.box("#cb8668", x+w*0.28, y+h+s*0.58, z-0.24*d, s*0.185, s*0.055, s*0.185);
  for (let i = 0; i < 5; i++) {
    const zz = z - d * 0.5 + i * d * 0.24;
    for (const side of [-1, 1])
      m.box(
        roof,
        x + side * w * 0.3,
        y + h + s * 0.275,
        zz,
        w * 0.79,
        0.036,
        s * 0.03,
        0,
        0,
        -side * 0.7,
      );
  }
}
function village() {
  const m = new Miniature();
  base(m, 5.5, 4.05, grass);
  m.part("path", "#e6d8b1", 0, 0.144, 0, 1, 1, 1);
  m.part("platter", "#d6c7a5", 0.03, 0.155, 0.22, 1.49, 0.046, 1.03);
  disc(m, "#689b9c", 0.03, 0.18, 0.22, 1.35, 0.031, 0.92);
  disc(m, "#7cb3b3", 0.03, 0.198, 0.22, 1.31, 0.016, 0.88);
  for (const [x,z,w] of [[-0.31,0.16,0.23],[-0.18,0.22,0.13],[0.36,0.38,0.15]])
    m.part("leaf","#b4d2c3",x,0.209,z,w,0.008,0.032);
  // Interrupted stone borders leave both cottage doors and the meadow accessible.
  for (const [x,z,turn] of [
    [-1.63,0.46,0.32],[-1.48,0.73,0.6],[-1.15,0.89,0.23],[-0.82,1.04,0.4],
    [-0.43,1.16,0.18],[0.03,1.23,0.24],[0.85,1.26,-0.2],[1.21,1.15,-0.35],
    [1.55,0.97,-0.65],[1.76,0.7,-0.98],[1.84,0.37,-1.4],[1.78,0.04,-1.6],
    [1.59,-0.23,-1.2],[-1.46,-0.05,0.88],
  ]) m.part("stone", "#e3cfaa", x,0.167,z,0.23,0.07,0.15,0,turn);
  cottage(m, -1.22, -0.69, 1.12, clay);
  cottage(m, 0.22, -1.02, 0.91, "#527d65");
  pineTree(m, -2.02, 0.135, -0.37, 1.72);
  pineTree(m, -2.10, 0.135, 0.12, 1.17);
  pineTree(m, -1.74, 0.135, -1.10, 0.99);
  tree(m, 1.44, 0.13, -0.89, 1.95);
  tree(m, 1.99, 0.13, -0.32, 1.26);
  flowers(m, -1.77, 0.55, 8);
  flowers(m, -1.15, 0.73, 5);
  flowers(m, 2.05, 0.80, 9);
  flowers(m, 1.20, -0.50, 5);
  flowers(m, -0.28, -0.61, 5);
  m.pet("fox", -1.54, 0.15, 0.82, 0.85);
  m.pet("cat", -0.65, 0.15, 0.96, 0.70);
  m.pet("owl", -1.22, 1.51, -0.56, 0.65, 2, null);
  m.pet("dragon", 0.90, 0.15, -0.47, 0.79);
  m.pet("shiba", 0.42, 0.15, 1.31, 0.85);
  m.pet("spirit", 1.88, 0.27, 1.15, 0.69, 2, 0.15);
  for (let i = 0; i < 5; i++) {
    const x = -0.94 + i * 0.39,
      z = -1.59 + 0.08 * Math.abs(i - 2);
    m.box(cream, x, 0.38, z, 0.074, 0.47, 0.07);
    if (i < 4) m.box(maple, x + 0.18, 0.43, z, 0.4, 0.07, 0.07);
  }
  m.box("#bd9465",0.03,-0.068,2.018,1.12,0.19,0.065);
  label(m, "Mind Hub", 0.03, -0.062, 2.054, 1.08, 0.16, "#e2bb85", "#4e352b");
  return m.finish();
}
function signpost() {
  const m = new Miniature();
  base(m, 2.75, 2.12, sage);
  m.box(walnut, -0.15, 1.13, 0, 0.16, 1.98, 0.14);
  [
    [0.07, 1.68, 1.62, pine],
    [-0.32, 1.31, 1.32, clay],
  ].forEach(([x, y, w, c]) => m.box(String(c), Number(x), Number(y), 0.045, Number(w), 0.32, 0.11));
  label(m, "re:spec  →", 0.07, 1.68, 0.107, 1.52, 0.27, pine, cream);
  label(m, "Field notes", -0.32, 1.31, 0.107, 1.19, 0.24, clay, cream);
  pineTree(m, -0.77, 0.13, -0.21, 0.87);
  flowers(m, 0.72, 0.37, 9);
  m.pet("spirit", 0.52, 0.14, 0.3, 0.56);
  return m.finish();
}
function book(
  m: Miniature,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  color: string,
) {
  m.box(color, x, y + h * 0.08, z, w, h * 0.16, d);
  m.box(cream, x, y + h * 0.5, z, w * 0.96, h * 0.7, d * 0.965);
  m.box(color, x, y + h * 0.92, z, w, h * 0.16, d);
  m.box(color, x - w * 0.49, y + h * 0.5, z, w * 0.035, h, d);
}
function planner() {
  const m = new Miniature();
  base(m, 4.28, 2.95, "#dabb94");
  m.box(slate, -0.24, 1.13, -0.27, 2.36, 1.89, 0.15, -0.11);
  m.box(cream, -0.24, 1.13, -0.145, 2.26, 1.74, 0.036, -0.11);
  m.box(clay, -0.24, 1.74, -0.18, 2.23, 0.39, 0.05, -0.11);
  label(m, "December", -0.25, 1.75, -0.135, 1.65, 0.25, clay, cream);
  for (let i = 0; i < 14; i++) {
    const x = -1.1 + (i % 7) * 0.284,
      y = 0.65 + Math.floor(i / 7) * 0.36,
      z = -0.088 - (y - 0.7) * 0.11;
    m.box([3, 5, 8, 10].includes(i) ? "#e1d6ba" : sage, x, y, z, 0.21, 0.23, 0.035, -0.11);
  }
  for (let i = 0; i < 6; i++)
    m.part("arch", brass, -1.08 + i * 0.33, 1.984, -0.22, 0.17, 0.24, 0.8, 0, Math.PI / 2, 0);
  m.pet("owl", 0.85, 0.14, 0.58, 0.8);
  m.pet("cat", -0.68, 0.14, 0.76, 0.66);
  return m.finish();
}
function notebook() {
  const m = new Miniature();
  base(m, 4.12, 2.83, "#caa579");
  m.box(pine, 0, 0.23, 0.12, 2.85, 0.11, 1.81);
  for (const side of [-1, 1]) {
    m.box(cream, side * 0.67, 0.34, 0.13, 1.32, 0.14, 1.68, 0, 0, -side * 0.045);
    for (let j = 0; j < 6; j++)
      m.box("#a7ada0", side * 0.66, 0.422, 0.73 - j * 0.22, 0.88, 0.012, 0.015, 0, 0, -side * 0.045);
  }
  m.box(clay, -0.31, 0.428, 0.82, 0.12, 0.012, 0.63);
  m.box(brass, 1.18, 0.45, -0.03, 0.075, 0.077, 1.45, 0, -0.28);
  planter(m, -1.35, 0.13, -0.69, 0.73);
  return m.finish();
}
function studyProps() {
  const m = new Miniature();
  base(m, 3.58, 2.73, "#cba57a");
  book(m, -0.35, 0.14, 0.03, 1.58, 1.04, 0.22, clay);
  book(m, -0.44, 0.36, -0.04, 1.39, 0.94, 0.2, slate);
  book(m, -0.35, 0.56, 0.02, 1.36, 0.88, 0.15, pine);
  planter(m, 0.94, 0.14, -0.42, 1.08);
  m.part("post", cream, 0.75, 0.48, 0.51, 0.39, 0.68, 0.39);
  for (let i = 0; i < 4; i++)
    m.part(
      "post",
      i % 2 ? brass : clay,
      0.68 + 0.048 * i,
      0.92,
      0.52,
      0.041,
      0.64,
      0.041,
      0,
      0,
      (i - 1.5) * 0.1,
    );
  m.pet("owl", -0.44, 0.72, 0.08, 0.58);
  return m.finish();
}
function tableTop(m: Miniature, x: number, z: number, w: number, d: number, y: number) {
  m.box(maple, x, y, z, w, 0.13, d);
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      m.box(oak, x + a * w * 0.425, y * 0.52, z + b * d * 0.38, 0.09, y * 0.91, 0.09);
}
function room() {
  const m = new Miniature();
  m.box(walnut, 0, -0.12, 0, 4.28, 0.25, 3.35);
  for (let i = 0; i < 13; i++)
    m.box(i % 3 ? maple : "#d9ae7c", -1.94 + i * 0.324, 0.04, 0, 0.311, 0.09, 3.3);
  // Window opening and exposed wall thickness are integral to the cutaway.
  m.box("#b5c5ac", -1.6, 1.29, -1.5, 1.01, 2.39, 0.15);
  m.box("#b5c5ac", 1.63, 1.29, -1.5, 1.0, 2.39, 0.15);
  m.box("#b5c5ac", 0.015, 0.51, -1.5, 2.24, 0.82, 0.15);
  m.box("#b5c5ac", 0.015, 2.32, -1.5, 2.24, 0.33, 0.15);
  m.box("#ccd5b9", -2.06, 0.82, 0.02, 0.15, 1.47, 3.2);
  m.box(maple, -2.06, 1.58, 0.02, 0.2, 0.1, 3.29);
  m.box(maple, 0.01, 2.52, -1.5, 4.3, 0.11, 0.21);
  m.box(oak, 0.02, 1.01, -1.43, 2.42, 0.11, 0.29);
  for (const x of [-1.12, 0, 1.14]) m.box(cream, x, 1.59, -1.45, 0.075, 1.19, 0.14);
  m.box(cream, 0, 1.63, -1.43, 2.31, 0.055, 0.11);
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2.34, 1.3),
    new THREE.MeshBasicMaterial({ color: "#9fc7cd" }),
  );
  sky.position.set(0, 1.57, -1.575);
  m.add(sky);
  const stars = new Miniature();
  for (let i = 0; i < 10; i++)
    stars.box(
      cream,
      -0.97 + ((i * 0.341) % 1.9),
      1.18 + ((i * 0.253) % 0.89),
      -1.55,
      0.036,
      0.036,
      0.026,
    );
  stars.part("stone", cream, 0.69, 1.94, -1.54, 0.24, 0.24, 0.047);
  stars.finish();
  m.add(stars);
  tableTop(m, 0.48, -0.87, 2.25, 0.8, 0.76);
  book(m, 0.75, 0.83, -0.84, 0.57, 0.39, 0.09, clay);
  book(m, 0.77, 0.92, -0.86, 0.49, 0.35, 0.07, pine);
  m.part("post", brass, -0.28, 1.11, -0.84, 0.06, 0.6, 0.06);
  disc(m, brass, -0.28, 0.86, -0.84, 0.3, 0.07);
  m.part("cone", clay, -0.28, 1.48, -0.84, 0.49, 0.34, 0.49);
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.105, 12, 8),
    new THREE.MeshBasicMaterial({ color: "#f8dd9e" }),
  );
  bulb.position.set(-0.28, 1.34, -0.84);
  m.add(bulb);
  const lamp = new THREE.PointLight("#ffc56e", 0, 5, 2);
  lamp.position.set(-0.28, 1.24, -0.73);
  m.add(lamp);
  tableTop(m, 0.58, -0.09, 0.48, 0.49, 0.43);
  m.box(pine, 0.03, 0.1, 0.72, 2.04, 0.025, 1.03);
  for (const z of [0.28, 1.15]) m.box(cream, 0.03, 0.121, z, 1.92, 0.015, 0.055);
  planter(m, -1.52, 0.09, -0.76, 1.14);
  planter(m, 1.65, 0.09, -0.78, 0.85);
  m.pet("fox", 0.1, 0.13, 0.77, 0.98);
  shadow(m, 0, -0.26, 0.06, 5.8, 4.65, 0.52);
  m.userData = { sky, stars, lamp, bulb };
  return m.finish();
}
function evolution() {
  const m = new Miniature();
  base(m, 3.3, 2.6, cream);
  disc(m, pine, 0, 0.23, 0, 2.53, 0.2, 1.95);
  disc(m, "#a8bb99", 0, 0.4, 0, 2.32, 0.15, 1.77);
  disc(m, "#dce0bf", 0, 0.5, 0, 2.14, 0.06, 1.63);
  m.part("arch", brass, 0, 1.04, -0.27, 2.47, 2.61, 1);
  const hero = m.pet("fox", 0, 0.55, 0.13, 1.55);
  const previous = hero.clone();
  previous.material = hero.material.clone();
  previous.material.alphaTest = 0.01;
  hero.material.alphaTest = 0.01;
  previous.renderOrder = 1;
  hero.renderOrder = 2;
  m.add(previous);
  const motes = new Miniature();
  [
    [-0.91, 1.48, 0.08],
    [0.72, 1.82, -0.1],
    [0.98, 1.1, 0.01],
  ].forEach(([x, y, z]) => motes.part("stone", brass, x, y, z, 0.08, 0.12, 0.08));
  m.add(motes.finish());
  m.userData = { hero, previous, motes };
  return m.finish();
}
function monitor(demo = false) {
  const m = new Miniature();
  base(m, 4.96, 3.27, "#c7996d");
  m.box(slate, -0.28, 0.4, -0.53, 0.31, 0.56, 0.19);
  m.box("#98a8a1", -0.28, 0.19, -0.41, 1.01, 0.09, 0.63);
  m.box("#a6b6b0", -0.29, 1.43, -0.7, 2.92, 1.79, 0.16);
  m.box("#344a4c", -0.29, 1.52, -0.607, 2.77, 1.46, 0.042);
  m.box("#bbd3c3", -0.29, 1.52, -0.578, 2.61, 1.31, 0.025);
  m.box("#a5bdb1", -0.29, 0.96, -0.556, 2.58, 0.17, 0.02);
  const inset = room();
  inset.scale.setScalar(0.38);
  inset.position.set(-0.28, 1.01, -0.24);
  m.add(inset);
  m.box("#dcdcca", -0.3, 0.2, 0.7, 1.93, 0.08, 0.61);
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 11; i++)
      m.box("#99ada4", -1.12 + i * 0.164, 0.256, 0.52 + j * 0.14, 0.126, 0.025, 0.089);
  planter(m, -1.83, 0.14, -0.27, 0.85);
  m.pet(demo ? "shiba" : "fox", 1.31, 0.14, 0.61, demo ? 0.87 : 0.93);
  const curve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.94, 1.53, -0.45),
    new THREE.Vector3(1.73, 1.75, -0.05),
    new THREE.Vector3(1.42, 0.93, 0.53),
  );
  const arc = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(curve.getPoints(25)),
    new THREE.LineBasicMaterial({ color: brass }),
  );
  m.add(arc);
  const signal = new THREE.Mesh(shape.stone, new THREE.MeshBasicMaterial({ color: brass }));
  signal.scale.setScalar(0.14);
  m.add(signal);
  m.userData = { inset, signal, curve };
  return m.finish();
}
function localNode() {
  const m = new Miniature();
  base(m, 4.28, 3.06, "#c9a984");
  m.box("#344b4d", -0.73, 0.95, -0.46, 1.46, 1.61, 0.73);
  m.box("#bdc8b4", -0.73, 1.0, -0.069, 1.28, 1.18, 0.049);
  for (let j = 0; j < 10; j++) m.box("#6c8279", -0.78, 0.64 + j * 0.088, -0.032, 0.98, 0.038, 0.04);
  label(m, "SPARK", -0.72, 1.62, -0.06, 0.83, 0.16, "#344b4d", cream);
  m.box("#9eada5", 0.45, 0.23, 0.52, 1.59, 0.11, 1.02);
  m.box("#637a75", 0.45, 0.72, 0.055, 1.57, 0.99, 0.09, -0.13);
  m.box("#cad6b9", 0.45, 0.73, 0.119, 1.39, 0.78, 0.032, -0.13);
  label(m, "localhost", 0.45, 0.76, 0.162, 1.02, 0.23, "#cad6b9", pine);
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 2; j++)
      m.box(slate, -0.12 + i * 0.16, 0.296, 0.32 + j * 0.15, 0.12, 0.024, 0.09);
  m.pet("owl", 1.48, 0.14, 0.12, 0.75);
  return m.finish();
}
function keepsakes() {
  const m = new Miniature();
  base(m, 4.63, 2.91, "#d6bb91");
  m.box(walnut, -0.16, 1.43, -0.42, 3.29, 2.11, 0.18);
  m.box("#bd8d65", -0.16, 1.43, -0.3, 3.1, 1.91, 0.09);
  for (const x of [-1.26, 1.0]) m.box(oak, x, 0.39, -0.49, 0.13, 0.59, 0.17);
  const prints: THREE.Group[] = [];
  [
    [-1.0, 1.59, -0.1],
    [-0.19, 1.32, 0.1],
    [0.6, 1.68, -0.06],
  ].forEach(([x, y, tilt], i) => {
    const p = new Miniature();
    p.box(cream, 0, 0, 0, 0.69, 0.85, 0.045);
    p.box([sage, "#8aada6", warm][i], 0, 0.06, 0.03, 0.54, 0.55, 0.017);
    p.part("stone", cream, -0.12, 0.19, 0.055, 0.115, 0.12, 0.025);
    p.part("cone", i === 1 ? slate : pine, 0.03, -0.015, 0.06, 0.42, 0.3, 0.04);
    p.part("stone", clay, 0, 0.39, 0.065, 0.09, 0.09, 0.09);
    p.finish();
    p.position.set(x, y, -0.202);
    p.rotation.z = tilt;
    p.userData.y = y;
    prints.push(p);
    m.add(p);
  });
  planter(m, -1.61, 0.14, 0.26, 0.62);
  m.pet("shiba", 0.77, 0.14, 0.68, 0.88);
  m.userData = { prints };
  return m.finish();
}

// Camera X, height, depth, look-at height, screen anchor, anchor Y, model scale.
const poses = [
  [4.12, 5.18, 8.7, 0.83, 0.747, 0.5, 1.02], // opening
  [3.82, 3.88, 8.85, 0.87, 0.822, 0.5, 0.92], // position
  [3.53, 4.08, 9.2, 0.95, 0.813, 0.5, 0.88], // persona
  [4.32, 5.64, 8.76, -0.06, 0.83, 0.21, 0.255], // service
  [3.82, 4.65, 8.92, -0.08, 0.83, 0.21, 0.275], // app
  [3.9, 4.45, 8.9, 0.98, 0.8, 0.5, 0.8], // petlife
  [3.57, 3.87, 8.45, 1.05, 0.747, 0.5, 1.06], // evolution
  [3.48, 4.15, 9.14, 0.92, 0.819, 0.5, 0.86], // llm
  [3.48, 4.0, 9.31, 1.08, 0.805, 0.5, 0.9], // weekly
  [4.1, 4.48, 9.3, 0.96, 0.806, 0.5, 0.88], // demo
  [4.64, 5.34, 9.55, 0.92, 0.82, 0.54, 0.79], // decisions
  [4.08, 4.53, 8.66, 1.02, 0.746, 0.5, 0.98], // room
  [3.79, 4.35, 9.25, 0.91, 0.755, 0.5, 1.01], // desktop
  [4.22, 5.17, 8.89, 0.54, 0.821, 0.51, 0.87], // first
  [4.0, 4.58, 8.95, 0.66, 0.817, 0.51, 0.96], // pov
];
type Controls = {
  night: number;
  species: SpeciesId;
  form: FormStage;
  previousSpecies: SpeciesId;
  previousForm: FormStage;
  morph: number;
  orbit: number;
  parallaxX: number;
  parallaxY: number;
  reduced: boolean;
};
export function createStage(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: true });
  if (!gl) return null;
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: false, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(paper);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 70);
  const skyLight = new THREE.HemisphereLight("#fff6e8", "#c7c6b8", 1.67);
  const sun = new THREE.DirectionalLight("#ffe9cd", 2.4);
  sun.position.set(-4.5, 7.2, 4.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 18 });
  sun.shadow.radius = 2.1;
  sun.shadow.bias = -0.00048;
  sun.shadow.normalBias = 0.026;
  const edge = new THREE.DirectionalLight("#dcebe6", 0.65);
  edge.position.set(4, 4, -5);
  scene.add(skyLight, sun, edge);
  const hub = village(),
    roomSet = room(),
    exhibit = evolution(),
    mac = monitor(),
    board = keepsakes(),
    demo = monitor(true);
  const models = [
    hub, // opening
    signpost(), // position
    planner(), // persona
    hub, // service-flow (diagram corner)
    roomSet, // app-flow (diagram corner)
    roomSet, // pet-life
    exhibit, // evolution
    localNode(), // local-llm
    board, // weekly-proof
    demo, // demo
    hub, // decisions
    roomSet, // appendix: room (day/night)
    mac, // appendix: desktop
    notebook(), // appendix: first-quest
    studyProps(), // appendix: pov
  ];
  // Chapter roles replace hard-coded indices so the order can change safely.
  const LIT_ROOM = 11,
    DIAGRAM_HUB = 3,
    FINALE_HUB = 10,
    DIAGRAM_FIRST = 3,
    DIAGRAM_LAST = 4;
  const unique = [...new Set(models)];
  unique.forEach((m) => {
    m.visible = false;
    scene.add(m);
  });
  const targets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { samples: 2 }));
  const blendScene = new THREE.Scene(),
    blendCamera = new THREE.Camera();
  const blend = new THREE.ShaderMaterial({
    uniforms: {
      a: { value: targets[0].texture },
      b: { value: targets[1].texture },
      phase: { value: 0 },
    },
    vertexShader: "varying vec2 pos; void main(){ pos=uv; gl_Position=vec4(position.xy,0.0,1.0); }",
    fragmentShader: `varying vec2 pos; uniform sampler2D a; uniform sampler2D b; uniform float phase;
      void main() {
        float edge=.25+.28*pos.y;
        float t=smoothstep(-.09,.09,phase*1.18+.04-edge);
        gl_FragColor=mix(texture2D(a,pos),texture2D(b,pos),t);
        #include <colorspace_fragment>
      }`,
    depthTest: false,
    depthWrite: false,
  });
  blendScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blend));
  const target = new THREE.Vector3(),
    projected = new THREE.Vector3();
  const daySky = new THREE.Color("#9dc9d0"),
    nightSky = new THREE.Color("#28344f");
  const noon = new THREE.Color("#ffecd3"),
    evening = new THREE.Color("#a3acd6");
  let width = 0,
    height = 0,
    frames = 0,
    lastIndex = -1,
    lastProgress = 0;
  let stats = {
    anchor: 0,
    anchorY: 0,
    focusX: 0,
    focusY: 0,
    x: 0,
    y: 0,
    z: 0,
    frames: 0,
    t: 0,
    night: 0,
    orbit: 0,
    species: "fox",
    form: 2,
  };
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h || (width === w && height === h)) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    targets.forEach((rt) => rt.setSize(canvas.width, canvas.height));
    camera.aspect = w / h;
  }
  function dress(model: Miniature, idx: number, clock: number, settings: Controls, amount: number, scale: number) {
    const dark = idx === LIT_ROOM ? settings.night : 0;
    sun.color.copy(noon).lerp(evening, dark);
    sun.intensity = 2.10 - 1.27 * dark;
    skyLight.intensity = 1.67 - 0.82 * dark;
    model.rotation.y =
      model === hub
        ? (idx === DIAGRAM_HUB ? 0.1 : idx === FINALE_HUB ? -0.09 : 0) +
          Math.sin(clock * 0.13) * (idx === DIAGRAM_HUB ? 0.075 : 0.028)
        : 0;
    model.scale.setScalar(scale * (1 - 0.025 * amount));
    if (model === roomSet) {
      const { sky, stars, lamp, bulb } = model.userData;
      sky.material.color.copy(daySky).lerp(nightSky, dark);
      stars.visible = dark > 0.28;
      lamp.intensity = dark * 3.3;
      bulb.material.color.set(dark > 0.3 ? "#ffd376" : "#e6cbb1");
    }
    if (model === exhibit) {
      const { hero, previous } = model.userData,
        sizes = [1.09, 1.42, 1.67];
      const mix = smooth(settings.morph);
      Object.assign(hero.userData, {
        kind: settings.species,
        form: settings.form,
        height: sizes[settings.form - 1] * (0.96 + 0.04 * mix),
      });
      Object.assign(previous.userData, {
        kind: settings.previousSpecies,
        form: settings.previousForm,
        height: sizes[settings.previousForm - 1],
      });
      hero.material.opacity = mix;
      previous.material.opacity = 1 - mix;
      previous.visible = mix < 0.999;
      model.userData.motes.position.y = Math.sin(clock * 0.65) * 0.033;
    }
    if (model === mac || model === demo) {
      const { inset, signal, curve } = model.userData;
      inset.userData.stars.visible = false;
      // The same cutaway room tucks inside the monitor as the desktop enters.
      const tuck = model === mac ? amount : 0;
      inset.scale.setScalar(0.38 + 0.16 * tuck);
      inset.position.z = -0.24 + 0.35 * tuck;
      curve.getPointAt((clock * 0.24 + 0.41) % 1, signal.position);
    }
    if (model === board) {
      model.userData.prints.forEach(
        (p: THREE.Group, i: number) => (p.position.y = p.userData.y + amount * (0.07 + i * 0.025)),
      );
    }
    model.traverse((o) => {
      if (!(o instanceof THREE.Sprite)) return;
      const { kind, form, height: h, floor } = o.userData;
      const happy = model === mac || model === demo || model === board;
      const frame = settings.reduced ? 0 : Math.floor(clock * (happy ? 1.65 : 0.8)) % (happy ? 4 : 2);
      const tex = petFrame(kind, form, happy, frame);
      o.material.map = tex;
      o.scale.set(h * tex.userData.ratio, h, 1);
      o.position.y =
        floor +
        (settings.reduced
          ? 0
          : Math.max(0, Math.sin(clock * (happy ? 2.95 : 1.64) + o.id * 0.77)) *
            (happy ? 0.078 : 0.015));
    });
  }
  function draw(t: number, clock: number, settings: Controls) {
    resize();
    if (!width || !height) return;
    const lo = Math.floor(t),
      hi = Math.min(lo + 1, poses.length - 1),
      frac = t - lo,
      s = smooth(frac);
    // Clear the diagram before its copy appears, and leave the header only after it fades.
    const intoDiagram = lo === DIAGRAM_FIRST - 1;
    const outOfDiagram = lo === DIAGRAM_LAST;
    const framing = intoDiagram ? smooth(frac / 0.33) : outOfDiagram ? smooth((frac - 0.33) / 0.67) : s;
    const at = (col: number) => lerp(poses[lo][col], poses[hi][col], framing);
    const pump = 1 + 0.02 * Math.sin(Math.PI * frac) ** 2;
    target.set(0, at(3), 0);
    const azimuth = Math.atan2(at(0), at(2)) + settings.orbit * 0.085 + settings.parallaxX * 0.024;
    const distance = Math.hypot(at(0), at(2)) * pump;
    camera.position.set(
      Math.sin(azimuth) * distance,
      at(1) * pump + settings.parallaxY * 0.07,
      Math.cos(azimuth) * distance,
    );
    camera.lookAt(target);
    camera.fov = 32 + Math.max(0, 1.75 - camera.aspect) * 17;
    camera.updateProjectionMatrix();
    const anchor = at(4),
      anchorY = at(5);
    camera.projectionMatrix.elements[8] = 1 - 2 * anchor;
    camera.projectionMatrix.elements[9] = 2 * anchorY - 1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
    const transitioning = frac > 0.001 && frac < 0.999;
    const render = (idx: number, amount: number, rt: THREE.WebGLRenderTarget | null) => {
      if (lastIndex >= 0) models[lastIndex].visible = false;
      const model = models[idx];
      model.visible = true;
      lastIndex = idx;
      const scale = intoDiagram || outOfDiagram ? at(6) : poses[idx][6];
      dress(model, idx, clock, settings, amount, scale);
      renderer.setRenderTarget(rt);
      renderer.render(scene, camera);
    };
    if (transitioning) {
      render(lo, s, targets[0]);
      render(hi, 1 - s, targets[1]);
      blend.uniforms.phase.value = s;
      renderer.setRenderTarget(null);
      renderer.render(blendScene, blendCamera);
    } else render(frac > 0.99 ? hi : lo, 0, null);
    projected.copy(target).project(camera);
    lastProgress = t;
    frames++;
    stats = {
      anchor,
      anchorY,
      focusX: (projected.x + 1) / 2,
      focusY: (1 - projected.y) / 2,
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
      frames,
      t,
      night: settings.night,
      orbit: settings.orbit,
      species: settings.species,
      form: settings.form,
    };
  }
  return {
    draw,
    get stats() {
      return { ...stats };
    },
    capture(clock: number, settings: Controls) {
      draw(lastProgress, clock, settings);
      return canvas.toDataURL("image/png");
    },
  };
}
