/**
 * Shared uniforms + material patches for the village: billboard yaw, wind sway,
 * drifting cloud shadows. One uniform object is shared by every patched material.
 */
import * as THREE from "three";

export interface WorldUniforms {
  uTime: { value: number };
  uYaw: { value: number };
  uWind: { value: number };
  uCloud: { value: number };
  /** 1/cos(pitch): keeps vertical billboards' texels square under the tilted camera */
  uStretch: { value: number };
  /** luminance x intensity of the sun, for banded (toon) lighting */
  uSunLum: { value: number };
  /** 0 = smooth lambert, 1 = fully banded */
  uBands: { value: number };
  /** weather: ground wetness, snow cover on upward faces, sky colour for puddle sheen, snow light */
  uWet: { value: number };
  uSnowCover: { value: number };
  uSkyCol: { value: THREE.Color };
  uSnowLight: { value: number };
}

export function createWorldUniforms(): WorldUniforms {
  return {
    uTime: { value: 0 },
    uYaw: { value: 0 },
    uWind: { value: 1 },
    uCloud: { value: 0.22 },
    uStretch: { value: 1 },
    uSunLum: { value: 2.5 },
    uBands: { value: 1 },
    uWet: { value: 0 },
    uSnowCover: { value: 0 },
    uSkyCol: { value: new THREE.Color("#bfe0f2") },
    uSnowLight: { value: 1 },
  };
}

const CLOUD_GLSL = /* glsl */ `
  float vgHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float vgNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(vgHash(i), vgHash(i + vec2(1.0, 0.0)), f.x),
               mix(vgHash(i + vec2(0.0, 1.0)), vgHash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float vgCloudShadow(vec3 wp) {
    // pixel-snap to 1/8 tile so shadows read as pixel art, drift slowly
    vec2 p = floor(wp.xz * 8.0) / 8.0;
    vec2 q = p * 0.085 + vec2(uTime * 0.018, uTime * 0.007);
    float n = vgNoise(q) * 0.65 + vgNoise(q * 2.1 + 3.7) * 0.35;
    return smoothstep(0.52, 0.66, n);
  }
`;

export interface PatchOptions {
  /** rotate the local geometry around Y by the camera yaw (cylindrical billboard) */
  billboard?: boolean;
  /** bend vertices above y=0 with the wind; value = strength multiplier */
  sway?: number;
  /** apply drifting cloud shadows */
  cloud?: boolean;
  /** apply 3-band toon diffuse quantization (defaults to `cloud`) */
  bands?: boolean;
}

/**
 * Patches a Lambert/Standard/Basic/Depth material in place. Safe to call on
 * instanced or regular meshes. Keep geometry origin at the base for sway.
 */
