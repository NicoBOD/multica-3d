// Façade de la tour : des cadres et des balcons en relief, et derrière chaque vitre une petite pièce que
// l'on devine (profondeur calculée dans la matière, aucun objet de plus). Le soir, des pièces s'allument.
import * as THREE from "three";
import { pot, pottedPlant } from "./cozy.js";
import { grid } from "./noise.js";
import { soft } from "./shapes.js";

const HASH = "float cell(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }";
/** Une pièce vue par la fenêtre. f = place dans la case (0 à 1), r = regard, id = case. Rend la couleur ; w = profondeur atteinte. */
const ROOM = /* glsl */ `
  vec4 roomAt(vec2 f, vec3 r, vec2 id, float fine) {
    float a = cell(id), b = cell(id + 17.3), c = cell(id + 41.9);
    vec3 ahead = step(0.0, r), side = (ahead - vec3(f, 0.0)) / (abs(r) + 1e-4) * (ahead * 2.0 - 1.0);
    float t = min(side.x, min(side.y, side.z)); vec3 p = vec3(f, 0.0) + r * t;
    vec3 wall = mix(mix(vec3(0.86, 0.70, 0.52), vec3(0.62, 0.74, 0.66), step(0.35, a)), mix(vec3(0.80, 0.62, 0.55), vec3(0.72, 0.76, 0.84), step(0.82, a)), step(0.62, a));
    vec3 col = wall;
    if (t == side.y) col = r.y > 0.0 ? vec3(0.93, 0.90, 0.84) : mix(vec3(0.55, 0.36, 0.20), vec3(0.66, 0.46, 0.27), step(0.5, fract(p.x * 4.0)));
    else if (t == side.x) col = wall * 0.86;
    else {
      // Mur du fond : un cadre, ou des étagères de livres.
      vec2 q = abs(p.xy - vec2(0.3 + b * 0.4, 0.62)) - vec2(0.11, 0.13);
      if (b < 0.55) { col = mix(col, vec3(0.97, 0.94, 0.88), step(max(q.x, q.y), 0.0)); col = mix(col, mix(vec3(0.80, 0.42, 0.28), vec3(0.24, 0.45, 0.40), c), step(max(q.x, q.y), -0.03)); }
      else { float s = step(abs(p.x - 0.5), 0.36) * step(0.16, p.y) * step(p.y, 0.74), row = fract(p.y * 6.0), book = cell(vec2(floor(p.x * 26.0), floor(p.y * 6.0)) + id); col = mix(col, mix(vec3(0.48, 0.32, 0.18), mix(vec3(0.75, 0.40, 0.30), mix(vec3(0.30, 0.50, 0.48), vec3(0.88, 0.72, 0.40), step(0.66, book)), step(0.33, book)), step(0.14, row) * step(row, 0.62 + book * 0.25)), s); }
    }
    col *= 1.0 - 0.38 * p.z;
    // Au milieu de la pièce : un bureau et son écran, un canapé, ou une grande plante.
    vec2 m = f + r.xy * (0.5 / max(r.z, 0.05));
    if (r.z * t > 0.5 && fine > 0.01) {
      vec2 k = m - vec2(0.5 + (c - 0.5) * 0.3, 0.0); vec3 thing = vec3(0.0); float on = 0.0;
      if (a < 0.4) { on = step(abs(k.x), 0.3) * step(0.25, k.y) * step(k.y, 0.29) + step(abs(abs(k.x) - 0.27), 0.015) * step(k.y, 0.25); thing = vec3(0.70, 0.50, 0.31); float sc = step(abs(k.x), 0.11) * step(0.32, k.y) * step(k.y, 0.47); thing = mix(thing, vec3(0.16, 0.19, 0.20), sc); on = max(on, sc); }
      else if (a < 0.72) { vec2 s = abs(k - vec2(0.0, 0.13)) - vec2(0.24, 0.07); on = step(length(max(s, 0.0)) + min(max(s.x, s.y), 0.0), 0.05); thing = mix(vec3(0.76, 0.44, 0.33), vec3(0.42, 0.55, 0.47), step(0.5, b)) * (k.y > 0.17 ? 1.08 : 0.92); }
      else { float leaf = step(length((k - vec2(0.0, 0.42)) * vec2(1.0, 0.75)), 0.15 + 0.03 * sin(atan(k.y - 0.42, k.x) * 7.0)); float tub = step(abs(k.x), 0.07 + k.y * 0.12) * step(k.y, 0.18); on = max(leaf, tub); thing = mix(vec3(0.90, 0.84, 0.74), vec3(0.30, 0.50, 0.28), leaf); }
      col = mix(col, thing * 0.82, min(on, 1.0)); if (on > 0.5) p.z = 0.5;
    }
    // Un store baissé ou des rideaux, tout contre la vitre.
    float shade = step(1.0 - 0.5 * fract(c * 7.0), f.y) * step(0.62, c), drape = step(0.31, abs(f.x - 0.5)) * step(b, 0.4) * step(c, 0.62);
    col = mix(col, vec3(0.95, 0.90, 0.80) * (0.9 + 0.1 * step(0.5, fract(f.y * 22.0))), shade), col = mix(col, vec3(0.93, 0.86, 0.74) * (0.88 + 0.12 * sin(f.x * 150.0)), drape);
    return vec4(max(mix(vec3(0.62, 0.58, 0.50) * wall * 1.25, col, fine), 0.0), max(shade, drape) > 0.5 ? 0.0 : p.z);
  }`;

