// La caravane (mode muslim) : cinq dromadaires et deux chevaux chargés, menés à pied, qui traversent
// la médina, s'arrêtent boire au puits du pré et repartent. Le trajet et l'horaire sont dans lots.js ;
// ici, les bêtes et leur allure. Elles regardent vers -z, comme les agents.
import * as THREE from "three";
import { animate, buildPerson } from "./avatar.js";
import { join } from "./batch.js";
import { march } from "./lots.js";
import { SOLE } from "./poses.js";

const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, r > 0.3 ? 12 : 8, r > 0.3 ? 9 : 6).scale(sx, sy, sz).translate(x, y, z);
/** Tronçon de cou ou de queue, entre deux points. */
const limb = (a, b, ra, rb) => {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
  return new THREE.CylinderGeometry(rb, ra, d.length(), 10).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).translate(...A.add(B).multiplyScalar(0.5).toArray());
};
const HIDE = 0xffffff, DARK = 0x4a3323, EYE = 0x17110c;

const camelBody = () => join([
  [ball(0.62, 0, 1.72, 0.02, 0.78, 0.86, 1.62), HIDE], [ball(0.46, 0, 2.2, 0.08, 0.86, 1.15, 1.08), HIDE], [ball(0.42, 0, 1.68, -0.8, 0.9, 1.05, 0.95), HIDE], [ball(0.42, 0, 1.76, 0.78, 0.92, 1, 0.9), HIDE],
  [limb([0, 1.85, 1.1], [0, 1.2, 1.22], 0.05, 0.035), HIDE], [ball(0.08, 0, 1.15, 1.22, 0.8, 1.6, 0.8), DARK],
]);
/** Cou en col de cygne et tête, articulés à la base du cou. */
const camelNeck = () => join([
  [limb([0, 0, 0.12], [0, -0.1, -0.42], 0.3, 0.2), HIDE], [ball(0.2, 0, -0.1, -0.42), HIDE], [limb([0, -0.1, -0.42], [0, 0.5, -0.82], 0.2, 0.15), HIDE], [limb([0, 0.45, -0.8], [0, 0.98, -0.9], 0.155, 0.14), HIDE],
  [ball(0.2, 0, 1.04, -1.0, 0.86, 0.92, 1.15), HIDE], [ball(0.145, 0, 0.96, -1.27, 0.88, 0.82, 1.3), HIDE], [ball(0.05, 0, 0.9, -1.42, 1.5, 0.5, 0.7), DARK],
  [ball(0.06, -0.15, 1.2, -0.88, 0.6, 1.2, 0.5), HIDE], [ball(0.06, 0.15, 1.2, -0.88, 0.6, 1.2, 0.5), HIDE], [ball(0.035, -0.155, 1.09, -1.1), EYE], [ball(0.035, 0.155, 1.09, -1.1), EYE], [ball(0.13, 0, 1.2, -0.94, 0.9, 0.5, 0.9), DARK],
  [new THREE.TorusGeometry(0.15, 0.016, 5, 14).rotateX(0.2).translate(0, 0.98, -1.2), 0xb0382a], [limb([0, -0.05, -0.38], [0, -0.32, -0.4], 0.03, 0.02), 0xb0382a], [ball(0.06, 0, -0.36, -0.4), 0xe0b23c],
]);
const legGeo = () => join([[limb([0, 0.04, 0], [0, -0.66, 0.02], 0.15, 0.085), HIDE], [ball(0.1, 0, -0.66, 0.0, 1, 1.05, 1.05), HIDE], [limb([0, -0.66, 0.02], [0, -1.26, 0], 0.075, 0.06), HIDE], [ball(0.12, 0, -1.29, -0.03, 1, 0.5, 1.25), DARK]]);
/** Couverture rayée, selle et sacoches à pompons. */
const camelPack = (() => {
  const cloth = (r, len, z, c) => [new THREE.CylinderGeometry(r, r, len, 18, 1, true, -Math.PI * 0.58, Math.PI * 1.16).rotateX(Math.PI / 2).scale(0.82, 1.12, 1).translate(0, 1.78, z), c];
  const side = (x) => [
    [ball(0.34, x * 0.62, 1.55, 0.05, 0.62, 1.05, 1.15), 0xffffff], [ball(0.348, x * 0.62, 1.63, 0.05, 0.62, 0.13, 1.15), 0xe9d9ae], [ball(0.345, x * 0.62, 1.47, 0.05, 0.62, 0.08, 1.15), 0x2f6b4e],
    ...[-0.28, 0, 0.28].map((z) => [ball(0.045, x * 0.66, 1.17, 0.05 + z, 1, 1.7, 1), 0xe0b23c]),
  ];
  return () => join([cloth(0.585, 1.25, 0.05, 0xffffff), cloth(0.592, 0.12, -0.45, 0xe9d9ae), cloth(0.592, 0.12, 0.55, 0xe9d9ae), cloth(0.594, 0.07, -0.3, 0x2f6b4e), cloth(0.594, 0.07, 0.4, 0x2f6b4e), ...side(-1), ...side(1),
    [ball(0.3, 0, 2.62, 0.08, 1.1, 0.55, 1.25), 0x8a5f3a], [ball(0.26, 0, 2.78, 0.08, 1, 0.55, 1.1), 0xe9d9ae]]);
})();

