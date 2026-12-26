// La prière du vendredi (et de l'Aïd) sur l'esplanade de la grande mosquée : tapis, minbar, places
// des agents, et des fidèles de la ville qui complètent les rangs.
// Repère local de la mosquée : la salle est au fond (-z), l'entrée devant (+z), le sol à y = 1,8.
import * as THREE from "three";
import { createPeople, hash } from "./people.js";
import { SOLE, actPose, newPose, walkPose } from "./poses.js";
import { GOLD, at, box, crescent, lazy, mat, mesh, prayerRug, qiblaWall } from "./muslim.js";

const FLOOR = 1.8;
const DX = 1.3, ROW = 2.35, FIRST = 4.4, PER = 24, ROWS = 3, MEN_ROWS = 2;
const AISLE = (PER / 2) * DX + 1.6;
const GATE = [0, FLOOR, 43];
const MINBAR = { x: 3.6, z: -1.5, h: 2.1 };

/** Minbar : l'escalier monte vers la qibla, l'imam s'y tient face à l'assemblée. */
function minbar() {
  const g = new THREE.Group(), wood = mat(0x7a4a26, { roughness: 0.55 }), dark = mat(0x5c3519, { roughness: 0.6 }), green = mat(0x2c6249, { roughness: 0.4 });
  const steps = 7, rise = MINBAR.h / steps, run = 0.42;
  for (let i = 0; i < steps; i++) g.add(at(box(1.1, rise * (i + 1), run, i % 2 ? wood : dark), 0, (rise * (i + 1)) / 2, (steps - i) * run + 0.4));
  g.add(at(box(1.1, MINBAR.h, 1.15, wood), 0, MINBAR.h / 2, 0));
  for (const x of [-0.56, 0.56]) {
    const rail = at(box(0.07, 0.09, Math.hypot(steps * run, MINBAR.h) + 0.2, GOLD()), x, MINBAR.h / 2 + 0.95, (steps * run) / 2 + 0.45);
    rail.rotation.x = Math.atan2(MINBAR.h, steps * run);
    g.add(rail);
    for (const z of [-0.5, 0.5]) g.add(at(box(0.09, 2.7, 0.09, dark), x, MINBAR.h + 1.35, z));
    g.add(at(box(0.05, 0.75, 1, wood), x, MINBAR.h + 0.38, 0));
    g.add(at(box(0.12, 2.3, 0.12, dark), x, 1.15, steps * run + 0.75));
  }
  g.add(at(box(1.3, 0.14, 0.2, GOLD()), 0, 2.34, steps * run + 0.75), at(crescent(0.16), 0, 2.62, steps * run + 0.75));
  g.add(at(box(1.35, 0.12, 1.3, GOLD()), 0, MINBAR.h + 2.7, 0), at(mesh(new THREE.ConeGeometry(0.85, 1.05, 8), green), 0, MINBAR.h + 3.28, 0), at(crescent(0.2), 0, MINBAR.h + 4.05, 0));
  return g;
}

export function createJumua() {
  const root = new THREE.Group();
  // Le mihrab et le minbar de l'esplanade ne sortent que pour la prière : le reste du temps, on voit la galerie.
  const outdoor = new THREE.Group();
  outdoor.add(at(qiblaWall(13, { minbar: false }), 0, FLOOR, -2.75), at(minbar(), MINBAR.x, FLOOR, MINBAR.z));
  outdoor.visible = false;
  root.add(outdoor);

  // Places : l'imam, puis trois rangs ; les femmes prient au dernier.
  const spots = [];
  const entry = (x, z) => {
    const s = x < 0 ? -1 : 1;
    return [GATE, [s * 3, FLOOR, 30], [s * 10, FLOOR, 22], [s * AISLE, FLOOR, 12], [s * AISLE, FLOOR, z + 1.15], [x, FLOOR, z + 1.15]];
  };
  spots.push({ x: 0, z: 1.7, row: -1, zone: "imam", lag: 0, entry: entry(-2, 1.4) });
  for (let r = 0; r < ROWS; r++) {
    const cols = Array.from({ length: PER }, (_, c) => c - (PER - 1) / 2).sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
    for (const c of cols) spots.push({ x: c * DX, z: FIRST + r * ROW, row: r, zone: r < MEN_ROWS ? "barbe" : "hijab", lag: 0.45 + r * 0.12 + hash(c * 7 + r) * 0.35, entry: entry(c * DX, FIRST + r * ROW) });
  }

  // Tapis, tous d'un seul bloc.
  const model = prayerRug(), rugs = new THREE.InstancedMesh(model.geometry, model.material, spots.length), m = new THREE.Matrix4();
  spots.forEach((s, i) => rugs.setMatrixAt(i, m.makeTranslation(s.x, FLOOR + 0.02, s.z - 0.75)));
  rugs.receiveShadow = true;
  rugs.visible = false;
  root.add(rugs);

  const crowd = lazy(() => createCrowd(root, spots));
  let open = false, taken = new Set(), last = null, seen = false;
  return {
    root,
    spots,
    gate: GATE,
    pulpit: { x: MINBAR.x, y: FLOOR + MINBAR.h, z: MINBAR.z, rot: Math.PI, entry: [...entry(6, 6).slice(0, 4), [AISLE, FLOOR, 2.9], [MINBAR.x, FLOOR, 2.9]] },
    floor: FLOOR,
    /** Ouvre la cour à la prière (les fidèles arrivent) ou la referme (ils repartent). taken = places des agents. */
    setOpen(on, seats = taken) {
      open = on;
      taken = seats;
    },
    /** s = l'instant présent (voir rites.js) : règle les gestes de la foule. */
    tick(t, s) {
      const dt = last === null ? 0 : Math.min(0.1, Math.max(0, t - last));
      last = t;
      if (!open && !seen) return;
      seen = crowd().tick(t, dt, open, taken, s) || open;
      rugs.visible = outdoor.visible = seen;
    },
  };
}

