// Les rubriques de Multica : tris, recherche, noms affichés et nombre de commandes lancées.
import assert from "node:assert/strict";
import test from "node:test";
import { createCatalog } from "../catalog.mjs";
import { READS, SECTIONS } from "../catalog-reads.mjs";
import { createDemoCli } from "../demo.mjs";

const uid = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ID = uid(1);
const clean = (s) => String(s ?? "").replace(/\S+@\S+/g, "(email)");
const withTempFile = (text, fn) => fn(`/tmp/fichier-${text.length}`);

/** CLI factice : note les commandes et répond selon leurs deux premiers mots. */
function office(answers = {}, options = {}) {
  const calls = [];
  const multica = async (args, o) => {
    calls.push(args);
    const r = answers[args.slice(0, 2).join(" ")], out = typeof r === "function" ? r(args) : (r ?? {});
    if (out instanceof Error) throw out;
    return o?.json === false ? JSON.stringify(out) : out;
  };
  const c = createCatalog({ multica, clean, ...options });
  return { calls, read: (name, params, more = { canAct: true }) => c.read(name, params, more), act: (name, params, more) => c.act(name, { params, confirmed: true, ...more }, withTempFile), c };
}

test("tickets : les urgents et les échéances les plus proches d’abord (#23)", async () => {
  const { read, calls } = office({ "issue list": { issues: [] } });
  const want = { "": ["created_at", "desc"], priority: ["priority", "asc"], due_date: ["due_date", "asc"], title: ["title", "asc"] };
  const menu = SECTIONS.find((s) => s.id === "tickets").filters.find((f) => f.name === "sort").options.map(([k]) => k);
  assert.deepEqual(menu, Object.keys(want));
  for (const sort of menu) {
    await read("issues", { sort });
    const args = calls.findLast((a) => a[1] === "list" && a[0] === "issue");
    assert.deepEqual([args.filter((x) => x.startsWith("--sort=")), args.filter((x) => x.startsWith("--direction="))], [[`--sort=${want[sort][0]}`], [`--direction=${want[sort][1]}`]], sort);
  }
  // La démonstration trie comme Multica.
  const { rows } = await createCatalog({ multica: createDemoCli(), clean }).read("issues", { sort: "priority" });
  const rank = (r) => ["urgent", "high", "medium", "low"].indexOf(r.sub.find((x) => x?.priority)?.priority ?? "none"), at = rows.map(rank).map((n) => (n < 0 ? 9 : n));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});
