import * as THREE from "three";
import {
  resolveCreatorProp,
  SPECIES_CREATOR_PRESETS,
  type CreatorExpression,
  type CreatorProp,
  type CreatorStudioConfig,
} from "../lib/creatorStudio";
import type { SpeciesId } from "../lib/types";
import { applyIllustratedLook, createToonMaterial } from "./illustratedStyle";

export interface Stylized3DPetHandle {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  tailGroup: THREE.Group;
  wingsGroup: THREE.Group;
  haloGroup: THREE.Group;
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  earsGroup?: THREE.Group;
  dispose: () => void;
}

// Com2uS-inspired vibrant fairytale creature builder:
// - Wide, open, luminous face area (~64% of head) framed by species fluff/wool/tufts
// - Large glossy jewel eyes with species-unique lower iris gradient & crisp highlights
// - Distinct slimmer non-fat silhouettes per species (zero shared potato blob!)
// - Warm caramel-cinnamon linework and cheerful two-legged fairytale posture
const OUTLINE_THICKNESS = 0.017;
const PEACH_FACE = "#fff0e6";
const EYE_DEEP = "#26122c";
const BLUSH_PINK = "rgba(255, 132, 174, 0.72)";
const NOSE_GLOW = "rgba(255, 154, 166, 0.34)";
const NOSE_CORAL = "#e86474";
const INNER_EAR_PINK = "#ff9db5";

interface SpeciesVisualSpec {
  headR: number;
  headScale: [number, number, number];
  headY: number;
  bodyHeight: number;
  bodyProfile: [number, number][]; // [radius, y-ratio 0..1]
  bodyScaleZ: number;
  irisColor: string;
  irisHighlight: string;
  faceMaskColor: string;
  bodyColor: string;
  bellyColor: string;
  accentColor: string;
  pawColor: string;
  outlineColor: string;
  legSpread: number;
  legHeight: number;
  armY: number;
  armX: number;
  floating?: boolean;
}

const SPECIES_VISUALS: Record<SpeciesId, SpeciesVisualSpec> = {
  // Cloud Lamb-Star spirit: puffy cream wool crown, amber-mint candy mini-horns, slim nimble body, caramel hooves
  lumi: {
    headR: 0.34,
    headScale: [1.08, 0.95, 0.94],
    headY: 0.73,
    bodyHeight: 0.44,
    bodyProfile: [
      [0.0, 0.0],
      [0.17, 0.06],
      [0.24, 0.28],
      [0.23, 0.62],
      [0.17, 0.9],
      [0.0, 1.0],
    ],
    bodyScaleZ: 0.92,
    irisColor: "#9c38c9",
    irisHighlight: "#dc82ff",
    faceMaskColor: PEACH_FACE,
    bodyColor: "#fff4cc",
    bellyColor: "#fffbeb",
    accentColor: "#ff72c0",
    pawColor: "#8f4e27",
    outlineColor: "#864b1e",
    legSpread: 0.12,
    legHeight: 0.15,
    armY: 0.41,
    armX: 0.23,
  },
  // Cheerful Sunny Shiba Pup: protruding 3D muzzle, diamond cheek-tufts, athletic lean pup torso
  shiba: {
    headR: 0.33,
    headScale: [1.08, 0.94, 0.98],
    headY: 0.75,
    bodyHeight: 0.46,
    bodyProfile: [
      [0.0, 0.0],
      [0.15, 0.05],
      [0.21, 0.28],
      [0.22, 0.64],
      [0.17, 0.92],
      [0.0, 1.0],
    ],
    bodyScaleZ: 0.9,
    irisColor: "#d97d26",
    irisHighlight: "#ffd06b",
    faceMaskColor: "#fff6ea",
    bodyColor: "#f7a855",
    bellyColor: "#fffaf2",
    accentColor: "#ff6e5a",
    pawColor: "#fff8ee",
    outlineColor: "#7e441d",
    legSpread: 0.115,
    legHeight: 0.17,
    armY: 0.43,
    armX: 0.21,
  },
  // Starlight Fennec Fox: slimmest graceful silhouette, giant wide fennec ears, lush cream fur neck-ruff, huge brush tail
  fox: {
    headR: 0.31,
    headScale: [1.02, 0.92, 0.98],
    headY: 0.76,
    bodyHeight: 0.46,
    bodyProfile: [
      [0.0, 0.0],
      [0.13, 0.05],
      [0.18, 0.3],
      [0.19, 0.68],
      [0.15, 0.93],
      [0.0, 1.0],
    ],
    bodyScaleZ: 0.88,
    irisColor: "#2bb88a",
    irisHighlight: "#7ef5c9",
    faceMaskColor: "#fff4eb",
    bodyColor: "#ff8c52",
    bellyColor: "#fff7ea",
    accentColor: "#54d6be",
    pawColor: "#633828",
    outlineColor: "#7d3d1f",
    legSpread: 0.105,
    legHeight: 0.18,
    armY: 0.43,
    armX: 0.19,
  },
  // Cozy Ribbon Kitten: wide charming kitty head, sleek petite pear body, upright S-tail
  cat: {
    headR: 0.33,
    headScale: [1.14, 0.91, 0.91],
    headY: 0.74,
    bodyHeight: 0.44,
    bodyProfile: [
      [0.0, 0.0],
      [0.15, 0.06],
      [0.21, 0.32],
      [0.19, 0.68],
      [0.15, 0.92],
      [0.0, 1.0],
    ],
    bodyScaleZ: 0.88,
    irisColor: "#338ff0",
    irisHighlight: "#8bd8ff",
    faceMaskColor: "#fff9f5",
    bodyColor: "#ffe4d4",
    bellyColor: "#fffaf6",
    accentColor: "#ff6b94",
    pawColor: "#fffaf6",
    outlineColor: "#78442a",
    legSpread: 0.11,
    legHeight: 0.16,
    armY: 0.42,
    armX: 0.2,
  },
  // Acorn Star Owlet: unmistakable avian teardrop torso, raised cream heart face disc, 3D curved golden beak, layered wings & talons
  owl: {
    headR: 0.33,
    headScale: [1.08, 0.95, 0.93],
    headY: 0.72,
    bodyHeight: 0.48,
    bodyProfile: [
      [0.0, 0.0],
      [0.14, 0.06],
      [0.25, 0.36],
      [0.27, 0.66],
      [0.2, 0.92],
      [0.0, 1.0],
    ],
    bodyScaleZ: 0.95,
    irisColor: "#f09e1f",
    irisHighlight: "#ffe66d",
    faceMaskColor: "#fff6e5",
    bodyColor: "#b8825e",
    bellyColor: "#faebd4",
    accentColor: "#ffd059",
    pawColor: "#f59d31",
    outlineColor: "#6e3e21",
    legSpread: 0.11,
    legHeight: 0.13,
    armY: 0.44,
    armX: 0.27,
  },
  // Sky Gem Baby Dragon: upright dino-pear stance, 3D projecting snout, curved ivory horns, scalloped crest & 3D bat wings
  dragon: {
    headR: 0.32,
    headScale: [0.98, 0.94, 1.08],
    headY: 0.75,
    bodyHeight: 0.47,
    bodyProfile: [
      [0.0, 0.0],
      [0.18, 0.06],
      [0.26, 0.3],
      [0.22, 0.64],
      [0.15, 0.92],
      [0.0, 1.0],
    ],
    bodyScaleZ: 0.96,
    irisColor: "#e6477b",
    irisHighlight: "#ff9bc0",
    faceMaskColor: "#e8fff4",
    bodyColor: "#5ed6a8",
    bellyColor: "#fff4b8",
    accentColor: "#ff9954",
    pawColor: "#48b88e",
    outlineColor: "#2d6a54",
    legSpread: 0.135,
    legHeight: 0.15,
    armY: 0.42,
    armX: 0.22,
  },
  // Celestial Star Wisp: zero-belly floating teardrop silhouette tapering into a curling wisp tail + halo + orbiting stars
  spirit: {
    headR: 0.33,
    headScale: [1.05, 0.97, 0.95],
    headY: 0.78,
    bodyHeight: 0.38,
    bodyProfile: [
      [0.0, 0.0],
      [0.07, 0.12],
      [0.14, 0.35],
      [0.2, 0.68],
      [0.17, 0.92],
      [0.0, 1.0],
    ],
    bodyScaleZ: 0.94,
    irisColor: "#7c5cf5",
    irisHighlight: "#b8c9ff",
    faceMaskColor: "#fff8ff",
    bodyColor: "#d9d0ff",
    bellyColor: "#f3efff",
    accentColor: "#ffd859",
    pawColor: "#c5b8ff",
    outlineColor: "#5c4a94",
    legSpread: 0,
    legHeight: 0,
    armY: 0.49,
    armX: 0.2,
    floating: true,
  },
};

