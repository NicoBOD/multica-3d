// Gestes des personnages : de simples nombres, sans three.js (testables avec Node).
//
// Un geste est un objet { y, z, lean, ... } lu par avatar.js :
//   y, z            décalage du corps (z négatif = vers l'avant)
//   lean/roll/twist buste penché vers l'avant / sur le côté / tourné
//   nod/turn/tilt   tête baissée / tournée vers la gauche / penchée
//   hl kl hr kr     hanche et genou, gauche puis droite ; foot = pointe du pied tendue
//   splay           jambes écartées
//   lx..lz rx..rz   mains gauche et droite, dans le repère du buste
//   finger          index droit levé (0 ou 1)

export const RIG = { hipY: 0.75, torsoY: 0.78, thigh: 0.36, shin: 0.36, shoulderX: 0.36, shoulderY: 0.62, upper: 0.31, fore: 0.31, neckY: 0.76, headUp: 0.32 };

const REST = {
  y: 0, z: 0, lean: 0, roll: 0, twist: 0, nod: 0, turn: 0, tilt: 0,
  hl: 0, kl: 0, hr: 0, kr: 0, foot: 0, splay: 0,
  lx: -0.43, ly: 0.05, lz: -0.05, rx: 0.43, ry: 0.05, rz: -0.05, finger: 0,
};
export const KEYS = Object.keys(REST);
export const newPose = () => ({ ...REST });

const clamp01 = (k) => (k < 0 ? 0 : k > 1 ? 1 : k);
export const ease = (k) => ((k = clamp01(k)), k * k * (3 - 2 * k));
export function mixPose(out, a, b, k) {
  for (const key of KEYS) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}
function set(out, values) {
  for (const key of KEYS) out[key] = values[key] ?? REST[key];
  return out;
}
/** Mains posées à un endroit du monde (x = écart, y = hauteur, z) : converti dans le repère du buste. */
function handsAt(p, x, y, z) {
  const dy = y - (RIG.torsoY + (p.y ?? 0)), dz = z - (p.z ?? 0);
  const c = Math.cos(p.lean ?? 0), s = Math.sin(p.lean ?? 0);
  const hy = dy * c - dz * s, hz = dy * s + dz * c;
  return { ...p, lx: -x, ly: hy, lz: hz, rx: x, ry: hy, rz: hz };
}
const hands = (p, x, y, z) => ({ ...p, lx: -x, ly: y, lz: z, rx: x, ry: y, rz: z });
const full = (p) => set({}, p);

// ---------------- Prière ----------------

const SEATED = { y: -0.42, z: 0, lean: 0.1, nod: 0.3, hl: 1.2, kl: 2.77, hr: 1.2, kr: 2.77, foot: 1.35, splay: 0.06 };

/** Positions de la prière. Les noms servent aussi aux tests. */
export const PRAYER = {
  debout: full({ nod: 0.25 }),
  // Mains levées à hauteur des oreilles.
  takbir: full(hands({ nod: 0.12 }, 0.5, 1.02, -0.14)),
  // Main droite posée sur la gauche, regard vers le lieu de prosternation.
  qiyam: full({ nod: 0.42, lx: 0.05, ly: 0.37, lz: -0.37, rx: -0.03, ry: 0.42, rz: -0.41 }),
  // Dos à l'horizontale, mains sur les genoux.
  inclinaison: full(handsAt({ lean: 1.45, z: 0.14, nod: -0.05 }, 0.17, 0.46, -0.1)),
  redressement: full({ nod: 0.2 }),
  agenouille: full(handsAt({ y: -0.24, z: -0.3, lean: 0.75, nod: 0.3, hl: 0.1, kl: 1.67, hr: 0.1, kr: 1.67, foot: 1.1 }, 0.3, 0.45, -0.85)),
  // Front, mains, genoux et pieds au sol.
  prosternation: full(handsAt({ y: -0.18, z: -0.38, lean: 1.87, nod: 0.34, hl: 0.06, kl: 1.63, hr: 0.06, kr: 1.63, foot: 0.7 }, 0.42, 0.05, -1.22)),
  assise: full(handsAt(SEATED, 0.19, 0.44, -0.4)),
  tachahoud: full({ ...handsAt(SEATED, 0.19, 0.44, -0.4), finger: 1 }),
  salamDroite: full({ ...handsAt(SEATED, 0.19, 0.44, -0.4), nod: 0.08, turn: -1.15 }),
  salamGauche: full({ ...handsAt(SEATED, 0.19, 0.44, -0.4), nod: 0.08, turn: 1.15 }),
  // Invocation : mains ouvertes levées vers le ciel.
  doua: full(hands({ ...SEATED, lean: -0.04, nod: -0.34 }, 0.21, 0.98, -0.46)),
};

