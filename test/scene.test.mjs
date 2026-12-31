// La vraie scène, dans le faux navigateur (voir scripts/banc.mjs) : ce qui la fait rebâtir, où vont les agents,
// et ce qu'elle fait quand la carte graphique lâche.
import assert from "node:assert/strict";
import test from "node:test";
import { open } from "../scripts/banc.mjs";
import { clear, drawn } from "../scripts/faux-navigateur.mjs";

const lost = [], sized = [], media = [], picked = [];
const page = () => {
  globalThis.ResizeObserver = class { constructor(f) { sized.push(f); } observe() {} };
  globalThis.matchMedia = (q) => { const m = Object.assign(new EventTarget(), { matches: false }); if (/dppx/.test(q)) media.push(m); return m; };
};
const { scene, host, data, run, settle } = await open({ quality: "eco", handlers: { onLost: (again) => lost.push(again), onSelect: (id) => picked.push(id), onMural: () => picked.push("tableau") }, prepare: page }), team = data.agents;
const make = document.createElement;
let canvases = 0;
document.createElement = (tag) => ((canvases += tag === "canvas" ? 1 : 0), make(tag));
/** Vrai si ce geste a rebâti l'étage : chaque poste de travail y dessine son écran. */
const rebuilt = (act) => ((canvases = 0), act(), canvases > 10);
const only = (state, n, machine = "Studio-Mac") => team.map((a, i) => ({ ...a, machine, state: i < n ? state : "idle", work: [], blocked: [], today: null }));
const show = (agents) => scene.update({ ...data, agents, meetings: [] });
/** Agents sans place : on ne peut pas les suivre. */
const homeless = (agents) => agents.filter((a) => !scene.follow(a.id)).map((a) => a.name);

const camera = () => { const e = scene.ears(); return [e.x, e.y, e.z].map((v) => Math.round(v)); };

test("à l'ouverture, on est au milieu des agents, et l'image a un nom lisible", async () => {
  await settle(), run(5);
  assert.deepEqual([scene.place, scene.mode], ["tout", "interior"]);
  const [canvas, names] = host.children;
  assert.equal(canvas.getAttribute("role"), "img"), assert.match(canvas.getAttribute("aria-label"), /^Bureau en 3D : 28 agents, \d+ au travail, \d+ bloqués?\./);
  assert.equal(names.getAttribute("aria-hidden"), "true");
});

test("dortoir : un lit par tâche qui a une heure de réveil, et le vrai nombre au-delà de douze", () => {
  const said = () => host.children[1].children.map((e) => e.textContent), plans = (n, more = []) => {
    const list = [...Array.from({ length: n }, (_, i) => ({ ...data.schedules[0], id: `p${i}`, nextRunAt: new Date(Date.now() + (i + 1) * 36e5).toISOString() })), ...more];
    scene.update({ ...data, schedules: list }), scene.setSchedules(list), run(3);
  };
  const hook = { ...data.schedules[0], id: "webhook", nextRunAt: null };
  plans(0, [hook]), assert.equal(scene.rooms.has("dortoir"), false, "aucune heure : pas de pièce vide");
  plans(2, [hook]), assert.ok(said().includes(2) || said().includes("2"));
  plans(14), assert.ok(said().includes("12 sur 14"), said().join("|"));
  scene.goTo("tout"), run(90);
  const before = camera();
  assert.equal(scene.focusSchedule("webhook"), false), run(5), assert.deepEqual(camera(), before);
  assert.equal(scene.focusSchedule("p3"), true), run(90), assert.notDeepEqual(camera(), before);
  scene.update(data), scene.setSchedules(data.schedules);
});

