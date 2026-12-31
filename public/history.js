// Histórico: o que já rodou e o que foi feito.
// - Execuções: últimas runs de todos os agentes (tarefas, chats, agendadas).
// - Agendadas: execuções das tarefas agendadas (autopilots), com falhas em destaque.
// - Issues: todas as tarefas em ordem de atividade (a mais recente primeiro), por dia.

import { icon } from "./icons.js";
import { face } from "./faces.js";
import { api } from "./agent-panel.js";
import { canSee, guard, notReady, setupHtml } from "./readonly.js";
import { LOCALE, clockAt, dateAt, dayAt, plural } from "./locale.js";
import { lasted, shift, todayIs } from "./when.js";
import { keepFocus } from "./keep-focus.js";
import { norm } from "./mentions.js";
import { confirmStatus } from "./starters.js";
import { isOpenStatus, runState, statusClass, statusLabel, statusOptions } from "./statuses.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const hm = (d) => clockAt(d);
const dayKey = (d) => dateAt(d, { year: "numeric", month: "2-digit", day: "2-digit" });
function dayLabel(d) {
  const k = dayAt(d);
  if (k === todayIs()) return "Aujourd’hui";
  if (k === shift(todayIs(), -1)) return "Hier";
  return dateAt(d, { weekday: "long", day: "2-digit", month: "long" });
}
const dur = (a, b) => (a && b ? lasted(a, b) : "");
const KIND = { direct: "Ticket", chat: "Discussion", autopilot: "Planifiée", mention: "Mention", comment: "Commentaire" };

const LOT = 200; // lignes dessinées à la fois, et tickets changés d'un coup au plus
const EMPTY = { runs: "Aucune exécution pour l’instant.", chats: "Aucune discussion pour l’instant.", schedules: "Aucune tâche planifiée n’a encore tourné.", issues: "Aucun ticket pour l’instant." };

/** Deux listes de tickets en une, par activité ; pour un même ticket, la première a raison. */
export function merge(fresh, older = []) {
  return [...new Map([...older, ...fresh].map((i) => [i.id, i])).values()].sort((a, b) => String(b.activityAt).localeCompare(String(a.activityAt)));
}

/** Les tickets plus anciens déjà lus, gardés quand on relit les premiers. Un ticket que la relecture aurait dû rendre, et qui n'y est plus, a été supprimé. */
export const olderThan = (from, items) => (from ? items.filter((i) => Date.parse(i.createdAt) < Date.parse(from)) : []);

/** Sur quoi portent les chiffres et la liste, en une phrase. */
export function scopeOf(tab, st) {
  if (tab === "issues") return st.more ? `Chiffres comptés sur les ${plural(st.items.length, "ticket")} lus : les derniers créés${st.since ? ", et ceux qui ont bougé depuis sept jours" : ""}.` : "";
  const what = { runs: "exécution", chats: "discussion", schedules: "exécution" }[tab], oldest = st.items.at(-1);
  const least = st.cut ? `, au minimum : Multica rend au plus 200 exécutions par ${tab === "schedules" ? "tâche" : "agent"}, et ${plural(st.cut, tab === "schedules" ? "tâche" : "agent")} ${st.cut > 1 ? "les ont" : "les a"} dépassées` : "";
  return `Chiffres des dernières 24 h${least}. ${st.total > st.items.length ? `Liste des ${plural(st.items.length, what)} les plus récentes, sur ${st.total.toLocaleString(LOCALE)}` : plural(st.items.length, what)}${oldest ? `, depuis le ${dayKey(oldest.createdAt ?? oldest.at)} à ${hm(oldest.createdAt ?? oldest.at)}` : ""}.${st.missed ? ` ${plural(st.missed, "tâche")} ${st.missed > 1 ? "n’ont" : "n’a"} pas pu être ${st.missed > 1 ? "lues" : "lue"}.` : ""}`;
}