// [position, secondes pour y arriver, secondes tenues]
const RISE = [["agenouille", 0.7, 0]];
const PROSTRATIONS = [
  ["agenouille", 0.8, 0],
  ["prosternation", 0.8, 2.8],
  ["assise", 0.9, 1.4],
  ["prosternation", 0.9, 2.8],
];
const rakaa = (stand) => [["qiyam", 0.9, stand], ["inclinaison", 1.1, 2.6], ["redressement", 1, 1.3], ...PROSTRATIONS];
/** Deux rakaas complètes, le salut à droite puis à gauche, et l'invocation. */
export const PRAYER_STEPS = [
  ["debout", 1, 1.2],
  ["takbir", 0.8, 0.8],
  ...rakaa(6),
  ...RISE,
  ...rakaa(5),
  ["tachahoud", 0.9, 6],
  ["salamDroite", 0.8, 1.3],
  ["salamGauche", 1.1, 1.3],
  ["assise", 0.7, 0.8],
  ["doua", 1.2, 10],
  ["assise", 1, 2.5],
  ...RISE,
];
export const PRAYER_LENGTH = PRAYER_STEPS.reduce((s, [, move, hold]) => s + move + hold, 0);

/** Position de la prière à l'instant t (en boucle). Renvoie le nom de l'étape en cours. */
export function prayerPose(out, t) {
  let left = ((t % PRAYER_LENGTH) + PRAYER_LENGTH) % PRAYER_LENGTH;
  for (let i = 0; i < PRAYER_STEPS.length; i++) {
    const [name, move, hold] = PRAYER_STEPS[i];
    if (left < move + hold) {
      const prev = PRAYER_STEPS[(i || PRAYER_STEPS.length) - 1][0];
      mixPose(out, PRAYER[prev], PRAYER[name], ease(left / move));
      if (name === "doua") sway(out, t, ease(left / move));
      out.finger = name === "tachahoud" && left > move ? 1 : 0;
      return name;
    }
    left -= move + hold;
  }
  return "debout";
}
/** Les mains s'élèvent doucement pendant l'invocation. */
function sway(out, t, k) {
  const s = (Math.sin(t * 0.9) * 0.5 + 0.5) * k;
  out.lx -= 0.07 * s;
  out.rx += 0.07 * s;
  out.ly = out.ry += 0.12 * s;
  out.lz = out.rz += 0.1 * s;
  out.nod -= 0.1 * s;
}

// ---------------- Gestes du bureau ----------------

/** Va-et-vient de 0 à 1 pendant `len` secondes, toutes les `every` secondes (sinon 0). */
export function moment(t, every, len, soft = 0.6) {
  const x = ((t % every) + every) % every;
  return x > len ? 0 : ease(Math.min(x, len - x) / soft);
}
const lerp = (a, b, k) => a + (b - a) * k;

const SIT = { y: -0.12, hl: 1.45, kl: 1.3, hr: 1.45, kr: 1.3, splay: 0.05 };