function mixHex(hex: string, toward: string, t: number): string {
  return `#${new THREE.Color(hex).lerp(new THREE.Color(toward), t).getHexString()}`;
}

function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(pos[0], pos[1], pos[2]);
  mesh.rotation.set(rot[0], rot[1], rot[2]);
  mesh.scale.set(scale[0], scale[1], scale[2]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Rounded petal profile for ears, tufts and horns (never a hard cone). */
function createEarGeometry(width: number, height: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(width * 0.92, height * 0.1),
    new THREE.Vector2(width, height * 0.35),
    new THREE.Vector2(width * 0.78, height * 0.65),
    new THREE.Vector2(width * 0.42, height * 0.88),
    new THREE.Vector2(width * 0.14, height * 0.97),
    new THREE.Vector2(0.001, height),
  ];
  return new THREE.LatheGeometry(pts, 18);
}

function buildBodyLathe(spec: SpeciesVisualSpec): THREE.LatheGeometry {
  const control = spec.bodyProfile.map(
    ([r, t]) => new THREE.Vector2(r, t * spec.bodyHeight)
  );
  const pts = new THREE.SplineCurve(control).getSpacedPoints(36);
  pts[0].x = 0;
  pts[pts.length - 1].x = 0;
  for (const p of pts) p.x = Math.max(0, p.x);
  return new THREE.LatheGeometry(pts, 36, -Math.PI, Math.PI * 2);
}

/**
 * Paints a crisp 1024x512 equirectangular head texture centered on +Z (u=0.5, v=0.5).
 * Features a large, open Com2uS-style face area with tall jewel-gradient eyes,
 * glossy catchlights, warm nose-bridge glow, vivid oval blush, and expressive mouth.
 */
