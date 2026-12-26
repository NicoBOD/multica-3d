// Les sons du bureau : claviers feutrés, vagues, eau, oiseaux, rumeur du souk et ronron. Aucun fichier et
// aucune musique : chaque son est calculé ici, une fois, sous forme d'une boucle sans couture.
// Que des nombres (testables avec Node) ; c'est sounds.js qui les fait entendre.

export const RATE = 22050;
const TAU = Math.PI * 2;
const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const smooth = (x) => ((x = Math.min(1, Math.max(0, x))), x * x * (3 - 2 * x));

/** Fait une boucle de n points : la fin se fond dans le début, sans claquement. make(i) est appelé pour i croissant. */
function loop(seconds, make, blend = 0.6) {
  const n = Math.round(seconds * RATE), m = Math.round(blend * RATE), raw = new Float32Array(n + m), out = new Float32Array(n);
  for (let i = 0; i < n + m; i++) raw[i] = make(i);
  for (let i = 0; i < n; i++) {
    const k = i < m ? i / m : 1;
    out[i] = k < 1 ? raw[i] * Math.sqrt(k) + raw[i + n] * Math.sqrt(1 - k) : raw[i];
  }
  return out;
}
/** Même niveau pour toutes les boucles : la crête est à `peak`, sans décalage. */
function level(a, peak = 0.7) {
  let sum = 0, top = 0;
  for (const v of a) sum += v;
  const mid = sum / a.length;
  for (let i = 0; i < a.length; i++) top = Math.max(top, Math.abs((a[i] -= mid)));
  for (let i = 0; i < a.length; i++) a[i] *= peak / (top || 1);
  return a;
}
/** Pose un son court à l'instant s (en secondes) ; ce qui dépasse la fin revient au début. */
function drop(out, s, seconds, make) {
  const n = out.length, from = Math.round(s * RATE), len = Math.round(seconds * RATE);
  for (let i = 0; i < len; i++) out[(((from + i) % n) + n) % n] += make(i / RATE, i / len);
}

