// Les montagnes derrière la baie : crêtes, roche, neige et vallées, avec des villages au pied.
// Un seul relief sert aux deux modes ; seules ses couleurs changent (Atlas ocre, ou forêts vertes).
import * as THREE from "three";
import { fbm, grain, grid, noise, ridges } from "./noise.js";
import { createMason } from "./masonry.js";
import { finish } from "./stages.js";

const K = THREE.MathUtils, TAU = Math.PI * 2;
// Sommets : { x, z, hauteur, étendue }. Placés à la main pour composer la ligne d'horizon.
const PEAKS = [
  [-1010, -330, 175, 330], [-800, -610, 215, 330], [-575, -850, 238, 340], [-330, -1010, 214, 300], [-150, -860, 232, 330], [40, -1010, 206, 330], [205, -800, 236, 330], [430, -930, 222, 330],
  [505, -640, 178, 290], [700, -430, 138, 270], [-660, -260, 104, 230], [-40, -640, 92, 230], [300, -540, 84, 200], [850, -230, 96, 230], [-900, -60, 92, 220],
].map(([x, z, h, r], i) => ({ x, z, h, r, i }));
const NEAR = 300, FAR = 1350, FROM = -3.35, TO = 0.22; // en radians : de la gauche à la droite, par l'arrière

/** Altitude du relief en un point (négative : sous l'eau). */
export function heightAt(x, z) {
  const r = Math.hypot(x, z), a = Math.atan2(z, x), t = a > 1.2 ? a - TAU : a;
  // Plus loin sur les côtés, pour laisser la mer ouverte autour de la ville.
  const side = Math.abs((t + Math.PI / 2) / 1.8), start = NEAR + 175 * K.smoothstep(side, 0.45, 1) + (noise(x * 0.012, z * 0.012, 4) - 0.5) * 70;
  const rise = K.clamp((r - start) / 420, 0, 1), ends = 1 - K.smoothstep(side, 0.72, 0.99), back = 1 - K.smoothstep(r, 1000, 1340) * 0.55;
  // Le terrain est un peu tordu avant d'être mesuré : les crêtes serpentent au lieu d'être droites.
  const wx = x + (fbm(x * 0.006, z * 0.006, 3, 90) - 0.5) * 95, wz = z + (fbm(x * 0.006, z * 0.006, 3, 91) - 0.5) * 95;
  let mass = 0;
  for (const p of PEAKS) {
    const dx = wx - p.x, dz = wz - p.z, l = Math.hypot(dx, dz) || 1;
    if (l > p.r * 1.35) continue;
    // Arêtes qui descendent du sommet en étoile, avec des ravins entre elles.
    const spur = ridges((dx / l) * 1.9 + p.i * 7.3, (dz / l) * 1.9 + l * 0.0016, 3, p.i), k = 1 - l / (p.r * (0.72 + spur * 0.62));
    if (k > 0) mass = Math.max(mass, p.h * Math.pow(k, 1.22)) + Math.min(mass, p.h * Math.pow(k, 1.22)) * 0.16;
  }
  const rough = (ridges(wx * 0.011, wz * 0.011, 4, 12) - 0.42) * (14 + mass * 0.3), roll = fbm(x * 0.0085, z * 0.0085, 4, 40);
  const foot = (roll * 52 - 9) * K.smoothstep(rise, 0, 0.26), peak = (mass + rough) * K.smoothstep(rise, 0.04, 0.5);
  const y = -9 * (1 - K.smoothstep(rise, 0, 0.05)) + (foot + peak) * ends * back - (1 - ends) * 8;
  // Passé le rivage, les creux restent au sec : sinon la mer y ferait de petites mares anguleuses.
  const dry = 3.2 * K.smoothstep(rise, 0.05, 0.16) * K.smoothstep(ends, 0.55, 0.9);
  return dry > 0 ? Math.max(y, dry + Math.min(0, y - dry) * 0.06) : y;
}

const LOOKS = {
  islam: { low: [0xc6a272, 0xb48a5c], mid: [0xa9775a, 0x94654e], high: [0x8f817a, 0x746a68], wood: 0x74804f, snow: 0xf6f7f9, line: 142, green: 0.4 },
  rio: { low: [0x76a058, 0x5f8c4a], mid: [0x4f7d47, 0x41693e], high: [0x8a8580, 0x6b6967], wood: 0x3f6b3c, snow: 0xf7f9fb, line: 150, green: 0.8 },
};