function paintExpressiveHeadTexture(
  species: SpeciesId,
  expr: CreatorExpression,
  spec: SpeciesVisualSpec,
  seed: number
): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    // Base vibrant fur/skin tone with subtle sunlit top-down cel bloom
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, mixHex(spec.bodyColor, "#ffffff", 0.16));
    bgGrad.addColorStop(0.55, spec.bodyColor);
    bgGrad.addColorStop(1, mixHex(spec.bodyColor, spec.outlineColor, 0.12));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle storybook paper grain
    const rand = seededRand(seed);
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle =
        rand() > 0.5 ? "rgba(255,255,255,0.05)" : "rgba(130,78,42,0.03)";
      ctx.beginPath();
      ctx.arc(rand() * W, rand() * H, 1 + rand() * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    const cx = W * 0.5;
    const cy = H * 0.52;

    // 1. LARGE OPEN FACE MASK (occupies ~64% of front hemisphere so face reads big & clear!)
    if (species === "lumi") {
      // Soft peach-cream face framed by scalloped wool-bang hairline
      ctx.fillStyle = spec.faceMaskColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 16, 178, 134, 0, 0, Math.PI * 2);
      ctx.fill();
      // Scalloped sunlit butter-cream bangs along top of face (Com2uS sheep hairline!)
      ctx.fillStyle = spec.bodyColor;
      ctx.strokeStyle = spec.outlineColor;
      ctx.lineWidth = 6;
      const bangPuffs: [number, number, number][] = [
        [-138, -72, 46],
        [-78, -96, 52],
        [0, -104, 56],
        [78, -96, 52],
        [138, -72, 46],
      ];
      for (const [bx, by, br] of bangPuffs) {
        ctx.beginPath();
        ctx.arc(cx + bx, cy + by, br, 0, Math.PI * 2);
        ctx.fill();
      }
      // Crisp warm caramel bang contour arc along lower edge of forehead tufts
      ctx.beginPath();
      ctx.moveTo(cx - 165, cy - 36);
      ctx.quadraticCurveTo(cx - 115, cy - 68, cx - 72, cy - 52);
      ctx.quadraticCurveTo(cx - 26, cy - 88, cx + 6, cy - 54);
      ctx.quadraticCurveTo(cx + 55, cy - 90, cx + 96, cy - 52);
      ctx.quadraticCurveTo(cx + 135, cy - 72, cx + 165, cy - 36);
      ctx.stroke();
    } else if (species === "shiba") {
      // Classic bright cream Shiba cheek & muzzle mask + signature oval eyebrow pips
      ctx.fillStyle = spec.faceMaskColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 54, 168, 98, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - 86, cy + 16, 98, 86, -0.15, 0, Math.PI * 2);
      ctx.ellipse(cx + 86, cy + 16, 98, 86, 0.15, 0, Math.PI * 2);
      ctx.fill();
      // Shiba cream eyebrows above the big eyes
      ctx.fillStyle = "#fff9ef";
      ctx.beginPath();
      ctx.ellipse(cx - 72, cy - 82, 24, 13, -0.18, 0, Math.PI * 2);
      ctx.ellipse(cx + 72, cy - 82, 24, 13, 0.18, 0, Math.PI * 2);
      ctx.fill();
    } else if (species === "fox") {
      // Crisp heart-cheek cream fennec mask
      ctx.fillStyle = spec.faceMaskColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 46, 166, 98, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - 88, cy + 18, 86, 72, -0.2, 0, Math.PI * 2);
      ctx.ellipse(cx + 88, cy + 18, 86, 72, 0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (species === "owl") {
      // Iconic bright cream heart-shaped owlet facial disc with caramel rim
      ctx.fillStyle = spec.faceMaskColor;
      ctx.strokeStyle = spec.outlineColor;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.ellipse(cx - 64, cy + 4, 108, 118, -0.12, 0, Math.PI * 2);
      ctx.ellipse(cx + 64, cy + 4, 108, 118, 0.12, 0, Math.PI * 2);
      ctx.fill();
      // Feather brow V-crest between eyes
      ctx.fillStyle = mixHex(spec.bodyColor, spec.outlineColor, 0.18);
      ctx.beginPath();
      ctx.moveTo(cx - 96, cy - 102);
      ctx.quadraticCurveTo(cx, cy - 42, cx + 96, cy - 102);
      ctx.quadraticCurveTo(cx, cy - 78, cx - 96, cy - 102);
      ctx.fill();
    } else if (species === "cat") {
      // Bright cream cat face + warm caramel tabby forehead stripes
      ctx.fillStyle = spec.faceMaskColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 18, 174, 128, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#d6875c";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      for (const [dx, len] of [[-32, 34], [0, 42], [32, 34]] as const) {
        ctx.beginPath();
        ctx.moveTo(cx + dx, cy - 146);
        ctx.lineTo(cx + dx * 0.85, cy - 146 + len);
        ctx.stroke();
      }
    } else if (species === "dragon") {
      // Luminous pastel mint-cream face with cheerful freckles & forehead star scale
      ctx.fillStyle = spec.faceMaskColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 28, 158, 110, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.accentColor;
      for (const [dx, dy, r] of [[-46, -104, 13], [0, -118, 15], [46, -104, 13]] as const) {
        ctx.beginPath();
        ctx.ellipse(cx + dx, cy + dy, r, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (species === "spirit") {
      // Glowing pastel aurora face with shimmering star forehead mark
      ctx.fillStyle = spec.faceMaskColor;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 14, 168, 124, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffe066";
      ctx.beginPath();
      const sy = cy - 96;
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? 22 : 8;
        const a = (i * Math.PI) / 4;
        ctx.lineTo(cx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    }

    // 2. WARM PEACH NOSE-BRIDGE GLOW (signature soft warmth from Com2uS sheep!)
    const bridgeGrad = ctx.createRadialGradient(cx, cy + 14, 4, cx, cy + 14, 52);
    bridgeGrad.addColorStop(0, NOSE_GLOW);
    bridgeGrad.addColorStop(1, "rgba(255, 154, 166, 0)");
    ctx.fillStyle = bridgeGrad;
    ctx.beginPath();
    ctx.arc(cx, cy + 14, 52, 0, Math.PI * 2);
    ctx.fill();

    // 3. VIVID OVAL ROSY BLUSH (tucked just under outer-lower corner of big eyes)
    const eyeDX = species === "owl" ? 80 : 78;
    const eyeY = cy - 10;
    const blushScale = expr === "shy" ? 1.24 : 1.0;
    for (const side of [-1, 1]) {
      const bx = cx + side * (eyeDX + 34);
      const by = eyeY + 58;
      ctx.fillStyle = BLUSH_PINK;
      ctx.beginPath();
      ctx.ellipse(bx, by, 34 * blushScale, 17 * blushScale, side * -0.1, 0, Math.PI * 2);
      ctx.fill();
      // Subtle glossy blush highlight dot
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.beginPath();
      ctx.ellipse(bx - side * 8, by - 4, 7, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. BIG, TALL, GLOSSY COM2US-STYLE JEWEL EYES!
    const drawJewelEye = (side: -1 | 1, rx: number, ry: number, extraSparkle: boolean) => {
      const ex = cx + side * eyeDX;
      const ey = eyeY;

      // Soft white sclera crescent rim on outer edge so eyes pop cleanly
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex, ey + 2, rx + 5, ry + 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deep velvety plum-chocolate base oval
      ctx.fillStyle = EYE_DEEP;
      ctx.beginPath();
      ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Luminous jewel-colored lower iris crescent (directly modeled on Com2uS violet sheep eyes!)
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, ey, rx * 0.9, ry * 0.92, 0, 0, Math.PI * 2);
      ctx.clip();

      const irisGrad = ctx.createRadialGradient(
        ex,
        ey + ry * 0.56,
        rx * 0.1,
        ex,
        ey + ry * 0.42,
        ry * 0.92
      );
      irisGrad.addColorStop(0, spec.irisHighlight);
      irisGrad.addColorStop(0.55, spec.irisColor);
      irisGrad.addColorStop(1, "rgba(38, 18, 44, 0)");
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(ex, ey + ry * 0.48, rx * 0.95, ry * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deep central pupil dot for lively depth
      ctx.fillStyle = EYE_DEEP;
      ctx.beginPath();
      ctx.ellipse(ex, ey - ry * 0.08, rx * 0.44, ry * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Thick curved upper eyelash wing
      ctx.strokeStyle = EYE_DEEP;
      ctx.lineWidth = 7.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(ex, ey + 6, rx * 1.05, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();

      // BIG glossy pure-white upper-left catchlight oval
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(ex - rx * 0.3, ey - ry * 0.34, rx * 0.38, ry * 0.3, -0.35, 0, Math.PI * 2);
      ctx.fill();

      // Secondary crisp lower-right sparkle dot (or 4-point star on spirit / sparkle)
      if (extraSparkle || species === "spirit") {
        const sx = ex + rx * 0.3;
        const sy = ey + ry * 0.36;
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const rad = i % 2 === 0 ? rx * 0.32 : rx * 0.11;
          const a = (i * Math.PI) / 4;
          ctx.lineTo(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(ex + rx * 0.32, ey + ry * 0.36, rx * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const baseRx = species === "owl" ? 42 : 36;
    const baseRy = species === "owl" ? 48 : 48;
    if (expr === "sleepy") {
      ctx.strokeStyle = EYE_DEEP;
      ctx.lineWidth = 9;
      ctx.lineCap = "round";
      for (const side of [-1, 1] as const) {
        const ex = cx + side * eyeDX;
        ctx.beginPath();
        ctx.moveTo(ex - 34, eyeY + 8);
        ctx.quadraticCurveTo(ex, eyeY + 26, ex + 34, eyeY + 8);
        ctx.stroke();
      }
    } else if (expr === "sparkle") {
      drawJewelEye(-1, baseRx * 1.1, baseRy * 1.08, true);
      drawJewelEye(1, baseRx * 1.1, baseRy * 1.08, true);
    } else if (expr === "shy") {
      drawJewelEye(-1, baseRx * 0.94, baseRy * 0.94, false);
      drawJewelEye(1, baseRx * 0.94, baseRy * 0.94, false);
    } else {
      drawJewelEye(-1, baseRx, baseRy, false);
      drawJewelEye(1, baseRx, baseRy, false);
    }

    // 5. EXPRESSIVE NOSE & JOYFUL SMILE / OPEN TONGUE (skip nose for species with 3D beak/snout!)
    const noseY = cy + 28;
    const mouthY = cy + 56;
    if (species === "lumi" || species === "cat") {
      // Sculpted rosy Y-heart nose like Com2uS sheep!
      ctx.fillStyle = NOSE_CORAL;
      ctx.strokeStyle = "#b54052";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(cx - 17, noseY - 6);
      ctx.quadraticCurveTo(cx, noseY - 11, cx + 17, noseY - 6);
      ctx.quadraticCurveTo(cx + 10, noseY + 12, cx, noseY + 14);
      ctx.quadraticCurveTo(cx - 10, noseY + 12, cx - 17, noseY - 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (species === "spirit") {
      // Tiny sparkling peach dot
      ctx.fillStyle = "#ff9bb5";
      ctx.beginPath();
      ctx.ellipse(cx, noseY, 7, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expressive mouth (drawn cleanly on face; owl has 3D golden beak above!)
    ctx.strokeStyle = spec.outlineColor;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (species !== "owl") {
      if (expr === "happy") {
        // Cheerful 'ω' upper lip + cute rosy open tongue (just like Com2uS sheep!)
        ctx.fillStyle = "#ff8fa3";
        ctx.beginPath();
        ctx.moveTo(cx - 24, mouthY + 2);
        ctx.quadraticCurveTo(cx, mouthY + 46, cx + 24, mouthY + 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Crisp 'ω' smile curves over top of open tongue
        ctx.beginPath();
        ctx.moveTo(cx, noseY + 12);
        ctx.lineTo(cx, mouthY - 2);
        ctx.moveTo(cx - 34, mouthY - 6);
        ctx.quadraticCurveTo(cx - 17, mouthY + 14, cx, mouthY - 2);
        ctx.quadraticCurveTo(cx + 17, mouthY + 14, cx + 34, mouthY - 6);
        ctx.stroke();
      } else if (expr === "sparkle") {
        ctx.beginPath();
        ctx.moveTo(cx - 34, mouthY - 4);
        ctx.quadraticCurveTo(cx - 16, mouthY + 16, cx, mouthY);
        ctx.quadraticCurveTo(cx + 16, mouthY + 16, cx + 34, mouthY - 4);
        ctx.stroke();
      } else if (expr === "sleepy") {
        ctx.fillStyle = "#ff9ab0";
        ctx.beginPath();
        ctx.ellipse(cx, mouthY + 6, 11, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(cx - 28, mouthY);
        ctx.quadraticCurveTo(cx - 13, mouthY + 12, cx, mouthY + 1);
        ctx.quadraticCurveTo(cx + 13, mouthY + 12, cx + 28, mouthY);
        ctx.stroke();
      }
    }

    if (species === "cat") {
      ctx.strokeStyle = spec.outlineColor;
      ctx.lineWidth = 4.5;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + side * 124, cy + 28);
        ctx.lineTo(cx + side * 168, cy + 22);
        ctx.moveTo(cx + side * 124, cy + 44);
        ctx.lineTo(cx + side * 168, cy + 48);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function paintBodyTexture(
  species: SpeciesId,
  spec: SpeciesVisualSpec
): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = spec.bodyColor;
    ctx.fillRect(0, 0, W, H);
    // Warm sunlit belly patch on front (+Z maps to x = W/2)
    const cx = W * 0.5;
    ctx.fillStyle = spec.bellyColor;
    ctx.beginPath();
    ctx.ellipse(cx, H * 0.52, W * 0.16, H * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    if (species === "owl") {
      // Crisp cute belly feather scallops
      ctx.strokeStyle = mixHex(spec.bodyColor, spec.outlineColor, 0.35);
      ctx.lineWidth = 5;
      for (let r = 0; r < 3; r++) {
        for (let c = -2; c <= 2; c++) {
          const fx = cx + c * 28 + (r % 2) * 14;
          const fy = H * 0.34 + r * 36;
          ctx.beginPath();
          ctx.arc(fx, fy, 11, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        }
      }
    } else if (species === "dragon") {
      // Horizontal cream belly plates
      ctx.strokeStyle = mixHex(spec.accentColor, spec.outlineColor, 0.45);
      ctx.lineWidth = 4;
      for (const y of [0.3, 0.48, 0.66]) {
        ctx.beginPath();
        ctx.moveTo(cx - 58, H * y);
        ctx.lineTo(cx + 58, H * y);
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function addCreatureProp(
  head: THREE.Group,
  body: THREE.Group,
  prop: Exclude<CreatorProp, "auto">,
  spec: SpeciesVisualSpec,
  mats: { accent: THREE.Material; dark: THREE.Material; gold: THREE.Material; white: THREE.Material; mint: THREE.Material }
): void {
  if (prop === "none") return;
  const r = spec.headR;
  if (prop === "ribbon") {
    const g = new THREE.Group();
    g.position.set(r * 0.66, r * 0.78, r * 0.36);
    g.rotation.set(0.1, 0.3, -0.45);
    addMesh(g, new THREE.SphereGeometry(0.085, 16, 12), mats.accent, [-0.08, 0, 0], [0, 0, 0.25], [1.2, 0.85, 0.5]);
    addMesh(g, new THREE.SphereGeometry(0.085, 16, 12), mats.accent, [0.08, 0, 0], [0, 0, -0.25], [1.2, 0.85, 0.5]);
    addMesh(g, new THREE.SphereGeometry(0.042, 12, 10), mats.white, [0, 0, 0.025]);
    head.add(g);
  } else if (prop === "beret") {
    const g = new THREE.Group();
    g.position.set(-0.02, r * 0.94, -0.02);
    g.rotation.set(0.06, 0, 0.18);
    addMesh(g, new THREE.SphereGeometry(r * 0.76, 22, 14), mats.accent, [0, 0, 0], [0, 0, 0], [1.08, 0.34, 1.04]);
    addMesh(g, new THREE.CapsuleGeometry(0.018, 0.045, 6, 10), mats.dark, [0, 0.1, 0], [0, 0, 0.2]);
    head.add(g);
  } else if (prop === "glasses") {
    for (const side of [-1, 1]) {
      const lens = addMesh(head, new THREE.TorusGeometry(0.082, 0.011, 10, 24), mats.gold, [side * 0.125, -0.005, r * 0.92]);
      lens.userData.noOutline = true;
    }
    const bridge = addMesh(head, new THREE.CapsuleGeometry(0.009, 0.055, 6, 8), mats.gold, [0, 0.004, r * 0.94], [0, 0, Math.PI / 2]);
    bridge.userData.noOutline = true;
  } else if (prop === "scarf") {
    const neckY = spec.headY - r * 0.72;
    addMesh(body, new THREE.TorusGeometry(0.18, 0.046, 12, 28), mats.accent, [0, neckY, 0.01], [Math.PI / 2, 0, 0], [1.08, 0.94, 1]);
    addMesh(body, new THREE.CapsuleGeometry(0.036, 0.12, 8, 12), mats.accent, [0.11, neckY - 0.1, 0.16], [0.22, 0, -0.25]);
  } else if (prop === "flower") {
    const f = new THREE.Group();
    f.position.set(-r * 0.64, r * 0.72, r * 0.42);
    f.rotation.set(0.16, -0.26, 0.34);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      addMesh(f, new THREE.SphereGeometry(0.045, 12, 10), mats.white, [Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0], [0, 0, 0], [1.05, 1.05, 0.45]);
    }
    addMesh(f, new THREE.SphereGeometry(0.04, 12, 10), mats.gold, [0, 0, 0.022]);
    head.add(f);
  } else if (prop === "star") {
    // Vibrant yellow-pink star hairpin (homage to Com2uS sheep sparkle charm!)
    const pin = new THREE.Group();
    pin.position.set(r * 0.48, r * 0.78, r * 0.56);
    pin.rotation.set(-0.22, 0.35, -0.28);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      addMesh(pin, new THREE.ConeGeometry(0.038, 0.095, 6), mats.gold, [Math.cos(a) * 0.048, Math.sin(a) * 0.048, 0], [0, 0, a - Math.PI / 2], [1, 1, 0.45]);
    }
    addMesh(pin, new THREE.SphereGeometry(0.044, 12, 10), mats.accent, [0, 0, 0.014], [0, 0, 0], [1, 1, 0.55]);
    head.add(pin);
  }
}

/**
 * Builds an expressive, species-distinct fairytale 3D creature with:
 * - Wide, luminous Com2uS-inspired face area & big glossy jewel eyes
 * - Nimble slim-tapered animal torso (unique silhouette per species)
 * - Sculpted 3D species anatomy (wool puffs & candy horns, muzzles, fennec ears & fur ruff,
 *   curved beak & layered wings, dragon crest & bat wings, floating wisp tail & halo)
 */
export function buildDistinct3DPetMesh(
  species: SpeciesId,
  config: CreatorStudioConfig,
  petId: number
): Stylized3DPetHandle {
  const spec = SPECIES_VISUALS[species] ?? SPECIES_VISUALS.lumi;
  const feat = Math.max(0.78, Math.min(1.38, config.featureSharpness / 100));
  const prop = resolveCreatorProp(species, config);

  const headTex = paintExpressiveHeadTexture(species, config.expression, spec, petId * 977 + 13);
  const bodyTex = paintBodyTexture(species, spec);

  const headMat = createToonMaterial("#ffffff", { map: headTex, lift: 0.24 });
  const bodySkinMat = createToonMaterial("#ffffff", { map: bodyTex, lift: 0.2 });
  const furMat = createToonMaterial(spec.bodyColor, { lift: 0.2 });
  const bellyMat = createToonMaterial(spec.bellyColor, { lift: 0.22 });
  const pawMat = createToonMaterial(spec.pawColor, { lift: 0.16 });
  const darkMat = createToonMaterial(mixHex(spec.outlineColor, spec.bodyColor, 0.25), { lift: 0.14 });
  const accentMat = createToonMaterial(spec.accentColor, { lift: 0.2 });
  const innerEarMat = createToonMaterial(INNER_EAR_PINK, { lift: 0.22 });
  const goldMat = createToonMaterial("#ffd95c", { lift: 0.3 });
  const amberHornMat = createToonMaterial("#f7a428", { lift: 0.24 });
  const mintTipMat = createToonMaterial("#5ed4c6", { lift: 0.24 });
  const whiteMat = createToonMaterial("#fffdf8", { lift: 0.22 });
  const darkNoseMat = createToonMaterial("#4a2820", { lift: 0.12 });

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  const tailGroup = new THREE.Group();
  const wingsGroup = new THREE.Group();
  const haloGroup = new THREE.Group();
  const earsGroup = new THREE.Group();

  root.add(bodyGroup);
  bodyGroup.add(headGroup, tailGroup, wingsGroup);
  headGroup.add(haloGroup, earsGroup);
  headGroup.position.set(0, spec.headY, 0);

  const bodyBaseY = spec.floating ? 0.26 : Math.max(0.08, spec.legHeight - 0.04);

  // 1. SLIM, SPECIES-DISTINCT TORSO (never a fat shared tube!)
  addMesh(
    bodyGroup,
    buildBodyLathe(spec),
    bodySkinMat,
    [0, bodyBaseY, 0],
    [0, 0, 0],
    [1, 1, spec.bodyScaleZ]
  );

  // 2. LARGE EXPRESSIVE HEAD (centered inside headGroup so head tilts smoothly!)
  // phiStart = -PI/2 puts u = 0.5 directly on +Z (front center), matching canvas X/Y!
  addMesh(
    headGroup,
    new THREE.SphereGeometry(spec.headR, 44, 32, -Math.PI / 2, Math.PI * 2),
    headMat,
    [0, 0, 0],
    [0, 0, 0],
    spec.headScale
  );

  // 3. SPECIES-SPECIFIC SCULPTED 3D HEAD ANATOMY, EARS, WOOL, MUZZLES & HORNS
  const r = spec.headR;
  const addPetalEarPair = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    tiltZ: number,
    tiltX: number,
    outerMat: THREE.Material,
    inner: boolean
  ) => {
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Group();
      ear.position.set(side * x, y, z);
      ear.rotation.set(tiltX, side * 0.12, -side * tiltZ);
      addMesh(ear, createEarGeometry(w, h), outerMat, [0, -h * 0.1, 0], [0, 0, 0], [1, 1, 0.48]);
      if (inner) {
        const m = addMesh(ear, createEarGeometry(w * 0.56, h * 0.64), innerEarMat, [0, -h * 0.02, w * 0.28], [0, 0, 0], [1, 1, 0.28]);
        m.userData.noOutline = true;
      }
      earsGroup.add(ear);
    }
  };

  if (species === "lumi") {
    // Scalloped puffy cloud-wool halo crown & fluffy side cheeks framing the wide face!
    const woolPuffs: [number, number, number, number][] = [
      [0, r * 0.88, 0.02, 0.135],
      [-0.17, r * 0.8, 0.03, 0.125],
      [0.17, r * 0.8, 0.03, 0.125],
      [-0.29, r * 0.52, -0.01, 0.115],
      [0.29, r * 0.52, -0.01, 0.115],
      [-0.33, r * 0.15, -0.02, 0.105],
      [0.33, r * 0.15, -0.02, 0.105],
      [-0.29, -r * 0.2, 0.01, 0.095],
      [0.29, -r * 0.2, 0.01, 0.095],
      [0, r * 0.65, -0.22, 0.15],
      [-0.18, r * 0.38, -0.24, 0.13],
      [0.18, r * 0.38, -0.24, 0.13],
    ];
    for (const [wx, wy, wz, wr] of woolPuffs) {
      addMesh(headGroup, new THREE.SphereGeometry(wr, 16, 12), furMat, [wx, wy, wz]);
    }
    // Droopy velvety lop ears peeking out beneath the cloud wool
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Group();
      ear.position.set(side * 0.33, 0.08, -0.02);
      ear.rotation.set(0.1, side * -0.15, -side * 1.18);
      addMesh(ear, createEarGeometry(0.085, 0.25 * feat), furMat, [0, -0.02, 0], [0, 0, 0], [1, 1, 0.46]);
      const inner = addMesh(ear, createEarGeometry(0.052, 0.18 * feat), innerEarMat, [0, 0.02, 0.024], [0, 0, 0], [1, 1, 0.28]);
      inner.userData.noOutline = true;
      earsGroup.add(ear);
    }
    // Two-tone curved candy mini-horns (amber base + mint-aqua tip!)
    for (const side of [-1, 1] as const) {
      const hornCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.17, r * 0.82, -0.02),
        new THREE.Vector3(side * 0.31, r * 0.96, -0.05),
        new THREE.Vector3(side * 0.42, r * 0.84, -0.08),
      ]);
      addMesh(headGroup, new THREE.TubeGeometry(hornCurve, 14, 0.052 * feat, 10, false), amberHornMat, [0, 0, 0]);
      addMesh(headGroup, new THREE.SphereGeometry(0.054 * feat, 12, 10), mintTipMat, [side * 0.42, r * 0.82, -0.08], [0, 0, side * -0.4], [1.1, 1.35, 0.9]);
    }
    // Wool neck tuft
    for (let i = -2; i <= 2; i++) {
      addMesh(bodyGroup, new THREE.SphereGeometry(0.072, 12, 10), furMat, [i * 0.068, bodyBaseY + spec.bodyHeight * 0.84, 0.14 - Math.abs(i) * 0.025]);
    }
  } else if (species === "shiba") {
    // Tall perked triangular shiba ears
    addPetalEarPair(0.115, 0.24 * feat, 0.2, r * 0.72, -0.02, 0.34, 0.14, furMat, true);
    // Sculpted 3D cute protruding muzzle + button nose
    addMesh(headGroup, new THREE.SphereGeometry(0.092, 18, 14), bellyMat, [0, -0.055, r * 0.88], [0, 0, 0], [1.15, 0.78, 0.92]);
    const nose = addMesh(headGroup, new THREE.SphereGeometry(0.028, 12, 10), darkNoseMat, [0, -0.028, r * 1.12], [0, 0, 0], [1.25, 0.88, 0.8]);
    nose.userData.noOutline = true;
    // Fluffy white cheek puffs giving distinct shiba silhouette
    for (const side of [-1, 1] as const) {
      addMesh(headGroup, new THREE.SphereGeometry(0.095, 14, 10), bellyMat, [side * 0.31, -0.07, 0.06], [0, 0, side * -0.25], [1.05, 0.72, 0.78]);
    }
    // Proud white chest fur ruff
    addMesh(bodyGroup, new THREE.SphereGeometry(0.115, 16, 12), bellyMat, [0, bodyBaseY + spec.bodyHeight * 0.72, 0.14], [0, 0, 0], [1.15, 0.92, 0.72]);
  } else if (species === "fox") {
    // HUGE wide expressive fennec ears!
    addPetalEarPair(0.145, 0.42 * feat, 0.21, r * 0.66, -0.02, 0.56, 0.08, furMat, true);
    // Delicate pointed fox muzzle
    addMesh(headGroup, new THREE.SphereGeometry(0.078, 16, 12), bellyMat, [0, -0.05, r * 0.9], [0, 0, 0], [0.98, 0.72, 1.12]);
    const nose = addMesh(headGroup, new THREE.SphereGeometry(0.024, 12, 10), darkNoseMat, [0, -0.032, r * 1.14], [0, 0, 0], [1.1, 0.85, 0.85]);
    nose.userData.noOutline = true;
    // Lush sculpted cream fur neck-ruff (natural fox fur collar!)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addMesh(
        bodyGroup,
        new THREE.SphereGeometry(0.078, 12, 10),
        bellyMat,
        [Math.sin(a) * 0.16, bodyBaseY + spec.bodyHeight * 0.84, Math.cos(a) * 0.15],
        [0, 0, 0],
        [1, 0.85, 1]
      );
    }
  } else if (species === "cat") {
    // Crisp lively triangular kitty ears
    addPetalEarPair(0.115, 0.22 * feat, 0.22, r * 0.7, -0.01, 0.32, 0.06, furMat, true);
    // Cute side cheek-tuft puffs for wide kitty silhouette
    for (const side of [-1, 1] as const) {
      addMesh(headGroup, new THREE.SphereGeometry(0.076, 12, 10), furMat, [side * 0.34, -0.05, 0.04], [0, 0, side * -0.35], [1.1, 0.68, 0.72]);
    }
    // Delicate cream neck fluff
    addMesh(bodyGroup, new THREE.SphereGeometry(0.09, 14, 10), bellyMat, [0, bodyBaseY + spec.bodyHeight * 0.78, 0.13], [0, 0, 0], [1.2, 0.75, 0.68]);
  } else if (species === "owl") {
    // Expressive feathered ear-horns
    addPetalEarPair(0.078, 0.2 * feat, 0.24, r * 0.72, -0.01, 0.52, 0.05, darkMat, false);
    // Sculpted 3D curved golden owlet beak!
    const beak = addMesh(headGroup, new THREE.ConeGeometry(0.052, 0.12, 10), goldMat, [0, -0.045, r * 0.96], [Math.PI * 0.62, 0, 0], [1, 1, 0.78]);
    beak.userData.noOutline = false;
  } else if (species === "dragon") {
    // Sculpted 3D dragon snout with nostrils!
    addMesh(headGroup, new THREE.SphereGeometry(0.095, 18, 14), furMat, [0, -0.055, r * 0.92], [0, 0, 0], [1.22, 0.76, 0.96]);
    for (const side of [-1, 1] as const) {
      const nos = addMesh(headGroup, new THREE.SphereGeometry(0.015, 8, 8), darkMat, [side * 0.036, -0.032, r * 1.15]);
      nos.userData.noOutline = true;
    }
    // Swept-back curved ivory-gold dragon horns
    for (const side of [-1, 1] as const) {
      const hc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.13, r * 0.78, 0.02),
        new THREE.Vector3(side * 0.19, r * 1.02, -0.08),
        new THREE.Vector3(side * 0.22, r * 1.16 * feat, -0.2),
      ]);
      addMesh(headGroup, new THREE.TubeGeometry(hc, 12, 0.034, 10, false), goldMat, [0, 0, 0]);
      // Side dragon cheek fins
      addMesh(headGroup, createEarGeometry(0.06, 0.15), accentMat, [side * 0.28, 0.02, -0.02], [0, side * 0.25, -side * 1.15], [1, 1, 0.4]);
    }
    // Scalloped dorsal crest spikes along head & back
    for (let i = 0; i < 4; i++) {
      const ang = 0.2 + i * 0.46;
      addMesh(headGroup, createEarGeometry(0.042, 0.1), accentMat, [0, Math.cos(ang) * r * 0.94, -Math.sin(ang) * r * 0.94], [-ang, 0, 0], [0.7, 1, 1]);
    }
  } else if (species === "spirit") {
    // Scalloped pastel aurora hair-tuft crown
    addMesh(headGroup, createEarGeometry(0.085, 0.2), furMat, [0, r * 0.88, 0.02], [-0.15, 0, 0.18]);
    addMesh(headGroup, createEarGeometry(0.06, 0.14), accentMat, [-0.12, r * 0.82, 0.05], [-0.1, 0, 0.48]);
    // Tilted golden starlight halo + orbiting glowing pastel star-orbs
    addMesh(haloGroup, new THREE.TorusGeometry(0.24 * feat, 0.024, 12, 32), goldMat, [0, r * 1.18, 0], [Math.PI / 2 - 0.18, 0.1, 0]);
    addMesh(haloGroup, new THREE.OctahedronGeometry(0.055, 0), goldMat, [-0.42, 0.18, 0.12]);
    addMesh(haloGroup, new THREE.OctahedronGeometry(0.046, 0), innerEarMat, [0.42, 0.28, -0.06]);
  }

  // 4. EXPRESSIVE ANIMAL ARMS / WINGS & NIMBLE LEGS / HOOVES / TALONS
  const makeArm = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * spec.armX, spec.armY, 0.04);
    if (species === "owl") {
      // Sculpted layered avian side wing!
      addMesh(pivot, new THREE.SphereGeometry(0.11, 16, 12), darkMat, [side * 0.04, -0.08, -0.02], [0.08, side * -0.15, side * 0.22], [0.46, 1.55, 0.95]);
      addMesh(pivot, new THREE.SphereGeometry(0.07, 12, 10), furMat, [side * 0.05, -0.16, -0.03], [0.1, 0, side * 0.3], [0.42, 1.2, 0.8]);
    } else if (species === "lumi") {
      // Cute two-tone lamb paw with caramel hoof tip (just like Com2uS sheep paws!)
      addMesh(pivot, new THREE.CapsuleGeometry(0.046, 0.075, 8, 12), furMat, [side * 0.03, -0.05, 0.04], [-0.35, 0, side * 0.42]);
      addMesh(pivot, new THREE.SphereGeometry(0.048, 12, 10), pawMat, [side * 0.065, -0.095, 0.075], [0, 0, 0], [1, 0.85, 1.15]);
    } else {
      addMesh(pivot, new THREE.CapsuleGeometry(0.044, 0.08, 8, 12), furMat, [side * 0.03, -0.055, 0.03], [-0.22, 0, side * 0.45]);
      addMesh(pivot, new THREE.SphereGeometry(0.046, 12, 10), pawMat, [side * 0.06, -0.105, 0.055], [0, 0, 0], [1, 0.82, 1.1]);
    }
    bodyGroup.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  let leftLeg: THREE.Object3D | undefined;
  let rightLeg: THREE.Object3D | undefined;
  if (!spec.floating) {
    const makeFoot = (side: -1 | 1) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * spec.legSpread, spec.legHeight, 0.02);
      pivot.userData.baseY = pivot.position.y;
      if (species === "owl") {
        // Golden 3-toed perched owlet talons
        addMesh(pivot, new THREE.CylinderGeometry(0.022, 0.02, 0.09, 8), pawMat, [0, -0.045, 0]);
        for (const toe of [-0.032, 0, 0.032]) {
          addMesh(pivot, new THREE.CapsuleGeometry(0.015, 0.055, 6, 8), pawMat, [toe, -0.095, 0.04], [Math.PI / 2, 0, toe * -6]);
        }
      } else {
        // Nimble tapered leg + distinct paw/hoof!
        addMesh(pivot, new THREE.CapsuleGeometry(0.048, Math.max(0.04, spec.legHeight - 0.08), 8, 12), furMat, [0, -spec.legHeight * 0.42, 0]);
        addMesh(pivot, new THREE.SphereGeometry(0.058, 14, 10), pawMat, [0, -spec.legHeight + 0.035, 0.038], [0, 0, 0], [1.0, 0.62, 1.38]);
      }
      bodyGroup.add(pivot);
      return pivot;
    };
    leftLeg = makeFoot(-1);
    rightLeg = makeFoot(1);
  }

  // 5. DISTINCT 3D TAILS & DRAGON WINGS
  const tailZ = -0.18;
  if (species === "lumi") {
    tailGroup.position.set(0, bodyBaseY + 0.14, tailZ);
    addMesh(tailGroup, new THREE.SphereGeometry(0.095, 14, 12), furMat, [0, 0, -0.04]);
    addMesh(tailGroup, new THREE.SphereGeometry(0.068, 12, 10), whiteMat, [0, 0.05, -0.09]);
  } else if (species === "shiba") {
    tailGroup.position.set(0, bodyBaseY + 0.18, tailZ);
    addMesh(tailGroup, new THREE.TorusGeometry(0.095 * feat, 0.052, 14, 24, Math.PI * 1.72), furMat, [0, 0.08, -0.06], [0, Math.PI / 2, 0.42]);
    addMesh(tailGroup, new THREE.SphereGeometry(0.056, 12, 10), bellyMat, [0, 0.15, -0.11]);
  } else if (species === "fox") {
    // Huge sweeping plush fox brush tail with cream flame tip!
    tailGroup.position.set(0, bodyBaseY + 0.14, tailZ);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.09, -0.16),
      new THREE.Vector3(0, 0.28 * feat, -0.28 * feat),
      new THREE.Vector3(0, 0.44 * feat, -0.2 * feat),
    ]);
    addMesh(tailGroup, new THREE.TubeGeometry(curve, 18, 0.095 * feat, 14, false), furMat, [0, 0, 0]);
    addMesh(tailGroup, new THREE.SphereGeometry(0.115 * feat, 16, 12), bellyMat, [0, 0.44 * feat, -0.19 * feat], [0, 0, 0], [0.95, 1.25, 0.95]);
  } else if (species === "cat") {
    // Slender graceful S-curved upright cat tail
    tailGroup.position.set(0, bodyBaseY + 0.12, tailZ);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.08, -0.14),
      new THREE.Vector3(0.05, 0.28 * feat, -0.2),
      new THREE.Vector3(0, 0.46 * feat, -0.13),
    ]);
    addMesh(tailGroup, new THREE.TubeGeometry(curve, 18, 0.036, 12, false), furMat, [0, 0, 0]);
    addMesh(tailGroup, new THREE.SphereGeometry(0.04, 12, 10), bellyMat, [0, 0.46 * feat, -0.13]);
  } else if (species === "owl") {
    // Fanned tail feathers
    tailGroup.position.set(0, bodyBaseY + 0.1, tailZ);
    for (const a of [-0.28, 0, 0.28]) {
      addMesh(tailGroup, new THREE.SphereGeometry(0.075, 12, 10), darkMat, [Math.sin(a) * 0.08, -0.02, -0.06], [0.45, a, 0], [0.65, 0.25, 1.65]);
    }
  } else if (species === "dragon") {
    // Long sweeping tapered dragon tail + heart/spade tip + real 3D sculpted dragon wings!
    tailGroup.position.set(0, bodyBaseY + 0.1, tailZ);
    const tc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.02, -0.18),
      new THREE.Vector3(0, 0.06, -0.34 * feat),
      new THREE.Vector3(0, 0.16, -0.44 * feat),
    ]);
    addMesh(tailGroup, new THREE.TubeGeometry(tc, 16, 0.055, 12, false), furMat, [0, 0, 0]);
    addMesh(tailGroup, new THREE.ConeGeometry(0.07, 0.13, 6), accentMat, [0, 0.18, -0.46 * feat], [-1.1, 0, 0], [1.1, 1, 0.4]);

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(0.14, 0.22, 0.3, 0.18);
    wingShape.quadraticCurveTo(0.22, 0.04, 0.24, -0.08);
    wingShape.quadraticCurveTo(0.12, -0.02, 0.09, -0.12);
    wingShape.quadraticCurveTo(0.04, -0.04, 0, 0);
    const wingGeom = new THREE.ExtrudeGeometry(wingShape, { depth: 0.024, bevelEnabled: false });
    for (const side of [-1, 1] as const) {
      const wing = new THREE.Group();
      wing.position.set(side * 0.14, bodyBaseY + 0.3, -0.16);
      wing.rotation.set(0.18, side * -0.48, side * 0.08);
      addMesh(wing, wingGeom.clone(), accentMat, [0, 0, 0], [0, 0, 0], [side * feat, feat, 1]);
      wingsGroup.add(wing);
    }
    wingGeom.dispose();
  } else if (species === "spirit") {
    // Graceful curling floating wisp tail tapering to a luminous point
    tailGroup.position.set(0, bodyBaseY + 0.05, -0.02);
    const wc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.04, 0),
      new THREE.Vector3(0, -0.09, -0.05),
      new THREE.Vector3(0.05, -0.18, -0.14),
      new THREE.Vector3(0.09, -0.13, -0.22),
    ]);
    addMesh(tailGroup, new THREE.TubeGeometry(wc, 16, 0.048, 12, false), furMat, [0, 0, 0]);
  }

  addCreatureProp(headGroup, bodyGroup, prop, spec, {
    accent: accentMat,
    dark: darkMat,
    gold: goldMat,
    white: whiteMat,
    mint: mintTipMat,
  });

  applyIllustratedLook(root, {
    outlineThickness: OUTLINE_THICKNESS,
    outlineColor: spec.outlineColor,
    toonify: false,
  });

  root.scale.setScalar((config.petScale / 100) * 1.24);
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) obj.userData.petId = petId;
  });

  const dispose = () => {
    headTex.dispose();
    bodyTex.dispose();
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  };

  return {
    root,
    bodyGroup,
    headGroup,
    tailGroup,
    wingsGroup,
    haloGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    earsGroup,
    dispose,
  };
}

