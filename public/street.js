// L'avenue du bord de mer : trottoirs, chaussée marquée, passages piétons et feux, piste cyclable,
// promenade, place à la fontaine, lanternes, bancs, kiosques et parasols.
import * as THREE from "three";
import { grain, noise } from "./noise.js";
import { hash } from "./people.js";
import { patch, shrubShape, treeShape } from "./plants.js";
import { slabs } from "./paving.js";
import { quarter } from "./quarters.js";
import { finish } from "./stages.js";
import { beachAt } from "./sea.js";
import { ball, block, instances, rod, slab, weld } from "./shapes.js";
/** Terrain de football de la plage. */
export const PITCH = { x: -168, z: 73.5, w: 24, d: 9 };

/** Tout se règle ici : la circulation, les passants et les chats lisent les mêmes nombres. */
export const ROAD = { z0: 39.4, z1: 48.9, lane: { "-1": 41.8, "1": 46.5 } }, WALK = { inner: [35.4, 38.4], outer: [52.9, 58.1] }, BIKE = { "-1": 49.55, "1": 50.45 };
export const CROSSINGS = [-236, -150, -62, 0, 62, 150, 236].map((x, i) => ({ x, light: i % 3 === 0 || x === 0, shift: i * 9 }));
export const SQUARE = { x: 0, z: 67, r: 10.4, y: 0.16 }, STOPS = [{ x: -104, dir: 1 }, { x: 112, dir: -1 }];
const LAMP = { z: 51.45, step: 22, from: -296 }, CYCLE = { go: 21, amber: 2.4, walk: 10, clear: 1.6 };
/** Feu d'un passage : { cars: "go" | "amber" | "stop", walk }. */
export function lightAt(c, t) {
  const period = CYCLE.go + CYCLE.amber + CYCLE.walk + CYCLE.clear * 2, u = (((t + c.shift) % period) + period) % period;
  if (!c.light) return { cars: "go", walk: false };
  if (u < CYCLE.go) return { cars: "go", walk: false };
  if (u < CYCLE.go + CYCLE.amber) return { cars: "amber", walk: false };
  const w = u - CYCLE.go - CYCLE.amber - CYCLE.clear;
  return { cars: "stop", walk: w >= 0 && w < CYCLE.walk, left: CYCLE.walk - w };
}
const kiosks = Array.from({ length: 12 }, (_, i) => -253 + i * 46).filter((x) => Math.abs(x) > 30);
const clear = (x, pad) => CROSSINGS.every((c) => Math.abs(c.x - x) > pad);