/** Les fidèles : des silhouettes en quelques blocs « instanciés », qui prient en même temps que les agents. */
function createCrowd(root, spots) {
  const people = spots.map((spot, i) => ({ spot, i, woman: spot.zone === "hijab" })).filter(({ spot, i }) => spot.zone !== "imam" && hash(i * 3.7) > 0.12);
  const bodies = createPeople(root, people);
  people.forEach((p) => {
    const h = hash(p.i * 1.9);
    // Chemin d'arrivée, et le long de ce chemin.
    const pts = [...p.spot.entry, [p.spot.x, FLOOR, p.spot.z]].map((v) => new THREE.Vector3(...v));
    pts[0].x += (h - 0.5) * 4;
    p.path = pts;
    p.lens = pts.map((v, i) => (i ? v.distanceTo(pts[i - 1]) : 0));
    p.length = p.lens.reduce((a, b) => a + b, 0);
    p.wait = hash(p.i * 5.3) * 22;
    p.pace = 3.1 + h * 1.3;
    p.at = 0;
    p.yaw = 0;
  });
  const base = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(1, 1, 1);
  const poses = Array.from({ length: 4 }, newPose), own = newPose();
  let opened = 0;
  let fresh = true; // page ouverte en pleine prière : les rangs sont déjà formés

  return {
    /** Renvoie false quand tout le monde est reparti. */
    tick(t, dt, open, taken, s) {
      opened = open ? opened + dt : 0;
      if (fresh && open && s.where === "mosquee" && s.elapsed > 40) for (const p of people) if (!taken.has(p.i)) p.at = p.length;
      fresh = false;
      const quick = s.preview ? 1.9 : 1;
      const kind = s.where === "mosquee" ? (s.phase === "khutba" ? "listen" : "salat") : "dhikr";
      poses.forEach((P, i) => actPose(P, kind, kind === "salat" ? s.elapsed : t, kind === "salat" ? 0.4 + i * 0.18 : i * 1.7, s.prayer?.rakaa ?? 2));
      let some = false;
      people.forEach((p, k) => {
        const goal = open && !taken.has(p.i) ? p.length : 0;
        if (goal ? opened > p.wait / quick : true) p.at += Math.max(-p.pace * dt * 1.4, Math.min(p.pace * quick * dt, goal - p.at));
        if (p.at <= 0.01) {
          bodies.hide(k);
          return;
        }
        some = true;
        let left = p.at, i = 1;
        while (i < p.path.length - 1 && left > p.lens[i]) left -= p.lens[i++];
        const a = p.path[i - 1], b = p.path[i], there = p.at >= p.length - 0.01;
        pos.lerpVectors(a, b, Math.min(1, left / (p.lens[i] || 1)));
        const back = goal === 0 ? Math.PI : 0, yaw = there ? 0 : Math.atan2(a.x - b.x, a.z - b.z) + back;
        p.yaw += Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw)) * Math.min(1, dt * 7);
        pos.y += SOLE + (there ? 0.035 : 0);
        base.compose(pos, q.setFromEuler(e.set(0, p.yaw, 0)), scl);
        bodies.draw(k, base, there ? poses[k % 4] : (walkPose(own, t, k * 1.3, true), own));
      });
      bodies.flush();
      return some;
    },
  };
}
