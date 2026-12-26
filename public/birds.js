// Les mouettes : elles planent en rond au-dessus de la plage, battent des ailes par à-coups, et
// quelques-unes picorent près de l'eau. Elles regardent vers -z, comme tout ce qui vit ici.
import * as THREE from "three";
import { fur } from "./beasts.js";
import { hash } from "./people.js";
import { beachAt } from "./sea.js";
import { ball, loft, rod, weld } from "./shapes.js";
import { createTiers, farFrom, forms, tierAt } from "./tiers.js";

const C = (h) => new THREE.Color(h), GREY = C(0xa7b1b8), WHITE = C(0xfbfaf6), BLACK = C(0x23262a), BEAK = 0xe8982c;
const bare = (parts) => weld(parts.map(([g, c]) => (g.deleteAttribute("uv"), [g, c])));
const bodyShape = () => bare([
  [loft([[0, 0.01, -0.3, 0.012, 0.012], [0, 0.03, -0.27, 0.05, 0.052], [0, 0.035, -0.21, 0.062, 0.064], [0, 0.01, -0.13, 0.066, 0.07], [0, -0.01, 0, 0.09, 0.09], [0, 0, 0.13, 0.066, 0.062], [0, 0.015, 0.24, 0.04, 0.025], [0, 0.02, 0.36, 0.062, 0.008]], { seg: 16, steps: 5, color: (t, a) => WHITE.clone().lerp(GREY, t > 0.42 && t < 0.86 ? Math.max(0, Math.sin(a)) * 1.2 : 0) }), null],
  [loft([[0, 0.022, -0.3, 0.018, 0.02], [0, 0.018, -0.36, 0.013, 0.015], [0, 0.004, -0.4, 0.004, 0.006]], { seg: 8, steps: 3 }), BEAK], [ball(0.011, -0.045, 0.05, -0.255, 0.7, 1, 1, 8), 0x15120f], [ball(0.011, 0.045, 0.05, -0.255, 0.7, 1, 1, 8), 0x15120f],
]);
/** Aile droite ; la gauche est son miroir. */
const inner = () => bare([[loft([[0, 0, 0, 0.1, 0.02], [0.12, 0.012, -0.02, 0.105, 0.017], [0.28, 0.015, -0.035, 0.09, 0.012], [0.4, 0.01, -0.03, 0.08, 0.009]], { seg: 12, steps: 4, color: (t, a) => (Math.cos(a) > 0.75 ? WHITE : GREY) }), null]]);
const outer = () => bare([[loft([[-0.02, 0, 0, 0.079, 0.009], [0.14, 0.004, 0.02, 0.066, 0.008], [0.32, 0, 0.075, 0.042, 0.006], [0.46, -0.012, 0.14, 0.018, 0.004], [0.52, -0.02, 0.17, 0.003, 0.002]], { seg: 12, steps: 4, color: (t) => GREY.clone().lerp(BLACK, Math.min(1, Math.max(0, (t - 0.55) * 5))) }), null]]);
const legsShape = () => bare([-0.03, 0.03].flatMap((x) => [[rod(0.007, 0.007, x, -0.13, 0.03, 0.12, 6), BEAK], [ball(0.03, x, -0.192, 0.01, 0.9, 0.16, 1.3, 8), BEAK]]));

