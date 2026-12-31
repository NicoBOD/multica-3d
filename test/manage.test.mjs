import { test } from "node:test";
import assert from "node:assert/strict";
import { createManage } from "../manage.mjs";

// CLI falsa: registra as chamadas e responde por comando.
function fakeCli(responses = {}) {
  const calls = [];
  const multica = async (args) => {
    calls.push(args.join(" "));
    const key = args.slice(0, 2).join(" ");
    const r = responses[key];
    if (r instanceof Error) throw r;
    return typeof r === "function" ? r(args) : (r ?? {});
  };
  return { multica, calls };
}
const redact = (s) => String(s ?? "").replace(/\S+@\S+/g, "(email)");
const ISSUE = "01a1622c-3a17-7af5-9556-c8ec07e77598";
const AGENT = "f40c9802-344b-4efd-8dc2-fc049424c89f";

async function call(m, method, path, body) {
  const out = {};
  const send = (_r, code, b) => Object.assign(out, { code, body: b });
  const url = new URL(`http://x${path}`);
  const handled = await m.handle({ method }, {}, url.pathname, url, { readJson: async () => body ?? {}, send });
  return { handled, ...out };
}

test("busca exige 2 letras e inclui concluídas", async () => {
  const { multica, calls } = fakeCli({ "issue search": { issues: [{ id: ISSUE, identifier: "TASK-9", title: "a", status: "done", assignee_type: "agent", assignee_id: AGENT, match_source: "comment" }] } });
  const m = createManage({ multica, redact });
  const r = await call(m, "GET", "/api/manage/search?q=zoho");
  assert.equal(r.body.issues[0].match, "comment");
  assert.match(calls[0], /--include-closed/);
  await assert.rejects(call(m, "GET", "/api/manage/search?q=z"), /2 lettres/);
  await assert.rejects(call(m, "GET", "/api/manage/search?q=--help"), /ne peut pas commencer/);
  assert.equal(calls.length, 1);
  assert.equal(r.body.more, false);
  const full = createManage({ multica: async () => ({ issues: Array.from({ length: 50 }, (_, n) => ({ id: String(n), title: "Lire a@b.fr" })) }), redact });
  const cut = (await call(full, "GET", "/api/manage/search?q=zoho")).body;
  assert.deepEqual([cut.issues.length, cut.more, cut.issues[0].title], [50, true, "Lire (email)"], "la liste est pleine : elle le dit (#262)");
});

test("les routes que plus aucun écran n'appelle ont disparu (#266)", async () => {
  const { multica, calls } = fakeCli();
  const m = createManage({ multica, redact });
  for (const [method, path] of [["GET", `issues/${ISSUE}`], ["POST", `issues/${ISSUE}/assign`], ["POST", `issues/${ISSUE}/priority`], ["POST", `issues/${ISSUE}/edit`], ["POST", "bulk-status"]]) assert.equal((await call(m, method, `/api/manage/${path}`, {})).handled, false, path);
  assert.deepEqual(calls, []);
});

test("rotas de fora não são tratadas", async () => {
  const { multica } = fakeCli();
  const r = await call(createManage({ multica, redact }), "GET", "/api/office");
  assert.equal(r.handled, false);
});