const ACTS = {
  /** Tape au clavier ; de temps en temps, regarde à côté, réfléchit ou s'étire. */
  desk(out, t, s) {
    set(out, SIT);
    const typing = 0.6 + 0.4 * Math.sin(t * 0.7 + s); // rafales de frappe
    out.lean = 0.07 + Math.sin(t * 1.4 + s) * 0.012;
    out.lx = -0.17 + Math.sin(t * 2.1 + s) * 0.03;
    out.rx = 0.17 + Math.sin(t * 2.6 + s) * 0.03;
    out.ly = 0.4 + Math.max(0, Math.sin(t * 15 + s)) * 0.045 * typing;
    out.ry = 0.4 + Math.max(0, Math.sin(t * 15 + s + 2.4)) * 0.045 * typing;
    out.lz = out.rz = -0.52;
    out.nod = 0.1 + Math.sin(t * 0.9 + s) * 0.03;
    out.turn = Math.sin(t * 0.5 + s) * 0.12;
    const think = moment(t + s * 7, 23, 4.5);
    out.rx = lerp(out.rx, 0.07, think);
    out.ry = lerp(out.ry, 0.72, think);
    out.rz = lerp(out.rz, -0.4, think);
    out.tilt = -0.12 * think;
    out.nod = lerp(out.nod, -0.06, think);
    const stretch = moment(t + s * 11, 61, 4, 1);
    out.lean = lerp(out.lean, -0.2, stretch);
    out.lx = lerp(out.lx, -0.34, stretch);
    out.rx = lerp(out.rx, 0.34, stretch);
    out.ly = lerp(out.ly, 1.18, stretch);
    out.ry = lerp(out.ry, 1.18, stretch);
    out.lz = lerp(out.lz, -0.05, stretch);
    out.rz = lerp(out.rz, -0.05, stretch);
    out.nod = lerp(out.nod, -0.25, stretch);
  },
  /** Installé dans le canapé : respire, regarde autour, parle avec une main. */
  sofa(out, t, s) {
    set(out, SIT);
    out.lean = -0.1 + Math.sin(t * 1.1 + s) * 0.015;
    out.hr = 1.55;
    out.kr = 1.2;
    out.lx = -0.24;
    out.rx = 0.24;
    out.ly = out.ry = 0.16;
    out.lz = out.rz = -0.36;
    out.turn = Math.sin(t * 0.33 + s * 2) * 0.5;
    out.nod = Math.sin(t * 0.8 + s) * 0.05;
    const talk = moment(t + s * 5, 13, 4);
    out.ry = lerp(out.ry, 0.5 + Math.sin(t * 4 + s) * 0.08, talk);
    out.rz = lerp(out.rz, -0.46, talk);
    out.nod += Math.sin(t * 3.4) * 0.06 * talk;
  },
  /** Endormi sur son pouf : respiration lente. */
  sleep(out, t, s) {
    set(out, SIT);
    const breath = Math.sin(t * 0.9 + s);
    out.y = -0.32 + breath * 0.012;
    out.lean = -0.34 - breath * 0.02;
    out.kl = out.kr = 0.9;
    out.lx = -0.12;
    out.rx = 0.12;
    out.ly = out.ry = 0.26 + breath * 0.015;
    out.lz = out.rz = -0.36;
    out.nod = 0.3;
    out.tilt = 0.28;
  },
  /** Assis en réunion : écoute, ou parle avec les mains. */
  meet(out, t, s, talking) {
    set(out, SIT);
    out.lx = -0.16;
    out.rx = 0.16;
    out.ly = out.ry = 0.36;
    out.lz = out.rz = -0.48;
    out.turn = Math.sin(t * 0.45 + s) * 0.3;
    out.nod = 0.05 + Math.max(0, Math.sin(t * 2.2 + s)) * 0.06;
    if (!talking) return;
    out.lean = 0.12;
    out.lx = -0.28 - Math.sin(t * 2.6 + s) * 0.08;
    out.rx = 0.28 + Math.sin(t * 3.1 + s) * 0.1;
    out.ly = 0.52 + Math.sin(t * 5 + s) * 0.09;
    out.ry = 0.58 + Math.sin(t * 4.3 + s) * 0.13;
    out.nod = Math.sin(t * 4) * 0.08;
    out.turn = Math.sin(t * 0.9 + s) * 0.45;
  },
  /** Bloqué : bras croisés ou main au menton, secoue la tête. */
  meeting(out, t, s) {
    const chin = ease(Math.sin(t * 0.35 + s) * 2 + 0.5);
    set(out, { hl: 0.05, hr: -0.04, lean: 0.04 });
    out.lx = 0.14;
    out.ly = 0.3;
    out.lz = -0.37;
    out.rx = lerp(-0.12, 0.08, chin);
    out.ry = lerp(0.36, 0.73, chin);
    out.rz = lerp(-0.4, -0.4, chin);
    out.nod = 0.16;
    out.tilt = 0.1 * chin;
    out.turn = Math.sin(t * 3) * 0.16 * moment(t + s * 3, 9, 2.4) + Math.sin(t * 0.4 + s) * 0.15;
  },
  /** Debout en train de discuter : change d'appui, hoche la tête, gesticule. */
  chat(out, t, s) {
    const w = Math.sin(t * 0.55 + s); // poids d'une jambe sur l'autre
    set(out, { roll: w * 0.045, hl: 0.03 + Math.max(0, w) * 0.12, kl: Math.max(0, w) * 0.24, hr: 0.03 + Math.max(0, -w) * 0.12, kr: Math.max(0, -w) * 0.24, splay: 0.05 });
    out.y = -0.01 + Math.sin(t * 1.3 + s) * 0.008;
    out.twist = Math.sin(t * 0.4 + s) * 0.14;
    out.turn = Math.sin(t * 0.6 + s * 1.7) * 0.35;
    out.nod = 0.04 + Math.max(0, Math.sin(t * 2 + s)) * 0.07;
    const talk = moment(t + s * 4, 9, 4.2);
    out.rx = lerp(0.42, 0.3 + Math.sin(t * 2.7) * 0.08, talk);
    out.ry = lerp(0.08, 0.5 + Math.sin(t * 4.6 + s) * 0.12, talk);
    out.rz = lerp(-0.06, -0.44, talk);
    out.lx = lerp(-0.42, -0.26, talk * 0.7);
    out.ly = lerp(0.08, 0.36 + Math.sin(t * 3.9) * 0.05, talk * 0.7);
    out.lz = lerp(-0.06, -0.4, talk * 0.7);
  },
  idle(out, t, s) {
    ACTS.chat(out, t * 0.6, s);
  },
  /** Invocation debout, mains levées vers le ciel. */
  dua(out, t) {
    set(out, PRAYER.doua);
    for (const k of ["y", "z", "hl", "kl", "hr", "kr", "foot", "splay"]) out[k] = REST[k];
    out.lean = -0.06;
    out.nod = -0.4;
    sway(out, t, 1);
  },
  pray(out, t, s) {
    prayerPose(out, t - s);
  },
};

