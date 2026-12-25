// La vie de l'avenue et de la plage : familles en promenade, piétons qui traversent au passage,
// clients des kiosques, gens assis, cyclistes et partie de football. Le dessin est dans people.js.
import * as THREE from "three";
import { createPeople, hash, peopleReach } from "./people.js";
import { RIG, SOLE, actPose, newPose, sitOn, walkPose } from "./poses.js";
import { beachAt } from "./sea.js";
import { instances, rod, slab, weld } from "./shapes.js";
import { BIKE, CROSSINGS, PITCH, SQUARE, STOPS, lightAt } from "./street.js";
import { createTraffic } from "./traffic.js";

const wrap = (x) => ((((x + 310) % 620) + 620) % 620) - 310, SIZE = 0.95, CHILD = 0.64;
/** Files de promeneurs : même allure dans une file, donc personne ne se traverse. */
const FILES = [
  { z: 53.75, dir: 1, v: 1.12, y: 0.11, n: 15 }, { z: 55.75, dir: -1, v: 1.02, y: 0.11, n: 15 }, { z: 36.0, dir: 1, v: 1.18, y: 0.15, n: 9 }, { z: 36.95, dir: -1, v: 1.08, y: 0.15, n: 8, solo: true },
];

/** Vélo de ville, roues à part. x vers l'avant. */
const bikeShape = () => {
  const tube = (a, b, r) => {
    const A = new THREE.Vector3(...a, 0), B = new THREE.Vector3(...b, 0), d = B.clone().sub(A);
    return new THREE.CylinderGeometry(r, r, d.length(), 7).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate(...A.add(B).multiplyScalar(0.5).toArray());
  };
  const paint = 0xffffff, dark = new THREE.Color(0.14, 0.14, 0.15);
  return weld([[tube([-0.12, 0.42], [-0.3, 1.02], 0.026), paint], [tube([-0.12, 0.42], [0.42, 0.92], 0.028), paint], [tube([-0.26, 0.9], [0.42, 0.98], 0.024), paint], [tube([-0.6, 0.42], [-0.12, 0.42], 0.018), paint], [tube([-0.6, 0.42], [-0.26, 0.9], 0.016), paint], [tube([0.6, 0.42], [0.38, 1.16], 0.024), paint],
    [slab(0.3, 0.07, 0.17, 0.03, -0.32, 1.07, 0), dark], [rod(0.02, 0.02, 0, 0, 0, 0.62, 7).rotateX(Math.PI / 2).translate(0.32, 1.2, 0), dark], [rod(0.11, 0.11, 0, 0, 0, 0.03, 14).rotateX(Math.PI / 2).translate(-0.12, 0.42, 0.05), dark], [slab(0.42, 0.03, 0.26, 0.01, -0.62, 0.92, 0), dark]].map(([g, c]) => (g.deleteAttribute("uv"), [g, c])));
};
const rim = () => weld([[new THREE.TorusGeometry(0.4, 0.028, 7, 26), 0x1d1f21], [new THREE.TorusGeometry(0.37, 0.012, 5, 26), 0xc9cdce], ...Array.from({ length: 6 }, (_, i) => [rod(0.005, 0.005, 0, 0, 0, 0.76, 4).rotateZ((i * Math.PI) / 6), 0xc9cdce])].map(([g, c]) => (g.deleteAttribute("uv"), [g, c])));

