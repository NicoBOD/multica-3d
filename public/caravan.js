// La caravane (mode muslim) : cinq dromadaires et deux chevaux chargés, menés à pied, qui traversent
// la médina, s'arrêtent boire au puits du pré et repartent. Le trajet et l'horaire sont dans lots.js ;
// ici, les bêtes et leur allure. Elles regardent vers -z, comme les agents.
import * as THREE from "three";
import { animate, buildPerson } from "./avatar.js";
import { createBeasts } from "./beasts.js";
import { march } from "./lots.js";
import { SOLE } from "./poses.js";
import { finish } from "./stages.js";

// Le convoi, de la tête à la queue : place derrière le meneur, en mètres.
const TEAM = [
  { man: 0, gap: 0 }, { camel: 0xd9b27c, cloth: 0x9a2f26, gap: 3.4 }, { camel: 0xc99a62, cloth: 0x2c5f86, gap: 8.4 }, { camel: 0xe6c999, cloth: 0xc07a28, gap: 13.4 }, { camel: 0xb98753, cloth: 0x7c2f2a, gap: 18.4 }, { camel: 0xdcbb8a, cloth: 0x2f6b4e, gap: 23.2, k: 0.74 },
  { man: 1, gap: 27 }, { horse: 0xf1ece2, cloth: 0x2f6b4e, gap: 30 }, { horse: 0x8a5230, cloth: 0x9a2f26, gap: 34.2 },
];
export const TRAIN = 38;
const BIG = 1.22; // même échelle que le berger et ses moutons
const REACH = 2.9; // de son milieu à son museau, cou tendu : le premier dromadaire s'arrête à cette distance de l'eau

/** Distance entre le point de halte et l'abreuvoir. */
const gapTo = ({ stop, trough, at }) => { const p = at(stop); return trough ? Math.hypot(p.x - trough[0], p.z - trough[1]) : REACH; };

export const createCaravan = () => finish(caravanSteps());
/** La même caravane, étape par étape (voir stages.js). */
export function* caravanSteps() {
  const root = new THREE.Group(), camels = TEAM.filter((o) => o.camel), horses = TEAM.filter((o) => o.horse), beasts = [...camels, ...horses];
  const herds = {};
  herds.camel = createBeasts(root, "camel", camels.length, { packs: { bat: camels.map((_, i) => i) } });
  yield;
  herds.horse = createBeasts(root, "horse", horses.length, { packs: { selle: horses.map((_, i) => i) } });
  camels.forEach((o, i) => herds.camel.setColor(i, o.camel, o.cloth)), horses.forEach((o, i) => herds.horse.setColor(i, o.horse, o.cloth));
  yield;
  const men = [["meneur", "Meneur de la caravane", "burnous"], ["palefrenier", "Palefrenier", "djellaba"]].map(([id, name, outfit]) => {
    const av = buildPerson({ id, name }, { wear: "barbe", outfit, hat: "turban" }), g = new THREE.Group();
    g.add(av.person, av.skin);
    g.scale.setScalar(BIG);
    root.add(g);
    return { av, g };
  });

  const place = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
  let track = null, now = [];
  const lead = { x: 0, z: 0, a: 0 };

  function tick(t) {
    if (!track) return;
    const { d, gait } = march(t, track, TRAIN);
    now = [];
    TEAM.forEach((o) => {
      // Le meneur dépasse le puits et se range ; le premier dromadaire vient boire.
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
      const herd = o.camel ? herds.camel : herds.horse, n = beasts.indexOf(o), k = BIG * (o.k ?? 1);
      if (!seen) return herd.hide(i);
      now.push({ x: p.x, z: p.z, r: 2.3 });
      // Le pas suit la distance parcourue ; le dromadaire va l'amble et balance son long cou.
      const cycle = at / (herd.stride * k) + n * 0.31, beat = cycle * Math.PI * 2, idle = 1 - gait, sway = Math.sin(beat) * gait;
      const first = o.camel && !i, drink = first ? idle * (0.8 + 0.2 * Math.sin(t * 0.33 + i)) : 0, graze = o.horse ? Math.max(0, Math.sin(t * 0.21 + n * 2)) * idle : 0, look = idle * Math.sin(t * 0.4 + n * 2) * 0.4 * (1 - drink);
      // À l'arrêt, il se tourne vers l'eau.
      const to = first && track.trough ? Math.atan2(p.x - track.trough[0], p.z - track.trough[1]) - p.a : 0, yaw = p.a + Math.atan2(Math.sin(to), Math.cos(to)) * idle;
      place.compose(pos.set(p.x, 0.02, p.z), q.setFromEuler(e.set(0, yaw, 0)), scl.setScalar(k));
      herd.draw(i, place, {
        cycle, go: gait, y: -0.03 * gait + Math.cos(beat * 2) * 0.018 * gait + Math.sin(t * 1.1 + n) * 0.006, pitch: Math.sin(beat * 2 + 0.6) * 0.014 * gait - drink * 0.03, roll: sway * (o.camel ? 0.05 : 0.02),
        neck: [(o.camel ? -1.02 * drink : -1.15 * graze) + Math.sin(beat * 2 + 1) * (o.camel ? 0.07 : 0.05) * gait + Math.sin(t * 0.8 + n) * 0.025, look], tail: [Math.sin(t * 0.9 + n) * 0.05, Math.sin(t * 1.9 + n * 2) * (0.1 + 0.14 * idle)],
      });
    });
    for (const herd of Object.values(herds)) herd.flush();
  }
  return {
    root,
    tick,
    /** La halte est donnée pour qui boit, pas pour le meneur qui marche devant. */
    setTrack: (next) => (track = next && { ...next, stop: next.stop + TEAM[1].gap - Math.max(0, REACH - gapTo(next)) }),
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
