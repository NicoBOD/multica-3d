// Matières que l'on a envie de toucher : veinage du bois, trame des tissus et des tapis, grain de la pierre,
// carreaux de zellige posés à la main. Tout vient du bruit de noise.js et de la place du point dans le
// monde : aucune image à télécharger, et le motif s'efface avant de devenir plus fin qu'un point de l'écran.
import * as THREE from "three";
import { noiseTexture } from "./noise.js";

const on = { value: 1 };
/** Coupé en qualité légère : la matière redevient unie. */
export const setMatter = (yes) => (on.value = yes ? 1 : 0);

// Chaque matière remplit : tint = teinte à multiplier, h = hauteur (mètres), et parfois tilt = carreau penché.
// q = place à plat : x le long du fil, y en travers ; d = finesse du point (mètres par pixel).
const KIND = {
  bois: /* glsl */ `
    vec4 slow = texture2D(tMatter, q * vec2(0.11, 0.55)), pore = texture2D(tMatter, q * vec2(0.55, 7.0));
    float ring = q.y * 21.0 + slow.r * 7.0 + slow.g * 1.6, see = 1.0 - smoothstep(0.010, 0.032, d), near = 1.0 - smoothstep(0.003, 0.010, d);
    float line = 0.5 + 0.5 * sin(ring * 6.2832); line *= line;
    tint = 1.0 + (slow.r - 0.5) * 0.16 - line * 0.13 * see - (pore.b - 0.5) * 0.14 * near;
    h = -line * 0.0011 * see - pore.b * 0.0012 * near;`,
  tissu: /* glsl */ `
    vec2 w = q * 58.0; float see = 1.0 - smoothstep(0.0026, 0.0062, d), over = step(0.5, fract((floor(w.x) + floor(w.y)) * 0.5));
    vec2 b = abs(fract(w) - 0.5) * 2.0; float yarn = mix(sqrt(max(0.0, 1.0 - b.y * b.y)), sqrt(max(0.0, 1.0 - b.x * b.x)), over);
    vec4 soft_ = texture2D(tMatter, q * 0.43);
    tint = 1.0 + (soft_.g - 0.5) * 0.10 + (yarn - 0.75) * 0.13 * see;
    h = yarn * 0.0017 * see + soft_.g * 0.004;`,
  tapis: /* glsl */ `
    vec2 w = q * 21.0; w.x += 0.5 * floor(mod(w.y, 2.0)); float see = 1.0 - smoothstep(0.009, 0.022, d);
    vec2 b = fract(w) - 0.5; float loop = 1.0 - smoothstep(0.08, 0.56, length(b * vec2(0.82, 1.0)));
    vec4 slow = texture2D(tMatter, q * 0.07), fuzz = texture2D(tMatter, q * 1.7);
    tint = 1.0 + (slow.r - 0.5) * 0.12 + (fuzz.b - 0.5) * 0.12 * see + (loop - 0.55) * 0.20 * see;
    h = loop * 0.0058 * see + fuzz.g * 0.004 * see;`,
  pierre: /* glsl */ `
    vec4 slow = texture2D(tMatter, q * 0.06), mid = texture2D(tMatter, q * 0.45), tiny = texture2D(tMatter, q * 1.9);
    float see = 1.0 - smoothstep(0.012, 0.04, d), pit = smoothstep(0.62, 0.80, tiny.b) * see;
    tint = 1.0 + (slow.r - 0.5) * 0.13 + (mid.g - 0.5) * 0.08 - pit * 0.10;
    h = -pit * 0.0022 + mid.g * 0.004 * see;`,
  zellige: /* glsl */ `
    vec2 n = floor(q * 9.0 + 0.5); vec4 slow = texture2D(tMatter, q * 0.21), own = texture2D(tMatter, (n + 0.5) * 0.0371);
    float see = 1.0 - smoothstep(0.02, 0.06, d);
    tilt = (vec2(own.r, own.g) - 0.5) * 0.24 * see;
    tint = 1.0 + (own.b - 0.5) * 0.16 * see + (slow.r - 0.5) * 0.06;
    h = slow.g * 0.0015;`,
};

/** Donne sa surface à une matière : kind = bois, tissu, tapis, pierre ou zellige. Réservé à ce qui ne bouge pas. */
export function matter(material, kind, amount = 1) {
  const before = Object.hasOwn(material, "onBeforeCompile") ? material.onBeforeCompile : null;
  const key = Object.hasOwn(material, "customProgramCacheKey") ? material.customProgramCacheKey.call(material) : before ? before.toString() : "";
  material.userData.matter = kind;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    shader.uniforms.tMatter = { value: noiseTexture() }, shader.uniforms.matterOn = on;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vMatter; varying vec3 vMatterN;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vMatter = (modelMatrix * vec4(transformed, 1.0)).xyz; vMatterN = mat3(modelMatrix) * objectNormal;`);
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vMatter; varying vec3 vMatterN; uniform sampler2D tMatter; uniform float matterOn;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float matterH = 0.0; vec2 matterTilt = vec2(0.0);
        if (matterOn > 0.5) {
          // À plat, le fil suit x ; debout, il suit la hauteur.
          vec3 side = abs(vMatterN); vec2 q = side.y > max(side.x, side.z) ? vMatter.xz : vec2(vMatter.y, side.x > side.z ? vMatter.z : vMatter.x);
          float d = max(length(dFdx(q)), length(dFdy(q)));
          float tint = 1.0, h = 0.0; vec2 tilt = vec2(0.0);
          ${KIND[kind]}
          diffuseColor.rgb *= mix(1.0, tint, ${amount.toFixed(2)}); matterH = h * ${amount.toFixed(2)}; matterTilt = tilt * ${amount.toFixed(2)};
        }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (matterOn > 0.5) {
          vec3 gx = dFdx(-vViewPosition), gy = dFdy(-vViewPosition), r1 = cross(gy, normal), r2 = cross(normal, gx); float det = dot(gx, r1);
          vec3 slope = sign(det) * (dFdx(matterH) * r1 + dFdy(matterH) * r2);
          normal = normalize(abs(det) * normal - slope);
          vec3 lean = abs(vMatterN.y) > 0.7 ? viewMatrix[0].xyz : viewMatrix[1].xyz;
          normal = normalize(normal + lean * matterTilt.x + cross(normal, lean) * matterTilt.y);
        }`);
  };
  material.customProgramCacheKey = () => `${kind}${amount}|${key}`;
  return material;
}
/** Matière de chaque sol, d'après son nom. */
export const FLOOR_MATTER = { wood: "bois", teak: "bois", parquet: "bois", gray: "tapis", slate: "tapis", moss: "tapis", clay: "tapis", tapisVert: "tapis", tapisSauge: "tapis", tapisCreme: "tapis", marble: "pierre", stone: "pierre", tile: "pierre", chaux: "pierre", pierre: "pierre", terre: "pierre", marbre: "pierre" };
