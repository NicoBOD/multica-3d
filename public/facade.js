// Façade de la tour. Le mur, ses fenêtres et les pièces que l'on devine derrière sont calculés dans la matière : une
// seule forme de huit triangles pour les quatre côtés (un peu plus quand les angles sont ronds). Ce qui dépasse
// vraiment (corniches, balcons, porche) est posé par masonry.js. Les styles sont dans facade-styles.js.
import * as THREE from "three";
import { createMason, sidesOf } from "./masonry.js";
import { grid, noiseTexture } from "./noise.js";
import { LAMP, STYLES } from "./facade-styles.js";

/** Rez-de-chaussée, puis étages, jusqu'à la terrasse des bureaux. */
export const SOCLE = 5;
/** Détail selon la qualité : 0 sans pièces ni relief peint, 1 complet, 2 complet et vu de plus loin. */
export const richOf = (level) => ({ eco: 0, legere: 0, belle: 1, maximale: 2 })[level] ?? 1;
const CLOSE = [0, 62, 130]; // mètres : en deçà, les petites choses (fleurs, moulures fines) apparaissent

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
/** Même chose pour les qualités légères : une teinte par pièce, plus sombre en haut, sans rien calculer derrière. */
const PLAIN_ROOM = /* glsl */ `
  vec4 roomAt(vec2 f, vec3 r, vec2 id, float fine) {
    float a = cell(id), c = cell(id + 41.9), shade = step(1.0 - 0.5 * fract(c * 7.0), f.y) * step(0.62, c);
    vec3 col = mix(vec3(0.72, 0.60, 0.46), vec3(0.52, 0.60, 0.58), step(0.45, a)) * (0.55 + 0.35 * f.y);
    return vec4(mix(col, vec3(0.93, 0.88, 0.78), shade), 1.0 - shade);
  }`;
// Formes des ouvertures (distance en mètres, négative dedans) et appareillages de mur.
const SHAPES = /* glsl */ `
  float pane(vec2 p, vec2 c, vec2 b, float r) { vec2 q = abs(p - c) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
  float round_(vec2 p, float y0, float y1, float w) { return p.y > y1 ? length(p - vec2(0.0, y1)) - w : max(abs(p.x) - w, y0 - p.y); }
  float point_(vec2 p, float y0, float y1, float w, float c) { return p.y > y1 ? length(vec2(abs(p.x) + c, p.y - y1)) - w - c : max(abs(p.x) - w, y0 - p.y); }
  // Arc outrepassé : un cercle plus large que les montants.
  float shoe(vec2 p, float y0, float y1, float w, float r) { float o = length(p - vec2(0.0, y1)) - r; return p.y > y1 - sqrt(r * r - w * w) ? o : max(abs(p.x) - w, y0 - p.y); }
  float line_(float d, float w, float px) { return 1.0 - smoothstep(w - px * 0.5, w + px * 0.5, abs(d)); }
  /** Rangs décalés : own = teinte propre du bloc, rend le joint ; s'efface avant de devenir plus fin que l'écran. */
  float courses(vec2 M, vec2 size, float gap, vec2 px, out float own) {
    float r = floor(M.y / size.y); vec2 q = vec2(M.x / size.x + 0.5 * mod(r, 2.0), M.y / size.y), e = min(fract(q), 1.0 - fract(q)) * size;
    float see = 1.0 - smoothstep(0.22, 0.6, max(px.x / size.x, px.y / size.y));
    own = mix(0.5, cell(floor(q) + 0.5), see);
    return max(1.0 - smoothstep(gap, gap + px.x, e.x), 1.0 - smoothstep(gap, gap + px.y, e.y)) * see;
  }
  /** Étoiles à huit branches et leurs liens : distance au trait. */
  float khatam(vec2 M, float s) {
    vec2 q = abs(fract(M / s) - 0.5) * s; float star = min(max(q.x, q.y), (q.x + q.y) * 0.7071) - s * 0.27;
    return min(abs(star), star > 0.0 ? min(q.x, q.y) : 9.0);
  }`;