export function createCrowd(root, { traffic, islam, carts = [] }) {
  const folk = [], add = (p) => (folk.push({ i: folk.length + (islam ? 400 : 900), casual: !islam || hash(folk.length * 3.3) > (p.woman ? 0.72 : 0.5), veil: islam, bare: false, ...p, casual: p.child || (p.casual ?? (!islam || hash(folk.length * 3.3) > (p.woman ? 0.72 : 0.5))) }), folk.length - 1);
  // Promeneurs : seuls, en couple ou en famille, espacés le long de chaque file.
  FILES.forEach((f, n) => {
    for (let i = 0; i < f.n; i++) {
      const h = hash(i * 7.3 + n * 31), x0 = -310 + ((i + 0.5 + (h - 0.5) * 0.5) * 620) / f.n, kind = f.solo || h < 0.34 ? "seul" : h < 0.68 ? "couple" : "famille", put = (dx, dz, extra) => add({ mode: "file", f, x0: x0 + dx, dz, ...extra });
      if (kind === "seul") put(0, 0, { woman: h * 50 % 1 > 0.5, bag: h * 90 % 1 > 0.6 });
      else {
        put(0, -0.42, { woman: false }), put(0.08, 0.42, { woman: true, bag: h * 70 % 1 > 0.4 });
        if (kind === "famille") put(-1.15, 0.36, { child: true, woman: h * 30 % 1 > 0.5, pack: true }), h * 20 % 1 > 0.5 && put(-1.05, -0.36, { child: true, woman: h * 60 % 1 > 0.5 });
      }
    }
  });
  // Piétons des passages : ils attendent leur tour, traversent, flânent, puis reviennent.
  const NEAR = 38.3, FAR = 51.7;
  CROSSINGS.forEach((c, k) => {
    for (let j = 0; j < (c.x === 0 ? 5 : 3); j++) {
      const h = hash(k * 5.1 + j * 2.7);
      add({ mode: "cross", k, lane: (j - 1) * 0.85, side: j % 2 ? 1 : -1, x: c.x + (h - 0.5) * 12, z: j % 2 ? 53 : 37.4, state: "flane", until: h * 14, v: 1.25 + h * 0.3, a: 0, woman: h * 40 % 1 > 0.5, bag: h * 9 % 1 > 0.6 });
    }
  });
  // Immobiles : bancs de la place, arrêts de bus, comptoirs, amis qui discutent.
  const still = (x, y, z, a, act, extra = {}) => add({ mode: "still", x, y, z, a, act, ...extra });
  [0.35, Math.PI - 0.35, -0.75, Math.PI + 0.75].forEach((a, i) => {
    const bx = SQUARE.x + Math.cos(a) * 6.6, bz = SQUARE.z + Math.sin(a) * 6.6, r = -a - Math.PI / 2;
    for (const s of i % 2 ? [-0.5, 0.5] : [0.1]) still(bx + Math.cos(r) * s + Math.sin(r) * 0.06, SQUARE.y, bz - Math.sin(r) * s + Math.cos(r) * 0.06, r + Math.PI, "sofa", { seat: 0.49, woman: i % 2 === 0 || s > 0 });
  });
  for (const p of STOPS) for (let j = 0; j < 3; j++) still(p.x - 1 + j * 1.05, p.dir > 0 ? 0.11 : 0.15, p.dir > 0 ? 51.9 + (j % 2) * 0.35 : 37.4 + (j % 2) * 0.35, p.dir > 0 ? 0 : Math.PI, "idle", { woman: j === 1, bag: j === 1 });
  [-253, -115, -69, 69, 115, 207].forEach((x, i) => {
    still(x + 0.5, 0.11, 55.95, Math.PI, "idle", { woman: i % 2 > 0 }), still(x, 0.11, 58.95, 0, "chat", { woman: false });
    const s = i % 2 ? 1 : -1;
    [0.5, 2.6].forEach((a, j) => still(x + s * 3.6 + Math.sin(a) * 0.8, 0.11, 58.4 + Math.cos(a) * 0.8, a, "sofa", { seat: 0.49, woman: j > 0 }));
  });
  for (const [x, z] of [[-34, 56.9], [42, 56.9], [-88, 57], [160, 57], [24, 37.7]]) still(x, 0.13, z, Math.PI / 2 + 0.3, "chat", { woman: false, facing: 1 }), still(x + 1.15, 0.13, z - 0.1, -Math.PI / 2 - 0.2, "chat", { woman: hash(x) > 0.7 });
  // Enfants qui courent autour de la fontaine.
  for (let j = 0; j < 4; j++) add({ mode: "ronde", phase: j * 0.62 + (j > 1 ? 0.5 : 0), r: 4.35, child: true, woman: j % 2 > 0 });
  // Football sur la plage : deux équipes, un ballon.
  const team = [];
  for (let j = 0; j < 8; j++) team.push(folk[add({ mode: "foot", j, home: j % 2 ? 1 : -1, x: PITCH.x + (j % 2 ? 1 : -1) * (3 + j), z: PITCH.z + ((j * 5) % 7) - 3, vx: 0, vz: 0, a: 0, woman: false, casual: true, bare: true, step: j })]);
  const ball = { x: PITCH.x, z: PITCH.z, y: 0, vx: 3, vz: 1, vy: 0, roll: 0, last: null, wait: 0 };
  // Cyclistes.
  const waiting = new Set(), crossing = new Set();
  const bikeLane = createTraffic({ fleet: Array.from({ length: 8 }, (_, j) => ({ kind: "velo", len: 1.7, dir: j % 2 ? 1 : -1, v0: 4.4 + (j % 3) * 0.4 })), crossings: CROSSINGS, light: lightAt, walkers: (k) => waiting.has(k), busy: (k) => crossing.has(k) });
  const riders = bikeLane.cars.map((o, j) => folk[add({ mode: "velo", o, dir: o.dir, woman: false, casual: true, pack: j % 3 === 0 })]);

  carts.forEach((cart) => add({ mode: "cocher", cart, woman: false, hat: islam ? "fez" : null, casual: !islam }));

  const people = createPeople(root, folk), pose = newPose(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p3 = new THREE.Vector3(), s3 = new THREE.Vector3(), c = new THREE.Color(), out = new THREE.Matrix4(), local = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 }), bikes = instances(bikeShape(), metal, riders.length), rims = instances(rim(), metal, riders.length * 2);
  riders.forEach((_, j) => bikes.setColorAt(j, c.setHex([0xc9543f, 0x3f8f84, 0xf1ece0, 0x3d5a80, 0xe2a33c][j % 5])));
  // Ballon et cages.
  const ballMesh = new THREE.Mesh(weld([[new THREE.SphereGeometry(0.2, 18, 14), 0xf8f6f0], ...[[0, 1, 0], [0, -1, 0], [0.9, 0.44, 0], [-0.73, 0.44, 0.53], [0.28, 0.44, -0.85], [0.73, -0.44, 0.53], [-0.9, -0.44, 0], [-0.28, -0.44, 0.85]].map((v) => [new THREE.SphereGeometry(0.075, 8, 6).scale(1, 1, 0.35).lookAt(new THREE.Vector3(...v)).translate(...v.map((k) => k * 0.178)), 0x23282b])].map(([g, k]) => (g.deleteAttribute("uv"), [g, k]))), metal);
  ballMesh.castShadow = true;
  const posts = [];
  for (const s of [-1, 1]) {
    const x = PITCH.x + s * PITCH.w * 0.5, y = beachAt(x, PITCH.z);
    for (const d of [-1.6, 1.6]) posts.push([rod(0.05, 0.05, x, y + 0.85, PITCH.z + d, 1.9, 8), 0xf6f2e8], [rod(0.03, 0.03, 0, 0, 0, 2, 6).rotateZ(s * 0.55).translate(x + s * 0.5, y + 0.85, PITCH.z + d), 0xf6f2e8]);
    posts.push([rod(0.05, 0.05, 0, 0, 0, 3.3, 8).rotateX(Math.PI / 2).translate(x, y + 1.8, PITCH.z), 0xf6f2e8]);
  }
  const goals = new THREE.Mesh(weld(posts.map(([g, k]) => (g.deleteAttribute("uv"), [g, k]))), metal);
  goals.castShadow = goals.receiveShadow = true;
  const props = [bikes, rims, ballMesh, goals];
  root.add(...props);

  const face = (p, a, k) => (p.a += (((a - p.a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) * k - Math.PI * k);
  /** Marche vers un point ; renvoie vrai à l'arrivée. */
  const go = (p, x, z, dt, v = p.v) => {
    const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    if (d < 0.08) return true;
    const k = Math.min(1, (v * dt) / d);
    p.x += dx * k, p.z += dz * k, p.walk = true;
    face(p, Math.atan2(-dx, -dz), Math.min(1, dt * 8));
    return false;
  };
  function cross(p, t, dt) {
    const at = CROSSINGS[p.k], edge = (s) => (s < 0 ? NEAR : FAR), x = at.x + p.lane;
    p.walk = false;
    if (p.state === "flane") {
      if (p.goal ? go(p, p.goal[0], p.goal[1], dt) : true) p.goal = null;
      if (t > p.until && !p.goal) p.state = "vers";
    } else if (p.state === "vers") {
      if (go(p, x, edge(p.side), dt)) p.state = "attend", p.since = t;
    } else if (p.state === "attend") {
      face(p, p.side < 0 ? Math.PI : 0, Math.min(1, dt * 6)), waiting.add(p.k);
      if (t - p.since > 0.8 + (p.i % 3) * 0.3 && traffic.clear(p.k, t, 8) && bikeLane.clear(p.k, t, 8)) p.state = "passe", crossing.add(p.k);
    } else if (p.state === "passe") {
      waiting.add(p.k), crossing.add(p.k);
      if (go(p, x, edge(-p.side), dt, 1.75)) p.side = -p.side, p.state = "flane", p.until = t + 10 + hash(t + p.i) * 22, p.goal = [at.x + (hash(t * 1.3 + p.i) - 0.5) * 16, p.side < 0 ? 37.5 : 57.1];
    }
  }
  function football(t, dt) {
    const b = ball, floor = beachAt(b.x, b.z) + 0.2;
    b.vy -= 9 * dt, b.y += b.vy * dt;
    if (b.y < 0) (b.y = 0), (b.vy = b.vy < -1.4 ? -b.vy * 0.5 : 0);
    const drag = Math.exp(-dt * (b.y > 0.05 ? 0.15 : 0.75));
    b.vx *= drag, b.vz *= drag, b.x += b.vx * dt, b.z += b.vz * dt;
    if (Math.abs(b.z - PITCH.z) > PITCH.d / 2) (b.z = PITCH.z + Math.sign(b.z - PITCH.z) * PITCH.d / 2), (b.vz *= -0.6);
    if (Math.abs(b.x - PITCH.x) > PITCH.w / 2 + 0.6) {
      // But ou sortie : on engage au centre après une petite pause.
      if ((b.wait += dt) > 1.6) Object.assign(b, { x: PITCH.x, z: PITCH.z, y: 0, vx: 0, vz: 0, vy: 0, wait: 0, last: null });
      else b.vx *= Math.exp(-dt * 6), b.vz *= Math.exp(-dt * 6);
    }
    for (const side of [-1, 1]) {
      const mine = team.filter((p) => p.home === side).sort((p, r) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(r.x - b.x, r.z - b.z));
      mine.forEach((p, n) => {
        // Le plus proche va au ballon, le dernier garde les buts, les autres se placent.
        const gx = PITCH.x + side * PITCH.w * 0.44, tx = n === 0 ? b.x + side * 0.4 : n === 3 ? gx : b.x + side * (4 + n * 2.6) * (n === 1 ? -0.6 : 1), tz = n === 0 ? b.z : n === 3 ? PITCH.z + (b.z - PITCH.z) * 0.3 : PITCH.z + ((n * 5 + p.j) % 7) - 3 + Math.sin(t * 0.5 + p.j) * 1.2, dx = THREE.MathUtils.clamp(tx, PITCH.x - PITCH.w * 0.47, PITCH.x + PITCH.w * 0.47) - p.x, dz = tz - p.z, d = Math.hypot(dx, dz) || 1, v = Math.min(n === 0 ? 3.7 : 2.7, d * 1.6);
        let ax = (dx / d) * v, az = (dz / d) * v;
        for (const o of team) if (o !== p) {
          const ox = p.x - o.x, oz = p.z - o.z, near = Math.hypot(ox, oz) || 0.01;
          if (near < 1.05) ax += (ox / near) * (1.05 - near) * 5, az += (oz / near) * (1.05 - near) * 5;
        }
        p.vx += (ax - p.vx) * Math.min(1, dt * 5), p.vz += (az - p.vz) * Math.min(1, dt * 5), p.x += p.vx * dt, p.z += p.vz * dt;
        const speed = Math.hypot(p.vx, p.vz);
        p.step += dt * (3.5 + speed * 2.1), p.speed = speed;
        face(p, speed > 0.5 ? Math.atan2(-p.vx, -p.vz) : Math.atan2(p.x - b.x, p.z - b.z), Math.min(1, dt * 7));
        if (n === 0 && b.y < 0.6 && !b.wait && Math.hypot(p.x - b.x, p.z - b.z) < 0.62 && t - (p.kick ?? -9) > 0.7) {
          p.kick = t;
          const shot = Math.abs(p.x - (PITCH.x - side * PITCH.w * 0.5)) < 9, h = hash(t * 3.1 + p.j), force = shot ? 9.5 : 4.5 + h * 3, aim = Math.atan2((shot ? PITCH.z + (h - 0.5) * 3 : p.z + (h - 0.5) * 9) - b.z, (PITCH.x - side * PITCH.w * 0.5) - b.x);
          b.vx = Math.cos(aim) * force, b.vz = Math.sin(aim) * force, b.vy = shot ? 2.4 : h * 1.8;
        }
      });
    }
    b.roll += Math.hypot(b.vx, b.vz) * dt;
    ballMesh.position.set(b.x, floor + b.y, b.z);
    ballMesh.rotation.set(b.roll * 3, Math.atan2(b.vx, b.vz), 0, "YXZ");
  }
  const kicked = (p, t) => {
    const k = (t - (p.kick ?? -9)) / 0.45;
    if (k < 0 || k > 1) return;
    pose.hr = -0.7 + Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.62) * 1.9, pose.kr = k < 0.35 ? 1.1 : 0.15, pose.lean = -0.05;
  };
  let last = 0, frame = 0;
  const wheelAt = new THREE.Matrix4();
  return {
    /** Passages où quelqu'un attend ou traverse : les voitures ralentissent. */
    waiting,
    /** Passages où quelqu'un est sur la chaussée. */
    crossing,
    bikeLane,
    folk,
    set visible(on) {
      people.visible = on;
      for (const o of props) o.visible = on;
    },
    /** seen(x, z, r) : dans le champ de la caméra ; eye = position de la caméra. */
    tick(t, seen = () => true, eye = null) {
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t, frame++;
      bikeLane.step(dt, t);
      waiting.clear(), crossing.clear();
      let drawn = false, shown = false;
      if (seen(PITCH.x, PITCH.z, 18)) football(t, dt);
      folk.forEach((p, k) => {
        if (p.mode === "cross") cross(p, t, dt);
        const size = p.child ? CHILD : SIZE;
        let x = p.x, z = p.z, y = p.y ?? 0.13, a = p.a, lift = SOLE;
        if (p.mode === "cocher") p3.setFromMatrixPosition(p.cart.matrix), (x = p3.x), (z = p3.z), (y = 1);
        else if (p.mode === "file") x = wrap(p.x0 + p.f.dir * p.f.v * t), z = p.f.z + p.dz, y = p.f.y, a = p.f.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        else if (p.mode === "velo") x = bikeLane.xOf(p.o), z = BIKE[p.dir], y = 0.14, a = p.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
        else if (p.mode === "ronde") {
          const g = -t * 0.62 + p.phase + Math.sin(t * 0.7 + p.phase * 3) * 0.12;
          x = SQUARE.x + Math.cos(g) * p.r, z = SQUARE.z + Math.sin(g) * p.r, y = SQUARE.y, a = -g; // face au sens de la course
        } else if (p.mode === "foot") y = beachAt(x, z);
        else if (p.mode === "cross") y = z > 39.3 && z < 49 ? 0.03 : 0.14;
        // Hors champ, ou trop loin pour être distingué : on ne dessine pas.
        const far = eye ? Math.hypot(eye.x - x, eye.y - y, eye.z - z) : 0;
        if (far > peopleReach() || !seen(x, z, 2.5)) return void (p.off || (people.hide(k), (p.off = drawn = true)));
        shown = true;
        if (!p.off && far > 90 && (frame + k) % 2) return;
        p.off = false, drawn = true;
        const s = p.i * 1.7;
        if (p.mode === "file") walkPose(pose, t * (p.child ? 0.98 : 0.68), s, !p.casual);
        else if (p.mode === "cross") p.walk ? walkPose(pose, t * (p.state === "passe" ? 0.95 : 0.72), s, !p.casual) : actPose(pose, "idle", t, s);
        else if (p.mode === "ronde") walkPose(pose, t * 1.35, s), (pose.lean = 0.16), (pose.ly += 0.12), (pose.ry += 0.12);
        else if (p.mode === "foot") p.speed > 0.4 ? (walkPose(pose, p.step / 9 * 1.6, 0), (pose.lean = 0.05 + p.speed * 0.045)) : actPose(pose, "idle", t, s), kicked(p, t);
        else if (p.mode === "velo") pedal(p, t);
        else if (p.mode === "cocher") {
          // Assis sur son siège, les rênes en main ; il suit la calèche.
          actPose(pose, "sofa", t, s), sitOn(pose, "sofa", 0.5 / size, !p.casual), Object.assign(pose, { lx: -0.14, rx: 0.14, ly: 0.2, ry: 0.2, lz: -0.42, rz: -0.42 });
          people.draw(k, out.multiplyMatrices(p.cart.matrix, local.compose(p3.set(1.12, 0.99 + SOLE * size, 0), q.setFromEuler(e.set(0, -Math.PI / 2, 0)), s3.setScalar(size))), pose);
          return;
        }
        else actPose(pose, p.act, t, s), p.seat && sitOn(pose, p.act, p.seat / size, !p.casual);
        out.compose(p3.set(x, y + lift * size, z), q.setFromEuler(e.set(0, a, 0)), s3.setScalar(size));
        people.draw(k, out, pose);
      });
      if (people.visible !== shown) people.visible = shown; // personne dans le champ : rien à dessiner
      if (drawn) people.flush();
      riders.forEach((p, j) => {
        const x = bikeLane.xOf(p.o), roll = p.o.roll ?? 0;
        out.compose(p3.set(x, 0.14, BIKE[p.dir]), q.setFromEuler(e.set(0, p.dir > 0 ? 0 : Math.PI, 0)), one);
        bikes.setMatrixAt(j, out);
        [-0.6, 0.6].forEach((dx, n) => rims.setMatrixAt(j * 2 + n, wheelAt.multiplyMatrices(out, local.compose(p3.set(dx, 0.42, 0), q.setFromEuler(e.set(0, 0, -roll / 0.42)), one))));
      });
      bikes.instanceMatrix.needsUpdate = rims.instanceMatrix.needsUpdate = true;
    },
  };
  /** En selle : chaque pied suit sa pédale, les mains tiennent le guidon. */
  function pedal(p, t) {
    actPose(pose, "idle", 0, 0);
    Object.assign(pose, { y: 1.12 / SIZE - RIG.hipY - SOLE + 0.12, z: 0.32, lean: 0.34, roll: 0, twist: 0, turn: Math.sin(t * 0.4 + p.i) * 0.25, nod: -0.22, tilt: 0, splay: 0.02, lx: -0.27, rx: 0.27, ly: 0.36, ry: 0.36, lz: -0.6, rz: -0.6 });
    const hip = RIG.hipY + pose.y, turn = (p.o.roll ?? 0) / 0.85;
    for (const [h, kn, f] of [["hl", "kl", 0], ["hr", "kr", Math.PI]]) {
      const fy = (0.42 + Math.cos(turn + f) * 0.15) / SIZE + 0.06, fz = 0.12 - Math.sin(turn + f) * 0.15, dy = hip - fy, dz = 0.32 - fz, d = Math.min(RIG.thigh + RIG.shin - 0.01, Math.hypot(dy, dz)), open = Math.acos(d / (RIG.thigh + RIG.shin));
      pose[h] = Math.atan2(dz, dy) + open, pose[kn] = open * 2;
    }
    pose.foot = (pose.hl - pose.kl + pose.hr - pose.kr) / 2;
  }
}
