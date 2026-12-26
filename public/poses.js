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
//   book, page      livre ouvert devant soi (0 à 1) et page en train d'être tournée (0 à 1)
//
// Le sol est à y = -SOLE (l'épaisseur des semelles sous la cheville) : rien ne doit descendre plus bas.

export const RIG = { hipY: 0.75, torsoY: 0.78, thigh: 0.36, shin: 0.36, shoulderX: 0.36, shoulderY: 0.62, upper: 0.31, fore: 0.31, neckY: 0.76, headUp: 0.32 };
export const SOLE = 0.04;

const REST = {
  y: 0, z: 0, lean: 0, roll: 0, twist: 0, nod: 0, turn: 0, tilt: 0,
  hl: 0, kl: 0, hr: 0, kr: 0, foot: 0, splay: 0,
  lx: -0.43, ly: 0.05, lz: -0.05, rx: 0.43, ry: 0.05, rz: -0.05, finger: 0, book: 0, page: 0, tea: 0, pour: 0,
  palm: 1, flat: 0, // paume vers le bas (1) ou vers le ciel (-1) ; main posée à plat (1)
  cl: 0, cr: 0, // main gauche, main droite posée en travers du corps, paume contre soi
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

const SEATED = { y: -0.5, z: 0, lean: 0.1, nod: 0.3, hl: 1.2, kl: 2.74, hr: 1.2, kr: 2.74, foot: 1.35, splay: 0.06, flat: 1 };

/** Positions de la prière. Les noms servent aussi aux tests. */
export const PRAYER = {
  debout: full({ nod: 0.25 }),
  // Mains levées à hauteur des oreilles.
  takbir: full(hands({ nod: 0.12 }, 0.5, 1.02, -0.14)),
  // Main droite posée sur la gauche, regard vers le lieu de prosternation.
  qiyam: full({ nod: 0.42, lx: 0.03, ly: 0.37, lz: -0.335, rx: 0, ry: 0.41, rz: -0.385, cl: 1, cr: 1 }),
  // Dos à l'horizontale, mains sur les genoux.
  inclinaison: full(handsAt({ lean: 1.45, z: 0.14, nod: -0.05 }, 0.17, 0.46, -0.1)),
  redressement: full({ nod: 0.2 }),
  agenouille: full(handsAt({ y: -0.27, z: -0.3, lean: 0.75, nod: 0.3, hl: 0.1, kl: 1.67, hr: 0.1, kr: 1.67, foot: 1.1 }, 0.3, 0.42, -0.85)),
  // Front, mains, genoux et pieds au sol.
  prosternation: full(handsAt({ y: -0.265, z: -0.38, lean: 1.64, nod: 0.36, hl: 0.06, kl: 1.6, hr: 0.06, kr: 1.6, foot: 0.95, flat: 1 }, 0.42, 0.03, -1.2)),
  assise: full(handsAt(SEATED, 0.19, 0.35, -0.38)),
  tachahoud: full({ ...handsAt(SEATED, 0.19, 0.35, -0.38), finger: 1 }),
  salamDroite: full({ ...handsAt(SEATED, 0.19, 0.35, -0.38), nod: 0.08, turn: -1.15 }),
  salamGauche: full({ ...handsAt(SEATED, 0.19, 0.35, -0.38), nod: 0.08, turn: 1.15 }),
  // Invocation : mains ouvertes levées vers le ciel.
  doua: full(hands({ ...SEATED, lean: -0.04, nod: -0.34, palm: -1, flat: 0 }, 0.21, 0.98, -0.46)),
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
const lengthOf = (steps) => steps.reduce((s, [, move, hold]) => s + move + hold, 0);
export const PRAYER_LENGTH = lengthOf(PRAYER_STEPS);

/** Une prière entière de n rakaas (2, 3 ou 4), du takbir au salut, suivie de l'invocation. */
const SALAT = new Map();
export function salat(n = 2) {
  if (!SALAT.has(n)) {
    const steps = PRAYER_STEPS.slice(0, 2);
    for (let r = 1; r <= n; r++) {
      steps.push(...rakaa(r === 1 ? 6 : 5));
      if (r < n) steps.push(...(r === 2 ? [["tachahoud", 0.9, 4]] : []), ...RISE);
    }
    steps.push(...PRAYER_STEPS.slice(PRAYER_STEPS.findIndex(([name]) => name === "tachahoud"), -1));
    SALAT.set(n, { steps, length: lengthOf(steps) });
  }
  return SALAT.get(n);
}

/** Position de la prière à l'instant t (en boucle). Renvoie le nom de l'étape en cours. */
export function prayerPose(out, t, steps = PRAYER_STEPS, length = PRAYER_LENGTH) {
  let left = ((t % length) + length) % length;
  for (let i = 0; i < steps.length; i++) {
    const [name, move, hold] = steps[i];
    if (left < move + hold) {
      const prev = steps[(i || steps.length) - 1][0];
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

const SIT = { y: -0.26, hl: 1.45, kl: 1.35, hr: 1.45, kr: 1.35, splay: 0.05 };
/** Gestes assis sur un meuble : la hauteur du siège règle celle du bassin et l'angle des genoux. */
export const ON_SEAT = new Set(["desk", "sofa", "sleep", "meet", "wash", "eat"]);
/** Épaisseur entre le siège et l'axe des hanches : la robe est plus épaisse qu'un pantalon. */
export const PAD = { robe: 0.155, pants: 0.115 };

/**
 * Pose le personnage sur un siège dont le dessus est à `seat` au-dessus du sol : les cuisses
 * reposent dessus et les semelles touchent le sol. Un siège trop haut laisse pendre les jambes.
 * L'inclinaison des tibias (hanche moins genou) est celle du geste.
 */
export function sitOn(out, kind, seat, robe = true) {
  const pad = robe ? PAD.robe : PAD.pants, hip = seat - SOLE + pad;
  out.y = hip - RIG.hipY;
  if (kind === "eat") return out; // jambes repliées sur le coussin
  const ankle = 0.07 - SOLE;
  for (const [h, k] of [["hl", "kl"], ["hr", "kr"]]) {
    const shin = out[h] - out[k];
    out[h] = Math.acos(Math.min(0.6, Math.max(-0.7, (hip - ankle - RIG.shin * Math.cos(shin)) / RIG.thigh)));
    out[k] = out[h] - shin;
  }
  out.foot = (out.hl - out.kl + out.hr - out.kr) / 2; // semelles à plat
  // Les mains restent à la hauteur de la table.
  if (kind === "desk" || kind === "meet") for (const k of ["ly", "ry"]) out[k] += PAD.robe - pad;
  return out;
}

const PAGE = 24; // secondes par double page

const ACTS = {
  /** Tape au clavier ; de temps en temps, regarde à côté, réfléchit ou s'étire. */
  desk(out, t, s) {
    set(out, SIT);
    const typing = 0.6 + 0.4 * Math.sin(t * 0.7 + s); // rafales de frappe
    out.lean = 0.07 + Math.sin(t * 1.4 + s) * 0.012;
    out.lx = -0.17 + Math.sin(t * 2.1 + s) * 0.03;
    out.rx = 0.17 + Math.sin(t * 2.6 + s) * 0.03;
    out.ly = 0.44 + Math.max(0, Math.sin(t * 15 + s)) * 0.045 * typing;
    out.ry = 0.44 + Math.max(0, Math.sin(t * 15 + s + 2.4)) * 0.045 * typing;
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
    out.kr = 1.15; // un pied un peu plus loin que l'autre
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
    out.lean = -0.3 - breath * 0.02;
    out.kl = 0.95;
    out.kr = 1.1;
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
    set(out, { hl: 0.05, hr: -0.04, lean: 0.04, cl: 1, cr: 1 - chin });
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
  /** Prière de n rakaas, une seule fois ; t = secondes depuis le début, s = petit retard sur l'imam. */
  salat(out, t, s, n = 2) {
    const { steps, length } = salat(n);
    if (t - s < 0) return void set(out, PRAYER.assise);
    if (t - s < length) return void prayerPose(out, t - s, steps, length);
    ACTS.dhikr(out, t - length, s * 40);
    const k = ease((t - s - length) / 3); // passe en douceur de la prière au dhikr
    if (k < 1) mixPose(out, PRAYER.assise, out, k);
  },
  /** Entre deux prières : assis sur son tapis, il compte sur ses doigts, puis lève les mains en invocation. */
  dhikr(out, t, s) {
    set(out, PRAYER.assise);
    const breath = Math.sin(t * 1.1 + s);
    out.lean += breath * 0.012;
    out.rx -= 0.05;
    out.ry += 0.05 + Math.max(0, Math.sin(t * 3.2 + s)) * 0.035;
    out.nod = 0.3 + breath * 0.02;
    const k = moment(t + s * 7, 38, 14, 1.4);
    if (k <= 0) return;
    const hands = { ...PRAYER.doua };
    sway(hands, t + s, 1);
    mixPose(out, out, hands, k);
  },
  /**
   * Lecture du Coran, assis sur son tapis : livre ouvert sur un pupitre (rehal), ou tenu à deux mains
   * (held). On suit la ligne du doigt, de droite à gauche, puis on tourne la page de gauche vers la droite.
   */
  quran(out, t, s, held = false) {
    const u = (((t + s * 9) % PAGE) + PAGE) % PAGE, turning = ease((u - PAGE + 2.6) / 0.5) * ease((PAGE - u) / 0.5);
    const sway = Math.sin(t * 0.8 + s);
    set(out, { ...PRAYER.assise, book: 1 });
    out.page = ease((u - PAGE + 1.9) / 1.3);
    out.lean = (held ? 0.06 : 0.4) + sway * 0.025;
    out.nod = (held ? 0.5 : 0.34) + Math.sin(t * 0.31 + s) * 0.03;
    const line = ((u % 4.4) / 4.4) * 1.12, along = line < 1 ? line : 1 - (line - 1) / 0.12; // chaque ligne, puis retour
    out.turn = (along - 0.5) * 0.16;
    const flip = { x: lerp(-0.17, 0.17, out.page), up: Math.sin(out.page * Math.PI) * 0.13 };
    if (held) {
      Object.assign(out, { lx: -0.17, ly: 0.29, lz: -0.43, rx: 0.17, ry: 0.29, rz: -0.43, palm: -1, flat: 0 });
      const to = { rx: flip.x, ry: 0.36 + flip.up, rz: -0.44 };
      for (const k in to) out[k] = lerp(out[k], to[k], turning);
      return;
    }
    const at = (x, y, z) => handsAt(out, x, y, z);
    const rest = at(0.19, 0.35, -0.38), read = at(lerp(0.15, -0.13, along), 0.41, -0.58 - 0.08 * (1 - u / PAGE)), page = at(flip.x, 0.44 + flip.up, -0.6);
    for (const k of ["lx", "ly", "lz"]) out[k] = rest[k];
    for (const k of ["rx", "ry", "rz"]) out[k] = lerp(read[k], page[k], turning);
    out.finger = turning > 0.3 ? 0 : 1;
  },
  /** Assis par terre, à l'écoute du sermon. */
  listen(out, t, s) {
    set(out, PRAYER.assise);
    out.nod = 0.02 + Math.max(0, Math.sin(t * 0.7 + s * 3)) * 0.1;
    out.turn = Math.sin(t * 0.21 + s * 5) * 0.12;
    out.lean = 0.06 + Math.sin(t * 0.9 + s) * 0.012;
  },
  /** Sur le minbar : parle à l'assemblée, une main sur le bâton. */
  sermon(out, t) {
    set(out, { nod: 0.1 + Math.sin(t * 2.1) * 0.04, turn: Math.sin(t * 0.37) * 0.45, twist: Math.sin(t * 0.37) * 0.12 });
    out.lx = -0.4;
    out.ly = 0.46;
    out.lz = -0.3;
    const talk = moment(t, 7, 5);
    out.rx = lerp(0.34, 0.36 + Math.sin(t * 1.7) * 0.1, talk);
    out.ry = lerp(0.24, 0.66 + Math.sin(t * 2.6) * 0.12, talk);
    out.rz = lerp(-0.2, -0.42, talk);
  },
  /** Ablutions, assis devant le robinet : mains, visage, bras, tête puis pieds. */
  wash(out, t, s) {
    set(out, { y: -0.26, hl: 1.45, kl: 1.4, hr: 1.45, kr: 1.4, splay: 0.22, lean: 0.36, nod: 0.24 });
    const u = (((t + s) % 20) + 20) % 20, rub = Math.sin(t * 9) * 0.045;
    const step = (from, to) => ease((u - from) / 0.7) * ease((to - u) / 0.7);
    // Les mains sous l'eau, par défaut.
    Object.assign(out, { lx: -0.05 + rub, ly: 0.3, lz: -0.56, rx: 0.05 + rub, ry: 0.33, rz: -0.56 });
    const to = (k, v) => {
      for (const key in v) out[key] = lerp(out[key], v[key], k);
    };
    to(step(4, 8), { lx: -0.09, ly: 0.92 + rub, lz: -0.4, rx: 0.09, ry: 0.92 + rub, rz: -0.4, nod: 0.05, lean: 0.2 });
    to(step(8, 10.6), { lx: -0.16, ly: 0.34, lz: -0.5, rx: -0.12 - rub, ry: 0.38, rz: -0.4 });
    to(step(10.6, 13.2), { rx: 0.16, ry: 0.34, rz: -0.5, lx: 0.12 + rub, ly: 0.38, lz: -0.4 });
    to(step(13.2, 15.6), { lx: -0.14, ly: 1.12, lz: -0.14 + rub * 3, rx: 0.14, ry: 1.12, rz: -0.14 + rub * 3, nod: 0.12, lean: 0.12 });
    to(step(15.6, 20), { lean: 0.78, nod: 0.2, lx: -0.1 + rub, ly: 0.02, lz: -0.52, rx: 0.14 + rub, ry: 0.02, rz: -0.52 });
  },
  /** Enseigne, assis face au cercle : lit un passage, puis l'explique en regardant chacun. */
  teach(out, t, s, held = false) {
    ACTS.quran(out, t * 0.5, s, held);
    const k = moment(t + s * 3, 17, 11.5, 1.1);
    if (k <= 0) return;
    const talk = { lean: 0.08, nod: 0.02 + Math.sin(t * 2.3) * 0.05, turn: Math.sin(t * 0.42 + s) * 0.55, rx: 0.3 + Math.sin(t * 2.1) * 0.09, ry: 0.56 + Math.sin(t * 3.2 + s) * 0.1, rz: -0.42 };
    if (!held) Object.assign(talk, { lx: -0.27 + Math.sin(t * 1.7 + s) * 0.05, ly: 0.4 + Math.sin(t * 2.6) * 0.07, lz: -0.42 });
    for (const key in talk) out[key] = lerp(out[key], talk[key], k);
    if (k > 0.3) out.finger = 0;
  },
  /** Dans le cercle, livre ouvert : suit le texte, écoute l'enseignant et lève parfois la main. */
  study(out, t, s, held = false) {
    ACTS.quran(out, t * 0.4, s, held);
    const look = moment(t + s * 11, 19, 9, 0.9);
    if (look <= 0) return;
    const listen = { ...PRAYER.assise, book: 1, lean: 0.06, nod: 0.03 + Math.max(0, Math.sin(t * 1.7 + s)) * 0.09, page: out.page };
    if (held) Object.assign(listen, { lx: -0.17, ly: 0.29, lz: -0.43, rx: 0.17, ry: 0.29, rz: -0.43 });
    const ask = moment(t + s * 11, 114, 5.5, 0.9); // une question, de temps en temps
    listen.rx = lerp(listen.rx, 0.36, ask), listen.ry = lerp(listen.ry, 1.16, ask), listen.rz = lerp(listen.rz, -0.14, ask);
    mixPose(out, out, listen, look);
    if (look > 0.3) out.finger = 0;
  },
  /** Sert le thé à la marocaine : le verre en bas, la théière qui monte, puis le verre tendu. */
  serve(out, t, s) {
    const u = (((t + s * 4) % 14) + 14) % 14, span = (from, to, soft) => ease((u - from) / soft) * ease((to - u) / soft);
    const up = span(1.3, 8, 1.7), offer = span(8.6, 13.6, 0.9);
    set(out, { splay: 0.05, tea: 1, pour: span(0.8, 7.4, 0.4), nod: 0.3 - up * 0.14, lean: 0.03 + offer * 0.13, y: Math.sin(t * 1.2 + s) * 0.004 });
    Object.assign(out, { lx: lerp(-0.1, -0.2, offer), ly: lerp(0.24, 0.32, offer), lz: lerp(-0.42, -0.5, offer), rx: lerp(0.32, 0.3, up), ry: lerp(0.55, 1.04, up), rz: lerp(-0.42, -0.34, up) });
    out.turn = Math.sin(t * 0.5 + s) * 0.3 * offer;
    out.nod -= 0.2 * offer;
  },
  /** Artisan du souk, assis sur son tabouret. how = "marteau" (cuivre), "tour" (poterie) ou "métier" (tissage). */
  craft(out, t, s, how = "marteau") {
    set(out, { ...SIT, lean: 0.2, nod: 0.34, turn: Math.sin(t * 0.4 + s) * 0.06, lx: -0.17, ly: 0.3, lz: -0.46, rx: 0.17, ry: 0.3, rz: -0.46 });
    if (how === "marteau") {
      const up = Math.max(0, Math.sin(t * 5.2 + s)) * (0.35 + 0.65 * moment(t + s, 9, 6.5));
      out.ry += up * 0.32;
      out.rz += up * 0.14;
    } else if (how === "tour") {
      const h = Math.sin(t * 0.9 + s) * 0.5 + 0.5;
      out.lx = -0.13 - h * 0.03, out.rx = 0.13 + h * 0.03;
      out.ly = out.ry = 0.22 + h * 0.16;
    } else {
      const k = Math.sin(t * 1.6 + s);
      out.lx = -0.22 + k * 0.12, out.rx = 0.22 + k * 0.12;
      out.ly = 0.42 + Math.cos(t * 3.2 + s) * 0.06, out.ry = 0.42 - Math.cos(t * 3.2 + s) * 0.06;
      out.lz = out.rz = -0.5;
    }
  },
  /** À table, assis sur un coussin : se sert, mange et boit de la main droite, dit un mot au voisin. */
  eat(out, t, s) {
    set(out, { y: -0.445, hl: 1.42, kl: 2.45, hr: 1.42, kr: 2.45, splay: 0.42, foot: 1.95, lean: 0.14, nod: 0.16 });
    Object.assign(out, { lx: -0.2, ly: 0.2, lz: -0.4, rx: 0.22, ry: 0.2, rz: -0.42 });
    const bite = moment(t + s * 5, 7.5, 2.8, 0.8), sip = moment(t + s * 9 + 3, 17, 3.2, 0.8), talk = moment(t + s * 3 + 5, 12, 3);
    const to = (k, x, y, z) => ((out.rx = lerp(out.rx, x, k)), (out.ry = lerp(out.ry, y, k)), (out.rz = lerp(out.rz, z, k)));
    const dish = moment(t + s * 5 + 2, 7.5, 2.6, 0.8);
    out.lean += dish * 0.12;
    to(dish, 0.14, 0.3, -0.6);
    to(bite, 0.05, 0.86, -0.4);
    to(sip, 0.05, 0.86, -0.42);
    out.nod = lerp(out.nod, -0.12, sip);
    out.turn = Math.sin(t * 0.3 + s * 4) * 0.5 * (1 - bite) * (1 - sip);
    out.nod += Math.sin(t * 3.6) * 0.05 * talk;
  },
};
/** Gestes faits sans chaussures, sur un tapis ou un coussin. */
export const BAREFOOT = new Set(["pray", "salat", "dhikr", "quran", "teach", "study", "listen", "eat"]);

/** Écrit dans `out` le geste `kind` à l'instant t. s = décalage propre au personnage ; extra = « parle » ou nombre de rakaas. */
export function actPose(out, kind, t, s, extra = undefined) {
  (ACTS[kind] ?? ACTS.idle)(out, t, s, extra);
  return out;
}

/** Ce que fait chacun entre deux prières, avec sa durée : la salle mêle toujours les trois. */
const WAITING = { varie: [["quran", 96], ["dhikr", 52], ["salat", salat(2).length + 8]], coran: [["quran", 96], ["dhikr", 14]], invocations: [["dhikr", 60]], continu: [["pray", 60]] };
export const BETWEEN = Object.keys(WAITING);
/**
 * Occupation d'une personne sur son tapis à l'instant t. s = décalage propre à chacun.
 * calm = la prière en commun va commencer : on ne se lève plus pour prier seul.
 * Renvoie { act, clock } ; clock = secondes depuis le début de cette occupation.
 */
export function waiting(mode, t, s, calm = false) {
  const steps = WAITING[mode] ?? WAITING.varie, length = steps.reduce((n, [, d]) => n + d, 0);
  let left = (((t + s * length) % length) + length) % length;
  for (const [act, d] of steps) {
    if (left < d) return { act: calm && (act === "salat" || act === "pray") ? "dhikr" : act, clock: left };
    left -= d;
  }
  return { act: "dhikr", clock: 0 };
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
  out.rx = -0.02;
  out.ry = 0.46;
  out.rz = -0.35;
  out.cr = 1, out.flat = 0;
  out.turn = turn;
  out.nod = 0.12 + Math.max(0, Math.sin(t * 2.4)) * 0.1;
  return out;
}
/** Applaudit : les deux mains se rejoignent devant la poitrine (fêtes, voir party.js). */
export function clapPose(out, t, turn = 0) {
  const open = 0.045 + Math.abs(Math.sin(t * 8.5)) * 0.15;
  out.lx = -open, (out.rx = open);
  out.ly = out.ry = 0.62 + Math.sin(t * 17) * 0.01;
  out.lz = out.rz = -0.4;
  out.turn = turn + Math.sin(t * 1.3) * 0.2;
  out.nod = -0.06;
  return out;
}