/** Matière du mur, pour les quatre côtés à la fois. */
export function wallMaterial(style, { rich = 1, floors, high }) {
  const S = STYLES[style], m = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 });
  const top = SOCLE + floors * high;
  m.onBeforeCompile = (s) => {
    s.uniforms.tNoise = { value: noiseTexture() };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 bay; varying vec2 vAt, vBay; varying vec3 vRay;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vAt = uv, vBay = bay; vec3 facing = normalize(mat3(modelMatrix) * normal), across = normalize(cross(vec3(0.0, 1.0, 0.0), facing)), look = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;
        vRay = vec3(dot(look, across), look.y, -dot(look, facing));`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
      varying vec2 vAt, vBay; varying vec3 vRay; uniform sampler2D tNoise; ${HASH}\n${rich ? ROOM : PLAIN_ROOM}\n${SHAPES}
      const float TOP = ${top.toFixed(2)}, FLOORS = ${floors.toFixed(1)};
      ${S.glsl ?? ""}
      float opening(vec2 p, float row, float n, float wide, float tall) { ${S.open} }
      float framing(vec2 g, float dg, float row, float n, float wide, float tall, float px) { ${S.frame} }`)
      .replace("#include <map_fragment>", `
        float wide = vBay.x, n = floor(vAt.x), street = step(vAt.y, ${SOCLE.toFixed(1)}), row = street > 0.5 ? -1.0 : floor((vAt.y - ${SOCLE.toFixed(1)}) / ${high.toFixed(3)});
        float tall = street > 0.5 ? ${SOCLE.toFixed(1)} : ${high.toFixed(3)};
        vec2 M = vec2(vAt.x * wide, vAt.y), p = vec2((fract(vAt.x) - 0.5) * wide, vAt.y - (street > 0.5 ? 0.0 : ${SOCLE.toFixed(1)} + row * tall)), id = vec2(n + floor(vBay.y + 0.5), row + 5.0);
        vec2 thin = vec2(fwidth(vAt.x) * wide, fwidth(vAt.y)); float px = max(thin.x, thin.y), d = opening(p, row, n, wide, tall), h = 0.0, gloss = 0.85, glint = 0.0;
        vec4 slow = texture2D(tNoise, M * 0.045), mid = texture2D(tNoise, M * 0.31);
        vec3 wall = ${S.color}; wall *= 1.0 + (slow.r - 0.5) * 0.16 + (mid.g - 0.5) * 0.08;
        { ${S.wall ?? ""} }
        float hole = 1.0 - smoothstep(-px * 0.5, px * 0.5, d);
        // Encadrement en saillie, puis l'ombre du linteau et du haut de chaque étage.
        ${S.casing ? `{ float edge = smoothstep(${S.casing[0]} + px, ${S.casing[0]} - px * 0.2, d) * (1.0 - hole); wall = mix(wall, ${S.casing[1]}, edge); h = mix(h, 0.05, edge); }` : ""}
        wall *= 1.0 - 0.30 * exp(-(tall - p.y) / 0.28) * step(row, FLOORS) - 0.18 * exp(-max(d, 0.0) / 0.10) * (1.0 - hole);
        vec3 inner = vec3(0.0); float glass = 0.0, mirror = 0.0;
        if (hole > 0.0) {
          vec3 ray = vec3(vRay.xy, max(vRay.z, 1e-3)); float deep = ${(S.deep ?? 0.3).toFixed(2)};
          // La vitre est en retrait : on regarde à travers l'épaisseur du mur, et l'on voit son côté.
          vec2 g = ${rich ? "p + ray.xy / ray.z * deep" : "p"}; float dg = ${rich ? "opening(g, row, n, wide, tall)" : "d"};
          glass = 1.0 - smoothstep(-px, px, dg);
          vec3 side = ${S.reveal ?? "wall"} * (g.y < p.y ? 0.62 : 0.95) * 0.8;
          float bars = framing(g, dg, row, n, wide, tall, px) * glass, fine = 1.0 - smoothstep(0.35, 1.1, px);
          vec3 r = vec3(ray.x / wide, ray.y / tall, ray.z / 3.8); vec4 seen = roomAt(clamp(vec2(g.x / wide + 0.5, g.y / tall), 0.001, 0.999), r / length(r), id, fine);
          inner = seen.rgb; vec3 gaze = normalize(ray); mirror = ${(S.mirror ?? 0.03).toFixed(2)} + ${(0.5 + (S.mirror ?? 0) * 0.6).toFixed(2)} * pow(1.0 - gaze.z, 4.0);
          // Reflet du ciel : plus clair en regardant vers le haut, avec de vagues nuages.
          vec3 sky = mix(vec3(0.20, 0.33, 0.42), vec3(0.46, 0.66, 0.84), clamp(gaze.y * 1.3 + vAt.y / TOP * 0.7 + (slow.r - 0.5) * 1.4, 0.0, 1.0));
          // De jour, une pièce est plus sombre que la rue ; le haut de la vitre est à l'ombre du linteau.
          vec3 view = mix(pow(inner, vec3(1.35)) * 0.42 * (1.0 - 0.45 * smoothstep(0.45, 0.0, -d) ), sky, mirror)${S.tint ? ` * ${S.tint}` : ""};
          vec3 made = mix(side, mix(view, ${S.sash} * (0.8 + 0.2 * smoothstep(0.0, 0.3, -d)), bars), glass);
          glass *= 1.0 - bars; wall = mix(wall, made, hole); h = mix(h, bars * 0.02, hole); glass *= hole;
        }
        diffuseColor.rgb = wall;
        float awake = step(0.46, cell(id + 7.7)) + street;
        // Le soir, le mur est éclairé d'en bas, un peu plus sous la corniche.
        vec3 wash = wall * ${S.wash ?? "vec3(1.0, 0.72, 0.44)"} * (0.62 * exp(-vAt.y / 6.0) + 0.30 * exp(-(TOP - vAt.y) / 1.6) + 0.02) * (1.0 - glass);
        // La nuit, seuls ces éclairages comptent : le mur lui-même s'assombrit, et les fenêtres ressortent.
        diffuseColor.rgb *= 1.0 - 0.52 * min(1.0, emissive.r * 1.18) * (1.0 - glass);`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(gloss, 0.22, glass);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = glint * (1.0 - glass);")
      .replace("#include <normal_fragment_maps>", rich ? `#include <normal_fragment_maps>
        { float see = 1.0 - smoothstep(0.03, 0.16, px); vec3 gx = dFdx(-vViewPosition), gy = dFdy(-vViewPosition), r1 = cross(gy, normal), r2 = cross(normal, gx); float det = dot(gx, r1);
          h = (h + (mid.g + mid.b * 0.4) * 0.012 * (1.0 - glass)) * see; vec3 slope = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2); normal = normalize(abs(det) * normal - clamp(slope, -abs(det) * 0.9, abs(det) * 0.9)); }` : "#include <normal_fragment_maps>")
      .replace("#include <emissivemap_fragment>", `{ vec3 lamp = mix(vec3(1.0, 0.58, 0.25), vec3(1.0, 0.74, 0.46), cell(id + 3.1));
        totalEmissiveRadiance *= glass * min(awake, 1.0) * lamp * (0.06 + pow(inner, vec3(1.5)) * 0.95) * (0.85 + 0.75 * cell(id + 5.9)) + wash; }`);
  };
  m.customProgramCacheKey = () => `mur ${style} ${rich ? 1 : 0} ${floors}`;
  return m;
}

