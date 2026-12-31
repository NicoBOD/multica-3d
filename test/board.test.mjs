import assert from "node:assert/strict";
import test from "node:test";
import { createBoard } from "../board.mjs";

const id = (n) => `c0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AG = "a0000000-0000-4000-8000-000000000001", PR = "60000000-0000-4000-8000-000000000001", OPT = "50000000-0000-4000-8000-000000000001";
const ticket = (n, more = {}) => ({ id: id(n), identifier: `D-${n}`, title: `Ticket ${n}`, status: "todo", priority: "none", position: n, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", labels: [], properties: {}, blocked_count: 0, ...more });

function setup(count = 3, over = {}) {
  let clock = Date.parse("2026-12-25T12:00:00Z");
  const tickets = new Map(Array.from({ length: count }, (_, k) => [id(k + 1), ticket(k + 1)])), calls = [];
  const multica = async (args) => {
    calls.push(args.join(" "));
    const cmd = args.slice(0, 2).join(" "), fixed = over[cmd] ?? over[args.slice(0, 3).join(" ")];
    if (fixed) return fixed(args, tickets);
    const flag = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null);
    if (cmd === "issue-status list") return ["backlog", "todo", "in_progress", "done"].map((key) => ({ key, name: key, category: key }));
    if (cmd === "property list") return [{ id: OPT, name: "Canal", type: "select", config: { options: [{ id: "a", name: "Site" }] } }];
    if (cmd === "issue list") {
      const wanted = flag("--status")?.split(","), since = flag("--updated-since"), o = Number(flag("--offset"));
      const all = [...tickets.values()].filter((t) => (!wanted || wanted.includes(t.status)) && (!since || t.updated_at >= since));
      return { issues: all.slice(o, o + 100), total: all.length, has_more: all.length > o + 100 };
    }
    if (cmd === "issue get") return tickets.get(args[2]);
    if (cmd === "issue status") tickets.set(args[2], { ...tickets.get(args[2]), status: args[3], updated_at: new Date(clock).toISOString() });
    return [];
  };
  let changes = 0;
  const board = createBoard({ multica, clean: (s) => s.replace("sk-secret", "[masqué]"), onChange: () => changes++, now: () => clock });
  return { board, calls, tickets, tick: (ms) => (clock += ms), changes: () => changes };
}

test("toutes les pages sont lues, puis seulement ce qui change", async () => {
  const { board, calls, tickets, tick } = setup(230);
  await board.refresh();
  const first = board.answer(0);
  assert.equal(first.full, true);
  assert.equal(first.issues.length, 230);
  assert.deepEqual(Object.keys(first.issues[0]).sort(), ["created", "id", "key", "position", "status", "title", "updated"], "les cases vides ne voyagent pas");
  const seen = calls.length;
  await board.refresh();
  assert.equal(calls.length, seen, "une lecture toute fraîche sert à tout le monde");
  tick(20_000);
  tickets.set(id(5), ticket(5, { title: "Clé sk-secret", updated_at: "2026-12-25T12:00:10Z" }));
  await board.refresh();
  assert.equal(calls.length, seen + 1, "une seule petite lecture");
  assert.match(calls.at(-1), /--updated-since/);
  const next = board.answer(first.seq);
  assert.deepEqual([next.full, next.meta, next.issues.length, next.issues[0].title], [false, undefined, 1, "Clé [masqué]"]);
});

test("un ticket supprimé ailleurs disparaît du tableau", async () => {
  const { board, tickets, tick, calls } = setup();
  await board.refresh();
  const { seq } = board.answer(0);
  tickets.delete(id(2));
  tick(20_000);
  await board.refresh();
  assert.deepEqual(board.answer(seq).gone, [], "on ne recompte pas à chaque lecture");
  tick(50_000);
  await board.refresh();
  assert.deepEqual(board.answer(seq).gone, [id(2)], "au plus une minute après");
  const quiet = calls.length;
  tick(70_000);
  await board.refresh();
  assert.equal(calls.length, quiet + 2, "le compte est bon : pas de relecture complète");
});

test("déplacer une carte : statut, place, puis relecture du ticket", async () => {
  const { board, calls, changes } = setup();
  await board.refresh();
  calls.length = 0;
  const r = await board.move({ id: id(1), set: { status: "in_progress" }, before: id(2), noStart: true });
  assert.deepEqual(calls, [`issue status ${id(1)} in_progress --no-start`, `issue reorder ${id(1)} --before ${id(2)}`, `issue get ${id(1)}`]);
  assert.equal(r.issue.status, "in_progress");
  assert.equal(r.warning, null);
  assert.equal(changes(), 1);
  calls.length = 0;
  await board.move({ id: id(1), set: { status: "todo" }, place: "top" });
  assert.equal(calls.length, 2, "Multica pose déjà la carte en haut");
});

test("chaque changement devient une commande contrôlée", async () => {
  const { board } = setup();
  await board.refresh();
  const cmd = (set, more = {}) => board.plan({ id: id(1), set, ...more }).map((a) => a.slice(1).join(" "));
  assert.deepEqual(cmd({ owner: `agent:${AG}` }, { noStart: true }), [`assign ${id(1)} --to-id ${AG} --no-start`]);
  assert.deepEqual(cmd({ owner: null }), [`assign ${id(1)} --unassign`]);
  assert.deepEqual(cmd({ project: PR, priority: "high", due: null, start: "2026-12-30" }), [`batch update ${id(1)} --project=${PR} --priority high --start-date=2026-12-30 --due-date=`]);
  assert.deepEqual(cmd({ property: { id: OPT, value: "a" } }), [`property set ${id(1)} --name=${OPT} --value=a`]);
  assert.deepEqual(cmd({}, { place: "bottom" }), [`reorder ${id(1)} --bottom`]);
  for (const [set, more] of [[{ status: "--help" }], [{ status: "inconnu" }], [{ owner: "robot:1" }], [{ project: "--x" }], [{ due: "demain" }], [{ due: "2026-13-45" }], [{ priority: "max" }], [{ title: "x" }], [{ property: { id: "x", value: "a" } }], [{ property: { id: OPT, value: "--help" } }], [{}], [{}, { before: "--top" }], [{}, { place: "left" }], [{}, { after: id(1) }]])
    assert.throws(() => cmd(set, more), (e) => e.status === 400, JSON.stringify([set, more]));
  assert.throws(() => board.plan({ id: "--help", set: { priority: "low" } }), /Actualise le tableau/);
});

test("un refus de Multica est dit clairement, un demi-succès aussi", async () => {
  const skip = () => { throw Object.assign(new Error("exit 1"), { stdout: JSON.stringify({ results: [{ outcome: "skipped", message: "not allowed" }] }) }); };
  const a = setup(3, { "issue batch update": skip });
  await a.board.refresh();
  await assert.rejects(a.board.move({ id: id(1), set: { priority: "low" } }), (e) => e.status === 409 && /not allowed/.test(e.message));
  const b = setup(3, { "issue reorder": () => { throw new Error("exit 1"); } });
  await b.board.refresh();
  const r = await b.board.move({ id: id(1), set: { status: "in_progress" }, after: id(2) });
  assert.equal(r.issue.status, "in_progress");
  assert.match(r.warning, /pas gardé la place/);
});

test("les adresses du tableau", async () => {
  const { board } = setup(2, { "view issues": (args) => (args.includes("--cursor") ? { issues: [{ id: id(2) }] } : { issues: [{ id: id(1) }], next_cursor: "abc" }) });
  const ask = async (method, path, body) => {
    let out = null;
    const url = new URL(path, "http://x");
    const done = await board.handle({ method }, {}, url.pathname, url, { readJson: async () => body, send: (_, code, data) => (out = { code, data }) });
    return { done, ...out };
  };
  const first = await ask("GET", "/api/board?epoch=&since=0");
  assert.equal(first.data.full, true);
  assert.equal((await ask("GET", `/api/board?epoch=${first.data.epoch}&since=${first.data.seq}`)).data.issues.length, 0);
  assert.equal((await ask("GET", "/api/board?epoch=ancien&since=99")).data.full, true, "après un redémarrage, tout est renvoyé");
  assert.deepEqual((await ask("GET", `/api/board/view/${id(7)}`)).data, { ids: [id(1), id(2)], over: false });
  await assert.rejects(ask("GET", "/api/board/view/--help"));
  assert.equal((await ask("GET", "/api/autre")).done, false);
});

test("un couloir : une seule commande a le droit de lancer un agent, la dernière", async () => {
  const { board } = setup();
  await board.refresh();
  const cmd = (set, more = {}) => board.plan({ id: id(1), set, ...more }).map((a) => a.slice(1).join(" "));
  assert.deepEqual(cmd({ status: "done", owner: `agent:${AG}` }), [`status ${id(1)} done --no-start`, `assign ${id(1)} --to-id ${AG}`]);
  assert.deepEqual(cmd({ status: "todo", project: PR }), [`batch update ${id(1)} --project=${PR} --no-start`, `status ${id(1)} todo`]);
  assert.deepEqual(cmd({ status: "todo", owner: null }), [`status ${id(1)} todo --no-start`, `assign ${id(1)} --unassign`], "l'étape ne lance pas l'agent qu'on retire");
  assert.deepEqual(cmd({ status: "todo", owner: `agent:${AG}` }, { noStart: true }).filter((c) => !c.endsWith("--no-start")), []);
});

test("changer l'ordre ne relit pas tout le bureau", async () => {
  const { board, changes } = setup();
  await board.refresh();
  await board.move({ id: id(1), set: {}, before: id(3) });
  await board.move({ id: id(1), set: { priority: "low" } });
  assert.equal(changes(), 0);
  await board.move({ id: id(1), set: { owner: `agent:${AG}` } });
  assert.equal(changes(), 1);
});

test("une liste qui n'a pas pu être lue garde sa valeur, et on réessaie bientôt", async () => {
  let down = false;
  const flow = [{ id: "w", name: "Flux", is_default: true, steps: [{ status_key: "todo", handler: { type: "creator" } }, { status_key: "done", handler: { type: "agent", id: AG } }] }];
  const { board, tick, calls } = setup(2, { "workflow list": () => { if (down) throw new Error("coupé"); return flow; }, "project list": () => [{ id: PR, title: "Site", lead_type: "agent", lead_id: AG }] });
  await board.refresh();
  const { meta } = board.answer(0);
  assert.deepEqual([meta.blind, meta.workflows[0].steps.map((s) => s.to), meta.projects[0].lead], [false, ["creator", `agent:${AG}`], `agent:${AG}`]);
  down = true;
  tick(6 * 60_000);
  await board.refresh();
  assert.equal(board.answer(0).meta.workflows.length, 1, "la coupure ne vide pas les flux");
  calls.length = 0;
  tick(35_000);
  await board.refresh();
  assert.ok(calls.includes("workflow list"), "redemandé après 30 secondes");
  const blind = setup(1, { "workflow list": () => { throw new Error("coupé"); } });
  await blind.board.refresh();
  assert.equal(blind.board.answer(0).meta.blind, true);
});

test("un ticket qui glisse entre deux pages n'est pas dit supprimé", async () => {
  let hide = null;
  const { board, tick, tickets } = setup(150, { "issue list": (args, all) => {
    const flag = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null), wanted = flag("--status")?.split(","), since = flag("--updated-since"), o = Number(flag("--offset"));
    const list = [...all.values()].filter((t) => (!wanted || wanted.includes(t.status)) && (!since || t.updated_at >= since) && !(wanted && t.id === hide));
    return { issues: list.slice(o, o + 100), total: list.length };
  } });
  await board.refresh();
  const { seq } = board.answer(0);
  hide = id(101);
  tick(11 * 60_000);
  await board.refresh();
  assert.deepEqual([board.answer(seq).gone, board.answer(0).issues.length], [[], 150]);
  tickets.delete(id(101));
  tick(11 * 60_000);
  await board.refresh();
  assert.deepEqual(board.answer(seq).gone, [id(101)], "supprimé pour de bon");
  hide = null;
  tickets.set(id(101), ticket(101, { updated_at: "2027-01-01T00:00:00Z" }));
  tick(20_000);
  await board.refresh();
  const back = board.answer(seq);
  assert.deepEqual([back.gone, back.issues.map((t) => t.id)], [[], [id(101)]], "revenu : jamais à la fois présent et supprimé");
});

test("un ticket débloqué ailleurs se voit dès que son bloqueur finit", async () => {
  const { board, tickets, tick } = setup(3, { "issue list": (args, all) => {
    const flag = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null), wanted = flag("--status")?.split(","), since = flag("--updated-since");
    const list = [...all.values()].filter((t) => (!wanted || wanted.includes(t.status)) && (!since || t.updated_at >= since) && (!args.includes("--blocked") || t.blocked_count));
    return { issues: list, total: list.length };
  } });
  tickets.set(id(2), ticket(2, { blocked_count: 1 }));
  await board.refresh();
  assert.equal(board.answer(0).issues.find((t) => t.id === id(2)).blocked, 1);
  tickets.set(id(1), ticket(1, { status: "done", updated_at: "2026-12-25T12:00:10Z" }));
  tickets.set(id(2), ticket(2)); // même date : Multica ne le dit pas modifié
  tick(20_000);
  await board.refresh();
  assert.equal(board.answer(0).issues.find((t) => t.id === id(2)).blocked, undefined);
});

test("un projet, une étiquette ou une équipe tout neufs font relire les listes, un projet archivé une seule fois (#176)", async () => {
  const old = "60000000-0000-4000-8000-000000000009", LB = "50000000-0000-4000-8000-000000000007", projects = [], labels = [];
  const { board, tick, tickets, calls } = setup(2, { "project list": () => [...projects], "label list": () => [...labels] });
  tickets.set(id(1), ticket(1, { project_id: old }));
  const reads = () => calls.filter((c) => c === "project list").length, change = (n, more) => tickets.set(id(n), ticket(n, { updated_at: "2026-12-25T12:01:00Z", ...more }));
  await board.refresh();
  assert.equal(reads(), 1, "un projet archivé dès la première lecture ne la double pas");
  projects.push({ id: PR, title: "Tout neuf" });
  change(2, { project_id: PR });
  tick(60_000);
  await board.refresh();
  assert.equal(board.answer(0).meta.projects[0]?.name, "Tout neuf");
  labels.push({ id: LB, name: "Neuve" });
  change(2, { project_id: PR, labels: [{ id: LB }] });
  tick(20_000);
  await board.refresh();
  assert.equal(board.answer(0).meta.labels[0]?.name, "Neuve");
  const before = reads();
  change(1, { project_id: old, title: "Encore" });
  tick(20_000);
  await board.refresh();
  tick(20_000);
  await board.refresh();
  assert.equal(reads(), before, "un projet qu'on sait archivé ne fait plus rien relire");
});

test("une action du bureau sur une liste la fait relire aussitôt (#176)", async () => {
  const views = [], { board, calls } = setup(1, { "view list": () => [...views] });
  await board.refresh();
  views.push({ id: PR, name: "Ma vue" });
  board.heard(["issue", "comment"]);
  calls.length = 0;
  await board.refresh();
  assert.deepEqual(calls, [], "un commentaire ne relit rien");
  board.heard(["view", "create"]);
  await board.refresh();
  assert.equal(board.answer(0).meta.views[0]?.name, "Ma vue");
});

test("une action faite pendant que les listes se lisent les fait relire ensuite (#176)", async () => {
  const views = [], hold = {}, { board } = setup(1, { "view list": async () => { const seen = [...views]; await hold.wait; return seen; } });
  await board.refresh();
  let go;
  hold.wait = new Promise((r) => (go = r));
  const slow = board.refresh(true); // partie avant l'action : elle ne verra pas la vue
  await new Promise((r) => setImmediate(r));
  views.push({ id: PR, name: "Ma vue" });
  board.heard(["view", "create"]);
  go();
  await slow;
  assert.deepEqual(board.answer(0).meta.views, []);
  await board.refresh();
  assert.equal(board.answer(0).meta.views[0]?.name, "Ma vue");
});
