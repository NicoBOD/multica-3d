// Les chats : un par bâtiment, d'autres dans les rues, sur la promenade et près des mosquées.
// Ils marchent, s'assoient, font leur toilette et dorment. Tous tiennent en cinq objets « instanciés ».
import * as THREE from "three";

const COATS = [0xd98a44, 0x8d8a83, 0x2b2a2c, 0xf4efe4, 0xc9a273, 0x6a5342, 0xe6b98a, 0x55565a];
const EYES = [0x9dbb4e, 0xd9a93f, 0x7fb08a];
const SCALE = 1.5; // un peu plus gros que nature, pour rester visible d'en haut

/** Réunit des formes ; paint(x, y, z) = teinte (1 = couleur du pelage, moins = rayure). */
function join(parts) {
  const pos = [], nor = [], col = [];
  for (const [geo, paint] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position;
    pos.push(...p.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < p.count; i++) {
      const k = typeof paint === "function" ? paint(p.getX(i), p.getY(i), p.getZ(i)) : paint;
      col.push(...(Array.isArray(k) ? k : [k, k, k]));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 18, 14).scale(sx, sy, sz).translate(x, y, z);
const stripes = (x, y, z) => (y > -0.02 && Math.sin(z * 58) > 0.45 ? 0.68 : 1);

// Le chat regarde vers -z. Origine du corps : le bassin.
const HIP = 0.27, BACK = 0.17; // hauteur et recul du bassin
const bodyGeo = () => join([[ball(0.125, 0, 0, -0.17, 0.82, 0.92, 2.15), stripes], [ball(0.118, 0, 0.005, -0.33, 0.9, 1, 1), stripes], [ball(0.12, 0, 0, 0, 0.95, 1, 1.05), stripes]]);
const ear = (side) => new THREE.ConeGeometry(0.045, 0.1, 5).rotateZ(-side * 0.22).translate(side * 0.066, 0.115, 0.0);
const headGeo = () => join([
  [ball(0.112, 0, 0.02, -0.03, 1, 0.92, 0.95), (x, y) => (y > 0.06 && Math.abs(Math.sin(x * 60)) > 0.7 ? 0.7 : 1)],
  [ball(0.05, 0, -0.022, -0.125, 1.25, 0.8, 0.8), 1.18],
  [ear(-1), 0.86], [ear(1), 0.86],
]);
const faceGeo = () => join([
  [ball(0.022, -0.045, 0.035, -0.125, 1, 1.05, 0.6), 1], [ball(0.022, 0.045, 0.035, -0.125, 1, 1.05, 0.6), 1],
  [ball(0.011, -0.046, 0.035, -0.138, 0.6, 1.5, 0.6), 0.04], [ball(0.011, 0.046, 0.035, -0.138, 0.6, 1.5, 0.6), 0.04],
  [ball(0.011, 0, -0.008, -0.166, 1.3, 0.8, 0.8), [1.1, 0.55, 0.62]],
]);
const legGeo = () => join([[new THREE.CylinderGeometry(0.036, 0.028, 0.2, 8).translate(0, -0.1, 0), 1], [ball(0.036, 0, -0.205, -0.014, 0.95, 0.72, 1.3), 1.1]]);
const tailGeo = () => join([[new THREE.CapsuleGeometry(0.026, 0.13, 3, 8).rotateX(Math.PI / 2).translate(0, 0, 0.07), (x, y, z) => (Math.sin(z * 90) > 0.5 ? 0.68 : 1)]]);
const LEGS = [[-0.062, -0.36], [0.062, -0.36], [-0.066, 0.0], [0.066, 0.0]];

const POSES = {
  //       y hauteur du bassin, pitch buste redressé, front/rear angle des pattes, fold pattes repliées, head, tail
  stand: { y: 0, pitch: 0, front: 0, rear: 0, fold: 0, nod: 0, yaw: 0, tail: 0.75, curl: 0.35, wrap: 0, paw: 0 },
  sit: { y: -0.13, pitch: 0.72, front: 0, rear: 1.25, fold: 0, nod: 0.62, yaw: 0, tail: -0.62, curl: 0.3, wrap: 0.75, paw: 0 },
  groom: { y: -0.13, pitch: 0.62, front: 0, rear: 1.25, fold: 0, nod: 0.05, yaw: 0.25, tail: -0.62, curl: 0.3, wrap: 0.6, paw: 1 },
  loaf: { y: -0.155, pitch: 0.06, front: 1.3, rear: 1.4, fold: 1, nod: 0.05, yaw: 0, tail: -0.45, curl: 0.22, wrap: 0.95, paw: 0 },
  sleep: { y: -0.165, pitch: -0.04, front: 1.35, rear: 1.45, fold: 1, nod: -0.5, yaw: 0.7, tail: -0.45, curl: 0.22, wrap: 1.1, paw: 0 },
};
const KEYS = Object.keys(POSES.stand);

/** max = nombre de chats au plus. */
export function createCats(max = 48) {
  const root = new THREE.Group(), fur = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95 });
  const im = (geo, m, n) => {
    const o = new THREE.InstancedMesh(geo, m, n);
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    o.count = 0;
    root.add(o);
    return o;
  };
  const bodies = im(bodyGeo(), fur, max), heads = im(headGeo(), fur, max), faces = im(faceGeo(), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.25 }), max);
  const legs = im(legGeo(), fur, max * 4), tails = im(tailGeo(), fur, max * 3);
  const parts = [[bodies, 1], [heads, 1], [faces, 1], [legs, 4], [tails, 3]];
  const color = new THREE.Color();
  let seed = 71;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let cats = [];

  /**
   * homes = [{ id, start: [x, y, z], next(from, rnd) → [[x, y, z], …] ou null, lazy }].
   * Un chat garde sa place tant que son lieu (id) existe encore.
   */
  function setHomes(homes) {
    const old = new Map(cats.map((c) => [c.home.id, c]));
    cats = homes.slice(0, max).map((home, i) => {
      const had = old.get(home.id);
      if (had && had.home.key === home.key) return Object.assign(had, { home });
      return { home, pos: new THREE.Vector3(...home.start), a: rnd() * 6.28, mode: rnd() < 0.5 ? "sit" : "loaf", until: 2 + rnd() * 9, path: [], p: { ...POSES.sit }, step: 0, phase: rnd() * 9, speed: 0, k: SCALE * (0.9 + rnd() * 0.22), coat: hashOf(home.id) };
    });
    cats.forEach((c, i) => {
      color.setHex(COATS[c.coat % COATS.length]);
      bodies.setColorAt(i, color), heads.setColorAt(i, color);
      for (let n = 0; n < 4; n++) legs.setColorAt(i * 4 + n, color);
      for (let n = 0; n < 3; n++) tails.setColorAt(i * 3 + n, color);
      faces.setColorAt(i, color.setHex(EYES[c.coat % EYES.length]));
    });
    for (const [o, n] of parts) (o.count = cats.length * n), o.instanceColor && (o.instanceColor.needsUpdate = true);
  }

  const base = new THREE.Matrix4(), body = new THREE.Matrix4(), part = new THREE.Matrix4(), out = new THREE.Matrix4(), chain = new THREE.Matrix4();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), dir = new THREE.Vector3(), v = new THREE.Vector3();
  const local = (x, y, z, rx, ry, rz, s = 1) => part.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), typeof s === "number" ? scl.setScalar(s) : scl.set(...s));
  let last = null;

  function decide(c, t) {
    const r = rnd();
    if (c.mode !== "walk" && r < 0.55) {
      const way = c.home.next(c.pos, rnd);
      if (way?.length) return void ((c.path = way.map((w) => new THREE.Vector3(...w))), (c.mode = "walk"), (c.until = t + 40));
    }
    c.mode = r < 0.7 ? "sit" : r < 0.84 ? "groom" : r < 0.93 ? "loaf" : "sleep";
    c.until = t + (c.mode === "groom" ? 5 + rnd() * 6 : c.mode === "sleep" ? 25 + rnd() * 40 : 6 + rnd() * 14);
  }

  function tick(t) {
    const dt = last === null ? 0.016 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (!root.visible || !cats.length) return;
    cats.forEach((c, i) => {
      if (t > c.until) decide(c, t);
      let want = 0;
      if (c.mode === "walk") {
        const to = c.path[0];
        if (!to) (c.mode = "stand"), (c.until = t + 0.8 + rnd());
        else {
          dir.subVectors(to, c.pos);
          const d = dir.length();
          if (d < 0.12) c.path.shift();
          else {
            const yaw = Math.atan2(-dir.x, -dir.z), off = Math.atan2(Math.sin(yaw - c.a), Math.cos(yaw - c.a));
            c.a += off * (1 - Math.exp(-dt * 5));
            want = Math.abs(off) > 1.2 ? 0.2 : c.path.length > 1 || d > 1 ? 1.35 : 0.7; // il tourne avant d'avancer
            c.pos.addScaledVector(dir.divideScalar(d), Math.min(d, c.speed * dt));
          }
        }
      }
      c.speed += (want - c.speed) * (1 - Math.exp(-dt * 5));
      c.step += c.speed * dt * 7.5;
      const goal = POSES[c.mode === "walk" ? "stand" : c.mode], k = 1 - Math.exp(-dt * 4), P = c.p;
      for (const key of KEYS) P[key] += (goal[key] - P[key]) * k;

      const go = Math.min(1, c.speed), breath = Math.sin(t * 1.7 + c.phase) * 0.006;
      base.compose(c.pos, q.setFromEuler(e.set(0, c.a, 0)), scl.setScalar(c.k));
      body.multiplyMatrices(base, local(0, HIP + P.y + breath + Math.abs(Math.sin(c.step)) * 0.012 * go, BACK, P.pitch, 0, Math.sin(c.step) * 0.03 * go));
      bodies.setMatrixAt(i, body);
      // Tête : regarde autour, ou descend vers la patte pendant la toilette.
      const lick = P.paw * (0.5 + 0.5 * Math.sin(t * 6 + c.phase));
      const look = (c.mode === "sit" || c.mode === "stand" ? Math.sin(t * 0.5 + c.phase * 2) * 0.65 : 0) + P.yaw;
      out.multiplyMatrices(body, local(0, 0.115, -0.44, -P.nod - lick * 0.45 - P.paw * 0.5, look, 0));
      heads.setMatrixAt(i, out);
      // Les yeux se ferment en clignant et pendant le sommeil.
      const shut = c.mode === "sleep" || (c.mode === "loaf" && Math.sin(t * 0.3 + c.phase) > 0) || (t + c.phase) % 4.7 < 0.14;
      faces.setMatrixAt(i, chain.multiplyMatrices(out, local(0, shut ? 0.03 : 0, 0, 0, 0, 0, [1, shut ? 0.12 : 1, 1])));
      LEGS.forEach(([lx, lz], n) => {
        const front = n < 2, swing = Math.sin(c.step + (n === 0 || n === 3 ? 0 : Math.PI)) * 0.6 * go;
        v.set(lx, -0.05, lz).applyMatrix4(chain.copy(body)); // attache de la patte, dans le monde
        const raise = n === 1 ? P.paw : 0;
        const angle = (front ? P.front : P.rear) + swing + raise * (1.75 + 0.25 * Math.sin(t * 6 + c.phase));
        // De l'attache jusqu'au sol, quelle que soit la posture.
        const high = Math.max(0.03, (v.y - c.pos.y) / c.k), bent = front ? P.front : P.rear;
        const len = raise > 0.3 ? 0.75 : bent > 0.8 ? 0.62 : Math.min(1.7, high / 0.232);
        legs.setMatrixAt(i * 4 + n, part.compose(v, q.setFromEuler(e.set(angle, c.a, 0, "YXZ")), scl.set(c.k, c.k * len, c.k)));
      });
      // Queue en trois segments : dressée en marchant, enroulée autour des pattes une fois assis.
      const still = 1 - Math.min(1, P.wrap); // une queue posée au sol ne fait que balayer
      chain.multiplyMatrices(body, local(0, 0.045, 0.1, -P.pitch, 0, 0));
      chain.multiply(local(0, 0, 0, -P.tail - Math.sin(t * 1.3 + c.phase) * 0.12 * still, P.wrap * 0.75 + Math.sin(t * 1.1 + c.phase) * 0.2, 0));
      for (let n = 0; n < 3; n++) {
        tails.setMatrixAt(i * 3 + n, chain);
        if (n < 2) chain.multiply(local(0, 0, 0.15, -P.curl, P.wrap * 0.85 + Math.sin(t * 1.6 + c.phase + n) * 0.22, 0, 0.92));
      }
    });
    for (const [o] of parts) o.instanceMatrix.needsUpdate = true;
  }

  return {
    root,
    setHomes,
    tick,
    /** Positions actuelles, pour les tests et les raccourcis. */
    get list() {
      return cats.map((c) => ({ id: c.home.id, x: c.pos.x, y: c.pos.y, z: c.pos.z, mode: c.mode }));
    },
  };
}
const hashOf = (s) => [...String(s)].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7);

/**
 * Promenades au hasard autour d'un point, sans traverser les murs : ok(x, z) = sol libre ;
 * y(x, z) = hauteur du sol. La ligne droite entière est vérifiée avant de partir.
 */
export function stroll([cx, cz], radius, ok, y) {
  return (from, rnd) => {
    for (let n = 0; n < 12; n++) {
      const a = rnd() * 6.283, d = 1.5 + rnd() * radius, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, len = Math.hypot(x - from.x, z - from.z);
      if (len < 1.5) continue;
      let free = true;
      for (let s = 0; free && s <= len; s += 0.5) free = ok(from.x + ((x - from.x) * s) / len, from.z + ((z - from.z) * s) / len);
      if (free) return [[x, y(x, z), z]];
    }
    return null;
  };
}