/** Vagues : un souffle grave qui enfle, se brise, puis se retire en pétillant. */
function sea() {
  const S = 24, r = random(5), waves = [[0.5, 1], [7.4, 0.72], [12.6, 0.9], [18.8, 0.62]];
  let low = 0, mid = 0, air = 0;
  return level(loop(S, (i) => {
    const t = i / RATE;
    let swell = 0, foam = 0;
    for (const [at, size] of waves) {
      const d = (((t - at) % S) + S) % S;
      swell += size * (d < 2.6 ? smooth(d / 2.6) : Math.exp(-(d - 2.6) / 1.5));
      foam += size * (d < 2.2 ? 0 : smooth((d - 2.2) / 0.5) * Math.exp(-(d - 2.7) / 1.9));
    }
    const w = r() * 2 - 1;
    low += (w - low) * 0.035, mid += (low - mid) * (0.12 + 0.2 * Math.min(1, swell)), air += (w - air) * 0.42;
    return low * 0.55 + mid * (0.7 + swell * 2.4) + (w - air) * foam * 0.075;
  }), 0.75);
}
/** Claviers feutrés : trois personnes qui tapent par rafales, touches amorties. */
function keys() {
  const S = 17, r = random(11), out = new Float32Array(S * RATE);
  for (let who = 0; who < 3; who++) {
    const tone = 165 + who * 34, soft = 0.5 + r() * 0.3;
    for (let t = r() * 1.5; t < S - 0.3; ) {
      for (let k = 3 + Math.floor(r() * 11); k > 0 && t < S - 0.2; k--, t += 0.085 + r() * 0.1 + (r() < 0.12 ? 0.16 : 0)) {
        const wide = r() < 0.12 ? 1.5 : 1, a = soft * (0.45 + r() * 0.55) * wide, f = (tone * (0.92 + r() * 0.2)) / wide, grain = random(Math.floor(r() * 1e9));
        let l = 0, l2 = 0;
        drop(out, t, 0.055, (s) => {
          const n = grain() * 2 - 1;
          l += (n - l) * 0.3, l2 += (l - l2) * 0.35;
          return a * Math.min(1, s / 0.0015) * (Math.sin(TAU * f * s) * Math.exp(-s / 0.011) * 0.55 + l2 * Math.exp(-s / 0.007) * 1.5);
        });
        // La touche remonte, plus discrète.
        drop(out, t + 0.06 + r() * 0.02, 0.02, (s) => a * 0.12 * Math.sin(TAU * f * 2.4 * s) * Math.exp(-s / 0.004));
      }
      t += 0.7 + r() * 2.3;
    }
  }
  return level(out, 0.6);
}
/** Eau d'une fontaine : un filet continu et une pluie de petites bulles. */
function water() {
  const S = 11, r = random(23);
  let a = 0, b = 0, c = 0;
  const out = loop(S, (i) => {
    const w = r() * 2 - 1, t = i / RATE;
    a += (w - a) * 0.38, b += (a - b) * 0.2, c += (b - c) * 0.02;
    return (b - c) * (0.17 + 0.035 * Math.sin((TAU * 3 * t) / S) + 0.025 * Math.sin((TAU * 7 * t) / S + 1));
  });
  for (let k = 0; k < S * 34; k++) {
    const f = 420 + r() ** 2 * 1700, a = (0.025 + r() * 0.06) * Math.sqrt(700 / f), d = 0.012 + r() * 0.03, up = 1 + r() * 5;
    drop(out, r() * S, d * 4, (s) => a * Math.min(1, s / 0.002) * Math.sin(TAU * f * s * (1 + up * s)) * Math.exp(-s / d));
  }
  return level(out, 0.55);
}
/** Oiseaux : quelques appels espacés, et le même, plus loin, en écho. */
function birds() {
  const S = 37, r = random(41), out = new Float32Array(S * RATE);
  // [hauteur de départ, d'arrivée, durée, vibrato, silence après]
  const calls = [
    [[3100, 3700, 0.07, 0, 0.05], [3500, 2900, 0.09, 0, 0.07], [3100, 3700, 0.07, 0, 0.05]], [[4200, 3600, 0.05, 0, 0.045], [4200, 3600, 0.05, 0, 0.045], [4200, 3600, 0.05, 0, 0.045], [4300, 3300, 0.09, 0, 0]],
    [[2500, 2950, 0.16, 26, 0.1], [2900, 2300, 0.2, 26, 0]], [[3800, 4400, 0.04, 0, 0.14], [3800, 4400, 0.04, 0, 0]], [[2750, 2650, 0.32, 34, 0]],
  ];
  let t = 0.8;
  while (t < S - 2.2) {
    const call = calls[Math.floor(r() * calls.length)], a = 0.35 + r() * 0.65, up = 0.94 + r() * 0.12;
    let s = t;
    for (const [from, to, len, vib, gap] of call) {
      for (const [late, k] of [[0, 1], [0.19, 0.16]]) {
        let phase = 0;
        drop(out, s + late, len, (x, u) => {
          phase += (TAU * up * (from + (to - from) * u + (vib ? Math.sin(TAU * vib * x) * 130 : 0))) / RATE;
          return a * k * Math.sin(phase) * Math.sin(Math.PI * u) ** 1.4;
        });
      }
      s += len + gap;
    }
    t = s + 0.7 + r() * 3.4;
  }
  return level(out, 0.45);
}
/** Rumeur du souk, de loin : des voix sans paroles, des pas, et un dinandier. */
function market() {
  const S = 23, r = random(67), out = new Float32Array(S * RATE);
  for (let v = 0; v < 9; v++) {
    const pitch = v % 3 ? 98 + r() * 62 : 168 + r() * 70, near = 0.4 + r() * 0.6;
    for (let t = r() * 3; t < S; ) {
      const len = 0.9 + r() * 1.9, beat = 3.4 + r() * 1.6, bend = r() * 0.22 - 0.12, f1 = 380 + r() * 280, f2 = 950 + r() * 500;
      let phase = 0, a1 = 0, b1 = 0, a2 = 0, b2 = 0;
      const k1 = 2 * Math.sin((Math.PI * f1) / RATE), k2 = 2 * Math.sin((Math.PI * f2) / RATE);
      drop(out, t, len, (s, u) => {
        phase = (phase + (pitch * (1 + bend * u + 0.035 * Math.sin(TAU * beat * s))) / RATE) % 1;
        const x = (1 - 2 * phase) * (0.35 + 0.65 * Math.max(0, Math.sin(TAU * beat * s + v)) ** 0.8);
        // Deux résonances, comme une bouche entendue de loin.
        b1 += k1 * a1, a1 += k1 * (x - b1 - 0.22 * a1), b2 += k2 * a2, a2 += k2 * (x - b2 - 0.25 * a2);
        return near * 0.1 * (a1 + a2 * 0.32) * smooth(u * 8) * smooth((1 - u) * 6);
      });
      t += len + 0.5 + r() * 3;
    }
  }
  const hush = random(71);
  let l = 0, l2 = 0;
  const crowd = loop(S, () => ((l += (hush() * 2 - 1 - l) * 0.09), (l2 += (l - l2) * 0.09)));
  for (let i = 0; i < out.length; i++) out[i] += crowd[i] * 0.55;
  // Le marteau sur le cuivre, étouffé.
  for (const at of [4.1, 4.62, 5.13, 15.4, 15.95, 16.47, 17]) for (const [f, a] of [[930, 1], [1710, 0.5], [2480, 0.22]]) drop(out, at + r() * 0.03, 0.4, (s) => a * 0.05 * Math.sin(TAU * f * s) * Math.exp(-s / 0.07) * Math.min(1, s / 0.001));
  return level(out, 0.6);
}
/** Ronron : un battement grave, qui respire. Un seul passage, d'un bout de souffle à l'autre. */
function purr() {
  const S = 3.4, r = random(83), out = new Float32Array(Math.round(S * RATE));
  let l = 0, l2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE, into = (t % 1.7) / 1.7, breath = into < 0.52 ? Math.sin((Math.PI * into) / 0.52) : 0.75 * Math.sin((Math.PI * (into - 0.52)) / 0.48), beat = into < 0.52 ? 25 : 22.5;
    const u = (t * beat) % 1, pulse = smooth(u / 0.14) * Math.exp(-u * 4.2) * smooth((1 - u) * 8);
    l += (r() * 2 - 1 - l) * 0.09, l2 += (l - l2) * 0.12;
    out[i] = breath * (l2 * 2.4 * pulse + 0.09 * Math.sin(TAU * 52 * t) * pulse + 0.05 * Math.sin(TAU * 104 * t) * pulse) * smooth(t * 5) * smooth((S - t) * 3);
  }
  return level(out, 0.8);
}
/** make = fabrique la boucle ; top = volume le plus fort, tout près. */
export const SOUNDS = {
  claviers: { make: keys, top: 0.2 }, mer: { make: sea, top: 0.42 }, eau: { make: water, top: 0.3 }, oiseaux: { make: birds, top: 0.16 }, souk: { make: market, top: 0.4 }, ronron: { make: purr, top: 0.75 },
};

