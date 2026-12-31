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
const WIDEST = 2.35; // largeur d'un étage par rapport à sa profondeur, au plus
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

// ---------- Disposition des pièces ----------

/**
 * Pièces que l'on peut déplacer, de gauche à droite : « haut » = rangée du fond, « bas » = rangée de
 * la façade. Les salles de réunion vont ensemble, car leur nombre suit les réunions ouvertes.
 */
export const DEFAULT_ROOMS = { haut: ["reunion", "repos", "bloques", "dortoir"], bas: ["travail", "accueil", "salon", "horsligne"] };
const SIDES = ["haut", "bas"];
const ROOM_IDS = SIDES.flatMap((side) => DEFAULT_ROOMS[side]);
const copy = (rooms) => ({ haut: [...rooms.haut], bas: [...rooms.bas] });

/** Remet d'aplomb une disposition lue dans le navigateur : chaque pièce une fois, jamais de rangée vide. */
export function cleanRooms(v) {
  const seen = new Set();
  const take = (side) => (Array.isArray(v?.[side]) ? v[side] : []).filter((id) => ROOM_IDS.includes(id) && !seen.has(id) && seen.add(id));
  const out = { haut: take("haut"), bas: take("bas") };
  for (const side of SIDES) for (const id of DEFAULT_ROOMS[side]) if (!seen.has(id)) out[side].push(id);
  return SIDES.every((side) => out[side].length) ? out : copy(DEFAULT_ROOMS);
}

/** Déplace une pièce à la place index de la rangée side. Refuse de vider une rangée. */
export function moveRoom(rooms, id, side, index) {
  const out = copy(rooms), from = SIDES.find((s) => out[s].includes(id));
  if (!from || !SIDES.includes(side) || (from !== side && out[from].length === 1)) return out;
  out[from].splice(out[from].indexOf(id), 1);
  out[side].splice(Math.max(0, Math.min(index, out[side].length)), 0, id);
  return out;
}

/** Coupe une rangée en deux moitiés de largeur proche, sans changer l'ordre. */
function halve(row) {
  const total = sum(row, (r) => r.w);
  let cut = 1, best = Infinity;
  for (let i = 1; i < row.length; i++) {
    const gap = Math.abs(total - 2 * sum(row.slice(0, i), (r) => r.w));
    if (gap < best) (best = gap), (cut = i);
  }
  return [row.slice(0, cut), row.slice(cut)];
}
/**
 * Rangées de l'étage, de la façade vers le fond. Quand l'étage deviendrait un long couloir, la rangée
 * la plus large passe à la ligne, comme un texte : le début derrière, la suite devant.
 */
function rowsOf(bas, haut) {
  const rows = [bas, haut].filter((r) => r.length);
  const cut = (i) => rows.splice(i, 1, ...halve(rows[i]).reverse());
  if (rows.length === 1) cut(0);
  while (rows.length < 4) {
    const wide = rows.map(rowWidth), W = Math.max(...wide) + SIDE * 2;
    const D = sum(rows, (r) => Math.max(...r.map((x) => x.d))) + BACK + FRONT + PATIO + AISLE * (rows.length - 2);
    const i = wide.indexOf(Math.max(...wide));
    if (W / D <= WIDEST || rows[i].length === 1) break;
    cut(i);
  }
  return rows;
}

/** prayer = salle de prière (mode muslim), sinon null : une salle de repos ordinaire. */
export function plan(data, { compact = false, dormN = 0, confN = 1, prayer = null, rooms = DEFAULT_ROOMS } = {}) {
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

  const named = { reunion: confs, repos: [rest], bloques: [meeting], dortoir: dorm ? [dorm] : [], travail: [work], accueil: [reception], salon: [lounge], horsligne: [sleep] };
  for (const [id, list] of Object.entries(named)) for (const r of list) r.id = id;
  const split = rowsOf(rooms.bas.flatMap((id) => named[id]), rooms.haut.flatMap((id) => named[id]));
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
  return { W, D, rows, rooms: [work], lounge, rest, meeting, sleep, reception, dorm, confs, all: split.flat() };
}

// ---------- Visite à pied : les cloisons arrêtent, les portes laissent passer ----------

