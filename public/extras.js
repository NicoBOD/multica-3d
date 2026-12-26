// Funções de apoio: feed ao vivo (o que mudou entre atualizações), busca
// rápida (Ctrl+K), links diretos (#a=, #s=, #p=) e atalhos de teclado.

import { face } from "./faces.js";
import { icon } from "./icons.js";
import { LOCALE, TZ } from "./locale.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const hm = (d = new Date()) => d.toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

// ---------- feed ao vivo ----------

export function createFeed(el, { onAgent, onSchedule, toast }) {
  let prev = null;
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
  function push(ev, notify) {
    events.unshift({ ...ev, at: new Date() });
    events.length = Math.min(events.length, 60);
    unread++;
    if (notify && !quiet) toast(ev.text, ev.kind !== "bad");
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
              idle: b.state === "working" ? ["circle-check", `${a.name} a terminé et part en salle de repos`] : ["coffee", `${a.name} est disponible`],
              blocked: ["octagon-alert", `${a.name} est bloqué (${a.blocked[0]?.identifier ?? "en attente"})`],
              offline: ["power-off", `${a.name} est hors ligne (${a.machine})`],
            }[a.state];
            push({ kind: a.state === "blocked" ? "bad" : a.state === "working" ? "good" : "info", icon: ic, a: a.id, text: txt }, a.state === "working" || a.state === "blocked");
          } else if (a.state === "working") {
            const prevTask = b.work?.[0]?.issue?.identifier ?? b.work?.[0]?.label ?? "";
            if (task && task !== prevTask) push({ kind: "good", icon: "refresh-cw", a: a.id, text: `${a.name} passe à ${task}` });
          }
        }
        for (const id of prev.agents.keys()) if (!cur.agents.has(id)) push({ kind: "info", icon: "archive", text: `${prev.agents.get(id).name} a quitté le bureau` });
        for (const s of data.schedules) {
          const b = prev.sched.get(s.id);
          if (!b || !s.lastRun || s.lastRun.id === b.lastRun?.id) continue;
          const bad = s.lastRun.status === "failed";
          push({ kind: bad ? "bad" : "good", icon: bad ? "circle-x" : "alarm-clock", s: s.id, text: `${s.title} : ${bad ? "échouée" : "exécutée"}` }, bad);
        }
      }
      prev = cur;
      render();
      return unread;
    },
    open() {
      el.hidden = false;
      unread = 0;
      render();
    },
    toggle() {
      if (el.hidden) this.open();
      else el.hidden = true;
    },
    get unread() {
      return unread;
    },
  };
}

// ---------- busca rápida (Ctrl+K) ----------

export function createPalette({ getData, getBuildings, onAgent, onSchedule, onBuilding, actions, getMore }) {
  const dlg = document.createElement("dialog");
  dlg.className = "palette";
  dlg.innerHTML = `<input type="search" placeholder="Chercher un agent, une tâche planifiée, un bâtiment ou une action…" /><ul></ul><div class="muted small hint">Flèches pour choisir, Entrée pour ouvrir, Échap pour fermer</div>`;
  document.body.appendChild(dlg);
  const input = dlg.querySelector("input");
  const ul = dlg.querySelector("ul");
  let items = [];
  let sel = 0;

  function all() {
    const d = getData();
    if (!d) return [];
    return [
      ...actions.map((a) => ({ type: "Action", icon: a.icon, label: a.label, run: a.run })),
      ...getBuildings().map((b) => ({ type: "Bâtiment", icon: "building-2", label: b.name, run: () => onBuilding(b.key) })),
      ...(getMore?.() ?? []),
      ...d.agents.map((a) => ({ type: "Agent", face: face(a), label: a.name, sub: `${a.machine} · ${a.provider}${a.work?.[0]?.issue ? ` · ${a.work[0].issue.identifier}` : ""}`, run: () => onAgent(a.id) })),
      ...d.schedules.map((s) => ({ type: "Planifiée", icon: "alarm-clock", label: s.title, sub: s.status === "active" ? "active" : "en pause", run: () => onSchedule(s.id) })),
    ];
  }

  function render() {
    const q = input.value.trim().toLowerCase();
    items = all().filter((it) => !q || `${it.label} ${it.sub ?? ""} ${it.type}`.toLowerCase().includes(q)).slice(0, 40);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    ul.innerHTML = items.length
      ? items.map((it, i) => `<li class="${i === sel ? "sel" : ""}" data-i="${i}">${it.face ?? icon(it.icon)}<span class="lbl">${esc(it.label)}${it.sub ? `<small>${esc(it.sub)}</small>` : ""}</span><span class="type">${it.type}</span></li>`).join("")
      : `<li class="muted">Aucun résultat.</li>`;
    ul.querySelector(".sel")?.scrollIntoView({ block: "nearest" });
  }

  function go(i) {
    const it = items[i];
    if (!it) return;
    dlg.close();
    it.run();
  }

  input.addEventListener("input", () => {
    sel = 0;
    render();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") (sel = Math.min(items.length - 1, sel + 1)), render(), e.preventDefault();
    else if (e.key === "ArrowUp") (sel = Math.max(0, sel - 1)), render(), e.preventDefault();
    else if (e.key === "Enter") go(sel);
    else if (e.key === "Escape") dlg.close();
  });
  ul.addEventListener("click", (e) => {
    const li = e.target.closest("[data-i]");
    if (li) go(Number(li.dataset.i));
  });
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());

  return {
    open() {
      input.value = "";
      sel = 0;
      render();
      dlg.showModal();
      input.focus();
    },
  };
}

// ---------- links diretos ----------

export function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  return { agent: h.get("a"), sched: h.get("s"), building: h.get("p"), view: h.get("v"), place: h.get("m"), todo: h.has("t") && !h.get("t"), ticket: h.get("t") || null };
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
  writeHash({ view: "multica" });
}

export function writeHash(state) {
  last = state;
  const h = new URLSearchParams();
  if (state.agent) h.set("a", state.agent);
  if (state.sched) h.set("s", state.sched);
  if (state.building) h.set("p", state.building);
  if (state.view && state.view !== "3d") h.set("v", state.view);
  if (state.view === "multica" && place) h.set("m", place);
  if (ticket) h.set("t", ticket);
  const next = h.toString() ? `#${h}` : " ";
  if (location.hash !== next.trim()) history.replaceState(null, "", next === " " ? location.pathname + location.search : next);
}
