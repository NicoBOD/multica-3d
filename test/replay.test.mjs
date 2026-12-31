import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDay, hourMarks, midnightOf, peakOf, shapeOf, skipQuiet, snapshotAt } from "../public/replay.js";

const tz = "Europe/Paris";
const live = { agents: [{ id: "a", name: "A", state: "idle", work: [] }, { id: "b", name: "B", state: "working", work: [{ id: "x" }] }, { id: "c", name: "C", state: "offline", work: [] }], schedules: [], meetings: [{ id: "m" }] };
const runs = [
  { id: "r0", agent: "b", issue: null, kind: "chat", status: "completed", start: "2026-06-09T21:50:00Z", end: "2026-06-09T22:10:00Z" }, // commencée la veille au soir (heure de Paris)
  { id: "r1", agent: "a", issue: "i1", kind: "direct", status: "completed", start: "2026-06-10T07:00:00Z", end: "2026-06-10T07:30:00Z" },
  { id: "r2", agent: "b", issue: "i2", kind: "direct", status: "failed", start: "2026-06-10T07:10:00Z", end: "2026-06-10T07:12:00Z" },
];
const day = () => buildDay({ date: "2026-06-10", tz, runs, issues: { i1: { identifier: "T-1", title: "Un" } }, now: Date.parse("2026-06-12T00:00:00Z") });
const at = (iso) => Date.parse(iso);

test("minuit tient compte du fuseau et du changement d'heure", () => {
  assert.equal(new Date(midnightOf("2026-06-10", tz)).toISOString(), "2026-06-09T22:00:00.000Z");
  assert.equal(new Date(midnightOf("2026-12-10", tz)).toISOString(), "2026-12-09T23:00:00.000Z");
  assert.equal((midnightOf("2026-03-30", tz) - midnightOf("2026-03-29", tz)) / 3600_000, 23);
  assert.equal((midnightOf("2026-10-26", tz) - midnightOf("2026-10-25", tz)) / 3600_000, 25);
});
test("les exécutions sont bornées à la journée, et l'activité comptée par quart d'heure", () => {
  const d = day();
  assert.equal(d.runs[0].a, d.from);
  assert.equal(d.runs[0].began, false);
  assert.equal(d.bins.length, 96);
  assert.equal(d.bins[9 * 4], 2);
  assert.equal(d.bins[12 * 4], 0);
  assert.equal(d.events.filter((e) => e.start).length, 2); // le début de la veille n'est pas annoncé
});
test("l'instant t : qui travaille, sur quoi, et le bilan jusque-là", () => {
  const s = snapshotAt(day(), at("2026-06-10T07:11:00Z"), live), by = Object.fromEntries(s.agents.map((a) => [a.id, a]));
  assert.equal(by.a.state, "working");
  assert.equal(by.a.work[0].issue.identifier, "T-1");
  assert.equal(by.b.state, "working");
  assert.equal(by.c.state, "offline");
  assert.deepEqual(s.meetings, []);
  const later = snapshotAt(day(), at("2026-06-10T08:00:00Z"), live).agents;
  assert.equal(later[1].state, "idle"); // et non l'état du direct
  assert.deepEqual(later[1].today, { runs: 2, ok: 1, failed: 1 });
});
test("une exécution très courte reste visible, sans fausser le bilan", () => {
  const t = at("2026-06-10T07:20:00Z");
  assert.equal(snapshotAt(day(), t, live).agents[1].state, "idle");
  const held = snapshotAt(day(), t, live, 15 * 60_000).agents[1];
  assert.equal(held.state, "working");
  assert.equal(held.today.failed, 1);
});
test("les heures creuses sont sautées, et le plan prévoit assez de places", () => {
  const d = day();
  assert.equal(skipQuiet(d, at("2026-06-10T01:00:00Z")), at("2026-06-10T06:54:00Z"));
  assert.equal(skipQuiet(d, at("2026-06-10T07:05:00Z")), at("2026-06-10T07:05:00Z"));
  assert.equal(peakOf(d), 2);
  assert.equal(shapeOf(d, live).filter((a) => a.state === "working").length, 2);
  assert.equal(shapeOf(d, live).filter((a) => a.state === "offline").length, 1);
});
test("une journée vide, ou en cours, ne plante pas", () => {
  const none = buildDay({ date: "2026-06-10", tz, runs: [], now: at("2026-06-12T00:00:00Z") });
  assert.equal(none.runs.length, 0);
  assert.equal(snapshotAt(none, none.start, live).agents[1].state, "idle");
  const open = buildDay({ date: "2026-06-10", tz, runs: [{ id: "r", agent: "a", start: "2026-06-10T07:00:00Z", end: null, status: "running" }], now: at("2026-06-10T07:40:00Z") });
  assert.equal(open.runs[0].b, at("2026-06-10T07:40:00Z"));
  assert.equal(open.runs[0].ended, false);
});
test("jour de changement d'heure : le repère de midi est là où il est midi (#223)", () => {
  const noon = (date) => {
    const d = buildDay({ date, tz, runs: [], now: at("2026-12-31T00:00:00Z") }), t = at(`${date}T12:00:00Z`) - (date === "2026-10-25" ? 1 : 2) * 3_600_000; // 12 h à Paris : l'hiver revient le 25 octobre
    return [hourMarks(d)[4][1], ((t - d.from) / (d.to - d.from)) * 100];
  };
  for (const date of ["2026-10-25", "2026-03-29", "2026-06-10"]) assert.equal(...noon(date));
  assert.deepEqual([hourMarks(null)[4], hourMarks(null)[8]], [[12, 50], [24, 100]]);
});