export const DOOR = 2.2; // largeur d'une porte
const BODY = 0.35; // on s'arrête à cette distance d'une cloison
const DOORS = new Set(["work", "conf"]), OPEN_FRONT = new Set(["meeting", "dorm"]); // fermées avec une porte ; fermées sur trois côtés
const walled = (r) => DOORS.has(r.kind) || OPEN_FRONT.has(r.kind) || Boolean(r.prayer);
/** Cloisons de l'étage : [x0, z0, x1, z1], calculées une fois par plan. */
function wallsOf(p) {
  return (p.walls ??= p.all.filter(walled).flatMap((r) => {
    const x1 = r.x + r.w, z1 = r.z + r.d, half = (r.w - DOOR) / 2;
    return [[r.x, r.z, x1, r.z], [r.x, r.z, r.x, z1], [x1, r.z, x1, z1], ...(DOORS.has(r.kind) ? [[r.x, z1, r.x + half, z1], [x1 - half, z1, x1, z1]] : [])];
  }));
}
/** Le trajet droit de (ax, az) à (bx, bz) coupe-t-il une cloison ? */
const crosses = (p, ax, az, bx, bz) => wallsOf(p).some(([x0, z0, x1, z1]) => {
  const [a, b, w, u0, u1, ua, ub] = x0 === x1 ? [ax, bx, x0, z0, z1, az, bz] : [az, bz, z0, x0, x1, ax, bx];
  if ((a - w) * (b - w) >= 0) return false;
  const u = ua + ((ub - ua) * (w - a)) / (b - a);
  return u > u0 - BODY && u < u1 + BODY;
});
/** Trop près d'une cloison, alors qu'on ne l'était pas : déjà collé à elle, on peut toujours s'en écarter. */
const presses = (p, ax, az, bx, bz) => wallsOf(p).some(([x0, z0, x1, z1]) => {
  const near = (x, z) => x > x0 - BODY && x < x1 + BODY && z > z0 - BODY && z < z1 + BODY;
  return near(bx, bz) && !near(ax, az);
});
/** Un pas à l'étage : [x, z] où l'on arrive, en glissant le long des cloisons. */
export function stepOn(p, [ax, az], [bx, bz]) {
  return [[bx, bz], [bx, az], [ax, bz]].find(([x, z]) => !presses(p, ax, az, x, z) && !crosses(p, ax, az, x, z)) ?? [ax, az];
}
/** Chemin à pied : tout droit si rien ne gêne, sinon par les portes et les allées, comme les agents. */
export function wayOn(p, from, to) {
  if (!crosses(p, ...from, ...to)) return [to];
  const roomAt = ([x, z]) => p.all.find((r) => walled(r) && x > r.x && x < r.x + r.w && z > r.z && z < r.z + r.d);
  const door = (r) => [[r.x + r.w / 2, r.z + r.d - 0.8], [r.x + r.w / 2, r.z + r.d + 0.8]], a = roomAt(from), b = roomAt(to);
  const out = a ? door(a) : [], back = b ? door(b).reverse() : [], start = out.at(-1) ?? from, end = back[0] ?? to;
  return [...out, ...lanePath(p, rowAt(p, start[1] - 1), start[0], rowAt(p, end[1] - 1), end[0]), ...back, to];
}

// ---------- Patio ----------

const SLOT = 5.2; // entre deux emplacements du patio
/**
 * Emplacements du patio, de part et d'autre de la fontaine posée en mid : { slots: [{ i, side, x }], basin }.
 * free(x, r) = rien ne gêne à moins de r ; hides(x) = ce qui cacherait le bassin d'ablutions, long de 2 × half. Le
 * bassin prend l'emplacement le mieux visible ; room = écart en plus de chaque côté de lui, pour passer à pied
 * entre lui et une table.
 */
export function patioSlots(mid, { free, hides, half, room = 0 }) {
  const slots = [];
  for (let i = 1; i < 9; i++) for (const side of [-1, 1]) slots.push({ i, side, x: mid + side * i * SLOT });
  slots.sort((a, b) => Math.round(hides(a.x) - hides(b.x)) || a.i - b.i); // les tables les mieux visibles se remplissent d'abord
  const pushed = (o, n) => o.x + o.side * room * n, own = (o) => (o.i > 1 ? 1 : 0); // contre la fontaine, le bassin n'a pas de table de ce côté
  const basin = slots.find((o) => free(pushed(o, own(o)), half + 0.3)) ?? null;
  if (basin) for (const o of slots) if (o.side === basin.side && o.i >= basin.i) o.x = pushed(o, own(basin) + (o === basin ? 0 : 1));
  return { slots, basin };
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
