import assert from "node:assert/strict";
import test from "node:test";
import { allows, blankFilters, blankState, columnsOf, contextOf, createPending, dayIn, definitionOf, effectOf, filterOf, ganttOf, hiddenIn, lanesOf, nearLanes, orderOf, ownState, placeIn, progressOf, lostIn, restoreState, sameSetup, screenOf, sorter, stateOfView, toCsv } from "../public/board-data.js";
import { cardHtml, ganttHtml, propText } from "../public/board-view.js";

const st = (key, category = key, more = {}) => ({ key, name: key.toUpperCase(), category, parked: key === "backlog", ...more });
const meta = {
  statuses: [st("backlog"), st("todo"), st("in_progress"), st("relecture", "in_progress"), st("vieux", "in_progress", { archived: true }), st("done"), st("cancelled")],
  workflows: [
    { id: "w1", name: "Court", isDefault: true, steps: [{ key: "backlog", to: null }, { key: "todo", to: null }, { key: "in_progress", to: null }, { key: "done", to: null }] },
    { id: "w2", name: "Relu", isDefault: false, steps: [{ key: "todo", to: null }, { key: "relecture", to: "agent:rel" }, { key: "done", to: null }] },
  ],
  projects: [{ id: "p1", name: "Site", status: "in_progress", workflow: null }, { id: "p2", name: "Revue", status: "paused", workflow: "w2" }],
  labels: [{ id: "l1", name: "Urgent" }], properties: [{ id: "canal", name: "Canal", type: "select", options: [{ id: "a", name: "Site" }, { id: "b", name: "Lettre" }] }],
  members: [{ id: "m1", name: "Camille" }], squads: [{ id: "s1", name: "Rédaction" }], views: [], me: "m1",
};
const ctx = contextOf(meta, { agents: [{ id: "ag", name: "Rédacteur" }, { id: "rel", name: "Relecteur" }], running: new Map([["t2", "ag"]]) });
const t = (id, more = {}) => ({ id, key: `D-${id.slice(1)}`, title: `Ticket ${id}`, status: "todo", position: 0, created: "2026-12-01T10:00:00Z", updated: "2026-12-10T10:00:00Z", ...more });
const list = [
  t("t1", { status: "backlog", owner: "agent:ag", project: "p1", position: 3, priority: "high", labels: ["l1"], due: "2026-12-20" }),
  t("t2", { owner: "member:m1", project: "p2", position: 1, priority: "urgent", props: { canal: "a" }, start: "2026-12-22", due: "2026-12-28" }),
  t("t3", { status: "done", parent: "t2", position: 2, due: "2026-12-01", updated: "2026-12-25T01:00:00Z" }),
  t("t4", { status: "in_progress", parent: "t2", position: -1, blocked: 2, by: "member:m1" }),
];
const opts = { today: "2026-12-25", dayOf: dayIn("Europe/Paris") };
const ids = (state) => list.filter(filterOf(ctx, { ...blankState(), ...state }, opts)).map((x) => x.id);
const f = (more) => ({ f: { ...blankFilters(), ...more } });

test("un ticket ne va que dans les statuts de son flux", () => {
  assert.equal(allows(ctx, list[0], "in_progress"), true);
  assert.equal(allows(ctx, list[0], "relecture"), false, "absent du flux par défaut");
  assert.equal(allows(ctx, list[1], "relecture"), true, "présent dans le flux du projet");
  assert.equal(allows(ctx, list[1], "in_progress"), false);
  assert.equal(allows(ctx, list[3], "vieux"), false, "un statut archivé n'accepte plus rien");
  assert.equal(allows(ctx, { ...list[1], status: "in_progress" }, "in_progress"), true, "son statut actuel reste permis");
  assert.equal(allows(contextOf({ ...meta, workflows: [] }), list[0], "relecture"), true, "sans flux connu, on laisse Multica décider");
});

