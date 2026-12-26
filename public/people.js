// Les gens de la ville, « instanciés » : une centaine de personnes pour une vingtaine de blocs à
// dessiner (passants, fidèles de la mosquée, marchands et clients du souk). Les gestes viennent de
// poses.js, les visages et les mains de features.js.
import * as THREE from "three";
import { beardShape, capShape, faceShape, fezShape, hairShape, handShape, headShape, hijabShape, hoodShape, shoeShape, handTurn } from "./features.js";
import { RIG } from "./poses.js";
import { robeSkirt, skirtTop } from "./robe.js";
import { ball, loft, slab, weld } from "./shapes.js";
import { finish } from "./stages.js";
import { createTiers, farFrom, forms, tierAt } from "./tiers.js";

const SKIN = [0xf1c9a5, 0xe0ac69, 0xc68642, 0xd9a066, 0x9a6236, 0xe8b88a];
const ROBES = [0xfaf6ec, 0xefe4cb, 0xd9c9a3, 0xb9a377, 0x8a9a72, 0x6b5a45, 0xf6f0e0, 0xcfc4ae, 0x5d6f7c, 0x8c5a42];
const BEARDS = [0x17120e, 0x2b1b0e, 0x3d2817, 0x17120e, 0x8a857d];
const VEILS = [0x8fae8a, 0xd8b98a, 0xb98a78, 0x7f8f74, 0xe5d7b8, 0xa8947a, 0x5f7a66, 0xc9a0a0, 0x6f86a0];
const HAIR = [0x1a130e, 0x2b1b0e, 0x4a2c17, 0x6b4423, 0x8b5a2b, 0x17120e];
const SHIRTS = [0xf4f0e6, 0xc9543f, 0x3f7fa8, 0xe2b04a, 0x4f8f66, 0x2f3b45, 0xdf8a4a, 0x7a5a8c, 0x3fa39a, 0xd97f96, 0x9fb7c9];
const PANTS = [0x2f3b52, 0x4a3a2c, 0x26303a, 0x5a6472, 0x6d5f4a, 0x3d5270];
const SHOES = [0x2a221c, 0xf1ece0, 0x6b4a30, 0xc98a4a, 0x3a4450];
/** Nombre stable de 0 à 1. */
export const hash = (n) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;
const pick = (list, h) => list[Math.floor(h * 9973) % list.length];

/** Qualité de l'image (0 = légère) : les gens n'y font pas d'ombre et ne sont dessinés que de près. */
let detail = 1;
const everyone = [];
let eased = false; // machine à la peine : ils disparaissent aussi plus tôt
export const peopleReach = () => (detail && !eased ? 230 : 115);
export const easePeople = (on) => (eased = on);
export function setPeopleDetail(d) {
  detail = d;
  for (const it of everyone) it.o.castShadow = it.cast && d > 0;
}