test("vue Quartier : aucun agent sans place, quel que soit l'ordre des changements", () => {
  for (const [mode, key] of [["bairro", null], ["um", "Studio-Mac"], ["sede", null]]) {
    scene.setCampus({ mode, groupBy: "machine", key });
    for (const state of ["blocked", "offline", "idle", "working"]) for (const n of [4, 5, 9]) {
      const agents = only(state, n);
      show(agents), assert.deepEqual(homeless(agents), [], `${mode}, ${n} × ${state}`);
      const rested = agents.map((a) => ({ ...a, today: { runs: 1, ok: 1, failed: 0 } }));
      show(rested), assert.deepEqual(homeless(rested), [], `${mode}, ${n} × ${state}, déjà travaillé`);
    }
  }
  // Quatre bâtiments : le cinquième bloqué d'une machine a sa place.
  scene.setCampus({ mode: "bairro", groupBy: "machine", key: null });
  for (let n = 1; n < 8; n++) {
    const agents = team.map((a, i) => ({ ...a, machine: `M${i % 4}`, state: i % 4 === 0 && i / 4 < n ? "blocked" : "idle", work: [] }));
    show(agents), assert.deepEqual(homeless(agents), []);
  }
  scene.unfollow(), scene.setCampus({ mode: "sede", key: null });
});

test("l'étage n'est rebâti que si son plan change", () => {
  const base = only("offline", 1).map((a, i) => (i === 1 ? { ...a, state: "working" } : a)), change = (f) => base.map((a, i) => f(a, i) || a);
  show(base);
  assert.equal(rebuilt(() => show(change((a, i) => i === 2 && { ...a, state: "blocked" }))), false, "un premier bloqué");
  assert.equal(rebuilt(() => show(base)), false, "plus aucun bloqué");
  assert.equal(rebuilt(() => show(change((a, i) => i === 0 && { ...a, state: "blocked" }))), false, "plus personne hors ligne");
  assert.equal(rebuilt(() => show([...base].reverse())), false, "une liste dans un autre ordre");
  assert.equal(rebuilt(() => show(change((a, i) => i === 3 && { ...a, squad: "Autre équipe" }))), false, "un changement d'équipe");
  assert.equal(rebuilt(() => scene.update({ ...data, agents: base, meetings: [], machines: data.machines.map((m) => ({ ...m, online: !m.online })) })), false, "une machine qui s'allume");
  assert.equal(rebuilt(() => show(base.map((a, i) => (i < 14 ? { ...a, state: "working" } : a)))), true, "deux tables au lieu d'une");
});

test("scène en pause : les lectures attendent le retour", () => {
  const many = only("working", 26);
  show(only("working", 1)), scene.setPaused(true);
  assert.equal(rebuilt(() => (show(only("blocked", 9)), show(many))), false);
  assert.equal(rebuilt(() => scene.setPaused(false)), true, "une seule fois, avec la dernière lecture");
  assert.deepEqual(homeless(many), []), scene.unfollow();
  assert.equal(rebuilt(() => (scene.setPaused(true), scene.setPaused(false))), false);
});

test("un agent caché par un filtre : la caméra ne part pas vers une place vide", () => {
  scene.setCampus({ mode: "sede", key: null }), show(team), scene.goTo("tout"), run(90);
  scene.setFilter(new Set([team[0].id]), false), run(90);
  const here = camera();
  assert.equal(scene.focus(team[1].id), false), run(30), assert.deepEqual(camera(), here);
  assert.equal(scene.focus(team[0].id), true), run(90), assert.notDeepEqual(camera(), here);
  scene.setFilter(null, false);
});

test("un clic sur le tableau mural ouvre le tableau, pas un agent caché derrière", () => {
  // Salles de repos, d'attente et de réunion pleines, derrière le tableau.
  const crowd = team.map((a, i) => ({ ...a, work: [], state: i % 3 ? "idle" : "blocked", today: { runs: 1, ok: 1, failed: 0 } }));
  scene.update({ ...data, agents: crowd }), run(400), scene.goTo("tableau"), run(90);
  picked.length = 0;
  const canvas = host.children[0];
  for (let x = 300; x <= 1340; x += 13) for (let y = 330; y <= 560; y += 23) canvas.dispatchEvent(Object.assign(new Event("click"), { clientX: x, clientY: y }));
  assert.ok(picked.filter((p) => p === "tableau").length > 100, `${picked.length} clics`);
  assert.deepEqual(picked.filter((p) => p !== "tableau"), []);
});