test("on prévient quand un agent va se mettre au travail", () => {
  assert.deepEqual(effectOf(ctx, list[0], { status: "todo" }), { to: "agent:ag", run: true }, "sortir du backlog lance l'agent");
  assert.equal(effectOf(ctx, { ...list[0], owner: "member:m1" }, { status: "todo" }), null, "une personne ne se lance pas");
  assert.equal(effectOf(ctx, list[0], { status: "done" }), null, "un statut final ne lance rien");
  assert.equal(effectOf(ctx, { ...list[0], status: "in_progress" }, { status: "todo" }), null, "déjà sorti du backlog");
  assert.deepEqual(effectOf(ctx, list[1], { status: "relecture" }), { to: "agent:rel", run: true }, "l'étape confie le ticket à un autre agent");
  assert.deepEqual(effectOf(ctx, list[1], { owner: "agent:ag" }), { to: "agent:ag", run: true });
  assert.equal(effectOf(ctx, list[0], { owner: "agent:rel" }), null, "confier un ticket garé ne lance rien");
  assert.equal(effectOf(ctx, list[1], { owner: null }), null);
  assert.equal(effectOf(ctx, list[1], { priority: "low" }), null);
});

test("filtres : est, n'est pas, sans valeur, dates et mots", () => {
  assert.deepEqual(ids({}), ["t1", "t2", "t3", "t4"]);
  assert.deepEqual(ids(f({ status: ["todo", "done"] })), ["t2", "t3"]);
  assert.deepEqual(ids(f({ status: ["todo", "done"], not: ["status"] })), ["t1", "t4"]);
  assert.deepEqual(ids(f({ owner: ["none"] })), ["t3", "t4"]);
  assert.deepEqual(ids(f({ project: ["p1", "none"] })), ["t1", "t3", "t4"]);
  assert.deepEqual(ids(f({ projectStatus: ["paused"] })), ["t2"]);
  assert.deepEqual(ids(f({ label: ["none"] })), ["t2", "t3", "t4"]);
  assert.deepEqual(ids(f({ due: ["overdue"] })), ["t1"], "un ticket terminé n'est plus en retard");
  assert.deepEqual(ids(f({ due: ["this_week"] })), [], "la semaine finit le dimanche 27");
  assert.deepEqual(ids(f({ due: ["next_7_days"] })), ["t2"]);
  assert.deepEqual(ids(f({ props: { canal: ["a"] } })), ["t2"]);
  assert.deepEqual(ids(f({ props: { canal: ["none"] } })), ["t1", "t3", "t4"]);
  assert.deepEqual(ids(f({ running: true })), ["t2"]);
  assert.deepEqual(ids(f({ blocked: true })), ["t4"]);
  assert.deepEqual(ids(f({ date: { field: "updated_at", preset: "today" } })), ["t3"], "jour compté à l'heure du bureau");
  assert.deepEqual(ids({ subs: false }), ["t1", "t2"]);
  assert.deepEqual(ids({ q: "d-2 ticket" }), ["t2"]);
});

test("colonnes : ordre de Multica, flux d'un seul projet, valeurs d'une propriété", () => {
  assert.deepEqual(columnsOf(ctx, blankState(), list).map((c) => c.key), ["backlog", "todo", "in_progress", "relecture", "done", "cancelled"]);
  const sole = columnsOf(ctx, { ...blankState(), ...f({ project: ["p2"] }) }, [list[1], t("t9", { status: "vieux", project: "p2" })]);
  assert.deepEqual(sole.map((c) => [c.key, c.outside]), [["todo", false], ["relecture", false], ["done", false], ["vieux", true]], "les tickets restés hors du flux ne disparaissent pas");
  assert.equal(sole[1].to, "agent:rel");
  assert.deepEqual(columnsOf(ctx, blankState(), list, "property:canal").map((c) => [c.name, c.tickets.length]), [["Sans valeur", 3], ["Site", 1], ["Lettre", 0]]);
  assert.deepEqual(columnsOf(ctx, blankState(), list, "assignee").map((c) => c.name), ["Personne", "Camille", "Rédacteur"]);
  const lanes = lanesOf(ctx, { ...blankState(), lanes: "parent" }, list, new Map(list.map((x) => [x.id, x])));
  assert.deepEqual(lanes.map((l) => [l.name, l.tickets.map((x) => x.id)]), [["Ticket t2", ["t3", "t4"]], ["Sans ticket parent", ["t1"]]]);
  assert.deepEqual(progressOf(ctx, list).get("t2"), { done: 1, total: 2 });
});