/** Maison de village, large d'un mètre et haute d'un mètre : un toit de tuiles à deux pans, ou une terrasse et son muret. */
function cottage(tiled) {
  const g = createMason({ blank: [0.02, 0.02] }), walls = [[[-0.5, 0.5], [1, 0], [0, 1]], [[0.5, 0.5], [0, -1], [1, 0]], [[0.5, -0.5], [-1, 0], [0, -1]], [[-0.5, -0.5], [0, 1], [-1, 0]]], top = tiled ? 0.72 : 1;
  for (const [i, [o, u, n]] of walls.entries()) {
    g.on({ o, u, n }).paint(0xffffff).quad([0, -1.3, 0], [1, -1.3, 0], [1, 0, 0], [0, 0, 0], [0, 0, 1]).quad([0, 0, 0], [1, 0, 0], [1, top, 0], [0, top, 0], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    if (!tiled) g.paint(0xe8e0d4).bar(-0.02, 1.02, 1, 1.12, -0.08, 0.02, { under: false, ends: false, back: true });
    else if (i % 2 === 0) g.paint(0xb4593a).quad([-0.08, top - 0.05, 0.12], [1.08, top - 0.05, 0.12], [1.08, 1.12, -0.5], [-0.08, 1.12, -0.5], [0, 0.8, 0.55]);
    else g.paint(0xffffff).quad([0, top, 0], [1, top, 0], [0.5, 1.1, 0], [0.5, 1.1, 0], [0, 0, 1]);
  }
  if (!tiled) g.on({ o: [0, 0], u: [1, 0], n: [0, 1] }).paint(0xd8c6ac).quad([-0.5, 1, 0.5], [0.5, 1, 0.5], [0.5, 1, -0.5], [-0.5, 1, -0.5], [0, 1, 0]);
  return g.build();
}

export const createMountains = () => finish(mountainSteps());
/** Le même relief, étape par étape (voir stages.js). */
export function* mountainSteps() {
  const root = new THREE.Group(), COLS = 300, ROWS = 92, n = (COLS + 1) * (ROWS + 1);
  const pos = new Float32Array(n * 3), idx = [];
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= COLS; i++) {
    if (!i && j && j % 18 === 0) yield;
    const a = K.lerp(FROM, TO, i / COLS), r = NEAR - 45 + (FAR - NEAR + 45) * Math.pow(j / ROWS, 1.25), k = (j * (COLS + 1) + i) * 3;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    pos[k] = x, pos[k + 1] = heightAt(x, z), pos[k + 2] = z;
    if (i < COLS && j < ROWS) {
      const p = j * (COLS + 1) + i, q = p + COLS + 1;
      idx.push(p, p + 1, q, p + 1, q + 1, q);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (geo.attributes.normal.getY(Math.floor(n / 2)) < 0) (geo.setIndex(idx.map((_, i) => idx[i - (i % 3) + 2 - (i % 3)]))), geo.computeVertexNormals();
  yield;
  // Creux : l'altitude comparée à celle des voisins, pour assombrir les ravins.
  const hollow = new Float32Array(n), W = COLS + 1;
  for (let i = 0; i < n; i++) {
    const c = i % W, j = Math.floor(i / W), y = (a, b) => pos[(K.clamp(b, 0, ROWS) * W + K.clamp(a, 0, COLS)) * 3 + 1];
    hollow[i] = K.clamp(((y(c - 2, j) + y(c + 2, j) + y(c, j - 2) + y(c, j + 2)) / 4 - pos[i * 3 + 1]) / 14, -1, 1);
  }
  /** peaks = neige, de 0 à 1 : elle descend en hiver, et ne reste qu'aux sommets l'été ; gold = forêts rousses. */
  const paint = (look, peaks, gold) => {
    const line = look.line + 24 - peaks * 66;
    const col = new Float32Array(n * 3), c = new THREE.Color(), d = new THREE.Color(), nor = geo.attributes.normal;
    const [l0, l1, m0, m1, h0, h1] = [...look.low, ...look.mid, ...look.high].map((h) => new THREE.Color(h)), wood = new THREE.Color(look.wood).lerp(new THREE.Color(0xa2622c), gold * 0.6), snow = new THREE.Color(look.snow);
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], flat = nor.getY(i), v = noise(x * 0.03, z * 0.03, 21), w = noise(x * 0.09, z * 0.09, 22);
      // Strates : la roche change de ton par bandes presque horizontales.
      const band = noise(y * 0.11 + v * 1.4, x * 0.002, 23);
      c.copy(l0).lerp(l1, v).lerp(d.copy(m0).lerp(m1, band), K.smoothstep(y + v * 26, 26, 74)).lerp(d.copy(h0).lerp(h1, band), K.smoothstep(y + w * 34, 92, 150));
      const grove = K.smoothstep(fbm(x * 0.012, z * 0.012, 3, 60), 0.62 - look.green * 0.36, 0.74 - look.green * 0.3) * K.smoothstep(flat, 0.55, 0.8) * (1 - K.smoothstep(y, 85, 140));
      c.lerp(wood, grove * 0.85);
      c.lerp(snow, K.smoothstep(y + (v - 0.5) * 46 + hollow[i] * 22, line, line + 26) * K.smoothstep(flat, 0.38, 0.62));
      c.multiplyScalar(1 - Math.max(0, hollow[i]) * 0.34 + Math.max(0, -hollow[i]) * 0.1);
      if (y < 1.5) c.lerp(d.setHex(0xd9c39a), 0.7); // rivage
      c.toArray(col, i * 3);
    }
    return new THREE.BufferAttribute(col, 3);
  };
  const looks = {};
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  grain(material, 1.6);
  const mesh = new THREE.Mesh(geo, material);
  root.add(mesh);

  yield;
  // Villages : des maisons serrées sur les premières pentes, dont les fenêtres s'allument le soir.
  const homes = [], climb = (a, v) => {
    const cx = Math.cos(a), cz = Math.sin(a);
    let r = NEAR + 20;
    while (r < 760 && heightAt(cx * r, cz * r) < 9 + grid(v, 2) * 26) r += 9;
    // Pente régulière : mesurée à gauche, à droite et plus haut.
    const y = heightAt(cx * r, cz * r), side = (k, up) => heightAt(cx * (r + up) - cz * k, cz * (r + up) + cx * k) - y;
    return { a, r, rough: Math.abs(side(26, 0)) + Math.abs(side(-26, 0)) + Math.abs(side(0, 26) - 7) };
  };
  for (let v = 0; v < 13; v++) {
    if (v % 5 === 4) yield;
    const from = K.lerp(FROM + 0.55, TO - 0.5, (v + grid(v, 1) * 0.7) / 13), { a, r } = [-0.05, -0.02, 0.01, 0.04, 0.07].map((k) => climb(from + k, v)).reduce((p, q) => (q.rough < p.rough ? q : p)), cx = Math.cos(a), cz = Math.sin(a);
    // Maisons alignées sur la pente, serrées comme des marches, autour d'une tour.
    const turn = Math.atan2(cx, cz) + (grid(v, 11) - 0.5) * 0.3, ux = Math.cos(turn), uz = -Math.sin(turn);
    for (let k = 0; k < 34; k++) {
      const row = Math.floor(k / 9), col = (k % 9) - 4 + (row % 2) * 0.5, off = (grid(v, k, 3) - 0.5) * 2.4;
      const x = cx * (r + row * 8.5) + ux * (col * 7.6 + off), z = cz * (r + row * 8.5) + uz * (col * 7.6 + off), y = heightAt(x, z);
      if (y < 4 || grid(v, k, 12) > 0.86 - Math.abs(col) * 0.07) continue;
      const tower = k === 4 || k === 21;
      homes.push({ x, y, z, w: tower ? 4.4 : 5.4 + grid(v, k, 5) * 2.6, h: tower ? 11 : 3.8 + grid(v, k, 6) * 2.4, d: tower ? 4.4 : 5.2 + grid(v, k, 7) * 2, r: turn + (grid(v, k, 8) - 0.5) * 0.2, tone: grid(v, k, 9) });
    }
  }
  const lamp = document.createElement("canvas");
  lamp.width = lamp.height = 32;
  const x2 = lamp.getContext("2d");
  x2.fillStyle = "#000", x2.fillRect(0, 0, 32, 32), x2.fillStyle = "#ffcf86";
  for (const a of [7, 20]) x2.fillRect(a, 12, 5, 9);
  const clay = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0, emissiveMap: new THREE.CanvasTexture(lamp) });
  const shapes = { rio: cottage(true), islam: cottage(false) }, town = new THREE.InstancedMesh(shapes.rio, clay, homes.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  homes.forEach((o, i) => town.setMatrixAt(i, m.compose(new THREE.Vector3(o.x, o.y, o.z), q.setFromAxisAngle(up, o.r), new THREE.Vector3(o.w, o.h, o.d))));
  root.add(town);
  const TONES = { islam: [0xc58a5f, 0xd6a273, 0xb67850, 0xe0b78a], rio: [0xe6dfd0, 0xd8c7ab, 0xdfc39c, 0xcfd3cc] };
  return {
    root,
    material,
    lights: clay,
    /** Couleurs d'un monde ; peaks = neige, gold = forêts rousses, de 0 à 1 (voir season.js). */
    dress(name, peaks = 0.35, gold = 0) {
      geo.setAttribute("color", (looks[`${name}|${peaks}|${gold}`] ??= paint(LOOKS[name], peaks, gold)));
      town.geometry = shapes[name];
      homes.forEach((o, i) => town.setColorAt(i, c.setHex(TONES[name][Math.floor(o.tone * 4) % 4])));
      town.instanceColor.needsUpdate = true;
    },
  };
}
