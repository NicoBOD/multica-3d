import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ROOMS, cleanRooms, lanePath, moveRoom, patioSlots, plan, rowAt, stepOn, wayOn } from "../public/floorplan.js";

/** n agents répartis entre les états, de façon stable. */
const office = (n, mix = ["working", "idle", "rested", "blocked", "idle", "rested", "offline"]) => ({
  machines: [],
  agents: Array.from({ length: n }, (_, i) => {
    const s = mix[i % mix.length];
    return { id: `a${i}`, state: s === "rested" ? "idle" : s, today: s === "rested" ? { runs: 2 } : null };
  }),
});
const cases = [];
for (const n of [0, 1, 6, 25, 60, 120]) for (const dormN of [0, 5, 12]) for (const confN of [1, 4]) for (const compact of [false, true]) cases.push([n, { dormN, confN, compact }]);
/** Dispositions très différentes de celle d'origine, dont des rangées déséquilibrées. */
const LAYOUTS = [
  { haut: ["travail", "accueil", "salon", "horsligne"], bas: ["reunion", "repos", "bloques", "dortoir"] },
  { haut: ["dortoir"], bas: ["horsligne", "salon", "accueil", "travail", "bloques", "repos", "reunion"] },
  { haut: ["repos", "reunion", "travail", "bloques", "salon", "accueil", "horsligne"], bas: ["dortoir"] },
];
for (const rooms of LAYOUTS) for (const n of [1, 25, 120]) for (const dormN of [0, 9]) cases.push([n, { rooms, dormN, confN: 2 }]);
cases.push([25, { prayer: { kind: "rest", prayer: true, per: 6, rows: 3, menRows: 2, w: 10.4, d: 11.1 } }]);

test("les salles restent dans le bâtiment et ne se touchent pas", () => {
  for (const [n, opt] of cases) {
    const p = plan(office(n), opt), what = `${n} agents ${JSON.stringify(opt)}`;
    for (const r of p.all) {
      assert.ok(r.x >= 4 && r.x + r.w <= p.W - 4 + 1e-6, `${what} : ${r.kind} dépasse en largeur`);
      assert.ok(r.z >= 3 && r.z + r.d <= p.D - 4, `${what} : ${r.kind} dépasse en profondeur`);
      assert.ok(r.w >= r.w0 - 1e-6 && r.d >= r.d0 - 1e-6, `${what} : ${r.kind} a rétréci`);
    }
    for (const [i, a] of p.all.entries()) for (const b of p.all.slice(i + 1)) {
      const apart = a.x + a.w + 1.5 <= b.x || b.x + b.w + 1.5 <= a.x || a.z + a.d + 4 <= b.z || b.z + b.d + 4 <= a.z;
      assert.ok(apart, `${what} : ${a.kind} et ${b.kind} trop proches`);
    }
  }
});

test("un étage large, pas un long couloir", () => {
  for (const [n, opt] of cases) {
    if (opt.compact) continue;
    const p = plan(office(n), opt), ratio = p.W / p.D;
    assert.ok(ratio > 1 && ratio < 2.4, `${n} agents ${JSON.stringify(opt)} : ${p.W.toFixed(0)} × ${p.D.toFixed(0)}`);
  }
});

test("on va de n'importe quelle salle à une autre sans traverser les murs", () => {
  for (const [n, opt] of cases) {
    const p = plan(office(n), opt);
    for (const a of p.all) for (const b of p.all) {
      const pts = lanePath(p, a.row, a.x + a.w / 2, b.row, b.x + b.w / 2);
      assert.equal(rowAt(p, a.z + a.d / 2), a.row);
      assert.equal(rowAt(p, pts[0][1]), a.row);
      for (let i = 1; i < pts.length; i++) {
        const [x0, z0] = pts[i - 1], [x1, z1] = pts[i];
        assert.ok(Math.abs(x0 - x1) < 1e-6 || Math.abs(z0 - z1) < 1e-6, "on marche droit, sans couper en biais");
        for (const r of p.all) {
          const hit = Math.max(x0, x1) > r.x - 0.4 && Math.min(x0, x1) < r.x + r.w + 0.4 && Math.max(z0, z1) > r.z - 0.4 && Math.min(z0, z1) < r.z + r.d + 0.4;
          assert.ok(!hit, `${n} agents ${JSON.stringify(opt)} : ${a.kind} → ${b.kind} traverse ${r.kind}`);
        }
      }
    }
  }
});

const kinds = (list) => list.map((r) => r.id);
const inRow = (p, i) => kinds(p.all.filter((r) => r.row === i).sort((a, b) => a.x - b.x));
test("disposition d'origine : prière en haut au milieu, travail, accueil puis salon en bas", () => {
  const p = plan(office(25), { dormN: 9, confN: 2, prayer: { kind: "rest", prayer: true, w: 14, d: 11.1 } });
  assert.deepEqual(inRow(p, 1), ["reunion", "reunion", "repos", "bloques", "dortoir"]);
  assert.deepEqual(inRow(p, 0), ["travail", "accueil", "salon", "horsligne"]);
  const mid = (r) => (r.x + r.w / 2) / p.W;
  assert.ok(Math.abs(mid(p.rest) - 0.5) < 0.12, `prière à ${mid(p.rest)}`);
  assert.ok(Math.abs(mid(p.reception) - 0.5) < 0.12, `accueil à ${mid(p.reception)}`);
});

test("les pièces suivent la disposition choisie, dans l'ordre", () => {
  const p = plan(office(6), { dormN: 5, rooms: LAYOUTS[0] });
  assert.deepEqual(inRow(p, 0), ["reunion", "repos", "bloques", "dortoir"]);
  assert.deepEqual(inRow(p, 1), ["travail", "accueil", "salon", "horsligne"]);
});