const horseBody = () => join([
  [ball(0.52, 0, 1.42, 0, 0.78, 0.86, 1.62), HIDE], [ball(0.4, 0, 1.48, -0.62, 0.92, 1.05, 0.9), HIDE], [ball(0.44, 0, 1.5, 0.62, 0.92, 0.98, 0.9), HIDE],
  [limb([0, 1.68, 0.98], [0, 1.45, 1.22], 0.09, 0.09), DARK], [limb([0, 1.47, 1.2], [0, 0.75, 1.3], 0.1, 0.05), DARK],
]);
const horseNeck = () => join([
  [limb([0, -0.05, 0.1], [0, 0.72, -0.48], 0.29, 0.16), HIDE], [ball(0.175, 0, 0.78, -0.55, 0.85, 1, 1.05), HIDE], [limb([0, 0.78, -0.58], [0, 0.5, -0.98], 0.155, 0.1), HIDE], [ball(0.11, 0, 0.48, -1.0, 0.95, 0.9, 1), DARK],
  [ball(0.05, -0.08, 0.98, -0.5, 0.6, 1.7, 0.5), HIDE], [ball(0.05, 0.08, 0.98, -0.5, 0.6, 1.7, 0.5), HIDE], [ball(0.032, -0.14, 0.78, -0.68), EYE], [ball(0.032, 0.14, 0.78, -0.68), EYE],
  ...Array.from({ length: 6 }, (_, i) => [ball(0.1, 0, 0.98 - i * 0.16, -0.42 + i * 0.12, 0.5, 1.1, 1.1), DARK]), [ball(0.08, 0, 0.94, -0.64, 0.7, 0.8, 1), DARK],
  [new THREE.TorusGeometry(0.135, 0.014, 5, 14).rotateX(-0.6).translate(0, 0.6, -0.84), 0xb0382a],
]);
const horsePack = () => join([
  [new THREE.CylinderGeometry(0.475, 0.475, 0.78, 18, 1, true, -Math.PI * 0.55, Math.PI * 1.1).rotateX(Math.PI / 2).scale(0.87, 1.03, 1).translate(0, 1.44, 0.02), 0xffffff],
  [new THREE.CylinderGeometry(0.482, 0.482, 0.08, 18, 1, true, -Math.PI * 0.55, Math.PI * 1.1).rotateX(Math.PI / 2).scale(0.87, 1.03, 1).translate(0, 1.44, -0.32), 0xe0b23c], [ball(0.24, 0, 1.93, 0.02, 0.95, 0.42, 1.35), 0x7a3f22], [ball(0.1, 0, 2.03, -0.28, 1, 1.1, 0.6), 0x7a3f22],
]);