// Grilles et garde-corps : un panneau plat dont les vides sont découpés dans la matière. m.x = mètres le long, m.y = hauteur.
const IRON = {
  barreaux: "d = min(abs(mod(m.x, 0.15) - 0.075) - 0.013, min(abs(m.y - 0.07) - 0.025, abs(m.y - 0.98) - 0.03)); rest = 0.24;",
  volutes: `vec2 q = vec2(mod(m.x, 0.62) - 0.31, m.y - 0.52); float o = length(q);
    d = min(abs(o - 0.22) - 0.016, abs(o - 0.10) - 0.014); d = min(d, max(abs(abs(q.x) - 0.295) - 0.013, 0.0)); d = min(d, max(abs(q.x) - 0.012, 0.22 - abs(q.y)));
    d = min(d, abs(length(vec2(abs(q.x) - 0.19, abs(q.y) - 0.30)) - 0.085) - 0.013); d = min(d, min(abs(m.y - 0.05) - 0.022, min(abs(m.y - 0.87) - 0.014, abs(m.y - 0.98) - 0.03))); rest = 0.36;`,
  eventail: `vec2 q = vec2(mod(m.x, 0.9) - 0.45, m.y - 0.06); float o = length(q);
    d = max(min(abs(o - 0.42) - 0.015, min(abs(o - 0.27) - 0.013, abs(o - 0.13) - 0.013)), 0.0); float a = atan(abs(q.x), q.y); d = min(d, max(abs(mod(a, 0.3927) - 0.19635) * o - 0.010, o - 0.42));
    d = min(d, max(abs(abs(q.x) - 0.43) - 0.016, 0.0)); d = min(d, min(abs(m.y - 0.05) - 0.02, min(abs(m.y - 0.80) - 0.013, abs(m.y - 0.98) - 0.03))); rest = 0.32;`,
  cables: "d = min(abs(mod(m.x, 1.2) - 0.6) - 0.025, min(abs(mod(m.y, 0.16) - 0.08) - 0.008, abs(m.y - 0.98) - 0.03)); rest = 0.20;",
  etoiles: "d = khatam(m, 0.44) - 0.022; rest = 0.42;",
  grandes: "d = khatam(m, 1.16) - 0.045; rest = 0.34;",
};
/** Ferronnerie : kind = dessin, voir IRON. */
export function ironMaterial(kind, color, { metal = 0.35, rough = 0.5 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: THREE.DoubleSide, alphaToCoverage: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vIron;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvIron = uv;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 vIron; ${HASH}\n${SHAPES}`).replace("#include <map_fragment>", `
      vec2 m = vIron; float d = 1.0, rest = 0.3, px = max(fwidth(m.x), fwidth(m.y)); ${IRON[kind]}
      // De loin, les trous et les pleins se mélangent : on garde la bonne moyenne au lieu de scintiller.
      diffuseColor.a = mix(1.0 - smoothstep(-px * 0.5, px * 0.5, d), rest, smoothstep(0.05, 0.16, px)); if (diffuseColor.a < 0.03) discard;`);
  };
  m.customProgramCacheKey = () => `fer ${kind}`;
  return m;
}
/** Matière des reliefs : couleur portée par les sommets, un peu de grain, et la même lumière du soir que le mur. */
function solidMaterial(wash, top) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, emissive: 0xffffff, emissiveIntensity: 0 });
  m.onBeforeCompile = (s) => {
    s.uniforms.tNoise = { value: noiseTexture() };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSolid;").replace("#include <project_vertex>", "#include <project_vertex>\nvSolid = transformed;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vSolid; uniform sampler2D tNoise;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 1.0 + (texture2D(tNoise, (vSolid.xy + vSolid.zz) * 0.21).g - 0.5) * 0.12; vec3 paint_ = diffuseColor.rgb; diffuseColor.rgb *= 1.0 - 0.52 * min(1.0, emissive.r * 1.18);")
      .replace("#include <emissivemap_fragment>", `totalEmissiveRadiance *= paint_ * ${wash} * (0.55 * exp(-vSolid.y / 6.0) + 0.26 * exp(-abs(${top.toFixed(1)} - vSolid.y) / 1.8) + 0.02);`);
  };
  m.customProgramCacheKey = () => `relief ${wash}`;
  return m;
}

/**
 * Habille une tour de W × D, terrasse à la hauteur H. Rend :
 *  - group : tout ce qui se voit tout le temps ; crown : le couronnement, au-dessus des bureaux (caché vu de l'intérieur) ;
 *  - lights : [matière, force] des matières qui s'allument le soir ;
 *  - entry : où poser l'enseigne de l'entrée ; look(distance) : montre les petites choses de près ; free() : rend la mémoire.
 */
export function dressTower({ W, D, H = 26, roof = 31.7, style, level = "belle", seed = 0 }) {
  const S = STYLES[style], rich = richOf(level), floors = S.floors, high = (H - SOCLE) / floors, sides = sidesOf(W, D), owned = [];
  const own = (x) => (owned.push(x), x), wash = S.wash ?? "vec3(1.0, 0.72, 0.44)";
  const group = new THREE.Group(), crown = new THREE.Group(), near = new THREE.Group();
  group.name = `facade:${style}`, near.visible = false;
  // Les quatre murs.
  const wall = createMason({ uv: true }), bays = [];
  const cut = S.round ?? 0, baysOf = (len) => Math.max(1, Math.round((len - 2 * cut) / S.bay)); // cut = rayon des angles arrondis
  sides.forEach((s, i) => {
    const n = baysOf(s.len), l = s.len - cut, note = (wide, own) => { for (let k = 0; k < 4; k++) bays.push(wide, own); };
    wall.on(s).quad([cut, 0, 0], [l, 0, 0], [l, H, 0], [cut, H, 0], [0, 0, 1], [[0, 0], [n, 0], [n, H], [0, H]]), note((l - cut) / n, seed * 7 + i * 131);
    // L'angle est une seule grande baie, tournée en quelques facettes ; son numéro (plus de 900) la fait reconnaître.
    for (let q = 0, turns = rich ? 6 : 4; cut && q < turns; q++) {
      const at = (t, y) => [l + cut * Math.sin((t / turns) * Math.PI * 0.5), y, cut * Math.cos((t / turns) * Math.PI * 0.5) - cut], out = (t) => [Math.sin((t / turns) * Math.PI * 0.5), 0, Math.cos((t / turns) * Math.PI * 0.5)];
      wall.quad(at(q, 0), at(q + 1, 0), at(q + 1, H), at(q, H), out(q + 0.5), [[q / turns, 0], [(q + 1) / turns, 0], [(q + 1) / turns, H], [q / turns, H]], [out(q), out(q + 1), out(q + 1), out(q)]), note(cut * Math.PI * 0.5, 1000 + seed * 7 + i * 131);
    }
  });
  const shell = wall.build();
  shell.setAttribute("bay", new THREE.Float32BufferAttribute(bays, 2));
  const wm = own(wallMaterial(style, { rich, floors, high })), sm = own(solidMaterial(wash, H)), gm = own(new THREE.MeshStandardMaterial({ vertexColors: true, emissive: S.glow ?? 0xffc47c, emissiveIntensity: 0, roughness: 0.4 })), irons = {};
  const put = (to, geo, material, cast = true) => {
    if (!geo.index.count) return geo.dispose();
    const o = new THREE.Mesh(own(geo), material);
    o.castShadow = cast, o.receiveShadow = true, o.userData.live = true, to.add(o);
    return o;
  };
  put(group, shell, wm);
  const kitOf = () => ({ solid: createMason({ coarse: !rich }), glow: createMason({ coarse: !rich }), iron: {} });
  const base = kitOf(), top = kitOf(), small = kitOf();
  const tool = (kit, more) => ({ ...more, m: kit.solid, glow: kit.glow, iron: (kind) => (kit.iron[kind] ??= createMason({ uv: true })) });
  for (const [i, side] of sides.entries()) {
    const n = baysOf(side.len), wide = (side.len - 2 * cut) / n, at = { side, len: side.len, n, wide, cut, high, floors, H, roof, rich, socle: SOCLE, street: side.name === "rue", back: side.name === "arriere", mid: side.len / 2, rnd: (a, b = 0) => grid(a, b, seed + i * 31), floor: (j) => SOCLE + j * high, bay: (b) => cut + (b + 0.5) * wide };
    const go = (kit, draw) => {
      if (!draw) return;
      kit.solid.on(side), kit.glow.on(side).paint(LAMP);
      const t = tool(kit, at), iron = t.iron;
      t.iron = (kind) => iron(kind).on(side), draw(t);
    };
    go(base, S.relief), go(top, S.crown);
    if (rich) go(small, S.fine);
  }
  const lay = (kit, to, cast = true) => {
    put(to, kit.solid.build(), sm, cast), put(to, kit.glow.build(), gm, false);
    for (const [kind, k] of Object.entries(kit.iron)) put(to, k.build(), (irons[kind] ??= own(ironMaterial(kind, S.iron ?? 0x2b2f30, S.metal))), false);
  };
  lay(base, group), lay(top, crown), lay(small, near, false), group.add(near);
  crown.userData.live = true;
  return {
    group, crown, entry: S.entry, style, level,
    lights: [[wm, 0.85], [sm, 0.85], [gm, 1.3]],
    look(distance) { near.visible = distance < CLOSE[rich]; },
    free() { for (const x of owned) x.dispose(); group.removeFromParent(), crown.removeFromParent(); },
    get triangles() { return owned.reduce((s, x) => s + (x.index?.count ?? 0) / 3, 0); },
  };
}
