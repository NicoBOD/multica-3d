// Funções de apoio: feed ao vivo (o que mudou entre atualizações), busca
// rápida (Ctrl+K), links diretos (#a=, #s=, #p=) e atalhos de teclado.

import { face } from "./faces.js";
import { closeOutside } from "./dismiss.js";
import { icon } from "./icons.js";
import { arrange, mark, score } from "./find.js";
import { LOCALE, TZ } from "./locale.js";
import { named, opened, openedPlace, recents } from "./recent.js";
import { statusClass, statusLabel } from "./statuses.js";
import { createEndings } from "./visits.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const hm = (d = new Date()) => d.toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

// ---------- feed ao vivo ----------

export function createFeed(el, { onAgent, onSchedule, toast, onUnread = () => {} }) {
  let prev = null;
  const endings = createEndings();
  const events = [];
  let unread = 0;
  el.innerHTML = `<div class="feed-head"><b>En direct</b><span class="muted small">depuis l’ouverture de la page</span><button type="button" class="feed-close icon-btn" aria-label="Fermer">${icon("x")}</button></div><ul class="feed-list"></ul>`;
  const list = el.querySelector(".feed-list");
  el.querySelector(".feed-close").onclick = () => (el.hidden = true);
  list.addEventListener("click", (e) => {
    const li = e.target.closest("[data-a], [data-s]");
    if (li?.dataset.a) onAgent(li.dataset.a);
    else if (li?.dataset.s) onSchedule(li.dataset.s);
  });

  let quiet = false; // après une journée revue : on note, sans tout annoncer d'un coup
  let said = {}; // annonces de cette lecture : début, blocage, échec
  function push(ev, notify = null) {
    events.unshift({ ...ev, at: new Date() });
    events.length = Math.min(events.length, 60);
    if (el.hidden) unread++;
    if (notify) (said[notify] ??= []).push(ev.text);
  }
  /** Une relève de six agents fait une annonce, pas six. */
  function announce() {
    const tell = (list, ok, many) => list?.length && !quiet && toast(list.length > 1 ? `${list.length} ${many}` : list[0], ok, { news: true });
    tell(said.start, true, "agents ont commencé."), tell(said.blocked, false, "agents sont bloqués."), tell(said.failed, false, "tâches planifiées ont échoué.");
    said = {};
  }

  function render() {
    list.innerHTML = events.length
      ? events.map((e) => `<li class="ev ${e.kind}" ${e.a ? `data-a="${e.a}"` : ""} ${e.s ? `data-s="${e.s}"` : ""}><span class="t">${hm(e.at)}</span>${icon(e.icon)}<span>${esc(e.text)}</span></li>`).join("")
      : `<li class="empty">Rien n’a encore changé. Les événements s’affichent ici à chaque mise à jour.</li>`;
  }

  return {
    onData(data, silent = false) {
      quiet = silent;
      const cur = {
        agents: new Map(data.agents.map((a) => [a.id, a])),
        sched: new Map(data.schedules.map((s) => [s.id, s])),
      };
      if (prev) {
        for (const a of data.agents) {
          const b = prev.agents.get(a.id);
          if (!b) {
            push({ kind: "info", icon: "user-plus", a: a.id, text: `Nouvel agent : ${a.name}` });
            continue;
          }
          const task = a.work?.[0]?.issue?.identifier ?? a.work?.[0]?.label ?? "";
          if (a.state !== b.state) {
            const [ic, txt] = {
              working: ["play", `${a.name} a commencé${task ? ` ${task}` : ""} sur ${a.machine}`],
              idle: b.state === "working" ? [] : ["coffee", `${a.name} est disponible`], // sa fin se dit quand on sait comment elle s'est passée
              blocked: ["octagon-alert", `${a.name} est bloqué (${a.blocked[0]?.identifier ?? "en attente"})`],
              offline: ["power-off", `${a.name} est hors ligne (${a.machine})`],
            }[a.state];
            if (txt) push({ kind: a.state === "blocked" ? "bad" : a.state === "working" ? "good" : "info", icon: ic, a: a.id, text: txt }, { working: "start", blocked: "blocked" }[a.state]);
          } else if (a.state === "working") {
            const prevTask = b.work?.[0]?.issue?.identifier ?? b.work?.[0]?.label ?? "";
            if (task && task !== prevTask) push({ kind: "good", icon: "refresh-cw", a: a.id, text: `${a.name} passe à ${task}` });
          }
        }
        for (const e of endings([...prev.agents.values()], data.agents)) {
          const name = cur.agents.get(e.agentId)?.name, on = e.issue ? ` ${e.issue.ref}` : "";
          if (name) push({ a: e.agentId, ...{
            done: { kind: "info", icon: "circle-check", text: `${name} a terminé${on} et part en salle de repos` },
            missed: { kind: "bad", icon: "circle-x", text: `${name} n’a pas réussi${on || " cette fois"}` },
            stopped: { kind: "info", icon: "circle-stop", text: `${name} s’est arrêté avant la fin${on && ` de${on}`}` },
          }[e.kind] });
        }
        for (const id of prev.agents.keys()) if (!cur.agents.has(id)) push({ kind: "info", icon: "archive", text: `${prev.agents.get(id).name} a quitté le bureau` });
        for (const s of data.schedules) {
          const b = prev.sched.get(s.id);
          if (!b || !s.lastRun || s.lastRun.id === b.lastRun?.id) continue;
          const bad = s.lastRun.status === "failed";
          push({ kind: bad ? "bad" : "good", icon: bad ? "circle-x" : "alarm-clock", s: s.id, text: `${s.title} : ${bad ? "échouée" : "exécutée"}` }, bad ? "failed" : null);
        }
        announce();
      }
      prev = cur;
      render();
      onUnread(unread);
    },
    open() {
      el.hidden = false;
      onUnread((unread = 0));
      render();
    },
    toggle() {
      if (el.hidden) this.open();
      else el.hidden = true;
    },
  };
}

