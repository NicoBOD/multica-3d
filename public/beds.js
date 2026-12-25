// Jardin andalou, sans 3D : une plate-bande par jour du mois, et ce qui y pousse selon le nombre de
// tâches réussies ce jour-là. Repère du jardin : son centre, l'entrée côté mer en +z.

/** Ce que vaut chaque plante, de la plus grande à la plus petite. max = places dans une plate-bande. */
export const PLANTS = [
  { kind: "palm", n: 250, max: 5, one: "un palmier", label: "Palmier" },
  { kind: "orange", n: 50, max: 4, one: "un oranger", label: "Oranger" },
  { kind: "rose", n: 10, max: 4, one: "un rosier", label: "Rosier" },
  { kind: "flower", n: 1, max: 9, one: "une fleur", label: "Fleur" },
];
/** { palm, orange, rose, flower } pour n tâches réussies. */
export function plantsOf(n) {
  let left = Math.max(0, Math.floor(n || 0));
  return Object.fromEntries(PLANTS.map((p) => {
    const k = Math.min(p.max, Math.floor(left / p.n));
    left -= k * p.n;
    return [p.kind, k];
  }));
}

export const BED = { w: 5.6, d: 4 };
const XS = [-11.2, -4.9, 4.9, 11.2], ZS = [-20.6, -15.2, -9.8, -4.4, 4.4, 9.8, 15.2, 20.6];
/** Centre de la plate-bande d'un jour : quatre par rang, comme on lit une page depuis l'entrée. */
export const bedAt = (day) => ({ x: XS[(day - 1) % 4], z: ZS[Math.floor((day - 1) / 4)] });
export const SLOTS = XS.length * ZS.length;
/** Jour de la plate-bande sous ce point, ou null. pad élargit les plates-bandes. */
export function dayAt(x, z, pad = 0) {
  const c = XS.findIndex((v) => Math.abs(x - v) <= BED.w / 2 + pad), r = ZS.findIndex((v) => Math.abs(z - v) <= BED.d / 2 + pad);
  return c < 0 || r < 0 ? null : r * 4 + c + 1;
}
export const FOUNTAIN = 2.3; // rayon à contourner
/** Peut-on marcher ici ? Les allées et les entrées, ni les plates-bandes, ni la fontaine, ni la haie. */
export function onPath(x, z) {
  if (Math.hypot(x, z) < FOUNTAIN || dayAt(x, z, 0.1)) return false;
  const hedge = (Math.abs(x) > 15.6 && Math.abs(x) < 17) || (Math.abs(z) > 23.8 && Math.abs(z) < 25);
  return !hedge || Math.abs(x) < 1.7 || Math.abs(z) < 1.7;
}

export const daysIn = (month) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
/** data = { month, today, days } → total du mois, compte du jour (null pour un mois passé) et meilleur jour. */
export function summary({ month, today, days }) {
  const list = Object.entries(days).map(([d, n]) => ({ day: Number(d), n })).filter((x) => x.n > 0), now = today.startsWith(month) ? Number(today.slice(8)) : null;
  return {
    total: list.reduce((s, x) => s + x.n, 0),
    now: now && (days[now] ?? 0),
    best: list.reduce((b, x) => (!b || x.n > b.n ? x : b), null),
  };
}