export function createBirds(root, { flying = 13, standing = 10 } = {}) {
  const n = flying + standing, paint = fur(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), { stretch: [4, 4, 1.4], depth: 0.002, shade: 0.12 }), left = paint.clone();
  left.onBeforeCompile = paint.onBeforeCompile, left.customProgramCacheKey = paint.customProgramCacheKey;
  const mirror = (g) => { const p = g.attributes.position, m = g.attributes.normal, i = g.index.array; for (let k = 0; k < p.count; k++) p.setX(k, -p.getX(k)), m.setX(k, -m.getX(k)); for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]]; return g; };
  const instances = (geo, m, count, fine = false) => createTiers(root, forms(geo, 1.5, fine), m, count);
  const bodies = instances(bodyShape(), paint, n), wings = [[inner(), 1], [mirror(inner()), -1]].map(([g, s]) => [instances(g, paint, n), instances(s > 0 ? outer() : mirror(outer()), paint, n), s]), legs = instances(legsShape(), paint, standing, true), all = [bodies, legs, ...wings.flatMap(([a, b]) => [a, b])];
  const flock = Array.from({ length: n }, (_, i) => {
    const h = hash(i * 5.3), k = hash(i * 9.1 + 2);
    return i < flying ? { x: -190 + ((i * 53 + h * 30) % 380), z: 74 + k * 26, r: 11 + h * 16, y: 8 + k * 15, v: 6.2 + h * 1.8, dir: i % 3 ? 1 : -1, ph: h * 40, s: 1.5 } : { x: -150 + ((i * 71 + h * 24) % 300), z: 77 + k * 5.5, a: h * 6.28, goal: h * 6.28, until: 0, ph: h * 40, s: 1.25, walk: 0, step: 0 };
  });
  const base = new THREE.Matrix4(), joint = new THREE.Matrix4(), part = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const at = (x, y, z, rx, ry, rz) => part.compose(p.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), one);
  let last = 0;
  return {
    set visible(on) {
      for (const o of all) o.visible = on;
    },
    tick(t) {
      const dt = Math.min(0.1, Math.max(0, t - last));
      last = t;
      flock.forEach((b, i) => {
        let near = 0, far = 0, sweep = 0;
        if (i < flying) {
          const g = (b.dir * b.v * t) / b.r + b.ph, x = b.x + Math.cos(g) * b.r * 1.5 + Math.sin(t * 0.07 + b.ph) * 18, z = b.z + Math.sin(g) * b.r * 0.7, vx = -Math.sin(g) * b.dir * 1.5, vz = Math.cos(g) * b.dir * 0.7, a = Math.atan2(-vx, -vz), side = Math.sign(-Math.cos(g) * Math.cos(a) + Math.sin(g) * Math.sin(a)) || 1;
          const beat = THREE.MathUtils.smoothstep(Math.sin(t * 0.55 + b.ph * 2), 0.1, 0.6), flap = Math.sin(t * 11 + b.ph);
          near = 0.2 + beat * flap * 0.55, far = -0.22 + beat * Math.sin(t * 11 + b.ph - 1) * 0.6;
          base.compose(p.set(x, b.y + Math.sin(t * 0.4 + b.ph) * 1.4 - beat * flap * 0.05, z), q.setFromEuler(e.set(0.04, a, -side * 0.3, "YXZ")), s3.setScalar(b.s));
        } else {
          // À terre : quelques pas, un coup de bec, un regard.
          if (t > b.until) (b.until = t + 2 + hash(t + i) * 5), (b.goal = hash(t * 1.7 + i) * 6.28), (b.walk = hash(t * 2.3 + i) > 0.55 ? 1 : 0);
          b.a += Math.atan2(Math.sin(b.goal - b.a), Math.cos(b.goal - b.a)) * Math.min(1, dt * 3);
          if (b.walk) (b.x -= Math.sin(b.a) * dt * 0.45), (b.z -= Math.cos(b.a) * dt * 0.45), (b.step += dt * 9);
          if (b.z > 83.5 || b.z < 75) (b.goal = b.z > 80 ? 0 : Math.PI), (b.z = Math.min(83.5, Math.max(75, b.z)));
          const peck = b.walk ? 0 : Math.max(0, Math.sin(t * 1.4 + b.ph)) ** 6;
          near = -0.5, far = -0.25, sweep = 1.25;
          base.compose(p.set(b.x, beachAt(b.x, b.z) + 0.2 * b.s, b.z), q.setFromEuler(e.set(0.16 - peck * 0.75 + (b.walk ? Math.sin(b.step) * 0.05 : 0), b.a, 0, "YXZ")), s3.setScalar(b.s));
        }
        const tier = tierAt(farFrom(root, base), bodies.tierOf(i));
        for (const o of all) o === legs ? i >= flying && o.tier(i - flying, tier) : o.tier(i, tier);
        if (i >= flying) legs.setMatrixAt(i - flying, base);
        bodies.setMatrixAt(i, base);
        for (const [a, b2, s] of wings) {
          joint.multiplyMatrices(base, at(s * 0.055, 0.045, -0.02, 0, -s * sweep, s * near));
          a.setMatrixAt(i, joint);
          joint.multiply(at(s * 0.4, 0.01, -0.03, 0, -s * (sweep ? -0.3 : 0.08), s * far));
          b2.setMatrixAt(i, joint);
        }
      });
      for (const o of all) o.flush();
    },
  };
}
