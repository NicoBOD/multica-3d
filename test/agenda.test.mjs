import assert from "node:assert/strict";
import test from "node:test";
import "./three.mjs";
const { hoursOf, renderAgenda } = await import("../public/schedules.js");

test("l'agenda se lit comme un tableau, avec l'heure de chaque passage (#206)", () => {
  const el = { innerHTML: "" };
  renderAgenda(el, { data: { agents: [{ id: "a", name: "Alma" }], schedules: [{ id: "s", title: "Veille", agentId: "a", status: "active", nextRunAt: new Date(Date.now() + 3600_000).toISOString(), triggers: [{ kind: "schedule", cron: "15 7,19 * * *", tz: "Europe/Paris" }] }] }, selectedId: null });
  assert.match(el.innerHTML, /role="table" aria-label="Tâches planifiées"/);
  assert.equal(el.innerHTML.match(/role="columnheader"/g).length, 3);
  assert.equal(el.innerHTML.match(/role="cell"/g).length, 3);
  assert.match(el.innerHTML, /<span class="sr-only">(07:15, 19:15|19:15, 07:15)<\/span>/);
});

test("une tâche très fréquente dit combien de passages suivent", () => {
  const t = Date.parse("2026-12-31T08:00:00Z");
  assert.equal(hoursOf([]), "aucun passage");
  assert.match(hoursOf(Array.from({ length: 144 }, (_, k) => t + k * 600_000)), /^09:00, 09:10.* et 132 autres$/);
});
