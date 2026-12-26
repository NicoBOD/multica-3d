// Personnages humains : corps articulé (taille, coudes, genoux, nuque) animé par poses.js.
import * as THREE from "three";
import { OUTFITS, outfitTexture, sleeveColor } from "./looks.js";
import { BAREFOOT, ON_SEAT, RIG, actPose, clapPose, ease, heartPose, mixPose, newPose, sitOn, walkPose, wavePose } from "./poses.js";
import { dressMuslim } from "./muslim.js";
import { readingSet } from "./quran.js";
import { teaSet } from "./teapot.js";
import { skin } from "./batch.js";
import { robeSkirt, skirtTop } from "./robe.js";
import { armWeights, lap, lapWeights, legWeights, pelvis, robeTorso, shirtTorso, skirtWeights, sleeve, trouser } from "./body.js";
import { EYE, EYES, EYE_SCALE, browShape, fistShape, globeShape, hairShape, handShape, handTurn, headShape, irisShape, lidShape, mouthShape, shoeShape, talkShape, traitsOf } from "./features.js";
import { faceOf } from "./expression.js";
import { giveTool } from "./props.js";
import { toolOf } from "./trade.js";
import { ball } from "./shapes.js";

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
const at = (o, x, y, z) => (o.position.set(x, y, z), o);
const SKIN = [0xf3c5a6, 0xe2a97a, 0xc58558, 0x8c5535, 0xffd8bc, 0xda9f70];
const HAIR = [0x2b1b0e, 0x4a2c17, 0x1b1512, 0x8b5a2b, 0xb98b5b, 0x6e6e6e];
const SHOES = [0x231d19, 0xf1ece0, 0x6b4a30, 0x3a4450, 0x8c5f3c];
const SHOULDER = RIG.shoulderX * 0.92, WRIST = RIG.fore - 0.045; // le milieu de la paume tombe sur la cible
const PANTS = [0x2f3b52, 0x3e2f24, 0x1f2933, 0x4b5563, 0x24324a];

export function hueOf(text) {
  let h = 0;
  for (const c of text) h = (h * 31 + c.codePointAt(0)) >>> 0;
  return (h % 360) / 360;
}

// Formes partagées par tous les personnages (une seule copie en mémoire), fabriquées au premier usage.
const kept = new Map();
const geo = (name, make) => (kept.has(name) || kept.set(name, make()), kept.get(name));
const IRIS = [0x4a2f1c, 0x3a2415, 0x5b3d22, 0x4a2f1c, 0x6b5a2c, 0x4f6a4a, 0x53707e];
const STYLES = ["court", "court", "boucle", "long", "court", "chignon", "boucle", "long"];
/** Matière teintée : la couleur s'ajoute à celle que porte la forme (joues, plis, semelles…). */
const tinted = (color, extra) => mat(color, { vertexColors: true, ...extra });
const mesh = (geo, m, cast = true) => {
  const o = new THREE.Mesh(geo, m);
  o.castShadow = cast;
  o.receiveShadow = true;
  return o;
};