// Le convoi, de la tête à la queue : place derrière le meneur, en mètres.
const TEAM = [
  { man: 0, gap: 0 }, { camel: 0xd9b27c, cloth: 0x9a2f26, gap: 3.4 }, { camel: 0xc99a62, cloth: 0x2c5f86, gap: 8.4 }, { camel: 0xe6c999, cloth: 0xc07a28, gap: 13.4 }, { camel: 0xb98753, cloth: 0x7c2f2a, gap: 18.4 }, { camel: 0xdcbb8a, cloth: 0x2f6b4e, gap: 23.2, k: 0.74 },
  { man: 1, gap: 27 }, { horse: 0xf1ece2, cloth: 0x2f6b4e, gap: 30 }, { horse: 0x8a5230, cloth: 0x9a2f26, gap: 34.2 },
];
export const TRAIN = 38;
const BIG = 1.22; // même échelle que le berger et ses moutons
const DRINK = 2; // nombre de dromadaires qui arrivent jusqu'à l'abreuvoir

export function createCaravan() {
  const root = new THREE.Group(), camels = TEAM.filter((o) => o.camel), horses = TEAM.filter((o) => o.horse), beasts = [...camels, ...horses];
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
  const make = (geo, n) => {
    const o = new THREE.InstancedMesh(geo, paint, n);
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(o);
    return o;
  };
  const sets = { camel: { list: camels, body: make(camelBody(), camels.length), neck: make(camelNeck(), camels.length), pack: make(camelPack(), camels.length) }, horse: { list: horses, body: make(horseBody(), horses.length), neck: make(horseNeck(), horses.length), pack: make(horsePack(), horses.length) } };
  const legs = make(legGeo(), beasts.length * 4), c = new THREE.Color();
  for (const [kind, s] of Object.entries(sets)) s.list.forEach((o, i) => {
    s.body.setColorAt(i, c.setHex(o[kind]));
    s.neck.setColorAt(i, c);
    for (let n = 0; n < 4; n++) legs.setColorAt(beasts.indexOf(o) * 4 + n, c);
    s.pack.setColorAt(i, c.setHex(o.cloth));
  });
  const men = [["meneur", "Meneur de la caravane", "burnous"], ["palefrenier", "Palefrenier", "djellaba"]].map(([id, name, outfit]) => {
    const av = buildPerson({ id, name }, { wear: "barbe", outfit, hat: "turban" }), g = new THREE.Group();
    g.add(av.person, av.skin);
    g.scale.setScalar(BIG);
    root.add(g);
    return { av, g };
  });

  const m = new THREE.Matrix4(), body = new THREE.Matrix4(), part = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  const gone = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -60, 0);
  const place = (o, i, x, y, z, rx, ry = 0, rz = 0, k = 1) => o.setMatrixAt(i, m.multiplyMatrices(body, part.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), scl.setScalar(k))));
  let track = null, now = [];
  const lead = { x: 0, z: 0, a: 0 };

  function tick(t) {
    if (!track) return;
    const { d, gait } = march(t, track, TRAIN);
    now = [];
    TEAM.forEach((o) => {
      // En tête, le meneur s'arrête près du puits et les premiers dromadaires viennent boire.
      const at = d - o.gap, seen = at > 0 && at < track.length, p = track.at(at);
      const i = o.man ?? (o.camel ? camels.indexOf(o) : horses.indexOf(o));
      if (o.man !== undefined) {
        const { av, g } = men[i];
        g.visible = seen;
        g.position.set(p.x, SOLE * BIG, p.z);
        g.rotation.y = p.a + (gait < 0.5 ? (0.5 - gait) * 2.2 : 0);
        if (seen) animate(av, gait > 0.25 ? "walk" : "chat", t * (gait > 0.25 ? 0.72 : 1), 2.1 + i);
        if (!i) Object.assign(lead, p);
        return seen && now.push({ x: p.x, z: p.z, r: 1.6 });
      }
      const s = o.camel ? sets.camel : sets.horse, n = beasts.indexOf(o), k = BIG * (o.k ?? 1);
      if (!seen) {
        for (const im of [s.body, s.neck, s.pack]) im.setMatrixAt(i, gone);
        for (let l = 0; l < 4; l++) legs.setMatrixAt(n * 4 + l, gone);
        return;
      }
      now.push({ x: p.x, z: p.z, r: 2.3 });
      // Le pas suit la distance parcourue ; le dromadaire va l'amble : les deux pattes d'un côté ensemble.
      const step = (at * (o.camel ? 1.75 : 2.3)) / (o.k ?? 1) + n * 1.9, sway = Math.sin(step) * gait, idle = 1 - gait;
      const bob = Math.abs(Math.cos(step)) * 0.05 * gait + Math.sin(t * 1.1 + n) * 0.008;
      body.compose(pos.set(p.x, bob * k, p.z), q.setFromEuler(e.set(sway * 0.018, p.a, sway * (o.camel ? 0.045 : 0.018), "YXZ")), scl.setScalar(k));
      s.body.setMatrixAt(i, body);
      s.pack.setMatrixAt(i, body);
      const drink = o.camel && i < DRINK ? idle * (0.75 + 0.25 * Math.sin(t * 0.33 + i)) : 0, look = idle * Math.sin(t * 0.4 + n * 2) * 0.4 * (1 - drink);
      if (o.camel) place(s.neck, i, 0, 1.72, -1.0, -0.95 * drink + Math.sin(step * 2) * 0.05 * gait + Math.sin(t * 0.8 + n) * 0.03, look);
      else place(s.neck, i, 0, 1.62, -0.72, (-1.1 * Math.max(0, Math.sin(t * 0.21 + n * 2)) * idle) + Math.sin(step * 2) * 0.05 * gait, look);
      const hip = o.camel ? 1.38 : 1.16, size = o.camel ? 1 : 0.84;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], l) => {
        const phase = o.camel ? (sx > 0 ? 0 : Math.PI) + (sz > 0 ? 0.5 : 0) : (sx === sz ? 0 : Math.PI);
        place(legs, n * 4 + l, sx * (o.camel ? 0.29 : 0.24), hip, sz * (o.camel ? 0.76 : 0.6), Math.sin(step + phase) * 0.36 * gait, 0, 0, size);
      });
    });
    for (const s of Object.values(sets)) for (const im of [s.body, s.neck, s.pack]) im.instanceMatrix.needsUpdate = true;
    legs.instanceMatrix.needsUpdate = true;
  }
  return {
    root,
    tick,
    setTrack: (next) => (track = next),
    /** La tête du convoi, et la place de chacun ({ x, z, r }) : les moutons s'écartent. */
    lead,
    get beasts() {
      return now;
    },
    /** Où regarder pour voir le convoi, dans quelques secondes : milieu du train et cap. */
    ahead(t, s = 2) {
      const { d } = march(t + s, track, TRAIN);
      return track.at(Math.max(12, Math.min(track.length - 4, d - TRAIN * 0.3)));
    },
  };
}
/** Piste de sable tassé, le long du parcours. */
export function trackRibbon(track) {
  const n = Math.ceil(track.length / 3), pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const p = track.at((i / n) * track.length), w = 1.9 + Math.sin(i * 1.7) * 0.22;
    pos.push(p.x - Math.cos(p.a) * w, 0.045, p.z + Math.sin(p.a) * w, p.x + Math.cos(p.a) * w, 0.045, p.z - Math.sin(p.a) * w);
    uv.push(0, i, 1, i);
    if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
