// Personnages humains : corps articulé (taille, coudes, genoux, nuque) animé par poses.js.
import * as THREE from "three";
import { OUTFITS, outfitTexture, sleeveColor } from "./looks.js";
import { BAREFOOT, ON_SEAT, RIG, actPose, ease, heartPose, mixPose, newPose, sitOn, walkPose, wavePose } from "./poses.js";
import { dressMuslim } from "./muslim.js";
import { readingSet } from "./quran.js";
import { teaSet } from "./teapot.js";
import { skin } from "./batch.js";
import { robeSkirt, skirtTop } from "./robe.js";

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const at = (o, x, y, z) => (o.position.set(x, y, z), o);
const SKIN = [0xf1c9a5, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xd9a066];
const HAIR = [0x2b1b0e, 0x4a2c17, 0x0f0f0f, 0x8b5a2b, 0xb98b5b, 0x6e6e6e];
const PANTS = [0x2f3b52, 0x3e2f24, 0x1f2933, 0x4b5563, 0x24324a];

export function hueOf(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return (h % 360) / 360;
}

// Formes partagées par tous les personnages (une seule copie en mémoire).
const GEO = {
  body: new THREE.CapsuleGeometry(0.3, 0.5, 4, 14),
  head: new THREE.SphereGeometry(0.27, 24, 18),
  hair: new THREE.SphereGeometry(0.285, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
  eye: new THREE.SphereGeometry(0.035, 10, 8),
  smile: new THREE.TorusGeometry(0.05, 0.009, 6, 12, Math.PI),
  neck: new THREE.CylinderGeometry(0.09, 0.1, 0.14, 10),
  leg: new THREE.CapsuleGeometry(0.095, 0.2, 3, 10),
  robeLeg: new THREE.CapsuleGeometry(0.155, 0.13, 3, 12),
  skirt: robeSkirt(14),
  shoe: new THREE.BoxGeometry(0.2, 0.1, 0.34),
  arm: new THREE.CapsuleGeometry(0.07, 0.19, 3, 10),
  sleeve: new THREE.CapsuleGeometry(0.088, 0.17, 3, 10),
  hand: new THREE.SphereGeometry(0.075, 10, 8),
  finger: new THREE.CapsuleGeometry(0.022, 0.09, 2, 6),
  ring: new THREE.RingGeometry(0.45, 0.6, 32),
};
const mesh = (geo, m, cast = true) => {
  const o = new THREE.Mesh(geo, m);
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
};

/** Construit un humain. muslim = { wear: "barbe" | "hijab", outfit, hat } (voir wardrobe.js) ou null. */
export function buildPerson(agent, muslim) {
  const h = hueOf(agent.name);
  const hue = new THREE.Color().setHSL(h, 0.55, 0.55);
  const look = agent.look ?? {};
  const outfit = OUTFITS[look.outfit] ? look.outfit : "liso";
  const pick = (arr, k) => arr[Math.floor(((h * 997 + k) % 1) * arr.length) % arr.length];
  const skinMat = mat(look.skin ?? pick(SKIN, 0.13), { roughness: 0.6 });
  const hairMat = mat(look.hair ?? pick(HAIR, 0.71), { roughness: 0.9 });
  const shoeMat = mat(0x1a1a1a, { roughness: 0.5 }), sockMat = mat(0xf3efe4);
  const robe = Boolean(muslim);
  const bodyMat = robe ? mat(0xffffff, { roughness: 0.9 }) : mat(0xffffff, { map: outfitTexture(outfit, hue) });
  const sleeveMat = robe ? bodyMat : mat(sleeveColor(outfit, hue));
  const legMat = robe ? bodyMat : mat(OUTFITS[outfit].pants ?? pick(PANTS, 0.37));

  const person = new THREE.Group();
  const leg = (x) => {
    const hip = at(new THREE.Group(), x, RIG.hipY, 0);
    const knee = at(new THREE.Group(), 0, -RIG.thigh, 0);
    const foot = at(new THREE.Group(), 0, -RIG.shin, 0);
    const geo = robe ? GEO.robeLeg : GEO.leg;
    hip.add(at(mesh(geo, legMat), 0, -RIG.thigh / 2, 0), knee);
    knee.add(at(mesh(geo, legMat), 0, -RIG.shin / 2 + (robe ? 0.02 : 0), 0), foot);
    const shoe = at(mesh(GEO.shoe, shoeMat), 0, -0.02, -0.07);
    const sock = at(mesh(GEO.shoe, sockMat), 0, -0.02, -0.07);
    foot.add(shoe, sock);
    person.add(hip);
    return { hip, knee, foot, shoe, sock };
  };
  let skirt = null;
  if (robe) {
    skirt = at(mesh(GEO.skirt, bodyMat), 0, RIG.hipY + 0.2, 0);
    person.add(skirt);
  }
  const legs = [leg(robe ? -0.125 : -0.14), leg(robe ? 0.125 : 0.14)];

  const torso = at(new THREE.Group(), 0, RIG.torsoY, 0);
  person.add(torso);
  const body = at(mesh(GEO.body, bodyMat), 0, 0.34, 0);
  torso.add(body, at(mesh(GEO.neck, skinMat, false), 0, 0.75, 0));
  const arm = (side) => {
    const shoulder = at(new THREE.Group(), side * RIG.shoulderX, RIG.shoulderY, 0);
    const elbow = at(new THREE.Group(), 0, -RIG.upper, 0);
    const geo = robe ? GEO.sleeve : GEO.arm;
    shoulder.add(at(mesh(geo, sleeveMat), 0, -RIG.upper / 2, 0), elbow);
    const hand = at(mesh(GEO.hand, skinMat), 0, -RIG.fore, 0);
    hand.scale.set(1, 1.25, 0.7);
    elbow.add(at(mesh(geo, sleeveMat), 0, -RIG.fore / 2 + 0.02, 0), hand);
    torso.add(shoulder);
    return { shoulder, elbow, hand, side };
  };
  const arms = [arm(-1), arm(1)];
  const finger = at(mesh(GEO.finger, skinMat, false), 0, -0.13, -0.02);
  arms[1].hand.add(finger);

  const neck = at(new THREE.Group(), 0, RIG.neckY, 0);
  torso.add(neck);
  const head = at(mesh(GEO.head, skinMat), 0, RIG.headUp, 0);
  head.scale.setScalar(1.35); // proportions « chibi »
  neck.add(head);
  const hair = mesh(GEO.hair, hairMat);
  hair.rotation.x = 0.46; // dégage les yeux, descend sur la nuque
  head.add(hair);
  const eyeMat = mat(0x111111, { roughness: 0.3 });
  const eyes = [-0.09, 0.09].map((x) => at(mesh(GEO.eye, eyeMat, false), x, 0.03, -0.24));
  const smile = at(mesh(GEO.smile, mat(0x8a3b35, { roughness: 0.6 }), false), 0, -0.06, -0.262);
  smile.rotation.set(-0.2, 0, Math.PI);
  head.add(...eyes, smile);

  const av = { person, torso, neck, head, hair, smile, body, legs, skirt, arms, finger, eyes, bodyMat, skinMat, hairMat, robe, hue: h, held: Math.floor(h * 977) % 3 === 0, color: new THREE.Color(0xffffff) };
  if (muslim) dressMuslim(av, muslim, h);
  // Une seule pièce à dessiner par personnage, qui suit ces articulations.
  av.skin = skin(person, [person, torso, neck, ...legs.flatMap((l) => [l.hip, l.knee, l.foot, l.shoe, l.sock]), ...arms.flatMap((a) => [a.shoulder, a.elbow]), ...eyes, finger, ...(skirt ? [skirt] : [])]);
  Object.assign(av, { cur: newPose(), from: newPose(), goal: newPose(), kind: null, since: 0, blend: 0.4 });
  return av;
}

// ---------------- Application d'un geste ----------------

const DOWN = new THREE.Vector3(0, -1, 0);
const dir = new THREE.Vector3(), pole = new THREE.Vector3(), elbowAt = new THREE.Vector3(), foreDir = new THREE.Vector3();
const qUpper = new THREE.Quaternion(), qFore = new THREE.Quaternion();

/** Place la main à (x, y, z) dans le repère du buste : l'épaule et le coude suivent. */
function reach({ shoulder, elbow, side }, x, y, z) {
  const { upper: a, fore: b } = RIG;
  dir.set(x - side * RIG.shoulderX, y - RIG.shoulderY, z);
  const d = Math.min(Math.max(dir.length(), 0.08), a + b - 0.002);
  dir.normalize();
  // Le coude part vers le bas, l'extérieur et un peu l'arrière.
  pole.set(side * 0.75, -0.55, 0.35).addScaledVector(dir, -pole.dot(dir));
  if (pole.lengthSq() < 1e-4) pole.set(side, 0, 0);
  pole.normalize();
  const cos = (a * a + d * d - b * b) / (2 * a * d);
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  elbowAt.copy(dir).multiplyScalar(cos).addScaledVector(pole, sin); // direction du bras
  foreDir.copy(dir).multiplyScalar(d).addScaledVector(elbowAt, -a).normalize();
  qUpper.setFromUnitVectors(DOWN, elbowAt);
  qFore.setFromUnitVectors(DOWN, foreDir);
  shoulder.quaternion.copy(qUpper);
  elbow.quaternion.copy(qUpper.invert().multiply(qFore));
}

function apply(av, p) {
  av.person.position.set(0, p.y, p.z);
  av.torso.rotation.set(-p.lean, p.twist, p.roll);
  av.neck.rotation.set(-p.nod, p.turn - p.twist * 0.7, p.tilt);
  const [l, r] = av.legs;
  l.hip.rotation.set(p.hl, 0, -p.splay);
  r.hip.rotation.set(p.hr, 0, p.splay);
  l.knee.rotation.x = -p.kl;
  r.knee.rotation.x = -p.kr;
  l.foot.rotation.x = r.foot.rotation.x = -p.foot;
  if (av.skirt) {
    // Le tissu tombe jusqu'au sol et disparaît sous les cuisses en position assise.
    const flat = ease((Math.max(p.hl, p.hr) - 0.75) / 0.4);
    const top = skirtTop(p), h = (top - 0.06) * (1 - flat);
    av.skirt.position.y = top - p.y;
    av.skirt.scale.set(h > 0.05 ? 1 : 0.01, Math.max(h, 0.01), 1 + Math.abs(p.hl - p.hr) * 0.22);
  }
  reach(av.arms[0], p.lx, p.ly, p.lz);
  reach(av.arms[1], p.rx, p.ry, p.rz);
  show(av.finger, p.finger > 0.6);
  if (p.book > 0.01) av.reading ??= readingSet(av, av.held, Math.floor(av.hue * 97));
  av.reading?.show(ease(p.book), p.page);
  if (p.tea > 0.01) av.tea ??= teaSet(av);
  av.tea?.show(p);
}

/** Montre ou cache un détail du personnage (réduit à presque rien plutôt que retiré). */
const show = (o, on) => o.scale.setScalar(on ? 1 : 0.001);

const BOOKS = new Set(["quran", "teach", "study"]); // gestes faits avec un livre

/**
 * Anime le personnage. kind = geste ("walk", "desk", "pray"…). Chaque changement de geste
 * est fondu en douceur ; greet = { turn, heart } pendant un salut ; clock = horloge propre au
 * geste (prière en commun) et rakaas = longueur de la prière ; seat = hauteur du siège au-dessus du sol.
 */
export function animate(av, kind, t, seed, { talking = false, greet = null, clock = t, rakaas, seat = null } = {}) {
  if (kind !== av.kind) {
    Object.assign(av.from, av.cur);
    av.since = t;
    av.blend = av.kind === null ? 0 : kind === "walk" ? 0.25 : BAREFOOT.has(kind) || BAREFOOT.has(av.kind) ? 1 : 0.5;
    av.kind = kind;
    // Sans chaussures sur le tapis de prière.
    const bare = BAREFOOT.has(kind) || kind === "wash";
    for (const l of av.legs) show(l.shoe, !bare), show(l.sock, bare);
  }
  const g = av.goal;
  if (kind === "walk") walkPose(g, t, seed, av.robe);
  else actPose(g, kind, clock, seed, BOOKS.has(kind) ? av.held : rakaas ?? talking);
  if (seat != null && ON_SEAT.has(kind)) sitOn(g, kind, seat, av.robe);
  const wave = ease(greet ? 1 : 0);
  av.wave = (av.wave ?? 0) + (wave - (av.wave ?? 0)) * 0.18;
  if (av.wave > 0.01) {
    if (greet) av.lastGreet = greet;
    Object.assign(av.tmp ??= newPose(), g);
    (av.lastGreet?.heart ? heartPose : wavePose)(av.tmp, t, av.lastGreet?.turn ?? 0);
    mixPose(g, g, av.tmp, av.wave);
  }
  const k = av.blend ? ease((t - av.since) / av.blend) : 1;
  apply(av, k < 1 ? mixPose(av.cur, av.from, g, k) : Object.assign(av.cur, g));
  // Clignement des yeux, à un rythme propre à chacun.
  const blink = (t + seed * 3.1) % (3.4 + (seed % 2.3));
  const shut = kind === "sleep" || blink < 0.13;
  for (const e of av.eyes) e.scale.y = shut ? 0.12 : 1;
}
