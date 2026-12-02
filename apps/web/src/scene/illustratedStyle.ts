import * as THREE from "three";

/** Warm caramel-cinnamon ink inspired by fairytale storybook illustrations (never muddy black). */
export const INK_COLOR = "#78441e";

let sharedToonGradient: THREE.DataTexture | null = null;

/** Four luminous storybook cel bands: soft warm shade, mid, bright lit, crisp highlight. */
export function getToonGradient(): THREE.DataTexture {
  if (sharedToonGradient) return sharedToonGradient;
  const data = new Uint8Array([
    192, 192, 192, 255,
    224, 224, 224, 255,
    246, 246, 246, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGradient = tex;
  return tex;
}

export function createToonMaterial(
  hex: string,
  opts: { map?: THREE.Texture | null; lift?: number; side?: THREE.Side } = {}
): THREE.MeshToonMaterial {
  const color = new THREE.Color(hex);
  return new THREE.MeshToonMaterial({
    color,
    map: opts.map ?? null,
    gradientMap: getToonGradient(),
    emissive: color.clone(),
    emissiveMap: opts.map ?? null,
    emissiveIntensity: opts.lift ?? 0.2,
    side: opts.side ?? THREE.FrontSide,
  });
}

/** Inverted-hull contour: back faces pushed out along the vertex normal. */
export function createOutlineMaterial(
  thickness: number,
  color: string = INK_COLOR
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutline = { value: thickness };
    shader.vertexShader =
      "uniform float uOutline;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "vec3 transformed = vec3( position ) + normalize( normal ) * uOutline;"
      );
  };
  mat.customProgramCacheKey = () => `ink-outline-${thickness}`;
  return mat;
}

function toonFromStandard(src: THREE.MeshStandardMaterial): THREE.MeshToonMaterial {
  const toon = new THREE.MeshToonMaterial({
    color: src.color.clone(),
    map: src.map,
    gradientMap: getToonGradient(),
    emissive: src.emissive.clone(),
    emissiveMap: src.emissiveMap,
    emissiveIntensity: src.emissiveIntensity,
    transparent: src.transparent,
    opacity: src.opacity,
    side: src.side,
    alphaTest: src.alphaTest,
    depthWrite: src.depthWrite,
    vertexColors: src.vertexColors,
  });
  // Toon bands read darker than PBR; a small self-lift keeps pastel colors creamy.
  if (src.emissiveIntensity < 0.12 && src.emissive.getHex() === 0x000000) {
    toon.emissive.copy(src.color);
    toon.emissiveIntensity = 0.1;
  }
  return toon;
}

export interface IllustratedLookOptions {
  outlineThickness: number;
  outlineColor?: string;
  /** Materials whose instances are animated elsewhere and must stay untouched. */
  keep?: ReadonlySet<THREE.Material>;
  toonify?: boolean;
}

/**
 * Converts a subtree to the storybook look: cel-banded materials plus ink contours.
 * Returns every material it created so the owner can dispose them.
 */
export function applyIllustratedLook(
  root: THREE.Object3D,
  opts: IllustratedLookOptions
): THREE.Material[] {
  const created: THREE.Material[] = [];
  const outlineMat = createOutlineMaterial(
    opts.outlineThickness,
    opts.outlineColor ?? INK_COLOR
  );
  created.push(outlineMat);
  const toonCache = new Map<THREE.Material, THREE.Material>();

  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if (
      obj instanceof THREE.Mesh &&
      !(obj instanceof THREE.InstancedMesh) &&
      !obj.userData.isOutline
    ) {
      meshes.push(obj);
    }
  });

  for (const mesh of meshes) {
    const mat = mesh.material;
    if (Array.isArray(mat)) continue;
    const isKept = opts.keep?.has(mat) ?? false;

    if (opts.toonify !== false && !isKept && mat instanceof THREE.MeshStandardMaterial) {
      let toon = toonCache.get(mat);
      if (!toon) {
        toon = toonFromStandard(mat);
        toonCache.set(mat, toon);
        created.push(toon);
      }
      mesh.material = toon;
    }

    const solid =
      !mat.transparent || (mat as THREE.Material & { opacity: number }).opacity >= 0.95;
    if (!solid || mesh.userData.noOutline || mat instanceof THREE.MeshBasicMaterial) {
      continue;
    }
    const outline = new THREE.Mesh(mesh.geometry, outlineMat);
    outline.userData.isOutline = true;
    outline.castShadow = false;
    outline.receiveShadow = false;
    outline.raycast = () => undefined;
    mesh.add(outline);
  }

  return created;
}

