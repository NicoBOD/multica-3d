// Escritório de Agentes — cabeçalho, barra lateral (agentes e agendadas),
// visões (escritório 3D, lista, agenda) e painéis de detalhe.
import { fillIcons, icon } from "./icons.js";
import { face } from "./faces.js";
import { isMuslim, setWearMode, wearMode } from "./muslim.js";
import { createAgentPanel } from "./agent-panel.js";
import { STARTS, openOffice, setStartMode, startMode, startsLight } from "./office-later.js";
import { DOZE_KEY, DOZES, dozeOf } from "./pace.js";
import { api } from "./agent-panel.js";
import { finder } from "./find.js";
import { canBack, changed, during, instead, openPlace, openTicket, startAddress } from "./address.js";
import { createFeed, createPalette } from "./extras.js";
import { canSee, guard, lockedNote, notReady } from "./readonly.js";
import { activeWork, workAttrs, workIcon, workSummary, workTitle } from "./work.js";
import { clockAt } from "./locale.js";
import { createVerse, loadFrench } from "./verse.js";
import { createGardenCard } from "./garden-card.js";
import { setStatuses } from "./statuses.js";
import { createNotices, createTodoPanel, saysOf } from "./todo.js";
import { createUsage, costOf, short } from "./usage.js";
import { createMural } from "./mural.js";
import { chatterOn, setChatter } from "./chatter.js";
import { SEASONS, savedSeason, saveSeason } from "./season.js";
import { createSounds, soundsOn, soundsVolume } from "./sounds.js";
import { settings as prayerSettings } from "./rites.js";
import { WEATHER_MODES, createForecast, setWeatherMode, weatherMode } from "./weather.js";
import { scenesOn, surpriseOn } from "./delights.js";
import { firstAgent, noAgent } from "./first-agent.js";
import { createHome } from "./home.js";
import { createBack, createPhone } from "./phone.js";
import { forget, opened } from "./recent.js";
import { VISIT_MODES, createEndings, setVisitMode, visitMode } from "./visits.js";
import { createPresence } from "./presence.js";
import { buildOf, createUpdate } from "./update.js";
import { createDismiss } from "./dismiss.js";
import { holdFocus, keepFocus } from "./keep-focus.js";
import { put } from "./reread.js";
import { ENTRIES, MAKE, TOOLS, commands, entryOf, pageOf } from "./entries.js";
import { createEntries } from "./entries-bar.js";
import { LAYOUTS, layout, setLayout } from "./layouts.js";
import { createMenu } from "./menu.js";
import { createToast } from "./toast.js";
import { ask, pick, pickOpen } from "./pick.js";
import { createUndo } from "./undo.js";
import { TIP_MODES, createTips, setTipMode, tipMode } from "./tips.js";
import { createHealth, status as linkStatus } from "./health.js";
import { digitOf, muteLetters } from "./keys.js";
import { later, lazy, only, preload } from "./lazy.js";
import { noteCut, wasCut } from "./reach.js";
import { keep, kept } from "./kept.js";
import { createColors, syncBar } from "./theme.js";

const STATES = {
  working: { label: "Au travail", group: "Au travail" },
  blocked: { label: "Bloqué", group: "Bloqués" },
  idle: { label: "Disponible", group: "Disponibles" },
  offline: { label: "Hors ligne", group: "Hors ligne" },
};
const SCHED_FILTERS = [["all", "Toutes"], ["active", "Actives"], ["paused", "En pause"]];

const $ = (sel) => document.querySelector(sel);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

muteLetters();
let data = null;
let selectedId = null, schedId = null; // la fiche ouverte : un agent, ou une tâche planifiée
let stopped = false; // le serveur s'est éteint (mode à la demande) : la page ne le rallume pas toute seule
/** Lectures faites toutes seules (météo, réunion filmée) : elles se taisent quand le bureau est arrêté. */
const quietApi = (...a) => (stopped ? Promise.reject(new Error("le bureau est arrêté")) : api(...a));
let side = "agents";
let filter = "all";
let schedFilter = "all";
let query = "";
const base = startsLight() ? "home" : "3d"; // téléphone : l'accueil sans 3D
let view = base, asked = [base]; // asked : la vue, et la rubrique demandée avec elle
fillIcons();

function taskLabel(agent) {
  const sum = workSummary(agent);
  if (sum.text) return `${sum.text} — ${activeWork(agent).map(workTitle).join(" | ")}`;
  const w = agent.work?.[0];
  if (w) return workTitle(w);
  if (agent.state === "blocked" && agent.blocked[0]) return `${agent.blocked[0].identifier} bloqué`;
  return "";
}