let shapes = null;
/** Formes communes à tous les groupes de gens : une seule copie en mémoire. */
const MAKERS = {
  // Buste : épaules, poitrine, taille ; la bande claire est la broderie de la djellaba.
  robe: () => loft([[0, 0.02, 0, 0.27, 0.23], [0, 0.18, 0, 0.29, 0.25], [0, 0.4, 0, 0.31, 0.245], [0, 0.58, 0, 0.315, 0.215], [0, 0.7, 0, 0.2, 0.16], [0, 0.78, 0, 0.115, 0.115]], { seg: 20, steps: 3, color: (t, a) => new THREE.Color().setScalar(Math.abs(a - Math.PI * 0.5) < 0.2 || Math.abs(a - Math.PI * 1.5) < 0.2 ? 1.12 : 1) }),
  shirt: () => loft([[0, -0.1, 0, 0.265, 0.2], [0, 0.05, 0, 0.268, 0.21], [0, 0.22, 0, 0.27, 0.215], [0, 0.42, 0, 0.3, 0.225], [0, 0.58, 0, 0.31, 0.205], [0, 0.69, 0, 0.2, 0.155], [0, 0.755, 0, 0.12, 0.12]], { seg: 16, steps: 3, color: (t) => new THREE.Color().setScalar(t < 0.05 || t > 0.95 ? 0.84 : 1) }),
  skirt: () => robeSkirt(24, { trim: 0.1 }), pelvis: () => ball(0.235, 0, -0.02, 0, 1, 0.72, 0.78, 14), limb: () => new THREE.CapsuleGeometry(0.1, 0.2, 3, 8), neck: () => new THREE.CylinderGeometry(0.095, 0.11, 0.2, 10),
  head: () => headShape(true), man: () => faceShape(false), lady: () => faceShape(true), left: () => handShape(-1), right: () => handShape(1), shoe: () => shoeShape(),
  beard: () => beardShape(0.04, true), cap: () => capShape(), fez: () => fezShape(), hijab: () => hijabShape(), hood: () => hoodShape(), court: () => hairShape("court", true), long: () => hairShape("long", true), boucle: () => hairShape("boucle", true), chignon: () => hairShape("chignon", true),
  pack: () => weld([[slab(0.4, 0.46, 0.2, 0.08, 0, 0.36, 0.31), 0xffffff], [slab(0.3, 0.2, 0.07, 0.04, 0, 0.27, 0.44), new THREE.Color(0.8, 0.8, 0.8)], ...[-1, 1].map((s) => [loft([[s * 0.17, 0.62, 0.2, 0.035, 0.012], [s * 0.19, 0.7, 0, 0.035, 0.012], [s * 0.19, 0.5, -0.235, 0.035, 0.012], [s * 0.18, 0.25, -0.2, 0.035, 0.012]], { seg: 5, steps: 3 }), new THREE.Color(0.75, 0.75, 0.75)])]),
  bag: () => weld([[slab(0.26, 0.3, 0.1, 0.04, 0, -0.42, 0), 0xffffff], [new THREE.TorusGeometry(0.1, 0.014, 6, 14, Math.PI).translate(0, -0.27, 0), new THREE.Color(0.7, 0.7, 0.7)]]),
};
const shape = () => finish(shapeSteps());
/** Les mêmes, une par étape (voir stages.js), avec leurs versions légères. */
export function* shapeSteps() {
  shapes ??= {};
  for (const k in MAKERS) if (!shapes[k]) forms((shapes[k] = MAKERS[k]())), yield;
  return shapes;
}

/**
 * people = [{ i, woman, child, casual, bare, hat, pack, bag }] : i règle les couleurs, casual = chemise
 * et pantalon au lieu de la robe, bare = pieds nus. draw(k, base, P) dessine la personne k (base = sa
 * matrice dans root, P = sa position), hide(k) la retire et flush() envoie le tout.
 */
