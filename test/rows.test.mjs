// Ce qui s'ouvre d'un clic s'ouvre aussi au clavier, et une lecture qui passe ne reprend pas la main.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import "./three.mjs";
import { put } from "../public/reread.js";

const { renderAgenda, renderScheduleList } = await import("../public/schedules.js");
const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), "utf8");
const data = { agents: [{ id: "a1", name: "Aline", machine: "PC" }], schedules: [{ id: "s1", title: "Bilan", status: "active", agentId: "a1", triggers: [{ kind: "schedule", cron: "15 7 * * *", tz: "UTC" }] }] };

test("lignes : la liste et l'agenda des tâches ont un vrai bouton par ligne (#57)", () => {
  for (const draw of [renderScheduleList, renderAgenda]) {
    const el = { innerHTML: "" };
    draw(el, { data, query: "", filter: "all" });
    assert.match(el.innerHTML, /data-sched="s1"[\s\S]*<button type="button" class="bare" data-at="s1">/, draw.name);
  }
});

test("lignes : agents, participants, historique, fil et « Maintenant » aussi (#57)", async () => {
  for (const [f, n] of [["app.js", 2], ["history.js", 3], ["extras.js", 1], ["agent-panel.js", 1]]) assert.equal((await read(f)).match(/class="bare" data-at=/g)?.length, n, f);
  assert.match(await read("meetings.js"), /class="bare" role="checkbox" aria-checked="false" data-pick=/);
});

test("lignes : une lecture sans changement ne redessine rien (#62)", async () => {
  let wrote = 0;
  const box = { set innerHTML(_v) { wrote++; } };
  assert.ok(put(box, "<b>1</b>"));
  assert.ok(!put(box, "<b>1</b>"));
  assert.equal(wrote, 1);
  assert.doesNotMatch(await read("app.js"), /\$\("#(filters|agent-list|grid2d)"\)\.innerHTML/, "ces zones passent par redraw()");
});
