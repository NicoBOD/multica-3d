// Escritório de Agentes — cabeçalho, barra lateral (agentes e agendadas),
// visões (escritório 3D, lista, agenda) e painéis de detalhe.
import { fillIcons, icon } from "./icons.js";
import { face } from "./faces.js";
import { isMuslim, setWearMode, wearMode } from "./muslim.js";
import { createAgentPanel } from "./agent-panel.js";
import { createOffice } from "./office3d.js";
import { createScheduleDrawer, renderAgenda, renderScheduleList } from "./schedules.js";
import { api } from "./agent-panel.js";
import { createFeed, createPalette, readHash, writeHash } from "./extras.js";
import { createMeetings } from "./meetings.js";
import { createHistory } from "./history.js";
import { createIssueDrawer } from "./manage.js";
import { createExplore } from "./explore.js";
import { canSee, guard } from "./readonly.js";
import { activeWork, workAttrs, workIcon, workSummary, workTitle } from "./work.js";
import { LOCALE, TZ } from "./locale.js";
import { createPrayerPanel } from "./prayer-panel.js";
import { setStatuses } from "./statuses.js";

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

let data = null;
let selectedId = null;
let side = "agents";
let filter = "all";
let schedFilter = "all";
let query = "";
let view = "3d";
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
  const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