/** Construit un humain. muslim = { wear: "barbe" | "hijab", outfit, hat } (voir wardrobe.js) ou null. */
export function buildPerson(agent, muslim) {
  const h = hueOf(agent.name);
  const look = agent.look ?? {};
  const hue = look.top != null ? new THREE.Color(look.top) : new THREE.Color().setHSL(h, 0.55, 0.55);
  const outfit = OUTFITS[look.outfit] ? look.outfit : "liso";
  const pick = (arr, k) => arr[Math.floor(((h * 997 + k) % 1) * arr.length) % arr.length];
  const skinMat = tinted(look.skin ?? pick(SKIN, 0.13)), hairMat = tinted(look.hair ?? pick(HAIR, 0.71)), white = tinted(0xffffff);
  const shoeMat = tinted(pick(SHOES, 0.57)), sockMat = tinted(0xf3efe4);
  const robe = Boolean(muslim), woman = muslim?.wear === "hijab";
  const bodyMat = robe ? tinted(0xffffff) : tinted(0xffffff, { map: outfitTexture(outfit, hue) });
  const sleeveMat = robe ? bodyMat : tinted(sleeveColor(outfit, hue));
  const legMat = robe ? bodyMat : tinted(OUTFITS[outfit].pants ?? pick(PANTS, 0.37));
  const bone = (parent, x = 0, y = 0, z = 0) => (parent.add(at(new THREE.Group(), x, y, z)), parent.children.at(-1));

  const person = new THREE.Group(), torso = bone(person, 0, RIG.torsoY), neck = bone(torso, 0, RIG.neckY), head = bone(neck, 0, RIG.headUp);
  head.scale.setScalar(1.35); // proportions « chibi »

  // Jambes : une étoffe continue, de la hanche à la cheville.
  const legs = [-1, 1].map((s) => {
    const hip = bone(person, s * 0.125, RIG.hipY), knee = bone(hip, 0, -RIG.thigh), foot = bone(knee, 0, -RIG.shin), shoe = bone(foot), sock = bone(foot);
    shoe.add(mesh(geo("shoe", () => shoeShape(0xe9e2d2)), shoeMat));
    sock.add(at(mesh(geo("sock", () => shoeShape(null)), sockMat), 0, -0.012, 0));
    knee.add(mesh(geo(`knee${robe}`, () => ball(robe ? 0.142 : 0.089, 0, 0, robe ? 0.012 : 0.002).deleteAttribute("uv")), legMat));
    if (!robe) {
      const cloth = mesh(geo("trouser", trouser), legMat);
      cloth.userData.weights = legWeights(hip, knee);
      hip.add(cloth);
    }
    return { hip, knee, foot, shoe, sock };
  });
  let skirt = null, swing = [];
  if (robe) {
    const seat = at(mesh(geo("lap", lap), bodyMat), 0, RIG.hipY, 0);
    seat.userData.weights = lapWeights(person, legs);
    person.add(seat);
    skirt = bone(person, 0, RIG.hipY + 0.2);
    swing = [bone(skirt), bone(skirt)];
    const cloth = mesh(geo("skirt", () => robeSkirt(40)), bodyMat);
    cloth.userData.weights = skirtWeights(skirt, swing);
    skirt.add(cloth);
  } else person.add(at(mesh(geo("pelvis", pelvis), legMat), 0, RIG.hipY, 0));

  const chest = bone(torso);
  chest.add(mesh(geo(`torso${robe}`, robe ? robeTorso : shirtTorso), bodyMat));
  torso.add(at(mesh(geo("neck", () => new THREE.CylinderGeometry(0.085, 0.105, 0.2, 16)), mat(skinMat.color), false), 0, 0.8, 0.005));
  const arms = [-1, 1].map((side) => {
    const shoulder = bone(torso, side * SHOULDER, RIG.shoulderY), elbow = bone(shoulder, 0, -RIG.upper), hand = bone(torso, side * SHOULDER, RIG.shoulderY - RIG.upper - WRIST);
    const cloth = mesh(geo(`sleeve${robe}`, () => sleeve(robe)), sleeveMat);
    cloth.userData.weights = armWeights(shoulder, elbow, torso);
    shoulder.add(cloth);
    elbow.add(mesh(geo(`elbow${robe}`, () => ball(robe ? 0.083 : 0.068).deleteAttribute("uv")), sleeveMat));
    hand.add(at(mesh(geo("wrist", () => new THREE.CylinderGeometry(0.038, 0.036, 0.1, 10)), mat(skinMat.color)), 0, 0.02, 0));
    const open = bone(hand), shut = bone(hand), point = bone(hand);
    open.add(mesh(geo(`open${side}`, () => handShape(side)), skinMat)), side > 0 && shut.add(mesh(geo("shut", () => fistShape(1)), skinMat));
    if (side > 0) point.add(mesh(geo("point", () => fistShape(1, true)), skinMat));
    return { shoulder, elbow, hand, side, open, shut, point };
  });

  // Visage : crâne, yeux qui bougent, paupières, sourcils et bouche.
  const face = traitsOf(agent.id ?? agent.name), look3 = EYES[face.eyes];
  head.add(mesh(headShape(false, face.jaw, face.nose, face.freckles), skinMat));
  const iris = pick(skinMat.color.r + skinMat.color.g > 1.05 ? IRIS : IRIS.slice(0, 4), 0.47), eyes = [-1, 1].map((s) => {
    const socket = at(new THREE.Group(), s * (EYE.x + face.apart), EYE.y, EYE.z);
    socket.rotation.set(0, -s * EYE.turn, s * look3.tilt, "YXZ"), socket.scale.set(EYE_SCALE[0] * look3.size[0], EYE_SCALE[1] * look3.size[1], EYE_SCALE[2]), head.add(socket);
    socket.add(mesh(geo("globe", globeShape), white, false));
    const ball = bone(socket), lid = bone(socket), brow = bone(head, s * 0.098, 0.103, -0.252);
    ball.add(mesh(geo(`iris${iris}`, () => irisShape(iris)), white, false)), lid.add(mesh(geo(`lid${woman}`, () => lidShape(woman)), skinMat, false));
    const line = mesh(browShape(face.brows), hairMat, false);
    line.rotation.set(0, -s * EYE.turn, -s * 0.08, "YXZ"), brow.add(line);
    return { ball, lid, brow, side: s };
  });
  const smile = bone(head, 0, -0.1, -0.268), talk = bone(head, 0, -0.103, -0.264);
  smile.add(mesh(geo(`mouth${face.mouth}`, () => mouthShape(1, face.mouth)), mat(woman ? 0xa84f48 : 0x8f463c), false)), talk.add(mesh(geo("talk", talkShape), white, false));
  const hair = new THREE.Group();
  head.add(hair);
  const style = STYLES.includes(look.style) ? look.style : pick(STYLES, 0.33);
  if (!robe) hair.add(mesh(geo(`hair${style}`, () => hairShape(style)), hairMat));

  const av = { rest: look3.rest, person, torso, chest, neck, head, hair, smile, talk, legs, skirt, swing, arms, eyes, bodyMat, skinMat, hairMat, robe, hue: h, held: Math.floor(h * 977) % 3 === 0, color: new THREE.Color(0xffffff) };
  if (muslim) dressMuslim(av, muslim, h);
  // L'objet de son métier (props.js) ; la main gauche se ferme dessus.
  av.tool = giveTool(av, toolOf(agent), { material: white, tall: woman || muslim?.hat === "turban" });
  if (av.tool && av.tool.id !== "casque") arms[0].shut.add(mesh(geo("shutL", () => fistShape(-1)), skinMat));
  // Une seule pièce à dessiner par personnage, qui suit ces articulations.
  av.skin = skin(person, [person, torso, chest, neck, head, smile, talk, ...legs.flatMap((l) => [l.hip, l.knee, l.foot, l.shoe, l.sock]), ...arms.flatMap((a) => [a.shoulder, a.elbow, a.hand, a.open, a.shut, a.point]), ...eyes.flatMap((e) => [e.ball, e.lid, e.brow]), ...(skirt ? [skirt, ...swing] : []), ...(av.back ? [av.back] : []), ...(av.tool?.bones ?? [])]);
  Object.assign(av, { cur: newPose(), from: newPose(), goal: newPose(), kind: null, since: 0, blend: 0.4 });
  return av;
}