test("ordre et place d'une carte", () => {
  const by = (sort, dir = "asc") => [...list].sort(sorter(ctx, sort, dir)).map((x) => x.id);
  assert.deepEqual(by("position"), ["t4", "t2", "t3", "t1"]);
  assert.deepEqual(by("priority").slice(0, 2), ["t2", "t1"]);
  assert.deepEqual(by("due_date"), ["t3", "t1", "t2", "t4"], "sans date, à la fin");
  assert.deepEqual(by("due_date", "desc"), ["t2", "t1", "t3", "t4"], "sans date, encore à la fin");
  assert.deepEqual(by("status"), ["t1", "t2", "t4", "t3"]);
  const col = [t("a1"), t("a2"), t("a3")];
  assert.deepEqual(placeIn(col, "x", 0), { place: "top" });
  assert.deepEqual(placeIn(col, "x", 1), { before: "a2" });
  assert.deepEqual(placeIn(col, "x", 3), { after: "a3" });
  assert.deepEqual(placeIn(col, "a1", 2), { after: "a3" }, "la carte tenue ne compte pas");
  assert.deepEqual(placeIn([], "x", 0), { place: "top" });
});

test("une vue de Multica se relit et se réécrit sans rien perdre", () => {
  const view = {
    id: "v1", scope: "workspace", variant: null, project: null,
    query: { statusFilters: ["todo"], assigneeFilters: [{ type: "agent", id: "ag" }], includeNoAssignee: true, negatedFilters: ["assignee"], dueDateFilters: ["overdue"], propertyFilters: { canal: ["a"] }, dateFilter: { field: "created_at", preset: "today" }, relationFilters: [], unreadFilter: false },
    display: { viewMode: "swimlane", grouping: "status", swimlaneGrouping: "assignee", sortBy: "due_date", sortDirection: "desc", showSubIssues: false, cardProperties: { labels: false, pullRequests: true }, tableColumns: [{ key: "title", width: 500 }, { key: "status", width: 90 }], tableHierarchy: true },
  };
  const { exact, state } = stateOfView(view);
  assert.equal(exact, true);
  assert.deepEqual([state.layout, state.lanes, state.sort, state.dir, state.subs, state.card.labels], ["swimlane", "assignee", "due_date", "desc", false, false]);
  assert.deepEqual([state.f.owner, state.f.not, state.f.props], [["agent:ag", "none"], ["owner"], { canal: ["a"] }]);
  const back = definitionOf(state, view, exact);
  for (const k of Object.keys(view.query)) assert.deepEqual(back.query[k], view.query[k], k);
  assert.deepEqual(back.display.tableColumns, view.display.tableColumns, "les largeurs choisies restent");
  assert.equal(back.display.tableHierarchy, true, "un réglage inconnu ici est gardé");
  assert.equal(back.display.cardProperties.pullRequests, true);
  assert.equal(sameSetup(state, structuredClone(state)), true);
  assert.equal(sameSetup(state, { ...state, layout: "list" }), false);
});

test("un filtre que le tableau ne sait pas refaire est laissé à Multica", () => {
  for (const query of [{ unreadFilter: true }, { relationFilters: ["subscribed"] }, { advancedFilter: { and: [] } }, { propertyFilters: { canal: [{ op: "gt" }] } }]) {
    const view = { id: "v", scope: "workspace", query, display: {} };
    assert.equal(stateOfView(view).exact, false, JSON.stringify(query));
    assert.equal(definitionOf(stateOfView(view).state, view, false).query, undefined, "et l'enregistrement n'y touche pas");
  }
});

test("réglages relus du navigateur, planning et fichier pour tableur", () => {
  assert.deepEqual(restoreState(null), blankState());
  const s = restoreState({ layout: "inconnu", sort: "title", hidden: "x", f: { status: ["todo"], owner: "x", props: { canal: ["a"] } } });
  assert.deepEqual([s.layout, s.sort, s.hidden, s.f.status, s.f.owner], ["board", "title", ["cancelled"], ["todo"], []]);
  const g = ganttOf(ctx, blankState(), [...list, t("t8", { due: "2262-01-01" })], "2026-12-25");
  assert.deepEqual(g.rows.map((r) => [r.t.id, r.from, r.to, r.late]).slice(0, 3), [["t3", "2026-12-01", "2026-12-01", false], ["t1", "2026-12-20", "2026-12-20", true], ["t2", "2026-12-22", "2026-12-28", false]]);
  assert.equal(g.undated, 1);
  assert.ok(g.days < 900, "une date saisie de travers n'étire pas le planning");
  assert.equal(toCsv([["Titre"], ['=SOMME(A1) "x"'], ["-3"]]), '\uFEFF"Titre"\r\n"\'=SOMME(A1) ""x"""\r\n"-3"\r\n');
});

