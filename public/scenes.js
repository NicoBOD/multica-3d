// Les scènes de la surprise du jour (voir surprise.js) : une trentaine de secondes chacune, fabriquées
// au moment de les jouer et rangées ensuite. Une scène : { tick(u, dt, t) → encore ?, view() → [cible, caméra] }.
import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { animate, buildPerson } from "./avatar.js";
import { lanePath, rowAt } from "./floorplan.js";
import { SOLE } from "./poses.js";
import { roomLight } from "./roomlight.js";
import { ball, instances, loft, rod, weld } from "./shapes.js";
import { trail } from "./trail.js";

const bare = (parts) => weld(parts.map(([g, c]) => (g.deleteAttribute("uv"), [g, c])));
const paint = (extra) => roomLight(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, ...extra }));
const TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp, ease = (k) => ((k = clamp(k, 0, 1)), k * k * (3 - 2 * k));
const solid = (geo, m = paint()) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; return o; };
const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), color = new THREE.Color();
const matrix = (x, y, z, rx, ry, rz, s = 1) => m.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), typeof s === "number" ? scl.setScalar(s) : scl.set(...s));

// ---------- formes ----------
const croissant = (pale) => bare([
  [loft(Array.from({ length: 9 }, (_, i) => { const a = -1.25 + (i / 8) * 2.5, r = 0.028 + 0.05 * Math.sin((i / 8) * Math.PI) ** 0.8; return [Math.sin(a) * 0.15, 0.05, 0.1 - Math.cos(a) * 0.15, r, r * 0.9]; }), { seg: 14, steps: 4, bump: (t) => (pale ? 0 : Math.abs(Math.sin(t * 22)) * 0.16), color: (t, a) => color.setHex(pale ? 0xf3e3c2 : 0xd9923f).lerp(new THREE.Color(pale ? 0xe5c792 : 0xa85f22), Math.max(0, Math.sin(a)) * 0.6).clone() }), null],
  ...(pale ? Array.from({ length: 12 }, (_, i) => [ball(0.008, Math.sin(-1 + i * 0.18) * 0.15, 0.115, 0.1 - Math.cos(-1 + i * 0.18) * 0.15 + (i % 3 - 1) * 0.012, 1, 1, 1, 6), 0xffffff]) : []),
]);
const duck = () => bare([
  [loft([[0, 0.22, 0.27, 0.01, 0.01], [0, 0.2, 0.2, 0.07, 0.05], [0, 0.17, 0.08, 0.145, 0.12], [0, 0.165, -0.06, 0.16, 0.14], [0, 0.19, -0.17, 0.115, 0.115], [0, 0.22, -0.22, 0.03, 0.04]], { seg: 20, steps: 5 }), 0xffffff],
  [loft([[0, 0.2, -0.12, 0.07, 0.08], [0, 0.3, -0.16, 0.058, 0.062], [0, 0.36, -0.17, 0.06, 0.06]], { seg: 14, steps: 4 }), 0xffffff], [ball(0.093, 0, 0.415, -0.185, 1, 0.98, 1.04, 18), 0xffffff],
  [loft([[0, 0.4, -0.25, 0.036, 0.026], [0, 0.393, -0.3, 0.04, 0.016], [0, 0.392, -0.345, 0.034, 0.011], [0, 0.393, -0.36, 0.012, 0.006]], { seg: 12, steps: 3 }), 0xf29a2e],
  ...[-1, 1].flatMap((s) => [[ball(0.0155, s * 0.07, 0.435, -0.245, 0.7, 1.15, 0.9, 10), 0x1c1a18], [ball(0.005, s * 0.079, 0.442, -0.254, 1, 1, 1, 6), 0xffffff], [loft([[s * 0.145, 0.2, -0.1, 0.012, 0.05], [s * 0.165, 0.195, 0.02, 0.016, 0.075], [s * 0.14, 0.215, 0.15, 0.012, 0.04], [s * 0.11, 0.24, 0.215, 0.004, 0.006]], { seg: 10, steps: 4 }), 0xf0ece0]]),
]);
const paw = () => bare([[ball(0.045, 0, 0.012, -0.03, 0.85, 0.28, 1.25, 10), 0xf29a2e], [rod(0.01, 0.01, 0, 0.05, 0.01, 0.08, 6), 0xf29a2e]]);
/** Gâteau à deux étages, fraises et bougies (les flammes sont à part, elles dansent). */
const CANDLES = [[0, 0], [0.085, 0.02], [-0.08, 0.045], [0.03, -0.085], [-0.045, -0.07]];
const cake = () => bare([
  [rod(0.35, 0.33, 0, 0.012, 0, 0.024, 34), 0xf7f3ea], [rod(0.285, 0.285, 0, 0.1, 0, 0.15, 34), 0xf6c9b4], [rod(0.29, 0.29, 0, 0.18, 0, 0.03, 34), 0xfffaf0], [rod(0.17, 0.17, 0, 0.255, 0, 0.13, 28), 0xf9ddcf], [rod(0.176, 0.176, 0, 0.325, 0, 0.026, 28), 0xfffaf0],
  ...Array.from({ length: 16 }, (_, i) => [ball(0.026, Math.cos((i / 16) * TAU) * 0.28, 0.165 - (i % 3) * 0.012, Math.sin((i / 16) * TAU) * 0.28, 1, 1.35 + (i % 3) * 0.35, 0.7, 8), 0xfffaf0]), ...Array.from({ length: 9 }, (_, i) => [ball(0.026, Math.cos((i / 9) * TAU) * 0.23, 0.212, Math.sin((i / 9) * TAU) * 0.23, 1, 1.15, 1, 10), 0xe2453f]),
  ...Array.from({ length: 11 }, (_, i) => [ball(0.018, Math.cos((i / 11) * TAU) * 0.168, 0.316 - (i % 2) * 0.01, Math.sin((i / 11) * TAU) * 0.168, 1, 1.5, 0.7, 8), 0xfffaf0]), ...CANDLES.map(([x, z], i) => [rod(0.009, 0.009, x, 0.385, z, 0.1, 8), [0x5b8def, 0xf2b93b, 0x4fb4a0, 0xe9654f, 0x9b7fd1][i]]),
]);
const tray = () => bare([
  [new THREE.TorusGeometry(0.13, 0.035, 8, 22).rotateX(Math.PI / 2).translate(0, -0.03, 0), 0xb0382a], [rod(0.36, 0.33, 0, 0.012, 0, 0.026, 30), 0xb98a52], [new THREE.TorusGeometry(0.355, 0.022, 6, 32).rotateX(Math.PI / 2).translate(0, 0.036, 0), 0xa87842],
  ...Array.from({ length: 58 }, (_, i) => { const h = Math.floor((i / 58) * 4), k = (i * 2.4) % TAU, r = (0.29 - h * 0.07) * (0.3 + 0.7 * (((i * 7) % 10) / 10)); return [ball(0.036, 0, 0, 0, 1.55, 0.8, 0.85, 8).rotateY(k * 3).translate(Math.cos(k) * r, 0.055 + h * 0.045, Math.sin(k) * r), [0x5a2d16, 0x6f3a1c, 0x4a2413][i % 3]]; }),
]);
const falconBody = () => bare([
  [loft([[0, 0.0, 0.5, 0.075, 0.008], [0, 0, 0.36, 0.06, 0.02], [0, 0.0, 0.2, 0.07, 0.065], [0, 0, 0.02, 0.105, 0.105], [0, 0.015, -0.15, 0.1, 0.1], [0, 0.045, -0.25, 0.066, 0.07], [0, 0.055, -0.29, 0.03, 0.03]], { seg: 18, steps: 5, color: (t, a) => new THREE.Color(Math.sin(a) < 0 ? 0xf1e3c6 : 0x7a5a3e).lerp(new THREE.Color(0x4a3526), Math.sin(a) < 0 ? (Math.sin(t * 60) * Math.sin(a * 9) > 0.55 ? 0.6 : 0) : (Math.sin(t * 40) > 0.5 ? 0.35 : 0)) }), null],
  [ball(0.068, 0, 0.07, -0.285, 1, 0.95, 1.1, 16), 0x5d4431], [ball(0.05, 0, 0.045, -0.31, 1, 0.8, 1, 12), 0xf1e3c6], [loft([[0, 0.068, -0.34, 0.02, 0.022], [0, 0.066, -0.375, 0.015, 0.018], [0, 0.045, -0.395, 0.004, 0.008]], { seg: 9, steps: 3 }), 0x3b3a3c], [ball(0.018, 0, 0.078, -0.343, 1.1, 0.7, 0.8, 8), 0xf2c33d],
  ...[-1, 1].flatMap((s) => [[ball(0.0125, s * 0.05, 0.088, -0.325, 0.7, 1, 1, 8), 0x15110d], [rod(0.011, 0.014, s * 0.045, -0.11, 0.05, 0.1, 6), 0xf2c33d], [ball(0.022, s * 0.045, -0.165, 0.035, 1, 0.4, 1.5, 8), 0xf2c33d]]),
]);
const falconWing = (s) => bare([[loft([[0, 0, 0, 0.1, 0.022], [s * 0.25, 0.02, -0.05, 0.13, 0.018], [s * 0.55, 0.015, 0.01, 0.1, 0.012], [s * 0.85, 0, 0.12, 0.05, 0.007], [s * 1.02, -0.01, 0.21, 0.006, 0.003]], { seg: 14, steps: 5, color: (t, a) => new THREE.Color(Math.sin(a) < 0 ? 0xe4d2b0 : 0x7a5a3e).lerp(new THREE.Color(0x3a2a1f), clamp((t - 0.5) * 1.6, 0, 0.9)) }), null]]);
/** Cerf-volant souriant et sa queue de nœuds. */
function kite(colors) {
  const g = new THREE.Group(), [A, B, C, D] = [[0, 0.85], [0.62, 0.15], [0, -1.05], [-0.62, 0.15]], O = [0, 0.15];
  const panel = (a, b, c) => { const s = new THREE.Shape(); return s.moveTo(...a), s.lineTo(...b), s.lineTo(...c), s.closePath(), [new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false }).translate(0, 0, -0.006), 0]; };
  const cloth = [panel(A, B, O), panel(B, C, O), panel(C, D, O), panel(D, A, O)].map(([geo], i) => [geo, colors[i % colors.length]]);
  const face = [0.02, -0.02].flatMap((z) => [...[-1, 1].flatMap((s) => [[ball(0.055, s * 0.17, 0.2, z, 1, 1.25, 0.25, 12), 0x2b2622], [ball(0.05, s * 0.31, 0.06, z, 1, 0.65, 0.2, 10), 0xf58f8a]]), [new THREE.TorusGeometry(0.09, 0.018, 6, 16, Math.PI).rotateZ(Math.PI).translate(0, 0.08, z), 0x2b2622]]);
  g.add(solid(bare([...cloth, ...face, [rod(0.012, 0.012, 0, -0.1, -0.012, 1.9, 6), 0x9a6a3a], [rod(0.012, 0.012, 0, 0, -0.012, 1.24, 6).rotateZ(Math.PI / 2).translate(0, 0.15, 0), 0x9a6a3a]]), paint({ roughness: 0.9 })));
  const bows = instances(bare([...[-1, 1].map((s) => [new THREE.ConeGeometry(0.09, 0.17, 4).rotateZ(s * Math.PI / 2).translate(s * 0.085, 0, 0), 0xffffff]), [ball(0.03, 0, 0, 0, 1, 1, 1, 8), 0xffffff]]), paint({ roughness: 0.9 }), 9);
  for (let i = 0; i < 9; i++) bows.setColorAt(i, color.setHex(colors[i % colors.length]));
  const thread = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(24), 3)), new THREE.LineBasicMaterial({ color: 0xf6f1e4, transparent: true, opacity: 0.75 }));
  thread.frustumCulled = false;
  const root = new THREE.Group();
  root.add(g, bows, thread);
  return {
    root,
    /** (x, y, z) = place ; (dx, dz) = d'où vient le vent ; hand = main qui tient le fil. */
    place(x, y, z, dx, dz, t, hand, size = 1) {
      g.position.set(x, y, z), g.rotation.set(-0.45 + Math.sin(t * 1.7) * 0.1, Math.sin(t * 0.9) * 0.2, Math.sin(t * 1.3) * 0.16 - dx * 0.2), g.scale.setScalar(size);
      for (let i = 0; i < 9; i++) {
        const k = (i + 1) * 0.34 * size;
        bows.setMatrixAt(i, matrix(x + dx * k * 0.75 + Math.sin(t * 3 - i * 0.7) * 0.1 * i * 0.6, y - 1.0 * size - k * 0.55 + Math.cos(t * 2.3 - i * 0.6) * 0.09, z + dz * k * 0.75, 0, 0.3 * i, Math.sin(t * 3 - i) * 0.4, size));
      }
      bows.instanceMatrix.needsUpdate = true;
      const a = thread.geometry.attributes.position;
      for (let i = 0; i < 8; i++) { const k = i / 7; a.setXYZ(i, hand[0] + (x - hand[0]) * k, hand[1] + (y - 0.1 - hand[1]) * k - Math.sin(k * Math.PI) * 0.7, hand[2] + (z - hand[2]) * k); }
      a.needsUpdate = true;
    },
  };
}