/**
 * Matière d'un côté de tour découpé en cols × rows cases. wide, high = taille d'une case (mètres). Avec map (arcades
 * du mode muslim), la pièce n'apparaît que dans les arcs sombres de l'image ; sinon, dans une fenêtre aux coins ronds.
 */
export function roomsMaterial({ cols, rows, wide, high, seed = 0, map = null, glow = null, tone = 0xe6dac6 }) {
  const m = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : tone, map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8 });
  m.onBeforeCompile = (s) => {
    s.uniforms.grille = { value: new THREE.Vector4(cols, rows, wide, high) }, s.uniforms.seed = { value: seed };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vCase; varying vec3 vRay; uniform vec4 grille;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vCase = uv * grille.xy; vec3 facing = normalize(mat3(modelMatrix) * normal), across = normalize(cross(vec3(0.0, 1.0, 0.0), facing)), look = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;
        vRay = vec3(dot(look, across) / grille.z, look.y / grille.w, -dot(look, facing) / 3.8);`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vCase; varying vec3 vRay; uniform float seed; ${HASH}\n${ROOM}`)
      .replace("#include <map_fragment>", `
        vec2 spot = fract(vCase), number = floor(vCase) + seed; float blur = max(fwidth(vCase.x), fwidth(vCase.y)), rim = 0.0, pane;
        ${map ? `#include <map_fragment>
        pane = step(spot.y, 0.74) * (1.0 - smoothstep(0.10, 0.16, sampledDiffuseColor.r));` : `
        vec2 edge = abs(spot - vec2(0.5, 0.52)) - vec2(0.33, 0.29); float off = length(max(edge, 0.0)) - 0.06;
        pane = 1.0 - smoothstep(-blur, blur, off), rim = (1.0 - smoothstep(-blur, blur, off - 0.045)) - pane;`}
        float fine = 1.0 - smoothstep(0.16, 0.42, blur), alight = step(${map ? "0.3" : "0.46"}, cell(number + 7.7)); vec3 inner = vec3(0.0); float mirror = 0.0;
        if (pane > 0.0) {
          vec3 ray = vec3(vRay.xy, max(vRay.z, 1e-3)); vec4 seen = roomAt(spot, ray / length(ray), number, fine);
          inner = seen.rgb; vec3 gaze = normalize(vec3(vRay.x * ${wide.toFixed(2)}, vRay.y * ${high.toFixed(2)}, vRay.z * 3.8)); mirror = 0.03 + 0.5 * pow(1.0 - gaze.z, 4.0);
          // De jour, une pièce est plus sombre que la rue ; le haut de la fenêtre est à l'ombre du cadre.
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(pow(inner, vec3(1.35)) * 0.4 * (1.0 - 0.35 * smoothstep(0.6, 0.82, spot.y)), vec3(0.42, 0.56, 0.66), mirror), pane);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.27, 0.15), rim * 0.9);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.35, pane);")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance *= pane * alight * mix(vec3(1.0, 0.58, 0.25), vec3(1.0, 0.74, 0.46), cell(number + 3.1)) * (0.06 + pow(inner, vec3(1.5)) * 0.95) * (0.65 + 0.6 * cell(number + 5.9));");
  };
  m.userData.uv = true; // bake() doit garder les coordonnées
  m.customProgramCacheKey = () => `pièces${Boolean(map)}${wide.toFixed(2)}${high.toFixed(2)}`;
  return m;
}

const kept = new Map();
const once = (key, make) => (kept.has(key) || kept.set(key, make()), kept.get(key));
const mat = (color, roughness = 0.8) => once(`m${color}:${roughness}`, () => new THREE.MeshStandardMaterial({ color, roughness }));
const put = (g, geo, m, x, y, z, cast = true) => {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z), (o.castShadow = cast), (o.receiveShadow = true), g.add(o);
  return o;
};
const box = (w, h, d) => once(`b${[w, h, d].map((v) => v.toFixed(3))}`, () => new THREE.BoxGeometry(w, h, d));
const round = (w, h, d, r) => once(`r${[w, h, d, r].map((v) => v.toFixed(3))}`, () => soft(w, h, d, r));
const BLOOM = [0xe58f78, 0xf0c766, 0xd9a3b8, 0xf3ece0];

/** Jardinière fleurie de largeur w, posée à l'origine. */
function planter(w, seed) {
  const g = new THREE.Group(), n = Math.max(2, Math.round(w / 0.32));
  put(g, round(w, 0.26, 0.3, 0.06), mat(0xc07f5c), 0, 0.13, 0);
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + ((i + 0.5) * w) / n, k = 0.8 + grid(i, seed) * 0.5;
    put(g, once(`bush${Math.round(k * 5)}`, () => new THREE.SphereGeometry(0.2 * k, 7, 4).scale(1, 0.9, 0.9)), mat([0x5c8f55, 0x74a563][i % 2]), x, 0.32, 0);
    if (grid(i, seed, 4) < 0.7) put(g, once("bloom", () => new THREE.OctahedronGeometry(0.08, 0)), mat(BLOOM[(seed + i) % 4]), x + 0.05, 0.32 + 0.17 * k, 0.1, false);
  }
  return g;
}
/** Petit balcon arrondi, garde-corps à barreaux et plantes ; w = largeur, dos à z = 0. */
function balcony(w, seed) {
  const g = new THREE.Group(), D = 1.05, H = 0.95, wood = mat(0xb98650, 0.6), pale = mat(0xf0e7d6);
  put(g, round(w, 0.16, D, 0.07), pale, 0, 0, D / 2);
  put(g, round(w, 0.06, 0.08, 0.028), wood, 0, H, D - 0.06);
  for (const s of [-1, 1]) put(g, round(0.08, 0.06, D - 0.05, 0.028), wood, s * (w / 2 - 0.04), H, D / 2);
  const n = Math.round(w / 0.2);
  for (let i = 0; i <= n; i++) put(g, box(0.03, H - 0.06, 0.03), pale, -w / 2 + 0.04 + (i * (w - 0.08)) / n, H / 2 + 0.03, D - 0.06, false);
  for (const s of [-1, 1]) for (let i = 1; i < 5; i++) put(g, box(0.03, H - 0.06, 0.03), pale, s * (w / 2 - 0.04), H / 2 + 0.03, (i * D) / 5, false);
  if (seed % 3) {
    const f = planter(w * 0.8, seed);
    f.position.set(0, 0.08, D - 0.28), g.add(f);
  } else {
    const a = pottedPlant(0.62, seed % 2 ? 1 : 0, 0xd59a78);
    a.position.set(-w * 0.3, 0.08, 0.5), g.add(a);
    const b = pot(0.3, 0xa9bfae);
    b.position.set(w * 0.28, 0.08, 0.5), g.add(b);
    put(g, once("bush5", () => new THREE.SphereGeometry(0.2, 7, 4).scale(1, 0.9, 0.9)), mat(0x5c8f55), w * 0.28, 0.45, 0.5);
  }
  return g;
}

/**
 * Relief d'un côté : nez de dalle à chaque étage, appuis de fenêtre, balcons et jardinières. x = 0 à w le long du mur,
 * z = 0 contre lui. free(i, j) = false là où rien ne doit dépasser (enseigne). Tout est fixe : bake() le fond en un bloc.
 */
export function relief({ w, cols, rows, high, seed = 1, free = () => true }) {
  const g = new THREE.Group(), cw = w / cols, pale = mat(0xf0e7d6), wood = mat(0xb98650, 0.6);
  for (let j = 0; j <= rows; j++) put(g, box(w + 0.5, 0.24, 0.3), pale, w / 2, j * high, 0.13);
  for (let i = 0; i <= cols; i += 4) put(g, round(0.3, rows * high, 0.26, 0.09), pale, Math.min(w - 0.05, i * cw), (rows * high) / 2, 0.11);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = grid(i, j, seed), x = (i + 0.5) * cw, y = j * high + high * 0.17;
    if (!free(i, j)) continue;
    // Jamais deux balcons collés, pour garder un rythme.
    if (k < 0.26 && grid(i - 1, j, seed) >= 0.26) {
      const b = balcony(cw * 0.92, Math.floor(k * 900) + i + j);
      b.position.set(x, j * high + 0.2, 0.05), g.add(b);
      continue;
    }
    put(g, box(cw * 0.86, 0.09, 0.26), wood, x, y, 0.1);
    if (k > 0.8) {
      const f = planter(cw * 0.62, Math.floor(k * 900) + i);
      f.position.set(x, y + 0.04, 0.17), g.add(f);
    }
  }
  return g;
}

/** Mode muslim : corniches entre les étages et moucharabiehs de bois, sur la façade et les côtés. */
export function storeys(W, D) {
  const g = new THREE.Group(), cap = mat(0xe9dcc0), green = mat(0x2f7257, 0.6), wood = mat(0x9a6a3e, 0.6);
  for (let j = 0; j <= 3; j++) {
    put(g, box(W + 0.7, 0.34, D + 0.7), cap, W / 2, 5 + j * 7 - (j === 3 ? 0.2 : 0), D / 2);
    if (j) put(g, box(W + 0.95, 0.14, D + 0.95), green, W / 2, 5 + j * 7 - (j === 3 ? 0.42 : 0.22), D / 2, false);
  }
  const step = (len) => len / Math.max(1, Math.round(len / 14)) / 4;
  const side = (len, x, z, turn, seed) => {
    const s = step(len), row = new THREE.Group();
    for (let j = 1; j < 3; j++) for (let i = 0; i * s < len - s / 2; i++) {
      if ((i + j * 3 + seed) % 7 !== 3) continue;
      const b = moucharabieh(s * 0.78, wood, green);
      b.position.set((i + 0.5) * s, 5 + j * 7 + 0.5, 0), row.add(b);
    }
    row.position.set(x, 0, z), (row.rotation.y = turn), g.add(row);
  };
  side(W, 0, D, 0, 0), side(D, W, D, Math.PI / 2, 2), side(D, 0, 0, -Math.PI / 2, 4);
  return g;
}
/** Balcon fermé de bois ajouré, avec son petit toit de tuiles vertes. */
function moucharabieh(w, wood, green) {
  const g = new THREE.Group(), H = 2.5, d = 0.95, dark = mat(0x5d3f25);
  put(g, round(w + 0.16, 0.18, d + 0.12, 0.06), wood, 0, 0, d / 2), put(g, box(w - 0.1, H, d - 0.1), dark, 0, H / 2, d / 2);
  put(g, round(w + 0.16, 0.14, d + 0.12, 0.05), wood, 0, H, d / 2), put(g, round(w + 0.1, 0.12, d + 0.06, 0.04), wood, 0, H * 0.38, d / 2, false);
  for (const s of [-1, 1]) put(g, box(0.09, H, 0.09), wood, s * (w / 2 - 0.05), H / 2, d - 0.05);
  // Croisillons : fines lattes devant et sur les côtés.
  const n = 9, slat = (x, y, z, h, a, turn = 0) => {
    const o = put(g, box(0.035, h, 0.03), wood, x, y, z, false);
    o.rotation.set(0, turn, a, "YXZ");
  };
  for (let i = 1; i < n; i++) slat(-w / 2 + (i * w) / n, H * 0.69, d - 0.035, H * 0.55, 0), slat(-w / 2 + (i * w) / n, H * 0.2, d - 0.035, H * 0.33, 0);
  for (let i = 1; i < 6; i++) slat(0, H * 0.4 + i * H * 0.1, d - 0.03, w - 0.1, Math.PI / 2);
  for (const s of [-1, 1]) for (let i = 1; i < 4; i++) slat(s * (w / 2 - 0.035), H * 0.69, (i * d) / 4, H * 0.55, 0, Math.PI / 2);
  const roof = once(`roof${w.toFixed(2)}`, () => new THREE.CylinderGeometry(0.2, 1, 0.6, 4).rotateY(Math.PI / 4).scale(w * 0.86, 1, d * 0.98));
  put(g, roof, green, 0, H + 0.34, d / 2 - 0.05);
  return g;
}