function toast(msg, ok = true) {
  const t = document.createElement("div");
  t.className = `toast ${ok ? "" : "bad"}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}

const office = createOffice($("#scene"), {
  onSelect: (id) => select(id, true),
  onWork: (w) => openWork(w),
  onSelectSchedule: (id) => selectSchedule(id),
  onBoard: () => setView("agenda"),
  onConf: () => meetings.open({ list: (data?.meetings ?? []).length > 0 }),
  onSpot: (info) => openSpotMenu(info),
  onPlace: () => syncPlaces(),
  onRite: (s) => prayer?.onRite(s),
});
let unified = false;
let prayer = null; // heures de prière (mode muslim), créé plus bas

// ---------- relógio do Rio e hora da cena ----------
function tickClock() {
  const h = office.hour;
  const now = new Date().toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  $("#clock-mode").options[0].textContent = `En direct (${now})`;
}
$("#clock-mode").addEventListener("change", (e) => {
  office.setHour(e.target.value === "live" ? null : Number(e.target.value));
  tickClock();
});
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

// ---------- lieux et déplacements ----------
/** Barre des lieux : un clic et on y est. Se met à jour quand le bureau ou le mode change. */
function syncPlaces() {
  if (typeof office === "undefined") return; // premier rendu, avant la fin de createOffice
  const list = office.places(), el = $("#places");
  const html = [false, true]
    .map((out) => list.filter((p) => Boolean(p.outside) === out).map((p) => `<button type="button" data-place="${p.id}">${icon(p.icon)}<span>${esc(p.label)}</span></button>`).join(""))
    .filter(Boolean)
    .join('<span class="sep"></span>');
  if (el.dataset.html !== html) {
    el.innerHTML = html;
    el.dataset.html = html;
  }
  for (const b of el.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.place === office.place));
  $("#nav-pad").classList.toggle("walking", office.walking);
  const w = $("#walk-btn");
  w.setAttribute("aria-pressed", String(office.walking));
  w.querySelector("span").textContent = office.walking ? "Quitter la visite" : "Visiter à pied";
  $("#nav-help").dataset.mode = office.walking ? "walk" : "orbit";
}
function goPlace(id) {
  setView("3d");
  office.goTo(id);
}
$("#places").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-place]");
  if (b) office.goTo(b.dataset.place);
});
$("#walk-btn").addEventListener("click", () => office.walk(!office.walking));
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
  if (!on) localStorage.setItem("painel-aide-3d", "vue");
}
$("#nav-help-btn").addEventListener("click", () => toggleHelp());
$("#nav-help").addEventListener("click", (e) => e.target.closest("button") && toggleHelp(false));
if (localStorage.getItem("painel-aide-3d") !== "vue") toggleHelp(true);

// La liste des agents se replie pour laisser toute la place au bureau.
const narrow = window.matchMedia("(max-width: 820px)");
function setSidebar(open, remember = true) {
  document.body.classList.toggle("no-side", !open);
  $("#side-toggle").setAttribute("aria-expanded", String(open));
  $("#side-toggle").title = open ? "Masquer la liste des agents" : "Afficher la liste des agents";
  if (remember) localStorage.setItem("painel-liste", open ? "1" : "0");
}
$("#side-toggle").addEventListener("click", () => setSidebar(document.body.classList.contains("no-side")));
// Sur une fenêtre étroite, la liste recouvre le bureau : elle commence repliée.
const autoSidebar = () => setSidebar(!narrow.matches && localStorage.getItem("painel-liste") !== "0", false);
narrow.addEventListener("change", autoSidebar);
autoSidebar();

// Os filtros da barra lateral valem também para o escritório 3D.
let filterTimer = null;
function applyOfficeFilter() {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(() => {
    if (!data) return;
    const narrowed = filter !== "all" || query;
    office.setFilter(narrowed ? new Set(data.agents.filter(visible).map((a) => a.id)) : null, unified);
  }, 250);
}

// ---------- visões ----------
function setView(v, place) {
  view = v;
  document.body.dataset.view = v;
  for (const b of document.querySelectorAll("#views button")) b.setAttribute("aria-pressed", String(b.dataset.view === v));
  $("#scene").hidden = v !== "3d";
  office.setPaused(v !== "3d");
  $("#places").hidden = $("#nav-pad").hidden = v !== "3d";
  $("#prayer").classList.toggle("off", v !== "3d");
  $("#grid2d").hidden = v !== "2d";
  $("#agenda").hidden = v !== "agenda";
  $("#history").hidden = v !== "history";
  $("#multica").hidden = v !== "multica";
  if (v === "multica") explore.show(place);
  if (v === "history") historyView.load();
  if (v === "agenda" && side !== "schedules") setSide("schedules");
  syncPlaces();
  renderMain();
}
$("#views").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-view]");
  if (b) setView(b.dataset.view);
});

function setSide(s) {
  side = s;
  for (const b of document.querySelectorAll(".side-tabs button")) b.setAttribute("aria-selected", String(b.dataset.side === s));
  $("#agent-list").hidden = s !== "agents";
  $("#schedule-list").hidden = s !== "schedules";
  $("#search").placeholder = s === "agents" ? "Chercher un agent ou un ticket…" : "Chercher une tâche ou un agent…";
  renderSide();
}
document.querySelector(".side-tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-side]");
  if (b) setSide(b.dataset.side);
});

// ---------- barra lateral ----------
function visible(a) {
  if (filter !== "all" && a.state !== filter) return false;
  if (!query) return true;
  const hay = [a.name, a.machine, a.provider, a.squad, taskLabel(a), ...a.blocked.map((b) => b.identifier)].join(" ").toLowerCase();
  return hay.includes(query);
}

function renderStats() {
  $("#count-agents").textContent = data.agents.length;
  $("#count-schedules").textContent = data.schedules?.length ?? 0;
  const worked = data.agents.filter((a) => a.today?.runs);
  const runs = worked.reduce((t, a) => t + a.today.runs, 0);
  $("#today").textContent = worked.length ? `Aujourd’hui : ${runs} exécution${runs > 1 ? "s" : ""} par ${worked.length} agent${worked.length > 1 ? "s" : ""}` : "Rien d’exécuté aujourd’hui";
  $("#updated").textContent = `Mis à jour à ${new Date(data.updatedAt).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}`;
}

function renderFilters() {
  const agents = side === "agents";
  const cur = agents ? filter : schedFilter;
  const cnt = (k) =>
    agents
      ? k === "all" ? data.agents.length : data.agents.filter((a) => a.state === k).length
      : k === "all" ? data.schedules.length : data.schedules.filter((s) => s.status === k).length;
  const opts = agents ? [["all", "Tous"], ...Object.entries(STATES).map(([k, v]) => [k, v.label])] : SCHED_FILTERS;
  $("#filters").innerHTML =
    `<div class="segmented">${opts
      .map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${cur === k}" title="${l}" aria-label="${l} : ${cnt(k)}">${agents && k !== "all" ? `<i class="dot ${k}"></i>` : l} ${cnt(k)}</button>`)
      .join("")}</div>` +
    (agents
      ? `<label class="check-line" title="Réunit les agents filtrés dans un seul open space"><input type="checkbox" data-unified ${unified ? "checked" : ""} /> Tous les agents dans un même open space</label>`
      : `<button type="button" class="primary wide" data-new-sched>${icon("plus")} Nouvelle tâche planifiée</button>`);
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
    <span class="name"><b>${esc(a.name)}</b>${sub}</span>
    ${t?.runs ? `<span class="today-chip ${t.failed ? "bad" : ""}" title="Aujourd’hui : ${t.runs} exécution${t.runs > 1 ? "s" : ""}, ${t.failed} en échec">${t.runs}</span>` : ""}</li>`;
}