test("huit réunions, six salles : chacune peut être regardée", () => {
  const meetings = Array.from({ length: 8 }, (_, i) => ({ ...data.meetings[0], id: `r${i}`, agents: [team[i * 2].id, team[i * 2 + 1].id] }));
  scene.update({ ...data, agents: team.map((a) => ({ ...a, state: "idle", work: [] })), meetings }), run(400);
  for (const m of meetings) assert.notEqual(scene.film(m.id), null, m.id);
  assert.equal(scene.film("inconnue"), null), scene.film(null);
});

/** Donne une forme à l'écran, comme le ferait un téléphone que l'on tourne. */
const shape = (w, h) => ((host.clientWidth = w), (host.clientHeight = h), sized.forEach((f) => f()), run(90));

test("lieu « Postes » : le compteur du mur tient en entier dans l'image", async () => {
  const { Object3D, Vector3 } = await import("three");
  const quiet = Object3D.prototype.onBeforeRender;
  let mural = null, eye = null;
  Object3D.prototype.onBeforeRender = (renderer, world, camera) => {
    if (camera.isPerspectiveCamera && world.children.length > 9) (eye = camera), world.traverse((o) => o.userData.isMural && (mural = o));
  };
  scene.setCampus({ mode: "sede", key: null }), show(only("working", 3)), shape(1640, 1000), scene.goTo("travail"), run(120);
  Object3D.prototype.onBeforeRender = quiet;
  const corners = [-1, 1].flatMap((x) => [-1, 1].map((y) => mural.localToWorld(new Vector3(x * 5.25, y * 2.25, 0)).project(eye)));
  assert.ok(corners.every((c) => Math.abs(c.x) < 1 && Math.abs(c.y) < 1), JSON.stringify(corners));
});

test("écran tourné : le lieu choisi est recadré, sauf si l'on a bougé", () => {
  shape(1000, 600), scene.goTo("tout"), run(90);
  const wide = camera();
  shape(420, 800);
  assert.ok(camera()[1] > wide[1] * 1.8, `${camera()} contre ${wide} : on recule`);
  shape(1000, 600), assert.deepEqual(camera(), wide, "et on revient");
  shape(1000, 640), assert.deepEqual(camera(), wide, "un petit changement ne fait rien");
  scene.hold("up", true), run(4), scene.hold("up", false), run(90);
  const mine = camera();
  shape(420, 800), assert.deepEqual(camera(), mine, "la vue choisie à la main reste");
  // Quatre bâtiments sur un écran vertical : assez de recul pour tout voir.
  scene.setCampus({ mode: "bairro", groupBy: "machine", key: null }), show(team), scene.goTo("tout"), run(90);
  assert.ok(Math.hypot(...camera()) > 450, String(camera()));
  scene.setCampus({ mode: "sede", key: null }), shape(1640, 1000);
});

test("fenêtre glissée sur un écran plus fin : l'image suit", () => {
  const canvas = host.children[0], before = canvas.width;
  devicePixelRatio = 0.5;
  for (const m of media.splice(0)) m.dispatchEvent(new Event("change"));
  assert.equal(canvas.width, Math.floor(before / 2)), assert.ok(media.length, "on attend le prochain changement");
  devicePixelRatio = 1;
  for (const m of media.splice(0)) m.dispatchEvent(new Event("change"));
  assert.equal(canvas.width, before);
});

// En dernier : la scène ne redémarre pas après.
test("carte graphique perdue : la page est prévenue, et plus rien n'est dessiné", () => {
  run(2), clear(), run(2), assert.ok(drawn.calls > 0);
  host.children[0].dispatchEvent(new Event("webglcontextlost"));
  assert.deepEqual(lost, [false]);
  clear(), run(5), scene.setPaused(true), scene.setPaused(false), run(5);
  assert.equal(drawn.calls, 0);
  assert.equal(rebuilt(() => show(only("working", 26))), false, "ni rebâti");
});