export function patchWorldMaterial<T extends THREE.Material>(mat: T, uniforms: WorldUniforms, opts: PatchOptions): T {
  const prev = mat.onBeforeCompile;
  const doCloud = !!opts.cloud;
  const doBands = opts.bands ?? doCloud;

  mat.onBeforeCompile = (shader, renderer) => {
    prev?.call(mat, shader, renderer);
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uYaw = uniforms.uYaw;
    shader.uniforms.uWind = uniforms.uWind;
    shader.uniforms.uCloud = uniforms.uCloud;
    shader.uniforms.uStretch = uniforms.uStretch;
    shader.uniforms.uSunLum = uniforms.uSunLum;
    shader.uniforms.uBands = uniforms.uBands;
    shader.uniforms.uWet = uniforms.uWet;
    shader.uniforms.uSnowCover = uniforms.uSnowCover;
    shader.uniforms.uSkyCol = uniforms.uSkyCol;
    shader.uniforms.uSnowLight = uniforms.uSnowLight;
    const sway = opts.sway ?? 0;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uYaw;\nuniform float uWind;\nuniform float uStretch;\nvarying vec3 vVgWorld;\n` +
      shader.vertexShader;
    const bb = opts.billboard
      ? `{ transformed.y *= uStretch;
           float cy = cos(uYaw), sy = sin(uYaw);
           transformed = vec3(transformed.x * cy + transformed.z * sy, transformed.y, -transformed.x * sy + transformed.z * cy); }`
      : "";
    const swayCode =
      sway > 0
        ? `{
            #ifdef USE_INSTANCING
              vec3 vgOrigin = vec3(instanceMatrix[3].x, 0.0, instanceMatrix[3].z);
            #else
              vec3 vgOrigin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            #endif
            float vgPhase = vgOrigin.x * 0.61 + vgOrigin.z * 0.37;
            float vgH = max(position.y, 0.0);
            float vgS = (sin(uTime * 1.7 + vgPhase) * 0.6 + sin(uTime * 2.9 + vgPhase * 1.7) * 0.4) * uWind * ${sway.toFixed(3)};
            transformed.x += vgS * vgH * vgH;
            transformed.z += vgS * 0.35 * vgH * vgH;
          }`
        : "";
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>\n${bb}\n${swayCode}`
    );
    if (opts.billboard) {
      // light the billboard as if it faced up-and-toward the camera (soft, readable sprites)
      shader.vertexShader = shader.vertexShader.replace(
        "#include <beginnormal_vertex>",
        `vec3 objectNormal = normalize(vec3(sin(uYaw) * 0.55, 0.8, cos(uYaw) * 0.55));
         #ifdef USE_TANGENT
           vec3 objectTangent = vec3(1.0, 0.0, 0.0);
         #endif`
      );
    }
    shader.vertexShader = shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
       {
         vec4 vgWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           vgWp = instanceMatrix * vgWp;
         #endif
         vVgWorld = (modelMatrix * vgWp).xyz;
       }`
    );
    const hasLights = shader.fragmentShader.includes("#include <lights_fragment_end>");
    if (doCloud && hasLights) {
      shader.fragmentShader =
        `uniform float uTime;\nuniform float uCloud;\nuniform float uSunLum;\nuniform float uBands;\nuniform float uWet;\nuniform float uSnowCover;\nuniform vec3 uSkyCol;\nuniform float uSnowLight;\nvarying vec3 vVgWorld;\n${CLOUD_GLSL}\n` + shader.fragmentShader;
      // weather on the final colour: wet darkening + puddle sheen, snow on upward faces, frost
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `{
           vec3 wn = normalize(cross(dFdx(vVgWorld), dFdy(vVgWorld)));
           float up = abs(wn.y);
           vec2 cell = floor(vVgWorld.xz * 8.0);
           float n1 = vgHash(cell);
           if (uWet > 0.001) {
             outgoingLight *= 1.0 - 0.22 * uWet;
             // puddles: pixel patches on flat ground catch the sky
             // only on paths / paving (low-saturation albedo), never on grass or roofs-as-grass
             float sat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
             float pud = step(0.9, up) * step(sat, 0.22) * step(0.82, vgHash(floor(vVgWorld.xz * 2.0))) * step(0.45, vgHash(floor(vVgWorld.xz * 4.0) + 3.1));
             outgoingLight = mix(outgoingLight, uSkyCol * 0.85, pud * 0.3 * uWet);
           }
           if (uSnowCover > 0.001) {
             float onTop = ${opts.billboard ? "0.55" : "smoothstep(0.5, 0.75, up)"};
             // coherent cover: whole 0.5-unit patches fill first, then the last pixel gaps close
             float patchN = vgHash(floor(vVgWorld.xz * 2.0) + 7.7);
             float cover = step(patchN * 0.6 + n1 * 0.4, uSnowCover * 1.35) * onTop;
             vec3 snowCol = vec3(0.93, 0.96, 1.0) * uSnowLight;
             outgoingLight = mix(outgoingLight, snowCol, cover * ${opts.billboard ? "0.45" : "0.84"});
           }
         }
         #include <opaque_fragment>`
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
         reflectedLight.directDiffuse *= 1.0 - uCloud * vgCloudShadow(vVgWorld);
         ${
           doBands
             ? `{
           // toon bands: lit / half / shadow, so faces and shadows read as flat pixel-art tones
           vec3 vgDD = reflectedLight.directDiffuse;
           float vgMax = uSunLum * dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) * RECIPROCAL_PI + 1e-4;
           float vgR = clamp(dot(vgDD, vec3(0.299, 0.587, 0.114)) / vgMax, 0.0, 1.0);
           float vgB = vgR < 0.14 ? 0.0 : (vgR < 0.62 ? 0.55 : 1.0);
           reflectedLight.directDiffuse = mix(vgDD, vgDD * (vgB / max(vgR, 1e-3)), uBands);
         }`
             : ""
         }`
      );
    } else if (doBands && hasLights) {
      shader.fragmentShader =
        `uniform float uSunLum;\nuniform float uBands;\nvarying vec3 vVgWorld;\n` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
         {
           vec3 vgDD = reflectedLight.directDiffuse;
           float vgMax = uSunLum * dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)) * RECIPROCAL_PI + 1e-4;
           float vgR = clamp(dot(vgDD, vec3(0.299, 0.587, 0.114)) / vgMax, 0.0, 1.0);
           float vgB = vgR < 0.14 ? 0.0 : (vgR < 0.62 ? 0.55 : 1.0);
           reflectedLight.directDiffuse = mix(vgDD, vgDD * (vgB / max(vgR, 1e-3)), uBands);
         }`
      );
    } else {
      shader.fragmentShader = `varying vec3 vVgWorld;\n` + shader.fragmentShader;
    }
  };
  mat.customProgramCacheKey = () =>
    `vg-${opts.billboard ? 1 : 0}-${opts.sway ?? 0}-${doCloud ? 1 : 0}-${doBands ? 1 : 0}`;
  return mat;
}

/** Applies crisp 3-band pixel-art toon lighting to indoor room shell & furniture materials. */
export function patchRoomMaterial<T extends THREE.Material>(mat: T, uniforms: WorldUniforms): T {
  return patchWorldMaterial(mat, uniforms, { bands: true, cloud: false });
}
