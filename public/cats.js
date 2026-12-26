// Les chats : un par bâtiment, d'autres dans les rues, sur la promenade et près des mosquées.
// Ils marchent, s'assoient, font leur toilette et dorment. Tous tiennent en quelques lots, plus légers de loin (voir tiers.js).
import * as THREE from "three";
import { fur } from "./beasts.js";
import { GAITS, footAt, reachLeg } from "./gait.js";
import { roomLight } from "./roomlight.js";
import { ball, loft, rod, weld } from "./shapes.js";
import { createTiers, farFrom, forms, tierAt } from "./tiers.js";

const COATS = [0xd98a44, 0x8d8a83, 0x2b2a2c, 0xf4efe4, 0xc9a273, 0x6a5342, 0xe6b98a, 0x55565a];
const EYES = [0x9dbb4e, 0xd9a93f, 0x7fb08a];
const SCALE = 1.5; // un peu plus gros que nature, pour rester visible d'en haut

const hex = (h) => new THREE.Color(h), tone = (k) => new THREE.Color(k, k, k), bare = (parts) => weld(parts.map(([g, p]) => (g.deleteAttribute("uv"), [g, p])));
/** Rayures du dos, plus pâles vers le ventre. */
const tabby = (rows) => (t, a) => tone((Math.sin(a) > -0.15 && Math.sin(t * rows + Math.cos(a * 2) * 0.7) > 0.5 ? 0.66 : 1) * (1 + 0.14 * Math.max(0, -Math.sin(a))));