test("un couloir change plusieurs choses : c'est l'arrivée qui compte", () => {
  const parked = list[0], busy = { ...list[1], status: "todo" };
  assert.deepEqual(effectOf(ctx, parked, { status: "todo", project: null }), { to: "agent:ag", run: true }, "sortir du backlog en changeant de projet lance l'agent");
  assert.deepEqual(effectOf(ctx, parked, { status: "relecture", project: "p2" }), { to: "agent:rel", run: true }, "l'étape du projet d'arrivée");
  assert.equal(effectOf(ctx, busy, { status: "done", owner: "agent:ag" }), null, "confier en terminant ne lance rien");
  assert.equal(effectOf(ctx, busy, { status: "relecture", owner: "member:m1" }), null, "la personne choisie passe après l'agent de l'étape");
  assert.deepEqual(effectOf(ctx, parked, { status: "todo", owner: "agent:rel" }), { to: "agent:rel", run: true });
  assert.equal(allows(ctx, parked, "relecture"), false);
  assert.equal(allows(ctx, parked, "relecture", "p2"), true, "le flux du projet d'arrivée");
});

test("une étape confiée au créateur ou au responsable du projet", () => {
  const flow = { id: "w3", name: "Rôles", isDefault: false, steps: [{ key: "todo", to: null }, { key: "in_progress", to: "creator" }, { key: "relecture", to: "project_lead" }] };
  const c = contextOf({ ...meta, workflows: [...meta.workflows, flow], projects: [{ id: "p3", name: "Rôles", workflow: "w3", lead: "agent:rel" }, { id: "p4", name: "Sans tête", workflow: "w3", lead: null }] }, { agents: [{ id: "ag", name: "Rédacteur" }] });
  const x = t("t9", { project: "p3", by: "agent:ag" });
  assert.deepEqual(effectOf(c, x, { status: "in_progress" }), { to: "agent:ag", run: true });
  assert.deepEqual(effectOf(c, { ...x, by: "member:m1" }, { status: "in_progress" }), { to: "member:m1", run: false });
  assert.deepEqual(effectOf(c, x, { status: "relecture" }), { to: "agent:rel", run: true });
  assert.equal(effectOf(c, { ...x, project: "p4" }, { status: "relecture" }), null, "sans responsable, le ticket garde le sien");
  const blind = contextOf({ ...meta, workflows: [], blind: true });
  assert.deepEqual(effectOf(blind, list[1], { status: "relecture" }), { to: null, run: true }, "flux inconnus : on prévient");
});

test("enregistrer une vue garde les types, la révision, et dit ce qui se perd", () => {
  const view = { id: "v1", revision: 7, query: { propertyFilters: { ok: [true, "__none__"], canal: ["a"] } }, display: {} };
  const { state } = stateOfView(view);
  assert.deepEqual(state.f.props.ok, ["true", "none"]);
  const out = definitionOf(state, view);
  assert.equal(out.revision, 7);
  assert.deepEqual(out.query.propertyFilters, { ok: [true, "__none__"], canal: ["a"] });
  assert.deepEqual(definitionOf({ ...state, f: { ...state.f, props: { ok: ["false"], canal: [] } } }).query.propertyFilters, { ok: [false] });
  assert.deepEqual(lostIn(blankState()), []);
  const odd = { ...blankState(), q: "plage", sort: "assignee", f: { ...blankFilters(), label: ["none"], blocked: true } };
  assert.equal(lostIn(odd).length, 4);
  assert.equal(definitionOf(odd).display.sortBy, "created_at", "un tri que Multica refuse ne part pas");
});

test("un choix retiré d'une propriété garde ses tickets à l'écran", () => {
  const cols = columnsOf(ctx, { ...blankState(), group: "property:canal" }, [t("t1", { props: { canal: "parti" } }), t("t2", { props: { canal: "a" } })]);
  assert.deepEqual(cols.map((c) => [c.name, c.tickets.length]), [["Sans valeur", 0], ["Site", 1], ["Lettre", 0], ["Choix supprimé", 1]]);
  assert.equal(cols.at(-1).archived, true);
});