/** Écrit dans `out` le geste `kind` à l'instant t. s = décalage propre au personnage. */
export function actPose(out, kind, t, s, talking = false) {
  (ACTS[kind] ?? ACTS.idle)(out, t, s, talking);
  return out;
}

/** Marche : genoux qui plient, bras opposés aux jambes. robe = pas plus courts. */
export function walkPose(out, t, s, robe = false) {
  const p = t * 9 + s, a = Math.sin(p), k = robe ? 0.68 : 1;
  set(out, {});
  out.hl = a * 0.62 * k;
  out.hr = -a * 0.62 * k;
  out.kl = 0.1 + Math.max(0, Math.cos(p)) * 0.85 * k;
  out.kr = 0.1 + Math.max(0, -Math.cos(p)) * 0.85 * k;
  const arm = (x) => [RIG.shoulderY - 0.55 * Math.cos(x), -0.55 * Math.sin(x) - 0.06];
  [out.ly, out.lz] = arm(-a * 0.55 * k);
  [out.ry, out.rz] = arm(a * 0.55 * k);
  out.y = Math.abs(Math.cos(p)) * 0.05 - 0.02;
  out.lean = 0.07;
  out.twist = a * 0.1 * k;
  out.roll = Math.cos(p) * 0.025;
  out.turn = -a * 0.06 * k;
  return out;
}

/** Ajoute un signe de la main droite (salut) à un geste. turn = vers qui la tête se tourne. */
export function wavePose(out, t, turn = 0) {
  out.rx = 0.5 + Math.sin(t * 11) * 0.12;
  out.ry = 1.08;
  out.rz = -0.12;
  out.turn = turn;
  out.nod = -0.04;
  return out;
}
/** Salut avec la main sur le cœur (mode muslim). */
export function heartPose(out, t, turn = 0) {
  out.rx = -0.06;
  out.ry = 0.46;
  out.rz = -0.38;
  out.turn = turn;
  out.nod = 0.12 + Math.max(0, Math.sin(t * 2.4)) * 0.1;
  return out;
}
