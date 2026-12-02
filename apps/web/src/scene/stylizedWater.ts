import * as THREE from "three";
import type { IslandLevel } from "../lib/island";
import type { LightingState } from "./clock";

export interface StylizedWaterHandle {
  group: THREE.Group;
  update: (elapsedSec: number, lighting: LightingState) => void;
  dispose: () => void;
}

function makeSeabedTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (ctx) {
    // Warm sunlit shallow turquoise-sand seabed with gentle underwater caustic ripples
    const grad = ctx.createRadialGradient(256, 230, 30, 256, 256, 260);
    grad.addColorStop(0, "#d9c89c");
    grad.addColorStop(0.45, "#8cc4b6");
    grad.addColorStop(0.8, "#3e8aa8");
    grad.addColorStop(1, "#1e547d");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    // Subtle submerged pebbles & sandy ripples
    for (let i = 0; i < 240; i++) {
      const px = ((i * 137) % 500) + 6;
      const py = ((i * 223) % 500) + 6;
      const r = 2 + (i % 5) * 1.5;
      ctx.fillStyle =
        i % 3 === 0
          ? "rgba(255, 244, 210, 0.22)"
          : i % 3 === 1
            ? "rgba(65, 118, 128, 0.2)"
            : "rgba(210, 185, 140, 0.25)";
      ctx.beginPath();
      ctx.ellipse(px, py, r * 1.4, r, (i % 7) * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Translucent stylized anime/Ghibli harbor water inspired by cel-shaded coastal games:
 * - Visible sandy-turquoise seabed & submerged pebbles beneath semi-transparent water
 * - Gentle animated Gerstner surface waves
 * - Shallow aqua -> deep cerulean gradient with shoreline & pier-piling foam rings
 * - Voronoi caustic web + sparkling sun/moon specular glint path
 */
export function buildStylizedWater(islandLevel: IslandLevel): StylizedWaterHandle {
  const group = new THREE.Group();
  const seabedTex = makeSeabedTexture();

  // 1. Visible sculpted seabed under the translucent water surface
  const seabedGeom = new THREE.PlaneGeometry(86, 68, 24, 24);
  const seabedPos = seabedGeom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < seabedPos.count; i++) {
    const x = seabedPos.getX(i);
    const y = seabedPos.getY(i);
    // Gentle undulation + shallow sandbank near pier, deeper out to sea
    const distFromPier = Math.hypot(x * 0.55, (y + 3) * 0.7);
    const depth = -0.35 - Math.min(2.1, distFromPier * 0.085) + Math.sin(x * 0.35) * Math.cos(y * 0.3) * 0.14;
    seabedPos.setZ(i, depth);
  }
  seabedGeom.computeVertexNormals();
  const seabedMat = new THREE.MeshBasicMaterial({ map: seabedTex });
  const seabedMesh = new THREE.Mesh(seabedGeom, seabedMat);
  seabedMesh.rotation.x = -Math.PI / 2;
  seabedMesh.position.set(0, -1.12, 4.5);
  seabedMesh.userData.noOutline = true;
  group.add(seabedMesh);

  // Subtle submerged stones peeking through the crystal-clear shallow water near the pier
  const subRockMat = new THREE.MeshBasicMaterial({ color: "#7aa9a2" });
  const subRockGeom = new THREE.DodecahedronGeometry(0.45, 0);
  const stoneSpots: [number, number, number, number][] = [
    [-3.6, -1.12, 5.4, 1.1],
    [-1.1, -1.16, 6.2, 0.9],
    [1.8, -1.14, 5.7, 1.2],
    [4.4, -1.1, 4.9, 1.0],
    [6.6, -1.12, 5.6, 1.3],
    [-6.1, -1.14, 5.2, 1.15],
  ];
  const subRockMeshes: THREE.Mesh[] = [];
  for (const [rx, ry, rz, sc] of stoneSpots) {
    const m = new THREE.Mesh(subRockGeom, subRockMat);
    m.position.set(rx, ry, rz);
    m.scale.set(sc * 1.4, sc * 0.42, sc);
    m.rotation.y = rx * 0.7;
    m.userData.noOutline = true;
    group.add(m);
    subRockMeshes.push(m);
  }

  // 2. Translucent animated GLSL stylized water surface
  const pierHalfX = islandLevel >= 3 ? 11.9 : islandLevel >= 2 ? 11.4 : 5.4;
  const pierMaxZ = islandLevel >= 4 ? 7.45 : 4.45;
  const uniforms = {
    uTime: { value: 0 },
    uShallowColor: { value: new THREE.Color("#4ee2df") },
    uMidColor: { value: new THREE.Color("#29a5d4") },
    uDeepColor: { value: new THREE.Color("#185da3") },
    uFoamColor: { value: new THREE.Color("#f5fcff") },
    uSunColor: { value: new THREE.Color("#fff4cc") },
    uSunDir: { value: new THREE.Vector3(0.42, 0.55, -0.72).normalize() },
    uPierHalfX: { value: pierHalfX },
    uPierMaxZ: { value: pierMaxZ },
    uNightFactor: { value: 0 },
  };

  const waterMat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormal;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        // Gentle layered anime ocean swells
        float w1 = sin(worldPos.x * 0.65 + uTime * 1.45) * 0.045;
        float w2 = cos(worldPos.z * 0.82 - uTime * 1.18 + worldPos.x * 0.25) * 0.038;
        float w3 = sin((worldPos.x - worldPos.z) * 1.15 + uTime * 2.1) * 0.018;
        worldPos.y += w1 + w2 + w3;

        float dx = cos(worldPos.x * 0.65 + uTime * 1.45) * 0.045 * 0.65
                 - sin(worldPos.z * 0.82 - uTime * 1.18 + worldPos.x * 0.25) * 0.038 * 0.25;
        float dz = -sin(worldPos.z * 0.82 - uTime * 1.18 + worldPos.x * 0.25) * 0.038 * 0.82;
        vNormal = normalize(vec3(-dx * 2.8, 1.0, -dz * 2.8));
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uShallowColor;
      uniform vec3 uMidColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uPierHalfX;
      uniform float uPierMaxZ;
      uniform float uNightFactor;

      varying vec3 vWorldPos;
      varying vec3 vNormal;

      vec2 hash2(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }

      // Smooth Voronoi cell distance for crisp stylized anime water caustics
      float voronoiEdge(vec2 x, float t) {
        vec2 n = floor(x);
        vec2 f = fract(x);
        float f1 = 8.0;
        float f2 = 8.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash2(n + g);
            o = 0.5 + 0.42 * sin(t + 6.2831 * o);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < f1) {
              f2 = f1;
              f1 = d;
            } else if (d < f2) {
              f2 = d;
            }
          }
        }
        return sqrt(f2) - sqrt(f1);
      }

      // Signed distance to the harbor pier rectangle (negative inside pier, positive out in water)
      float sdBox(vec2 p, vec2 b) {
        vec2 d = abs(p) - b;
        return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
      }

      void main() {
        vec2 wp = vWorldPos.xz;

        // Distance from pier & waterfront shoreline
        float pierDist = sdBox(wp - vec2(0.0, 0.35), vec2(uPierHalfX, uPierMaxZ - 0.35));
        float backShoreDist = max(0.0, wp.y + 4.4);
        float shore = min(max(0.0, pierDist), backShoreDist);

        // Shallow turquoise -> mid azure -> deep cobalt gradient
        float shallowMask = 1.0 - smoothstep(0.0, 4.6, shore);
        float deepMask = smoothstep(3.8, 17.5, shore);
        vec3 baseCol = mix(uMidColor, uShallowColor, shallowMask);
        baseCol = mix(baseCol, uDeepColor, deepMask);

        // Dual-layer animated Voronoi caustics & painterly horizontal wave ribbons
        vec2 uv1 = wp * 0.46 + vec2(uTime * 0.14, -uTime * 0.09);
        vec2 uv2 = wp * 0.34 + vec2(-uTime * 0.11, uTime * 0.13);
        float c1 = 1.0 - smoothstep(0.0, 0.13, voronoiEdge(uv1, uTime * 0.9));
        float c2 = 1.0 - smoothstep(0.0, 0.16, voronoiEdge(uv2, uTime * 0.7));
        float caustic = clamp(c1 * 0.65 + c2 * 0.45, 0.0, 1.0);

        // Soft painted cel ripple bands
        float rippleWave = sin(wp.x * 1.9 + sin(wp.y * 1.4 + uTime * 1.3) * 1.6 + uTime * 1.8)
                         * cos(wp.y * 2.6 - uTime * 1.15);
        float rippleHighlight = smoothstep(0.55, 0.85, rippleWave);

        // Delicate lacy animated shoreline & dock-piling foam (never a thick opaque white slab!)
        float foamWave = sin(shore * 6.5 - uTime * 2.8 + sin(wp.x * 1.8) * 1.4) * 0.5 + 0.5;
        float lace = 1.0 - smoothstep(0.08, 0.22, voronoiEdge(wp * 0.95 + vec2(uTime * 0.15, -uTime * 0.1), uTime));
        float innerFoam = (1.0 - smoothstep(0.02, 0.36, shore)) * smoothstep(0.35, 0.72, foamWave * 0.7 + lace * 0.45);
        float outerFoamRing = smoothstep(0.52, 0.75, shore) * (1.0 - smoothstep(0.75, 1.05, shore)) * smoothstep(0.68, 0.9, foamWave);

        // Delicate crisp foam rings hugging front pier pilings
        float pilingFoam = 0.0;
        for (int i = -2; i <= 2; i++) {
          float px = float(i) * 2.45;
          float dP = length(wp - vec2(px, 4.28));
          pilingFoam = max(pilingFoam, smoothstep(0.14, 0.22, dP) * (1.0 - smoothstep(0.24, 0.44, dP)) * (0.7 + 0.3 * sin(uTime * 3.0 + float(i))));
        }
        float foam = clamp(innerFoam * 0.85 + outerFoamRing * 0.42 + pilingFoam * 0.78, 0.0, 1.0);

        // Crisp anime specular sparkles & Fresnel sky reflection
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 n = normalize(vNormal + vec3(
          sin(wp.x * 3.6 + uTime * 2.2) * 0.1,
          0.0,
          cos(wp.y * 4.0 - uTime * 1.9) * 0.1
        ));
        float fresnel = pow(1.0 - max(dot(n, viewDir), 0.0), 2.8);
        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(n, halfVec), 0.0), 44.0);
        float sparkleNoise = smoothstep(0.58, 0.88, sin(wp.x * 6.2 + uTime * 3.4) * cos(wp.y * 6.8 - uTime * 2.9));
        float glint = (spec * 1.4 + sparkleNoise * 0.42) * (1.0 - uNightFactor * 0.25);

        vec3 col = baseCol;
        col += mix(vec3(0.45, 0.95, 0.98), uSunColor, 0.4) * caustic * (0.3 + shallowMask * 0.18);
        col += vec3(0.78, 0.97, 1.0) * rippleHighlight * 0.18;
        col = mix(col, mix(uSunColor, vec3(0.52, 0.86, 1.0), 0.6), fresnel * 0.28);
        col += uSunColor * glint * 0.78;
        col = mix(col, uFoamColor, foam);

        // Translucent alpha: clear turquoise near the dock & pilings so seabed & pilings show through!
        float alpha = mix(0.68, 0.92, clamp(deepMask * 0.78 + fresnel * 0.3, 0.0, 1.0));
        alpha = max(alpha, foam * 0.92);

        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }
    `,
  });

  const waterGeom = new THREE.PlaneGeometry(86, 68, 72, 56);
  const waterMesh = new THREE.Mesh(waterGeom, waterMat);
  waterMesh.rotation.x = -Math.PI / 2;
  waterMesh.position.set(0, -0.56, 4.5);
  waterMesh.renderOrder = 2;
  waterMesh.userData.noOutline = true;
  group.add(waterMesh);

  const update = (elapsedSec: number, lighting: LightingState) => {
    uniforms.uTime.value = elapsedSec;

    const palette =
      lighting.period === "night"
        ? { shallow: "#1b5980", mid: "#113569", deep: "#091b42", foam: "#98c4eb", sun: "#d8e7ff", seabed: "#2b456b", rock: "#264663", night: 1 }
        : lighting.period === "sunset"
          ? { shallow: "#3dbdb8", mid: "#2876ab", deep: "#1e3d75", foam: "#ffe4d4", sun: "#ffc78c", seabed: "#c9aa98", rock: "#64828a", night: 0.25 }
          : lighting.period === "morning"
            ? { shallow: "#32d9db", mid: "#1c98cf", deep: "#12549c", foam: "#f7fdff", sun: "#fff5cc", seabed: "#e8f2ee", rock: "#5e9e9b", night: 0 }
            : { shallow: "#2bd4db", mid: "#1592cc", deep: "#0f549e", foam: "#ffffff", sun: "#fff8db", seabed: "#edf5f2", rock: "#5a9c9a", night: 0 };

    uniforms.uShallowColor.value.lerp(new THREE.Color(palette.shallow), 0.08);
    uniforms.uMidColor.value.lerp(new THREE.Color(palette.mid), 0.08);
    uniforms.uDeepColor.value.lerp(new THREE.Color(palette.deep), 0.08);
    uniforms.uFoamColor.value.lerp(new THREE.Color(palette.foam), 0.08);
    uniforms.uSunColor.value.lerp(new THREE.Color(palette.sun), 0.08);
    seabedMat.color.lerp(new THREE.Color(palette.seabed), 0.08);
    subRockMat.color.lerp(new THREE.Color(palette.rock), 0.08);
    uniforms.uNightFactor.value += (palette.night - uniforms.uNightFactor.value) * 0.08;
  };

  const dispose = () => {
    seabedGeom.dispose();
    seabedMat.dispose();
    seabedTex.dispose();
    subRockGeom.dispose();
    subRockMat.dispose();
    waterGeom.dispose();
    waterMat.dispose();
    subRockMeshes.length = 0;
  };

  return { group, update, dispose };
}