test("une lecture ratée ou en attente n'est pas un manque de droit (#149)", () => {
  const yes = { canRead: true }, no = { canRead: false };
  assert.equal(screenOf({ access: null, meta: null, error: null }), "wait", "rien de lu : on attend");
  assert.equal(screenOf({ access: null, meta: null, error: "Réseau coupé" }), "error");
  assert.equal(screenOf({ access: yes, meta: null, error: "Réseau coupé" }), "error");
  assert.equal(screenOf({ access: no, meta: null, error: null }), "door");
  assert.equal(screenOf({ access: yes, meta: null, error: null }), "wait");
  assert.equal(screenOf({ access: yes, meta, error: "Réseau coupé" }), "board", "les tickets déjà lus restent");
});

test("les statuts de base sont en français, les autres gardent leur nom (#181)", () => {
  const c = contextOf({ ...meta, statuses: [st("in_progress", "in_progress", { name: "In Progress" }), st("relecture", "in_progress", { name: "Double check" })] });
  const cols = columnsOf(c, blankState(), []).map((x) => x.name);
  assert.equal(c.statuses.get("in_progress").name, "En cours");
  assert.ok(cols.includes("En cours") && !cols.includes("In Progress"), cols.join());
  assert.equal(c.statuses.get("relecture").name, "Double check");
});

test("une propriété « personne » donne le nom de la personne (#188)", () => {
  const c = contextOf({ ...meta, properties: [{ id: "r", name: "Relecteur", type: "actor", options: [] }, { id: "rs", name: "Relecteurs", type: "multi_actor", options: [] }] }, { agents: [{ id: "ag", name: "Rédacteur" }] });
  assert.equal(propText(c, "r", "member:m1"), "Camille");
  assert.equal(propText(c, "r", "m1"), "Camille", "l'identifiant seul aussi");
  assert.equal(propText(c, "rs", ["member:m1", "agent:ag"]), "Camille, Rédacteur");
  assert.equal(propText(c, "r", "member:parti"), "Ancien membre");
});

test("les statuts masqués ne comptent que là où ils cachent vraiment des tickets (#177)", () => {
  const on = (more) => [...hiddenIn({ ...blankState(), ...more })];
  assert.deepEqual(on({}), ["cancelled"]);
  assert.deepEqual(on({ layout: "list" }), ["cancelled"]);
  assert.deepEqual(on({ layout: "swimlane", group: "assignee" }), ["cancelled"], "les couloirs ont toujours des colonnes de statut");
  assert.deepEqual(on({ group: "assignee" }), []);
  assert.deepEqual(on({ layout: "table" }), []);
  assert.deepEqual(on({ layout: "gantt" }), []);
  assert.deepEqual(on(f({ status: ["cancelled"] })), [], "filtrer par statut le montre");
});

test("les couloirs d'un gros espace se dessinent par morceaux (#180)", () => {
  const many = Array.from({ length: 2000 }, (_, n) => t(`t${n}`, { parent: `p${n % 400}`, status: n % 2 ? "todo" : "done" })), state = { ...blankState(), layout: "swimlane", lanes: "parent" };
  const lanes = lanesOf(ctx, state, many, new Map()), columns = columnsOf(ctx, state, many, "status");
  const near = (limit, closed = () => false) => nearLanes(lanes, columns, { limit, closed, size: () => 6 });
  assert.equal(lanes.length, 400);
  assert.equal(near(120).length, 15, "cinq cartes et trois de frais par couloir");
  assert.equal(near(1e9).length, 400, "la suite vient en entier");
  assert.deepEqual([near(9, () => true).length, near(9, () => true)[0].cells], [3, []], "replié, un couloir ne dessine rien");
});

test("une carte n'a qu'un arrêt de la touche Tab, et seulement si c'est la sienne (#179)", () => {
  const v = { ctx, state: blankState(), progress: new Map(), today: "2026-12-25", picked: new Set(), pending: new Map(), canAct: true };
  const stops = (html) => [...html.matchAll(/<(?:button|article)\b[^>]*>/g)].filter(([x]) => !x.includes('tabindex="-1"')).length;
  assert.equal(stops(cardHtml(v, list[0])), 0);
  assert.equal(stops(cardHtml(v, list[0], { tab: true })), 1);
});

test("la recherche ignore les accents, comme ailleurs (#298)", () => {
  const found = (q, title) => filterOf(ctx, { ...blankState(), q }, opts)(t("t1", { title }));
  assert.equal(found("reseau", "Un réseau de plus"), true);
  assert.equal(found("RÉSEAU plus", "Un reseau de plus"), true);
  assert.equal(found("reseau moins", "Un réseau de plus"), false);
});