// ---------- scènes ----------
export function createScenes(ctx, { cats, courier, stickers }) {
  const elev = ctx.elev, Y = elev + 0.15;
  /** Une bulle de texte au-dessus de quelqu'un qui n'est pas un agent. */
  function bubble(parent, y) {
    const o = new CSS2DObject(document.createElement("div"));
    o.element.className = "scene-say", o.center.set(0.5, 1), (o.visible = false), o.position.set(0, y, 0), parent.add(o);
    return (text) => ((o.visible = Boolean(text)), text && (o.element.textContent = text));
  }
  const office = () => {
    const s = ctx.sites()[0];
    return s && { s, p: s.p, x0: s.ox - s.p.W / 2, z0: s.oz - s.p.D / 2, front: s.oz - s.p.D / 2 + s.p.rows[0].lane };
  };
  /** Fait parler un ou deux agents libres, les plus proches de ce point. */
  function reply(words, x, z, t) {
    const near = [...ctx.avatars.values()].filter((av) => av.spot && !av.away && !av.path.length && !av.greetUntil && ["sofa", "chat", "idle", "desk"].includes(av.spot.kind)).sort((a, b) => Math.hypot(a.pos.x - x, a.pos.z - z) - Math.hypot(b.pos.x - x, b.pos.z - z));
    words.forEach((w, i) => near[i] && ctx.say(near[i], w, new THREE.Vector3(x, elev, z), t));
  }
  /** Une réplique, une seule fois, quand le moment est venu. */
  const once = () => { let done = false; return (now, ...said) => now && !done && ((done = true), reply(...said)); };
  const over = (x, z, high = 9, back = 16) => [[x, elev + 1, z], [x + 1.5, elev + high, z + back]];

  const SCENES = {
    /** Le chat du bureau se sert à la pause, file avec son butin et le mange dans un coin. */
    vol(root, o, pale) {
      const { p, x0, z0, s } = o, id = `bureau:${s.key}`, cat = cats.get(id), L = p.lounge;
      if (!cat) return null;
      if (cat.errand) cats.recall(id);
      const loot = solid(croissant(pale)), y = cat.home.start[1], row = rowAt(p, L.z + L.d - 1), door = [x0 + L.x + L.w / 2, y, z0 + p.rows[row].lane];
      loot.scale.setScalar(1.5), (loot.visible = false), root.add(loot);
      const hide = [L.x > p.W / 2 ? 9 : p.W - 9, row], lanes = (a, b) => lanePath(p, a[1], a[0], b[1], b[0]).map(([x, z]) => [x0 + x, y, z0 + z]);
      let step = "approche", eaten = 0;
      const set = (n) => () => (step = n);
      return {
        view: () => over(cat.pos.x + (hide[0] + x0 - cat.pos.x) * 0.3, door[2] - 1, 8, 12),
        tick(u, dt, t) {
          if (step === "approche" && cats.send(id, { way: [...lanes([cat.pos.x - x0, rowAt(p, cat.pos.z - z0 - 1)], [door[0] - x0, row]), [door[0], y + 0.05, door[2] - 2.6]], stay: 1.1, pose: "stand", pace: 2.9, a: 0, onThere: set("pris"), onDone: set("file") })) step = "vient";
          if (step === "pris") (loot.visible = true), reply([pale ? "Hé ! Ma corne de gazelle !" : "Hé ! Mon croissant !", "Au voleur !"], door[0], door[2] - 3, t), (step = "court");
          if (step === "file" && cats.send(id, { way: [door, ...lanes([door[0] - x0, row], hide)], stay: 11, pose: "loaf", pace: 3.6, a: 0.5, onThere: set("mange"), onDone: set("fini") })) step = "court";
          if (step === "mange") eaten += dt;
          // Dans la gueule en courant ; par terre, devant lui, pour manger.
          const on = step === "mange", far = (on ? 0.66 : 0.47) * cat.k, fx = -Math.sin(cat.a), fz = -Math.cos(cat.a);
          loot.position.set(cat.pos.x + fx * far, cat.pos.y + (on ? 0 : 0.34 * cat.k), cat.pos.z + fz * far), loot.rotation.y = cat.a + (on ? 0.8 : 0), loot.scale.setScalar(1.5 * Math.max(0.001, 1 - eaten / 9));
          if (on && Math.sin(t * 7) > 0.8) stickers.put("coeur", cat.pos.x, cat.pos.y + 1.2, cat.pos.z, 0.25, 0.9);
          if (cats.get(id) !== cat) return false;
          return u < 90 && step !== "fini";
        },
      };
    },
    croissant: (root, o) => SCENES.vol(root, o, false),
    gazelle: (root, o) => SCENES.vol(root, o, true),

    /** Une cane et cinq canetons à la queue leu leu, dont un qui traîne toujours. */
    canetons(root, o) {
      const { p, x0, z0 } = o, N = 6, bodies = instances(duck(), paint({ roughness: 0.85 }), N), feet = instances(paw(), paint(), N * 2);
      root.add(bodies, feet);
      for (let i = 0; i < N; i++) bodies.setColorAt(i, color.setHex(i ? 0xffdc6b : 0xffffff));
      const b = Math.min(1, p.rows.length - 1), way = trail(lanePath(p, 0, p.W - 2.4, b, 2.4).map(([x, z]) => [x0 + x, Y, z0 + z])), SPEED = 2.3, lag = new Float32Array(N);
      let d = 0, said = false;
      const base = new THREE.Matrix4(), turn = new Float32Array(N).fill(NaN);
      return {
        view: () => { const a = way.at(d + 4); return [[a.x, elev + 0.4, a.z], [a.x - 1.5, elev + 4.6, a.z + 7.5]]; },
        tick(u, dt, t) {
          d += SPEED * dt;
          for (let i = 0; i < N; i++) {
            lag[i] = i === N - 1 ? 0.7 + Math.max(0, Math.sin(t * 0.8)) * 1.5 : 0;
            const at = d - i * 0.78 - (i ? 0.25 : 0) - lag[i], w = way.at(at), k = i ? 1.02 : 1.75, on = ease(at / 0.8) * ease((way.length - at) / 0.8), beat = t * (i ? 15 : 9) + i, s = Math.sin(beat);
            turn[i] = Number.isNaN(turn[i]) ? w.a : turn[i] + Math.atan2(Math.sin(w.a - turn[i]), Math.cos(w.a - turn[i])) * (1 - Math.exp(-dt * 6));
            const a = turn[i];
            base.copy(matrix(w.x, w.y + 0.05 * k + Math.abs(s) * 0.02 * k, w.z, Math.sin(beat * 2) * 0.05, a, s * 0.15, k * on));
            bodies.setMatrixAt(i, base);
            for (const f of [0, 1]) {
              const go = Math.sin(beat + f * Math.PI);
              feet.setMatrixAt(i * 2 + f, matrix(0, 0, 0, 0, 0, 0).setPosition((f ? 0.06 : -0.06), -0.05 + Math.max(0, Math.cos(beat + f * Math.PI)) * 0.05, -go * 0.06).premultiply(base));
            }
          }
          bodies.instanceMatrix.needsUpdate = feet.instanceMatrix.needsUpdate = true;
          const here = way.at(d);
          if (!said && d > way.length * 0.35) (said = true), reply(ctx.muslim() ? ["Oh, des canetons ! Macha Allah.", "Laissez-les passer !"] : ["Oh, des canetons !", "Laissez-les passer !"], here.x, here.z, t);
          return d < way.length + 7;
        },
      };
    },

    /** Le cerf-volant d'un promeneur de la plage passe au-dessus de la terrasse. */
    "cerf-volant"(root, o) {
      const { s, p, front } = o, answer = once(), k = kite([0xd23a2a, 0xeda31a, 0x1c9c86, 0x2f66d8]);
      root.add(k.root);
      const at = (u) => [s.ox + p.W / 2 + 2 - u * ((p.W + 4) / 30), elev + 6 + Math.sin(u * 0.5) * 0.8, front + 2 + Math.sin(u * 0.37) * 1.5];
      return {
        view: () => { const [x, , z] = at(6); return [[x, elev + 4.8, z], [x + 1.5, elev + 5.8, z + 13]]; }, // de face : il passe devant les montagnes, au-dessus des étiquettes
        tick(u, _dt, t) {
          const [x, y, z] = at(u);
          k.place(x, y, z, 1, 0.15, t, [x - 3, 2.5, front + 38], 1.7 * ease(u / 1.5) * ease((30 - u) / 1.5) + 0.001);
          answer(u > 5, ["Regardez là-haut !"], x, z, t);
          return u < 30;
        },
      };
    },

    /** Un enfant traverse la terrasse en courant, son cerf-volant derrière lui. */
    enfant(root, o) {
      const { p, x0, z0 } = o, answer = once(), k = kite([0x1f7a52, 0xeeb02c, 0xfaf3e3, 0xb8402a]), kid = buildPerson({ id: "enfant-du-cerf-volant", name: "Adam", look: { outfit: "liso" } }, null), g = new THREE.Group(), SIZE = 0.66;
      g.add(kid.person, kid.skin), g.scale.setScalar(SIZE), root.add(g, k.root);
      const say = bubble(g, 2.75);
      const way = trail(lanePath(p, 0, 3, 0, p.W - 3).map(([x, z]) => [x0 + x, Y, z0 + z])), HALT = Math.min(23, way.length / 2); // l'allée de devant : rien ne le cache
      let d = 0, a = null, rest = 0;
      return {
        view: () => { const w = way.at(HALT); return [[w.x - 1.6, elev + 2.5, w.z], [w.x - 0.6, elev + 4.6, w.z + 12]]; },
        tick(u, dt, t) {
          const stop = d >= HALT && rest < 4, v = stop ? 0 : 3.6;
          if (stop) rest += dt;
          d += v * dt;
          const w = way.at(d), dx = Math.sin(w.a), dz = Math.cos(w.a);
          const face = stop ? Math.PI * 0.88 : w.a; // à l'arrêt, il se tourne vers nous
          a = a === null ? w.a : a + Math.atan2(Math.sin(face - a), Math.cos(face - a)) * (1 - Math.exp(-dt * 7));
          g.position.set(w.x, w.y + SOLE * SIZE, w.z), g.rotation.y = a;
          const on = ease(d / 1.2) * ease((way.length - d) / 1.2);
          g.scale.setScalar(SIZE * on + 0.001);
          animate(kid, stop ? "chat" : "walk", t * (stop ? 1 : 1.35), 1.7, { greet: stop ? { turn: 0 } : null });
          say(stop ? "Salam ! Il vole haut, hein ?" : null);
          answer(rest > 1.6, ["Wa aleykoum salam, champion !"], w.x, w.z, t);
          k.place(w.x + dx * 3.6 + Math.sin(t * 0.8) * 0.5, w.y + 5.2 + Math.sin(t * 1.1) * 0.3, w.z + dz * 3.6, dx, dz, t, [w.x, w.y + 1.1, w.z], 0.95 * on + 0.001);
          return d < way.length;
        },
      };
    },

    /** Le manchot apporte un gâteau à la pause ; on souffle les bougies. */
    gateau(root, o) {
      // Là où il y a le plus de monde : la pause, ou le repos.
      const { p, x0, z0 } = o, R = p.reception, crowd = (L) => [...ctx.avatars.values()].filter((av) => av.spot?.site === o.s && av.pos.x > x0 + L.x && av.pos.x < x0 + L.x + L.w && av.pos.z > z0 + L.z && av.pos.z < z0 + L.z + L.d).length;
      const L = [p.lounge, p.rest].filter((L) => !L.prayer && L.spots?.[0]?.kind === "sofa").sort((a, b) => crowd(b) - crowd(a))[0];
      if (!L) return null;
      const set = L.spots.slice(0, 4), cx = set.reduce((n, s) => n + s.x, 0) / 4, cz = set.reduce((n, s) => n + s.z, 0) / 4;
      const it = solid(cake()), flames = instances(new THREE.ConeGeometry(0.013, 0.05, 8).translate(0, 0.025, 0), new THREE.MeshBasicMaterial({ color: 0xffc04a }), CANDLES.length, { cast: false, receive: false });
      it.add(flames), root.add(it), (it.visible = false);
      const place = (x, y, z, a, k = 1) => ((it.visible = true), it.position.set(x, y, z), (it.rotation.y = a), it.scale.setScalar(k));
      const side = cx + (p.W - (L.x + L.w) > L.x ? 2.05 : -2.05), rowL = rowAt(p, L.z + L.d - 1), rowR = rowAt(p, R.z + R.d - 1), W = ([x, z], y = Y) => [x0 + x, y, z0 + z];
      const points = [W([R.x + R.w / 2, R.z + R.d - 1.2], elev + 0.18), ...lanePath(p, rowR, R.x + R.w / 2, rowL, side).map((c) => W(c)), W([side, L.z + L.d], elev + 0.18), W([side, cz], elev + 0.18), W([cx + Math.sign(side - cx) * 1.35, cz], elev + 0.18)];
      let at = null, blown = false;
      const ok = courier.bring({ points, face: side > cx ? Math.PI / 2 : -Math.PI / 2, gift: (x, y, z, a, k) => place(x, y, z, a, 0.9 * k), onGive: () => (at = -1) });
      if (!ok) return null;
      return {
        view: () => [[x0 + cx, elev + 0.8, z0 + cz], [x0 + cx + 2.6, elev + 5.2, z0 + cz + 6.4]],
        tick(u, dt, t) {
          if (at === -1) (at = u), reply(["Oh, un gâteau !", "Miam !", "Merci !"], x0 + cx, z0 + cz, t);
          if (at !== null) {
            const v = u - at, k = ease(v / 0.6), from = cx + Math.sign(side - cx) * 0.9;
            place(x0 + from + (cx - from) * k, elev + 0.72 + (0.505 - 0.72) * k + Math.sin(k * Math.PI) * 0.15, z0 + cz, 0.4, 0.9 + k * 0.25 - ease((v - 22) / 1.2) * 1.14);
            if (v > 9 && !blown) (blown = true), reply(["Pfffou !", "Bravo !"], x0 + cx, z0 + cz, t);
            if (v > 23.4) return false;
          }
          CANDLES.forEach(([x, z], i) => flames.setMatrixAt(i, matrix(x, 0.436, z, Math.sin(t * 9 + i) * 0.12, 0, Math.cos(t * 11 + i * 2) * 0.14, blown ? 0 : [1, 0.85 + Math.sin(t * 17 + i * 1.7) * 0.25, 1])));
          flames.instanceMatrix.needsUpdate = true;
          return u < 80;
        },
      };
    },

    /** Quelqu'un, à la pause, a trouvé un flacon de bulles de savon. */
    bulles(root, o) {
      const { p, x0, z0, front } = o, N = 34, who = [...ctx.avatars.values()].find((av) => av.spot && !av.path.length && ["sofa", "chat"].includes(av.spot.kind));
      const from = who ? [who.pos.x, elev + 1.5, who.pos.z] : [x0 + p.W / 2, elev + 1.3, front];
      const lot = instances(bare([[loft([[0, -0.1, 0, 0.004, 0.004], [0, -0.087, 0, 0.05, 0.05], [0, -0.05, 0, 0.087, 0.087], [0, 0, 0, 0.1, 0.1], [0, 0.05, 0, 0.087, 0.087], [0, 0.087, 0, 0.05, 0.05], [0, 0.1, 0, 0.004, 0.004]], { seg: 18, steps: 3, color: (t, a) => new THREE.Color().setHSL((0.5 + t * 0.45 + Math.sin(a) * 0.12) % 1, 0.75, 0.78) }), null]]), paint({ transparent: true, opacity: 0.52, roughness: 0.02, metalness: 0.25, depthWrite: false, emissive: 0xffffff, emissiveIntensity: 0.05 }), N, { cast: false, receive: false });
      const shine = instances(ball(0.016, -0.045, 0.052, 0.07, 1.5, 1, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }), N, { cast: false, receive: false });
      root.add(lot, shine);
      const h = (i, k) => (((Math.sin(i * 91.3 + k * 47.7) * 43758.5453) % 1) + 1) % 1;
      let said = false;
      return {
        view: () => [[from[0], elev + 2, from[2]], [from[0] + 2, elev + 6, from[2] + 10]],
        tick(u, dt, t) {
          if (!said && who) (said = true), ctx.say(who, "Regardez, des bulles !", null, t);
          for (let i = 0; i < N; i++) {
            const life = 9 + h(i, 1) * 5, v = u - i * 0.42, k = ease(v / 0.5) * (v > life ? 0 : v > life - 0.12 ? 1.25 : 1), a = h(i, 2) * TAU, r = 0.35 + v * (0.35 + h(i, 3) * 0.3), size = (0.7 + h(i, 4) * 1.5) * (v > 0 ? k : 0);
            matrix(from[0] + Math.cos(a) * r + Math.sin(t * 0.9 + i) * 0.2, from[1] + v * 0.27 + Math.sin(t * 1.3 + i * 2) * 0.12, from[2] + Math.sin(a) * r * 0.8 + 0.3, 0, 0, 0, [size * (1 + Math.sin(t * 5 + i) * 0.03), size * (1 - Math.sin(t * 5 + i) * 0.03), size]);
            lot.setMatrixAt(i, m), shine.setMatrixAt(i, m);
          }
          lot.instanceMatrix.needsUpdate = shine.instanceMatrix.needsUpdate = true;
          return u < N * 0.42 + 15;
        },
      };
    },

    /** Un marchand passe, son plateau sur la tête, et s'arrête devant le salon de thé. */
    dattes(root, o) {
      const { p, x0, z0 } = o, answer = once(), L = p.lounge, man = buildPerson({ id: "marchand-de-dattes", name: "Marchand de dattes" }, { wear: "barbe", outfit: "djellaba", hat: "nue" }), g = new THREE.Group(), load = solid(tray());
      g.add(man.person, man.skin, load), load.position.y = 2.24, root.add(g);
      const say = bubble(g, 2.95), row = rowAt(p, L.z + L.d - 1), mid = L.x + L.w / 2, start = mid > p.W / 2 ? 2.6 : p.W - 2.6, W = ([x, z]) => [x0 + x, Y, z0 + z];
      const come = trail(lanePath(p, 0, start, row, mid).map(W)), go = trail(lanePath(p, row, mid, 0, start > mid ? 2.6 : p.W - 2.6).map(W));
      let d = 0, a = null, step = "vient", since = 0;
      const fasting = () => ctx.rite()?.season === "ramadan" && !["iftar", "repas"].includes(ctx.rite()?.phase);
      return {
        view: () => over(x0 + mid, z0 + p.rows[row].lane, 7, 11),
        tick(u, dt, t) {
          const way = step === "part" ? go : come, there = step === "ici", left = way.length - d, v = there ? 0 : Math.min(2.7, 0.4 + left * 1.5);
          d += v * dt;
          const w = way.at(d), face = there ? 0 : w.a;
          a = a === null ? w.a : a + Math.atan2(Math.sin(face - a), Math.cos(face - a)) * (1 - Math.exp(-dt * 5));
          g.position.set(w.x, w.y + SOLE, w.z), g.rotation.y = a;
          const on = step === "vient" ? ease(d / 1.2) : step === "part" ? ease((left - 0.1) / 1.2) : 1;
          g.scale.setScalar(Math.max(0.001, on));
          animate(man, there ? "chat" : "walk", t * (there ? 1 : 0.85), 2.4, { greet: there && u - since < 2.5 ? { heart: true } : null, talking: there });
          load.rotation.set(Math.sin(t * 5) * 0.02 * Math.min(1, v), 0, Math.cos(t * 4) * 0.02 * Math.min(1, v));
          say(there ? (u - since < 4 ? "Salam aleykoum ! Dattes de Medjoul !" : fasting() ? "Gardez-les pour l’iftar !" : "Goûtez, c’est offert !") : null);
          if (step === "vient" && left < 0.03) (step = "ici"), (since = u);
          answer(there && u - since > 5.2, ["Barak Allahou fik !", "Macha Allah, quelles dattes !"], w.x, w.z - 3, t);
          if (there && u - since > 9) (step = "part"), (d = 0);
          return !(step === "part" && left < 0.15 && d > 1);
        },
      };
    },

    /** Un faucon tourne au-dessus de la terrasse, se pose sur le panneau de l'accueil, puis repart. */
    faucon(root, o) {
      const { p, x0, z0, s } = o, R = p.reception, bird = new THREE.Group(), coat = paint({ roughness: 0.85 });
      const wings = [-1, 1].map((k) => { const w = solid(falconWing(k), coat); return w.position.set(k * 0.06, 0.05, -0.05), w; });
      bird.add(solid(falconBody(), coat), ...wings), bird.scale.setScalar(1.9), (bird.rotation.order = "YXZ"), root.add(bird);
      const perch = new THREE.Vector3(x0 + R.x + R.w / 2 + 2.6, elev + 2.85 + 2.45 + 0.29, z0 + R.z + 0.3), mid = new THREE.Vector3(perch.x - 1, perch.y + 2.6, perch.z - 7), at = new THREE.Vector3(), was = new THREE.Vector3(), to = new THREE.Vector3();
      const ring = (u, out) => { const a = u * 0.85 + 1.2, r = 6.5 + 36 * Math.max(0, 1 - u / 5) ** 2; return out.set(mid.x + Math.cos(a) * r, mid.y + 9 * Math.max(0, 1 - u / 6) + Math.sin(u * 0.7) * 0.5, mid.z + Math.sin(a) * r * 0.62); };
      const LAND = 12, SIT = 15, OFF = 25, END = 31;
      let fold = 0, said = false;
      ring(0, was);
      return {
        view: () => [[perch.x - 0.8, elev + 5.7, perch.z], [perch.x + 1.4, elev + 6.2, perch.z + 8]],
        tick(u, dt, t) {
          if (u < LAND) ring(u, at);
          else if (u < SIT) { const k = ease((u - LAND) / (SIT - LAND)); ring(LAND + (u - LAND) * (1 - k), at).lerp(perch, k).y += Math.sin(k * Math.PI) * -0.6; }
          else if (u < OFF) at.copy(perch);
          else { const k = (u - OFF) / (END - OFF); at.copy(perch).add(to.set(-38 * k * k, 2 + 15 * k * k, 30 * k * k)); if (k < 0.12) at.y -= 2 * (1 - k / 0.12); }
          to.subVectors(at, was);
          const speed = to.length() / Math.max(dt, 1e-3), sit = u >= SIT - 0.35 && u < OFF;
          if (speed > 0.6) { const yaw = Math.atan2(-to.x, -to.z), off = Math.atan2(Math.sin(yaw - bird.rotation.y), Math.cos(yaw - bird.rotation.y)); (bird.rotation.y += off * (1 - Math.exp(-dt * 6))), (bird.rotation.z += (clamp(off * 3, -0.55, 0.55) - bird.rotation.z) * (1 - Math.exp(-dt * 3))); }
          if (sit) (bird.rotation.z *= 0.9), (bird.rotation.y += Math.atan2(Math.sin(Math.PI + Math.sin(t * 0.8) * 0.5 - bird.rotation.y), Math.cos(Math.PI + Math.sin(t * 0.8) * 0.5 - bird.rotation.y)) * (1 - Math.exp(-dt * 3)));
          was.copy(at), bird.position.copy(at);
          fold += ((sit ? 1 : 0) - fold) * (1 - Math.exp(-dt * 7));
          bird.rotation.x = fold * 0.62;
          // Il plane, et bat des ailes pour monter ou se poser ; posé, il les replie le long du corps.
          const beat = u > LAND + 1.4 && u < OFF + 3 ? 1 : Math.max(0, Math.sin(u * 0.9)) ** 3, flap = Math.sin(t * 13) * 0.6 * beat * (1 - fold) + 0.08;
          wings.forEach((w, i) => { const k = i ? 1 : -1; w.rotation.set(0, -k * fold * 1.42, k * flap * (1 - fold) - k * fold * 0.1), w.scale.set(1 - fold * 0.42, 1, 1 - fold * 0.2); });
          if (!said && sit) (said = true), reply(["Un faucon ! Macha Allah.", "Ne bougez plus…"], perch.x, perch.z + 5, t);
          return u < END;
        },
      };
    },
  };

  return {
    /** Prépare une scène dans son propre groupe, ou null si elle ne peut pas se jouer (bureau vide…). */
    make(id) {
      const o = office(), root = new THREE.Group(), scene = o && SCENES[id]?.(root, o);
      if (!scene) return null;
      ctx.scene.add(root);
      return {
        ...scene, root, site: o.s,
        end() {
          root.removeFromParent();
          root.traverse((x) => (x.isCSS2DObject && x.element.remove(), x.isInstancedMesh && x.dispose(), x.geometry?.dispose(), x.skeleton?.dispose(), [x.material ?? []].flat().forEach((k) => k.dispose())));
        },
      };
    },
  };
}
