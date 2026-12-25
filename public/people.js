// Silhouettes « instanciées » : des dizaines de personnes pour quelques blocs à dessiner (fidèles de
// la mosquée, marchands et passants du souk). Les gestes viennent de poses.js.
import * as THREE from "three";
import { join } from "./batch.js";
import { RIG } from "./poses.js";
import { robeSkirt, skirtTop } from "./robe.js";

const SKIN = [0xf1c9a5, 0xe0ac69, 0xc68642, 0xd9a066, 0x8d5524];
const ROBES = [0xfaf6ec, 0xefe4cb, 0xd9c9a3, 0xb9a377, 0x8a9a72, 0x6b5a45, 0xf6f0e0, 0xcfc4ae];
const BEARDS = [0x17120e, 0x2b1b0e, 0x3d2817, 0x17120e, 0x8a857d];
const VEILS = [0x8fae8a, 0xd8b98a, 0xb98a78, 0x7f8f74, 0xe5d7b8, 0xa8947a, 0x5f7a66];
/** Nombre stable de 0 à 1. */
export const hash = (n) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;

/**
 * people = [{ i, woman }] : i règle les couleurs. draw(k, base, P) dessine la personne k (base = sa
 * matrice dans root, P = sa position), hide(k) la retire et flush() envoie le tout.
 */
export function createPeople(root, people) {
  const N = people.length;
  const im = (geo, m, n = N) => {
    const o = new THREE.InstancedMesh(geo, m, n);
    o.castShadow = o.receiveShadow = true;
    o.frustumCulled = false;
    o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(o);
    return o;
  };
  const paint = (extra) => new THREE.MeshStandardMaterial({ color: 0xffffff, ...extra });
  const cloth = paint({ roughness: 0.95 });
  const torso = im(new THREE.CapsuleGeometry(0.31, 0.5, 3, 10).translate(0, 0.34, 0), cloth);
  const skirt = im(robeSkirt(10), cloth);
  const lap = im(new THREE.SphereGeometry(0.5, 12, 8), cloth);
  const arms = im(new THREE.CapsuleGeometry(0.085, 0.42, 3, 8), cloth, N * 2);
  const heads = im(new THREE.SphereGeometry(0.36, 14, 10), paint({ roughness: 0.6 }));
  const caps = im(new THREE.SphereGeometry(0.375, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.42), paint({ roughness: 0.9 }));
  const veils = im(new THREE.SphereGeometry(0.42, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.7).rotateX(1.12), paint({ roughness: 0.95, side: THREE.DoubleSide }));
  const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 10, 8).scale(sx, sy, sz).translate(x, y, z);
  const eyes = im(join([[ball(0.04, -0.12, 0.05, -0.338, 1, 1.15, 0.6), 0x17110c], [ball(0.04, 0.12, 0.05, -0.338, 1, 1.15, 0.6), 0x17110c]]), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }));
  const beards = im(ball(0.29, 0, -0.215, -0.105, 1, 0.64, 0.93), cloth);
  const all = [torso, skirt, lap, arms, heads, eyes, beards, caps, veils], c = new THREE.Color();
  people.forEach((p, k) => {
    const h = hash(p.i * 1.9), robe = p.woman ? VEILS[Math.floor(h * 97) % VEILS.length] : ROBES[Math.floor(h * 97) % ROBES.length];
    c.setHex(robe).multiplyScalar(p.woman ? 0.72 : 1);
    for (const o of [torso, skirt, lap]) o.setColorAt(k, c);
    arms.setColorAt(k * 2, c), arms.setColorAt(k * 2 + 1, c);
    heads.setColorAt(k, c.setHex(SKIN[Math.floor(h * 53) % SKIN.length]));
    caps.setColorAt(k, c.setHex(h > 0.75 ? 0x2d4a3e : h > 0.5 ? 0xf0e6d0 : 0xfbfaf5));
    beards.setColorAt(k, c.setHex(BEARDS[Math.floor(h * 31) % BEARDS.length]));
    veils.setColorAt(k, c.setHex(robe));
  });

  const zero = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -60, 0);
  const body = new THREE.Matrix4(), part = new THREE.Matrix4(), out = new THREE.Matrix4();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), hand = new THREE.Vector3(), sh = new THREE.Vector3(), d = new THREE.Vector3();
  const place = (o, i, parent, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => o.setMatrixAt(i, out.multiplyMatrices(parent, part.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), scl.set(sx, sy, sz))));
  return {
    draw(k, base, P) {
      const p = people[k];
      torso.setMatrixAt(k, body.multiplyMatrices(base, part.compose(pos.set(0, RIG.torsoY + P.y, P.z), q.setFromEuler(e.set(-P.lean, P.twist, P.roll)), scl.set(1, 1, 1))));
      if (P.hl > 0.75) skirt.setMatrixAt(k, zero), place(lap, k, base, 0, RIG.hipY + P.y - 0.07, P.z - 0.2, 0, 0, 0, 0.82, 0.42, 1.25);
      else place(skirt, k, base, 0, skirtTop(P), P.z, 0, 0, 0, 1, skirtTop(P) - 0.06, 1 + Math.abs(P.hl - P.hr) * 0.3), lap.setMatrixAt(k, zero);
      const hy = RIG.neckY + RIG.headUp * Math.cos(P.nod), hz = -RIG.headUp * Math.sin(P.nod);
      place(heads, k, body, 0, hy, hz, -P.nod, P.turn, P.tilt);
      place(eyes, k, body, 0, hy, hz, -P.nod, P.turn, P.tilt);
      if (!p.woman) place(beards, k, body, 0, hy, hz, -P.nod, P.turn, P.tilt);
      else beards.setMatrixAt(k, zero);
      place(p.woman ? veils : caps, k, body, 0, hy + (p.woman ? 0 : 0.02), hz, -P.nod, P.turn, P.tilt);
      (p.woman ? caps : veils).setMatrixAt(k, zero);
      for (const [n, side, x, y, z] of [[0, -1, P.lx, P.ly, P.lz], [1, 1, P.rx, P.ry, P.rz]]) {
        sh.set(side * RIG.shoulderX, RIG.shoulderY, 0);
        d.subVectors(hand.set(x, y, z), sh);
        const len = d.length();
        part.compose(pos.copy(sh).addScaledVector(d, 0.5), q.setFromUnitVectors(up, d.normalize()), scl.set(1, len / 0.56, 1));
        arms.setMatrixAt(k * 2 + n, out.multiplyMatrices(body, part));
      }
    },
    hide(k) {
      for (const o of all) if (o !== arms) o.setMatrixAt(k, zero);
      arms.setMatrixAt(k * 2, zero), arms.setMatrixAt(k * 2 + 1, zero);
    },
    flush() {
      for (const o of all) o.instanceMatrix.needsUpdate = true;
    },
  };
}
