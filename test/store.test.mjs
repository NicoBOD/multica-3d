import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createReminder } from "../reminder.mjs";
import { readJson, writeJson, written } from "../store.mjs";
import { FILES, launch } from "./serveur.mjs";

const folder = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "m3d-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

test("fichiers : des écritures qui se croisent passent l'une après l'autre, la dernière gagne (#279)", async (t) => {
  const dir = await folder(t), file = join(dir, "sous", "x.json");
  await Promise.all([1, 2, 3, 4, 5, 6].map((n) => writeJson(file, { n })));
  assert.deepEqual([await readJson(file), await readdir(join(dir, "sous"))], [{ n: 6 }, ["x.json"]]);
  writeJson(file, { n: 7 });
  await written();
  assert.equal((await readJson(file)).n, 7);
});

test("rappel : six réglages d'un coup réussissent, un disque en panne garde l'ancien réglage (#279)", async (t) => {
  const dir = await folder(t), file = join(dir, "rappel.json"), notifier = { enabled: true, on: true, send() {} };
  const r = createReminder({ file, notifier });
  const set = async (body) => {
    let out;
    await r.handle({ method: "POST" }, {}, "/api/reminder", null, { send: (_r, code, x) => (out = { code, ...x }), readJson: async () => body });
    return out;
  };
  const got = await Promise.all([5, 10, 15, 20, 30, 10].map((minutes) => set({ on: true, minutes })));
  assert.ok(got.every((x) => x.code === 200));
  assert.equal(JSON.parse(await readFile(file, "utf8")).minutes, 10);
  await rm(file), await mkdir(file);
  await assert.rejects(set({ minutes: 20 }));
  let now;
  await r.handle({ method: "GET" }, {}, "/api/reminder", null, { send: (_r, _c, x) => (now = x) });
  assert.equal(now.minutes, 10);
});

test("un fichier tronqué est mis de côté et le journal le dit ; un arrêt demandé finit d'écrire (#164)", async (t) => {
  const dir = await folder(t), at = (n) => join(dir, n);
  for (const n of ["acks.json", "looks.json", "meetings.json", "notify.json"]) await writeFile(at(n), '{"runs":{"00000000-0000-4000-8000-000000000001":{"at":"2026-');
  const s = await launch(0, { ACK_FILE: at("acks.json"), LOOK_FILE: at("looks.json"), MEETING_FILE: at("meetings.json"), NOTIFY_FILE: at("notify.json"), DEMO: "1" });
  t.after(() => s.stop());
  const files = await readdir(dir);
  for (const n of ["acks.json", "looks.json", "meetings.json", "notify.json"]) assert.ok(files.some((f) => f.startsWith(`${n}.abime-`)), `${n} : ${files}`);
  assert.match(s.log(), /acks\.json est abîmé/);
  const id = "00000000-0000-4000-8000-000000000002";
  const post = () => s.text("/api/acks", { method: "POST", headers: { "x-painel": "1", "content-type": "application/json" }, body: JSON.stringify({ id }) });
  assert.equal((await post()).status, 200);
  assert.deepEqual(Object.keys((await readJson(at("acks.json"))).runs), [id]);
  const over = new Promise((ok) => s.child.once("exit", (code, signal) => ok([code, signal])));
  s.child.kill("SIGTERM");
  assert.deepEqual(await over, [0, null], "l'arrêt est soigné même sans IDLE_EXIT_MINUTES");
});

test("les essais n'ouvrent aucun fichier du vrai bureau : chaque fichier de données est envoyé ailleurs (#159)", async () => {
  const code = await readFile(new URL("../server.mjs", import.meta.url), "utf8");
  const used = [...code.matchAll(/dataFile\("[^"]+", "([A-Z_]+)"/g)].map(([, name]) => name);
  assert.ok(used.length > 10);
  assert.deepEqual(used.filter((name) => !FILES.includes(name)), []);
});