// ---------------- Application d'un geste ----------------

const DOWN = new THREE.Vector3(0, -1, 0);
const dir = new THREE.Vector3(), pole = new THREE.Vector3(), elbowAt = new THREE.Vector3(), foreDir = new THREE.Vector3();
const qUpper = new THREE.Quaternion(), qFore = new THREE.Quaternion();

/** Place la main à (x, y, z) dans le repère du buste : l'épaule, le coude et le poignet suivent. */
function reach({ shoulder, elbow, hand, side }, x, y, z, p, palm = p.palm) {
  const { upper: a, fore: b } = RIG;
  dir.set(x - side * SHOULDER, y - RIG.shoulderY, z);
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
  hand.position.set(side * SHOULDER, RIG.shoulderY, 0).addScaledVector(elbowAt, a).addScaledVector(foreDir, WRIST);
  handTurn(hand.quaternion, foreDir, p.lean, side, palm, p.flat, side < 0 ? p.cl : p.cr);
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
    const flat = ease((Math.max(p.hl, p.hr) - 0.55) / 0.25);
    const top = skirtTop(p), h = (top - 0.06) * (1 - flat);
    av.skirt.position.y = top - p.y;
    av.skirt.scale.set(h > 0.05 ? 1 : 0.01, Math.max(h, 0.01), 1 + Math.abs(p.hl - p.hr) * 0.12);
    // L'étoffe avance avec la jambe, puis revient en retard sur le corps.
    const c = av.cloth;
    av.skirt.rotation.set(c.x, c.y, c.z);
    [p.hl, p.hr].forEach((k, i) => (av.swing[i].rotation.x = Math.max(-0.5, Math.min(0.5, k)) * 0.62 * (1 - flat)));
  }
  // Assis contre un dossier, la cape et le capuchon s'aplatissent dans le dos.
  if (av.back) av.back.scale.z = 1 - 0.27 * ease((Math.max(p.hl, p.hr) - 0.55) / 0.25);
  const holds = av.tool?.held ?? 0;
  reach(av.arms[0], p.lx, p.ly, p.lz, p, p.palm * (1 - holds));
  reach(av.arms[1], p.rx, p.ry, p.rz, p);
  const point = p.finger > 0.6, grip = p.pour > 0.05;
  for (const { side, open, shut, point: tip } of av.arms) show(open, side < 0 ? holds < 0.5 : !(point || grip)), show(shut, side < 0 ? holds >= 0.5 : grip && !point), show(tip, side > 0 && point);
  if (p.book > 0.01) av.reading ??= readingSet(av, av.held, Math.floor(av.hue * 97));
  av.reading?.show(ease(p.book), p.page);
  if (p.tea > 0.01) av.tea ??= teaSet(av);
  av.tea?.show(p);
}

