// Plan de l'étage : taille de chaque salle, rangement en rangées autour d'un patio, et chemins
// à pied. Aucune 3D ici, pour pouvoir tout vérifier avec des tests.
//
// Repère local d'un bâtiment : x de 0 à W (gauche → droite), z de 0 (fond) à D (façade).
// La rangée 0 est la plus proche de la façade. Toutes les portes donnent vers +z : la rangée 0
// ouvre sur la terrasse, les suivantes sur le patio ou l'allée devant elles.

export const SEAT_DX = 2; // distance entre deux chaises voisines
export const SIDE_N = 6; // places de chaque côté d’une table
export const BENCH_N = SIDE_N * 2;
export const BENCH_DZ = 6.2; // profondeur d'une table avec ses chaises et le passage
export const SET = 4.2; // un coin de discussion : 4 places
export const CONF_MAX = 6; // salles de réunion simultanées par bâtiment
export const CONF_CAP = 10;
export const DORM_MAX = 12; // lits du dortoir des tâches planifiées
export const BED_DX = 2.8;
export const BED_DZ = 3.8;

const SIDE = 4.6; // allée latérale, de chaque côté
const BACK = 3.2; // jardinières du fond
const FRONT = 4.6; // terrasse devant la première rangée
const PATIO = 8.6; // entre la première et la deuxième rangée
const AISLE = 5.4; // entre les rangées suivantes
const GAP = 1.6; // entre deux salles
const PASSAGE = 3.6; // passage au milieu d'une rangée
const LANE = 1.9; // les agents marchent à cette distance des portes
const GROW_W = 1.3, GROW_D = 1.45; // une salle s'étire au plus d'autant pour remplir sa rangée

/** Disponible qui a déjà travaillé aujourd'hui (va au repos ou à la prière). */
export const workedToday = (a) => (a.today?.runs ?? 0) > 0;
export const restingOf = (agents) => agents.filter((a) => a.state === "idle" && workedToday(a));

/** Espace de travail : des grandes tables de 12 places, sur deux colonnes à partir de trois. */
function planRoom(machine, agents) {
  const benches = Math.max(1, Math.ceil(agents.length / BENCH_N));
  const cols = benches > 2 ? 2 : 1;
  const len = SIDE_N * SEAT_DX + 1.2;
  return { kind: "work", machine, agents, benches, cols, len, w: cols * (len + 3.4) + 2.2, d: Math.ceil(benches / cols) * BENCH_DZ + 3 };
}

/** Salon ou repos : coins de discussion de 4 places, par paliers de 8 personnes. */
function loungePlan(kind, n) {
  const sets = Math.max(2, Math.ceil((Math.ceil(Math.max(n, 1) / 8) * 8) / 4));
  const cols = Math.ceil(Math.sqrt(sets * 1.4));
  return { kind, sets, cols, w: cols * SET + 2.4, d: Math.ceil(sets / cols) * SET + 4.8 };
}

const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);
const rowWidth = (row) => sum(row, (r) => r.w) + GAP * (row.length - 1) + (row.length > 1 ? PASSAGE - GAP : 0);

/** Coupe la liste (sans changer l'ordre) pour obtenir un étage large et sans vide. */
function splitRows(items, ratio) {
  const area = sum(items, (r) => r.w * r.d);
  let best = null;
  const walk = (start, rows) => {
    if (start === items.length) {
      const W = Math.max(...rows.map(rowWidth)) + SIDE * 2;
      const D = sum(rows, (r) => Math.max(...r.map((x) => x.d))) + BACK + FRONT + (rows.length > 1 ? PATIO + AISLE * (rows.length - 2) : 0);
      const score = Math.abs(Math.log(W / D / ratio)) + ((W * D) / area) * 0.22;
      if (!best || score < best.score) best = { score, rows };
      return;
    }
    if (rows.length === 4) return;
    for (let end = start + 1; end <= items.length; end++) walk(end, [...rows, items.slice(start, end)]);
  };
  walk(0, []);
  return best.rows;
}

