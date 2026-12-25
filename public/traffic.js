// La circulation, sans three.js (testable avec Node) : chaque véhicule suit celui de devant, freine
// aux feux, laisse passer les piétons et, pour les bus, s'arrête aux arrêts.
export const HALF = 320, RING = HALF * 2;
/** Demi-largeur d'un passage, et recul de la ligne d'arrêt. */
export const LINE = 3.4;
const wrap = (d) => ((d % RING) + RING) % RING;
const ACC = 2.1, BRAKE = 3, GAP = 1.7, HEADWAY = 1.15, HARD = 7;

/** Accélération pour rester à bonne distance d'un obstacle situé à `gap` mètres et roulant à `v2`. */
const follow = (v, v0, gap, v2) => {
  const want = GAP + Math.max(0, v * HEADWAY + (v * (v - v2)) / (2 * Math.sqrt(ACC * BRAKE)));
  return ACC * (1 - (v / v0) ** 4 - (want / Math.max(0.05, gap)) ** 2);
};

/**
 * fleet = [{ kind, len, v0, dir }] ; crossings = [{ x, light, … }] ; stops = [{ x, dir }].
 * light(c, t) → { cars, walk } ; walkers(i) → vrai si un piéton traverse ou attend au passage i ;
 * busy(i) → vrai si quelqu'un est sur la chaussée : personne ne passe, même au vert.
 */
export function createTraffic({ fleet, crossings, stops = [], light, walkers = () => false, busy = () => false }) {
  const lanes = [1, -1].map((dir) => {
    const list = fleet.filter((f) => f.dir === dir), step = RING / Math.max(1, list.length);
    return list.map((f, i) => ({ ...f, s: -HALF + (i + 0.3) * step + ((i * 7) % 5) * 0.8, v: f.v0 * 0.8, brake: false, dwell: 0, served: -1 }));
  });
  const cars = lanes.flat();
  /** Distance de l'avant d'un véhicule à la ligne d'arrêt du passage c. */
  const toLine = (o, c) => {
    const d = wrap(o.dir * c.x - LINE - (o.s + o.len / 2));
    return d > RING - 1.2 ? 0 : d; // à peine mordue : on est encore à la ligne
  };
  function step(dt, t) {
    for (const lane of lanes) lane.forEach((o, i) => {
      const lead = lane.length > 1 ? lane[(i + 1) % lane.length] : null, front = o.s + o.len / 2, gap = lead ? wrap(lead.s - lead.len / 2 - front) : RING;
      let room = gap, a = follow(o.v, o.v0, gap, lead?.v ?? 9);
      const halt = (d) => {
        if (d < room) room = d;
        a = Math.min(a, follow(o.v, o.v0, d + GAP - 0.25, 0));
      };
      crossings.forEach((c, k) => {
        const d = toLine(o, c);
        if (d > 70) return;
        const s = light(c, t), can = d > (o.v * o.v) / (2 * 3.6), full = lead && gap < d + LINE * 2 + o.len + 0.6 && lead.v < 1.2;
        const late = d > (o.v * o.v) / (2 * HARD); // en freinant fort, on s'arrête encore à temps
        if (busy(k) && (d > 0.01 || o.v < 0.3) && (can || late)) halt(d);
        else if (c.light ? s.cars === "stop" && (d > 0.01 || o.v < 0.3) && (can || late) : walkers(k) && can) halt(d);
        else if (c.light && s.cars === "amber" && can) halt(d);
        else if (full && can) halt(d);
      });
      if (o.kind === "bus") stops.forEach((p, k) => {
        if (p.dir !== o.dir) return;
        const d = wrap(p.dir * p.x - o.s);
        if (o.served === k) return void (d > 40 && d < RING - 30 && (o.served = -1));
        if (d < 60 || d > RING - 1) {
          halt(d > RING - 1 ? 0 : d);
          if ((d < 0.7 || d > RING - 1) && o.v < 0.15) (o.dwell += dt) > 7 && ((o.served = k), (o.dwell = 0));
        }
      });
      a = Math.max(-HARD, a);
      o.brake = a < -0.7 || o.v < 0.2;
      o.v = Math.max(0, o.v + a * dt);
      const move = Math.min(o.v * dt, Math.max(0, room - (room === gap ? 0.4 : 0)));
      if (move < o.v * dt) o.v = move / dt;
      o.s = o.s + move >= HALF ? o.s + move - RING : o.s + move;
      o.roll = (o.roll ?? 0) + move;
      o.accel = (o.accel ?? 0) + (a - (o.accel ?? 0)) * Math.min(1, dt * 6);
    });
  }
  /** Un véhicule occupe-t-il le passage ? */
  const on = (k) => cars.some((o) => Math.abs(wrap(o.s - o.dir * crossings[k].x + HALF) - HALF) < o.len / 2 + 1.7);
  return {
    cars,
    step,
    on,
    /** Position sur l'avenue. */
    xOf: (o) => o.dir * o.s,
    /** Un piéton peut-il s'engager au passage k (il met `need` secondes à traverser) ? */
    clear(k, t, need = 9) {
      const c = crossings[k], s = light(c, t);
      if (c.light && !(s.walk && s.left > need * 0.62)) return false;
      return cars.every((o) => {
        const d = toLine(o, c), past = wrap(o.s - o.len / 2 - (o.dir * c.x + 2.2)); // arrière déjà passé ?
        if (past > RING - o.len - 6 - LINE) return d < 4 && o.v < 0.3; // tout près : seulement s'il est à l'arrêt devant la ligne
        if (d > 70 || o.v < 0.25) return true;
        return c.light ? d > (o.v * o.v) / (2 * 3.6) : d / o.v > need * 0.8; // au feu, il lui suffit de pouvoir s'arrêter
      });
    },
  };
}
