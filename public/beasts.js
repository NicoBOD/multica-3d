// Les bêtes : dromadaires, chevaux, moutons, chats et mouettes. Des corps lisses faits de tubes
// galbés, un pelage dessiné par la carte graphique, des pattes à deux os qui se posent sans glisser.
// Toutes regardent vers -z, comme les agents.
import * as THREE from "three";
import { GAITS, footAt, reachLeg } from "./gait.js";
import { noiseTexture } from "./noise.js";
import { roomLight } from "./roomlight.js";
import { ball, loft, rod, weld } from "./shapes.js";
import { createTiers, farFrom, forms, tierAt } from "./tiers.js";

const C = (h) => new THREE.Color(h), mix = (a, b, k) => C(a).lerp(C(b), Math.min(1, Math.max(0, k)));
const bare = (parts) => weld(parts.map(([g, c]) => (g.deleteAttribute("uv"), [g, c])));
const hash = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

/**
 * Pelage : mèches fines qui suivent la bête (et non le monde), estompées de loin pour ne pas scintiller.
 * stretch = étirement des mèches [x, y, z], depth = relief.
 */
export function fur(material, { stretch = [5, 5, 1.3], depth = 0.012, shade = 0.3 } = {}) {
  material.onBeforeCompile = (s) => {
    s.uniforms.tNoise = { value: noiseTexture() };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vFur; varying vec3 vFurN;").replace("#include <begin_vertex>", `#include <begin_vertex>\nvFur = position * vec3(${stretch.map((n) => n.toFixed(2)).join(",")}); vFurN = normal;`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vFur; varying vec3 vFurN; uniform sampler2D tNoise;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 fw = pow(abs(normalize(vFurN)), vec3(3.0)); fw /= fw.x + fw.y + fw.z;
        float furFar = 1.0 - smoothstep(9.0, 42.0, length(vViewPosition));
        vec4 tuft = texture2D(tNoise, vFur.zy) * fw.x + texture2D(tNoise, vFur.xz) * fw.y + texture2D(tNoise, vFur.xy) * fw.z;
        float strand = tuft.g * 0.6 + tuft.b * 0.4;
        diffuseColor.rgb *= 1.0 + ${shade.toFixed(2)} * (strand - 0.5) * (0.35 + 0.65 * furFar) + 0.12 * (tuft.r - 0.5);`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        { float hgt = strand * ${depth.toFixed(4)} * furFar; vec3 gx = dFdx(-vViewPosition), gy = dFdy(-vViewPosition), r1 = cross(gy, normal), r2 = cross(normal, gx); float det = dot(gx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2)); }`);
  };
  material.customProgramCacheKey = () => `pelage${stretch}${depth}${shade}`;
  return material;
}