// Le chat regarde vers -z. Origine du corps : le bassin.
const HIP = 0.27, BACK = 0.17, BONES = [0.128, 0.125]; // hauteur et recul du bassin ; longueurs des pattes
const bodyGeo = () => bare([[loft([[0, 0.02, 0.12, 0.02, 0.025], [0, 0.005, 0.085, 0.078, 0.085], [0, 0, 0, 0.1, 0.112], [0, -0.008, -0.14, 0.094, 0.106], [0, -0.002, -0.28, 0.092, 0.106], [0, 0.015, -0.38, 0.082, 0.094], [0, 0.06, -0.45, 0.066, 0.07], [0, 0.09, -0.48, 0.04, 0.04]], { seg: 18, steps: 6, color: tabby(48) }), null]]);
const ear = (s) => [[loft([[s * 0.062, 0.075, 0.005, 0.042, 0.02], [s * 0.07, 0.11, 0, 0.034, 0.014], [s * 0.078, 0.15, -0.002, 0.016, 0.008], [s * 0.081, 0.17, -0.002, 0.003, 0.003]], { seg: 10, steps: 3 }), tone(0.88)], [loft([[s * 0.063, 0.085, -0.016, 0.026, 0.006], [s * 0.071, 0.115, -0.012, 0.019, 0.005], [s * 0.078, 0.145, -0.008, 0.006, 0.003]], { seg: 8, steps: 3 }), new THREE.Color(1, 0.66, 0.62)]];
const headGeo = () => bare([
  [loft([[0, 0.02, 0.075, 0.02, 0.02], [0, 0.026, 0.045, 0.078, 0.075], [0, 0.026, -0.015, 0.108, 0.094], [0, 0.014, -0.075, 0.1, 0.082], [0, -0.002, -0.115, 0.066, 0.055], [0, -0.008, -0.135, 0.02, 0.02]], { seg: 20, steps: 5, color: (t, a) => tone(Math.sin(a) > 0.45 && Math.abs(Math.cos(a * 1) * 5 % 1) > 0.62 && t < 0.72 ? 0.68 : 1) }), null],
  [ball(0.034, -0.026, -0.018, -0.128, 1, 0.82, 0.8, 12), tone(1.2)], [ball(0.034, 0.026, -0.018, -0.128, 1, 0.82, 0.8, 12), tone(1.2)], [ball(0.026, 0, -0.042, -0.112, 1, 0.7, 0.9, 10), tone(1.16)], [ball(0.0115, 0, 0.0, -0.157, 1.3, 0.8, 0.8, 10), new THREE.Color(1.05, 0.5, 0.52)], [rod(0.0018, 0.0018, 0, -0.016, -0.156, 0.018, 4), tone(0.2)], ...ear(-1), ...ear(1),
  ...[-1, 1].flatMap((s) => [-0.12, 0.05, 0.22].map((r, k) => [rod(0.0011, 0.0004, 0, 0.055, 0, 0.11, 4).rotateZ(-s * (Math.PI / 2 - r)).rotateY(s * 0.3).translate(s * 0.045, -0.014 - k * 0.006, -0.138), tone(1.5)])),
]);
const faceGeo = () => bare([
  ...[-1, 1].flatMap((s) => [[ball(0.031, 0, 0, 0, 1, 1.06, 0.6, 16), 0xffffff], [ball(0.0155, 0, 0, -0.0135, 0.6, 1.5, 0.45, 12), hex(0x0c0a08)], [ball(0.0058, 0.008, 0.012, -0.0195, 1, 1, 0.5, 7), tone(2.6)]]
    .map(([g, k]) => [g.rotateX(0.16).rotateY(-s * 0.52).translate(s * 0.051, 0.037, -0.112), k])),
]);
const legGeos = () => ({
  fore: bare([[loft([[0, 0.05, 0.005, 0.03, 0.05], [0, 0, 0, 0.042, 0.056], [0, -0.07, 0, 0.032, 0.038], [0, -0.125, 0, 0.026, 0.029], [0, -0.14, 0, 0.012, 0.014]], { seg: 12, steps: 4, color: tabby(14) }), null]]),
  hind: bare([[loft([[0, 0.07, -0.005, 0.034, 0.075], [0, 0.01, -0.005, 0.05, 0.084], [0, -0.06, 0, 0.037, 0.055], [0, -0.125, 0, 0.025, 0.031], [0, -0.14, 0, 0.012, 0.015]], { seg: 12, steps: 4, color: tabby(14) }), null]]),
  low: bare([[loft([[0, 0.014, 0, 0.014, 0.016], [0, 0, 0, 0.026, 0.029], [0, -0.06, 0, 0.021, 0.022], [0, -0.1, -0.002, 0.024, 0.026], [0, -0.122, -0.012, 0.022, 0.03]], { seg: 12, steps: 3 }), null], ...[-0.014, 0.001, 0.016].map((x) => [ball(0.0125, x, -0.112, -0.034, 0.9, 0.85, 1.25, 8), tone(1.14)])]),
});
const tailGeo = () => bare([[loft([[0, 0, -0.018, 0.012, 0.012], [0, 0, 0, 0.027, 0.027], [0, 0, 0.05, 0.0265, 0.0265], [0, 0, 0.09, 0.025, 0.025], [0, 0, 0.114, 0.012, 0.012]], { seg: 12, steps: 4, color: (t) => tone(Math.sin(t * 13) > 0.35 ? 0.68 : 1) }), null]]);
const LEGS = [[-0.058, -0.355], [0.058, -0.355], [-0.062, 0.0], [0.062, 0.0]];

const POSES = {
  // y bassin, pitch buste redressé, fore/hind pied par rapport à l'aplomb debout, knee sens du genou arrière
  stand: { y: 0, pitch: 0, fore: 0, hind: 0.015, knee: -1, nod: 0, yaw: 0, tail: 0.75, curl: 0.35, wrap: 0, paw: 0 },
  sit: { y: -0.148, pitch: 0.55, fore: 0.05, hind: -0.13, knee: 1, nod: 0.45, yaw: 0, tail: -0.5, curl: 0.24, wrap: 0.75, paw: 0 },
  groom: { y: -0.148, pitch: 0.5, fore: 0.05, hind: -0.13, knee: 1, nod: 0.05, yaw: 0.25, tail: -0.46, curl: 0.24, wrap: 0.6, paw: 1 },
  loaf: { y: -0.158, pitch: 0.06, fore: -0.03, hind: -0.13, knee: 1, nod: 0.05, yaw: 0, tail: -0.36, curl: 0.18, wrap: 0.95, paw: 0 },
  sleep: { y: -0.166, pitch: -0.04, fore: -0.06, hind: -0.14, knee: 1, nod: -0.5, yaw: 0.7, tail: -0.36, curl: 0.18, wrap: 1.1, paw: 0 },
  // Sous les caresses : assis, la tête levée vers la main.
  purr: { y: -0.14, pitch: 0.6, fore: 0.05, hind: -0.13, knee: 1, nod: 0.3, yaw: 0, tail: -0.5, curl: 0.24, wrap: 0.55, paw: 0 },
};
const STRIDE = 0.4; // distance d'un tour de pas
const KEYS = Object.keys(POSES.stand);