// ---------- busca rápida (Ctrl+K) ----------

const KINDS = { issue: ["Ticket", "clipboard-list"], doc: ["Document", "file-text"], project: ["Projet", "folder"] };

/** search(q) et names(liste) lisent Multica (voir find.mjs) ; canSearch dit si la personne a le droit de lire les tickets. */
export function createPalette({ getData, getBuildings, onAgent, onSchedule, onBuilding, onOpen, actions, getMore, getLast, search, names, canSearch, login }) {
  const dlg = document.createElement("dialog");
  dlg.className = "palette";
  dlg.setAttribute("aria-label", "Recherche rapide");
  dlg.innerHTML = `<div class="p-top">${icon("search")}<input type="search" role="combobox" aria-expanded="true" aria-controls="p-list" aria-autocomplete="list" autocomplete="off" enterkeyhint="go" placeholder="Ticket, document, projet, agent, action…" aria-label="Chercher un ticket, un document, un projet, un agent ou une action" /><button type="button" class="icon-btn" aria-label="Fermer">${icon("x")}</button></div><ul id="p-list" role="listbox" aria-label="Résultats"></ul><div class="p-note" role="status"></div><div class="muted small hint">Flèches pour choisir, Entrée pour ouvrir, Échap pour fermer</div>`;
  document.body.appendChild(dlg);
  const input = dlg.querySelector("input"), ul = dlg.querySelector("ul"), note = dlg.querySelector(".p-note");
  let items = [], sel = 0, moved = false; // moved : la ligne a été choisie à la main, on la suit si la liste change
  let remote = [], state = "", timer = null, turn = 0; // turn : seule la dernière demande a le droit de répondre

  const open = (kind, x) => () => onOpen(kind, x.id, x);
  const row = (kind, x) => ({ ref: { kind, id: x.id }, key: x.key, type: KINDS[kind][0], icon: KINDS[kind][1], label: x.title || (x.key ? "" : "Sans titre"), found: x.found, where: x.where, sub: x.status ? statusLabel(x.status) : "", tone: x.status ? statusClass(x.status) : "", run: open(kind, x) });

  function office(q) {
    const d = getData();
    if (!d) return [];
    const more = getMore?.(); // une promesse tant que le code des rubriques arrive : refresh() les ajoutera
    return [
      ...actions.map((a) => ({ type: "Action", icon: a.icon, label: a.label, run: a.run })),
      ...getBuildings().map((b) => ({ type: "Bâtiment", icon: "building-2", label: b.name, run: () => onBuilding(b.key) })),
      ...(Array.isArray(more) ? more : []),
      ...d.agents.map((a) => ({ type: "Agent", face: face(a), label: a.name, sub: `${a.machine} · ${a.provider}${a.work?.[0]?.issue ? ` · ${a.work[0].issue.identifier}` : ""}`, run: () => onAgent(a.id) })),
      ...d.schedules.map((s) => ({ type: "Planifiée", icon: "alarm-clock", label: s.title, sub: s.status === "active" ? "active" : "en pause", run: () => onSchedule(s.id) })),
      ...(q ? (getLast?.() ?? []) : []), // après tout le reste, et seulement si l'on cherche
      // Tickets déjà connus du bureau : trouvés sans attendre Multica.
      ...(q && canSearch() ? d.agents.flatMap((a) => [...(a.work ?? []).map((w) => w.issue), ...a.blocked]).filter(Boolean).map((i) => row("issue", { ...i, key: i.identifier })) : []),
    ];
  }

  function render() {
    const q = input.value.trim(), keepOn = moved ? items[sel] : null;
    const recent = canSearch() ? recents().filter((r) => r.title).slice(0, q ? 12 : 6).map((r) => row(r.kind, r)) : [];
    items = arrange({ q, office: office(q), recent, remote });
    if (keepOn) sel = Math.max(0, items.findIndex((x) => (x.ref ? x.ref.id === keepOn.ref?.id : x.type === keepOn.type && x.label === keepOn.label)));
    sel = Math.min(sel, Math.max(0, items.length - 1));
    let group = "";
    ul.innerHTML = items.map((it, i) => {
      const head = it.group && it.group !== group ? `<li class="p-group" role="presentation">${it.group}</li>` : "";
      group = it.group;
      const extract = it.found ? `<span class="p-found">${it.where === "comment" ? "Commentaire : " : ""}${mark(it.found, q)}</span>` : "";
      return `${head}<li id="p-${i}" role="option" aria-selected="${i === sel}" class="${i === sel ? "sel" : ""}" data-i="${i}">${it.face ?? icon(it.icon)}<span class="lbl">${it.key ? `<b class="p-key">${mark(it.key, q)}</b> ` : ""}${mark(it.label, q)}${it.sub || extract ? `<small>${it.tone ? `<i class="p-dot ${it.tone}"></i>` : ""}${esc(it.sub)}${it.sub && extract ? " · " : ""}${extract}</small>` : ""}</span><span class="type">${it.type}</span></li>`;
    }).join("");
    input.setAttribute("aria-activedescendant", items.length ? `p-${sel}` : "");
    const says = { wait: `<span class="p-wait"></span>Recherche dans Multica…`, bad: `Multica n’a pas répondu. <button type="button" class="link" data-p="again">Réessayer</button>`, part: "Une partie de Multica n’a pas répondu : la liste est peut-être incomplète.", login: `<button type="button" class="link" data-p="login">Connecte-toi</button> pour chercher aussi dans les tickets et les documents.` }[state];
    note.innerHTML = says ?? (items.length ? "" : q.length < 2 ? "Tape au moins 2 caractères." : `Rien trouvé pour « ${esc(q)} ».`);
    ul.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
    if (!sel) ul.scrollTop = 0; // le titre du premier groupe reste visible
  }

  async function ask(q) {
    const mine = ++turn;
    try {
      const r = await search(q);
      if (mine !== turn) return; // une frappe plus récente est partie : cette réponse est périmée
      remote = [...r.issues.map((x) => row("issue", x)), ...r.docs.map((x) => row("doc", x)), ...r.projects.map((x) => row("project", x))];
      state = r.missing?.length ? "part" : "";
    } catch {
      if (mine !== turn) return;
      state = "bad";
    }
    render();
  }
  function typed() {
    clearTimeout(timer), turn++;
    sel = 0, moved = false;
    const q = input.value.trim();
    // Les anciens résultats qui correspondent encore restent affichés en attendant les nouveaux.
    remote = q.length < 2 ? [] : remote.filter((x) => score({ ...x, sub: `${x.sub} ${x.found ?? ""}` }, q));
    state = q.length < 2 ? "" : canSearch() ? "wait" : "login";
    if (state === "wait") timer = setTimeout(ask, 220, q);
    render();
  }
  /** Titres manquants des derniers ouverts : lus une fois, puis gardés. */
  async function learn() {
    const asked = recents().filter((r) => !r.title);
    if (!asked.length || !canSearch()) return;
    const got = await names(asked).catch(() => null);
    if (got) named(got, asked);
    if (dlg.open && !input.value) render();
  }

  function go(i) {
    const it = items[i];
    if (!it) return;
    dlg.close();
    if (it.ref) opened({ kind: it.ref.kind, id: it.ref.id, key: it.key, title: it.label });
    it.run();
  }
  const move = (n) => ((sel = Math.min(items.length - 1, Math.max(0, sel + n))), (moved = true), render());

  input.addEventListener("input", typed);
  input.addEventListener("keydown", (e) => {
    const by = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (by) e.preventDefault(), move(by);
    else if (e.key === "Enter" && !e.isComposing) e.preventDefault(), go(sel);
    else if (e.key === "Escape") e.preventDefault(), dlg.close();
  });
  ul.addEventListener("click", (e) => {
    const li = e.target.closest("[data-i]");
    if (li) go(Number(li.dataset.i));
  });
  dlg.addEventListener("click", (e) => {
    const p = e.target.closest("[data-p]")?.dataset.p;
    if (p === "again") return typed(), input.focus();
    if (p === "login") return dlg.close(), login();
    if (e.target.closest(".p-top .icon-btn")) dlg.close();
  });
  closeOutside(dlg);
  dlg.addEventListener("close", () => (clearTimeout(timer), turn++));

  return {
    /** De nouvelles entrées viennent d'arriver. */
    refresh: () => dlg.open && render(),
    open(q = "") {
      if (dlg.open) return input.select();
      input.value = q;
      typed();
      dlg.showModal();
      input.focus();
      learn();
    },
  };
}

