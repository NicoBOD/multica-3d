import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

// three.js est livré avec le site : on indique à Node où le trouver.
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { return s === "three" ? { url: ${JSON.stringify(new URL("../public/vendor/three/three.module.min.js", import.meta.url).href)}, shortCircuit: true } : next(s, c); }`));
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
const { assignPrayer, prayerPlan, setWear, setWearMode, wearOf } = await import("../public/muslim.js");

const agents = (n) => Array.from({ length: n }, (_, i) => ({ id: `agent-${i}`, name: `Agent ${i}` }));
/** Mêmes places que buildPrayerRoom, sans la partie 3D. */
function spotsOf(plan) {
  const out = [{ zone: "imam", row: -1 }];
  for (let r = 0; r < plan.rows; r++) for (let c = 0; c < plan.per; c++) out.push({ zone: r < plan.menRows ? "barbe" : "hijab", row: r, c });
  return out;
}

test("barbe ou hijab : stable, réglable pour tous et par agent", () => {
  const list = agents(40);
  const first = list.map(wearOf);
  assert.deepEqual(list.map(wearOf), first);
  assert.ok(first.includes("barbe") && first.includes("hijab"));
  setWearMode("hijab");
  assert.ok(list.every((a) => wearOf(a) === "hijab"));
  setWear("agent-3", "barbe");
  assert.equal(wearOf(list[3]), "barbe");
  setWearMode("mixte");
  store.clear();
});

test("chacun a son tapis, l'imam est un homme et les femmes prient derrière", () => {
  for (let n = 1; n <= 40; n++) {
    const list = agents(n), plan = prayerPlan(list), spots = spotsOf(plan), out = assignPrayer(list, spots, new Map());
    assert.equal(out.size, n, `${n} agents`);
    assert.equal(new Set(out.values()).size, n);
    for (const a of list) {
      const s = out.get(a.id);
      if (s.zone === "imam") assert.equal(wearOf(a), "barbe");
      else assert.equal(s.zone, wearOf(a));
    }
  }
});

test("un départ laisse les autres en place, sauf une personne qui comble le rang", () => {
  const list = agents(20), spots = spotsOf(prayerPlan(list)), seats = new Map();
  assignPrayer(list, spots, seats);
  for (const gone of list) {
    const before = new Map(seats), copy = new Map(seats);
    const rest = list.filter((a) => a !== gone);
    assignPrayer(rest, spots, copy);
    const moved = rest.filter((a) => copy.get(a.id) !== before.get(a.id));
    assert.ok(moved.length <= 2, `${gone.id} : ${moved.length} déplacements`); // 2 si l'imam part
  }
});

test("les rangs restent serrés et l'imam présent, même quand des agents vont et viennent", () => {
  const all = agents(28), seats = new Map();
  let plan = null, seed = 7;
  const rand = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let step = 0; step < 200; step++) {
    const list = all.filter(() => rand() < 0.6);
    const next = prayerPlan(list, plan);
    if (plan && next !== plan) seats.clear(); // salle rebâtie
    plan = next;
    const spots = spotsOf(plan), out = assignPrayer(list, spots, seats);
    assert.equal(out.size, list.length, `étape ${step} : chacun a sa place`);
    if (list.length > 1 && list.some((a) => wearOf(a) === "barbe")) assert.ok([...out.values()].includes(spots[0]), `étape ${step} : un imam devant`);
    for (const wear of ["barbe", "hijab"]) {
      const rows = new Map();
      for (const s of out.values()) if (s.zone === wear) rows.set(s.row, (rows.get(s.row) ?? 0) + 1);
      assert.ok([...rows.values()].filter((n) => n < plan.per).length <= 1, `étape ${step} : un seul rang incomplet au plus`);
    }
  }
});

test("la salle n'est pas rebâtie pour un agent qui part ou revient", () => {
  const list = agents(20), plan = prayerPlan(list);
  assert.equal(prayerPlan(list.slice(1), plan), plan);
  assert.equal(prayerPlan(list, plan), plan);
});