/** Force d'un son à la distance d : pleine jusqu'à near, plus rien à far. */
export const fade = (d, near, far) => (d >= far ? 0 : (near / Math.max(near, d)) ** 0.75 * smooth((far - d) / (far * 0.6)));

/** Phases où le bureau se tait (voir rites.js). */
export const HUSHED = new Set(["prayer", "tarawih", "khutba"]);

/**
 * Volume et côté de chaque son. ear = ce que l'oreille perçoit (voir office.ears) : { x, y, z, rx, rz : la droite de
 * la caméra, night : 0 à 1, indoor, desks : { x, y, z, n } ou null, waters : [[x, y, z, force]], sea : z du rivage,
 * souk : { x, y, z } ou null, trees, phase }. call = l'appel à la prière résonne.
 */
export function mix(ear, { call = false } = {}) {
  const out = { claviers: { gain: 0, pan: 0 }, mer: { gain: 0, pan: 0 }, eau: { gain: 0, pan: 0 }, oiseaux: { gain: 0, pan: 0 }, souk: { gain: 0, pan: 0 } };
  if (!ear || call || HUSHED.has(ear.phase)) return out;
  const far = (x, y, z) => Math.hypot(x - ear.x, y - ear.y, z - ear.z);
  // Jamais tout d'un côté : la tête entend des deux oreilles.
  const side = (x, z) => {
    const d = Math.hypot(x - ear.x, z - ear.z);
    return d < 1 ? 0 : Math.max(-0.7, Math.min(0.7, (((x - ear.x) * ear.rx + (z - ear.z) * ear.rz) / d) * 0.75 * smooth(d / 8)));
  };
  const put = (name, gain, pan = 0) => (out[name] = { gain: gain * SOUNDS[name].top, pan });
  if (ear.desks?.n) put("claviers", fade(far(ear.desks.x, ear.desks.y, ear.desks.z), 9, 110) * Math.min(1, 0.45 + ear.desks.n * 0.09), side(ear.desks.x, ear.desks.z));
  if (ear.sea != null) put("mer", fade(Math.hypot(Math.max(0, ear.sea - ear.z), Math.max(0, ear.y - 4)), 14, 260) * (ear.indoor ? 0.6 : 1), side(ear.x, Math.max(ear.sea, ear.z + 1)));
  let best = 0;
  for (const [x, y, z, k] of ear.waters ?? []) {
    const g = fade(far(x, y, z), 5, 90) * k;
    if (g > best) (best = g), put("eau", g, side(x, z));
  }
  if (ear.trees) put("oiseaux", (1 - ear.night) ** 2 * (ear.indoor ? 0.45 : 1) * fade(ear.y, 45, 200));
  if (ear.souk) put("souk", fade(far(ear.souk.x, ear.souk.y, ear.souk.z), 20, 190) * (1 - ear.night * 0.7), side(ear.souk.x, ear.souk.z));
  return out;
}

// Lancé comme « worker » par sounds.js : le calcul des boucles ne fige pas l'image.
if (typeof WorkerGlobalScope !== "undefined" && globalThis instanceof WorkerGlobalScope) {
  globalThis.onmessage = ({ data: name }) => {
    const wave = SOUNDS[name].make();
    postMessage({ name, wave }, [wave.buffer]);
  };
}