// ---------- links diretos ----------

export function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  // #t ou #t=1 : « À toi de jouer » ; #t=question:… : ce point ; #t=ABC-123 : ce ticket.
  const t = h.has("t") ? h.get("t") || "1" : null, point = t === "1" || t?.includes(":");
  return { agent: h.get("a"), sched: h.get("s"), building: h.get("p"), view: h.get("v"), place: h.get("m"), todo: point ? t : null, ticket: point ? null : t };
}

let ticket = null, last = {}; // la fiche ticket ouverte s'ajoute à l'adresse de la vue où l'on est
export function setTicket(id) {
  if (ticket === id) return;
  ticket = id;
  writeHash(last);
}
let place = ""; // rubrique ouverte dans la vue « Multica » : tickets/<id>/<onglet>
export function setPlace(next) {
  place = next;
  openedPlace(next);
  writeHash({ view: "multica" });
}

let base = "3d"; // vue d'ouverture sur cet écran : elle ne s'écrit pas dans l'adresse
export const setBase = (v) => (base = v);
export function writeHash(state) {
  last = state;
  const h = new URLSearchParams();
  if (state.agent) h.set("a", state.agent);
  if (state.sched) h.set("s", state.sched);
  if (state.building) h.set("p", state.building);
  if (state.view && state.view !== base) h.set("v", state.view);
  if (state.view === "multica" && place) h.set("m", place);
  if (ticket) h.set("t", ticket);
  const next = h.toString() ? `#${h}` : " ";
  if (location.hash !== next.trim()) history.replaceState(null, "", next === " " ? location.pathname + location.search : next);
}