/** prayer = salle de prière (mode muslim), sinon null : une salle de repos ordinaire. */
export function plan(data, { compact = false, dormN = 0, confN = 1, prayer = null } = {}) {
  const count = (state) => data.agents.filter((a) => a.state === state).length;
  const blocked = count("blocked"), offline = count("offline");
  // Des bureaux seulement pour ceux qui travaillent : pas d'océan de tables vides.
  const work = planRoom({ name: "Au travail", online: true }, data.agents.filter((a) => a.state === "working"));
  const lounge = loungePlan("lounge", data.agents.filter((a) => a.state === "idle" && !workedToday(a)).length);
  const rest = prayer ? { ...prayer } : loungePlan("rest", restingOf(data.agents).length);
  const meetCap = compact ? Math.max(4, Math.ceil(blocked / 4) * 4) : Math.max(8, Math.ceil(blocked / 8) * 8);
  const meeting = { kind: "meeting", cap: meetCap, w: Math.max(10, (meetCap / 2) * 1.7 + 4), d: 9.5 };
  const sCols = compact ? 3 : 6;
  const offCap = compact ? Math.max(3, Math.ceil(offline / 3) * 3) : Math.max(12, Math.ceil(offline / 6) * 6);
  const sleep = { kind: "offline", cap: offCap, cols: sCols, w: sCols * 1.9 + 2.5, d: Math.ceil(offCap / sCols) * 1.9 + 3.2 };
  const reception = compact ? { kind: "reception", w: 8, d: 8 } : { kind: "reception", w: 14, d: 10.5 };
  const dCols = Math.min(4, Math.max(1, dormN));
  const dorm = dormN ? { kind: "dorm", n: dormN, cols: dCols, w: dCols * BED_DX + 2.5, d: Math.ceil(dormN / dCols) * BED_DZ + 3 } : null;
  const confs = Array.from({ length: Math.min(CONF_MAX, Math.max(1, confN)) }, () => ({ kind: "conf", cap: CONF_CAP, w: 13, d: 10 }));

  // Les salles les plus vivantes devant : la prière, le travail et le salon.
  const order = [rest, work, lounge, reception, ...confs, meeting, ...(dorm ? [dorm] : []), sleep];
  const split = splitRows(order, compact ? 1.4 : 1.6);
  const inner = Math.max(...split.map(rowWidth));
  const W = inner + SIDE * 2;
  const depths = split.map((r) => Math.max(...r.map((x) => x.d)));
  const gaps = split.map((_, i) => (i === 0 ? FRONT : i === 1 ? PATIO : AISLE)); // espace devant chaque rangée
  const D = BACK + sum(depths, (d) => d) + sum(gaps, (g) => g);

  let front = D;
  const rows = split.map((row, i) => {
    front -= gaps[i];
    const deep = depths[i];
    // Les salles s'élargissent pour remplir la rangée ; le reste élargit les passages.
    const spare = inner - rowWidth(row);
    const k = Math.min(GROW_W, 1 + spare / sum(row, (r) => r.w));
    for (const r of row) {
      Object.assign(r, { w0: r.w, d0: r.d, row: i });
      r.w *= k;
      r.d = Math.min(deep, r.d * GROW_D);
    }
    const free = inner - sum(row, (r) => r.w);
    const mid = Math.max(1, Math.round(row.length / 2)); // le passage est avant cette salle
    const small = row.length > 1 ? Math.min(GAP * 2, (free - PASSAGE) / Math.max(1, row.length - 2)) : 0;
    const passage = free - small * Math.max(0, row.length - 2);
    let x = SIDE, cross = null;
    row.forEach((r, j) => {
      if (j) {
        const g = j === mid ? passage : small;
        if (j === mid) cross = x + g / 2;
        x += g;
      } else if (row.length === 1) x += free / 2;
      r.x = x;
      r.z = front - r.d;
      x += r.w;
    });
    const out = { z0: front - deep, z1: front, lane: front + LANE, gap: gaps[i], cross: [SIDE * 0.62, ...(cross == null ? [] : [cross]), W - SIDE * 0.62] };
    front -= deep;
    return out;
  });
  return { W, D, rows, rooms: [work], lounge, rest, meeting, sleep, reception, dorm, confs, all: order };
}

/** Rangée devant laquelle (ou dans laquelle) se trouve une profondeur z. */
export function rowAt(p, z) {
  const i = p.rows.findIndex((r) => z >= r.z0);
  return i < 0 ? p.rows.length - 1 : i;
}

/**
 * Chemin dans les allées entre deux portes : de l'abscisse sx devant la rangée a à l'abscisse ex
 * devant la rangée b. Change de rangée par le passage qui rallonge le moins.
 */
export function lanePath(p, a, sx, b, ex) {
  const pts = [[sx, p.rows[a].lane]];
  const step = b > a ? 1 : -1;
  let x = sx;
  for (let i = a; i !== b; i += step) {
    const cross = p.rows[step > 0 ? i : i - 1].cross; // on traverse la rangée la plus en façade des deux
    const c = cross.reduce((m, v) => (Math.abs(v - x) + Math.abs(v - ex) < Math.abs(m - x) + Math.abs(m - ex) ? v : m));
    pts.push([c, p.rows[i].lane], [c, p.rows[i + step].lane]);
    x = c;
  }
  pts.push([ex, p.rows[b].lane]);
  return pts;
}