/** "há 12 min" → "12 min" de execução. */
function elapsed(iso) {
  const m = Math.max(0, Math.round(((data?.clock ?? Date.now()) - new Date(iso)) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

const toast = createToast();

// ---------- écrans chargés à la demande (voir lazy.js) ----------
const shortcuts = lazy(() => import("./shortcuts.js"), (m) => m.createShortcuts(), {}, { onError: () => onError() });
const nop = () => {}, off = { close: nop, active: false };
let missed = null, again = false; // missed : l'écran demandé dont le code n'est pas arrivé ; il se redemande une fois, au retour du bureau
const onError = () => (update.old || again || ((missed = asked), noteCut()), toast(update.old ? "Le bureau a été mis à jour : recharge la page pour ouvrir cet écran." : "Cet écran n’a pas pu se charger. Vérifie la connexion, puis réessaie.", false));
addEventListener("bureau:retour", () => {
  if (!missed) return;
  const [v, place] = missed;
  (missed = null), (again = true), setTimeout(() => (again = false), 60_000);
  if (v === view) setView(v, place);
});
const schedUi = lazy(() => import("./schedules.js"), (m) => m, {}, { onError });

const office = openOffice($("#scene"), {
  onSelect: (id) => select(id, true),
  onWork: (w) => openWork(w),
  onSelectSchedule: (id) => selectSchedule(id),
  onBoard: () => setView("agenda"),
  onMural: () => mural.open(),
  onVerse: () => verse.open(),
  onBed: (day) => {
    garden.show(true);
    garden.pick(day);
  },
  onConf: () => meetings.open({ list: (data?.meetings ?? []).length > 0 }),
  onSpot: (info) => openSpotMenu(info),
  onPlace: () => syncPlaces(),
  onVisit: (v) => openVisit(v),
  onFollow: (s) => renderFollow(s),
  onCat: ({ id, x, y, size }) => catCard.show(id, x, y, size),
  onSurprise: (text) => toast(`Surprise du jour. ${text}`),
  onDoze: (on) => ($("#doze").hidden = !on),
  onFail: (e) => {
    // Le reste du bureau se passe de la 3D : on ouvre l'accueil.
    if (view === "3d") instead(), setView("home");
    toast(/webgl/i.test(e?.message) ? "Ce navigateur n’arrive pas à afficher la 3D : l’accélération graphique est peut-être coupée. Le reste du bureau marche." : "Le bureau 3D n’a pas pu se charger. Vérifie le réseau. Le reste du bureau marche.", false, { action: { label: "Réessayer", run: () => setView("3d") }, ms: 20_000 });
  },
  onLost: (again) => ($("#lost").hidden = false, $("#lost [data-lost=light]").hidden = !again || office.quality === "eco"),
});
$("#lost").addEventListener("click", (e) => {
  const act = e.target.closest("[data-lost]")?.dataset.lost;
  if (act === "list") return setView("2d");
  if (act === "light") keep("painel-qualidade", "eco");
  if (act) location.reload();
});
/** Ce qui ne marche qu'en 3D : attend que le bureau soit là s'il n'est pas encore chargé. */
const in3d = (run) => (...a) => {
  if (office.ready !== false) return run(...a);
  const back = holdFocus();
  setView("3d"), back(); // le bouton d'où l'on vient a disparu avec son écran
  office.load().then(() => run(...a), () => {});
};
let unified = kept("painel-ensemble") === "oui"; // tous les agents dans un seul open space
let garden = null; // fiche du jardin (mode muslim), créée plus bas
let prayer = null; // heures de prière (mode muslim), créé plus bas
let furnish = null; // fenêtre « Aménagement », créée plus bas
let usage = null; // consommation, créée plus bas
let board = null; // tableau des tickets, créé plus bas
let sounds = null; // sons du bureau, créés plus bas
let photo = null; // mode photo et vidéo, créé plus bas
let home = null, phone = null; // accueil sans 3D et application du téléphone, créés plus bas
let bar = null, section = null; // barre des entrées, et rubrique de Multica ouverte
let replay = null, film = null; // journée revue et réunion filmée, créées plus bas
const endings = createEndings(); // les fins de travail, une fois leur résultat connu
let liveData = null; // la dernière vraie lecture (pendant une journée revue, « data » montre le passé)

// ---------- relógio do Rio e hora da cena ----------
function tickClock() {
  const now = clockAt(Date.now());
  $("#clock-mode").options[0].textContent = `En direct (${now})`;
}
$("#clock-mode").addEventListener("change", (e) => {
  office.setHour(e.target.value === "live" ? null : Number(e.target.value));
  keep("painel-heure", e.target.value);
  tickClock();
});
const savedHour = kept("painel-heure");
if (savedHour !== "live" && [...$("#clock-mode").options].some((o) => o.value === savedHour)) ($("#clock-mode").value = savedHour), office.setHour(Number(savedHour));
const urlHour = new URLSearchParams(location.search).get("hora");
if (urlHour != null && !Number.isNaN(Number(urlHour))) {
  const h = Number(urlHour);
  office.setHour(h);
  const sel = $("#clock-mode");
  if (![...sel.options].some((o) => Number(o.value) === h)) sel.add(new Option(`${urlHour}h`, String(h)));
  sel.value = [...sel.options].find((o) => Number(o.value) === h).value;
}
setInterval(tickClock, 15_000);
tickClock();

// ---------- saison du décor (?saison=printemps pour l'essayer sans changer le réglage) ----------
$("#season").innerHTML = Object.entries(SEASONS).map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
const urlSeason = new URLSearchParams(location.search).get("saison");
const showSeason = (v) => {
  office.setSeason(v);
  $("#season").value = v;
  $("#season-note").textContent = v === "auto" ? `Selon la date : ${SEASONS[office.season].toLowerCase()}` : "";
};
showSeason(SEASONS[urlSeason] ? urlSeason : savedSeason());
$("#season").addEventListener("change", (e) => (saveSeason(e.target.value), showSeason(e.target.value)));

// ---------- lieux et déplacements ----------
/** Barre du bureau : les lieux dans un menu, puis ce qu'on peut faire sur place. Suit le bureau et le mode. */
function syncPlaces() {
  if (typeof office === "undefined") return; // premier rendu, avant la fin de createOffice
  $("[data-furnish]").setAttribute("aria-pressed", String(Boolean(furnish?.open)));
  garden?.show(office.place === "jardin");
  photo?.sync();
  $("#nav-pad").classList.toggle("walking", office.walking);
  $("#behind-btn").hidden = $("#me-btn").hidden = !office.walking;
  const w = $("#walk-btn");
  w.setAttribute("aria-pressed", String(office.walking));
  w.querySelector("span").textContent = office.walking ? "Quitter la visite" : "Visiter à pied";
  $("#nav-help").dataset.mode = office.walking ? "walk" : "orbit";
  $("#behind-btn").setAttribute("aria-pressed", String(office.behind));
}
const lieux = createMenu($("#lieux-btn"), $("#lieux"), {
  draw() {
    const list = office.places(), row = (p) => `<button type="button" data-place="${p.id}"${p.id === office.place ? ' aria-current="true"' : ""}>${icon(p.icon)}<span>${esc(p.id === "tout" ? "Tout le bureau" : p.label)}</span></button>`;
    return [["Dans le bureau", list.filter((p) => !p.outside)], ["Dehors", list.filter((p) => p.outside)]].filter(([, l]) => l.length).map(([name, l]) => `<h3>${name}</h3><div class="menu-grid">${l.map(row).join("")}</div>`).join("");
  },
  onPick: (b) => office.goTo(b.dataset.place),
});
// Les flèches de déplacement : fermées au départ, le choix est gardé.
let padOn = kept("painel-fleches") === "1";
function syncPad() {
  $("#nav-pad").hidden = view !== "3d" || !padOn;
  $("#pad-btn").setAttribute("aria-expanded", String(padOn));
}
$("#pad-btn").addEventListener("click", () => ((padOn = !padOn), keep("painel-fleches", padOn ? "1" : "0"), padOn || toggleHelp(false), syncPad()));
function goPlace(id) {
  setView("3d");
  office.goTo(id);
}
$("#places").addEventListener("click", (e) => {
  if (e.target.closest("[data-furnish]")) furnish.toggle();
  if (e.target.closest("[data-photo]")) photo.open();
});
$("#walk-btn").addEventListener("click", () => office.walk(!office.walking));
// Ton personnage : on le voit de dos, ou l'on regarde par ses yeux.
const mePanel = lazy(() => import("./me-panel.js"), (m) => m.createMePanel({ onChange: () => office.refreshMe(), onWalk: () => (setView("3d"), office.setBehind(true), office.walk(true)) }), {}, { onError });
$("#behind-btn").addEventListener("click", () => office.setBehind(!office.behind));
for (const id of ["#me-btn", "#me-open"]) $(id).addEventListener("click", () => (($(".settings").open = false), mePanel.open()));
// Boutons de déplacement : ils agissent tant qu'on les tient.
for (const b of document.querySelectorAll("#nav-pad [data-hold]")) {
  const set = (on) => (e) => {
    if (on) b.setPointerCapture?.(e.pointerId);
    office.hold(b.dataset.hold, on);
  };
  b.addEventListener("pointerdown", set(true));
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) b.addEventListener(ev, set(false));
  // Au clavier : une petite impulsion par appui.
  b.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && !e.repeat && (e.preventDefault(), office.hold(b.dataset.hold, true)));
  b.addEventListener("keyup", () => office.hold(b.dataset.hold, false));
  b.addEventListener("blur", () => office.hold(b.dataset.hold, false));
}
$("#nav-home").addEventListener("click", () => office.goTo("tout"));
function toggleHelp(on = $("#nav-help").hidden) {
  $("#nav-help").hidden = !on;
  $("#nav-help-btn").setAttribute("aria-expanded", String(on));
  if (!on) keep("painel-aide-3d", "vue");
}
$("#nav-help-btn").addEventListener("click", () => toggleHelp());
$("#nav-help").addEventListener("click", (e) => e.target.closest("button") && toggleHelp(false));
/** La première fois qu'on voit la 3D : les gestes de cet appareil. */
const firstHelp = () => kept("painel-aide-3d") !== "vue" && toggleHelp(true);

// La liste des agents se replie pour laisser toute la place au bureau.
const narrow = window.matchMedia("(max-width: 820px)");
function nameToggle() {
  const shown = !furnish?.open && !document.body.classList.contains("no-side");
  for (const b of document.querySelectorAll('[data-side-toggle], [data-tool="list"]')) b.setAttribute("aria-expanded", String(shown));
}
function setSidebar(open, remember = true) {
  document.body.classList.toggle("no-side", !open);
  nameToggle();
  if (remember) keep("painel-liste", open ? "1" : "0");
}
const toggleSide = () => (furnish.open ? (furnish.close(), setSidebar(true)) : setSidebar(document.body.classList.contains("no-side")));
$("[data-side-toggle]").addEventListener("click", toggleSide);
// Sur une fenêtre étroite, la liste recouvre le bureau : elle commence repliée.
const autoSidebar = () => setSidebar(!narrow.matches && kept("painel-liste") !== "0", false);
narrow.addEventListener("change", autoSidebar);
autoSidebar();

// Os filtros da barra lateral valem também para o escritório 3D.
let filterTimer = null;
function applyOfficeFilter() {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(() => {
    if (!data) return;
    // Journée revue : l'état change sans cesse, la scène ne garde que la recherche par nom.
    const byState = filter !== "all" && !data.replay, narrowed = byState || query;
    office.setFilter(narrowed ? new Set(data.agents.filter((a) => visible(a, byState)).map((a) => a.id)) : null, unified);
  }, 250);
}

// ---------- visões ----------
function setView(v, place) {
  if (v !== "3d") replay?.close(), film?.close(), furnish?.close(), photo?.close(), office.unfollow();
  const moved = v !== view;
  view = v, asked = [v, place];
  document.body.dataset.view = v;
  if (moved) leaveSheets(place);
  // La liste de gauche suit l'écran : les tâches planifiées dans l'agenda, les agents ailleurs.
  if (side !== (v === "agenda" ? "schedules" : "agents")) setSide(v === "agenda" ? "schedules" : "agents");
  $("#scene").hidden = v !== "3d";
  $("#home").hidden = v !== "home";
  v === "home" ? home?.show() : home?.hide();
  todo.watch(v === "home");
  office.setPaused(v !== "3d");
  sounds?.sync();
  $("#places").hidden = v !== "3d";
  if (v === "3d") firstHelp();
  lieux.close(), syncPad();
  $("#prayer").classList.toggle("off", v !== "3d");
  $("#grid2d").hidden = v !== "2d";
  $("#agenda").hidden = v !== "agenda";
  $("#history").hidden = v !== "history";
  $("#board").hidden = v !== "board";
  v === "board" ? board.show() : board?.hide();
  $("#multica").hidden = v !== "multica";
  const come = v === "multica" ? during(explore.show(place)) : changed();
  if (v === "history") historyView.load();
  bar?.sync(pageOf(v, place ?? section)), nameToggle();
  syncPlaces();
  if (data) renderFilters(); // « même open space » n'agit que sur la 3D
  renderMain();
  return come;
}
/** Une fiche ne suit pas d'une page à l'autre : elle s'y mélangerait. Sauf si la page montre le même élément, ou si l'on y écrit. */
function leaveSheets(to) {
  to ??= "";
  if (selectedId && !to.startsWith(`agents/${selectedId}`)) panel.dirty ? sayKept() : select(null);
  if (sched.id && !to.startsWith(`planifiees/${sched.id}`)) sched.dirty ? sayKept() : selectSchedule(null);
}
const sayKept = () => toast("Cette fiche reste ouverte : tes changements n’y sont pas enregistrés.", false);
/** « Aller au contenu » : saute les barres et la liste, vers la vue affichée. */
$("#skip").addEventListener("click", () => {
  const to = view === "3d" ? $("#places button") : $({ "2d": "#grid2d" }[view] ?? `#${view}`);
  if (view !== "3d") to.tabIndex = -1;
  to.focus({ preventScroll: true });
});
/** « board » ou « multica/projets » : une page des entrées (voir entries.js). */
function openPage(page) {
  const [v, place] = page.split("/");
  setView(v, place);
}

function setSide(s) {
  side = s;
  $("#side-name").textContent = s === "agents" ? "Agents" : "Tâches planifiées";
  $("#agent-list").hidden = s !== "agents";
  $("#schedule-list").hidden = s !== "schedules";
  $("#search").placeholder = s === "agents" ? "Chercher un agent ou un ticket…" : "Chercher une tâche ou un agent…";
  renderSide();
}

// ---------- barra lateral ----------
function visible(a, byState = true) {
  if (byState && filter !== "all" && a.state !== filter) return false;
  if (!query) return true;
  const hay = [a.name, a.machine, a.provider, a.squad, taskLabel(a), ...a.blocked.map((b) => b.identifier)].join(" ");
  return finder(query)(hay);
}

/** N'écrit que ce qui a changé, et la main reste où elle était : une lecture passe toutes les quelques secondes. */
const redraw = (box, html) => keepFocus(box, () => put(box, html));

function renderStats() {
  const worked = data.agents.filter((a) => a.today?.runs);
  const runs = worked.reduce((t, a) => t + a.today.runs, 0);
  $("#today").textContent = worked.length ? `${data.replay ? "À cette heure" : "Aujourd’hui"} : ${runs} exécution${runs > 1 ? "s" : ""}${data.replay ? ` terminée${runs > 1 ? "s" : ""}` : ""} par ${worked.length} agent${worked.length > 1 ? "s" : ""}` : data.replay ? "Rien de terminé à cette heure" : "Rien d’exécuté aujourd’hui";
  $("#updated").textContent = `Mis à jour à ${clockAt(data.updatedAt)}`;
}

function renderFilters() {
  const agents = side === "agents";
  const cur = agents ? filter : schedFilter;
  const cnt = (k) =>
    agents
      ? k === "all" ? data.agents.length : data.agents.filter((a) => a.state === k).length
      : k === "all" ? data.schedules.length : data.schedules.filter((s) => s.status === k).length;
  const opts = agents ? [["all", "Tous"], ...Object.entries(STATES).map(([k, v]) => [k, v.label])] : SCHED_FILTERS;
  redraw($("#filters"),
    `<div class="segmented">${opts
      .map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${cur === k}" title="${k === "all" ? (agents ? "Tous les agents" : "Toutes les tâches") : `${l} : ${cnt(k)}. Un clic ne montre que ${agents ? "ces agents" : "ces tâches"}`}." aria-label="${l} : ${cnt(k)}">${agents && k !== "all" ? `<i class="dot ${k}"></i>` : l} ${cnt(k)}</button>`)
      .join("")}</div>` +
    (agents
      ? view !== "3d" ? "" : `<label class="check-line" title="Réunit les agents filtrés dans un seul open space"><input type="checkbox" data-unified ${unified ? "checked" : ""} /> Tous les agents dans un même open space</label>`
      : `<button type="button" class="primary wide" data-new-sched>${icon("plus")} Nouvelle tâche planifiée</button>`));
}

/** Ligne d'un agent : son visage, son nom, ce qu'il fait. */
function agentRow(a) {
  const tasks = activeWork(a);
  const sub = a.state === "working" && tasks.length
    ? tasks.slice(0, 3).map((w) => `<small class="task" ${workAttrs(w, a.id, esc)}>${tasks.length > 1 ? workIcon(w) : ""}<span>${esc(workTitle(w))}</span></small>`).join("") +
      `<small>${a.work[0]?.startedAt ? `Depuis ${elapsed(a.work[0].startedAt)}, ` : ""}${esc(a.machine)}${tasks.length > 3 ? ` · ${tasks.length - 3} de plus` : ""}</small>`
    : `<small>${esc(taskLabel(a) || `${a.provider} · ${a.machine}`)}</small>`;
  const t = a.today;
  return `<li class="agent ${a.id === selectedId ? "selected" : ""}" data-id="${a.id}">
    ${face(a, a.state)}
    <span class="name"><button type="button" class="bare" data-at="${a.id}"><b>${esc(a.name)}</b></button>${sub}</span>
    ${t?.runs ? `<span class="today-chip ${t.failed ? "bad" : ""}" title="Aujourd’hui : ${t.runs} exécution${t.runs > 1 ? "s" : ""}, ${t.failed} en échec">${t.runs}</span>` : ""}</li>`;
}

/** Ce que la recherche ou le filtre laisse dans la liste, pour un lecteur d'écran. */
function sayFound(n, what) {
  const text = !query && (side === "agents" ? filter : schedFilter) === "all" ? "" : n ? `${n} ${what}${n > 1 ? "s" : ""}` : what === "agent" ? "Aucun agent trouvé" : "Aucune tâche trouvée";
  if ($("#side-found").textContent !== text) $("#side-found").textContent = text;
}
function renderSide() {
  if (!data) return;
  $("#side-count").textContent = side === "agents" ? data.agents.length : data.schedules.length;
  renderFilters();
  if (side === "schedules") {
    keepFocus($("#schedule-list"), () => schedUi.renderScheduleList($("#schedule-list"), { data, query, filter: schedFilter, selectedId: sched.id }));
    return sayFound($("#schedule-list").querySelectorAll("[data-sched]").length, "tâche");
  }
  // Par état, ceux qui travaillent en premier : c'est ce qu'on vient voir.
  const groups = Object.entries(STATES)
    .map(([k, v]) => ({ k, label: v.group, agents: data.agents.filter((a) => a.state === k && visible(a)) }))
    .filter((g) => g.agents.length);
  redraw($("#agent-list"), groups.length
    ? groups.map((g) => `<li class="group"><i class="dot ${g.k}"></i>${g.label}<span class="count">${g.agents.length}</span></li>${g.agents.map(agentRow).join("")}`).join("")
    : `<li class="empty">Aucun agent ${noAgent(data) ? "pour l’instant" : "trouvé"}.</li>`);
  sayFound(groups.reduce((n, g) => n + g.agents.length, 0), "agent");
}

/** Colonnes de consommation de la vue Liste, quand elle est connue. */
function usageCells(id) {
  if (!usage?.ready) return "";
  const t = usage.of(id)?.month;
  return `<td class="num">${t?.tokens ? short(t.tokens) : "—"}</td><td class="num">${costOf(t) ?? "—"}</td>`;
}
function renderMain() {
  if (!data) return;
  if (view === "2d") {
    const groups = data.machines
      .map((m) => ({ m, agents: data.agents.filter((a) => a.machine === m.name && visible(a)) }))
      .filter((g) => g.agents.length);
    const row = (a) => `<tr class="${a.id === selectedId ? "selected" : ""}" data-id="${a.id}">
        <td><span class="who">${face(a)}<button type="button" class="bare" data-at="${a.id}"><b>${esc(a.name)}</b></button></span></td>
        <td><span class="state"><i class="dot ${a.state}"></i>${STATES[a.state].label}</span></td>
        <td>${esc(taskLabel(a) || "—")}</td>
        <td>${esc(a.squad ?? "—")}${a.leader ? " (chef)" : ""}</td>
        <td class="num">${a.today?.runs ?? 0}</td>${usageCells(a.id)}</tr>`;
    redraw($("#grid2d"), `<table class="list"><thead><tr><th>Agent</th><th>État</th><th>Travail en cours</th><th>Équipe</th><th class="num">Aujourd’hui</th>${usage?.ready ? `<th class="num">Jetons du mois</th><th class="num"><button type="button" class="link" data-usage title="Voir la consommation de tous les agents">Tarif public</button></th>` : ""}</tr></thead>${groups
      .map(({ m, agents }) => `<tbody><tr class="machine"><th colspan="${usage?.ready ? 7 : 5}"><i class="dot ${m.online ? "working" : "offline"}"></i>${esc(m.name)} <small>${agents.length} agent${agents.length > 1 ? "s" : ""}${m.online ? "" : ", machine éteinte"}</small></th></tr>${agents.map(row).join("")}</tbody>`)
      .join("")}</table>${groups.length ? "" : noAgent(data) ? firstAgent(data) : `<div class="a-none"><p>Aucun agent ne correspond.</p><button type="button" data-unsearch>${icon("x")} Tout afficher</button></div>`}`);
  } else if (view === "agenda") {
    keepFocus($("#agenda"), () => schedUi.renderAgenda($("#agenda"), { data, query, filter: schedFilter, selectedId: sched.id }));
  }
}

// ---------- painéis ----------
function drawAuth(auth) {
  const b = $("#auth");
  b.hidden = !auth.enabled;
  b.innerHTML = `${icon(auth.auth ? "lock-open" : "lock")} <span class="lbl">${auth.auth ? '<span class="long">Déconnexion</span><span class="short">Quitter</span>' : "Connexion"}</span>`;
}
const panel = createAgentPanel($("#detail"), {
  toast,
  getAgent: (id) => data?.agents.find((a) => a.id === id),
  getAgents: () => data?.agents ?? [],
  onClose: () => select(null),
  onExpired: (auth) => (drawAuth(auth), health.expired(true)),
  onAuthChange: (auth) => {
    drawAuth(auth);
    if (auth.auth && health.expired(false)) refresh(true), connectLive();
    sched?.authChanged();
    if (view === "history") historyView?.load();
    explore.authChanged();
    issueDrawer.authChanged();
    board.authChanged();
    todo.authChanged();
    chat.authChanged();
    notices.sync();
    prayer?.reload();
    usage?.load(true);
    home?.authChanged();
    phone?.sync();
  },
  onChanged: (_id, info) => {
    if (info?.archived) select(null);
    refreshNow();
  },
  onMeet: (id, pair) => meetings.open({ agents: [id], pair }),
  onWear: () => (office.refreshWear(), renderSide()),
  onFollow: (id, eyes) => followAgent(id, eyes),
  onChat: (id) => chat.show(id),
  usageLine: (id) => usage?.line(id) ?? "",
  onUsage: () => usage.open(),
});

/** La fiche d'un agent s'ouvre par-dessus l'écran où l'on est : seuls « Suivre » et « Voir par ses yeux » demandent la 3D. */
const showAgent = (id) => {
  if (view !== "agenda") setSide("agents"); // dans l'agenda, la liste reste celle des tâches
  select(id, true);
};
// Reuniões de agentes (e conversa entre dois agentes).
const meetings = lazy(() => import("./meetings.js"), (m) => m.createMeetings({
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  toast,
  onChanged: () => refreshNow(),
  onWatch: (id) => film.open(id),
  onAgent: showAgent,
}), { refresh: nop }, { onError });
// Histórico: execuções, agendadas que rodaram e issues por ordem de atividade.
const historyView = lazy(() => import("./history.js"), (m) => m.createHistory($("#history"), {
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  toast,
  onAgent: showAgent,
  onSchedule: (id) => selectSchedule(id),
  onIssue: (id) => issueDrawer.open(id),
  onRun: (r) => issueDrawer.openRun(r),
}), {}, { el: $("#history"), onError });
/** Abre o detalhe de um trabalho em andamento: a issue (painel de gestão) ou os passos do chat/execução. */
function openWork({ runId, issueId, agentId }) {
  if (issueId) return issueDrawer.open(issueId);
  const w = data?.agents.find((a) => a.id === agentId)?.work.find((x) => x.id === runId);
  if (!runId) return;
  issueDrawer.openRun({ id: runId, agentId, kind: w?.kind ?? "chat", status: w?.queued ? "queued" : "running", createdAt: w?.startedAt, by: w?.by, about: w?.about, now: w?.now });
}
// Qualquer item de trabalho clicável (lista, Trabalhando agora, painel do agente) abre o detalhe.
document.addEventListener(
  "click",
  (e) => {
    const it = e.target.closest?.("[data-wrun]");
    if (!it || !(it.dataset.wrun || it.dataset.wissue)) return;
    e.stopPropagation();
    e.preventDefault();
    openWork({ runId: it.dataset.wrun, issueId: it.dataset.wissue, agentId: it.dataset.wagent });
  },
  true,
);

// La fiche ticket, ouverte par-dessus n'importe quelle vue.
const issueDrawer = lazy(() => import("./ticket.js"), (m) => m.createTicketSheet($("#issue-detail"), {
  getData: () => data,
  getAuth: () => panel.auth,
  toast,
  onAgent: (id) => (issueDrawer.close(), showAgent(id)),
  onFull: (id, tab) => (issueDrawer.close(), setView("multica", `tickets/${id}${tab ? `/${tab}` : ""}`)),
  login: () => panel.login(),
  onForm: (d, onDone) => explore.act(d, { onDone: () => (onDone(), refreshNow(), board.reload()) }),
  onChanged: () => (refreshNow(), board.reload()),
  onRead: (i) => opened({ kind: "issue", id: i.id, key: i.identifier, title: i.title }), // en tête de la recherche rapide
}), { close: nop, authChanged: nop, isOpen: false }, { onError });
/** La fiche ticket couvre les autres : ce que l'on ouvre depuis le haut de la page s'y cacherait. */
const uncover = () => issueDrawer.isOpen && issueDrawer.close();
// Tema do cenário (⚙️): premium (padrão), orla clássica ou minimalista.
$("#theme").value = office.theme;
$("#theme").onchange = (e) => {
  office.setTheme(e.target.value);
  toast(`Décor : ${e.target.selectedOptions[0].textContent}`);
};

const sched = lazy(() => import("./schedules.js"), (m) => m.createScheduleDrawer($("#sched-detail"), {
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  onClose: () => selectSchedule(null),
  onAgent: (id) => (selectSchedule(null), showAgent(id)),
  onFull: (id) => (selectSchedule(null), setView("multica", `planifiees/${id}`)),
  toast,
  onChanged: () => refreshNow(),
}), { id: null, dirty: false, refresh: nop, authChanged: nop, show: only((id) => id) }, { onError });

function createSchedule() {
  if (!panel.auth.auth) return panel.login();
  uncover();
  selectedId = schedId = null;
  changed();
  office.setSelected(null);
  panel.show(null);
  sched.create();
}

// ---------- menus « Multica » ----------
const explore = lazy(() => import("./explore.js"), (m) => m.createExplore($("#multica"), {
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  toast,
  onAgent: (id) => select(id),
  onSchedule: (id) => selectSchedule(id),
  onIssue: (id, tab) => issueDrawer.open(id, tab),
  onRun: (r) => issueDrawer.openRun(r),
  onNewSchedule: () => createSchedule(),
  onSection: (id) => ((section = id), view === "multica" && bar?.sync(pageOf(view, id))),
  onChat: (d) => chat.show(d.agent, d.session),
  onBoard: (id) => (setView("board"), board.openProject(id)),
  onBoardView: (id) => (setView("board"), board.openView(id)),
  onChanged: () => (refreshNow(), board?.reload()),
}), { commands: () => [], authChanged: nop }, { el: $("#multica"), onError });
// ---------- tableau des tickets ----------
board = lazy(() => import("./board.js"), (m) => m.createBoard($("#board"), {
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  toast,
  explore,
  onIssue: (id) => issueDrawer.open(id),
  onViews: (id) => setView("multica", `vues/${id}`),
  onChanged: () => refreshNow(),
}), { hide: nop, sync: nop, reload: nop, authChanged: nop, escape: () => false }, { el: $("#board"), onError });
// ---------- à toi de jouer ----------
const nameOf = (id) => (liveData ?? data)?.agents.find((a) => a.id === id)?.name ?? null;
const todo = createTodoPanel($("#todo"), {
  getData: () => liveData, // toujours le direct : pendant une journée revue aussi, une question attend une réponse
  getAuth: () => panel.auth,
  login: () => panel.login(),
  toast,
  onAgent: showAgent,
  onIssue: (id) => issueDrawer.open(id),
  onSchedule: (id) => selectSchedule(id),
  onChanged: () => refreshNow(),
  onList: (list) => home?.setTodo(list),
  covered: () => !$("#issue-detail").hidden, // la fiche ticket a ses propres raccourcis
  // La liste prend la place des autres fiches.
  onOpen: () => {
    if (selectedId) select(null);
    if (sched.id) selectSchedule(null);
    $("#feed").hidden = true;
  },
  onNew: (items) => {
    const [i] = items;
    toast(items.length > 1 ? `${items.length} nouveaux points t’attendent.` : `${nameOf(i.agentId) ?? "Un ticket"} ${saysOf(i.kind)}${i.ref ? ` (${i.ref})` : ""}.`, true, { news: true });
    notices.tell(items, nameOf, liveData?.todo?.urgent);
    if (!replay.active) for (const n of items) office.visit({ key: n.key, agentId: n.agentId, kind: n.kind, ref: n.ref });
  },
  onCount: (n, more) => {
    $("#todo-count").hidden = !n;
    $("#todo-count").textContent = more ? `${n}+` : n;
    phone?.badge(n);
    $("#todo-btn").setAttribute("aria-label", n ? `À toi de jouer : ${more ? "plus de " : ""}${n} point${n > 1 ? "s" : ""}` : "À toi de jouer");
  },
});
const notices = createNotices({ row: $("#notify-row"), input: $("#notify"), note: $("#notify-note"), getAuth: () => panel.auth, toast, onOpen: () => (uncover(), todo.open()) });
// Sous une fiche ticket, la liste ne se verrait pas : la fiche lui laisse la place.
$("#todo-btn").addEventListener("click", () => (issueDrawer.isOpen ? (uncover(), todo.open()) : todo.toggle()));

// ---------- discuter avec un agent, sans ticket ----------
const chat = lazy(() => import("./chat.js"), (m) => m.createChat($("#chat"), {
  api, toast,
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  onAgent: (id) => (setSide("agents"), select(id, view === "3d")),
  onTicket: (id) => {
    setSide("agents");
    select(id, view === "3d");
    if (!canSee(panel.auth)) return panel.login();
    panel.showTab(id, "chat");
  },
}), { open: false, close: nop, authChanged: nop }, { onError });
/** Une réponse est arrivée ailleurs qu'à l'écran. La bulle n'est pas forcément chargée : elle ne vient que si l'on veut lire. */
window.addEventListener("multica:direct", async ({ detail: d }) => {
  if (d.type !== "chat" || d.action !== "done" || !d.sessionId || !panel.auth.auth || (chat.open && chat.reading(d.sessionId))) return;
  const id = d.agentId ?? (await api("/api/chat").catch(() => null))?.sessions?.find((x) => x.id === d.sessionId)?.agentId;
  if (nameOf(id)) toast(`${nameOf(id)} t’a répondu.`, true, { action: { label: "Lire", run: () => chat.show(id, d.sessionId) } });
});

// ---------- consommation et tableau mural ----------
usage = createUsage({
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  onAgent: showAgent,
  say: toast.say,
  onChange: () => (panel.refresh(), view === "2d" && renderMain()),
});
setInterval(() => stopped || usage.load(), 60_000);
const mural = createMural({
  getData: () => data,
  onAgent: showAgent,
  onTodo: (key) => todo.open(key),
  onIssue: (id) => (canSee(panel.auth) ? issueDrawer.open(id) : panel.login()),
  onProject: (id) => (canSee(panel.auth) ? setView("multica", `projets/${id}`) : panel.login()),
});

// ---------- journée revue en accéléré ----------
replay = lazy(() => import("./replay.js"), (m) => m.createReplay($("#replay"), {
  api,
  office,
  toast,
  getLive: () => liveData,
  single: () => office.campus.mode === "sede",
  muslim: isMuslim,
  onOpen: () => {
    select(null);
    selectSchedule(null);
    todo.close();
    film.close();
    photo.close();
    setView("3d");
    if (office.mode === "facade" || office.walking) office.goTo("tout");
    document.body.classList.add("replaying");
  },
  onFrame: (snap) => {
    if (!data.replay && filter !== "all") applyOfficeFilter();
    data = snap;
    office.update(snap);
    furnish.sync();
    renderStats();
    renderSide();
    if (selectedId) panel.refresh(false);
  },
  onClose: () => {
    document.body.classList.remove("replaying");
    $("#clock-mode").dispatchEvent(new Event("change")); // retour à l'heure choisie
    if (liveData) apply(liveData);
    if (view === "3d") office.goTo("tout");
  },
}), off, { onError });
// ---------- réunion filmée ----------
film = lazy(() => import("./film.js"), (m) => m.createFilm($("#film"), {
  api: quietApi,
  office,
  toast,
  onOpen: () => {
    replay.close();
    furnish.close();
    photo.close();
    select(null);
    selectSchedule(null);
    todo.close();
    setView("3d");
  },
  onClose: () => view === "3d" && office.goTo("reunion"),
  onMinutes: (id) => meetings.minutes(id),
}), off, { onError });
/** Joue une petite scène dans l'espace de travail ; non = ce qu'on dit si elle ne peut pas se jouer maintenant. */
function showScene(play, non) {
  if (office.ready === false) return in3d(showScene)(play, non);
  if (!scenesOn.get()) return toast("Les petites scènes sont coupées dans les réglages.", false);
  goPlace("travail");
  if (!play()) toast(non, false);
}
function openReplay(date) {
  if (!canSee(panel.auth)) return panel.login();
  replay.open(date);
}

// ---------- agents qui viennent te voir, agent suivi ----------
/** Clic sur un visiteur : le ticket terminé, ou ce qui attend ta réponse. */
function openVisit(v) {
  if (["question", "decision", "blocked", "failed"].includes(v.kind)) return todo.open(v.key);
  if (v.issue?.id && canSee(panel.auth)) return issueDrawer.open(v.issue.id);
  select(v.agentId);
}
const catCard = lazy(() => import("./cat-card.js"), (m) => m.createCatCard({
  getName: (id) => office.delights.nameOf(id), names: () => (data.cats ??= {}), muslim: isMuslim,
  pet: (id) => office.delights.pet(id), onChoose: (id) => office.delights.choose(id),
  mayWrite: () => panel.auth.auth || !panel.auth.enabled, login: () => panel.login(), toast,
}), {}, { onError });
/** Un chat sans viser l'image : la caméra va le voir, puis sa fiche s'ouvre. */
const visitCat = (id) => {
  setView("3d");
  if (!office.delights.visit(id)) return toast("Ce chat n’est pas là en ce moment.", false);
  const r = $("#scene").getBoundingClientRect();
  catCard.show(id, r.left + r.width / 2, r.top + r.height / 2, 60, true);
};
const chooseCat = in3d(() => {
  const list = office.cats.map((c) => ({ value: c.id, label: office.delights.nameOf(c.id) ?? "Un chat sans nom", hint: c.id.startsWith("bureau:") ? "au bureau" : "dehors" })).sort((a, b) => a.hint.localeCompare(b.hint));
  if (!list.length) return toast("Aucun chat dans ce décor.", false);
  list.length > 1 ? pick($("#palette-btn"), { title: "Les chats", options: list, onPick: (o) => visitCat(o.value) }) : visitCat(list[0].value);
});
for (const [id, set] of [["#scenes", scenesOn], ["#surprise", surpriseOn]]) {
  $(id).checked = set.get();
  $(id).addEventListener("change", (e) => set.set(e.target.checked));
}
$("#visits").innerHTML = VISIT_MODES.map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
$("#visits").value = visitMode();
$("#visits").addEventListener("change", (e) => {
  setVisitMode(e.target.value);
  if (e.target.value === "jamais") office.clearVisits();
});
$("#chatter").checked = chatterOn();
$("#chatter").addEventListener("change", (e) => setChatter(e.target.checked));

// ---------- sons du bureau ----------
sounds = createSounds({ ears: () => office.ears(), visible: () => view === "3d" && office.ready !== false });
const syncSounds = () => (($("#sounds").checked = soundsOn()), ($("#sounds-row").hidden = !soundsOn()));
$("#sounds-volume").value = soundsVolume();
$("#sounds").addEventListener("change", (e) => (sounds.set(e.target.checked), syncSounds()));
$("#sounds-volume").addEventListener("input", (e) => sounds.setVolume(Number(e.target.value)));
syncSounds();

// ---------- temps qu'il fait ----------
let skyKnown = false;
const forecast = createForecast({
  api: quietApi,
  place: () => prayerSettings.place,
  onChange: ({ sky, note }) => {
    if (sky) office.setWeather(sky, !skyKnown), (skyKnown = true);
    $("#weather-note").textContent = note;
    const help = $("#weather-help"), real = weatherMode() === "reelle";
    help.hidden = !real;
    help.textContent = real ? `Météo de ${prayerSettings.place.name}, lue toutes les 30 minutes sur open-meteo.com. Ce site reçoit une position arrondie à 10 km.` : "";
  },
});
$("#weather").innerHTML = WEATHER_MODES.map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
$("#weather").value = weatherMode();
$("#weather").addEventListener("change", (e) => {
  setWeatherMode(e.target.value);
  forecast.sync();
});
forecast.sync();
function followAgent(id, eyes) {
  setView("3d");
  if (!office.follow(id, eyes)) notSeen();
  else if (eyes || innerWidth < 1200) select(null); // la fiche cacherait la vue
}
function renderFollow(s) {
  const el = $("#follow-bar"), a = s && data?.agents.find((x) => x.id === s.id);
  el.hidden = !a;
  if (!a) return;
  el.innerHTML = `${face(a)}<span>${s.eyes ? "Tu vois par les yeux de" : "Tu suis"} <b>${esc(a.name)}</b></span>
    <button type="button" data-fb="${s.eyes ? "follow" : "eyes"}" aria-label="${s.eyes ? "Voir l’agent" : "Voir par ses yeux"}">${icon(s.eyes ? "locate-fixed" : "eye")}<span>${s.eyes ? "Voir l’agent" : "Voir par ses yeux"}</span></button>
    <button type="button" data-fb="stop" aria-label="Arrêter de suivre">${icon("x")}<span>Arrêter</span></button>`;
}
$("#follow-bar").addEventListener("click", (e) => {
  const act = e.target.closest("[data-fb]")?.dataset.fb;
  if (act === "stop") office.unfollow();
  else if (act) office.follow(office.following.id, act === "eyes");
});

guard($("#agenda"), () => panel.auth);
guard($("#filters"), () => panel.auth, { note: false });
panel.init();

$("#auth").addEventListener("click", async () => {
  const me = await api("/api/me").catch((e) => void toast(`${e.message}${panel.auth.auth ? " Tu es toujours connecté." : ""}`, false));
  if (!me) return;
  if (!me.auth) return panel.login();
  ask($("#auth"), { text: "Se déconnecter du bureau ?", hint: "Il faudra le mot de passe pour revenir.", choices: [{ label: "Se déconnecter", tone: "primary", run: async () => {
    await panel.logout();
    forget();
    location.reload();
  } }] });
});

function select(id, fly = false) {
  selectedId = id;
  changed();
  if (id) selectSchedule(null), todo.close(), photo?.close();
  office.setSelected(id);
  panel.show(id);
  renderSide();
  if (view === "2d") renderMain();
  if (id && fly && view === "3d" && office.focus(id) === false) notSeen();
}
/** Un filtre ou une recherche cache cet agent dans la scène. */
const notSeen = () => toast("Cet agent n’est pas visible dans le bureau (filtre en cours ?).", false, { action: query || filter !== "all" ? { label: "Tout afficher", run: () => (setSide("agents"), unsearch()) } : null });

function selectSchedule(id) {
  schedId = id;
  changed();
  if (id) {
    selectedId = null;
    office.setSelected(null);
    panel.show(null);
    todo.close();
  }
  sched.show(id);
  renderSide();
  if (view === "agenda") renderMain();
}


$("#agent-list").addEventListener("click", (e) => {
  const li = e.target.closest(".agent");
  if (li) select(li.dataset.id, true);
});
$("#schedule-list").addEventListener("click", (e) => {
  const li = e.target.closest("[data-sched]");
  if (!li) return;
  selectSchedule(li.dataset.sched);
  if (view === "3d") {
    office.focusSchedule(li.dataset.sched);
  }
});
$("#agenda").addEventListener("click", (e) => {
  if (e.target.closest("[data-new-sched]")) return createSchedule();
  if (e.target.closest("[data-unsearch]")) return unsearch();
  const row = e.target.closest(".arow[data-sched]");
  if (row) selectSchedule(row.dataset.sched);
});
$("#grid2d").addEventListener("click", (e) => {
  if (e.target.closest("[data-usage]")) return usage.open();
  if (e.target.closest("[data-unsearch]")) return unsearch();
  const row = e.target.closest("tr[data-id]");
  if (row) select(row.dataset.id);
});
$("#filters").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.hasAttribute("data-new-sched")) return createSchedule();
  if (side === "agents") filter = b.dataset.f;
  else schedFilter = b.dataset.f;
  renderSide();
  applyOfficeFilter();
  if (["2d", "agenda"].includes(view)) renderMain();
});
$("#filters").addEventListener("change", (e) => {
  if (!e.target.matches("[data-unified]")) return;
  unified = e.target.checked;
  keep("painel-ensemble", unified ? "oui" : "non");
  applyOfficeFilter();
  if (office.mode !== "interior") office.setMode("interior");
});
$("#search").addEventListener("input", (e) => {
  query = e.target.value.trim();
  renderSide();
  applyOfficeFilter();
  if (["2d", "agenda"].includes(view)) renderMain();
});
/** Depuis un tableau vide : plus de recherche ni de filtre. */
function unsearch() {
  if (side === "agents") filter = "all";
  else schedFilter = "all";
  $("#search").value = "";
  $("#search").dispatchEvent(new Event("input"));
}

// ---------- dados ----------
let refreshTimer = null;
/** Depois de uma ação: le serveur répond une fois Multica relu, jamais avec l'état d'avant. */
function refreshNow() {
  setTimeout(refresh, 400, "after");
}
async function refresh(now = false) {
  clearTimeout(refreshTimer);
  if (stopped) return;
  let wait = 20;
  try {
    // Sans flux en direct, cette page dit qu'elle regarde (watch) : le serveur garde son rythme normal.
    const res = await fetch(`/api/office${now === true ? "?now=1" : now === "after" ? "?after=1" : live || presence.state === "calm" ? "" : "?watch=1"}`, { cache: "no-store" });
    panel.recheck();
    const json = await res.json();
    if (res.ok) (wait = json.pollSeconds), apply(json);
    else health.update(json.health); // même par un refus, le bureau répond
    if (res.status === 401) ($("#error").hidden = true), panel.expired(), health.expired(true);
    else if (!res.ok && !json.health) {
      $("#error").hidden = false;
      $("#error").textContent = `Le bureau a refusé la lecture : ${json.error ?? res.status}`;
    }
  } catch {
    $("#error").hidden = true; // son message était celui d'avant la coupure
    noteCut(), health.lost();
  }
  // Com o tempo real ligado, a consulta periódica é só uma rede de segurança.
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refresh, (live || presence.state === "calm" ? 60 : wait) * 1000);
}
// Multica ou le bureau ne répond plus : un bandeau le dit, avec l'heure de la dernière bonne lecture.
const health = createHealth($("#health"), { retry: () => refresh(true), login: () => panel.login() });
const update = createUpdate({ mine: buildOf(import.meta.url), idle: () => presence.state === "idle" && !replay?.active, onNews: () => health.news() });
addEventListener("online", () => (refresh(), forecast.retry())); // le réseau est revenu : inutile d'attendre le prochain essai
// Tempo real: o servidor avisa assim que um agente começa ou termina.
let live = false, stream = null, resting = false; // resting : trop d'onglets ouverts, celui-ci a laissé son flux
/** Le même numéro pour tous les onglets de ce navigateur : le serveur n'en garde que quatre branchés (il n'ouvre que six connexions). */
const browserId = (() => {
  const KEY = "painel-navigateur", id = kept(KEY) ?? Array.from({ length: 2 }, () => Math.random().toString(36).slice(2, 12).padEnd(10, "0")).join("");
  return keep(KEY, id) ? id : ""; // rien ne se garde : chaque onglet compterait pour un navigateur
})();
// Personne depuis dix minutes, ou page cachée : le serveur est prévenu, et lit Multica moins souvent.
const presence = createPresence({ onChange: () => (resting && document.hidden) || connectLive() });
document.addEventListener("visibilitychange", () => resting && !document.hidden && connectLive()); // on revient sur cet onglet : il reprend son flux
function connectLive() {
  if (!window.EventSource || stopped) return;
  stream?.close();
  resting = false;
  const es = (stream = new EventSource(`/api/events?nav=${browserId}${{ calm: "&calm=1", idle: "&idle=1" }[presence.state] ?? ""}`));
  es.onopen = () => (live = true);
  es.onmessage = (ev) => {
    try {
      const json = JSON.parse(ev.data);
      if (!json.error) apply(json);
    } catch {}
  };
  es.addEventListener("health", (ev) => health.update(JSON.parse(ev.data)));
  // Ce qui vient de changer dans Multica, pour l'écran qui le montre (voir direct.mjs).
  es.addEventListener("direct", (ev) => window.dispatchEvent(new CustomEvent("multica:direct", { detail: JSON.parse(ev.data) })));
  es.addEventListener("rest", () => {
    es.close();
    live = false, resting = true;
    clearTimeout(refreshTimer), (refreshTimer = setTimeout(refresh, 30_000));
  });
  es.addEventListener("stopped", () => {
    stopped = true;
    health.update();
    es.close();
    clearTimeout(refreshTimer);
    $("#error").hidden = false;
    $("#error").textContent = "Le bureau est arrêté. Relance-le sur sa machine, puis recharge la page. S’il se rallume à la demande chez toi, recharger suffit.";
  });
  es.onerror = () => {
    if (es !== stream) return;
    // Le flux est coupé : une lecture tout de suite dit si c'est le bureau qui ne répond plus.
    if (live || health.lostAt) clearTimeout(refreshTimer), (refreshTimer = setTimeout(refresh, 1000));
    live = false;
    // Sessão expirada: para de tentar (a próxima consulta mostra o login).
    if (es.readyState === EventSource.CLOSED) setTimeout(connectLive, 10_000);
  };
}
function apply(json) {
  const before = liveData;
  liveData = json;
  if (wasCut()) setTimeout(() => dispatchEvent(new Event("bureau:retour"))); // l'écran affiché relit ce qui avait échoué
  if (replay?.active) return keepLive(json);
  data = json;
  panel.recheck();
  data.schedules ??= [];
  // La lecture en cours arrive avec un pictogramme devant l'outil : l'interface n'en a pas besoin.
  for (const g of data.agents ?? []) for (const w of g.work ?? []) if (w.now) w.now = w.now.replace(/^[^\p{L}\p{N}«"'(\[]+/u, "");
  setStatuses(data.statuses);
  $("#error").hidden = true;
  health.update(data.health);
  update.seen(json.build);
  $("#multica-link").textContent = linkStatus(data);
  office.update(data);
  furnish?.sync();
  office.setSchedules(data.schedules);
  garden?.update(data.garden);
  renderCampusOptions();
  const ends = before && !before.stale ? endings(before.agents, data.agents).filter((v) => v.kind !== "stopped") : [];
  office.delights.ended(ends);
  for (const v of ends) office.visit(v);
  feed.onData(data, Boolean(before?.stale || json.stale));
  applyHashOnce();
  applyOfficeFilter();
  renderStats();
  renderSide();
  renderMain();
  panel.refresh();
  sched.refresh();
  board.sync();
  meetings.refresh();
  todo.onData();
  home?.update();
  mural.refresh();
  bar?.badge("meet", (data.meetings ?? []).length);
}
/** Pendant une journée revue, le direct continue en coulisse : seul « À toi de jouer » suit, avec ses annonces. */
function keepLive(json) {
  json.schedules ??= [];
  json.stale = true; // au retour, on n'annonce pas ce qui s'est passé entre-temps
  health.update(json.health);
  setStatuses(json.statuses);
  todo.onData();
}
// ---------- accueil sans 3D et téléphone ----------
phone = createPhone({
  app: { input: $("#app-on"), note: $("#app-note") }, push: { input: $("#push-on"), note: $("#push-note") }, detail: { row: $("#push-detail-row"), input: $("#push-detail") },
  getAuth: () => panel.auth, toast, onOpen: (hash) => openTodoAt(new URLSearchParams(hash.slice(1)).get("t") ?? "1"),
  onChange: (on) => (on !== undefined && (notices.pushed = on), home?.update()),
});
home = createHome($("#home"), {
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  onTodo: (key, how) => todo.open(key, how),
  onRetry: () => todo.reload(),
  onAgent: (id) => select(id),
  onIssue: (id) => issueDrawer.open(id),
  onRun: (r) => issueDrawer.openRun(r),
  onSearch: () => palette.open(),
  onOffice: () => setView("3d"),
  onHistory: () => setView("history"),
  onAsk: (text, done) => {
    const [first, ...rest] = text.split("\n"), short = first.length <= 200 && !rest.join("").trim();
    create({ action: "issue-create" }, { title: first.length <= 200 ? first : first.slice(0, 200).replace(/\s+\S*$/, ""), ...(short ? {} : { description: text }) }, done);
  },
  onLayout: (b) => chooseLayout(b),
  onPrepare: () => prepareIt(),
  muslim: isMuslim,
  install: () => phone.installCard(),
});
const prepare = lazy(() => import("./prepare.js"), (m) => m.createPrepare({
  getData: () => data, getAuth: () => panel.auth, login: () => panel.login(), toast,
  onDone: () => (refreshNow(), board.reload()),
}), {}, { onError });
/** « Tout afficher » ne vise aucun usage : on propose alors ce qui sert à tout le monde. */
const prepareIt = () => prepare.open(layout().front ? layout() : LAYOUTS[0]);
// ---------- disposition ----------
$("#layout").innerHTML = LAYOUTS.map((l) => `<option value="${l.id}">${l.label}</option>`).join("");
$("#layout").value = layout().id;
$("#layout").addEventListener("change", (e) => useLayout(e.target.value));
function useLayout(id) {
  const l = setLayout(id);
  $("#layout").value = l.id;
  bar.layout(), home.update();
  toast(l.front ? `Disposition « ${l.label} ». Le reste est sous « Tout voir ».` : "Toutes les pages sont affichées.");
}
function chooseLayout(b) {
  pick(b, { title: "Disposition", value: layout().id, search: false, options: LAYOUTS.map((l) => ({ value: l.id, label: l.label, note: l.about, html: icon(l.icon) })), onPick: (o) => useLayout(o.value) });
}
$("#start").innerHTML = Object.entries(STARTS).map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
$("#start").value = startMode();
$("#start").addEventListener("change", (e) => (setStartMode(e.target.value), toast("Ce choix servira à la prochaine ouverture.")));
addEventListener("load", () => setTimeout(phone.start, 1500));
if (document.readyState === "complete") setTimeout(phone.start, 1500);

syncPlaces();
const firstRead = refresh();
connectLive();


// ---------- prédios (sede, bairro, um prédio por máquina/runtime) ----------
function campusValue() {
  const c = office.campus;
  return c.mode === "sede" ? "sede" : c.mode === "bairro" ? `bairro:${c.groupBy}` : `um:${c.groupBy}:${c.key}`;
}
function renderCampusOptions() {
  const sel = $("#campus");
  const count = (fn) => data.agents.filter(fn).length;
  const machines = [...new Set(data.agents.map((a) => a.machine))].sort();
  const runtimes = [...new Set(data.agents.map((a) => `${a.machine} · ${a.provider}`))].sort();
  const html =
    `<option value="sede">Siège · tous (${data.agents.length})</option>` +
    `<option value="bairro:machine">Quartier · un bâtiment par machine</option>` +
    `<option value="bairro:runtime">Quartier · un bâtiment par outil d’IA</option>` +
    `<optgroup label="Seulement le bâtiment d’une machine">${machines.map((m) => `<option value="um:machine:${esc(m)}">${esc(m)} (${count((a) => a.machine === m)})</option>`).join("")}</optgroup>` +
    `<optgroup label="Seulement le bâtiment d’un outil d’IA">${runtimes.map((r) => `<option value="um:runtime:${esc(r)}">${esc(r.replace(/^(.*) · (.*)$/, "$2 · $1"))} (${count((a) => `${a.machine} · ${a.provider}` === r)})</option>`).join("")}</optgroup>`;
  if (sel.dataset.html !== html) {
    sel.innerHTML = html;
    sel.dataset.html = html;
  }
  if ($("#campus-go").hidden) sel.value = campusValue(); // un choix attend « Appliquer » : une lecture ne le défait pas
}
function setCampusValue(v, show = true) {
  const [mode, groupBy, ...rest] = v.split(":");
  if (mode === "sede") office.setCampus({ mode: "sede", key: null });
  else if (mode === "bairro") office.setCampus({ mode: "bairro", groupBy, key: null });
  else office.setCampus({ mode: "um", groupBy, key: rest.join(":") });
  furnish?.sync();
  if (view !== "3d" && show) setView("3d");
  if (office.mode === "facade" && mode === "um") office.setMode("interior");
  changed();
}
// Au clavier, chaque flèche change la valeur d'une liste fermée : on lit les choix, puis « Appliquer » agit une seule fois.
let arrows = false;
for (const type of ["keydown", "pointerdown"]) $("#campus").addEventListener(type, () => (arrows = type === "keydown"));
const applyCampus = () => (($("#campus-go").hidden = true), setCampusValue($("#campus").value));
$("#campus").addEventListener("change", () => (arrows ? ($("#campus-go").hidden = $("#campus").value === campusValue()) : applyCampus()));
$("#campus-go").addEventListener("click", () => (applyCampus(), $("#campus").focus({ preventScroll: true })));

// ---------- qualidade ----------
const QUALITY_HELP = {
  eco: "Le moins gourmand : image plus simple et moins souvent refaite, rue sans passants ni véhicules.",
  legere: "Sans halo des lumières ni creux assombris. L’image ralentit quand tu ne touches à rien.",
  belle: "Toute la qualité. L’image ralentit quand tu ne touches à rien, pour ménager ton PC.",
  maximale: "La plus fine et toujours fluide, mais c’est elle qui consomme le plus.",
};
const syncQuality = () => (($("#quality").value = office.quality), ($("#quality-help").textContent = QUALITY_HELP[office.quality]));
syncQuality();
$("#quality").addEventListener("change", (e) => (office.setQuality(e.target.value), syncQuality()));
$("#doze-after").innerHTML = Object.entries(DOZES).map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
$("#doze-after").value = dozeOf(kept(DOZE_KEY));
$("#doze-after").addEventListener("change", (e) => office.setDoze(e.target.value));
$("#miniature").checked = office.miniature;
$("#miniature").addEventListener("change", (e) => office.setMiniature(e.target.checked));
$("#avatar-style").value = kept("painel-avatar") === "robo" ? "robo" : "pessoa";
const avatarWas = $("#avatar-style").value;
$("#avatar-style").addEventListener("change", (e) => {
  keep("painel-avatar", e.target.value);
  $("#avatar-go").hidden = e.target.value === avatarWas;
});
$("#avatar-go").addEventListener("click", () => location.reload()); // recria os avatares no estilo escolhido

// ---------- mode muslim ----------
function syncMuslim() {
  const on = isMuslim();
  $("#muslim").checked = on;
  document.documentElement.dataset.world = on ? "islam" : "ville";
  syncBar();
  $("#muslim-wear").value = wearMode();
  $("#muslim-wear-row").hidden = $("#muslim-room").hidden = !on;
  // Les robots ne savent pas prier : ce mode montre toujours des humains.
  if (selectedId) panel.refresh();
  prayer?.setVisible(on);
  if (on) loadFrench();
  syncReminder();
  $("#avatar-style").disabled = on;
  $("#avatar-style").title = on ? "Le mode muslim montre toujours des humains" : "";
}
/** Hors du mode muslim, le rappel de l'ordinateur continue : on peut le couper d'ici. */
function syncReminder(conf = prayer?.reminder) {
  $("#remind-row").hidden = isMuslim() || !conf?.server || !conf.on;
  $("#remind").checked = Boolean(conf?.on);
  $("#remind").disabled = Boolean(conf?.locked);
  $("#remind-note").textContent = conf?.locked ? lockedNote(panel.auth) : `Notification ${conf?.minutes} minutes avant`;
}
$("#remind").addEventListener("change", () => prayer.stopReminder());
function switchMuslim(on) {
  office.setMuslim(on);
  syncMuslim();
  renderSide(); // les portraits changent de tenue
  renderMain();
  home.update();
  furnish.sync();
  toast(on ? "Mode muslim activé. Salam aleykoum !" : "Mode muslim désactivé.");
}
function showPrayerRoom() {
  if (!isMuslim()) switchMuslim(true);
  setView("3d");
  office.goTo("repos");
}
$("#muslim").addEventListener("change", (e) => switchMuslim(e.target.checked));
createColors($("#colors"));
$("#muslim-wear").addEventListener("change", (e) => {
  setWearMode(e.target.value);
  office.refreshWear();
  renderSide();
});
$("#muslim-room").addEventListener("click", showPrayerRoom);
furnish = lazy(() => import("./furnish.js"), (m) => m.createFurnish($("#furnish"), {
  office, toast: (m) => toast(m, false),
  onOpen: (on, inside, where = "tout") => {
    if (on) {
      setView("3d");
      film.close();
      photo.close();
      office.unfollow();
      if (office.walking) office.walk(false);
      if (office.place !== where) office.goTo(where); // tout l'étage, ou toute la tour, sous les yeux
    }
    syncPlaces();
    nameToggle();
    if (!on && inside) $("#places [data-furnish]")?.focus({ preventScroll: true });
  },
}), { open: false, close: nop, sync: nop }, { onError });
$("#furnish-btn").addEventListener("click", () => {
  $(".settings").open = false;
  furnish.show();
});
photo = lazy(() => import("./photo.js"), (m) => m.createPhoto($("#photo"), {
  office, toast,
  stage: $("#stage"),
  scene: $("#scene"),
  clock: $("#clock-mode"),
  onOpen: () => {
    setView("3d");
    replay.close(), film.close(), furnish.close(), todo.close();
    select(null), selectSchedule(null), issueDrawer.close();
    $(".settings").open = false;
  },
  onClose: () => syncPlaces(),
}), { ...off, sync: nop }, { onError });
const verse = createVerse({ onChange: () => office.refreshVerses() }), calendar = lazy(() => import("./calendar.js"), (m) => m.createCalendar(), {}, { onError });
garden = createGardenCard($("#garden"), { onShow: (g) => office.setGarden(g), onError: (m) => toast(m, false) });
if (liveData) garden.update(liveData.garden);
prayer = lazy(() => import("./prayer-panel.js"), (m) => m.createPrayerPanel($("#prayer"), {
  office, toast,
  onShow: () => setView("3d"),
  onPlace: () => (forecast.sync(), office.refreshVerses()),
  onVerse: () => verse.open(),
  onCalendar: () => calendar.open(),
  onReminder: (conf) => syncReminder(conf),
  getAuth: () => panel.auth,
}), { reminder: undefined, reload: nop, setVisible: only((on) => on) }, { onError });
/** Ouvre le mode muslim si besoin, puis joue une scène ou montre les heures. */
function showRite(id) {
  if (!isMuslim()) switchMuslim(true);
  if (id) prayer.show(id);
  else prayer.open();
}
syncMuslim();

// ---------- feed ao vivo ----------
const feed = createFeed($("#feed"), {
  onAgent: showAgent,
  onSchedule: (id) => selectSchedule(id),
  onUnread: (n) => bar?.badge("feed", n),
  // Un départ ne coupe aucune lecture : le compteur suffit. Un blocage se dit partout, sauf sur un ticket ouvert.
  toast: (text, ok, o) => (ok ? ["3d", "home"].includes(view) && !sheet() && !document.querySelector("dialog[open]") : !issueDrawer.isOpen) && toast(text, ok, o),
});

// ---------- cinq entrées, menu « Créer », explications ----------
const newMeeting = (list = false) => meetings.open({ list });
bar = createEntries($("#views"), $("#subnav"), {
  open: openPage,
  tools: {
    list: () => toggleSide(),
    feed: () => feed.toggle(),
    usage: () => usage.open(),
    replay: () => openReplay(),
    chat: () => chat.show(),
    meet: () => newMeeting((data?.meetings ?? []).length > 0),
  },
});
// Le geste proposé partout où il manque un agent : la fenêtre ouverte n'aurait rien pu faire sans lui.
document.addEventListener("click", (e) => {
  const first = e.target.closest?.("[data-first]")?.dataset.first;
  if (!first) return;
  for (const d of document.querySelectorAll("dialog[open]")) d.close();
  if (first === "machines") openPage("multica/machines");
  else create(MAKE.find((m) => m.id === "agent"));
});
const make = createMenu($("#new-btn"), $("#new-menu"), {
  draw: () => MAKE.map((m) => `<button type="button" data-make="${m.id}" data-tip="${m.tip}">${icon(m.icon)}<span>${m.label}${m.note ? `<small>${m.note}</small>` : ""}</span></button>`).join(""),
  onPick: (b) => create(MAKE.find((m) => m.id === b.dataset.make)),
});
function create({ id, action }, given = {}, onDone = () => {}) {
  if (id === "chat") return chat.show();
  if (id === "meet") return newMeeting();
  if (id === "schedule") return createSchedule();
  // La page affichée se relit : ce qu'on vient de créer s'y montre.
  return explore.act({ action, with: given }, { onDone: () => (onDone(), refreshNow(), board.reload(), view === "multica" && explore.show()) });
}
$("#set-multica").innerHTML = ENTRIES.find((e) => e.aside).pages.map(([p, label, ic]) => `<button type="button" data-goto="${p}" data-tip="page:${p}">${icon(ic)}<span>${label}</span>${icon("chevron-right")}</button>`).join("");
$("#set-multica").addEventListener("click", (e) => {
  const b = e.target.closest("[data-goto]");
  if (b) ($(".settings").open = false), openPage(b.dataset.goto);
});
const tips = createTips({ button: $("#ask-btn"), here: () => `page:${bar.page}` });
$("#tip-mode").innerHTML = Object.entries(TIP_MODES).map(([k, l]) => `<option value="${k}">${l}</option>`).join("");
$("#keys-open").addEventListener("click", () => (($(".settings").open = false), shortcuts.open()));
$("#tip-mode").value = tipMode();
$("#tip-mode").addEventListener("change", (e) => setTipMode(e.target.value));

// ---------- menus et panneaux ouverts par-dessus la page ----------
const shut = (sel) => () => ($(sel).hidden = true), shown = (sel) => () => !$(sel).hidden;
const PANELS = [
  { inside: "#new-menu, #new-btn", isOpen: () => make.isOpen, close: () => make.close() },
  { inside: "#lieux, #lieux-btn", isOpen: () => lieux.isOpen, close: () => lieux.close() },
  { inside: ".settings", isOpen: () => $(".settings").open, close: () => ($(".settings").open = false), button: ".settings > summary" },
  { inside: "#feed, #feed-btn", isOpen: shown("#feed"), close: shut("#feed"), button: "#feed-btn" },
];
const todoPanel = { inside: "#todo, #todo-btn, #issue-detail, .tk-pop", isOpen: () => todo.isOpen, close: () => todo.close() }; // un ticket ouvert depuis la liste y ramène
createDismiss([todoPanel, ...PANELS]);
// Échap ferme d'abord le panneau du dessus, avant tout ce qui est dessous (une fiche a ses propres touches).
addEventListener("keydown", (e) => {
  const top = e.key === "Escape" && !document.querySelector("dialog[open]") && !pickOpen() && PANELS.find((p) => p.isOpen());
  if (!top) return;
  e.preventDefault(), e.stopImmediatePropagation();
  top.close();
  if (top.button) $(top.button)?.focus({ preventScroll: true });
}, true);

// ---------- busca rápida ----------
/** Chaque ligne des réglages, avec les mots de l'écran : la choisir l'ouvre et lui donne la main. */
const settingsFound = () => [
  ...[...document.querySelectorAll(".settings-pop .set-row:not([hidden])")].map((row) => ({ type: "Réglage", icon: "settings", fun: true, label: row.querySelector("span").firstChild.textContent, sub: row.querySelector("small:not([id])")?.textContent, words: `réglages ${row.closest(".set-more")?.querySelector("summary").textContent ?? ""}`, run: () => {
    $(".settings").open = true;
    if (row.closest(".set-more")) row.closest(".set-more").open = true;
    row.scrollIntoView({ block: "center" }), row.querySelector("input, select").focus({ preventScroll: true });
  } })),
  { icon: "settings", label: "Réglages", words: "préférences options", run: () => (($(".settings").open = true), $(".settings > summary").focus()) },
  ...($("#auth").hidden ? [] : [{ icon: panel.auth.auth ? "lock-open" : "lock", label: panel.auth.auth ? "Déconnexion" : "Connexion", words: "mot de passe quitter", run: () => $("#auth").click() }]),
];
const palette = createPalette({
  getData: () => data,
  getBuildings: () => {
    if (!data) return [];
    const machines = [...new Set(data.agents.map((a) => a.machine))];
    return [
      { key: "sede", name: "Siège · tous" },
      { key: "bairro:machine", name: "Quartier par machine" },
      { key: "bairro:runtime", name: "Quartier par outil d’IA" },
      ...machines.map((m) => ({ key: `um:machine:${m}`, name: `Bâtiment de ${m}` })),
    ];
  },
  onAgent: (id) => (uncover(), showAgent(id)),
  onSchedule: (id) => {
    uncover(), selectSchedule(id);
    if (view === "3d") office.focusSchedule(id);
  },
  onBuilding: (k) => setCampusValue(k),
  onOpen: (kind, id) => (kind === "issue" ? issueDrawer.open(id) : setView("multica", `${kind === "doc" ? "documents" : "projets"}/${id}`)),
  search: (q) => api(`/api/find?q=${encodeURIComponent(q)}`),
  names: (list) => api(`/api/find/names?${["issue", "doc", "project"].map((k) => `${k}s=${list.filter((x) => x.kind === k).map((x) => x.id).join(",")}`).join("&")}`),
  canSearch: () => canSee(panel.auth),
  canLogin: () => !notReady(panel.auth),
  login: () => panel.login(),
  getMore: () => {
    const all = explore.commands((place) => setView("multica", place)), seen = new Set(MAKE.map((m) => m.label));
    return Array.isArray(all) ? all.filter((x) => !seen.has(x.label)) : all; // déjà dans « Créer »
  },
  getLast: () => (data?.agents ?? []).map((a) => ({ type: "Discuter", icon: "message-circle", label: `Discuter avec ${a.name}`, run: () => chat.show(a.id) })),
  actions: () => [
    ...commands({ make: create, open: openPage, tool: (id) => (id === "list" ? (TOOLS.list.on.includes(view) || setView("2d"), setSidebar(true)) : bar.use(id)) }),
    { icon: "hand", label: "À toi de jouer : ce qui attend ta réponse", run: () => (uncover(), todo.open()) },
    { icon: "clipboard-list", label: "Tableau du bureau : objectifs, blocages, tickets en cours", run: () => mural.open() },
    { icon: "clipboard-list", label: "Préparer mon Multica : actions rapides, tâches et étapes prêtes", run: () => prepareIt() },
    { icon: "layout-grid", label: "Changer de disposition : essentiel, développement, marketing, réseaux sociaux, serveurs", run: () => (setView("home"), chooseLayout($("[data-hm=layout]"))) },
    { icon: "palette", label: "Couleurs de l’interface : clair, sépia, sombre", run: () => (($(".settings").open = true), $("#colors").focus()) },
    { icon: "building-2", label: "Voir tout le bureau", run: () => goPlace("tout") },
    { icon: "armchair", label: "Aménager le bureau : sol, séparations, place des pièces", run: () => furnish.show("interieur") },
    { fun: true, icon: "building-2", label: "Changer la façade : styles de bâtiment", run: () => furnish.show("facade") },
    { fun: true, icon: "type", label: "Personnaliser l’enseigne : texte, logo, couleurs", run: () => furnish.show("facade") },
    { icon: "camera", label: "Prendre une photo ou une vidéo du bureau", run: () => photo.open() },
    { fun: true, icon: "landmark", label: "Voir la façade", run: () => goPlace("facade") },
    { icon: "footprints", label: "Visiter à pied", run: () => (setView("3d"), office.walk(true)) },
    { icon: "user", label: "Mon personnage : prénom, silhouette, cheveux, tenue", run: () => mePanel.open() },
    { icon: "moon-star", label: "Activer ou désactiver le mode muslim", run: () => switchMuslim(!isMuslim()) },
    { icon: "mosque", label: "Voir la salle de prière (mode muslim)", run: showPrayerRoom },
    { icon: "clock", label: "Heures de prière et date hégirienne", run: () => showRite() },
    { fun: true, icon: "party-popper", label: "Voir la fête des grandes étapes", run: () => showScene(() => office.delights.celebrate(), "Pas maintenant : c’est l’heure de la prière, ou une fête est déjà en cours.") },
    { icon: "calendar-days", label: "Calendrier hégirien : fêtes et jours de jeûne", run: () => calendar.open() },
    { icon: "book-open", label: "Verset du jour", run: () => verse.open() },
    { fun: true, icon: "mosque", label: "Voir une prière tout de suite", run: () => showRite("priere") },
    { fun: true, icon: "users", label: "Voir la prière du vendredi", run: () => showRite("vendredi") },
    { fun: true, icon: "sunset", label: "Voir la rupture du jeûne", run: () => showRite("iftar") },
    { fun: true, icon: "star", label: "Voir le matin de l’Aïd", run: () => showRite("aid") },
    { fun: true, icon: "gift", label: "Voir la surprise du jour", run: in3d(() => (setView("3d"), office.delights.surprise() || toast("Pas maintenant : une surprise est déjà en route, ou c’est l’heure de la prière.", false))) },
    { fun: true, icon: "package", label: "Voir une livraison : un colis part de l’accueil", run: () => showScene(() => office.delights.deliver(), "Personne n’a de colis pour l’instant : il en arrive un à chaque nouveau travail.") },
    { fun: true, icon: "cat", label: "Appeler le chat : il vient dormir sur un bureau", run: () => showScene(() => office.delights.nap(), "Le chat est occupé, ou personne ne travaille pour l’instant.") },
    { fun: true, icon: "cat", label: "Les chats : leur donner un nom, les caresser", run: chooseCat },
    { icon: "volume-2", label: "Activer ou couper les sons du bureau", run: () => (sounds.set(!soundsOn()), syncSounds(), toast(soundsOn() ? "Sons du bureau activés." : "Sons du bureau coupés.")) },
    { fun: true, icon: "bed-double", label: "Voir le dortoir des tâches planifiées", run: () => goPlace("dortoir") },
    { fun: true, icon: "moon-star", label: "Voir de nuit", run: () => (($("#clock-mode").value = "21"), $("#clock-mode").dispatchEvent(new Event("change"))) },
    { fun: true, icon: "sun", label: "Heure réelle", run: () => (($("#clock-mode").value = "live"), $("#clock-mode").dispatchEvent(new Event("change"))) },
    { icon: "circle-question-mark", label: "Explique-moi : touche un élément pour lire son rôle", words: "aide", run: () => tips.ask(true) },
    { icon: "type", label: "Raccourcis du clavier", words: "aide touches", run: () => shortcuts.open() },
    ...settingsFound(),
  ],
});
/** Les menus de Multica s'ajoutent à la recherche dès que leur liste est arrivée. */
let menus = null;
const readMenus = () => (menus ??= explore.load().then((read) => (read ? palette.refresh() : (menus = null)))); // un raté se retente à l'ouverture suivante
const openPalette = () => (palette.open(), readMenus());
$("#palette-btn").addEventListener("click", openPalette);

// ---------- arquivar todas as falhas (Agenda) ----------
document.addEventListener("click", (e) => {
  if (!e.target.closest("[data-ack-all]")) return;
  if (!panel.auth.auth) return panel.login();
  const fails = data.schedules.filter((s) => s.lastRun?.status === "failed" && !s.lastRun.acked);
  if (!fails.length) return toast("Aucun échec en attente.");
  // Rien ne change dans Multica, et cela se défait : pas de question, un « Annuler » dans le message.
  const set = async (ack) => {
    await api("/api/acks", { ids: fails.map((s) => s.lastRun.id), ack });
    refreshNow();
  };
  const bad = (err) => (toast(err.message, false), refreshNow());
  set(true).then(() => createUndo({ toast }).offer(fails.length > 1 ? `${fails.length} échecs archivés.` : "Échec archivé.", () => set(false).then(() => toast("Action annulée."), bad)), bad);
});

// ---------- atalhos ----------
document.addEventListener("keydown", (e) => {
  // Une case ou un curseur n’est pas un champ de texte : les raccourcis restent actifs.
  const at = document.activeElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(at?.tagName ?? "") && !["range", "checkbox", "radio"].includes(at.type);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    return void openPalette();
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase();
  if (k === "/") {
    e.preventDefault();
    if (view === "board") return board.search();
    furnish.close();
    if (document.body.classList.contains("no-side")) setSidebar(true, false);
    return $("#search").focus();
  }
  if (k === "escape") {
    if (chat.open) return chat.close();
    if (view === "board" && !selectedId && board.escape()) return;
    if (photo.active) return photo.close();
    if (furnish.open && !selectedId) return furnish.close();
    if (office.following) return office.unfollow();
    if (replay.active && !selectedId) return replay.close();
    if (film.active && !selectedId) return film.close();
    if (office.walking && !selectedId) return office.walk(false);
    return select(null), selectSchedule(null), todo.close();
  }
  if (k === "v" && view === "3d") return office.walk(!office.walking);
  if (k === "y" && office.walking) return office.setBehind(!office.behind);
  const entry = ENTRIES.filter((x) => !x.aside)[digitOf(e) - 1];
  if (entry) return bar.go(entry.id);
  if (k === "n") return e.preventDefault(), $("#new-btn").focus(), make.open();
  if (k === "k") return setView("board");
  if (["m", "b"].includes(k)) {
    setView("3d");
    return office.setMode({ m: "facade", b: "interior" }[k]);
  }
  if (k === "c") return photo.toggle();
  if (k === " " && photo.active && (at?.type === "range" || !["BUTTON", "INPUT", "SELECT"].includes(at?.tagName))) return e.preventDefault(), photo.photo();
  if (k === "p") return furnish.toggle();
  if (k === "f") return feed.toggle();
  if (k === "t") return todo.toggle();
  if (k === "r") return replay.active ? replay.close() : openReplay();
  if (k === " " && replay.active && at?.tagName !== "BUTTON" && !["checkbox", "radio"].includes(at?.type)) return e.preventDefault(), replay.toggle();
  if (k === "z") return [...document.querySelectorAll(".toast [aria-keyshortcuts]")].at(-1)?.click(); // « Annuler », tant que son message est là
  if (k === "?") return shortcuts.open();
});

/** Depuis une notification : #t=1 ouvre la liste, #t=<point> ouvre ce point, prêt à répondre. */
function openTodoAt(t) {
  todo.open(t === "1" ? null : t);
}

// ---------- l'adresse de la page (voir address.js) ----------
const known = (v) => ["3d", "home", "2d", "agenda", "history", "multica", "board"].includes(v);
/** Ouvre ce que dit une adresse. all : ce qu'elle ne dit pas se referme (« Retour », adresse collée dans l'onglet). */
function goTo(h, { all, foreign }) {
  if (!data) return;
  const wait = [], keep = (now) => (all ? null : now);
  // Le bâtiment est un réglage : « Retour » ne reconstruit pas la scène, un lien reçu si.
  if (foreign && h.building && h.building !== campusValue()) setCampusValue(h.building, false);
  const v = known(h.view) ? h.view : h.building ? "3d" : keep(view) ?? base;
  if (v !== view || (v === "multica" && h.place && h.place !== openPlace())) wait.push(setView(v, h.place));
  const agent = data.agents.find((a) => a.id === h.agent)?.id ?? (panel.dirty ? selectedId : keep(selectedId)), task = data.schedules.find((s) => s.id === h.sched)?.id ?? (sched.dirty ? schedId : keep(schedId));
  if (all && ((panel.dirty && !h.agent) || (sched.dirty && !h.sched))) sayKept();
  if (agent !== selectedId) select(agent);
  if (!agent && task !== schedId) selectSchedule(task);
  if (view === "3d" && ((agent && h.agent) || (task && h.sched))) {
    if (agent) office.setMode("interior");
    setTimeout(() => view === "3d" && (agent ? agent === selectedId && office.focus(agent) : task === schedId && office.focusSchedule(task)), 600); // la vue s'installe d'abord
  }
  if (foreign && h.agent && !data.agents.some((a) => a.id === h.agent)) toast("Ce lien mène à un agent qui n’est plus dans le bureau.", false);
  else if (foreign && h.sched && !data.schedules.some((s) => s.id === h.sched)) toast("Ce lien mène à une tâche planifiée qui n’existe plus.", false);
  if (h.todo) openTodoAt(h.todo);
  if (h.ticket) h.ticket !== openTicket() && wait.push(foreign && issueDrawer.isOpen ? issueDrawer.follow(h.ticket) : issueDrawer.open(h.ticket));
  else if (!h.ticket && all) issueDrawer.close();
  return Promise.all(wait);
}
let hashApplied = false;
/** À la première lecture : les agents et les tâches sont connus, l'adresse d'ouverture peut s'ouvrir. */
function applyHashOnce() {
  if (hashApplied) return;
  hashApplied = true;
  startAddress({
    base,
    state: () => ({ view, agent: selectedId, sched: schedId, building: office.campus.mode !== "sede" ? campusValue() : null }),
    title: (name) => {
      const page = pageOf(view, openPlace()), label = entryOf(page)?.pages.find(([p]) => p === page)?.[1];
      return [selectedId ? nameOf(selectedId) : data.schedules.find((s) => s.id === schedId)?.title, name, label];
    },
    go: goTo, onPlace: leaveSheets, onStep: () => backGesture?.sync(),
  });
}


// Passer sur un agent dans la liste le met en avant dans le bureau.
$("#agent-list").addEventListener("mouseover", (e) => {
  const li = e.target.closest(".agent");
  office.highlight(li?.dataset.id ?? null);
});
$("#agent-list").addEventListener("mouseleave", () => office.highlight(null));

// ---------- menu ao clicar numa mesa, cadeira ou espaço ----------
const spotMenu = document.createElement("div");
spotMenu.className = "spot-menu";
spotMenu.hidden = true;
document.body.appendChild(spotMenu);
const STATE_TXT = { working: "au travail", idle: "disponible", blocked: "bloqué", offline: "hors ligne" };

function openSpotMenu({ agentId, x, y }) {
  if (!data) return;
  const owner = agentId ? data.agents.find((a) => a.id === agentId) : null;
  const opts = data.agents
    .slice()
    .sort((a, b) => (a.state === "offline") - (b.state === "offline") || a.name.localeCompare(b.name))
    .map((a) => `<option value="${a.id}" ${a.id === agentId ? "selected" : ""}>${esc(a.name)} · ${esc(a.machine)}${a.state === "offline" ? " (hors ligne)" : ""}</option>`)
    .join("");
  spotMenu.innerHTML = `
    <button type="button" class="sm-close icon-btn" aria-label="Fermer">${icon("x")}</button>
    ${owner
      ? `<div class="sm-title">${face(owner)}<b>${esc(owner.name)}</b></div>
         <div class="sm-sub">${esc(owner.machine)} · ${esc(owner.provider)} · ${STATE_TXT[owner.state]}</div>
         <div class="sm-actions">
           <button type="button" class="primary" data-sm="new" data-id="${owner.id}" title="Écris un ticket pour lui : il s’y met dès l’envoi.">${icon("plus")} Nouveau ticket</button>
           <button type="button" data-sm="chat" data-id="${owner.id}" title="Pose-lui une question, sans créer de ticket.">${icon("message-circle")} Discuter</button>
           <button type="button" data-sm="activity" data-id="${owner.id}" title="Ouvre sa fiche, avec ses dernières exécutions.">${icon("history")} Activité</button>
         </div>
         <div class="sm-sep">ou lancer un autre agent ici</div>`
      : `<div class="sm-title"><b>Lancer un agent</b></div><div class="sm-sub">Choisis qui va travailler et sur quoi.</div>`}
    <select class="sm-pick" aria-label="Agent">${opts}</select>
    <div class="sm-actions">
      <button type="button" class="primary" data-sm="new" title="Écris un ticket pour l’agent choisi : il s’y met dès l’envoi.">${icon("plus")} Nouveau ticket</button>
      <button type="button" data-sm="chat" title="Pose une question à l’agent choisi, sans créer de ticket.">${icon("message-circle")} Discuter</button>
      <button type="button" data-sm="activity" title="Ouvre la fiche de l’agent choisi.">${icon("user")} Voir l’agent</button>
    </div>`;
  spotMenu.hidden = false;
  const r = spotMenu.getBoundingClientRect();
  spotMenu.style.left = `${Math.min(x + 8, innerWidth - r.width - 10)}px`;
  spotMenu.style.top = `${Math.min(y + 8, innerHeight - r.height - 10)}px`;
}

spotMenu.addEventListener("click", (e) => {
  if (e.target.closest(".sm-close")) return (spotMenu.hidden = true);
  const b = e.target.closest("[data-sm]");
  if (!b) return;
  const id = b.dataset.id ?? spotMenu.querySelector(".sm-pick").value;
  spotMenu.hidden = true;
  if (b.dataset.sm === "chat") return chat.show(id);
  setSide("agents");
  select(id, true);
  if (b.dataset.sm !== "activity") {
    if (!canSee(panel.auth)) return panel.login();
    panel.showTab(id, b.dataset.sm);
  }
});
document.addEventListener("keydown", (e) => e.key === "Escape" && (spotMenu.hidden = true));
document.addEventListener("pointerdown", (e) => {
  if (!spotMenu.hidden && !spotMenu.contains(e.target) && e.target.tagName !== "CANVAS") spotMenu.hidden = true;
});

// ---------- le reste du code, une fois la page au calme ----------
later(() => import("./agent-extra.js"));
if (!navigator.connection?.saveData) setTimeout(async () => {
  await preload();
  readMenus();
  await prayer.sync(); // hors du mode muslim, le rappel de prière se coupe depuis les réglages
  prayer.reload();
}, 2500);
// Le geste « Retour » d'un téléphone, du plus haut au plus bas. held : c'est dans l'adresse, l'historique sait y revenir.
const LAYERS = [
  ...PANELS,
  { isOpen: shown("#chat"), close: () => chat.close() },
  { isOpen: shown("#issue-detail"), close: () => issueDrawer.close(), held: () => openTicket() },
  todoPanel,
  { isOpen: shown("#photo"), close: () => photo.close() },
  { isOpen: shown("#furnish"), close: () => furnish.close() },
  { isOpen: shown("#replay"), close: () => replay.close() },
  { isOpen: shown("#film"), close: () => film.close() },
  { isOpen: shown("#detail"), close: () => select(null), held: () => true },
  { isOpen: shown("#sched-detail"), close: () => selectSchedule(null), held: () => schedId },
], topLayer = () => LAYERS.find((l) => l.isOpen());
const backGesture = createBack({
  watch: [document.body, $(".settings"), ...["#new-menu", "#lieux", "#feed", "#chat", "#issue-detail", "#todo", "#photo", "#furnish", "#replay", "#film", "#detail", "#sched-detail"].map($)],
  depth: () => (topLayer() ? !(canBack() && topLayer().held?.()) : startsLight() && view !== "home" && !canBack()),
  back: () => (topLayer() ? topLayer().close() : (instead(), setView("home"))),
});

// Tout est prêt : l'écran d'ouverture peut s'afficher.
// Ces modes lisent la scène dès leur ouverture : ils la font venir d'abord.
for (const [o, names] of [[photo, ["open", "toggle"]], [furnish, ["show", "toggle"]], [replay, ["open"]], [film, ["open"]]]) for (const k of names) o[k] = in3d(o[k].bind(o));
if (view === "3d") document.body.dataset.view = "3d", bar.sync("3d"), syncPad(), firstHelp();
// Construire la scène occupe la machine un moment : la liste s'affiche d'abord, si Multica répond vite.
if (view === "3d") Promise.race([firstRead, new Promise((r) => setTimeout(r, 400))]).then(() => requestAnimationFrame(() => setTimeout(() => view === "3d" && office.setPaused(false))));
if (view === "home") setView("home");
document.documentElement.dataset.ready = "oui"; // voir le petit script à la fin d'index.html
if ($("#error").dataset.start) $("#error").hidden = true, delete $("#error").dataset.start;