export function createHistory(el, { getData, getAuth, login, onAgent, onSchedule, onIssue, onRun, toast }) {
  let tab = "runs";
  let filter = "all";
  let q = "", want = ""; // ce qui est écrit, et ce que l'on compare
  let limit = LOT; // lignes dessinées
  const selected = new Map(); // issues marcadas para ação em lote : id → ticket
  let bulkTo = "done", refused = []; // statut choisi pour le lot, et ce que Multica n'a pas voulu changer
  let found = null, asked = 0; // resultado da busca no servidor (títulos, descrições e comentários)
  const loaded = {}; // tab → { at, items, … }
  const reading = new Set(); // onglets en cours de lecture
  let drawn = {}; // morceau de l'écran → ce qui y est écrit
  guard(el, getAuth);

  const agentOf = (id) => getData()?.agents.find((a) => a.id === id);
  const who = (id) => {
    const a = agentOf(id);
    return a ? `<button type="button" class="h-agent" data-agent="${esc(a.id)}" title="Ouvre la fiche de cet agent.">${face(a)}<span>${esc(a.name)}</span></button>` : `<span class="muted">—</span>`;
  };
  const PATH = { runs: "/api/history/runs?", chats: "/api/history/runs?kind=chat&", schedules: "/api/history/schedules?", issues: "/api/history/issues?" };

  async function load(fresh = false) {
    if (!canSee(getAuth())) {
      drawn = {};
      el.innerHTML = notReady(getAuth()) ? `<div class="h-empty">${setupHtml("L’historique montre les exécutions et les tickets de Multica. Ce bureau ne les montre pas encore.")}</div>` : `<div class="h-empty"><p>L’historique montre les exécutions et les tickets de Multica : connecte-toi pour le voir.</p><button type="button" class="primary" data-h="login">${icon("lock")} Se connecter</button></div>`;
      return;
    }
    if (loaded[tab] && !fresh) return render();
    return read(tab, `${fresh ? "refresh=1&" : ""}count=${loaded[tab]?.items.length ?? 0}`);
  }
  /** Lit un onglet, ou sa suite. Un échec garde ce qui était déjà affiché. */
  async function read(key, params, { older = false } = {}) {
    if (reading.has(key)) return render();
    reading.add(key);
    render();
    const old = loaded[key];
    try {
      const { issues, runs, ...about } = await api(PATH[key] + params);
      if (key === "issues" && older) loaded.issues = { ...old, error: null, items: merge(old.items, issues), next: about.next, more: about.more };
      else if (key === "issues") {
        const kept = olderThan(about.from, old?.items ?? []);
        loaded.issues = { ...about, items: merge(issues, kept), ...(kept.length && old.next > about.next ? { next: old.next, more: old.more } : {}) };
      }
      else loaded[key] = { ...about, items: runs };
      if (older && key === tab) limit += LOT;
    } catch (e) {
      loaded[key] = { items: [], next: 0, ...old, error: e.message };
    }
    reading.delete(key);
    if (!canSee(getAuth())) return load(); // la session a expiré : l'écran propose de se reconnecter
    render(older ? ".h-list > :last-child .h-row:last-child :is(input, button)" : undefined);
  }

  // L'écran est fait de morceaux : seul celui qui change est redessiné, et le champ de recherche ne l'est jamais.
  function frame() {
    if (el.querySelector(".h-wrap")) return;
    drawn = {};
    el.innerHTML = `<div class="h-wrap"><div class="h-top"><div class="h-tabs" data-part="tabs"></div><input class="h-search" aria-label="Filtrer l’historique" /><button type="button" data-h="reload" title="Relire depuis Multica">${icon("refresh-cw")} Actualiser</button></div>
      ${["sum", "chips", "bulk", "found"].map((p) => `<div class="h-part" data-part="${p}"></div>`).join("")}<p class="muted" data-part="note" role="status"></p><p class="sr-only" data-part="said" role="status"></p><div class="h-list" data-part="list"></div><div class="h-part" data-part="more"></div></div>`;
    el.querySelector(".h-search").value = q;
  }
  function put(part, html) {
    if (drawn[part] === html) return;
    el.querySelector(`[data-part="${part}"]`).innerHTML = drawn[part] = html;
  }

  const tabs = () => [
    ["runs", `${icon("clock")} Exécutions`, "Chaque passage d’un agent, sur un ticket ou non."],
    ["chats", `${icon("message-circle")} Discussions`, "Les échanges sans ticket."],
    ["schedules", `${icon("alarm-clock")} Planifiées`, "Ce que les tâches planifiées ont lancé."],
    ["issues", `${icon("clipboard-list")} Tickets`, "Les tickets, le dernier qui a bougé en premier."],
  ].map(([k, l, about]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}" title="${about}">${l}</button>`).join("");
  function chips(at) {
    const list =
      tab === "issues"
        ? [["all", "Tous"], ["done", "Terminés"], ["in_progress", "En cours"], ["in_review", "En revue"], ["todo", "À faire"], ["blocked", "Bloqués"], ["cancelled", "Annulés"]]
        : [["all", "Toutes"], ["ok", "Terminées"], ["bad", "Échecs"], ["live", "En cours"]];
    return `<div class="h-chips">${list.map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}" title="${k === "all" ? "Montre toute la liste." : `Ne montre que : ${l.toLowerCase()}.`}">${l}</button>`).join("")}
        ${at ? `<small class="muted">lu à ${hm(at)} · clique sur une ligne pour l’ouvrir</small>` : ""}</div>`;
  }
  const left = () => refused.filter((r) => selected.has(r.id));
  const bulk = () => (tab !== "issues" || !selected.size ? "" : `<div class="h-bulk"><b>${selected.size} sélectionné${selected.size > 1 ? "s" : ""}</b>
        <select name="bulk" aria-label="Nouveau statut">${statusOptions().map(([k, l]) => `<option value="${k}" ${k === bulkTo ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <button type="button" class="primary" data-h="bulk" title="Change tous les tickets cochés. Si un agent doit se mettre au travail, une question te le dit d’abord.">Appliquer le statut</button><button type="button" data-h="unselect" title="Décoche tout, sans rien changer.">Vider la sélection</button>
        ${left().length ? `<p class="h-err" role="status">Restés cochés, car Multica ne les a pas changés : ${left().slice(0, 12).map((r) => `<b>${esc(r.identifier)}</b> (${esc(r.reason)})`).join(", ")}${left().length > 12 ? ` et ${left().length - 12} autres` : ""}.</p>` : ""}</div>`);
  const banner = () => (tab === "issues" && found ? `<div class="h-found">${icon("search")} ${found.loading ? "Recherche" : `${found.more ? "Les " : ""}${found.items.length} ${found.more ? "premiers " : ""}résultat${found.items.length > 1 ? "s" : ""}`} pour « ${esc(found.q)} » dans les titres, descriptions et commentaires <button type="button" data-h="unfind" title="Revient à la liste complète.">${icon("x")} effacer</button></div>` : "");

  /** Cartões de resumo (últimas 24 h) e alerta de falta de créditos. */
  function summary(st) {
    const { items, day } = st;
    if (!items.length) return "";
    const scope = scopeOf(tab, st), about = scope ? `<p class="h-scope muted">${esc(scope)}</p>` : "";
    if (tab === "issues") {
      const since = Date.now() - 86400_000;
      const done = items.filter((i) => i.status === "done" && new Date(i.activityAt) > since).length;
      const open = items.filter((i) => isOpenStatus(i.status)).length;
      const blocked = items.filter((i) => i.status === "blocked").length;
      const created = items.filter((i) => new Date(i.createdAt) > since).length;
      return `<div class="h-cards">${card(done, "terminés en 24 h")}${card(created, "créés en 24 h")}${card(open, "ouverts")}${card(blocked, "bloqués", blocked ? "bad" : "")}</div>${about}`;
    }
    const rate = day.ok + day.bad ? Math.round((day.ok / (day.ok + day.bad)) * 100) : null;
    const credits = items.slice(0, 40).some((r) => /out of credits|sem cr[eé]dito/i.test(r.failure ?? r.error ?? ""));
    return `${credits ? `<div class="h-alert">${icon("triangle-alert")} Des exécutions récentes ont échoué avec le message « workspace is out of credits » : l’espace de travail Multica n’a plus de crédits. Demande à son propriétaire de recharger ; d’ici là, les tâches ne tournent pas.</div>` : ""}
      <div class="h-cards">${card(day.runs, "exécutions en 24 h")}${card(day.ok, "terminées")}${card(day.bad, "échouées", day.bad ? "bad" : "")}${card(rate == null ? "—" : `${rate} %`, "taux de réussite")}${card(day.live, "en cours")}</div>${about}`;
  }
  const card = (n, label, cls = "") => `<span class="h-card ${cls}"><b>${n}</b> ${label}</span>`;

  const runRow = {
    of: (r) => runState(r.status)[1],
    text: (r) => `${agentOf(r.agentId)?.name ?? ""} ${r.issue?.identifier ?? ""} ${r.issue?.title ?? ""} ${r.by ?? ""} ${r.error ?? ""}`,
    at: (r) => r.createdAt,
    html(r) {
      const [label, cls, ic] = runState(r.status);
      const what = r.issue ? `<b>${esc(r.issue.identifier)}</b> ${esc(r.issue.title)}` : esc(r.kind === "chat" ? `Discussion${r.by ? ` avec ${r.by}` : ""}` : (KIND[r.kind] ?? r.kind));
      return `<div class="h-row clickable" role="row" data-st="${cls}" ${r.issueId ? `data-open-issue="${esc(r.issueId)}"` : `data-open-run="${esc(r.id)}"`}>
            <span class="h-time" role="cell">${hm(r.createdAt)}</span>
            <span role="cell"><span class="h-st ${cls}">${icon(ic)} ${label}</span></span>
            <span class="h-what" role="cell"><button type="button" class="bare" data-at="${esc(r.id)}" title="${r.issueId ? "Ouvre le ticket." : "Montre les étapes de cette exécution."}">${what}</button><small>${esc(KIND[r.kind] ?? r.kind ?? "")}${r.by ? ` · par ${esc(r.by)}` : ""}${r.completedAt ? ` · ${dur(r.startedAt ?? r.createdAt, r.completedAt)}` : ""}</small>
              ${r.error ? `<small class="h-err">${esc(r.error)}</small>` : ""}</span>
            <span class="h-who" role="cell">${who(r.agentId)}</span>
          </div>`;
    },
  };
  const ROW = {
    runs: runRow,
    chats: runRow,
    schedules: {
      of: (r) => runState(r.status)[1],
      text: (r) => `${r.title} ${agentOf(r.agentId)?.name ?? ""} ${r.failure ?? ""}`,
      at: (r) => r.at,
      html(r) {
        const [label, cls, ic] = runState(r.status);
        return `<div class="h-row ${r.issueId ? "clickable" : ""}" role="row" data-st="${cls}" ${r.issueId ? `data-open-issue="${esc(r.issueId)}"` : ""}>
            <span class="h-time" role="cell">${hm(r.at)}</span>
            <span role="cell"><span class="h-st ${cls}">${icon(ic)} ${label}</span></span>
            <span class="h-what" role="cell"><button type="button" class="h-link" data-sched="${esc(r.scheduleId)}" title="Ouvre cette tâche planifiée.">${icon("alarm-clock")} ${esc(r.title)}</button>
              <small>${r.source === "manual" ? "lancement manuel" : r.source === "schedule" ? "par l’horaire" : esc(r.source ?? "")}${r.completedAt ? ` · ${dur(r.at, r.completedAt)}` : ""}${r.issueId ? ` · <button type="button" class="bare" data-at="${esc(r.id)}" title="Ouvre le ticket créé par ce départ.">voir le ticket</button>` : ""}</small>
              ${r.failure ? `<small class="h-err">${esc(r.failure)}</small>` : ""}</span>
            <span class="h-who" role="cell">${who(r.agentId)}</span>
          </div>`;
      },
    },
    issues: {
      of: (i) => i.status,
      text: (i) => `${i.identifier} ${i.title} ${agentOf(i.assignee)?.name ?? ""}`,
      at: (i) => i.activityAt,
      html: (i) => `<div class="h-row clickable" role="row" data-open-issue="${esc(i.id)}">
            <span class="h-time" role="cell"><input type="checkbox" class="h-sel" data-sel="${esc(i.id)}" aria-label="Sélectionner ${esc(i.identifier)}" title="Coche plusieurs tickets pour changer leur statut en une fois." /> ${hm(i.activityAt)}</span>
            <span role="cell"><span class="h-st ${statusClass(i.status)}">${esc(statusLabel(i.status))}</span></span>
            <span class="h-what" role="cell"><button type="button" class="bare" data-at="${esc(i.id)}" title="Ouvre le ticket."><b>${esc(i.identifier)}</b> ${esc(i.title)}</button><small>${i.createdAt ? `créé ${esc(dayKey(i.createdAt))} ${hm(i.createdAt)}` : ""}${i.match ? ` · trouvé dans ${i.match === "comment" ? "commentaire" : i.match === "description" ? "description" : "titre"}` : ""}</small></span>
            <span class="h-who" role="cell">${i.assignee ? who(i.assignee) : `<span class="muted">${i.assigneeType === "member" ? `${icon("user")} membre` : "—"}</span>`}</span>
          </div>`,
    },
  };
  /** Un tableau par jour : Hoje, Ontem, … */
  function days(rows) {
    const { at, html } = ROW[tab], groups = [];
    for (const r of rows) {
      const k = dayKey(at(r));
      if (groups.at(-1)?.k !== k) groups.push({ k, label: esc(dayLabel(at(r))), rows: [] });
      groups.at(-1).rows.push(html(r));
    }
    const names = `<div class="sr-only" role="row">${["Heure", "État", tab === "issues" ? "Ticket" : "Travail", tab === "issues" ? "Responsable" : "Agent"].map((n) => `<span role="columnheader">${n}</span>`).join("")}</div>`;
    return groups.map((g) => `<h2 class="h-day">${g.label}</h2><div role="table" aria-label="${g.label}">${names}${g.rows.join("")}</div>`).join("");
  }

  const searching = () => (tab === "issues" ? found : null);
  /** Les lignes qui passent le filtre et la recherche. */
  function matching() {
    const { of, text } = ROW[tab], items = searching()?.items ?? loaded[tab]?.items ?? [];
    return items.filter((r) => (filter === "all" || of(r) === filter) && (!want || norm(text(r)).includes(want)));
  }
  function render(instead = ".h-sel") {
    if (!canSee(getAuth())) return;
    frame();
    const st = loaded[tab], busy = reading.has(tab), rows = matching(), hunt = searching();
    keepFocus(el, () => {
      put("tabs", tabs());
      const input = el.querySelector(".h-search"), hint = tab === "issues" ? "Filtrer… (Entrée cherche aussi dans les descriptions et les commentaires)" : "Filtrer par agent, ticket ou titre…";
      if (input.placeholder !== hint) input.placeholder = hint;
      put("sum", st && !hunt ? summary(st) : "");
      put("chips", chips(st?.at));
      put("bulk", bulk());
      put("found", banner());
      put("note", st?.error ? `<span class="error">Lecture impossible : ${esc(st.error)}</span>` : busy && st ? "Actualisation…" : "");
      put("said", said(rows.length, st, busy, hunt));
      put("list", list(rows, st, busy, hunt));
      put("more", next(rows.length, st, busy, hunt));
      for (const box of el.querySelectorAll(".h-sel")) (box.checked = selected.has(box.dataset.sel)), box.closest(".h-row").classList.toggle("sel", box.checked);
    }, instead, ".h-search");
  }
  function list(rows, st, busy, hunt) {
    if (rows.length) return days(rows.slice(0, limit));
    if (hunt?.loading) return `<p class="muted">Recherche dans Multica…</p>`;
    if (busy && !st?.items.length) return `<p class="muted">Lecture de Multica… (la première lecture des exécutions peut prendre environ 20 s)</p>`;
    if (st?.error && !st.items.length) return "";
    return `<p class="muted">${filter !== "all" || want ? "Aucun résultat avec ce filtre." : hunt ? "Aucun ticket ne correspond à cette recherche." : EMPTY[tab]}</p>`;
  }
  /** Ce qu'un lecteur d'écran entend quand la liste change ; « Actualisation… » et les échecs se disent au-dessus. */
  function said(n, st, busy, hunt) {
    if (busy && !st) return "Lecture de Multica…";
    if (busy || hunt?.loading || st?.error) return "";
    return !hunt && !want && filter === "all" ? "Lecture terminée." : n ? plural(n, "résultat") : "Aucun résultat.";
  }
  /** Le bouton du bas : d'abord les lignes déjà lues, puis ce que Multica a de plus ancien. */
  function next(n, st, busy, hunt) {
    const say = (text) => `<button type="button" class="wide" data-h="more" title="Ajoute des lignes plus anciennes en bas de la liste" ${busy ? `aria-busy="true"` : ""}>${icon("chevron-down")} ${text}</button>`;
    if (n > limit) return say(`Montrer la suite (${limit} sur ${n})`);
    if (hunt || !st?.items.length) return "";
    if (busy) return drawn.more ? say("Chargement…") : "";
    if (tab === "issues") return st.more ? say(`Charger ${LOT} tickets plus anciens (${st.items.length} lus)`) : "";
    return st.total > st.items.length ? say(`Charger des exécutions plus anciennes (${st.items.length} sur ${st.total})`) : "";
  }
  function more() {
    if (matching().length > limit) return (limit += LOT), render();
    const st = loaded[tab];
    return read(tab, tab === "issues" ? `offset=${st.next}` : `count=${st.items.length + 500}`, { older: true });
  }

  /** Le statut des tickets cochés : la question d'abord, puis une seule commande pour tous. */
  async function apply(button) {
    const status = bulkTo, tickets = [...selected.values()];
    if (button.ariaBusy === "true") return;
    button.ariaBusy = "true";
    const go = await confirmStatus(button, { tickets, status, agents: getData()?.agents });
    if (!go) return void (button.ariaBusy = null);
    refused = [];
    try {
      const { results } = await api("/api/catalog/do/issues-batch-update", { params: { ids: tickets.map((t) => t.id), status, ...(go.noStart ? { noStart: true } : {}) } });
      const by = new Map(results.map((r) => [r.id, r])), passed = new Set(tickets.filter((t) => ["updated", "unchanged"].includes(by.get(t.id)?.outcome)).map((t) => t.id));
      refused = tickets.filter((t) => !passed.has(t.id)).map((t) => ({ id: t.id, identifier: t.identifier, reason: by.get(t.id)?.reason ?? "sans réponse de Multica" }));
      for (const i of [...(loaded.issues?.items ?? []), ...(found?.items ?? [])]) if (passed.has(i.id)) i.status = status;
      for (const id of passed) selected.delete(id);
      if (!refused.length) found = null;
      toast(`${plural(passed.size, "ticket")} mis à jour${refused.length ? `, ${refused.length} en échec` : ""}.`, !refused.length);
    } catch (err) {
      toast(`Multica n’a pas confirmé le changement : ${err.message}`, false); // coupé en route, il a pu en faire une partie : on relit
    }
    button.ariaBusy = null;
    render();
    return tab === "issues" ? load(true) : undefined;
  }

  el.addEventListener("click", async (e) => {
    const sel = e.target.closest(".h-sel");
    if (sel) {
      const id = sel.dataset.sel;
      if (!sel.checked) selected.delete(id);
      else if (selected.size >= LOT) (sel.checked = false), toast(`Au maximum ${LOT} tickets à la fois : applique d’abord le statut à ceux-ci.`, false);
      else selected.set(id, (searching()?.items ?? loaded.issues.items).find((i) => i.id === id));
      return render();
    }
    const b = e.target.closest("button");
    if (!b || b.dataset.at) {
      const row = e.target.closest("[data-open-issue], [data-open-run]");
      if (row?.dataset.openIssue) return onIssue(row.dataset.openIssue);
      if (row?.dataset.openRun) {
        const r = (loaded[tab]?.items ?? []).find((x) => x.id === row.dataset.openRun);
        if (r) return onRun(r);
      }
      return;
    }
    if (b.dataset.h === "unselect") return selected.clear(), (refused = []), render();
    if (b.dataset.h === "more") return more();
    if (b.dataset.h === "unfind") return asked++, (found = null), render();
    if (b.dataset.h === "bulk") return apply(b);
    if (b.dataset.h === "login") return login();
    if (b.dataset.h === "reload") return load(true);
    if (b.dataset.tab) {
      tab = b.dataset.tab;
      filter = "all";
      limit = LOT;
      asked++, (found = null); // une recherche encore en route ne compte plus
      return load();
    }
    if (b.dataset.f) {
      filter = b.dataset.f;
      limit = LOT;
      return render();
    }
    if (b.dataset.agent) return onAgent(b.dataset.agent);
    if (b.dataset.sched) return onSchedule(b.dataset.sched);
  });
  el.addEventListener("change", (e) => e.target.name === "bulk" && ((bulkTo = e.target.value), (drawn.bulk = null)));
  function filterBy(text) {
    (q = text), (want = norm(text).trim()), (limit = LOT);
  }
  el.addEventListener("input", (e) => {
    if (!e.target.classList.contains("h-search")) return;
    filterBy(e.target.value);
    render();
  });

  // Enter na aba Issues: busca no servidor (inclui descrições, comentários e concluídas).
  el.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter" || e.isComposing || !e.target.classList.contains("h-search") || tab !== "issues") return;
    const text = e.target.value.trim();
    if (text.length < 2) return; // Entrée deux fois de suite : le champ est déjà vide, la recherche partie continue
    const mine = ++asked;
    found = { q: text, items: [], loading: true };
    filterBy((e.target.value = ""));
    render();
    try {
      const { issues, more } = await api(`/api/manage/search?q=${encodeURIComponent(text)}`);
      if (mine === asked) found = { q: text, items: issues, more };
    } catch (err) {
      if (mine !== asked) return;
      found = null;
      toast(`Échec de la recherche : ${err.message}`, false);
    }
    if (mine === asked) render();
  });

  addEventListener("bureau:retour", () => !el.hidden && loaded[tab]?.error && load(true));
  return { load, render };
}
