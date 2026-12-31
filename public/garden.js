// Le jardin andalou (mode muslim) : une plate-bande par jour, où les tâches réussies poussent. Le
// décor fixe est fusionné par rio.js ; les plantes sont instanciées et ne bougent que pour pousser.
import * as THREE from "three";
import { BED, PLANTS, bedAt, daysIn, onPath, plantsOf } from "./beds.js";
import { join } from "./batch.js";
import { GOLD, at, box, fountain, gate, lanternPost, mat, mesh, zelligeBandMat } from "./muslim.js";
import { hash } from "./people.js";
import { foliage, hedgeShape, orangeShape, palmShape, plantOf, roseShape, single } from "./plants.js";

const W = 34, D = 50, TAU = Math.PI * 2;
/** Petite boule lisse : il y en a des milliers, donc peu de faces. */
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 7, 5).scale(sx, sy, sz).translate(x, y, z);
const GREEN = 0x4f8a45, DEEP = 0x3b6f3a;

/** Formes des plantes, à taille réelle, le pied à y = 0. bloom = partie teintée pour chaque plante. */
const SHAPES = {
  flower: {
    body: () => join([[new THREE.CylinderGeometry(0.025, 0.03, 0.46, 5).translate(0, 0.23, 0), GREEN], [ball(0.13, 0.1, 0.16, 0, 1, 0.3, 0.5), GREEN], [ball(0.13, -0.1, 0.23, 0, 1, 0.3, 0.5), DEEP]]),
    bloom: () => join([...Array.from({ length: 5 }, (_, i) => [ball(0.105, Math.cos((i * TAU) / 5) * 0.12, 0.49, Math.sin((i * TAU) / 5) * 0.12, 1, 0.6, 1), 0xffffff]), [ball(0.07, 0, 0.53, 0), 0xffe9a8]]),
  },
  rose: {
    leaves: () => roseShape(2),
    bloom: () => join(Array.from({ length: 11 }, (_, i) => {
      const a = i * 2.4, y = 0.26 + (i / 11) * 0.58, r = 0.45 * Math.sqrt(Math.max(0.05, 1 - ((y - 0.42) / 0.5) ** 2));
      return [[ball(0.085, Math.cos(a) * r, y, Math.sin(a) * r, 1, 0.85, 1), 0xffffff], [ball(0.045, Math.cos(a) * r * 1.02, y + 0.045, Math.sin(a) * r * 1.02), 0xd9c2c2]];
    }).flat()),
  },
  orange: { leaves: () => orangeShape(3) },
  palm: { leaves: () => scaled(palmShape(4), 0.4) },
};
/** La même plante, plus petite. */
function scaled(s, k) {
  const out = { kind: s.kind };
  for (const n of ["solid", "leaf", "bloom"]) if (s[n]) out[n] = s[n].clone().scale(k, k, k);
  return out;
}
const BLOOMS = { flower: [0xe8564a, 0xf6f1e4, 0xf2b632, 0xe88aa2, 0xf08c4a, 0xc9486b], rose: [0xc92f45, 0xf1b7c0, 0xf7eedd, 0xe2637d] };
/** Place de la k-ième plante de chaque sorte dans sa plate-bande : du centre vers les bords. */
const ROWS = { palm: [-1.35, 1.12], orange: [-0.35, 1.32], rose: [0.6, 1.3], flower: [1.42, 0.58] };
function spotOf(kind, k, day) {
  const [z, step] = ROWS[kind], max = PLANTS.find((p) => p.kind === kind).max, side = k % 2 ? 1 : -1, off = max % 2 ? Math.ceil(k / 2) * side : (Math.floor(k / 2) + 0.5) * side;
  const h = hash(day * 31 + k * 7 + z);
  return { x: off * step + (h - 0.5) * 0.12, z: z + (hash(day * 13 + k) - 0.5) * 0.22, rot: h * TAU, size: 0.92 + hash(day + k * 5) * 0.18 };
}

