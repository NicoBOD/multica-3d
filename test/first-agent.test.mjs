import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { firstAgent, noAgent } from "../public/first-agent.js";
import { launch, until } from "./serveur.mjs";

test("sans agent : la première étape est une machine, puis un agent (#116)", () => {
  assert.equal(noAgent(null), false, "rien n'est encore lu : on ne sait pas");
  assert.equal(noAgent({ agents: [{}] }), false);
  assert.equal(noAgent({ agents: [] }), true);
  assert.match(firstAgent({ agents: [], linked: 0 }), /machine[\s\S]*data-first="machines"/);
  for (const linked of [2, undefined]) assert.match(firstAgent({ agents: [], linked }), /premier agent[\s\S]*data-first="agent"/);
});

test("sans agent : chaque écran où l'on en a besoin le dit (#116)", async () => {
  for (const f of ["app.js", "home.js", "explore.js", "meetings.js", "schedules.js", "prepare.js"]) assert.match(await readFile(new URL(`../public/${f}`, import.meta.url), "utf8"), /noAgent\([\s\S]*firstAgent\(/, f);
});

test("vrai serveur : un espace sans agent dit combien de machines sont reliées (#116)", async (t) => {
  const s = await launch(0);
  t.after(() => s.child.kill());
  writeFileSync(join(s.dir, "regle.json"), JSON.stringify({ rend: { "agent list": [] } }));
  const got = await until(async () => {
    const { json } = await s.json("/api/office?now=1");
    return json.agents?.length === 0 && json;
  });
  assert.deepEqual([got.machines.length, got.linked > 0], [0, true]);
});