export function createPeople(root, people, { bare = true } = {}) {
  const N = people.length, G = shape(), c = new THREE.Color(), all = [];
  const matter = (roughness, extra) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, ...extra }), cloth = matter(0.95), flesh = matter(0.6), hairy = matter(0.9, { side: THREE.DoubleSide }), eye = matter(0.35);
  const plain = new THREE.MeshStandardMaterial({ roughness: 0.95 }), skinny = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  const looks = people.map((p) => {
    const h = hash(p.i * 1.9 + 0.13), h2 = hash(p.i * 5.7 + 3.1), robe = !p.casual, veil = p.woman && (p.veil ?? robe);
    const main = p.child || !robe ? pick(SHIRTS, h) : p.woman ? pick(VEILS, h) : pick(ROBES, h), hat = p.hat ?? (robe && !p.woman ? (h2 > 0.86 ? "fez" : "cap") : null);
    return { h, robe, veil, hat, main, tone: robe && p.woman ? 0.74 : 1, skin: pick(SKIN, h2), hair: hat === "cap" || veil ? null : p.woman ? (h2 > 0.6 ? "long" : h2 > 0.3 ? "chignon" : "boucle") : h2 > 0.72 && !hat ? "boucle" : "court", beard: !p.woman && !p.child && (robe || h2 < 0.35) };
  });
  /** Une pièce, portée par les personnes que `who` retient ; per = nombre par personne ; fine = trop petite pour être vue de loin. */
  const part = (geo, material, who = () => true, { per = 1, tint = null, cast = true, fine = false } = {}) => {
    const users = people.map((_, k) => k).filter((k) => who(looks[k], people[k]));
    if (!users.length) return { at: () => -1 };
    const slot = new Int32Array(N).fill(-1), o = createTiers(root, forms(geo, 1, fine), material, users.length * per, { cast });
    users.forEach((k, j) => {
      slot[k] = j * per;
      for (let n = 0; tint && n < per; n++) tint(c, looks[k], people[k], n), o.setColorAt(j * per + n, c);
    });
    o.castShadow = cast && detail > 0;
    const it = { o, per, cast, at: (k) => slot[k] };
    all.push(it), everyone.push(it);
    return it;
  };
  const dress = (o, l) => o.setHex(l.main).multiplyScalar(l.tone), skin = (o, l) => o.setHex(l.skin), locks = (o, l, p) => o.setHex(pick(HAIR, hash(p.i * 2.3)));
  const under = (o, l, p) => (l.robe ? dress(o, l) : o.setHex(pick(PANTS, hash(p.i * 3.3))));
  const robes = part(G.robe, cloth, (l) => l.robe, { tint: dress }), shirts = part(G.shirt, cloth, (l) => !l.robe, { tint: dress }), skirts = part(G.skirt, cloth, (l) => l.robe, { tint: dress }), pelvis = part(G.pelvis, plain, (l) => !l.robe, { tint: under });
  // Quatre morceaux de bras, puis quatre de jambes.
  const limbs = part(G.limb, plain, undefined, { per: 8, tint: (o, l, p, n) => (n > 3 ? under(o, l, p) : n % 2 && !l.robe && l.h > 0.45 && !p.woman ? skin(o, l) : dress(o, l)) });
  const necks = part(G.neck, skinny, (l) => !l.veil, { tint: skin, cast: false, fine: true }), heads = part(G.head, flesh, undefined, { tint: skin });
  const men = part(G.man, eye, (l, p) => !p.woman, { cast: false, fine: true }), ladies = part(G.lady, eye, (l, p) => p.woman, { cast: false, fine: true }), lefts = part(G.left, flesh, undefined, { tint: skin, cast: false, fine: true }), rights = part(G.right, flesh, undefined, { tint: skin, cast: false, fine: true });
  const shoes = part(G.shoe, cloth, (l, p) => !(p.bare ?? bare), { per: 2, tint: (o, l, p) => o.setHex(pick(SHOES, hash(p.i * 4.1))) });
  const onHead = [men, ladies, heads, part(G.beard, hairy, (l) => l.beard, { tint: (o, l) => o.setHex(pick(BEARDS, l.h)), cast: false }), part(G.hijab, cloth, (l) => l.veil, { tint: (o, l) => (l.robe ? o.setHex(l.main) : o.setHex(pick(VEILS, l.h * 3.7))) }),
    part(G.cap, cloth, (l) => l.hat === "cap", { tint: (o, l) => o.setHex(l.h > 0.75 ? 0x2d4a3e : l.h > 0.5 ? 0xf0e6d0 : 0xfbfaf5) }), part(G.fez, cloth, (l) => l.hat === "fez", { tint: (o) => o.setHex(0xa52f2a) }),
    ...["court", "long", "boucle", "chignon"].map((k) => part(G[k], hairy, (l) => l.hair === k, { tint: locks }))];
  const onBody = [robes, shirts, part(G.hood, cloth, (l, p) => l.robe && !p.woman, { tint: dress }), part(G.pack, cloth, (l, p) => p.pack, { tint: (o, l, p) => o.setHex(pick(SHIRTS, hash(p.i * 7.7))) })];
  const bags = part(G.bag, cloth, (l, p) => p.bag, { tint: (o, l, p) => o.setHex(pick([0xb9824d, 0xd8b98a, 0x8c5a42, 0x5f7a66], hash(p.i * 6.1))) });

  const zero = new THREE.Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -60, 0), body = new THREE.Matrix4(), top = new THREE.Matrix4(), local = new THREE.Matrix4(), out = new THREE.Matrix4();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), pos = new THREE.Vector3(), scl = new THREE.Vector3(1, 1, 1), DOWN = new THREE.Vector3(0, -1, 0), d = new THREE.Vector3(), pole = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), low = new THREE.Vector3(), E = new THREE.Vector3();
  const mat = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => local.compose(pos.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, "YXZ")), scl.set(sx, sy, sz));
  const put = (it, k, m, n = 0) => {
    const s = it.at(k);
    if (s >= 0) it.o.setMatrixAt(s + n, m);
  };
  /** Un membre entre deux points du repère parent, d'épaisseur r. */
  const limb = (it, k, n, parent, a, b, r) => {
    d.subVectors(b, a);
    const l = d.length();
    local.compose(pos.copy(a).addScaledVector(d, 0.5), q.setFromUnitVectors(DOWN, d.divideScalar(l || 1)), scl.set(r / 0.1, l / 0.3, r / 0.1));
    put(it, k, out.multiplyMatrices(parent, local), n);
  };
  const tiers = new Int8Array(N).fill(-1);
  const rank = (k, t) => {
    if (tiers[k] === t) return;
    tiers[k] = t;
    for (const it of all) for (let n = 0, s = it.at(k); s >= 0 && n < it.per; n++) it.o.tier(s + n, t);
  };
  return {
    draw(k, base, P) {
      rank(k, tierAt(farFrom(root, base), tiers[k]));
      const l = looks[k], p = people[k], big = p.child ? 1.24 : 1;
      body.multiplyMatrices(base, mat(0, RIG.torsoY + P.y, P.z, -P.lean, P.twist, P.roll));
      for (const it of onBody) put(it, k, body);
      put(necks, k, out.multiplyMatrices(body, mat(0, 0.8, 0)));
      top.multiplyMatrices(body, mat(0, RIG.neckY + RIG.headUp * Math.cos(P.nod) * big, -RIG.headUp * Math.sin(P.nod), -P.nod, P.turn - P.twist * 0.7, P.tilt, 1.33 * big));
      for (const it of onHead) put(it, k, top);
      // Jambes : visibles avec un pantalon, ou assis en robe.
      const sat = Math.max(P.hl, P.hr) > 0.75, show = !l.robe || sat;
      if (l.robe) {
        if (sat) put(skirts, k, zero);
        else {
          // L'étoffe s'ouvre avec le pas et traîne un peu derrière.
          const y = skirtTop(P), stride = Math.abs(P.hl - P.hr);
          local.compose(pos.set(0, y, P.z), q.setFromEuler(e.set(-stride * 0.05, P.twist * 0.6, P.roll * 0.8, "YXZ")), scl.set(1, y - 0.05, 1 + stride * 0.32));
          put(skirts, k, out.multiplyMatrices(base, local));
        }
      } else put(pelvis, k, out.multiplyMatrices(base, mat(0, RIG.hipY + P.y + 0.04, P.z, -P.lean * 0.5, P.twist * 0.5)));
      const w = l.robe ? 0.125 : 0.125, thick = l.robe ? 0.155 : 0.108;
      for (const [n, s, h, kn] of [[0, -1, P.hl, P.kl], [1, 1, P.hr, P.kr]]) {
        const shin = h - kn, sp = P.splay * s;
        A.set(s * w, RIG.hipY + P.y, P.z), B.set(s * w + Math.sin(sp) * RIG.thigh, A.y - Math.cos(h) * RIG.thigh, A.z - Math.sin(h) * RIG.thigh), E.set(B.x + Math.sin(sp) * RIG.shin * 0.5, B.y - Math.cos(shin) * RIG.shin, B.z - Math.sin(shin) * RIG.shin);
        if (show) limb(limbs, k, 4 + n * 2, base, A, B, thick), limb(limbs, k, 5 + n * 2, base, B, low.lerpVectors(B, E, l.robe ? 0.94 : 0.8), thick * 0.88);
        else put(limbs, k, zero, 4 + n * 2), put(limbs, k, zero, 5 + n * 2);
        put(shoes, k, out.multiplyMatrices(base, mat(E.x, E.y + 0.03, E.z, shin - P.foot, 0, 0)), n);
      }
      // Bras : l'épaule et le coude suivent la main.
      const { upper: a, fore: b } = RIG, r = l.robe ? 0.093 : 0.073;
      for (const [n, s, x, y, z] of [[0, -1, P.lx, P.ly, P.lz], [1, 1, P.rx, P.ry, P.rz]]) {
        A.set(s * RIG.shoulderX * 0.9, RIG.shoulderY, 0), d.set(x, y, z).sub(A);
        const len = Math.min(Math.max(d.length(), 0.08), a + b - 0.002);
        d.normalize(), pole.set(s * 0.75, -0.55, 0.35).addScaledVector(d, -pole.dot(d)).normalize();
        const cos = (a * a + len * len - b * b) / (2 * a * len), sin = Math.sqrt(Math.max(0, 1 - cos * cos));
        E.copy(A).addScaledVector(d, len), B.copy(A).addScaledVector(d, a * cos).addScaledVector(pole, a * sin);
        limb(limbs, k, n * 2, body, A, B, r), limb(limbs, k, n * 2 + 1, body, B, E, r * (l.robe ? 1.06 : 0.86));
        d.subVectors(E, B).normalize();
        local.compose(E, handTurn(q, d, P.lean, s, P.palm, P.flat, n ? P.cr : P.cl), scl.set(1, 1, 1));
        put(n ? rights : lefts, k, out.multiplyMatrices(body, local));
        if (n) put(bags, k, out.multiplyMatrices(body, local.compose(E, q.setFromUnitVectors(DOWN, d), scl)));
      }
    },
    hide(k) {
      rank(k, -1);
    },
    flush() {
      for (const it of all) it.o.flush();
    },
    get visible() {
      return all[0]?.o.visible ?? false;
    },
    set visible(on) {
      for (const it of all) it.o.visible = on;
    },
  };
}