test("toujours deux rangées au moins : le patio a besoin d'elles", () => {
  for (const [n, opt] of cases) assert.ok(plan(office(n), opt).rows.length >= 2);
  // Une rangée qui ne contient qu'un dortoir sans tâche planifiée n'existe pas.
  assert.equal(plan(office(6), { rooms: LAYOUTS[1] }).all.length, 7);
});

test("déplacer une pièce", () => {
  const a = moveRoom(DEFAULT_ROOMS, "salon", "haut", 1);
  assert.deepEqual(a, { haut: ["reunion", "salon", "repos", "bloques", "dortoir"], bas: ["travail", "accueil", "horsligne"] });
  assert.deepEqual(moveRoom(DEFAULT_ROOMS, "travail", "bas", 99).bas, ["accueil", "salon", "horsligne", "travail"]);
  assert.deepEqual(moveRoom(LAYOUTS[1], "dortoir", "bas", 0), LAYOUTS[1], "une rangée ne se vide pas");
  assert.deepEqual(moveRoom(DEFAULT_ROOMS, "cave", "bas", 0), DEFAULT_ROOMS);
  assert.deepEqual(DEFAULT_ROOMS.bas, ["travail", "accueil", "salon", "horsligne"], "l'original ne change pas");
});

test("une disposition abîmée ou incomplète est réparée", () => {
  for (const bad of [null, 3, "x", {}, { haut: [] }, { haut: "repos", bas: 4 }]) assert.deepEqual(cleanRooms(bad), DEFAULT_ROOMS);
  const c = cleanRooms({ haut: ["salon", "salon", "cave"], bas: ["repos"] });
  assert.equal(new Set([...c.haut, ...c.bas]).size, 8);
  assert.equal(c.haut.length + c.bas.length, 8);
  assert.equal(c.haut[0], "salon");
  assert.equal(c.bas[0], "repos");
});

test("jours de fête : on passe à pied entre le bassin d'ablutions et la table voisine", () => {
  const BASIN = 3.1, TABLE = 2.3, WALK = { basin: 3.45, table: 2.55 }; // piliers et tapis compris ; détour des agents autour de chacun
  for (const W of [50, 66, 83, 120]) for (const hide of [() => 0, (x) => (x < W / 2 ? 0 : 5), (x) => (Math.abs(x - W / 2) < 9 ? 5 : 0)]) {
    const mid = W / 2, free = (x, r) => x > 7 && x < W - 7 && Math.abs(x - (mid + 12)) > r + 1.9;
    const { slots, basin } = patioSlots(mid, { free, hides: hide, half: 2.9, room: 1.6 }), tables = slots.filter((o) => o !== basin && free(o.x, 2.35));
    assert.ok(basin && free(basin.x, 3.2) && tables.length > 1, `${W} m`);
    for (const t of tables) {
      const gap = Math.abs(t.x - basin.x);
      assert.ok(gap - WALK.table > BASIN + 0.3 && gap - WALK.basin > TABLE + 0.3, `${W} m : ${gap.toFixed(1)} m entre le bassin et la table`);
      for (const u of tables) assert.ok(u === t || Math.abs(u.x - t.x) > TABLE * 2, "les tables ne se touchent pas");
    }
    assert.ok(Math.abs(basin.x - mid) > BASIN + 2, "ni le bassin et la fontaine");
  }
});

/** Marche de from vers chaque point, pas à pas ; rend l'arrivée et les cloisons traversées. */
function stroll(p, from, way, pace = 0.2) {
  let at = from, through = 0;
  const inside = ([x, z]) => p.all.findIndex((r) => x > r.x && x < r.x + r.w && z > r.z && z < r.z + r.d);
  for (const [tx, tz] of way) for (let n = 0; n < 900; n++) {
    const d = Math.hypot(tx - at[0], tz - at[1]);
    if (d < 0.15) break;
    const k = Math.min(1, pace / d), next = stepOn(p, at, [at[0] + (tx - at[0]) * k, at[1] + (tz - at[1]) * k]), a = inside(at), b = inside(next);
    for (const i of a === b ? [] : [a, b]) {
      const r = p.all[i];
      if (r && ["work", "conf"].includes(r.kind) && !(Math.abs(next[0] - r.x - r.w / 2) < 1.1 && Math.abs(next[1] - r.z - r.d) < 0.7)) through++;
      if (r && ["meeting", "dorm"].includes(r.kind) && Math.abs(next[1] - r.z - r.d) > 0.7) through++;
    }
    at = next;
  }
  return { at, through };
}
test("visite à pied : on entre par la porte, jamais par une cloison", () => {
  for (const [n, opt] of cases.filter((_, i) => i % 4 === 0)) {
    const p = plan(office(n), opt), middle = (r) => [r.x + r.w / 2, r.z + r.d / 2], what = `${n} agents ${JSON.stringify(opt)}`;
    for (const a of p.all) {
      // Droit devant, contre les cloisons des côtés et du fond.
      const [x, z] = middle(a);
      for (const to of [[x - 40, z], [x + 40, z], [x, z - 40]]) assert.equal(stroll(p, [x, z], [to], 0.6).through, 0, `${what} : ${a.kind}`);
      for (const b of p.all) {
        const { at, through } = stroll(p, [x, z], wayOn(p, [x, z], middle(b)));
        assert.equal(through, 0, `${what} : ${a.kind} → ${b.kind}`);
        assert.ok(Math.hypot(at[0] - middle(b)[0], at[1] - middle(b)[1]) < 0.2, `${what} : ${a.kind} → ${b.kind} n'arrive pas`);
      }
    }
  }
});