function renderSide() {
  if (!data) return;
  renderFilters();
  if (side === "schedules") {
    renderScheduleList($("#schedule-list"), { data, query, filter: schedFilter, selectedId: sched.id });
    return;
  }
  // Par état, ceux qui travaillent en premier : c'est ce qu'on vient voir.
  const groups = Object.entries(STATES)
    .map(([k, v]) => ({ k, label: v.group, agents: data.agents.filter((a) => a.state === k && visible(a)) }))
    .filter((g) => g.agents.length);
  $("#agent-list").innerHTML = groups.length
    ? groups.map((g) => `<li class="group"><i class="dot ${g.k}"></i>${g.label}<span class="count">${g.agents.length}</span></li>${g.agents.map(agentRow).join("")}`).join("")
    : `<li class="empty">Aucun agent trouvé.</li>`;
}

function renderMain() {
  if (!data) return;
  if (view === "2d") {
    const groups = data.machines
      .map((m) => ({ m, agents: data.agents.filter((a) => a.machine === m.name && visible(a)) }))
      .filter((g) => g.agents.length);
    const row = (a) => `<tr class="${a.id === selectedId ? "selected" : ""}" data-id="${a.id}">
        <td><span class="who">${face(a)}<b>${esc(a.name)}</b></span></td>
        <td><span class="state"><i class="dot ${a.state}"></i>${STATES[a.state].label}</span></td>
        <td>${esc(taskLabel(a) || "—")}</td>
        <td>${esc(a.squad ?? "—")}${a.leader ? " (chef)" : ""}</td>
        <td class="num">${a.today?.runs ?? 0}</td></tr>`;
    $("#grid2d").innerHTML = `<table class="list"><thead><tr><th>Agent</th><th>État</th><th>Travail en cours</th><th>Équipe</th><th class="num">Aujourd’hui</th></tr></thead>${groups
      .map(({ m, agents }) => `<tbody><tr class="machine"><th colspan="5"><i class="dot ${m.online ? "working" : "offline"}"></i>${esc(m.name)} <small>${agents.length} agent${agents.length > 1 ? "s" : ""}${m.online ? "" : ", machine éteinte"}</small></th></tr>${agents.map(row).join("")}</tbody>`)
      .join("")}</table>`;
  } else if (view === "agenda") {
    renderAgenda($("#agenda"), { data, selectedId: sched.id });
  }
}

// ---------- painéis ----------
const panel = createAgentPanel($("#detail"), {
  getAgent: (id) => data?.agents.find((a) => a.id === id),
  onClose: () => select(null),
  onAuthChange: (auth) => {
    const b = $("#auth");
    b.hidden = !auth.enabled;
    b.innerHTML = `${icon(auth.auth ? "lock-open" : "lock")} ${auth.auth ? "Déconnexion" : "Connexion"}`;
    sched?.authChanged();
    if (view === "history") historyView?.load();
    explore.authChanged();
  },
  onChanged: (_id, info) => {
    if (info?.archived) select(null);
    refreshNow();
  },
  onMeet: (id, pair) => meetings.open({ agents: [id], pair }),
  onWear: () => (office.refreshWear(), renderSide()),
});

