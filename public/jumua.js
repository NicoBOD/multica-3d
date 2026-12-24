// La prière du vendredi (et de l'Aïd) dans la cour de la grande mosquée : tapis, minbar, places
// des agents, et des fidèles de la ville qui complètent les rangs.
// Repère local de la mosquée : la salle est au fond (-z), le portail devant (+z), le sol à y = 1,8.
import * as THREE from "three";
import { RIG, SOLE, actPose, newPose, walkPose } from "./poses.js";
import { robeSkirt, skirtTop } from "./robe.js";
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

const SKIN = [0xf1c9a5, 0xe0ac69, 0xc68642, 0xd9a066, 0x8d5524];
const ROBES = [0xfaf6ec, 0xefe4cb, 0xd9c9a3, 0xb9a377, 0x8a9a72, 0x6b5a45, 0xf6f0e0, 0xcfc4ae];
const VEILS = [0x8fae8a, 0xd8b98a, 0xb98a78, 0x7f8f74, 0xe5d7b8, 0xa8947a, 0x5f7a66];
const hash = (n) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;

export function createJumua() {
  const root = new THREE.Group();
  root.add(at(qiblaWall(13, { minbar: false }), 0, FLOOR, -2.75), at(minbar(), MINBAR.x, FLOOR, MINBAR.z));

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
  const model = prayerRug(1), rugs = new THREE.InstancedMesh(model.geometry, model.material, spots.length), m = new THREE.Matrix4();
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
      rugs.visible = seen;
    },
  };
}

/** Les fidèles : des silhouettes en quelques blocs « instanciés », qui prient en même temps que les agents. */
function createCrowd(root, spots) {
  const people = spots.map((spot, i) => ({ spot, i, woman: spot.zone === "hijab" })).filter(({ spot, i }) => spot.zone !== "imam" && hash(i * 3.7) > 0.12);
  const N = people.length;
  const im = (geo, m, n = N) => {
    const o = new THREE.InstancedMesh(geo, m, n);
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(o);
    return o;
  };
  const cloth = mat(0xffffff, { roughness: 0.95 }), skin = mat(0xffffff, { roughness: 0.6 });
  const torso = im(new THREE.CapsuleGeometry(0.31, 0.5, 3, 10).translate(0, 0.34, 0), cloth);
  const skirt = im(robeSkirt(10), cloth);
  const lap = im(new THREE.SphereGeometry(0.5, 12, 8), cloth);
  const arms = im(new THREE.CapsuleGeometry(0.085, 0.42, 3, 8), cloth, N * 2);
  const heads = im(new THREE.SphereGeometry(0.36, 14, 10), skin);
  const caps = im(new THREE.SphereGeometry(0.375, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.42), mat(0xffffff, { roughness: 0.9 }));
  const veils = im(new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.7).rotateX(1.12), mat(0xffffff, { roughness: 0.95, side: THREE.DoubleSide }));
  const all = [torso, skirt, lap, arms, heads, caps, veils], c = new THREE.Color();
  people.forEach((p, k) => {
    const h = hash(p.i * 1.9), robe = p.woman ? VEILS[Math.floor(h * 97) % VEILS.length] : ROBES[Math.floor(h * 97) % ROBES.length];
    c.setHex(robe).multiplyScalar(p.woman ? 0.72 : 1);
    for (const o of [torso, skirt, lap]) o.setColorAt(k, c);
    arms.setColorAt(k * 2, c), arms.setColorAt(k * 2 + 1, c);
    heads.setColorAt(k, c.setHex(SKIN[Math.floor(h * 53) % SKIN.length]));
    caps.setColorAt(k, c.setHex(h > 0.75 ? 0x2d4a3e : h > 0.5 ? 0xf0e6d0 : 0xfbfaf5));
    veils.setColorAt(k, c.setHex(robe));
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
  const zero = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -60, 0);
  const base = new THREE.Matrix4(), body = new THREE.Matrix4(), part = new THREE.Matrix4(), out = new THREE.Matrix4();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), hand = new THREE.Vector3(), sh = new THREE.Vector3(), d = new THREE.Vector3();
  const poses = Array.from({ length: 4 }, newPose), own = newPose();
  const place = (o, i, parent, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => o.setMatrixAt(i, out.multiplyMatrices(parent, part.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), scl.set(sx, sy, sz))));
  let opened = 0;
  let fresh = true; // page ouverte en pleine prière : les rangs sont déjà formés

  function draw(k, p, P) {
    torso.setMatrixAt(k, body.multiplyMatrices(base, part.compose(pos.set(0, RIG.torsoY + P.y, P.z), q.setFromEuler(e.set(-P.lean, P.twist, P.roll)), scl.set(1, 1, 1))));
    const seated = P.hl > 0.75;
    if (seated) skirt.setMatrixAt(k, zero), place(lap, k, base, 0, RIG.hipY + P.y - 0.07, P.z - 0.2, 0, 0, 0, 0.82, 0.42, 1.25);
    else place(skirt, k, base, 0, skirtTop(P), P.z, 0, 0, 0, 1, skirtTop(P) - 0.06, 1 + Math.abs(P.hl - P.hr) * 0.3), lap.setMatrixAt(k, zero);
    place(heads, k, body, 0, RIG.neckY + RIG.headUp * Math.cos(P.nod), -RIG.headUp * Math.sin(P.nod), -P.nod, P.turn, P.tilt);
    const cover = p.woman ? veils : caps, other = p.woman ? caps : veils;
    place(cover, k, body, 0, RIG.neckY + RIG.headUp * Math.cos(P.nod) + (p.woman ? 0 : 0.02), -RIG.headUp * Math.sin(P.nod), -P.nod, P.turn, P.tilt);
    other.setMatrixAt(k, zero);
    for (const [n, side, x, y, z] of [[0, -1, P.lx, P.ly, P.lz], [1, 1, P.rx, P.ry, P.rz]]) {
      sh.set(side * RIG.shoulderX, RIG.shoulderY, 0);
      d.subVectors(hand.set(x, y, z), sh);
      const len = d.length();
      part.compose(pos.copy(sh).addScaledVector(d, 0.5), q.setFromUnitVectors(up, d.normalize()), scl.set(1, len / 0.56, 1));
      arms.setMatrixAt(k * 2 + n, out.multiplyMatrices(body, part));
    }
  }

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
          for (const o of all) if (o !== arms) o.setMatrixAt(k, zero);
          arms.setMatrixAt(k * 2, zero), arms.setMatrixAt(k * 2 + 1, zero);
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
        base.compose(pos, q.setFromEuler(e.set(0, p.yaw, 0)), scl.set(1, 1, 1));
        draw(k, p, there ? poses[k % 4] : (walkPose(own, t, k * 1.3, true), own));
      });
      for (const o of all) o.instanceMatrix.needsUpdate = true;
      return some;
    },
  };
}