// =============================================================================
// CHIIKAWA-STYLE COZY HAND-DRAWN STORYBOOK SKETCH RENDERER (256x256 Canvas)
// Soft marshmallow silhouette, tiny centered adorable face, rosy pastel cheeks,
// and gentle hand-drawn storybook ink wobble.
// =============================================================================
function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function wobblyPoly(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  wobble: number,
  rand: () => number,
  closed = true
): void {
  if (pts.length < 2) return;
  ctx.beginPath();
  const j = (v: number) => v + (rand() - 0.5) * wobble;
  ctx.moveTo(j(pts[0][0]), j(pts[0][1]));
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = (prev[0] + curr[0]) / 2 + (rand() - 0.5) * wobble;
    const my = (prev[1] + curr[1]) / 2 + (rand() - 0.5) * wobble;
    ctx.quadraticCurveTo(mx, my, j(curr[0]), j(curr[1]));
  }
  if (closed) {
    const last = pts[pts.length - 1];
    const first = pts[0];
    const mx = (last[0] + first[0]) / 2 + (rand() - 0.5) * wobble * 0.8;
    const my = (last[1] + first[1]) / 2 + (rand() - 0.5) * wobble * 0.8;
    ctx.quadraticCurveTo(mx, my, j(first[0]), j(first[1]));
  }
}

