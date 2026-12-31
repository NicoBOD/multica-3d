// Plan du monde autour du bureau (mode muslim) : où se posent le pré, le souk et le jardin, et par où
// passe la caravane. Des nombres seulement, sans 3D.

export const SOUK = { w: 34, d: 62 }, GARDEN = { w: 34, d: 50 }, FIELD = { x: 36, z: 21 }; // pré : demi-axes
const TRACK = 2.2; // demi-largeur de la piste

const LIMIT = -140; // au-delà commencent les collines
const CHAPEL = { x0: -221, x1: -185, z0: -35, z1: -5 }; // petite mosquée de l'ouest

/**
 * masks = [{ x0, x1, z0, z1 }], l'emprise de nos bâtiments. Tout se pose autour, sans se toucher.
 * open = false : nos bâtiments vont jusqu'aux collines, il n'y a plus de place pour le pré et la caravane.
 */
export function lotsOf(masks = []) {
  const x1 = Math.max(53, ...masks.map((r) => r.x1)), x0 = Math.min(-53, ...masks.map((r) => r.x0));
  // Le pré est derrière le bâtiment, à droite : visible du bureau comme de la plage.
  const back = Math.min(-27, ...masks.filter((r) => r.x1 > 22 && r.x0 < 96).map((r) => r.z0)), deep = Math.min(-27, ...masks.map((r) => r.z0));
  const field = back - FIELD.z - 3, open = field >= LIMIT, flock = { x: 60, z: Math.max(LIMIT, field) };
  const souk = { x: x1 + 22, z: 3, ...SOUK }, garden = { x: x0 - 21, z: -6, ...GARDEN };
  if (garden.x - GARDEN.w / 2 < CHAPEL.x1 && garden.x + GARDEN.w / 2 > CHAPEL.x0) garden.x = CHAPEL.x0 - GARDEN.w / 2 - 2;
  const trough = [flock.x - 12, flock.z - 4.4]; // abreuvoir du puits
  const near = back - 7, east = Math.max(souk.x + 24, 104);
  const come = [[east, near], [84, near - 1], [66, near - 4], [trough[0] + 4, trough[1] + 7], [trough[0] + 0.6, trough[1] + 2.9]];
  // Des rangées de bâtiments très profondes barrent l'ouest : la caravane repart alors par où elle est venue.
  const leave = deep > -48
    ? [[trough[0] - 7, trough[1] + 9], [20, near - 2], [-40, near - 3], [garden.x - 26, -46], [-300, -46]]
    : [[trough[0] - 6, trough[1] + 7], [trough[0] + 2, near + 1], [70, near + 3], [east, near + 5], [300, near + 5]];
  return { open, flock, souk, garden, track: { points: [[300, near], ...come, ...leave], stop: come.length, trough } };
}
export const inLot = (l, x, z, pad = 0) => Math.abs(x - l.x) < l.w / 2 + pad && Math.abs(z - l.z) < l.d / 2 + pad;

/**
 * Parcours adouci : { length, stop, trough, at(d) → { x, z, a }, has(x, z, pad) }. d = distance depuis le départ,
 * a = cap (0 = vers -z, comme les personnages). stop = distance de la halte, trough = l'abreuvoir [x, z].
 */
export function createTrack({ points, stop, trough }) {
  let pts = points.map(([x, z], i) => ({ x, z, stop: i === stop }));
  for (let n = 0; n < 4; n++) {
    const next = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], mix = (k) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k });
      if (i && !a.stop) next.push(mix(0.25)); // le point de halte, lui, ne bouge pas
      if (i < pts.length - 2 && !b.stop) next.push(mix(0.75));
      else next.push(b);
    }
    pts = next;
  }
  const far = [0];
  for (let i = 1; i < pts.length; i++) far.push(far[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const length = far.at(-1);
  const point = (d) => {
    if (d <= 0) d = 0;
    if (d >= length) d = length;
    let lo = 1, hi = pts.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (far[m] < d) lo = m + 1;
      else hi = m;
    }
    const k = (d - far[lo - 1]) / (far[lo] - far[lo - 1] || 1), a = pts[lo - 1], b = pts[lo];
    return [a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k];
  };
  const X = pts.map((p) => p.x), Z = pts.map((p) => p.z), x0 = Math.min(...X), x1 = Math.max(...X), z0 = Math.min(...Z), z1 = Math.max(...Z);
  return {
    length,
    trough,
    stop: far[pts.findIndex((p) => p.stop)],
    at(d) {
      const [x, z] = point(d), [ax, az] = point(d - 1.4), [bx, bz] = point(d + 1.4);
      return { x, z, a: Math.atan2(ax - bx, az - bz) };
    },
    has(x, z, pad = 0) {
      // Demandé pour chaque mètre carré d'herbe : on écarte d'abord ce qui est loin, morceau par morceau.
      const r = TRACK + pad;
      if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) return false;
      return pts.some((b, i) => {
        if (!i) return false;
        const a = pts[i - 1];
        if ((x < a.x - r && x < b.x - r) || (x > a.x + r && x > b.x + r) || (z < a.z - r && z < b.z - r) || (z > a.z + r && z > b.z + r)) return false;
        const dx = b.x - a.x, dz = b.z - a.z, k = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(x - a.x - dx * k, z - a.z - dz * k) < r;
      });
    },
  };
}

const PACE = 1.55, REST = 75, SOFT = 3; // vitesse, durée de la halte et du freinage, en secondes
/**
 * Avancée de la caravane à l'instant t : { d = distance parcourue par la tête, gait = 0 (à l'arrêt) à 1 }.
 * train = longueur du convoi. La page s'ouvre un peu avant l'arrivée au puits.
 */
export function march(t, track, train = 40) {
  const go = track.stop / PACE + SOFT / 2, rest = REST, end = (track.length + train - track.stop) / PACE + SOFT / 2, period = go + rest + end;
  let u = (((t + go - 22) % period) + period) % period;
  // Vitesse qui décroît (ou croît) en ligne droite sur SOFT secondes.
  if (u < go) {
    const left = go - u;
    return left < SOFT ? { d: track.stop - (PACE * left * left) / (2 * SOFT), gait: left / SOFT } : { d: u * PACE, gait: 1 };
  }
  u -= go;
  if (u < rest) return { d: track.stop, gait: 0 };
  u -= rest;
  return u < SOFT ? { d: track.stop + (PACE * u * u) / (2 * SOFT), gait: u / SOFT } : { d: track.stop + PACE * (u - SOFT / 2), gait: 1 };
}