// Reuniões de agentes (e conversa entre dois agentes).
const meetings = createMeetings({
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  toast,
  onChanged: () => refreshNow(),
  onAgent: (id) => {
    setSide("agents");
    if (view !== "3d") setView("3d");
    select(id, true);
  },
});
// Histórico: execuções, agendadas que rodaram e issues por ordem de atividade.
const historyView = createHistory($("#history"), {
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  toast,
  onAgent: (id) => {
    setSide("agents");
    setView("3d");
    select(id, true);
  },
  onSchedule: (id) => selectSchedule(id),
  onIssue: (id) => issueDrawer.open(id),
  onRun: (r) => issueDrawer.openRun(r),
});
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

// Painel de gestão de issue/execução (abre por cima de qualquer visão).
const issueDrawer = createIssueDrawer($("#issue-detail"), {
  getData: () => data,
  getAuth: () => panel.auth,
  toast,
  onAgent: (id) => {
    issueDrawer.close();
    setSide("agents");
    setView("3d");
    select(id, true);
  },
  onChanged: () => refreshNow(),
});
// Tema do cenário (⚙️): premium (padrão), orla clássica ou minimalista.
$("#theme").value = office.theme;
$("#theme").onchange = (e) => {
  office.setTheme(e.target.value);
  toast(`Décor : ${e.target.selectedOptions[0].textContent}`);
};
$("#meet-btn").onclick = () => meetings.open({ list: (data?.meetings ?? []).length > 0 });

const sched = createScheduleDrawer($("#sched-detail"), {
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  onClose: () => selectSchedule(null),
  onAgent: (id) => {
    selectSchedule(null);
    setSide("agents");
    if (view === "agenda") setView("3d");
    select(id, true);
  },
  toast,
  onChanged: () => refreshNow(),
});

function createSchedule() {
  if (!panel.auth.auth) return panel.login();
  selectedId = null;
  office.setSelected(null);
  panel.show(null);
  sched.create();
}

// ---------- menus « Multica » ----------
const explore = createExplore($("#multica"), {
  getData: () => data,
  getAuth: () => panel.auth,
  login: () => panel.login(),
  toast,
  onAgent: (id) => select(id),
  onSchedule: (id) => selectSchedule(id),
  onIssue: (id, tab) => issueDrawer.open(id, tab),
  onRun: (r) => issueDrawer.openRun(r),
  onNewSchedule: () => createSchedule(),
  onChanged: () => refreshNow(),
});
guard($("#agenda"), () => panel.auth);
guard($("#filters"), () => panel.auth, { note: false });
panel.init();

$("#auth").addEventListener("click", async () => {
  const me = await fetch("/api/me").then((r) => r.json());
  if (me.auth) {
    if (!confirm("Se déconnecter du panneau ?")) return;
    await panel.logout();
    location.reload();
  } else panel.login();
});

function select(id, fly = false) {
  selectedId = id;
  writeHash({ agent: id, building: office.campus.mode !== "sede" ? campusValue() : null, view });
  if (id) selectSchedule(null);
  office.setSelected(id);
  panel.show(id);
  renderSide();
  if (view === "2d") renderMain();
  if (id && fly && view === "3d") {
    office.focus(id);
  }
}

function selectSchedule(id) {
  writeHash({ sched: id, view });
  if (id) {
    selectedId = null;
    office.setSelected(null);
    panel.show(null);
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
  const row = e.target.closest(".arow[data-sched]");
  if (row) selectSchedule(row.dataset.sched);
});
$("#grid2d").addEventListener("click", (e) => {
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
  if (view === "2d") renderMain();
});
$("#filters").addEventListener("change", (e) => {
  if (!e.target.matches("[data-unified]")) return;
  unified = e.target.checked;
  applyOfficeFilter();
  if (view === "3d" && office.mode !== "interior") office.setMode("interior");
});
$("#search").addEventListener("input", (e) => {
  query = e.target.value.trim().toLowerCase();
  renderSide();
  applyOfficeFilter();
  if (view === "2d") renderMain();
});

