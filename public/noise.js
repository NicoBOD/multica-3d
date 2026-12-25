// Bruits partagés : une seule image qui se répète, lue par le ciel, la mer, la pierre et l'herbe.
import * as THREE from "three";

/** Nombre stable de 0 à 1 pour un point de grille. */
export const grid = (x, y, s = 0) => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul((s | 0) + 11, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const soft = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** Bruit doux de 0 à 1. wrap = période, pour une image qui se répète sans couture. */
export function noise(x, y, s = 0, wrap = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), u = soft(x - xi), v = soft(y - yi);
  const w = wrap ? (n) => ((n % wrap) + wrap) % wrap : (n) => n;
  const a = grid(w(xi), w(yi), s), b = grid(w(xi + 1), w(yi), s), c = grid(w(xi), w(yi + 1), s), d = grid(w(xi + 1), w(yi + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Bruit à plusieurs échelles, de 0 à 1. */
export function fbm(x, y, oct = 4, s = 0, wrap = 0) {
  let a = 0.5, sum = 0, top = 0;
  for (let i = 0; i < oct; i++) (sum += a * noise(x, y, s + i * 17, wrap)), (top += a), (x *= 2), (y *= 2), (wrap *= 2), (a *= 0.5);
  return sum / top;
}
/** Crêtes : de 0 (vallée) à 1 (arête vive). */
export function ridges(x, y, oct = 5, s = 0) {
  let a = 0.5, sum = 0, top = 0, keep = 1;
  for (let i = 0; i < oct; i++) {
    const r = 1 - Math.abs(noise(x, y, s + i * 31) * 2 - 1), n = r * r * keep;
    (sum += n * a), (top += a), (keep = Math.min(1, n * 1.8)), (x = x * 2.03 + 7.1), (y = y * 2.03 - 3.7), (a *= 0.5);
  }
  return sum / top;
}

const SIZE = 256;
let shared = null;
/** r = nuages, g = moutonnement fin, b = grain, a = cellules (écume, laine, terre craquelée). */
export function noiseTexture() {
  if (shared) return shared;
  const data = new Uint8Array(SIZE * SIZE * 4), px = new Float32Array(SIZE * SIZE * 4), lo = [9, 9, 9, 9], hi = [-9, -9, -9, -9], CELLS = 12;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4, u = x / SIZE, v = y / SIZE;
    px[i] = fbm(u * 4, v * 4, 5, 3, 4);
    px[i + 1] = fbm(u * 16, v * 16, 3, 71, 16);
    px[i + 2] = noise(u * 128, v * 128, 5, 128) * 0.6 + noise(u * 64, v * 64, 9, 64) * 0.4;
    let d = 9;
    const cx = Math.floor(u * CELLS), cy = Math.floor(v * CELLS);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const gx = (cx + a + CELLS) % CELLS, gy = (cy + b + CELLS) % CELLS;
      d = Math.min(d, Math.hypot(cx + a + grid(gx, gy, 5) - u * CELLS, cy + b + grid(gx, gy, 6) - v * CELLS));
    }
    px[i + 3] = d;
    for (let k = 0; k < 4; k++) (lo[k] = Math.min(lo[k], px[i + k])), (hi[k] = Math.max(hi[k], px[i + k]));
  }
  for (let i = 0; i < px.length; i++) data[i] = ((px[i] - lo[i % 4]) / (hi[i % 4] - lo[i % 4])) * 255;
  shared = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
  shared.magFilter = THREE.LinearFilter, shared.minFilter = THREE.LinearMipmapLinearFilter;
  shared.generateMipmaps = true, shared.anisotropy = 8, shared.needsUpdate = true;
  return shared;
}

/** Heure et vent communs à tout ce qui ondule. */
export const wind = { time: { value: 0 }, force: { value: 1 } };

/**
 * Donne du grain à une matière unie (enduit, pierre, terre) : taches légères de loin, grain et petit
 * relief de près. Le motif suit la position dans le monde, il ne demande donc pas de coordonnées.
 */
export function grain(material, amount = 1) {
  const before = material.onBeforeCompile;
  material.userData.grain = amount;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    shader.uniforms.tNoise = { value: noiseTexture() };
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGrain; varying vec3 vGrainN;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 grainP = vec4(transformed, 1.0); vec3 grainN = objectNormal;
        #ifdef USE_INSTANCING
          grainP = instanceMatrix * grainP; grainN = mat3(instanceMatrix) * grainN;
        #endif
        vGrain = (modelMatrix * grainP).xyz; vGrainN = mat3(modelMatrix) * grainN;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
      varying vec3 vGrain; varying vec3 vGrainN; uniform sampler2D tNoise;
      vec4 grainAt(vec3 p, vec3 w) { return texture2D(tNoise, p.zy) * w.x + texture2D(tNoise, p.xz) * w.y + texture2D(tNoise, p.xy) * w.z; }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 grainW = abs(normalize(vGrainN)); grainW = grainW * grainW; grainW /= grainW.x + grainW.y + grainW.z;
        float grainFar = length(vViewPosition), grainNear = 1.0 - smoothstep(18.0, 90.0, grainFar);
        vec4 grainA = grainAt(vGrain * 0.045, grainW), grainB = grainAt(vGrain * 0.31, grainW);
        diffuseColor.rgb *= 1.0 + ${amount.toFixed(2)} * ((grainA.r - 0.5) * 0.16 + (grainB.g - 0.5) * 0.13 * grainNear + (grainB.b - 0.5) * 0.10 * grainNear);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { float hgt = (grainB.g + grainB.b * 0.35) * 0.05 * ${amount.toFixed(2)} * grainNear;
          vec3 gx = dFdx(-vViewPosition), gy = dFdy(-vViewPosition), r1 = cross(gy, normal), r2 = cross(normal, gx); float det = dot(gx, r1);
          vec3 slope = sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2); normal = normalize(abs(det) * normal - slope); }`);
  };
  material.customProgramCacheKey = () => `grain${amount}${before ? before.toString().length : ""}`;
  return material;
}