const canvas = (w, h, draw) => {
  const c = document.createElement("canvas");
  c.width = w, c.height = h, draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace, t.anisotropy = 8;
  return t;
};
const star = (x, cx, cy, r, fill) => {
  x.fillStyle = fill;
  for (const a of [0, Math.PI / 4]) x.save(), x.translate(cx, cy), x.rotate(a), x.fillRect(-r * 0.7, -r * 0.7, r * 1.4, r * 1.4), x.restore();
};
/** Dallage de la promenade : pierre claire et étoiles vertes, ou vagues noires et blanches. */
const PAVING = {
  islam: () => canvas(512, 512, (x) => {
    for (let r = 0; r < 8; r++) for (let k = -1; k < 5; k++) (x.fillStyle = `hsl(${37 + hash(r * 9 + k) * 5},${34 + hash(r + k * 5) * 8}%,${74 + hash(r * 3 + k * 7) * 6}%)`), x.fillRect(k * 128 + (r % 2) * 64 + 1.5, r * 64 + 1.5, 125, 61);
    for (const y of [10, 474]) {
      x.fillStyle = "#eadfc4", x.fillRect(0, y, 512, 28);
      for (let k = 0; k < 16; k++) star(x, k * 32 + 16, y + 14, 11, k % 2 ? "#2f6b4e" : "#b9824d");
    }
    star(x, 256, 256, 66, "#2f6b4e"), star(x, 256, 256, 52, "#e9dfc6"), star(x, 256, 256, 34, "#b9824d"), star(x, 256, 256, 18, "#f3ecd9");
  }),
  rio: () => canvas(512, 512, (x) => {
    x.fillStyle = "#efeae0", x.fillRect(0, 0, 512, 512), (x.strokeStyle = "#3a3936"), (x.lineWidth = 40);
    for (let row = -1; row < 5; row++) {
      x.beginPath();
      for (let k = 0; k <= 512; k += 6) x.lineTo(k, row * 128 + 64 + Math.sin((k / 512) * Math.PI * 4) * 44);
      x.stroke();
    }
    x.globalAlpha = 0.12, (x.fillStyle = "#000");
    for (let k = 0; k < 64; k++) x.fillRect(k * 8, 0, 1, 512), x.fillRect(0, k * 8, 512, 1);
  }),
};
const ROSETTE = {
  islam: () => canvas(1024, 1024, (x) => {
    const ring = (r, c) => ((x.fillStyle = c), x.beginPath(), x.arc(512, 512, r, 0, 7), x.fill());
    ring(512, "#d8c7a0"), ring(500, "#2f6b4e"), ring(478, "#eee3c9");
    for (let r = 0; r < 5; r++) for (let k = 0; k < 24 + r * 8; k++) {
      const n = 24 + r * 8, a0 = ((k + (r % 2) / 2) / n) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / n - 0.012, r0 = 250 + r * 44, r1 = r0 + 41;
      x.fillStyle = `hsl(39,${32 + hash(k + r * 40) * 10}%,${75 + hash(k * 3 + r) * 6}%)`, x.beginPath(), x.arc(512, 512, r1, a0, a1), x.arc(512, 512, r0, a1, a0, true), x.fill();
    }
    ring(246, "#2f6b4e"), ring(236, "#eee3c9");
    for (let k = 0; k < 16; k++) star(x, 512 + Math.cos((k * Math.PI) / 8) * 200, 512 + Math.sin((k * Math.PI) / 8) * 200, 26, k % 2 ? "#2f6b4e" : "#b9824d");
  }),
  rio: () => canvas(1024, 1024, (x) => {
    const ring = (r, c) => ((x.fillStyle = c), x.beginPath(), x.arc(512, 512, r, 0, 7), x.fill());
    for (let r = 512, i = 0; r > 180; r -= 47, i++) ring(r, i % 2 ? "#efeae0" : i ? "#b9b4aa" : "#5b5955");
  }),
};

