// Expression du visage selon ce que fait l'agent : regard, clignement, sourcils et bouche.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const wave = (n) => ((Math.sin(n * 91.7) * 43758.5453) % 1 + 1) % 1; // nombre stable de 0 à 1

/**
 * shut = paupières au repos, down = regard baissé, wide = ampleur du regard, brow = sourcils levés,
 * frown = sourcils froncés (négatif : inquiets), smile = sourire, murmur = lèvres qui récitent.
 */
const FACES = {
  desk: { shut: 0.14, down: 0.16, wide: 0.5, frown: 0.18, smile: 0.35 },
  meeting: { shut: 0.12, down: 0.12, wide: 0.7, frown: 0.85, brow: 0.1, smile: -0.55 },
  sleep: { shut: 1, wide: 0, smile: 0.25 },
  sofa: { shut: 0.16, smile: 1, brow: 0.1 }, eat: { shut: 0.12, down: 0.2, smile: 0.9 }, serve: { shut: 0.2, down: 0.45, wide: 0.3, smile: 0.8 },
  dua: { shut: 0.18, down: -0.3, wide: 0.1, brow: 0.75, frown: -0.35, smile: 0.2, murmur: 0.5 },
  pray: { shut: 0.5, down: 0.5, wide: 0.05, brow: 0.3, frown: -0.5, smile: 0.45, murmur: 0.35 }, salat: { shut: 0.5, down: 0.5, wide: 0.05, brow: 0.3, frown: -0.5, smile: 0.45, murmur: 0.35 },
  dhikr: { shut: 0.45, down: 0.4, wide: 0.1, brow: 0.25, frown: -0.4, smile: 0.5, murmur: 0.45 },
  quran: { shut: 0.36, down: 0.5, wide: 0.35, brow: 0.25, frown: -0.35, smile: 0.45, murmur: 0.55 }, study: { shut: 0.3, down: 0.45, wide: 0.35, smile: 0.35 },
  teach: { shut: 0.12, brow: 0.35, smile: 0.7, murmur: 1 }, sermon: { shut: 0.08, brow: 0.4, smile: 0.4, murmur: 1 },
  listen: { shut: 0.12, brow: 0.25, wide: 0.4, smile: 0.6 }, wash: { shut: 0.4, down: 0.5, wide: 0.1, brow: 0.2, frown: -0.3, smile: 0.45 }, craft: { shut: 0.24, down: 0.4, wide: 0.3, frown: 0.25, smile: 0.4 },
};
const CALM = { shut: 0.1, smile: 0.75 };

/** Remplit out ; talking = c'est à lui de parler, greet = il salue, turn = tête tournée (le regard la précède). */
export function faceOf(out, kind, t, seed, { talking = false, greet = null, turn = 0 } = {}) {
  const f = FACES[kind] ?? CALM, wide = f.wide ?? 0.8;
  // Le regard saute d'un point à l'autre, puis s'y arrête.
  const beat = t / (1.7 + (seed % 1.3)) + seed * 7.3, n = Math.floor(beat), k = clamp((beat - n) * 14, 0, 1), to = (i, j) => (wave(n + i + j * 17.3 + seed) - 0.5) * 2 * (wave(n + i + 5.1) > 0.35 ? 1 : 0.2);
  const lookX = (to(-1, 1) + (to(0, 1) - to(-1, 1)) * k) * 0.42 * wide, lookY = (to(-1, 2) + (to(0, 2) - to(-1, 2)) * k) * 0.2 * wide;
  out.lookX = clamp(greet ? 0 : lookX - turn * 0.15, -0.5, 0.5);
  out.lookY = clamp(greet ? 0 : lookY - (f.down ?? 0) * 0.62, -0.5, 0.45);
  // Clignement, à un rythme propre à chacun ; parfois deux de suite.
  const every = 3.4 + (seed % 2.3), b = (t + seed * 3.1) % every, twice = Math.floor((t + seed * 3.1) / every) % 4 === 0 ? (b - 0.3) : 9;
  const lid = (x) => (x < 0 || x > 0.17 ? 0 : Math.sin((x / 0.17) * Math.PI) ** 0.6);
  out.shut = Math.max(f.shut, greet ? 0.06 : 0, lid(b), lid(twice));
  const speak = greet && !greet.heart ? 0.6 : talking ? 1 : (f.murmur ?? 0);
  // Des syllabes, avec des silences entre les phrases.
  const phrase = clamp(Math.sin(t * 0.62 + seed * 2.1) * 3 + (talking ? 2.4 : 1), 0, 1);
  out.talk = speak * phrase * clamp(0.45 + 0.4 * Math.sin(t * 11.3 + seed) + 0.3 * Math.sin(t * 17.9 + seed * 2), 0, 1) * (speak < 0.6 ? 0.55 : 1);
  if (kind === "sleep") out.talk = 0;
  out.brow = (greet ? 0.6 : f.brow ?? 0) + (talking ? 0.35 * Math.max(0, Math.sin(t * 1.9 + seed)) : 0);
  out.frown = greet ? 0 : f.frown ?? 0;
  out.smile = greet ? 1 : f.smile;
  return out;
}