test("la réponse à un changement n'efface pas le suivant (#252)", () => {
  const pend = createPending(), x = t("t1", { project: "p1", priority: "low" });
  const first = pend.add("t1", { priority: "high" }), second = pend.add("t1", { project: undefined });
  assert.deepEqual([pend.over(x).priority, pend.over(x).project], ["high", undefined]);
  first();
  assert.deepEqual([pend.over(x).priority, pend.over(x).project, pend.has("t1")], ["low", undefined, true], "le second attend toujours");
  second();
  assert.equal(pend.has("t1"), false);
  assert.equal(pend.over(x), x);
});

test("une vue par responsable garde l'ordre qu'on voyait (#295)", () => {
  const state = { ...blankState(), group: "assignee" }, set = [t("t1", { created: "2026-12-01T10:00:00Z", position: 1 }), t("t2", { created: "2026-12-20T10:00:00Z", position: 2 })];
  const shown = (s) => { const o = orderOf(s); return [...set].sort(sorter(ctx, o.sort, o.dir)).map((x) => x.id); };
  const again = stateOfView({ id: "v", scope: "workspace", ...definitionOf(state) }).state;
  assert.deepEqual(shown(state), ["t2", "t1"]);
  assert.deepEqual(shown(again), ["t2", "t1"]);
  assert.deepEqual(orderOf(blankState()), { sort: "position", dir: "asc" });
  assert.deepEqual(orderOf({ ...state, layout: "swimlane" }), { sort: "position", dir: "asc" }, "les couloirs ont des colonnes de statut");
});

test("quitter une vue rend l'affichage personnel, sans ses filtres (#299)", () => {
  const own = { ...blankState(), layout: "table", cols: ["title", "creator"], sort: "title", ...f({ status: ["todo"] }), q: "photo" };
  const inView = { ...stateOfView({ id: "v1", scope: "workspace", query: {}, display: { viewMode: "list" } }).state, mine: ownState(own), hidden: ["done"] };
  const kept = restoreState(JSON.parse(JSON.stringify(inView)));
  const back = ownState(ownState(kept)); // deux fois : une vue ouverte depuis une autre ne perd rien
  assert.deepEqual([back.layout, back.cols, back.sort, back.view, back.q, back.f, back.hidden], ["table", ["title", "creator"], "title", null, "", blankFilters(), ["done"]]);
  assert.equal(sameSetup(inView, { ...inView, mine: null }), true, "l'affichage gardé ne rend pas la vue « modifiée »");
});

test("une date hors du calendrier reste au bord de sa ligne (#301)", () => {
  const v = { ctx, state: { ...blankState(), layout: "gantt" }, today: "2026-12-25", canAct: true };
  const g = ganttOf(ctx, v.state, [t("t1", { start: "2030-01-01" }), t("t2", { due: "2001-01-01" }), t("t3", { start: "2026-12-26", due: "2026-12-28" })], v.today), html = ganttHtml(v, g, 10);
  const wide = g.days * 13, bars = [...html.matchAll(/class="g-bar([^"]*)"[^>]*left:(-?[\d.]+)px;width:([\d.]+)px/g)].map((m) => [/ off/.test(m[1]), Number(m[2]), Number(m[3])]);
  assert.equal(bars.length, 3);
  for (const [, left, width] of bars) assert.ok(left >= 0 && left + width <= wide, `${left} + ${width} sur ${wide}`);
  assert.deepEqual(bars.map((b) => b[0]), [true, false, true]);
});

test("planning : le statut et le retard sont écrits, pas seulement montrés par une couleur (#37)", () => {
  const v = { ctx, state: { ...blankState(), layout: "gantt" }, today: "2026-12-25", canAct: true };
  const html = ganttHtml(v, ganttOf(ctx, v.state, [t("t1", { status: "in_progress", due: "2026-12-20" }), t("t2", { status: "in_progress", due: "2026-12-30" })], v.today), 10);
  const bars = [...html.matchAll(/class="g-bar([^"]*)".*?aria-label="([^"]*)".*?class="g-word"[^>]*>(.*?)<\/span>/g)], name = ctx.statuses.get("in_progress").name;
  assert.equal(bars.length, 2);
  for (const [, cls, label, word] of bars) {
    assert.ok(label.includes(name) && word.includes(name));
    assert.equal(/en retard/.test(label), cls.includes("late"));
    assert.equal(/en retard/.test(word), cls.includes("late"));
  }
  assert.equal(bars.filter(([, cls]) => cls.includes("late")).length, 1);
});
