// Végétation : palmiers à vraies palmes et à dattes, oliviers, arbres du parc, massifs fleuris,
// bougainvilliers et herbe. Tout bouge avec le vent, calculé par la carte graphique.
import * as THREE from "three";
import { fbm, grid, noise, wind } from "./noise.js";
import { quarter } from "./quarters.js";
import { ball, instances, loft, weld } from "./shapes.js";

const TAU = Math.PI * 2, C = (h) => new THREE.Color(h);
/** Suite de nombres stables, propre à chaque forme. */
const dice = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// ---------- Images de feuilles (gris clair : la teinte vient des sommets et de chaque plante) ----------
function leafImage(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w, c.height = h;
  const x = c.getContext("2d");
  draw(x, w, h);
  // Le vide prend la couleur des feuilles, pour ne pas laisser de liseré sombre.
  const d = x.getImageData(0, 0, w, h), px = new Uint8Array(d.data.length);
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) {
    const a = (y * w + i) * 4, b = ((h - 1 - y) * w + i) * 4, on = d.data[a + 3] > 8;
    for (let k = 0; k < 3; k++) px[b + k] = on ? d.data[a + k] : 205;
    px[b + 3] = d.data[a + 3];
  }
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace, t.magFilter = THREE.LinearFilter, t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true, t.anisotropy = 4, t.needsUpdate = true;
  return t;
}
const blade = (x, px, py, a, l, w, tone) => {
  x.save(), x.translate(px, py), x.rotate(a), x.fillStyle = `rgb(${tone},${tone},${Math.round(tone * 0.96)})`;
  x.beginPath(), x.moveTo(0, 0), x.quadraticCurveTo(w, -l * 0.45, 0, -l), x.quadraticCurveTo(-w, -l * 0.45, 0, 0), x.fill(), x.restore();
};
const IMAGES = {
  // Rameau : des feuilles tout autour d'une petite branche.
  leaf: () => leafImage(128, 128, (x) => {
    const r = dice(41);
    for (let i = 0; i < 44; i++) {
      const t = r(), a = (r() - 0.5) * 2.3 + (i % 2 ? 0.55 : -0.55);
      blade(x, 64 + (r() - 0.5) * 58, 122 - t * 74, a, 24 + r() * 22, 7 + r() * 4, 170 + r() * 85);
    }
  }),
  olive: () => leafImage(128, 128, (x) => {
    const r = dice(77);
    for (let i = 0; i < 64; i++) blade(x, 64 + (r() - 0.5) * 74, 124 - r() * 84, (r() - 0.5) * 2.6, 22 + r() * 20, 3.4 + r() * 1.6, 165 + r() * 90);
  }),
  frond: () => leafImage(128, 512, (x) => {
    const r = dice(13);
    for (let i = 0; i < 74; i++) {
      const t = i / 74, y = 508 - t * 470, l = 64 * Math.pow(Math.sin(Math.min(1, t * 1.05 + 0.1) * Math.PI), 0.55) + 8;
      for (const s of [-1, 1]) blade(x, 64, y, s * (1.12 - t * 0.55 + (r() - 0.5) * 0.12), l, 5.2, 178 + r() * 70);
    }
    x.strokeStyle = "rgb(230,222,190)", x.lineWidth = 6, x.beginPath(), x.moveTo(64, 512), x.lineTo(64, 24), x.stroke();
  }),
  petal: () => leafImage(128, 128, (x) => {
    const r = dice(29);
    for (let i = 0; i < 34; i++) {
      const px = 14 + r() * 100, py = 14 + r() * 100, a = r() * TAU, g = 190 + r() * 65;
      for (let k = 0; k < 3; k++) blade(x, px, py, a + (k * TAU) / 3, 17 + r() * 7, 11, g - k * 14);
    }
  }),
};
/** Neige posée sur le dessus des feuillages plantés dehors, de 0 à 1 (voir season.js). */
const snow = { value: 0 };
export const setSnow = (k) => (snow.value = k);
// Un arbre sur deux garde un peu de neige, sur les feuilles tournées vers le ciel.
const CAP = /* glsl */ `
        #ifdef USE_INSTANCING
          float tree = fract(sin(dot(floor(instanceMatrix[3].xz * 4.0), vec2(12.9898, 78.233))) * 43758.5453);
          vColor.rgb = mix(vColor.rgb, vec3(0.86, 0.91, 1.0), snowCap * step(0.45, tree) * smoothstep(0.5, 0.95, normal.y + (uv.y - 0.6) * 0.25));
        #endif
`;
const SWAY = { frond: 0.42, leaf: 0.09, olive: 0.07, petal: 0.07, grass: 0.16 };
const materials = new Map();
/** Matière d'un feuillage : découpé par son image, éclairé comme une boule, agité par le vent. */
export function foliage(kind) {
  if (materials.has(kind)) return materials.get(kind);
  const img = IMAGES[kind];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, ...(img ? { map: img(), alphaTest: 0.42, alphaToCoverage: true } : {}) });
  m.onBeforeCompile = (s) => {
    s.uniforms.windTime = wind.time, s.uniforms.windForce = wind.force, s.uniforms.snowCap = snow;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nuniform float windTime, windForce, snowCap;").replace("#include <begin_vertex>", `#include <begin_vertex>
      { vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        wp = modelMatrix * wp;
        float bend = ${kind === "leaf" || kind === "olive" || kind === "petal" ? "0.3 + 0.7 * uv.y" : "uv.y * uv.y"};
        float gust = sin(windTime * 1.15 + wp.x * 0.045 + wp.z * 0.06) * 0.55 + sin(windTime * 2.7 + wp.x * 0.23 - wp.z * 0.17 + wp.y * 0.35) * 0.3 + 0.35;
        transformed += vec3(gust, -abs(gust) * 0.22, sin(windTime * 1.9 + wp.x * 0.31 + wp.z * 0.12) * 0.45) * bend * ${SWAY[kind].toFixed(2)} * windForce;
        ${kind === "leaf" ? CAP : ""}      }`);
    // Les deux faces d'une feuille reçoivent la même lumière.
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
  };
  m.customProgramCacheKey = () => `feuillage-${kind}`;
  materials.set(kind, m);
  return m;
}
export const bark = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });

/** Construit un nuage de feuilles : add(centre, normale, taille, teinte), puis done(). */
function leaves() {
  const pos = [], nor = [], uv = [], col = [], idx = [], u = new THREE.Vector3(), v = new THREE.Vector3(), p = new THREE.Vector3();
  return {
    /** Une feuille carrée, tournée au hasard ; spin et lean règlent son orientation. */
    card(c, n, size, tint, spin, lean) {
      const o = pos.length / 3;
      u.set(Math.cos(spin), Math.sin(lean) * 0.5, Math.sin(spin)).normalize();
      v.set(-Math.sin(spin) * Math.sin(lean), Math.cos(lean), Math.cos(spin) * Math.sin(lean)).normalize();
      for (const [a, b] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
        p.copy(c).addScaledVector(u, a * size).addScaledVector(v, (b - 0.45) * size);
        pos.push(p.x, p.y, p.z), nor.push(n.x, n.y, n.z), uv.push(a + 0.5, b), col.push(tint.r, tint.g, tint.b);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    },
    strip(points, ups, width, tint, fold) {
      // Palme : une nervure et deux pans qui retombent en V.
      const N = points.length;
      for (const s of [-1, 1]) {
        const o = pos.length / 3;
        points.forEach((c, i) => {
          const t = i / (N - 1), dir = u.subVectors(points[Math.min(N - 1, i + 1)], points[Math.max(0, i - 1)]).normalize(), side = v.crossVectors(dir, ups).normalize(), top = p.crossVectors(side, dir).normalize(), w = width * s;
          pos.push(c.x, c.y, c.z), nor.push(top.x, top.y, top.z), uv.push(0.5, t);
          pos.push(c.x + side.x * w - top.x * Math.abs(w) * fold, c.y + side.y * w - top.y * Math.abs(w) * fold, c.z + side.z * w - top.z * Math.abs(w) * fold);
          nor.push(top.x + side.x * s * 0.5, top.y + side.y * s * 0.5, top.z + side.z * s * 0.5), uv.push(0.5 + s * 0.5, t);
          for (let k = 0; k < 2; k++) col.push(tint.r * (0.72 + t * 0.42), tint.g * (0.72 + t * 0.42), tint.b * (0.72 + t * 0.3));
        });
        for (let i = 0; i < N - 1; i++) idx.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2 + 2);
      }
    },
    /** mixed : feuilles mêlées, pour qu'on puisse n'en dessiner qu'une partie, prise partout (voir thin). */
    done(mixed = false) {
      const n = idx.length / 6;
      if (mixed && n > 8) {
        let step = Math.round(n * 0.618), gcd = (a, b) => (b ? gcd(b, a % b) : a);
        while (gcd(step, n) > 1) step++;
        const order = idx.slice();
        for (let i = 0; i < n; i++) for (let k = 0, from = (i * step) % n; k < 6; k++) idx[i * 6 + k] = order[from * 6 + k];
      }
      const g = new THREE.BufferGeometry();
      for (const [n, a, s] of [["position", pos, 3], ["normal", nor, 3], ["uv", uv, 2], ["color", col, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
      g.setIndex(idx);
      return g;
    },
  };
}
/** Couvre des boules de feuilles : dessus clair, dessous et cœur sombres. blobs = [[x, y, z, rayon], …]. */
function canopy(blobs, { per = 26, size = 0.8, light, dark, seed = 5, bloom = null, share = 0 }) {
  const l = leaves(), b = bloom ? leaves() : null, r = dice(seed), n = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Color(), lo = Math.min(...blobs.map((o) => o[1] - o[3])), hi = Math.max(...blobs.map((o) => o[1] + o[3])), a = C(light), d = C(dark);
  for (const [x, y, z, R] of blobs) for (let i = 0; i < per * R; i++) {
    const h = 1 - ((i + 0.5) / (per * R)) * 1.75, w = Math.sqrt(Math.max(0, 1 - h * h)), g = i * 2.39996 + r();
    n.set(Math.cos(g) * w, h, Math.sin(g) * w), c.set(x, y, z).addScaledVector(n, R * (0.68 + r() * 0.3));
    n.y += 0.35, n.normalize();
    const k = THREE.MathUtils.clamp((c.y - lo) / (hi - lo), 0, 1), flower = b && r() < share && h > -0.3;
    t.copy(d).lerp(a, k * 0.8 + r() * 0.2);
    if (flower) b.card(c.addScaledVector(n, 0.08), n, size * 0.72, C(bloom[Math.floor(r() * bloom.length)]).multiplyScalar(0.8 + k * 0.25), r() * TAU, (r() - 0.5) * 1.6);
    else l.card(c, n, size * (0.78 + r() * 0.5), t, r() * TAU, (r() - 0.5) * 1.3);
  }
  return { leaf: l.done(true), bloom: b?.done() };
}

const BARK = [0x8a6a4c, 0x6f5540];
const branch = (rings, tone = 0, seg = 7) => loft(rings, { seg, steps: 3, color: (t, a) => C(BARK[tone]).multiplyScalar(0.82 + 0.3 * noise(t * 14, a * 1.4 + 3, 7)), bump: (t, a) => (noise(t * 9, a * 1.3, 3) - 0.5) * 0.22 });

/** Palmier dattier : { solid, leaf }, haut d'environ 8 m. */
export function palmShape(seed = 1) {
  const r = dice(seed * 97 + 5), H = 6.4 + r() * 1.6, lean = (r() - 0.5) * 1.5, turn = r() * TAU, dx = Math.cos(turn) * lean, dz = Math.sin(turn) * lean, at = (t) => [dx * t * t, H * t, dz * t * t];
  const trunk = loft([[...at(0), 0.42, 0.42], [...at(0.12), 0.27, 0.27], [...at(0.35), 0.22, 0.22], [...at(0.6), 0.2, 0.2], [...at(0.85), 0.22, 0.22], [...at(0.97), 0.34, 0.34], [...at(1.03), 0.16, 0.16]], {
    seg: 8, steps: 5, color: (t, a) => C(0x8f7051).multiplyScalar(0.7 + 0.45 * Math.abs(Math.sin(t * 46 + Math.sin(a * 2) * 0.5))), bump: (t) => 0.09 * Math.sin(t * 92),
  });
  const top = new THREE.Vector3(...at(1)), fronds = leaves(), up = new THREE.Vector3(0, 1, 0), fruit = [], N = 19;
  for (let i = 0; i < N; i++) {
    // Du cœur dressé aux palmes basses, qui retombent.
    const k = i / (N - 1), a = i * 2.39996 + r() * 0.3, rise = 1.25 - k * 1.55, L = 3.3 + r() * 0.5 - Math.abs(k - 0.5) * 0.5, pts = [];
    let p = top.clone(), pitch = rise;
    for (let j = 0; j < 8; j++) pts.push(p.clone()), p.add(new THREE.Vector3(Math.cos(a) * Math.cos(pitch), Math.sin(pitch), Math.sin(a) * Math.cos(pitch)).multiplyScalar(L / 7)), (pitch -= 0.17 + k * 0.05);
    fronds.strip(pts, up, 0.5, C(k > 0.88 ? 0xa08a50 : i % 2 ? 0x7ea04e : 0x6c9345), 0.45);
  }
  // Régimes de dattes : une tige qui ploie, et des brins chargés de petits fruits.
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + r(), cx = Math.cos(a), cz = Math.sin(a), x = top.x + cx * 0.66, z = top.z + cz * 0.66, y = top.y - 0.22, ripe = [0x9c4f1d, 0xc07a2c, 0x7d3d18][i % 3];
    fruit.push([loft([[top.x, top.y - 0.05, top.z, 0.045, 0.045], [x * 0.6 + top.x * 0.4, top.y + 0.06, z * 0.6 + top.z * 0.4, 0.035, 0.035], [x, y, z, 0.025, 0.025]], { seg: 4, steps: 2 }), 0xd0a24a]);
    for (let n = 0; n < 24; n++) {
      const down = Math.floor(n / 6), b = n * 2.4 + down, w = 0.05 + 0.1 * Math.sin(((down + 0.6) / 4.4) * Math.PI);
      fruit.push([new THREE.OctahedronGeometry(0.062, 0).scale(1, 1.5, 1).translate(x + Math.cos(b) * w, y - 0.08 - down * 0.15 - r() * 0.05, z + Math.sin(b) * w), C(ripe).multiplyScalar(0.85 + r() * 0.35)]);
    }
  }
  return { solid: weld([[trunk, null], ...fruit]), leaf: fronds.done(), kind: "frond" };
}
/** Olivier noueux ; h = 1 donne environ 3,6 m. */
export function oliveShape(seed = 1) {
  const r = dice(seed * 53 + 7), w = () => (r() - 0.5) * 0.3;
  const solid = weld([
    [branch([[0, 0, 0, 0.36, 0.36], [0.05 + w(), 0.4, w(), 0.24, 0.24], [-0.08 + w(), 0.85, w(), 0.21, 0.21], [0.02, 1.25, 0, 0.19, 0.19]], 0, 9), null],
    [branch([[0.02, 1.1, 0, 0.17, 0.17], [0.35, 1.55, 0.1 + w(), 0.12, 0.12], [0.72, 2.05, 0.15, 0.06, 0.06]], 1), null],
    [branch([[0, 1.1, 0, 0.17, 0.17], [-0.36, 1.6, -0.12 + w(), 0.12, 0.12], [-0.68, 2.1, -0.1, 0.06, 0.06]], 1), null],
    [branch([[0, 1.15, 0, 0.14, 0.14], [0.05, 1.7, -0.3 + w(), 0.09, 0.09], [0.02, 2.2, -0.46, 0.05, 0.05]], 1), null],
  ]);
  const blobs = [[0.78, 2.2, 0.2, 0.78], [-0.74, 2.25, -0.08, 0.82], [0.04, 2.7, -0.3, 0.86], [0.1, 2.35, 0.62, 0.66], [-0.3, 2.05, -0.72, 0.6], [0.32, 2.95, 0.12, 0.6]];
  const c = canopy(blobs, { per: 34, size: 0.66, light: 0xb4c08e, dark: 0x5e7048, seed: seed * 31 + 3 });
  return { solid, leaf: c.leaf, kind: "olive" };
}
/** Arbre du parc, à large couronne ; environ 7 m. */
export function treeShape(seed = 1) {
  const r = dice(seed * 71 + 11), w = () => (r() - 0.5) * 0.5, H = 2.6 + r() * 0.8;
  const solid = weld([
    [branch([[0, 0, 0, 0.42, 0.42], [w() * 0.3, H * 0.3, w() * 0.3, 0.27, 0.27], [w() * 0.5, H * 0.7, w() * 0.5, 0.23, 0.23], [0, H, 0, 0.2, 0.2]], 1, 8), null],
    ...[0, 1, 2, 3].map((i) => {
      const a = i * 1.6 + r(), x = Math.cos(a), z = Math.sin(a);
      return [branch([[0, H - 0.3, 0, 0.17, 0.17], [x * 0.7, H + 0.5, z * 0.7, 0.12, 0.12], [x * 1.5, H + 1.4, z * 1.5, 0.05, 0.05]], 1, 5), null];
    }),
  ]);
  const blobs = Array.from({ length: 8 }, (_, i) => {
    const a = i * 2.39996, d = i < 1 ? 0 : i < 6 ? 1.35 : 0.7;
    return [Math.cos(a) * d + w(), H + (i < 1 ? 1.5 : i < 6 ? 1.05 + r() * 0.7 : 2.4 + r() * 0.5), Math.sin(a) * d + w(), 1.05 + r() * 0.4];
  });
  const c = canopy(blobs, { per: 25, size: 1.1, light: 0x9cbf62, dark: 0x3f6b35, seed: seed * 17 + 9 });
  return { solid, leaf: c.leaf, kind: "leaf" };
}
/** Massif fleuri, bas et rond. */
export function shrubShape(seed = 1, bloom = [0xe05c94, 0xf0a0bf, 0xf7e9ee]) {
  const r = dice(seed * 19 + 3), blobs = [[0, 0.46, 0, 0.62], [0.62, 0.38, 0.05, 0.46], [-0.6, 0.36, -0.04, 0.48], [0.18, 0.62, -0.1, 0.42 + r() * 0.1]];
  const c = canopy(blobs, { per: 40, size: 0.42, light: 0x86a856, dark: 0x3c5c30, seed: seed * 7 + 1, bloom, share: 0.3 });
  return { leaf: c.leaf, bloom: c.bloom, kind: "leaf" };
}
/** Petit oranger chargé de fruits, 2 m. */
export function orangeShape(seed = 1) {
  const c = canopy([[0, 1.5, 0, 0.5], [0.3, 1.28, 0.12, 0.38], [-0.3, 1.34, -0.12, 0.38], [0.02, 1.3, -0.34, 0.32], [-0.06, 1.24, 0.34, 0.32]], { per: 58, size: 0.4, light: 0x7fa84c, dark: 0x2f5a30, seed: seed * 13 + 5 });
  const fruit = Array.from({ length: 13 }, (_, i) => { const a = i * 2.4, y = 1.0 + (i / 13) * 0.85, r = 0.68 * Math.sqrt(Math.max(0.1, 1 - ((y - 1.4) / 0.68) ** 2)); return [new THREE.SphereGeometry(0.075, 9, 7).translate(Math.cos(a) * r, y, Math.sin(a) * r), 0xf08a1c]; });
  return { solid: weld([[loft([[0, 0, 0, 0.12, 0.12], [0.03, 0.4, 0, 0.075, 0.075], [-0.02, 0.8, 0.01, 0.07, 0.07], [0, 1.3, 0, 0.04, 0.04]], { seg: 8, steps: 3, color: () => C(0x7a5c42) }), null], ...fruit]), leaf: c.leaf, kind: "leaf" };
}
/** Rosier en buisson ; les roses sont dessinées à part, pour prendre chacune leur couleur. */
export function roseShape(seed = 1) {
  const c = canopy([[0, 0.42, 0, 0.36], [0.26, 0.32, 0.1, 0.26], [-0.26, 0.34, -0.06, 0.26]], { per: 90, size: 0.3, light: 0x7d9f52, dark: 0x2f5532, seed: seed * 29 + 2 });
  return { leaf: c.leaf, kind: "leaf" };
}
/** Cyprès : une flamme serrée de 4 m. */
function cypressShape(seed = 1) {
  const l = leaves(), r = dice(seed * 41 + 5), n = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < 230; i++) {
    const t = Math.pow((i + 0.5) / 230, 0.9), y = 0.35 + t * 3.75, wide = 0.56 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.9)), 0.62), a = i * 2.39996 + r();
    n.set(Math.cos(a), 0.55, Math.sin(a)).normalize();
    l.card(c.set(Math.cos(a) * wide * 0.86, y, Math.sin(a) * wide * 0.86), n, 0.44, C(0x3f6b3c).lerp(C(0x7c9b58), r() * 0.45 + t * 0.2).multiplyScalar(0.8 + r() * 0.35), r() * 0.5 - 0.25, 0.5 + r() * 0.3);
  }
  return { solid: weld([[loft([[0, 0, 0, 0.12, 0.12], [0, 0.5, 0, 0.1, 0.1], [0, 1.2, 0, 0.2, 0.2], [0, 2.4, 0, 0.26, 0.26], [0, 3.8, 0, 0.03, 0.03]], { seg: 8, steps: 3, color: (t) => (t < 0.28 ? C(0x7a5c42) : C(0x2f5230)) }), null]]), leaf: l.done(), kind: "leaf" };
}
/** Haie taillée w × h × d, posée au sol : un cœur sombre couvert de petites feuilles. */
export function hedgeShape(w, h, d, seed = 1) {
  const l = leaves(), r = dice(seed * 17 + 3), n = new THREE.Vector3(), c = new THREE.Vector3(), put = (x, y, z, nx, ny, nz) => l.card(c.set(x, y, z), n.set(nx, ny + 0.25, nz).normalize(), 0.42 + r() * 0.12, C(0x4c7a3c).lerp(C(0x93b45c), r() * 0.55).multiplyScalar(0.72 + (y / h) * 0.38), r() * 6.28, (r() - 0.5) * 0.7);
  const long = Math.max(w, d), k = Math.round(long * 7);
  for (let i = 0; i < k * 3; i++) {
    const u = (((i + r()) / (k * 3)) - 0.5) * long, side = i % 3, across = (r() - 0.5) * Math.min(w, d);
    const [x, z] = w > d ? [u, side === 2 ? across : (side ? 1 : -1) * d * 0.48] : [side === 2 ? across : (side ? 1 : -1) * w * 0.48, u], up = side === 2;
    put(x, up ? h * 0.98 : 0.12 + r() * (h - 0.16), z, up ? 0 : w > d ? 0 : side ? 1 : -1, up ? 1 : 0, up ? 0 : w > d ? (side ? 1 : -1) : 0);
  }
  return { solid: weld([[new THREE.BoxGeometry(w * 0.92, h * 0.96, d * 0.92).translate(0, h * 0.48, 0), 0x31552c]]), leaf: l.done(), kind: "leaf" };
}
/** Une forme déjà faite, en objet simple. */
export function plantOf(s) {
  const g = new THREE.Group();
  for (const [geo, m] of [[s.solid, bark], [s.leaf, foliage(s.kind)], [s.bloom, s.bloom && foliage("petal")]]) {
    if (!geo) continue;
    const o = new THREE.Mesh(geo, m);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
  }
  return g;
}
/** Bougainvillier grimpant sur un mur (plan x-y, tourné vers +z), 3,4 m de haut. */
function climberShape(seed = 1, tones = [0xd63f86, 0xe2609f, 0xc02c74]) {
  const l = leaves(), b = leaves(), r = dice(seed * 23 + 9), n = new THREE.Vector3(), c = new THREE.Vector3(), W = 1.7;
  for (let i = 0; i < 230; i++) {
    const y = Math.pow(r(), 0.72) * 3.4, reach = 0.28 + Math.pow(y / 3.4, 1.4) * W, x = (r() - 0.5) * 2 * reach + Math.sin(y * 1.7 + seed) * 0.22, thick = 0.12 + 0.34 * (1 - Math.abs(x) / (reach + 0.3)) * (0.4 + y / 3.4);
    if (fbm(x * 1.3 + seed, y * 1.3, 2, seed) < 0.32) continue;
    c.set(x, y, thick * (0.5 + r() * 0.5)), n.set(x * 0.25, 0.5, 1).normalize();
    if (r() < 0.62) b.card(c, n, 0.4 + r() * 0.2, C(tones[Math.floor(r() * tones.length)]).multiplyScalar(0.78 + r() * 0.35), r() * 0.7 - 0.35, (r() - 0.5) * 0.9);
    else l.card(c.setZ(c.z * 0.7), n, 0.36, C(0x5f8a45).multiplyScalar(0.8 + r() * 0.4), r() * 0.8 - 0.4, (r() - 0.5));
  }
  const solid = loft([[0, 0, 0.08, 0.1, 0.1], [Math.sin(1 + seed) * 0.15, 0.9, 0.08, 0.07, 0.07], [Math.sin(2.6 + seed) * 0.22, 2, 0.06, 0.05, 0.05]], { seg: 6, steps: 3, color: () => C(0x7a5c42) });
  return { solid: weld([[solid, null]]), leaf: l.done(), bloom: b.done(), kind: "leaf" };
}
/** Touffe d'herbe : quelques brins courbes. head = couleur d'une petite fleur au bout. */
export function tuftShape(seed = 1, { blades = 7, h = 0.42, low = 0x5f8038, high = 0xa9c46a, head = null } = {}) {
  const pos = [], nor = [], uv = [], col = [], idx = [], r = dice(seed * 37 + 1), a0 = C(low), b0 = C(high), c = new THREE.Color();
  for (let i = 0; i < blades; i++) {
    const a = r() * TAU, d = r() * 0.16, H = h * (0.65 + r() * 0.6), w = 0.022 + r() * 0.012, bend = 0.1 + r() * 0.16, x = Math.cos(a) * d, z = Math.sin(a) * d, sx = -Math.sin(a), sz = Math.cos(a), o = pos.length / 3;
    for (let j = 0; j <= 2; j++) {
      const t = j / 2, k = j < 2 ? 1 - t * 0.45 : 0.06, X = x + Math.cos(a) * bend * t * t, Z = z + Math.sin(a) * bend * t * t;
      c.copy(a0).lerp(b0, t * (0.8 + r() * 0.2));
      for (const s of [-1, 1]) pos.push(X + sx * w * k * s, H * t, Z + sz * w * k * s), nor.push(0, 1, 0), uv.push(0.5, t), col.push(c.r, c.g, c.b);
    }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4);
    if (head != null && i % 3 === 0) {
      const f = pos.length / 3, X = x + Math.cos(a) * bend, Z = z + Math.sin(a) * bend, q = 0.045;
      c.setHex(head);
      for (const [u, v] of [[-q, -q], [q, -q], [q, q], [-q, q]]) pos.push(X + u, H + 0.01, Z + v), nor.push(0, 1, 0), uv.push(0.5, 1), col.push(c.r, c.g, c.b);
      idx.push(f, f + 1, f + 2, f, f + 2, f + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [n, a, s] of [["position", pos, 3], ["normal", nor, 3], ["uv", uv, 2], ["color", col, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
  g.setIndex(idx);
  return g;
}

/** Objet simple (non répété) : un olivier en pot, un arbre du patio… */
const shapes = new Map();
export function single(name, seed = 1) {
  const key = `${name}${seed}`, make = { palm: palmShape, olive: oliveShape, tree: treeShape, shrub: shrubShape, climber: climberShape, cypress: cypressShape }[name];
  if (!shapes.has(key)) shapes.set(key, make(seed));
  return plantOf(shapes.get(key));
}

const HIDE = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -60, 0);
/** Un lot de plantes identiques. items = [{ x, y, z, s, r, tint }]. */
export function patch(root, shape, items, { cast = true } = {}) {
  const meshes = [[shape.solid, bark, 0], [shape.leaf, foliage(shape.kind), 1], [shape.bloom, shape.bloom && foliage("petal"), 0]].filter(([g]) => g).map(([g, m, tinted]) => {
    const o = quarter(instances(g, m, items.length, { cast, moving: false }));
    o.userData.live = true;
    if (tinted) items.forEach((it, i) => o.setColorAt(i, new THREE.Color().setScalar(it.tint ?? 0.88 + grid(i, 3) * 0.24)));
    root.add(o);
    return o;
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
  return {
    meshes,
    /** show(item) = vrai si la plante pousse ici. */
    place(show = () => true) {
      items.forEach((it, i) => {
        if (show(it)) m.compose(p.set(it.x, it.y ?? 0, it.z), q.setFromAxisAngle(up, it.r ?? 0), s.setScalar(it.s ?? 1));
        else m.copy(HIDE);
        for (const o of meshes) o.setMatrixAt(i, m);
      });
      for (const o of meshes) o.instanceMatrix.needsUpdate = true;
    },
    /** Feuillage de saison : color(item, i) = teinte [r, v, b], keep = part des feuilles gardées. */
    dress(color, keep = 1) {
      const o = meshes.find((o) => o.geometry === shape.leaf), c = new THREE.Color();
      items.forEach((it, i) => o.setColorAt(i, c.setRGB(...color(it, i)).multiplyScalar(it.tint ?? 0.88 + grid(i, 3) * 0.24)));
      shape.leaf.setDrawRange(0, keep < 1 ? Math.round((shape.leaf.index.count / 6) * keep) * 6 : Infinity);
    },
    set visible(on) {
      for (const o of meshes) o.visible = on;
    },
  };
}