export const createStreet = (...a) => finish(streetSteps(...a));
/** La même rue, étape par étape (voir stages.js). */
export function* streetSteps(root, cityMats) {
  const still = new THREE.Group(), live = new THREE.Group();
  root.add(still, live);
  live.userData.live = true;
  const stone = (color, k = 1) => grain(new THREE.MeshStandardMaterial({ color, roughness: 0.95 }), k), plain = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
  const put = (geo, m, cast = false) => {
    const o = new THREE.Mesh(geo, m);
    o.castShadow = cast, o.receiveShadow = true;
    still.add(o);
    return o;
  };
  const L = 620, paving = slabs(stone(0xb4ae9f, 1), { w: 1.2, d: 0.72, joint: 0.035, bond: 0.5, line: 0.66, mix: 0.16, shift: [0, 0.75] }), kerb = stone(0xe6dcc6, 0.6), curb = slabs(stone(0xa8a297, 0.8), { w: 1.6, d: 9, joint: 0.05, line: 0.6, mix: 0.12, shift: [0, 3] }), asphalt = stone(0x43454a, 1.7), white = plain(0xf1eee4), track = stone(0x9c5a43, 1);
  // Chaussée, bordures, trottoir côté ville, piste cyclable.
  put(block(L, 0.1, ROAD.z1 - ROAD.z0, 0, -0.03, (ROAD.z0 + ROAD.z1) / 2), asphalt);
  put(block(L, 0.3, 4.3, 0, 0, 37), paving);
  put(block(L, 0.1, 1.86, 0, 0.09, 50), track);
  for (const [z, w] of [[39.24, 0.34], [49.05, 0.34], [50.98, 0.2]]) put(block(L, 0.34, w, 0, 0.03, z), curb);
  // Marquages : axe pointillé, rives, passages piétons, lignes d'arrêt.
  const marks = [], paint = (w, d, x, z) => marks.push([block(w, 0.012, d, x, 0.027, z), 0xffffff]);
  for (let x = -306; x < 308; x += 7) if (clear(x + 1.5, 5.6)) paint(3, 0.16, x + 1.5, 44.15);
  for (const z of [ROAD.z0 + 0.3, ROAD.z1 - 0.3]) for (let x = -300; x < 310; x += 20) if (clear(x, 13)) paint(20, 0.1, x, z);
  for (const c of CROSSINGS) {
    for (let z = ROAD.z0 + 0.75; z < ROAD.z1 - 0.3; z += 1) paint(3.6, 0.52, c.x, z);
    if (c.light) paint(0.36, 4.1, c.x - 3.4, 46.6), paint(0.36, 4.1, c.x + 3.4, 41.75);
  }
  for (let x = -290; x < 300; x += 40) if (clear(x, 5)) for (const s of [-1, 1]) marks.push([new THREE.TorusGeometry(0.26, 0.035, 4, 14).rotateX(-Math.PI / 2).scale(1, 0.2, 1).translate(x + s * 0.42, 0.145, 50), 0xffffff]);
  put(weld(marks), new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xf1eee4, roughness: 0.9 }));
  // Abaissés de trottoir devant les passages.
  for (const c of CROSSINGS) for (const z of [39.05, 51.1]) put(block(3.8, 0.06, 0.7, c.x, 0.16, z), track);

  yield;
  // Promenade et place : leur dessin change avec le mode.
  const maps = {}, floor = new THREE.MeshStandardMaterial({ roughness: 0.9 }), rose = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const top = new THREE.PlaneGeometry(L, 9).rotateX(-Math.PI / 2).translate(0, 0.11, 55.5), uv = top.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (L / 9));
  const deck = new THREE.Mesh(top, floor), disc = new THREE.Mesh(new THREE.CircleGeometry(SQUARE.r, 72).rotateX(-Math.PI / 2).translate(SQUARE.x, SQUARE.y, SQUARE.z), rose);
  deck.receiveShadow = disc.receiveShadow = true;
  live.add(deck, disc);
  put(block(L, 0.7, 0.35, 0, -0.24, 60.1), kerb);
  put(new THREE.CylinderGeometry(SQUARE.r + 0.35, SQUARE.r + 0.35, 1.7, 72).translate(SQUARE.x, SQUARE.y - 0.87, SQUARE.z), kerb);
  put(new THREE.CylinderGeometry(SQUARE.r + 1, SQUARE.r + 1.05, 1.4, 72).translate(SQUARE.x, SQUARE.y - 0.98, SQUARE.z), kerb);
  // Balustrade du côté de la mer, ouverte au milieu.
  const rail = [];
  for (let k = 0; k <= 44; k++) {
    const a = 0.12 + (k / 44) * (Math.PI - 0.24), x = SQUARE.x + Math.cos(a) * (SQUARE.r - 0.25), z = SQUARE.z + Math.sin(a) * (SQUARE.r - 0.25);
    if (Math.abs(a - Math.PI / 2) < 0.2) continue;
    rail.push([rod(0.07, 0.11, x, SQUARE.y + 0.42, z, 0.72, 8), 0xefe6d2]);
    rail.push([block(0.24, 0.12, 0.78).rotateY(Math.PI - a).translate(x, SQUARE.y + 0.84, z), 0xf4ecda]);
  }
  const cream = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
  put(weld(rail), cream, true);

  // Fontaine : bassin à huit pans, colonne, vasque, et des jets qui retombent.
  const F = SQUARE, y0 = F.y, tile = canvas(256, 64, (x) => {
    x.fillStyle = "#efe5cc", x.fillRect(0, 0, 256, 64);
    for (let k = 0; k < 8; k++) star(x, k * 32 + 16, 32, 14, k % 2 ? "#2f6b4e" : "#3f8a83"), star(x, k * 32 + 16, 32, 7, "#efe5cc");
  });
  tile.wrapS = THREE.RepeatWrapping, tile.repeat.set(4, 1);
  const water = plain(0x5fb9bd, { roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.86 });
  put(new THREE.CylinderGeometry(3, 3.1, 0.62, 8, 1, true).translate(F.x, y0 + 0.31, F.z), new THREE.MeshStandardMaterial({ map: tile, roughness: 0.4 }), true);
  put(weld([
    [new THREE.TorusGeometry(2.96, 0.16, 8, 8).rotateX(Math.PI / 2).rotateY(Math.PI / 8).translate(F.x, y0 + 0.64, F.z), 0xf4ecda], [new THREE.LatheGeometry([[0, 0], [0.6, 0], [0.5, 0.3], [0.26, 0.55], [0.22, 1.2], [0.34, 1.35], [1.15, 1.62], [1.2, 1.72], [1.02, 1.72], [0.3, 1.5], [0.18, 1.55], [0.14, 2.2], [0.24, 2.3], [0.52, 2.42], [0.5, 2.5], [0, 2.44]].map(([a, b]) => new THREE.Vector2(a, b)), 28).translate(F.x, y0, F.z), 0xefe6d2],
  ]), cream, true);
  const pools = new THREE.Mesh(weld([[new THREE.CircleGeometry(2.9, 8).rotateX(-Math.PI / 2).translate(F.x, y0 + 0.5, F.z), 0xffffff], [new THREE.CircleGeometry(1.06, 24).rotateX(-Math.PI / 2).translate(F.x, y0 + 1.69, F.z), 0xffffff]]), water);
  live.add(pools);
  const JETS = 16, EACH = 18, drops = instances(new THREE.IcosahedronGeometry(0.036, 1), plain(0xe9f7f7, { roughness: 0.1, emissive: 0xbfe6ea, emissiveIntensity: 0.25 }), JETS * EACH, { cast: false, receive: false });
  live.add(drops);

  yield;
  // Lampadaires à deux lanternes, et leur halo au sol.
  const lampXs = [];
  for (let x = LAMP.from; x < 300; x += LAMP.step) lampXs.push(x);
  const iron = 0x2c3b36, glassGeo = [], metal = [];
  metal.push([rod(0.2, 0.3, 0, 0.22, 0, 0.44, 8), iron], [rod(0.1, 0.17, 0, 0.75, 0, 0.7, 8), iron], [rod(0.065, 0.09, 0, 3.2, 0, 4.6, 8), iron], [ball(0.13, 0, 1.12, 0, 1, 0.6, 1), 0xb58a3c], [ball(0.12, 0, 5.4, 0, 1, 0.7, 1), 0xb58a3c], [new THREE.ConeGeometry(0.06, 0.42, 8).translate(0, 5.86, 0), 0xb58a3c]);
  for (const s of [-1, 1]) {
    metal.push([new THREE.TorusGeometry(0.46, 0.035, 6, 14, Math.PI).rotateY(Math.PI / 2).translate(0, 5.42, s * 0.46), iron], [new THREE.TorusGeometry(0.16, 0.025, 5, 12).rotateY(Math.PI / 2).translate(0, 5.52, s * 0.3), iron]);
    metal.push([new THREE.ConeGeometry(0.27, 0.26, 6).translate(0, 5.2, s * 0.92), iron], [ball(0.05, 0, 5.36, s * 0.92), 0xb58a3c], [rod(0.17, 0.12, 0, 4.58, s * 0.92, 0.1, 6), iron], [new THREE.ConeGeometry(0.06, 0.16, 6).rotateX(Math.PI).translate(0, 4.47, s * 0.92), 0xb58a3c]);
    glassGeo.push([rod(0.21, 0.15, 0, 4.86, s * 0.92, 0.46, 6), 0xffffff]);
  }
  const lampMat = plain(0xffefc9, { emissive: 0xffc56a, emissiveIntensity: 0, roughness: 0.3 });
  cityMats.push([lampMat, 2.4]);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s3 = new THREE.Vector3(), c = new THREE.Color();
  const set = (o, i, x, y, z, r = 0, k = 1, ky = k) => o.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromAxisAngle(up, r), s3.set(k, ky, k)));
  const rows = (geo, material, list, opt) => {
    const o = quarter(instances(geo, material, list.length, { moving: false, ...opt }));
    list.forEach(([x, y, z, r = 0, k = 1], i) => set(o, i, x, y, z, r, k));
    live.add(o);
    return o;
  };
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const lampAt = lampXs.map((x) => [x, 0.1, LAMP.z]), inner = lampXs.map((x) => [x + 11, 0.14, 38.75]).filter(([x]) => x < 305 && clear(x, 4.5));
  rows(weld(metal), painted, [...lampAt, ...inner]);
  rows(weld(glassGeo), lampMat, [...lampAt, ...inner], { cast: false });
  const pool = new THREE.MeshBasicMaterial({ map: canvas(128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 2, 64, 64, 64);
    g.addColorStop(0, "rgba(255,196,110,.95)"), g.addColorStop(0.45, "rgba(255,178,88,.35)"), g.addColorStop(1, "rgba(255,170,80,0)"), (x.fillStyle = g), x.fillRect(0, 0, 128, 128);
  }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const halo = rows(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), pool, [...lampAt.map(([x, , z]) => [x, 0.2, z]), ...inner.map(([x, , z]) => [x, 0.22, z])], { cast: false, receive: false });

  // Feux tricolores : une tête face aux voitures, une petite face aux piétons.
  const lit = CROSSINGS.filter((o) => o.light), poles = lit.flatMap((o) => [[o.x - 3.9, 0.1, 49.25, -Math.PI / 2], [o.x + 3.9, 0.1, 39.02, Math.PI / 2]]);
  rows(weld([[rod(0.07, 0.09, 0, 1.6, 0, 3.2, 8), iron], [slab(0.42, 1.16, 0.3, 0.08, 0, 3.5, 0.02), 0x23292a], ...[3.86, 3.5, 3.14].map((y) => [new THREE.CylinderGeometry(0.15, 0.15, 0.16, 10, 1, true, Math.PI * 0.5, Math.PI).rotateX(Math.PI / 2).translate(0, y, 0.22), 0x1a1f20]), [slab(0.24, 0.5, 0.2, 0.05, 0.02, 2.36, 0.12), 0x23292a]]), painted, poles);
  const bulbs = instances(new THREE.CircleGeometry(0.115, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }), poles.length * 5, { cast: false, receive: false }), HUES = [[2.6, 0.12, 0.08], [2.5, 1.2, 0.1], [0.15, 2.2, 0.55]], OFF = [0.05, 0.05, 0.05];
  poles.forEach(([x, , z, r], i) => {
    for (let k = 0; k < 5; k++) {
      const y = k < 3 ? 3.96 - k * 0.36 : 2.56 - (k - 3) * 0.24, f = k < 3 ? 0.185 : 0.235, side = k < 3 ? 0 : 0.02;
      set(bulbs, i * 5 + k, x + Math.sin(r) * f + Math.cos(r) * side, y, z + Math.cos(r) * f - Math.sin(r) * side, r, k < 3 ? 1 : 0.62);
      bulbs.setColorAt(i * 5 + k, c.setRGB(...OFF));
    }
  });
  live.add(bulbs);

  yield;
  // Bacs fleuris entre les lampadaires, orangers côté ville, bancs face à la mer.
  const beds = lampXs.map((x) => x + 11).filter((x) => x < 300 && clear(x, 7) && STOPS.every((o) => Math.abs(o.x - x) > 9));
  rows(weld([[slab(8.4, 0.52, 0.95, 0.08, 0, 0.26, 0), 0xe9dec4], [block(8.1, 0.06, 0.72, 0, 0.51, 0), 0x5a4232]]), grain(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 0.8), beds.map((x) => [x, 0.1, 51.85]));
  const shrubs = [1, 2, 3].map((k) => patch(live, shrubShape(k, [[0xe05c94, 0xf0a0bf, 0xf9eef2], [0xf4efe6, 0xf7d9a8, 0xf2b84a], [0xd63f6e, 0xe9786a, 0xf6cfd0]][k - 1]), beds.flatMap((x, i) => [-3, -1, 1, 3].map((dx, j) => ({ x: x + dx, y: 0.6, z: 51.85, s: 0.86 + hash(i * 4 + j) * 0.24, r: hash(i + j * 7) * 6, k: (i + j) % 3 }))).filter((o) => o.k === k - 1)));
  for (const o of shrubs) o.place();
  const streetTrees = [1, 2].map((k) => patch(live, treeShape(k + 5), lampXs.filter((x, i) => i % 2 === k - 1 && clear(x, 5)).map((x) => ({ x, y: 0.1, z: 37.9, s: 0.56 + hash(x) * 0.1, r: hash(x + 3) * 6 }))));
  const potXs = lampXs.filter((x) => clear(x, 5)), pots = rows(weld([[new THREE.CylinderGeometry(0.72, 0.78, 0.22, 20).translate(0, 0.1, 0), 0xe9dec4], [new THREE.CylinderGeometry(0.6, 0.6, 0.04, 20).translate(0, 0.21, 0), 0x5a4232]]), cream, potXs.map((x) => [x, 0.14, 37.9]), { cast: false });
  const planks = [];
  for (const z of [-0.2, 0, 0.2]) planks.push([slab(2.2, 0.06, 0.17, 0.02, 0, 0.46, z), 0xa87a4e]);
  for (const y of [0.68, 0.88]) planks.push([slab(2.2, 0.16, 0.05, 0.02, 0, y, -0.34), 0xa87a4e]);
  for (const x of [-0.92, 0.92]) planks.push([slab(0.07, 0.44, 0.5, 0.02, x, 0.23, 0), iron], [slab(0.07, 0.6, 0.06, 0.02, x, 0.7, -0.38), iron]);
  const benches = lampXs.filter((x) => Math.abs(x) > 14 && kiosks.every((k) => Math.abs(k - x) > 5)).map((x) => [x + 1.5, 0.11, 59.2]);
  for (const a of [0.35, Math.PI - 0.35, -0.75, Math.PI + 0.75]) benches.push([F.x + Math.cos(a) * 6.6, F.y, F.z + Math.sin(a) * 6.6, -a - Math.PI / 2]);
  rows(weld(planks), painted, benches);
  // Abribus.
  const shelter = [[slab(4.6, 0.12, 1.7, 0.05, 0, 2.55, 0), iron], [slab(3.4, 0.07, 0.42, 0.02, 0, 0.5, -0.35), 0xa87a4e], [rod(0.04, 0.04, 2.9, 1.4, 0.7, 2.8), iron], [slab(0.7, 0.7, 0.06, 0.12, 2.9, 2.6, 0.7), 0x2f6b4e]];
  for (const x of [-2.1, 2.1]) for (const z of [-0.7, 0.62]) shelter.push([rod(0.045, 0.045, x, 1.25, z, 2.5), iron]);
  for (const x of [-1.4, 1.4]) shelter.push([block(0.08, 0.5, 0.36, x, 0.25, -0.35), iron]);
  const busAt = STOPS.map((o) => (o.dir > 0 ? [o.x, 0.11, 52.3, Math.PI] : [o.x, 0.14, 38, 0]));
  rows(weld(shelter), painted, busAt);
  rows(block(4.2, 1.9, 0.04, 0, 1.4, -0.72), plain(0xcfe6e4, { transparent: true, opacity: 0.32, roughness: 0.05 }), busAt, { cast: false });

  yield;
  // Kiosques : comptoir en bois, auvent rayé, lumière sous le toit ; tables et parasols autour.
  const stripe = (n, a, b, make) => Array.from({ length: n }, (_, i) => [make(i), i % 2 ? a : b]);
  const wedge = (r0, r1, y0, y1, i, n, sag = 0) => {
    const g = new THREE.BufferGeometry(), v = [], S = 3, A = (k) => ((i + k / S) / n) * Math.PI * 2;
    for (let k = 0; k < S; k++) {
      const drop = (j) => sag * Math.sin((j / S) * Math.PI), o = (r, y, j) => [Math.cos(A(j)) * r, y, Math.sin(A(j)) * r];
      v.push(...o(r0, y0, k), ...o(r1, y1 - drop(k), k + 1), ...o(r1, y1 - drop(k), k), ...o(r0, y0, k), ...o(r0, y0, k + 1), ...o(r1, y1 - drop(k + 1), k + 1));
      v.push(...o(r1, y1 - drop(k), k), ...o(r1, y1 - drop(k + 1), k + 1), ...o(r1, y1 - 0.22 - drop(k) * 2, k), ...o(r1, y1 - drop(k + 1), k + 1), ...o(r1, y1 - 0.22 - drop(k + 1) * 2, k + 1), ...o(r1, y1 - 0.22 - drop(k) * 2, k));
    }
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return g;
  };
  const fabric = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }), shape8 = (r, h, y) => new THREE.CylinderGeometry(r, r, h, 8).rotateY(Math.PI / 8).translate(0, y, 0);
  const shop = kiosks.map((x) => [x, 0.11, 58.1]);
  rows(weld([[shape8(1.72, 1.05, 0.52), 0x8f6540], [shape8(1.9, 0.09, 1.08), 0xeee2c8], ...Array.from({ length: 8 }, (_, i) => [rod(0.055, 0.055, Math.cos((i * Math.PI) / 4) * 1.6, 1.7, Math.sin((i * Math.PI) / 4) * 1.6, 1.3, 6), 0xeee2c8]), [shape8(0.7, 1.2, 1.5), 0x6d4a30], ...Array.from({ length: 9 }, (_, i) => [ball(0.11, -1 + (i % 5) * 0.2, 1.2 + (i > 4 ? 0.16 : 0), 1.28 - (i > 4 ? 0.05 : 0), 1, 1, 1, 8), 0xf08a1c]), [ball(0.1, 0, 3.25, 0), 0xd2a24a]]), painted, shop);
  const awning = (a, b) => weld([...stripe(16, a, b, (i) => wedge(0.05, 2.5, 3.2, 2.35, i, 16, 0.05))]);
  [[0x2f6b4e, 0xf5ecd7], [0xb5523a, 0xf5ecd7]].forEach(([a, b], k) => rows(awning(a, b), fabric, shop.filter((_, i) => i % 2 === k)));
  const glow = plain(0xfff0cc, { emissive: 0xffc36b, emissiveIntensity: 0 });
  cityMats.push([glow, 1.8]);
  rows(shape8(1.35, 0.1, 2.3), glow, shop, { cast: false });
  const terrace = kiosks.flatMap((x) => [[x - 3.6, 0.11, 58.4], [x + 3.6, 0.11, 58.4]]);
  const chair = (a) => [[slab(0.42, 0.05, 0.42, 0.02, 0, 0.46, 0), 0x3f7a5c], [slab(0.42, 0.42, 0.04, 0.02, 0, 0.72, 0.2), 0x3f7a5c], ...[[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]].map(([x, z]) => [rod(0.018, 0.018, x, 0.23, z, 0.46, 5), iron])].map(([g, k]) => [g.translate(0, 0, 0.82).rotateY(a), k]);
  rows(weld([[new THREE.CylinderGeometry(0.5, 0.5, 0.05, 20).translate(0, 0.74, 0), 0xf1e8d4], [rod(0.04, 0.04, 0, 0.37, 0, 0.74, 6), iron], [new THREE.CylinderGeometry(0.28, 0.3, 0.05, 14).translate(0, 0.03, 0), iron], ...chair(0.5), ...chair(2.6), ...chair(4.7), [rod(0.05, 0.05, 0.1, 0.84, 0.05, 0.14, 8), 0xe8a13a], [rod(0.05, 0.05, -0.14, 0.84, -0.06, 0.14, 8), 0xe8a13a]]), painted, terrace);
  // Parasols de plage, transats et serviettes.
  const canopyGeo = (a, b) => weld([...stripe(12, a, b, (i) => wedge(0.03, 1.55, 2.62, 2.1, i, 12, 0.05)), [rod(0.03, 0.03, 0, 1.2, 0, 2.6, 6), 0xf4ecda], [ball(0.05, 0, 2.66, 0), 0xf4ecda]]);
  const sands = Array.from({ length: 34 }, (_, i) => ({ x: -262 + i * 16 + hash(i) * 5, z: 66.5 + (i % 3) * 3.1 + hash(i + 9), r: hash(i * 3) * 6 })).filter((o) => Math.hypot(o.x - F.x, o.z - F.z) > F.r + 4 && (Math.abs(o.x - PITCH.x) > PITCH.w / 2 + 3.5 || Math.abs(o.z - PITCH.z) > PITCH.d / 2 + 2.5) && [-150, -70, 70, 150].every((n) => Math.abs(n - o.x) > 7));
  [[0xc4553f, 0xf7efdc], [0x2f7f8f, 0xf7efdc], [0xe2a33c, 0xf7efdc], [0x3d7c58, 0xf7efdc]].forEach(([a, b], k) => rows(canopyGeo(a, b), fabric, sands.filter((_, i) => i % 4 === k).map((o) => [o.x, beachAt(o.x, o.z), o.z, o.r])));
  rows(weld([[slab(0.62, 0.05, 1.25, 0.02, 0, 0.34, -0.28), 0xf4ecda], [slab(0.62, 0.05, 0.8, 0.02).rotateX(0.75).translate(0, 0.6, 0.6), 0xf4ecda], ...[-0.27, 0.27].flatMap((x) => [[slab(0.05, 0.05, 1.9, 0.01, x, 0.29, 0), 0x9b7046], [rod(0.022, 0.022, x, 0.15, -0.7, 0.3, 5), 0x9b7046], [rod(0.022, 0.022, x, 0.15, 0.35, 0.3, 5), 0x9b7046]])]), painted, sands.flatMap((o) => [-1, 1].map((k) => [o.x + k * 1.15, beachAt(o.x, o.z) + 0.02, o.z + 0.7, Math.PI + k * 0.12])));

  let shown = "";
  const tint = new THREE.Color();
  return {
    still,
    live,
    /** Arbres de l'avenue : ils suivent les saisons. */
    trees: streetTrees,
    setWorld(name) {
      floor.map = (maps[name] ??= Object.assign(PAVING[name](), { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping }));
      rose.map = (maps[`${name}-place`] ??= ROSETTE[name]());
      floor.needsUpdate = rose.needsUpdate = true;
      paving.color.setHex(name === "islam" ? 0xc3a67c : 0xaaa498), curb.color.setHex(name === "islam" ? 0xd9c8a4 : 0xc4beb2);
    },
    /** Pas d'arbres de rue devant nos bâtiments. */
    setMasks(rects) {
      const open = (x) => !rects.some((r) => x > r.x0 - 3 && x < r.x1 + 3);
      for (const o of streetTrees) o.place(({ x }) => open(x));
      potXs.forEach((x, i) => set(pots, i, x, open(x) ? 0.14 : -9, 37.9));
      pots.instanceMatrix.needsUpdate = true;
    },
    setNight(k) {
      pool.opacity = k * 0.5;
      halo.visible = k > 0.02;
      water.emissive.setHex(0x2f8f96), (water.emissiveIntensity = k * 0.35);
    },
    canWalk: (x, z) => Math.hypot(x - F.x, z - F.z) > 3.5,
    /** Hauteur du sol sur la place, sinon null. */
    groundAt: (x, z) => (Math.hypot(x - F.x, z - F.z) < F.r ? F.y : z > 51 && z < 60 ? 0.11 : z > 49.1 && z <= 51 ? 0.14 : z > 34.8 && z < 39.3 ? 0.15 : null),
    tick(t, near) {
      let sig = "";
      lit.forEach((o, i) => {
        const s = lightAt(o, t), on = { stop: 0, amber: 1, go: 2 }[s.cars];
        const blink = s.walk && s.left < 3 && Math.floor(t * 2.5) % 2;
        sig += `${on}${s.walk}${blink}`;
        for (const k of [i * 2, i * 2 + 1]) for (let b = 0; b < 5; b++) bulbs.setColorAt(k * 5 + b, tint.setRGB(...((b < 3 ? b === on : b === 3 ? !s.walk : s.walk && !blink) ? HUES[b < 3 ? b : b === 3 ? 0 : 2] : OFF)));
      });
      if (sig !== shown) (shown = sig), (bulbs.instanceColor.needsUpdate = true);
      if (!(drops.visible = near)) return;
      for (let j = 0; j < JETS; j++) for (let k = 0; k < EACH; k++) {
        const a = (j / JETS) * Math.PI * 2, u = (k / EACH + t * 0.95 + j * 0.13) % 1, high = j % 2, r0 = high ? 0.1 : 1.1, r1 = high ? 0.92 : 2.1, y = high ? 2.5 + 2.3 * u - 3.1 * u * u : 1.72 + 0.7 * u - 1.92 * u * u, r = r0 + (r1 - r0) * u, w = 1 - u * 0.25;
        set(drops, j * EACH + k, F.x + Math.cos(a) * r, y0 + y, F.z + Math.sin(a) * r, 0, w, w * 2.1);
      }
      drops.instanceMatrix.needsUpdate = true;
    },
  };
}