/** Montre ou cache un détail du personnage (réduit à presque rien plutôt que retiré). */
const show = (o, on) => o.scale.setScalar(on ? 1 : 0.001);

/** Le tissu suit les mouvements du corps avec un peu de retard et de rebond. */
function drape(av, p, t, walking) {
  const c = (av.cloth ??= { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t }), dt = Math.min(0.05, Math.max(0, t - c.t));
  c.t = t;
  for (const [k, goal] of [["x", walking ? -0.07 : 0], ["y", p.twist * 0.8], ["z", p.roll * 0.9]]) {
    c[`v${k}`] += ((goal - c[k]) * 90 - c[`v${k}`] * 9) * dt;
    c[k] = Math.max(-0.3, Math.min(0.3, c[k] + c[`v${k}`] * dt));
  }
}
/** Regard, paupières, sourcils et bouche (voir expression.js). */
function express(av, f) {
  for (const { ball, lid, brow, side } of av.eyes) {
    ball.rotation.set(f.lookY, -f.lookX, 0);
    lid.rotation.x = 0.98 - Math.max(f.shut, av.rest) * 2.1;
    brow.position.y = 0.103 + f.brow * 0.022, brow.rotation.z = side * f.frown * 0.34;
  }
  const open = f.talk > 0.03;
  show(av.smile, !open), show(av.talk, open);
  if (open) av.talk.scale.set(1 - f.talk * 0.25, 0.25 + f.talk * 0.9, 1);
  else av.smile.scale.set(0.8 + 0.2 * Math.abs(f.smile), Math.abs(f.smile) < 0.12 ? 0.12 : f.smile, 1);
}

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
    (av.lastGreet?.clap ? clapPose : av.lastGreet?.heart ? heartPose : wavePose)(av.tmp, t, av.lastGreet?.turn ?? 0);
    mixPose(g, g, av.tmp, av.wave);
  }
  const k = av.blend ? ease((t - av.since) / av.blend) : 1;
  const p = k < 1 ? mixPose(av.cur, av.from, g, k) : Object.assign(av.cur, g);
  av.tool?.tick(kind, p, t);
  drape(av, p, t, kind === "walk");
  apply(av, p);
  const breath = Math.sin(t * 1.5 + seed) * 0.011;
  av.chest.scale.set(1 + breath, 1, 1 + breath * 1.6);
  express(av, faceOf((av.face ??= {}), kind, t, seed, { talking, greet, turn: p.turn }));
}