/**
 * Screen pass that leaves the focus distance and crisp sky dome sharp while dissolving
 * far 3D terrain into painterly Kuwahara brush strokes, atmospheric haze, soft storybook
 * highlight bloom, warm color grading, and subtle cinematic vignette.
 */
export function createPaintedDistanceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tColor: { value: null },
      tDepth: { value: null },
      uTexel: { value: new THREE.Vector2(1, 1) },
      uNear: { value: 0.1 },
      uFar: { value: 100 },
      uFocus: { value: 7 },
      uRange: { value: 12 },
      uBrush: { value: 3 },
      uHaze: { value: new THREE.Color("#dfe8f2") },
      uHazeStrength: { value: 0.24 },
      uSaturation: { value: 1.09 },
      uWarmth: { value: 0.035 },
      uBloomLift: { value: 0.14 },
      uVignette: { value: 0.11 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tColor;
      uniform sampler2D tDepth;
      uniform vec2 uTexel;
      uniform float uNear;
      uniform float uFar;
      uniform float uFocus;
      uniform float uRange;
      uniform float uBrush;
      uniform vec3 uHaze;
      uniform float uHazeStrength;
      uniform float uSaturation;
      uniform float uWarmth;
      uniform float uBloomLift;
      uniform float uVignette;
      varying vec2 vUv;

      float viewDepth(float d) {
        float z = d * 2.0 - 1.0;
        return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
      }

      void quadrant(vec2 dir, float stepPx, inout vec3 bestMean, inout float bestVar) {
        vec3 sum = vec3(0.0);
        vec3 sumSq = vec3(0.0);
        for (int i = 0; i < 3; i++) {
          for (int j = 0; j < 3; j++) {
            vec2 off = vec2(float(i), float(j)) * dir * stepPx * uTexel;
            vec3 c = texture2D(tColor, vUv + off).rgb;
            sum += c;
            sumSq += c * c;
          }
        }
        vec3 mean = sum / 9.0;
        vec3 variance = abs(sumSq / 9.0 - mean * mean);
        float v = variance.r + variance.g + variance.b;
        if (v < bestVar) {
          bestVar = v;
          bestMean = mean;
        }
      }

      void main() {
        vec3 base = texture2D(tColor, vUv).rgb;
        float rawDepth = texture2D(tDepth, vUv).x;
        float depth = viewDepth(rawDepth);
        // Keep sky dome (depth >= 0.999) crisp so stars, crescent moon, and clouds stay sharp
        float isGeometry = step(rawDepth, 0.9992);
        float amt = clamp((depth - uFocus) / uRange, 0.0, 1.0) * isGeometry;
        vec3 col = base;
        if (amt > 0.02) {
          float stepPx = mix(1.0, uBrush, amt);
          vec3 bestMean = base;
          float bestVar = 1e9;
          quadrant(vec2(-1.0, -1.0), stepPx, bestMean, bestVar);
          quadrant(vec2(1.0, -1.0), stepPx, bestMean, bestVar);
          quadrant(vec2(-1.0, 1.0), stepPx, bestMean, bestVar);
          quadrant(vec2(1.0, 1.0), stepPx, bestMean, bestVar);
          col = mix(base, bestMean, smoothstep(0.0, 0.45, amt));
          col = mix(col, uHaze, amt * uHazeStrength);
        }

        // Soft 4-tap highlight bloom lift for glowing lanterns, sunlit water glints, and windows
        if (uBloomLift > 0.001) {
          vec2 bOff = uTexel * 2.5;
          vec3 b1 = texture2D(tColor, vUv + vec2(bOff.x, 0.0)).rgb;
          vec3 b2 = texture2D(tColor, vUv - vec2(bOff.x, 0.0)).rgb;
          vec3 b3 = texture2D(tColor, vUv + vec2(0.0, bOff.y)).rgb;
          vec3 b4 = texture2D(tColor, vUv - vec2(0.0, bOff.y)).rgb;
          vec3 bAvg = (b1 + b2 + b3 + b4) * 0.25;
          float bLuma = dot(bAvg, vec3(0.2126, 0.7152, 0.0722));
          float glowMask = smoothstep(0.76, 1.18, bLuma);
          col += bAvg * glowMask * uBloomLift;
        }

        // Storybook saturation & warm sunlit paper grading
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(luma), col, uSaturation);
        col *= vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.55);

        // Gentle radial storybook vignette
        vec2 centered = vUv - 0.5;
        float vig = 1.0 - dot(centered, centered) * uVignette * 2.2;
        col *= clamp(vig, 0.78, 1.0);

        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}