const DARK = 0x3d2c20, EYE = 0x140f0b, HOOF = 0x33291f;
/** Œil sombre et vif : globe, reflet et paupière de la couleur du pelage. */
const eye = (x, y, z, r, lid = 0xffffff, iris = EYE) => [
  [ball(r, x, y, z, 0.8, 1, 1.05, 12), iris], [ball(r * 0.3, x + Math.sign(x) * r * 0.62, y + r * 0.42, z - r * 0.5, 1, 1, 1, 6), 0xffffff],
  [new THREE.SphereGeometry(r * 1.18, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(0.82, 1, 1.08).rotateZ(-Math.sign(x) * 0.34).translate(x, y + r * 0.02, z), lid],
];
const leaf = (x, y, z, len, w, rz, rx, c) => [loft([[0, 0, 0, w * 0.5, w * 0.3], [0, len * 0.3, 0, w, w * 0.34], [0, len * 0.7, 0, w * 0.72, w * 0.22], [0, len, 0, w * 0.1, w * 0.1]], { seg: 8, steps: 3 }).rotateX(rx).rotateZ(rz).translate(x, y, z), c];

// ---------- Dromadaire ----------
const camelBody = () => bare([
  [loft([[0, 1.62, -1.24, 0.1, 0.14], [0, 1.62, -1.08, 0.3, 0.38], [0, 1.64, -0.75, 0.42, 0.51], [0, 1.68, -0.35, 0.46, 0.53], [0, 1.73, 0, 0.48, 0.49], [0, 1.8, 0.4, 0.45, 0.43], [0, 1.8, 0.8, 0.4, 0.43], [0, 1.74, 1.08, 0.29, 0.34], [0, 1.72, 1.2, 0.08, 0.11]], {
    seg: 26, steps: 6, bump: (t, a) => Math.exp(-(((t - 0.52) / 0.17) ** 2)) * Math.max(0, Math.sin(a)) ** 5 * 1.02,
    color: (t, a) => mix(0xffffff, 0xb98f66, Math.exp(-(((t - 0.52) / 0.12) ** 2)) * Math.max(0, Math.sin(a)) ** 6 * 0.9).lerp(C(0xfff3df), Math.max(0, -Math.sin(a)) * 0.7),
  }), null],
  [ball(0.17, 0, 1.2, -0.62, 1, 0.5, 1.2, 12), 0xcaa67c],
]);
/** Cou en col de cygne et tête aux paupières lourdes ; origine à la base du cou. */
const camelNeck = () => bare([
  [loft([[0, 0.02, 0.34, 0.2, 0.28], [0, -0.05, 0.08, 0.26, 0.34], [0, -0.14, -0.2, 0.22, 0.28], [0, -0.13, -0.48, 0.17, 0.21], [0, 0.1, -0.74, 0.145, 0.175], [0, 0.44, -0.86, 0.13, 0.155], [0, 0.78, -0.9, 0.12, 0.14], [0, 1.02, -0.92, 0.115, 0.13]], { seg: 18, steps: 5, color: (t, a) => mix(0xffffff, 0xb58c63, Math.max(0, -Math.sin(a)) * (0.5 + 0.3 * Math.sin(t * 9))) }), null],
  [loft([[0, 1.07, -0.74, 0.05, 0.07], [0, 1.09, -0.82, 0.135, 0.145], [0, 1.1, -0.96, 0.15, 0.158], [0, 1.06, -1.13, 0.122, 0.132], [0, 1.0, -1.29, 0.1, 0.1], [0, 0.965, -1.42, 0.103, 0.098], [0, 0.95, -1.5, 0.075, 0.07], [0, 0.945, -1.525, 0.02, 0.02]], { seg: 18, steps: 5, color: (t) => mix(0xffffff, 0xe9cfae, (t - 0.45) * 2.2) }), null],
  [ball(0.075, 0, 0.885, -1.4, 1.05, 0.5, 1.15, 10), 0xd9b893], [ball(0.024, -0.05, 1.0, -1.485, 0.6, 0.45, 1.3, 8), DARK], [ball(0.024, 0.05, 1.0, -1.485, 0.6, 0.45, 1.3, 8), DARK], [rod(0.004, 0.004, 0, 0, 0, 0.15, 5).rotateZ(Math.PI / 2).translate(0, 0.918, -1.505), DARK],
  leaf(-0.115, 1.2, -0.84, 0.16, 0.045, 0.55, 0.25, 0xe9cfae), leaf(0.115, 1.2, -0.84, 0.16, 0.045, -0.55, 0.25, 0xe9cfae), ...eye(-0.128, 1.145, -1.04, 0.036, 0xd8b88f), ...eye(0.128, 1.145, -1.04, 0.036, 0xd8b88f),
  ...Array.from({ length: 9 }, (_, i) => [ball(0.058, Math.sin(i * 2.4) * 0.06, 1.225 + Math.cos(i * 1.7) * 0.02, -0.82 - (i % 5) * 0.045, 1, 0.8, 1, 8), 0x9d7650]),
  // Licol de laine rouge à pompons.
  [new THREE.TorusGeometry(0.124, 0.013, 6, 20).rotateX(0.22).scale(1, 1.08, 1).translate(0, 1.035, -1.2), 0xb0382a], [new THREE.TorusGeometry(0.152, 0.012, 6, 20).rotateX(Math.PI / 2 - 0.35).scale(1, 1.05, 1.02).translate(0, 1.1, -0.93), 0xb0382a], [loft([[0, 0.9, -1.18, 0.012, 0.012], [0, 0.55, -1.12, 0.01, 0.01], [0, 0.1, -0.98, 0.012, 0.012]], { seg: 6, steps: 5 }), 0xb0382a],
  ...[-0.12, 0, 0.12].map((x) => [loft([[x, -0.12, -0.7, 0.02, 0.02], [x, -0.19, -0.71, 0.035, 0.035], [x, -0.31, -0.71, 0.03, 0.03], [x, -0.34, -0.71, 0.01, 0.01]], { seg: 8, steps: 2 }), x ? 0xe0b23c : 0x2f6b4e]),
]);
const camelTail = () => bare([[loft([[0, 0.02, -0.05, 0.05, 0.05], [0, -0.05, 0.05, 0.045, 0.045], [0, -0.35, 0.11, 0.032, 0.03], [0, -0.6, 0.12, 0.028, 0.028]], { seg: 10, steps: 4 }), 0xf2e2c8], [loft([[0, -0.52, 0.12, 0.025, 0.025], [0, -0.64, 0.125, 0.055, 0.05], [0, -0.78, 0.12, 0.045, 0.04], [0, -0.88, 0.115, 0.008, 0.008]], { seg: 9, steps: 3 }), DARK]]);
const camelLegs = () => ({
  fore: [bare([[loft([[0, 0.3, 0.02, 0.1, 0.2], [0, 0.02, 0, 0.145, 0.21], [0, -0.3, 0, 0.11, 0.14], [0, -0.58, 0, 0.082, 0.095], [0, -0.7, 0, 0.09, 0.1], [0, -0.78, 0, 0.04, 0.045]], { seg: 14, steps: 4 }), 0xffffff]]),
    bare([[loft([[0, 0.07, 0, 0.05, 0.05], [0, 0.02, -0.01, 0.095, 0.105], [0, -0.12, 0, 0.07, 0.078], [0, -0.34, 0, 0.052, 0.058], [0, -0.5, 0, 0.058, 0.066], [0, -0.58, -0.02, 0.068, 0.085], [0, -0.62, -0.03, 0.05, 0.06]], { seg: 12, steps: 4, color: (t) => mix(0xffffff, 0xc9a57c, t < 0.18 ? 0.8 : 0) }), null], [ball(0.075, -0.045, -0.635, -0.06, 0.9, 0.52, 1.7, 10), 0xb08c68], [ball(0.075, 0.045, -0.635, -0.06, 0.9, 0.52, 1.7, 10), 0xb08c68], [ball(0.02, -0.045, -0.635, -0.185, 1, 0.8, 1, 6), HOOF], [ball(0.02, 0.045, -0.635, -0.185, 1, 0.8, 1, 6), HOOF]])],
  hind: [bare([[loft([[0, 0.34, -0.04, 0.12, 0.26], [0, 0.05, -0.02, 0.16, 0.28], [0, -0.26, 0, 0.115, 0.17], [0, -0.52, 0, 0.07, 0.095], [0, -0.7, 0, 0.065, 0.09], [0, -0.77, 0.01, 0.03, 0.04]], { seg: 14, steps: 4 }), 0xffffff]]), null],
});
/** Couverture à franges, selle et sacoches à pompons. Blanc = couleur propre à chaque bête. */
const camelPack = () => {
  const drape = (r, len, z, c, a = 0.58) => [new THREE.CylinderGeometry(r, r, len, 30, 1, true, -Math.PI * a, Math.PI * a * 2).rotateX(Math.PI / 2).scale(0.84, 1.12, 1).translate(0, 1.72, z), c];
  const side = (x) => [
    [loft([[x * 0.56, 1.92, 0.05, 0.05, 0.36], [x * 0.62, 1.82, 0.05, 0.12, 0.4], [x * 0.66, 1.56, 0.05, 0.18, 0.42], [x * 0.65, 1.32, 0.05, 0.16, 0.38], [x * 0.62, 1.24, 0.05, 0.05, 0.3]], { seg: 20, steps: 4, color: (t) => (t > 0.3 && t < 0.38 ? C(0xe9d9ae) : t > 0.44 && t < 0.5 ? C(0x2f6b4e) : t > 0.56 && t < 0.62 ? C(0xe9d9ae) : C(0xffffff)) }), null],
    ...[-0.3, -0.1, 0.1, 0.3].map((z) => [loft([[x * 0.66, 1.27, 0.05 + z, 0.02, 0.02], [x * 0.66, 1.2, 0.05 + z, 0.036, 0.036], [x * 0.66, 1.06, 0.05 + z, 0.03, 0.03], [x * 0.66, 1.04, 0.05 + z, 0.008, 0.008]], { seg: 8, steps: 2 }), z * z > 0.05 ? 0xe0b23c : 0x2f6b4e]),
  ];
  const roll = (y, r, len, c, z = 0.04) => [loft([[-len, y, z, 0.02, 0.02], [-len + 0.03, y, z, r * 0.9, r * 0.9], [0, y + 0.03, z, r, r], [len - 0.03, y, z, r * 0.9, r * 0.9], [len, y, z, 0.02, 0.02]], { seg: 16, steps: 4 }), c];
  return bare([drape(0.575, 1.3, 0.05, 0xffffff), drape(0.582, 0.1, -0.48, 0xe9d9ae), drape(0.582, 0.1, 0.58, 0xe9d9ae), drape(0.584, 0.06, -0.33, 0x2f6b4e), drape(0.584, 0.06, 0.43, 0x2f6b4e), ...side(-1), ...side(1),
    [loft([[0, 2.42, -0.5, 0.05, 0.05], [0, 2.4, -0.42, 0.3, 0.14], [0, 2.58, 0.06, 0.42, 0.2], [0, 2.4, 0.52, 0.32, 0.14], [0, 2.4, 0.6, 0.05, 0.05]], { seg: 20, steps: 5 }), 0x8a5f3a], roll(2.78, 0.12, 0.5, 0xe9d9ae), roll(2.62, 0.13, 0.56, 0xffffff, 0.46)]);
};

// ---------- Cheval ----------
const horseBody = () => bare([[loft([[0, 1.42, -1.02, 0.06, 0.1], [0, 1.42, -0.92, 0.22, 0.31], [0, 1.43, -0.66, 0.31, 0.41], [0, 1.41, -0.28, 0.335, 0.395], [0, 1.41, 0.12, 0.34, 0.36], [0, 1.47, 0.48, 0.335, 0.355], [0, 1.51, 0.8, 0.3, 0.33], [0, 1.5, 1.0, 0.18, 0.22], [0, 1.5, 1.07, 0.04, 0.06]], { seg: 24, steps: 5, color: (t, a) => mix(0xffffff, 0xd8c8b8, Math.max(0, -Math.sin(a)) * 0.5) }), null]]);
const horseNeck = () => bare([
  [loft([[0, -0.2, 0.32, 0.18, 0.34], [0, -0.05, 0.06, 0.2, 0.36], [0, 0.2, -0.17, 0.155, 0.28], [0, 0.46, -0.35, 0.12, 0.205], [0, 0.68, -0.47, 0.1, 0.155], [0, 0.82, -0.53, 0.085, 0.12]], { seg: 18, steps: 5 }), 0xffffff],
  [loft([[0, 0.93, -0.42, 0.04, 0.05], [0, 0.88, -0.5, 0.095, 0.12], [0, 0.78, -0.62, 0.108, 0.15], [0, 0.65, -0.76, 0.088, 0.118], [0, 0.53, -0.88, 0.07, 0.084], [0, 0.44, -0.97, 0.076, 0.08], [0, 0.39, -1.02, 0.055, 0.055], [0, 0.375, -1.035, 0.015, 0.015]], { seg: 18, steps: 5, color: (t) => mix(0xffffff, 0x6b5648, (t - 0.68) * 3) }), null],
  [ball(0.02, -0.052, 0.46, -1.02, 0.6, 1, 1, 8), EYE], [ball(0.02, 0.052, 0.46, -1.02, 0.6, 1, 1, 8), EYE], ...eye(-0.097, 0.81, -0.67, 0.03), ...eye(0.097, 0.81, -0.67, 0.03), leaf(-0.055, 0.96, -0.46, 0.17, 0.038, 0.16, 0.25, 0xffffff), leaf(0.055, 0.96, -0.46, 0.17, 0.038, -0.16, 0.25, 0xffffff),
  // Crinière en mèches, du front au garrot.
  ...Array.from({ length: 15 }, (_, i) => { const k = i / 14, y = 0.98 - k * 0.86, z = -0.5 + k * 0.62, s = i % 2 ? 1 : -0.7; return [loft([[0, y + 0.03, z + 0.03, 0.022, 0.05], [s * 0.05, y - 0.02, z + 0.06, 0.03, 0.055], [s * (0.11 + 0.05 * k), y - 0.16, z + 0.03, 0.026, 0.05], [s * (0.13 + 0.06 * k), y - 0.27 - hash(i) * 0.05, z, 0.006, 0.012]], { seg: 7, steps: 3 }), 0x5a4436]; }),
  [loft([[0, 1.0, -0.5, 0.03, 0.03], [0, 0.97, -0.6, 0.045, 0.028], [0.015, 0.85, -0.72, 0.035, 0.02], [0.02, 0.77, -0.77, 0.006, 0.006]], { seg: 8, steps: 3 }), 0x5a4436],
  [new THREE.TorusGeometry(0.097, 0.011, 6, 18).rotateX(-0.72).scale(0.86, 1, 1).translate(0, 0.61, -0.8), 0x7a2f22], [new THREE.TorusGeometry(0.135, 0.01, 6, 20).rotateX(-0.35).scale(0.82, 1.05, 1).translate(0, 0.83, -0.56), 0x7a2f22],
]);
const horseTail = () => bare([[loft([[0, 0.03, -0.06, 0.035, 0.035], [0, 0.05, 0.05, 0.06, 0.055], [0, -0.15, 0.17, 0.075, 0.07], [0, -0.5, 0.2, 0.085, 0.075], [0, -0.8, 0.17, 0.06, 0.05], [0, -0.96, 0.15, 0.012, 0.012]], { seg: 12, steps: 4, bump: (t, a) => Math.sin(a * 5) * 0.09 * t }), 0x5a4436]]);
const horseLegs = () => ({
  fore: [bare([[loft([[0, 0.26, 0.02, 0.09, 0.2], [0, 0.02, 0, 0.115, 0.18], [0, -0.26, 0, 0.078, 0.105], [0, -0.48, 0, 0.055, 0.066], [0, -0.57, 0, 0.058, 0.068], [0, -0.63, 0, 0.03, 0.035]], { seg: 14, steps: 4 }), 0xffffff]]),
    bare([[loft([[0, 0.05, 0, 0.035, 0.04], [0, 0.01, -0.005, 0.06, 0.07], [0, -0.1, 0, 0.046, 0.052], [0, -0.3, 0, 0.034, 0.042], [0, -0.44, 0, 0.044, 0.052], [0, -0.52, -0.035, 0.038, 0.044], [0, -0.56, -0.05, 0.044, 0.05]], { seg: 12, steps: 4, color: (t) => mix(0xffffff, 0x5f4c40, (t - 0.35) * 1.6) }), null], [loft([[0, -0.525, -0.04, 0.046, 0.052], [0, -0.55, -0.05, 0.056, 0.066], [0, -0.61, -0.062, 0.068, 0.084], [0, -0.612, -0.062, 0.01, 0.01]], { seg: 14, steps: 2 }), HOOF]])],
  hind: [bare([[loft([[0, 0.32, -0.06, 0.12, 0.26], [0, 0.06, -0.03, 0.15, 0.28], [0, -0.22, -0.01, 0.1, 0.17], [0, -0.44, 0, 0.056, 0.085], [0, -0.57, 0.01, 0.05, 0.078], [0, -0.63, 0.02, 0.025, 0.035]], { seg: 14, steps: 4 }), 0xffffff]]), null],
});
const horsePack = () => {
  const drape = (r, len, z, c) => [new THREE.CylinderGeometry(r, r, len, 28, 1, true, -Math.PI * 0.56, Math.PI * 1.12).rotateX(Math.PI / 2).scale(0.8, 0.95, 1).translate(0, 1.44, z), c];
  return bare([drape(0.468, 0.84, 0.02, 0xffffff), drape(0.474, 0.07, -0.33, 0xe0b23c), drape(0.474, 0.07, 0.37, 0xe0b23c), drape(0.475, 0.035, -0.24, 0xe9d9ae), drape(0.475, 0.035, 0.28, 0xe9d9ae),
    [loft([[0, 1.95, -0.36, 0.05, 0.06], [0, 1.94, -0.28, 0.13, 0.09], [0, 1.87, -0.02, 0.21, 0.07], [0, 1.92, 0.26, 0.2, 0.08], [0, 1.99, 0.34, 0.06, 0.05]], { seg: 18, steps: 5 }), 0x7a3f22], ...[-1, 1].flatMap((x) => [[loft([[x * 0.2, 1.86, 0, 0.02, 0.05], [x * 0.37, 1.6, 0, 0.014, 0.04], [x * 0.39, 1.25, 0, 0.012, 0.03]], { seg: 8, steps: 4 }), 0x7a3f22], [new THREE.TorusGeometry(0.07, 0.012, 6, 14).rotateY(Math.PI / 2).translate(x * 0.4, 1.16, 0), 0xc2a25a]])]);
};
/** Harnais de trait : collier, traits et sellette. */
const horseHarness = () => bare([[new THREE.TorusGeometry(0.37, 0.055, 8, 26).scale(0.86, 1.05, 1).rotateX(-0.35).translate(0, 1.5, -0.86), 0x2c211b], [new THREE.TorusGeometry(0.4, 0.028, 6, 26).scale(0.86, 1, 1).translate(0, 1.42, 0), 0x2c211b], ...[-1, 1].map((x) => [loft([[x * 0.33, 1.42, -0.8, 0.012, 0.03], [x * 0.37, 1.36, 0, 0.012, 0.03], [x * 0.38, 1.28, 1.2, 0.012, 0.03]], { seg: 6, steps: 4 }), 0x2c211b]), [ball(0.05, 0, 1.92, -0.98, 1, 1.4, 1, 8), 0xd1a84a]]);

// ---------- Mouton ----------
/** Boucles de laine en quinconce. */
const curls = (rows, cols, depth) => (t, a) => {
  const u = t * rows, r = Math.floor(u), v = (a / (Math.PI * 2)) * cols + (r % 2) * 0.5, j = Math.floor(v), d = Math.hypot(u - r - 0.5, v - j - 0.5) * 1.35;
  return depth * (Math.sqrt(Math.max(0, 1 - d * d)) - 0.55) * Math.min(1, t * 6, (1 - t) * 6);
};
/** Creux entre les boucles : plus sombres. */
const hollow = (rows, cols) => { const f = curls(rows, cols, 1); return (t, a) => Math.max(0, -f(t, a)) * 0.75; };
const sheepBody = () => bare([[loft([[0, 0.9, -0.66, 0.06, 0.08], [0, 0.91, -0.56, 0.25, 0.27], [0, 0.9, -0.32, 0.355, 0.37], [0, 0.89, 0.04, 0.4, 0.405], [0, 0.91, 0.38, 0.38, 0.385], [0, 0.93, 0.6, 0.26, 0.28], [0, 0.93, 0.7, 0.06, 0.08]], { seg: 52, steps: 8, bump: curls(11, 13, 0.2), color: (t, a) => mix(0xe6dcc8, 0x9c8a6c, Math.max(0, -Math.sin(a)) * 0.6 + hollow(11, 13)(t, a)) }), null]]);
const FACE = 0x4a3d34;
const sheepHead = (ram) => () => bare([
  [loft([[0, -0.12, 0.22, 0.17, 0.22], [0, 0.02, 0.02, 0.185, 0.21], [0, 0.14, -0.15, 0.15, 0.165], [0, 0.18, -0.22, 0.1, 0.11]], { seg: 24, steps: 6, bump: curls(6, 10, 0.16) }), 0xe6dcc8],
  [loft([[0, 0.24, -0.1, 0.05, 0.06], [0, 0.22, -0.18, 0.125, 0.14], [0, 0.18, -0.31, 0.115, 0.125], [0, 0.11, -0.45, 0.082, 0.092], [0, 0.06, -0.55, 0.07, 0.07], [0, 0.04, -0.6, 0.05, 0.048], [0, 0.035, -0.615, 0.01, 0.01]], { seg: 16, steps: 4, color: (t) => mix(FACE, 0x2a211b, (t - 0.7) * 2.5) }), null],
  [loft([[0, 0.36, -0.06, 0.05, 0.03], [0, 0.35, -0.14, 0.12, 0.07], [0, 0.3, -0.26, 0.09, 0.045], [0, 0.26, -0.31, 0.02, 0.01]], { seg: 18, steps: 6, bump: curls(4, 8, 0.25) }), 0xe6dcc8],
  leaf(-0.11, 0.24, -0.17, 0.2, 0.05, 1.75, 0, FACE), leaf(0.11, 0.24, -0.17, 0.2, 0.05, -1.75, 0, FACE), ...eye(-0.108, 0.21, -0.32, 0.026, FACE, 0xb98a3a), ...eye(0.108, 0.21, -0.32, 0.026, FACE, 0xb98a3a), [ball(0.012, -0.125, 0.21, -0.333, 0.6, 0.6, 1.5, 6), EYE], [ball(0.012, 0.125, 0.21, -0.333, 0.6, 0.6, 1.5, 6), EYE],
  [ball(0.012, -0.03, 0.065, -0.605, 0.7, 0.6, 1, 6), 0x120d0a], [ball(0.012, 0.03, 0.065, -0.605, 0.7, 0.6, 1, 6), 0x120d0a],
  ...(ram ? [-1, 1].map((s) => { // cornes en spirale
    const pts = Array.from({ length: 9 }, (_, i) => { const a = 1.9 - i * 0.62, r = 0.15 - i * 0.006; return [s * (0.09 + i * 0.016), 0.24 + Math.sin(a) * r, -0.08 - Math.cos(a) * r, 0.04 - i * 0.0042, 0.045 - i * 0.0046]; });
    return [loft(pts, { seg: 9, steps: 3, bump: (t) => Math.sin(t * 90) * 0.06 }), 0xc8b48c];
  }) : []),
]);
const sheepTail = () => bare([[loft([[0, 0.02, -0.04, 0.05, 0.05], [0, 0, 0.05, 0.075, 0.07], [0, -0.14, 0.09, 0.07, 0.06], [0, -0.24, 0.09, 0.012, 0.012]], { seg: 14, steps: 4, bump: curls(4, 7, 0.18) }), 0xe6dcc8]]);
const sheepLegs = () => ({
  fore: [bare([[loft([[0, 0.12, 0, 0.08, 0.1], [0, -0.02, 0, 0.1, 0.115], [0, -0.13, 0, 0.075, 0.085], [0, -0.17, 0, 0.045, 0.05]], { seg: 14, steps: 4, bump: curls(4, 7, 0.14) }), 0xe6dcc8], [loft([[0, -0.12, 0, 0.045, 0.05], [0, -0.2, 0, 0.038, 0.042], [0, -0.28, 0, 0.036, 0.038], [0, -0.3, 0, 0.018, 0.02]], { seg: 9, steps: 3 }), FACE]]),
    bare([[loft([[0, 0.02, 0, 0.02, 0.022], [0, 0, 0, 0.037, 0.04], [0, -0.09, 0, 0.026, 0.03], [0, -0.2, 0, 0.03, 0.033], [0, -0.225, -0.01, 0.033, 0.038]], { seg: 9, steps: 3 }), FACE], [ball(0.03, -0.017, -0.25, -0.02, 0.62, 0.95, 1.35, 8), 0x1f1813], [ball(0.03, 0.017, -0.25, -0.02, 0.62, 0.95, 1.35, 8), 0x1f1813]])],
  hind: [bare([[loft([[0, 0.16, -0.02, 0.09, 0.13], [0, 0, 0, 0.12, 0.155], [0, -0.13, 0, 0.085, 0.1], [0, -0.18, 0, 0.045, 0.05]], { seg: 14, steps: 4, bump: curls(4, 7, 0.14) }), 0xe6dcc8], [loft([[0, -0.12, 0, 0.045, 0.055], [0, -0.2, 0, 0.036, 0.046], [0, -0.28, 0, 0.033, 0.042], [0, -0.3, 0, 0.018, 0.02]], { seg: 9, steps: 3 }), FACE]]), null],
});

// hip = hauteur des attaches ; bones = longueurs [haut, bas] ; legs = place des attaches (avant G, avant D, arrière G, arrière D).
const KINDS = {
  camel: { hip: 1.36, bones: [0.7, 0.67], at: [[-0.27, -0.78], [0.27, -0.78], [-0.24, 0.8], [0.24, 0.8]], neck: [1.7, -0.98], tail: [1.88, 1.16], gait: "amble", stride: 2.3, lift: 0.2, parts: [camelBody, camelNeck, camelTail, camelLegs], wool: { stretch: [4.2, 4.2, 1.5], depth: 0.007, shade: 0.26 } },
  horse: { hip: 1.17, bones: [0.57, 0.61], at: [[-0.19, -0.66], [0.19, -0.66], [-0.19, 0.68], [0.19, 0.68]], neck: [1.6, -0.72], tail: [1.66, 1.02], gait: "marche", stride: 2.0, lift: 0.16, parts: [horseBody, horseNeck, horseTail, horseLegs], wool: { stretch: [3.5, 3.5, 0.8], depth: 0.004, shade: 0.14 } },
  sheep: { hip: 0.55, bones: [0.28, 0.275], at: [[-0.17, -0.34], [0.17, -0.34], [-0.17, 0.38], [0.17, 0.38]], neck: [1.0, -0.5], tail: [1.0, 0.68], gait: "marche", stride: 0.86, lift: 0.09, parts: [sheepBody, sheepHead(false), sheepTail, sheepLegs], wool: { stretch: [6, 6, 6], depth: 0.02, shade: 0.4 } },
};
const TRAPPINGS = { bat: camelPack, selle: horsePack, harnais: horseHarness };

/**
 * n bêtes d'une espèce. packs = { nom: [indices] } pour les charges (« bat », « selle », « harnais »).
 * draw(i, place, { cycle, go, y, pitch, roll, neck: [pitch, yaw], tail, feet }) — place : matrice au sol ;
 * cycle : tours de pas accomplis (distance / stride) ; go : 0 immobile … 1 en marche ; y : corps abaissé.
 */
export function createBeasts(root, kind, n, { packs = {}, rams = 0 } = {}) {
  const K = KINDS[kind], [body, neck, tail, legs] = K.parts, coat = roomLight(fur(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), K.wool)), cloth = roomLight(fur(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), { stretch: [4, 1.2, 4], depth: 0.006, shade: 0.22 }));
  const shape = legs(), im = (geo, count, m = coat) => createTiers(root, forms(geo), m, Math.max(1, count));
  const lower = shape.fore[1], set = { body: im(body(), n), neck: im(neck(), n - rams), tail: im(tail(), n), fore: im(shape.fore[0], n * 2), hind: im(shape.hind[0], n * 2), low: im(lower, n * 4) };
  if (rams) set.horned = im(sheepHead(true)(), rams);
  const loads = Object.entries(packs).map(([name, who]) => ({ who, mesh: im(TRAPPINGS[name](), who.length, cloth) }));
  const all = [...Object.values(set), ...loads.map((l) => l.mesh)], m = new THREE.Matrix4(), trunk = new THREE.Matrix4(), part = new THREE.Matrix4(), hip = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3(), color = new THREE.Color(), tiers = new Int8Array(n).fill(-1);
  const at = (x, y, z, rx, ry = 0, rz = 0) => part.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), one);
  const head = (i) => (i < rams ? [set.horned, i] : [set.neck, i - rams]);
  /** Finesse de la bête i (voir tiers.js), pour toutes ses pièces. */
  const rank = (i, t) => {
    if (tiers[i] === t) return;
    tiers[i] = t;
    set.body.tier(i, t), set.tail.tier(i, t), head(i)[0].tier(head(i)[1], t);
    for (let k = 0; k < 2; k++) set.fore.tier(i * 2 + k, t), set.hind.tier(i * 2 + k, t);
    for (let k = 0; k < 4; k++) set.low.tier(i * 4 + k, t);
    for (const l of loads) if (l.who.includes(i)) l.mesh.tier(l.who.indexOf(i), t);
  };
  return {
    stride: K.stride,
    setColor(i, hex, cloths) {
      color.setHex(hex);
      for (const o of [set.body, set.tail]) o.setColorAt(i, color);
      head(i)[0].setColorAt(head(i)[1], color);
      for (let k = 0; k < 2; k++) set.fore.setColorAt(i * 2 + k, color), set.hind.setColorAt(i * 2 + k, color);
      for (let k = 0; k < 4; k++) set.low.setColorAt(i * 4 + k, color);
      for (const l of loads) if (l.who.includes(i)) l.mesh.setColorAt(l.who.indexOf(i), color.setHex(cloths ?? 0xffffff));
    },
    draw(i, place, { cycle = 0, go = 0, gait = K.gait, stride = K.stride, y = 0, pitch = 0, roll = 0, neck: [nod, turn] = [0, 0], drop = 0, tail: wag = [0, 0], fold = 0 } = {}) {
      const G = GAITS[gait], [a, b] = K.bones;
      rank(i, tierAt(farFrom(root, place), tiers[i]));
      trunk.multiplyMatrices(place, at(0, K.hip + y, 0, pitch, 0, roll)).multiply(part.makeTranslation(0, -K.hip, 0));
      set.body.setMatrixAt(i, trunk), set.tail.setMatrixAt(i, m.multiplyMatrices(trunk, at(0, K.tail[0], K.tail[1], wag[0], 0, wag[1])));
      const [h, hi] = head(i);
      h.setMatrixAt(hi, m.multiplyMatrices(trunk, at(0, K.neck[0] - drop, K.neck[1], nod, turn)));
      for (const l of loads) if (l.who.includes(i)) l.mesh.setMatrixAt(l.who.indexOf(i), trunk);
      K.at.forEach(([x, z], k) => {
        const front = k < 2, [fz, fy] = go > 0.001 ? footAt(cycle + G.phase[k], stride * go, K.lift * go, G.duty) : [0, 0];
        // L'attache suit le corps ; le pied reste au sol. Couchée, la bête replie ses pattes vers l'avant.
        v.set(x, K.hip, z).applyMatrix4(part.compose(p.set(0, K.hip + y, 0), q.setFromEuler(e.set(pitch, 0, roll, "YXZ")), one).multiply(m.makeTranslation(0, -K.hip, 0)));
        const [up, down] = reachLeg(z + fz - v.z - fold * (front ? 0.1 : 0.22) * K.hip, fy - v.y + 0.004 + fold * 0.08 * K.hip, a, b, front ? 1 : -1);
        hip.multiplyMatrices(place, at(v.x, v.y, v.z, up));
        (front ? set.fore : set.hind).setMatrixAt(i * 2 + (k % 2), hip);
        set.low.setMatrixAt(i * 4 + k, m.multiplyMatrices(hip, at(0, -a, 0, down)));
      });
    },
    hide: (i) => rank(i, -1),
    flush() {
      for (const o of all) o.flush();
    },
    set visible(on) {
      for (const o of all) o.visible = on;
    },
  };
}