const paving = () => {
  const c = document.createElement("canvas"), x = c.getContext("2d");
  c.width = c.height = 256;
  x.fillStyle = "#d9c49a", x.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) for (let k = 0; k < 8; k++) (x.fillStyle = ["#e6d6b2", "#e0cda4", "#ead9b6", "#dcc79c"][(r * 3 + k * 5) % 4]), x.fillRect(k * 32 + 1, r * 32 + 1, 30, 30);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) (x.fillStyle = (r + k) % 2 ? "#2f6b4e" : "#b0653a"), x.save(), x.translate(k * 64 + 32, r * 64 + 32), x.rotate(Math.PI / 4), x.fillRect(-6, -6, 12, 12), x.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace, t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping, t.repeat.set(W / 4, D / 4);
  return t;
};

export function createGardenScene() {
  const root = new THREE.Group(), still = new THREE.Group();
  root.add(still);
  const stone = mat(0xf0e6d0, { roughness: 0.6 }), water = mat(0x4fb8d8, { roughness: 0.08, metalness: 0.2 });
  still.add(at(box(W, 0.08, D, mat(0xffffff, { roughness: 0.9, map: paving() }), false), 0, 0.03, 0));
  // Rigoles, du bassin vers les quatre entrées.
  for (const [w, d, x, z] of [[0.6, 20.4, 0, 13.2], [0.6, 20.4, 0, -13.2], [13, 0.6, 9.2, 0], [13, 0.6, -9.2, 0]]) still.add(at(box(w + 0.34, 0.05, d + 0.34, stone, false), x, 0.085, z), at(box(w, 0.02, d, water, false), x, 0.115, z));
  // Haie, avec quatre passages, et cyprès.
  for (const s of [-1, 1]) {
    for (const k of [-1, 1]) {
      still.add(at(plantOf(hedgeShape(0.9, 1.05, D / 2 - 2.4, k + s * 2 + 4)), s * 16.3, 0.03, k * (D / 4 + 0.9)), at(plantOf(hedgeShape(W / 2 - 2.6, 1.05, 0.9, k + s * 2 + 9)), k * (W / 4 + 0.9), 0.03, s * 24.4));
      still.add(at(lanternPost(k > 0 ? 0 : 1), s * 1.9, 0.07, k * 2.9 + s * 0.2));
      for (const z of [2.3, 9, 16.4, 23.6]) {
        const tree = single("cypress", 1 + (Math.round(z) % 3));
        tree.rotation.y = hash(z * s + k) * TAU, tree.scale.y = 0.92 + hash(z + s) * 0.24;
        still.add(at(tree, s * 16.3, 0.05, k * z));
      }
    }
    still.add(at(gate(2.6, 3.1), 0, 0.05, s * 24.4));
  }
  // Bordures des plates-bandes, en zellige.
  const tiles = zelligeBandMat();
  for (let day = 1; day <= 32; day++) {
    const b = bedAt(day), w = BED.w, d = BED.d;
    for (const s of [-1, 1]) still.add(at(box(w, 0.3, 0.12, tiles), b.x, 0.2, b.z + s * (d / 2 - 0.06)), at(box(0.12, 0.3, d, tiles), b.x + s * (w / 2 - 0.06), 0.2, b.z));
  }
  // La place du 32e jour : un banc à l'ombre.
  const rest = bedAt(32);
  still.add(at(box(2.6, 0.12, 0.8, mat(0x8a5f3a)), rest.x, 0.78, rest.z), at(box(0.2, 0.45, 0.7, stone), rest.x - 1, 0.5, rest.z), at(box(0.2, 0.45, 0.7, stone), rest.x + 1, 0.5, rest.z));
  const pool = fountain();
  pool.scale.setScalar(1.4);
  pool.position.y = 0.07;
  root.add(pool);

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), scl = new THREE.Vector3(), c = new THREE.Color();
  const inst = (geo, material, n, shadow = true) => {
    const o = new THREE.InstancedMesh(geo, material, n);
    o.castShadow = shadow, o.receiveShadow = true, o.frustumCulled = false;
    root.add(o);
    return o;
  };
  // Terre nue pour les jours à venir, herbe pour les autres.
  const ground = inst(new THREE.BoxGeometry(BED.w - 0.24, 0.24, BED.d - 0.24), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), 32, false);
  for (let i = 0; i < 32; i++) ground.setMatrixAt(i, m.makeTranslation(bedAt(i + 1).x, 0.19, bedAt(i + 1).z));
  // Plantes : chaque place existe d'avance, mais seules celles qui vivent sont dessinées (voir plant).
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), kinds = {}, plants = [];
  for (const { kind, max } of PLANTS) {
    const s = SHAPES[kind], n = max * 31, green = s.leaves?.();
    const set = (kinds[kind] = { body: green ? inst(green.leaf, foliage(green.kind), n) : inst(s.body(), paint, n, false), trunk: green?.solid ? inst(green.solid, paint, n) : null, bloom: s.bloom ? inst(s.bloom(), paint, n, false) : null, dirty: true });
    for (let day = 1; day <= 31; day++) for (let k = 0; k < max; k++) {
      const i = (day - 1) * max + k, b = bedAt(day), p = spotOf(kind, k, day);
      const tone = set.bloom ? BLOOMS[kind][Math.floor(hash(day * 3.7 + (kind === "rose" ? k : 0)) * 97 + (kind === "flower" ? k % 2 : 0)) % BLOOMS[kind].length] : 0;
      plants.push({ set, i: -1, day, k, kind, tone, leaf: 0.9 + hash(i * 1.3) * 0.16, x: b.x + p.x, z: b.z + p.z, rot: p.rot, size: p.size, now: 0, want: 0, wait: 0 });
    }
  }
  // Numéros des jours : une plaque de faïence inclinée au bord de chaque plate-bande, une seule texture.
  const CW = 160, CH = 100, atlas = document.createElement("canvas"), x = atlas.getContext("2d");
  atlas.width = CW * 8, atlas.height = CH * 4;
  const tex = new THREE.CanvasTexture(atlas);
  tex.colorSpace = THREE.SRGBColorSpace, tex.anisotropy = 8;
  const uv = [], xyz = [], idx = [];
  for (let day = 1; day <= 31; day++) {
    const b = bedAt(day), i = day - 1, u = (i % 8) / 8, v = 1 - Math.floor(i / 8) / 4, z = b.z + BED.d / 2 + 0.02, n = xyz.length / 3;
    xyz.push(b.x - 0.7, 0.1, z + 0.5, b.x + 0.7, 0.1, z + 0.5, b.x + 0.7, 0.72, z - 0.12, b.x - 0.7, 0.72, z - 0.12);
    uv.push(u, v - 1 / 4, u + 1 / 8, v - 1 / 4, u + 1 / 8, v, u, v);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const plates = new THREE.BufferGeometry();
  plates.setAttribute("position", new THREE.Float32BufferAttribute(xyz, 3)).setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)).setIndex(idx);
  plates.computeVertexNormals();
  const signs = new THREE.Mesh(plates, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, alphaTest: 0.5 }));
  root.add(signs);
  // Le jour en cours : un cadre doré.
  const frame = new THREE.Group();
  for (const s of [-1, 1]) frame.add(at(box(BED.w + 0.3, 0.12, 0.16, GOLD()), 0, 0.38, s * (BED.d / 2 + 0.02)), at(box(0.16, 0.12, BED.d + 0.3, GOLD()), s * (BED.w / 2 + 0.02), 0.38, 0));
  root.add(frame);

  let shown = null, busy = true, last = null;
  function draw(p) {
    if (p.i < 0) return;
    const k = p.now, pop = k <= 0 ? 0 : 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2; // dépasse un peu, puis se pose
    m.compose(pos.set(p.x, 0.3, p.z), q.setFromAxisAngle(up, p.rot), scl.setScalar(Math.max(1e-4, pop * p.size)));
    p.set.body.setMatrixAt(p.i, m);
    p.set.trunk?.setMatrixAt(p.i, m), p.set.bloom?.setMatrixAt(p.i, m);
    p.set.dirty = true;
  }
  /** Donne un rang aux plantes vivantes ou en train de pousser ; les autres ne coûtent rien. */
  function plant() {
    const n = {};
    for (const p of plants) {
      p.i = p.want || p.now ? (n[p.kind] = (n[p.kind] ?? 0) + 1) - 1 : -1;
      if (p.i < 0) continue;
      p.set.body.setColorAt(p.i, c.setScalar(p.leaf));
      p.set.bloom?.setColorAt(p.i, c.setHex(p.tone));
      draw(p);
    }
    for (const [kind, s] of Object.entries(kinds)) for (const o of [s.body, s.trunk, s.bloom]) {
      if (!o) continue;
      o.count = n[kind] ?? 0;
      o.visible = o.count > 0;
      if (o.instanceColor) o.instanceColor.needsUpdate = true;
    }
  }
  plant();

  /** data = { month, today, days } : ce qui a changé pousse ou se fane ; un autre mois repart de la terre nue. */
  function set(data) {
    const { month, today, days } = data, count = daysIn(month), now = today.startsWith(month) ? Number(today.slice(8)) : month < today ? 32 : 0;
    const sig = JSON.stringify([month, now, days]);
    if (sig === shown?.sig) return;
    const fresh = shown?.month !== month;
    for (const p of plants) {
      p.want = p.k < plantsOf(p.day <= count ? days[p.day] : 0)[p.kind] ? 1 : 0;
      if (fresh) p.now = 0;
      p.wait = fresh ? 0.25 + p.day * 0.05 + p.k * 0.03 : 0;
    }
    plant();
    for (let i = 0; i < 32; i++) ground.setColorAt(i, c.setHex(i >= count ? 0xcdbb8c : i + 1 > now ? 0x8d6a45 : 0x86a85c));
    ground.instanceColor.needsUpdate = true;
    frame.visible = now >= 1 && now <= count;
    if (frame.visible) frame.position.set(bedAt(now).x, 0, bedAt(now).z);
    x.clearRect(0, 0, atlas.width, atlas.height);
    x.textAlign = "center", x.textBaseline = "middle";
    for (let day = 1; day <= count; day++) {
      const X = ((day - 1) % 8) * CW, Y = Math.floor((day - 1) / 8) * CH, on = day === now;
      x.fillStyle = on ? "#1d4d39" : "#fbf5e6", x.fillRect(X + 3, Y + 3, CW - 6, CH - 6);
      x.strokeStyle = on ? "#e0b765" : "#2f6b4e", x.lineWidth = 6, x.strokeRect(X + 8, Y + 8, CW - 16, CH - 16);
      x.fillStyle = on ? "#f6ead0" : day > now ? "#8d7f63" : "#1d4d39", x.font = "700 62px 'Noto Sans', system-ui, sans-serif", x.fillText(String(day), X + CW / 2, Y + CH / 2 + 4);
    }
    tex.needsUpdate = true;
    shown = { sig, month };
    busy = true;
  }
  return {
    root,
    still,
    set,
    free: onPath,
    /** Vrai tant qu'une plante pousse ou se retire. */
    get growing() {
      return busy;
    },
    /** now : les plantes prennent leur taille d'un coup. */
    tick(t, now = false) {
      const dt = last === null ? 0 : Math.min(0.1, Math.max(0, t - last));
      last = t;
      pool.userData.tick(t);
      if (!busy) return;
      busy = false;
      for (const p of plants) {
        if (p.now === p.want) continue;
        busy = true;
        if ((p.wait -= dt) > 0 && !now) continue;
        p.now = now ? p.want : p.want ? Math.min(1, p.now + dt / 1.1) : Math.max(0, p.now - dt / 0.5);
        draw(p);
      }
      for (const s of Object.values(kinds)) if (s.dirty) {
        for (const o of [s.body, s.trunk, s.bloom]) if (o) o.instanceMatrix.needsUpdate = true;
        s.dirty = false;
      }
    },
  };
}