function wobblyEllipsePoints(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  steps = 16
): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

function paintLooseShape(
  ctx: CanvasRenderingContext2D,
  pts: [number, number][],
  fillHex: string,
  wobble: number,
  rand: () => number
): void {
  ctx.save();
  ctx.translate((rand() - 0.5) * wobble * 0.55, (rand() - 0.5) * wobble * 0.55);
  wobblyPoly(ctx, pts, wobble * 0.6, rand, true);
  ctx.fillStyle = fillHex;
  ctx.fill();
  ctx.restore();

  wobblyPoly(ctx, pts, wobble * 0.8, rand, true);
  ctx.strokeStyle = "#46352e";
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();
}

export function drawChiikawaSketchFrame(
  ctx: CanvasRenderingContext2D,
  species: SpeciesId,
  config: CreatorStudioConfig,
  wobbleFrame: number
): void {
  const size = ctx.canvas.width;
  ctx.clearRect(0, 0, size, size);

  const preset = SPECIES_CREATOR_PRESETS[species];
  const wobble = 1.0 + (config.sketchWobble / 100) * 4.2;
  const feat = Math.max(0.8, Math.min(1.35, config.featureSharpness / 100));
  const rand = seededRand(species.charCodeAt(0) * 97 + wobbleFrame * 131 + 17);
  const prop = resolveCreatorProp(species, config);

  ctx.save();
  const s = size / 256;
  ctx.scale(s, s);

  // Soft fluffy tail/wings behind body
  if (species === "fox" || species === "lumi") {
    paintLooseShape(ctx, wobblyEllipsePoints(190, 166, 26 * feat, 18 * feat, 12), preset.palette.primary, wobble, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(206, 152, 13 * feat, 11 * feat, 10), preset.palette.secondary, wobble * 0.6, rand);
  } else if (species === "shiba") {
    paintLooseShape(ctx, wobblyEllipsePoints(184, 168, 20 * feat, 19 * feat, 12), preset.palette.primary, wobble, rand);
  } else if (species === "cat") {
    wobblyPoly(ctx, [[160, 186], [192, 176], [204, 146], [192, 122]], wobble, rand, false);
    ctx.strokeStyle = "#46352e";
    ctx.lineWidth = 8.5;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.strokeStyle = preset.palette.primary;
    ctx.lineWidth = 4.2;
    ctx.stroke();
  } else if (species === "dragon") {
    paintLooseShape(ctx, wobblyEllipsePoints(66, 158, 20 * feat, 14 * feat, 10), preset.palette.accent, wobble, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(190, 158, 20 * feat, 14 * feat, 10), preset.palette.accent, wobble, rand);
  } else if (species === "owl") {
    paintLooseShape(ctx, wobblyEllipsePoints(72, 166, 16 * feat, 24 * feat, 10), preset.palette.dark, wobble, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(184, 166, 16 * feat, 24 * feat, 10), preset.palette.dark, wobble, rand);
  }

  // Adorable rounded marshmallow silhouette (head & chubby body merged smoothly)
  if (species === "spirit") {
    paintLooseShape(ctx, wobblyEllipsePoints(128, 138, 62, 58, 18), preset.palette.primary, wobble, rand);
    wobblyPoly(ctx, wobblyEllipsePoints(128, 56, 32 * feat, 8, 14), wobble * 0.7, rand, true);
    ctx.strokeStyle = "#f4cb5e";
    ctx.lineWidth = 4.5;
    ctx.stroke();
  } else {
    // Soft rounded ears
    if (species === "fox" || species === "lumi" || species === "shiba" || species === "cat") {
      const eh = (species === "lumi" ? 36 : 28) * feat;
      paintLooseShape(ctx, wobblyEllipsePoints(92, 80 - eh * 0.35, 16, eh * 0.62, 12), preset.palette.primary, wobble, rand);
      paintLooseShape(ctx, wobblyEllipsePoints(164, 80 - eh * 0.35, 16, eh * 0.62, 12), preset.palette.primary, wobble, rand);
      paintLooseShape(ctx, wobblyEllipsePoints(92, 82 - eh * 0.3, 8, eh * 0.34, 10), "#ffb7c8", wobble * 0.5, rand);
      paintLooseShape(ctx, wobblyEllipsePoints(164, 82 - eh * 0.3, 8, eh * 0.34, 10), "#ffb7c8", wobble * 0.5, rand);
    } else if (species === "owl") {
      paintLooseShape(ctx, wobblyEllipsePoints(86, 74, 12, 16 * feat, 10), preset.palette.dark, wobble, rand);
      paintLooseShape(ctx, wobblyEllipsePoints(170, 74, 12, 16 * feat, 10), preset.palette.dark, wobble, rand);
    } else if (species === "dragon") {
      paintLooseShape(ctx, wobblyEllipsePoints(98, 66, 10, 18 * feat, 10), preset.palette.secondary, wobble, rand);
      paintLooseShape(ctx, wobblyEllipsePoints(158, 66, 10, 18 * feat, 10), preset.palette.secondary, wobble, rand);
    }

    // Chubby little legs & arms
    paintLooseShape(ctx, wobblyEllipsePoints(108, 212, 13, 14, 10), preset.palette.primary, wobble * 0.7, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(148, 212, 13, 14, 10), preset.palette.primary, wobble * 0.7, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(78, 168, 14, 10, 10), preset.palette.primary, wobble * 0.7, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(178, 168, 14, 10, 10), preset.palette.primary, wobble * 0.7, rand);

    // Marshmallow body + cozy pastel bib
    paintLooseShape(ctx, wobblyEllipsePoints(128, 174, 48, 40, 16), preset.palette.primary, wobble, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(128, 180, 34, 24, 14), preset.palette.accent, wobble * 0.6, rand);

    // Plump marshmallow cheeks head
    paintLooseShape(ctx, wobblyEllipsePoints(128, 118, 62, 52, 18), preset.palette.primary, wobble, rand);

    if (species === "shiba") {
      ctx.fillStyle = preset.palette.secondary;
      ctx.beginPath();
      ctx.ellipse(128, 138, 36, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(108, 98, 5, 0, Math.PI * 2);
      ctx.arc(148, 98, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (species === "owl") {
      ctx.fillStyle = preset.palette.secondary;
      ctx.beginPath();
      ctx.ellipse(108, 122, 22, 22, 0, 0, Math.PI * 2);
      ctx.ellipse(148, 122, 22, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Adorable Chiikawa centered shiny eyes + soft pink oval blush
  const faceY = species === "spirit" ? 136 : 122;

  ctx.fillStyle = "rgba(255, 142, 164, 0.55)";
  ctx.beginPath();
  ctx.ellipse(90, faceY + 14, 15, 9, 0, 0, Math.PI * 2);
  ctx.ellipse(166, faceY + 14, 15, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#362723";
  ctx.strokeStyle = "#362723";
  ctx.lineWidth = 3.2;
  if (config.expression === "sleepy") {
    wobblyPoly(ctx, [[99, faceY + 2], [113, faceY + 3]], wobble * 0.4, rand, false);
    ctx.stroke();
    wobblyPoly(ctx, [[143, faceY + 3], [157, faceY + 2]], wobble * 0.4, rand, false);
    ctx.stroke();
  } else if (config.expression === "sparkle") {
    ctx.beginPath();
    ctx.arc(106, faceY + 4, 7, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(150, faceY + 4, 7, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  } else {
    // Big cute sparkling dot eyes with tiny white highlight
    for (const ex of [106, 150]) {
      ctx.fillStyle = "#362723";
      ctx.beginPath();
      ctx.ellipse(ex, faceY, 7.2, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(ex - 2.2, faceY - 2.6, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 2.2, faceY + 2.8, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Cute tiny 'ω' mouth or golden beak
  if (species === "owl") {
    paintLooseShape(ctx, [[128, faceY + 4], [122, faceY + 14], [134, faceY + 14]], "#f5b849", wobble * 0.4, rand);
  } else {
    ctx.strokeStyle = "#46352e";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(123, faceY + 11, 5, 0, Math.PI * 0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(133, faceY + 11, 5, Math.PI * 0.1, Math.PI);
    ctx.stroke();
  }

  // Cute doodle prop
  if (prop === "ribbon") {
    paintLooseShape(ctx, wobblyEllipsePoints(156, 76, 11, 8, 8), preset.palette.accent, wobble * 0.5, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(174, 76, 11, 8, 8), preset.palette.accent, wobble * 0.5, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(165, 76, 5, 5, 8), "#fffaf0", wobble * 0.4, rand);
  } else if (prop === "beret") {
    paintLooseShape(ctx, wobblyEllipsePoints(124, 68, 34, 13, 12), preset.palette.accent, wobble * 0.6, rand);
  } else if (prop === "glasses") {
    ctx.strokeStyle = "#d9a648";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(106, faceY, 13, 0, Math.PI * 2);
    ctx.arc(150, faceY, 13, 0, Math.PI * 2);
    ctx.stroke();
  } else if (prop === "scarf") {
    paintLooseShape(ctx, wobblyEllipsePoints(128, 158, 34, 9, 12), preset.palette.accent, wobble * 0.5, rand);
  } else if (prop === "flower") {
    paintLooseShape(ctx, wobblyEllipsePoints(84, 78, 11, 11, 10), "#fffaf2", wobble * 0.5, rand);
    paintLooseShape(ctx, wobblyEllipsePoints(84, 78, 5, 5, 8), "#ffd664", wobble * 0.4, rand);
  } else if (prop === "star") {
    paintLooseShape(ctx, [[128, 40], [134, 54], [148, 56], [136, 64], [140, 78], [128, 70], [116, 78], [120, 64], [108, 56], [122, 54]], "#ffd664", wobble * 0.4, rand);
  }

  ctx.restore();
}

