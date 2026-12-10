/**
 * 3D 복셀 알(성장 1단계)의 작은 천사 날개.
 *
 * 몸통은 날개 없는 스프라이트로 깎고(@respec/pixel-engine buildPetVoxels), 날개는 여기서
 * 1복셀 두께 판으로 따로 만든다. 그래서 날개가 두꺼운 판으로 깎이지 않고, 뿌리를 축으로 실제로 파닥인다.
 *  - 모양·색: 2D 스프라이트와 같은 EGG_WING_MASKS("mid")
 *  - 자리: eggWingLayout (스프라이트 좌표 → 복셀 모델 좌표: x = 열 − 32, y = 바닥행 + 1 − 행)
 *  - 날갯짓: 대기 살랑 · 걷기 빠르게 · 기쁨 크게 · 잠은 접고 멈춤
 */
import * as THREE from "three";
import { EGG_WING_COLORS, EGG_WING_MASKS, EGG_WING_ROOT_ROW, eggWingLayout, type AnimState, type SpeciesId } from "@respec/pixel-engine";

const toLinear = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
};

/** 한쪽 날개: 뿌리가 원점인 Group 안에 1×1×1 상자들 (InstancedMesh 하나) */
function buildWing(dir: -1 | 1, material: THREE.Material): { pivot: THREE.Group; flap: THREE.Group; mesh: THREE.InstancedMesh } {
  const mask = EGG_WING_MASKS.mid;
  const w = mask[0].length;
  const cells: { x: number; y: number; ch: keyof typeof EGG_WING_COLORS }[] = [];
  for (let r = 0; r < mask.length; r++)
    for (let c = 0; c < w; c++) {
      const ch = mask[r][c];
      if (ch !== ".") cells.push({ x: dir * (w - 1 - c), y: -(r - EGG_WING_ROOT_ROW), ch: ch as keyof typeof EGG_WING_COLORS });
    }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, cells.length);
  const m = new THREE.Matrix4();
  const col = new THREE.Color();
  cells.forEach((cell, i) => {
    // 상자 중심 = 셀 중심. 뿌리 셀(x=0)의 안쪽 면이 원점에 오도록 반 칸 밀어 둔다.
    m.makeTranslation(cell.x + dir * 0.5, cell.y + 0.5, 0);
    mesh.setMatrixAt(i, m);
    const [r, g, b] = EGG_WING_COLORS[cell.ch];
    col.setRGB(toLinear(r), toLinear(g), toLinear(b));
    mesh.setColorAt(i, col);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  // pivot: 뿌리 자리 + 뒤로 젖힌 각도(옆·대각선에서도 날개가 보이게), flap: 위아래 날갯짓
  const flap = new THREE.Group();
  flap.add(mesh);
  const pivot = new THREE.Group();
  pivot.rotation.y = dir * 0.45;
  pivot.add(flap);
  return { pivot, flap, mesh };
}

export class EggWings {
  readonly group = new THREE.Group();
  private readonly left: { pivot: THREE.Group; flap: THREE.Group; mesh: THREE.InstancedMesh };
  private readonly right: { pivot: THREE.Group; flap: THREE.Group; mesh: THREE.InstancedMesh };
  private readonly material: THREE.MeshLambertMaterial;
  private t = 0;

  /**
   * @param voxelWorldSize 복셀 한 칸의 월드 크기 (actor와 같은 값)
   * @param depthScale actor의 앞뒤 깊이 배율
   */
  constructor(species: SpeciesId, voxelWorldSize: number, depthScale = 1) {
    const lay = eggWingLayout(species);
    this.material = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.left = buildWing(-1, this.material);
    this.right = buildWing(1, this.material);
    const baseTop = lay.bottomRow + 1;
    // 뿌리 셀은 알 가장자리 안쪽에 1칸 겹친다 → 바깥 면 기준으로 놓는다
    const y = baseTop - lay.rootY - 0.5;
    const z = -lay.halfDepth * 0.35 * depthScale; // 등 쪽에 붙임
    this.left.pivot.position.set(lay.leftRootX - 32, y, z);
    this.right.pivot.position.set(lay.rightRootX + 1 - 32, y, z);
    this.group.add(this.left.pivot, this.right.pivot);
    this.group.scale.setScalar(voxelWorldSize);
  }

  /** 상태별 날갯짓. angle +는 날개 끝이 위로. */
  update(dt: number, state: AnimState, reducedMotion = false): void {
    this.t += Math.min(dt, 0.1);
    const t = this.t;
    let a: number;
    if (reducedMotion) a = 0;
    else if (state === "rest") a = -0.55;
    else if (state === "walk") a = Math.sin(t * 15) * 0.6;
    else if (state === "happy") a = 0.15 + Math.sin(t * 20) * 0.7;
    else if (state === "talk") a = Math.sin(t * 7) * 0.3;
    else a = Math.sin(t * 3.2) * 0.22;
    this.left.flap.rotation.z = -a;
    this.right.flap.rotation.z = a;
  }

  dispose(): void {
    this.left.mesh.geometry.dispose();
    this.right.mesh.geometry.dispose();
    this.left.mesh.dispose();
    this.right.mesh.dispose();
    this.material.dispose();
  }
}