/** max = nombre de chats au plus. */
export function createCats(max = 48) {
  const root = new THREE.Group(), coat = roomLight(fur(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95 }), { stretch: [7, 7, 2.2], depth: 0.003, shade: 0.3 }));
  const im = (geo, m, n, fine) => createTiers(root, forms(geo, SCALE, fine), m, n);
  const bodies = im(bodyGeo(), coat, max), heads = im(headGeo(), coat, max), faces = im(faceGeo(), roomLight(new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.25 })), max, true);
  const shape = legGeos(), fores = im(shape.fore, coat, max * 2), hinds = im(shape.hind, coat, max * 2), lows = im(shape.low, coat, max * 4), tails = im(tailGeo(), coat, max * 5);
  const parts = [[bodies, 1], [heads, 1], [faces, 1], [fores, 2], [hinds, 2], [lows, 4], [tails, 5]];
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
      for (let n = 0; n < 4; n++) lows.setColorAt(i * 4 + n, color), (n < 2 ? fores : hinds).setColorAt(i * 2 + (n % 2), color);
      for (let n = 0; n < 5; n++) tails.setColorAt(i * 5 + n, color);
      faces.setColorAt(i, color.setHex(EYES[c.coat % EYES.length]));
    });
    for (const [o, n] of parts) for (let i = cats.length * n; i < max * n; i++) o.tier(i, -1);
  }

  const lerp = THREE.MathUtils.lerp, frame = new THREE.Matrix4(), base = new THREE.Matrix4(), body = new THREE.Matrix4(), part = new THREE.Matrix4(), out = new THREE.Matrix4(), chain = new THREE.Matrix4();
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

  // ---------- caresses et courses (qui, où et quand : voir delights.js) ----------
  const PURR = 5.5; // secondes
  /** Le chat est pris par une caresse ou une course : il ne décide plus de sa promenade. */
  function taken(c, t, dt) {
    if (c.purr) {
      c.a += Math.atan2(Math.sin(c.purr.a - c.a), Math.cos(c.purr.a - c.a)) * (1 - Math.exp(-dt * 4));
      if (t > c.purr.until) (c.mode = c.purr.was), (c.until = Math.max(c.until, t + 3)), (c.purr = null);
      return true;
    }
    const e = c.errand;
    if (!e || c.mode === "walk") return Boolean(e);
    if (e.step === "aller") (c.mode = e.pose), (e.step = "sur place"), (e.until = t + e.stay), e.onThere?.();
    else if (e.step === "sur place") {
      c.a += Math.atan2(Math.sin(e.a - c.a), Math.cos(e.a - c.a)) * (1 - Math.exp(-dt * 3));
      if (t > e.until) (c.path = e.back), (c.mode = "walk"), (e.step = "retour");
    } else (c.errand = null), (c.mode = "sit"), (c.until = t + 5), e.onDone?.();
    return true;
  }
  /** Un bond, en arc de cercle, jusqu'à un point plus haut ou plus bas. */
  function leap(c, to, dt) {
    const l = (c.leap ??= { from: c.pos.clone(), k: 0 });
    l.k = Math.min(1, l.k + dt * 2.2);
    c.pos.lerpVectors(l.from, to, l.k * l.k * (3 - 2 * l.k)).y += Math.sin(l.k * Math.PI) * 0.3;
    if (l.k === 1) c.pos.copy(to), c.path.shift(), (c.leap = null);
  }

  function tick(t) {
    const dt = last === null ? 0.016 : Math.min(0.1, Math.max(0, t - last));
    last = t;
    if (!root.visible || !cats.length) return;
    cats.forEach((c, i) => {
      if (!taken(c, t, dt) && t > c.until) decide(c, t);
      let want = 0;
      if (c.mode === "walk") {
        const to = c.path[0];
        if (!to) (c.mode = "stand"), (c.until = t + 0.8 + rnd());
        else if (to.hop) leap(c, to, dt);
        else {
          dir.subVectors(to, c.pos);
          const d = dir.length();
          if (d < 0.12) c.path.shift();
          else {
            const yaw = Math.atan2(-dir.x, -dir.z), off = Math.atan2(Math.sin(yaw - c.a), Math.cos(yaw - c.a));
            c.a += off * (1 - Math.exp(-dt * 5));
            want = Math.abs(off) > 1.2 ? 0.2 : c.errand?.pace ?? (c.path.length > 1 || d > 1 ? 1.35 : 0.7); // il tourne avant d'avancer
            c.pos.addScaledVector(dir.divideScalar(d), Math.min(d, c.speed * dt));
          }
        }
      }
      c.speed += (want - c.speed) * (1 - Math.exp(-dt * 5));
      c.step += (c.speed * dt * Math.PI * 2) / (STRIDE * c.k);
      const goal = POSES[c.mode === "walk" ? "stand" : c.mode], k = 1 - Math.exp(-dt * 4), P = c.p;
      for (const key of KEYS) P[key] += (goal[key] - P[key]) * k;

      const go = Math.min(1, c.speed), breath = Math.sin(t * 1.7 + c.phase) * 0.006;
      base.compose(c.pos, q.setFromEuler(e.set(0, c.a, 0)), scl.setScalar(c.k));
      const tier = tierAt(farFrom(root, base), bodies.tierOf(i));
      if (tier !== bodies.tierOf(i)) for (const [o, n] of parts) for (let j = i * n; j < i * n + n; j++) o.tier(j, tier);
      body.multiplyMatrices(base, local(0, HIP + P.y + breath + Math.abs(Math.sin(c.step)) * 0.012 * go, BACK, P.pitch, 0, Math.sin(c.step) * 0.03 * go));
      bodies.setMatrixAt(i, body);
      // Tête : regarde autour, ou descend vers la patte pendant la toilette.
      const lick = P.paw * (0.5 + 0.5 * Math.sin(t * 6 + c.phase));
      const look = (c.mode === "sit" || c.mode === "stand" ? Math.sin(t * 0.5 + c.phase * 2) * 0.65 : 0) + P.yaw;
      out.multiplyMatrices(body, local(0, 0.125, -0.475, -P.nod - lick * 0.45 - P.paw * 0.5, look, 0));
      heads.setMatrixAt(i, out);
      // Les yeux se ferment en clignant et pendant le sommeil.
      const shut = c.mode === "sleep" || c.mode === "purr" || (c.mode === "loaf" && Math.sin(t * 0.3 + c.phase) > 0) || (t + c.phase) % 4.7 < 0.14;
      faces.setMatrixAt(i, chain.multiplyMatrices(out, local(0, shut ? 0.03 : 0, 0, 0, 0, 0, [1, shut ? 0.12 : 1, 1])));
      frame.compose(pos.set(0, HIP + P.y + breath, BACK), q.setFromEuler(e.set(P.pitch, 0, Math.sin(c.step) * 0.03 * go, "YXZ")), scl.setScalar(1));
      LEGS.forEach(([lx, lz], n) => {
        const front = n < 2, [fz, fy] = go > 0.02 ? footAt(c.step / (Math.PI * 2) + GAITS.marche.phase[n], STRIDE * go, 0.05 * go, GAITS.marche.duty) : [0, 0], raise = n === 1 ? P.paw : 0;
        v.set(lx, -0.045, lz).applyMatrix4(frame); // attache de la patte ; le pied, lui, reste au sol
        const z = lerp(BACK + lz + (front ? P.fore : P.hind) + fz - v.z, -0.12, raise), y = lerp(fy + 0.004 - v.y, 0.035 + 0.03 * Math.sin(t * 6 + c.phase), raise);
        const [up, down] = reachLeg(z, y, ...BONES, front ? -1 : P.knee), long = Math.min(1.12, Math.max(1, Math.hypot(z, y) / (BONES[0] + BONES[1])));
        out.multiplyMatrices(base, local(v.x, v.y, v.z, up, 0, 0, [1, long, 1]));
        (front ? fores : hinds).setMatrixAt(i * 2 + (n % 2), out);
        // La patte du bas garde le pied à plat.
        lows.setMatrixAt(i * 4 + n, chain.multiplyMatrices(out, local(0, -BONES[0], 0, down, 0, 0)));
      });
      // Queue en trois segments : dressée en marchant, enroulée autour des pattes une fois assis.
      const still = 1 - Math.min(1, P.wrap); // une queue posée au sol ne fait que balayer
      chain.multiplyMatrices(body, local(0, 0.045, 0.1, -P.pitch, 0, 0));
      chain.multiply(local(0, 0, 0, -P.tail - Math.sin(t * 1.3 + c.phase) * 0.12 * still, P.wrap * 0.75 + Math.sin(t * 1.1 + c.phase) * 0.2, 0));
      for (let n = 0; n < 5; n++) {
        tails.setMatrixAt(i * 5 + n, chain);
        if (n < 4) chain.multiply(local(0, 0, 0.09, -P.curl * 0.5, P.wrap * 0.44 + Math.sin(t * 1.6 + c.phase + n * 0.6) * 0.12, 0, 0.95));
      }
    });
    for (const [o] of parts) o.flush();
  }

  return {
    root,
    setHomes,
    tick,
    /** Un chat par son nom de lieu (id) : { pos, a, k, mode, home, coat… }, à lire seulement. */
    get: (id) => cats.find((c) => c.home.id === id) ?? null,
    /** Tous les chats, tels quels, sans rien copier. */
    each: (f) => cats.forEach(f),
    /** Caresse : il s'arrête, se tourne vers a et ronronne ; ensuite, il reprend ce qu'il faisait. */
    pet(id, t, a) {
      const c = cats.find((c) => c.home.id === id);
      if (!c || c.leap) return null;
      c.purr = { until: t + PURR, a, was: c.purr?.was ?? c.mode };
      c.mode = "purr";
      return c;
    },
    /**
     * Course : le chat suit way ([x, y, z, bond]), reste sur place stay secondes dans une pose, tourné vers a,
     * puis repart par back. pace = allure. Renvoie false s'il est déjà pris.
     */
    send(id, { way, back = [], a = 0, stay = 30, pose = "sleep", pace = 1.35, onThere, onDone }) {
      const c = cats.find((c) => c.home.id === id), points = (list) => list.map(([x, y, z, hop]) => Object.assign(new THREE.Vector3(x, y, z), { hop: Boolean(hop) }));
      if (!c || c.errand || c.purr) return false;
      c.errand = { step: "aller", back: points(back), a, stay, pose, pace, onThere, onDone, until: 0 };
      (c.path = points(way)), (c.mode = "walk");
      return true;
    },
    /** Fin de la course : il se lève et rentre. */
    recall(id) {
      const e = cats.find((c) => c.home.id === id)?.errand;
      if (e?.step === "sur place") e.until = 0;
      else if (e?.step === "aller") e.stay = 0;
    },
    /** Positions actuelles, pour les tests et les raccourcis. */
    get list() {
      return cats.map((c) => ({ id: c.home.id, x: c.pos.x, y: c.pos.y, z: c.pos.z, a: c.a, mode: c.mode }));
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