// ---------- dados ----------
let refreshTimer = null;
/** Depois de uma ação: o servidor já releu o Multica; busca o snapshot novo agora. */
function refreshNow() {
  setTimeout(refresh, 400);
}
async function refresh() {
  clearTimeout(refreshTimer);
  if (stopped) return;
  let wait = 20;
  try {
    const res = await fetch("/api/office", { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error);
    wait = json.pollSeconds;
    apply(json);
  } catch (e) {
    $("#error").hidden = false;
    $("#error").textContent = `Pas de données de Multica : ${e.message}`;
  }
  // Com o tempo real ligado, a consulta periódica é só uma rede de segurança.
  refreshTimer = setTimeout(refresh, (live ? 60 : wait) * 1000);
}
// Tempo real: o servidor avisa assim que um agente começa ou termina.
let live = false;
let stopped = false; // le serveur s'est éteint (mode à la demande) : la page ne le rallume pas toute seule
function connectLive() {
  if (!window.EventSource) return;
  const es = new EventSource("/api/events");
  es.onopen = () => (live = true);
  es.onmessage = (ev) => {
    try {
      const json = JSON.parse(ev.data);
      if (!json.error) apply(json);
    } catch {}
  };
  es.addEventListener("stopped", () => {
    stopped = true;
    es.close();
    clearTimeout(refreshTimer);
    $("#error").hidden = false;
    $("#error").textContent = "Le bureau est arrêté. Recharge la page pour le rallumer.";
  });
  es.onerror = () => {
    live = false;
    // Sessão expirada: para de tentar (a próxima consulta mostra o login).
    if (es.readyState === EventSource.CLOSED) setTimeout(connectLive, 10_000);
  };
}
function apply(json) {
  data = json;
  data.schedules ??= [];
  // La lecture en cours arrive avec un pictogramme devant l'outil : l'interface n'en a pas besoin.
  for (const g of data.agents ?? []) for (const w of g.work ?? []) if (w.now) w.now = w.now.replace(/^[^\p{L}\p{N}«"'(\[]+/u, "");
  setStatuses(data.statuses);
  $("#error").hidden = true;
  office.update(data);
  office.setSchedules(data.schedules);
  renderCampusOptions();
  const unread = feed.onData(data);
  $("#feed-count").hidden = !unread || !$("#feed").hidden;
  $("#feed-count").textContent = unread;
  applyHashOnce();
  applyOfficeFilter();
  renderStats();
  renderSide();
  renderMain();
  panel.refresh();
  sched.refresh();
  meetings.refresh();
  const nm = (data.meetings ?? []).length;
  $("#meet-count").hidden = !nm;
  $("#meet-count").textContent = nm;
}
syncPlaces();
refresh();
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
    `<option value="bairro:runtime">Quartier · un bâtiment par runtime</option>` +
    `<optgroup label="Seulement le bâtiment de la machine">${machines.map((m) => `<option value="um:machine:${esc(m)}">${esc(m)} (${count((a) => a.machine === m)})</option>`).join("")}</optgroup>` +
    `<optgroup label="Seulement le bâtiment du runtime">${runtimes.map((r) => `<option value="um:runtime:${esc(r)}">${esc(r.replace(/^(.*) · (.*)$/, "$2 · $1"))} (${count((a) => `${a.machine} · ${a.provider}` === r)})</option>`).join("")}</optgroup>`;
  if (sel.dataset.html !== html) {
    sel.innerHTML = html;
    sel.dataset.html = html;
  }
  sel.value = campusValue();
}
function setCampusValue(v) {
  const [mode, groupBy, ...rest] = v.split(":");
  if (mode === "sede") office.setCampus({ mode: "sede", key: null });
  else if (mode === "bairro") office.setCampus({ mode: "bairro", groupBy, key: null });
  else office.setCampus({ mode: "um", groupBy, key: rest.join(":") });
  if (view !== "3d") setView("3d");
  if (office.mode === "facade" && mode === "um") office.setMode("interior");
  writeHash({ building: mode === "sede" ? null : v, view });
}
$("#campus").addEventListener("change", (e) => setCampusValue(e.target.value));

// ---------- qualidade ----------
$("#quality").value = office.quality;
$("#quality").addEventListener("change", (e) => office.setQuality(e.target.value));
$("#avatar-style").value = localStorage.getItem("painel-avatar") === "robo" ? "robo" : "pessoa";
$("#avatar-style").addEventListener("change", (e) => {
  localStorage.setItem("painel-avatar", e.target.value);
  location.reload(); // recria os avatares no estilo escolhido
});

// ---------- mode muslim ----------
function syncMuslim() {
  const on = isMuslim();
  $("#muslim").checked = on;
  document.documentElement.dataset.world = on ? "islam" : "ville";
  $("#muslim-wear").value = wearMode();
  $("#muslim-wear-row").hidden = $("#muslim-room").hidden = !on;
  // Les robots ne savent pas prier : ce mode montre toujours des humains.
  if (selectedId) panel.refresh();
  prayer?.setVisible(on);
  $("#avatar-style").disabled = on;
  $("#avatar-style").title = on ? "Le mode muslim montre toujours des humains" : "";
}
function switchMuslim(on) {
  office.setMuslim(on);
  syncMuslim();
  renderSide(); // les portraits changent de tenue
  renderMain();
  toast(on ? "Mode muslim activé. Salam aleykoum !" : "Mode muslim désactivé.");
}
function showPrayerRoom() {
  if (!isMuslim()) switchMuslim(true);
  setView("3d");
  office.goTo("repos");
}
$("#muslim").addEventListener("change", (e) => switchMuslim(e.target.checked));
$("#muslim-wear").addEventListener("change", (e) => {
  setWearMode(e.target.value);
  office.refreshWear();
  renderSide();
});
$("#muslim-room").addEventListener("click", showPrayerRoom);
prayer = createPrayerPanel($("#prayer"), { office, toast, onShow: () => setView("3d") });
/** Ouvre le mode muslim si besoin, puis joue une scène ou montre les heures. */
function showRite(id) {
  if (!isMuslim()) switchMuslim(true);
  if (id) prayer.show(id);
  else prayer.open();
}
syncMuslim();

// ---------- feed ao vivo ----------
const feed = createFeed($("#feed"), {
  onAgent: (id) => {
    setSide("agents");
    if (view === "agenda") setView("3d");
    select(id, true);
  },
  onSchedule: (id) => selectSchedule(id),
  toast,
});
$("#feed-btn").addEventListener("click", () => {
  feed.toggle();
  $("#feed-count").hidden = true;
});

// ---------- busca rápida ----------
const palette = createPalette({
  getData: () => data,
  getBuildings: () => {
    if (!data) return [];
    const machines = [...new Set(data.agents.map((a) => a.machine))];
    return [
      { key: "sede", name: "Siège · tous" },
      { key: "bairro:machine", name: "Quartier par machine" },
      { key: "bairro:runtime", name: "Quartier par runtime" },
      ...machines.map((m) => ({ key: `um:machine:${m}`, name: `Bâtiment de ${m}` })),
    ];
  },
  onAgent: (id) => {
    setSide("agents");
    if (view === "agenda") setView("3d");
    select(id, true);
  },
  onSchedule: (id) => {
    selectSchedule(id);
    if (view === "3d") office.focusSchedule(id);
  },
  onBuilding: (k) => setCampusValue(k),
  getMore: () => explore.commands((place) => (setView("multica"), explore.show(place))),
  actions: [
    { icon: "building-2", label: "Voir tout le bureau", run: () => goPlace("tout") },
    { icon: "landmark", label: "Voir la façade", run: () => goPlace("facade") },
    { icon: "footprints", label: "Visiter à pied", run: () => (setView("3d"), office.walk(true)) },
    { icon: "mosque", label: "Voir la salle de prière (mode muslim)", run: showPrayerRoom },
    { icon: "clock", label: "Heures de prière et date hégirienne", run: () => showRite() },
    { icon: "mosque", label: "Voir une prière tout de suite", run: () => showRite("priere") },
    { icon: "users", label: "Voir la prière du vendredi", run: () => showRite("vendredi") },
    { icon: "sunset", label: "Voir la rupture du jeûne", run: () => showRite("iftar") },
    { icon: "star", label: "Voir le matin de l’Aïd", run: () => showRite("aid") },
    { icon: "moon-star", label: "Activer ou désactiver le mode muslim", run: () => switchMuslim(!isMuslim()) },
    { icon: "bed-double", label: "Voir le dortoir des tâches planifiées", run: () => goPlace("dortoir") },
    { icon: "calendar-days", label: "Ouvrir l’agenda", run: () => setView("agenda") },
    { icon: "list", label: "Ouvrir la liste", run: () => setView("2d") },
    { icon: "plus", label: "Nouvelle tâche planifiée", run: () => createSchedule() },
    { icon: "activity", label: "Ouvrir le fil en direct", run: () => feed.open() },
    { icon: "moon-star", label: "Voir de nuit", run: () => (($("#clock-mode").value = "21"), $("#clock-mode").dispatchEvent(new Event("change"))) },
    { icon: "sun", label: "Heure réelle", run: () => (($("#clock-mode").value = "live"), $("#clock-mode").dispatchEvent(new Event("change"))) },
  ],
});
$("#palette-btn").addEventListener("click", () => palette.open());

// ---------- arquivar todas as falhas (Agenda) ----------
document.addEventListener("click", async (e) => {
  if (!e.target.closest("[data-ack-all]")) return;
  if (!panel.auth.auth) return panel.login();
  const fails = data.schedules.filter((s) => s.lastRun?.status === "failed" && !s.lastRun.acked);
  if (!fails.length) return toast("Aucun échec en attente.");
  if (!confirm(`Archiver ${fails.length} échec(s) en attente ? Ils quittent la liste du panneau (rien ne change dans Multica).`)) return;
  try {
    for (const s of fails) await api("/api/acks", { id: s.lastRun.id, ack: true });
    toast(`${fails.length} échec(s) archivé(s).`);
    refreshNow();
  } catch (err) {
    toast(err.message, false);
  }
});

// ---------- atalhos ----------
document.addEventListener("keydown", (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    return palette.open();
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase();
  if (k === "/") return e.preventDefault(), $("#search").focus();
  if (k === "escape") {
    if (office.walking && !selectedId) return office.walk(false);
    return select(null), selectSchedule(null);
  }
  if (k === "v" && view === "3d") return office.walk(!office.walking);
  if (k === "1") return setView("3d");
  if (k === "2") return setView("2d");
  if (k === "3") return setView("agenda");
  if (k === "4") return setView("multica");
  if (["m", "b"].includes(k)) {
    setView("3d");
    return office.setMode({ m: "facade", b: "interior" }[k]);
  }
  if (k === "f") return feed.toggle();
  if (k === "?") return toast("Raccourcis : Ctrl+K recherche, / chercher un agent, 1 3D, 2 Liste, 3 Agenda, 4 Multica, M façade, B bureau, V visite à pied, F fil");
});

// ---------- link direto (#a=agente, #s=agendada, #p=prédio, #v=visão) ----------
let hashApplied = false;
function applyHashOnce() {
  if (hashApplied) return;
  hashApplied = true;
  const h = readHash();
  if (h.building) setCampusValue(h.building);
  if (h.view && ["2d", "agenda", "history", "multica"].includes(h.view)) setView(h.view, h.place);
  if (h.agent && data.agents.some((a) => a.id === h.agent)) {
    office.setMode("interior");
    setTimeout(() => select(h.agent, true), 600);
  } else if (h.sched && data.schedules.some((s) => s.id === h.sched)) {
    setTimeout(() => {
      selectSchedule(h.sched);
      if (view === "3d") office.focusSchedule(h.sched);
    }, 600);
  }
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
const STATE_TXT = { working: "au travail", idle: "en salle de pause (disponible)", blocked: "bloqué", offline: "offline" };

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
           <button type="button" class="primary" data-sm="new" data-id="${owner.id}">${icon("plus")} Nouvelle tâche</button>
           <button type="button" data-sm="chat" data-id="${owner.id}">${icon("message-circle")} Discuter</button>
           <button type="button" data-sm="activity" data-id="${owner.id}">${icon("history")} Activité</button>
         </div>
         <div class="sm-sep">ou lancer un autre agent ici</div>`
      : `<div class="sm-title"><b>Lancer un agent</b></div><div class="sm-sub">Choisis qui va travailler et sur quoi.</div>`}
    <select class="sm-pick" aria-label="Agent">${opts}</select>
    <div class="sm-actions">
      <button type="button" class="primary" data-sm="new">${icon("plus")} Nouvelle tâche</button>
      <button type="button" data-sm="chat">${icon("message-circle")} Discuter</button>
      <button type="button" data-sm="activity">${icon("user")} Voir l’agent</button>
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
