// Histórico: o que já rodou e o que foi feito.
// - Execuções: últimas runs de todos os agentes (tarefas, chats, agendadas).
// - Agendadas: execuções das tarefas agendadas (autopilots), com falhas em destaque.
// - Issues: todas as tarefas em ordem de atividade (a mais recente primeiro), por dia.

import { icon } from "./icons.js";
import { face } from "./faces.js";
import { api } from "./agent-panel.js";
import { canSee, guard } from "./readonly.js";
import { LOCALE, TZ as ZONE } from "./locale.js";
import { isOpenStatus, statusClass, statusLabel, statusOptions } from "./statuses.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const TZ = { timeZone: ZONE };
const hm = (d) => new Date(d).toLocaleTimeString(LOCALE, { ...TZ, hour: "2-digit", minute: "2-digit" });
const dayKey = (d) => new Date(d).toLocaleDateString(LOCALE, { ...TZ, year: "numeric", month: "2-digit", day: "2-digit" });
function dayLabel(d) {
  const k = dayKey(d);
  if (k === dayKey(Date.now())) return "Aujourd’hui";
  if (k === dayKey(Date.now() - 86400_000)) return "Hier";
  return new Date(d).toLocaleDateString(LOCALE, { ...TZ, weekday: "long", day: "2-digit", month: "long" });
}
function dur(a, b) {
  if (!a || !b) return "";
  const s = Math.max(0, (new Date(b) - new Date(a)) / 1000);
  return s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
}
const RUN_ST = {
  completed: [icon("circle-check"), "ok", "Terminée"],
  succeeded: [icon("circle-check"), "ok", "Terminée"],
  done: [icon("circle-check"), "ok", "Terminée"],
  failed: [icon("circle-x"), "bad", "Échouée"],
  error: [icon("circle-x"), "bad", "Échouée"],
  cancelled: [icon("circle-stop"), "muted", "Annulée"],
  canceled: [icon("circle-stop"), "muted", "Annulée"],
  running: [icon("hourglass"), "live", "En cours"],
  dispatched: [icon("hourglass"), "live", "Démarrage"],
  queued: [icon("clock"), "muted", "En file"],
  pending: [icon("clock"), "muted", "En file"],
  skipped: [icon("skip-forward"), "muted", "Ignorée"],
};
const KIND = { direct: "Tâche", chat: "Chat", autopilot: "Planifiée", mention: "Mention", comment: "Commentaire" };

export function createHistory(el, { getData, getAuth, login, onAgent, onSchedule, onIssue, onRun, toast }) {
  let tab = "runs";
  let filter = "all";
  let q = "";
  const selected = new Set(); // issues marcadas para ação em lote
  let found = null; // resultado da busca no servidor (títulos, descrições e comentários)
  const source = (t) => (t === "chats" ? "runs" : t); // a aba Chats usa as execuções
  let issuePages = 3; // páginas de 100 issues (as mais recentes primeiro)
  const loaded = {}; // tab → { at, items }
  let loading = false;
  guard(el, getAuth);

  const agentOf = (id) => getData()?.agents.find((a) => a.id === id);
  const who = (id) => {
    const a = agentOf(id);
    return a ? `<button type="button" class="h-agent" data-agent="${esc(a.id)}">${face(a)}<span>${esc(a.name)}</span></button>` : `<span class="muted">—</span>`;
  };

  async function load(fresh = false) {
    if (!canSee(getAuth())) {
      el.innerHTML = `<div class="h-empty"><p>L’historique montre les exécutions et les tickets de Multica : connecte-toi pour le voir.</p><button type="button" class="primary" data-h="login">${icon("lock")} Se connecter</button></div>`;
      return;
    }
    const key = source(tab);
    if (loaded[key] && !fresh) return render();
    loading = true;
    render();
    const path = { runs: "/api/history/runs", schedules: "/api/history/schedules", issues: "/api/history/issues" }[key];
    try {
      const qs = new URLSearchParams();
      if (fresh) qs.set("refresh", "1");
      if (key === "issues" && issuePages > 3) qs.set("pages", String(issuePages));
      const res = await api(`${path}${qs.size ? `?${qs}` : ""}`);
      loaded[key] = { at: Date.now(), items: res.runs ?? res.issues ?? [], more: Boolean(res.more) };
    } catch (e) {
      loaded[key] = { at: Date.now(), items: [], error: e.message };
    }
    loading = false;
    render();
  }

  function head(items) {
    const tabs = [
      ["runs", `${icon("clock")} Exécutions`],
      ["chats", `${icon("message-circle")} Chats`],
      ["schedules", `${icon("alarm-clock")} Planifiées`],
      ["issues", `${icon("clipboard-list")} Tickets`],
    ];
    const chips =
      tab === "issues"
        ? [["all", "Tous"], ["done", "Terminés"], ["in_progress", "En cours"], ["in_review", "En revue"], ["todo", "À faire"], ["blocked", "Bloqués"], ["cancelled", "Annulés"]]
        : [["all", "Toutes"], ["ok", "Terminées"], ["bad", "Échecs"], ["live", "En cours"]];
    return `
      <div class="h-top">
        <div class="h-tabs">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join("")}</div>
        <input class="h-search" placeholder="${tab === "issues" ? "Filtrer… (Entrée cherche aussi dans les descriptions et les commentaires)" : "Filtrer par agent, ticket ou titre…"}" value="${esc(q)}" />
        <button type="button" data-h="reload" title="Relire depuis Multica">${icon("refresh-cw")} Actualiser</button>
      </div>
      ${summary(items)}
      <div class="h-chips">${chips.map(([k, l]) => `<button type="button" data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join("")}
        ${loaded[source(tab)]?.at ? `<small class="muted">lu à ${hm(loaded[source(tab)].at)} · clique sur une ligne pour la gérer</small>` : ""}</div>
      ${tab === "issues" && selected.size ? `<div class="h-bulk"><b>${selected.size} sélectionné${selected.size > 1 ? "s" : ""}</b>
        <select class="h-bulk-status">${statusOptions().map(([k, l]) => `<option value="${k}" ${k === "done" ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
        <button type="button" class="primary" data-h="bulk">Appliquer le statut</button><button type="button" data-h="unselect">Vider la sélection</button></div>` : ""}
      ${found ? `<div class="h-found">${icon("search")} ${found.loading ? "Recherche" : `${found.items.length} résultat${found.items.length > 1 ? "s" : ""}`} pour « ${esc(found.q)} » dans les titres, descriptions et commentaires <button type="button" data-h="unfind">${icon("x")} effacer</button></div>` : ""}`;
  }

  /** Cartões de resumo (últimas 24 h) e alerta de falta de créditos. */
  function summary(items) {
    if (!items?.length) return "";
    const since = Date.now() - 86400_000;
    if (tab === "issues") {
      const done = items.filter((i) => i.status === "done" && new Date(i.activityAt) > since).length;
      const open = items.filter((i) => isOpenStatus(i.status)).length;
      const blocked = items.filter((i) => i.status === "blocked").length;
      const created = items.filter((i) => new Date(i.createdAt) > since).length;
      return `<div class="h-cards">${card(done, "terminés en 24 h")}${card(created, "créés en 24 h")}${card(open, "ouverts")}${card(blocked, "bloqués", blocked ? "bad" : "")}</div>`;
    }
    const at = (r) => r.createdAt ?? r.at;
    const day = items.filter((r) => new Date(at(r)) > since);
    const ok = day.filter((r) => RUN_ST[r.status]?.[1] === "ok").length;
    const bad = day.filter((r) => RUN_ST[r.status]?.[1] === "bad").length;
    const live = items.filter((r) => RUN_ST[r.status]?.[1] === "live").length;
    const rate = ok + bad ? Math.round((ok / (ok + bad)) * 100) : null;
    const credits = items.slice(0, 40).some((r) => /out of credits|sem cr[eé]dito/i.test(r.failure ?? r.error ?? ""));
    return `${credits ? `<div class="h-alert">${icon("triangle-alert")} Des exécutions récentes ont échoué avec le message « workspace is out of credits » : l’espace de travail Multica n’a plus de crédits. Demande à son propriétaire de recharger ; d’ici là, les tâches ne tournent pas.</div>` : ""}
      <div class="h-cards">${card(day.length, "exécutions en 24 h")}${card(ok, "terminées")}${card(bad, "échouées", bad ? "bad" : "")}${card(rate == null ? "—" : `${rate}%`, "taux de réussite")}${card(live, "en cours")}</div>`;
  }
  const card = (n, label, cls = "") => `<span class="h-card ${cls}"><b>${n}</b> ${label}</span>`;

  function match(text) {
    return !q || text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
  }

  function rowsRuns(items) {
    return items
      .filter((r) => filter === "all" || RUN_ST[r.status]?.[1] === filter)
      .filter((r) => match(`${agentOf(r.agentId)?.name ?? ""} ${r.issue?.identifier ?? ""} ${r.issue?.title ?? ""} ${r.by ?? ""} ${r.error ?? ""}`))
      .map((r) => {
        const [ic, cls, label] = RUN_ST[r.status] ?? ["•", "muted", r.status];
        const what = r.issue ? `<b>${esc(r.issue.identifier)}</b> ${esc(r.issue.title)}` : esc(r.kind === "chat" ? `Chat${r.by ? ` avec ${r.by}` : ""}` : (KIND[r.kind] ?? r.kind));
        return {
          at: r.createdAt,
          html: `<div class="h-row clickable" data-st="${cls}" ${r.issueId ? `data-open-issue="${esc(r.issueId)}"` : `data-open-run="${esc(r.id)}"`}>
            <span class="h-time">${hm(r.createdAt)}</span>
            <span class="h-st ${cls}" title="${esc(label)}">${ic} ${esc(label)}</span>
            <span class="h-what">${what}<small>${esc(KIND[r.kind] ?? r.kind ?? "")}${r.by ? ` · par ${esc(r.by)}` : ""}${r.completedAt ? ` · ${dur(r.startedAt ?? r.createdAt, r.completedAt)}` : ""}</small>
              ${r.error ? `<small class="h-err">${esc(r.error)}</small>` : ""}</span>
            ${who(r.agentId)}
          </div>`,
        };
      });
  }

  function rowsSchedules(items) {
    return items
      .filter((r) => filter === "all" || RUN_ST[r.status]?.[1] === filter)
      .filter((r) => match(`${r.title} ${agentOf(r.agentId)?.name ?? ""} ${r.failure ?? ""}`))
      .map((r) => {
        const [ic, cls, label] = RUN_ST[r.status] ?? ["•", "muted", r.status];
        return {
          at: r.at,
          html: `<div class="h-row ${r.issueId ? "clickable" : ""}" data-st="${cls}" ${r.issueId ? `data-open-issue="${esc(r.issueId)}"` : ""}>
            <span class="h-time">${hm(r.at)}</span>
            <span class="h-st ${cls}">${ic} ${esc(label)}</span>
            <span class="h-what"><button type="button" class="h-link" data-sched="${esc(r.scheduleId)}">${icon("alarm-clock")} ${esc(r.title)}</button>
              <small>${r.source === "manual" ? "lancement manuel" : r.source === "schedule" ? "par l’horaire" : esc(r.source ?? "")}${r.completedAt ? ` · ${dur(r.at, r.completedAt)}` : ""}</small>
              ${r.failure ? `<small class="h-err">${esc(r.failure)}</small>` : ""}</span>
            ${who(r.agentId)}
          </div>`,
        };
      });
  }

  function rowsIssues(items) {
    return items
      .filter((i) => filter === "all" || i.status === filter)
      .filter((i) => match(`${i.identifier} ${i.title} ${agentOf(i.assignee)?.name ?? ""}`))
      .map((i) => {
        const [label, cls] = [statusLabel(i.status), statusClass(i.status)];
        return {
          at: i.activityAt,
          html: `<div class="h-row clickable ${selected.has(i.id) ? "sel" : ""}" data-open-issue="${esc(i.id)}">
            <span class="h-time"><input type="checkbox" class="h-sel" data-sel="${esc(i.id)}" ${selected.has(i.id) ? "checked" : ""} aria-label="Sélectionner ${esc(i.identifier)}" /> ${hm(i.activityAt)}</span>
            <span class="h-st ${cls}">${esc(label)}</span>
            <span class="h-what"><b>${esc(i.identifier)}</b> ${esc(i.title)}<small>${i.createdAt ? `créé ${esc(dayKey(i.createdAt))} ${hm(i.createdAt)}` : ""}${i.match ? ` · trouvé dans ${i.match === "comment" ? "commentaire" : i.match === "description" ? "description" : "titre"}` : ""}</small></span>
            ${i.assignee ? who(i.assignee) : `<span class="muted">${i.assigneeType === "member" ? `${icon("user")} membre` : "—"}</span>`}
          </div>`,
        };
      });
  }

  function render() {
    const st = tab === "issues" && found ? { at: Date.now(), items: found.items } : loaded[source(tab)];
    const items = (st?.items ?? []).filter((r) => tab !== "chats" || r.kind === "chat");
    let body;
    if (loading && !st) body = `<p class="muted">Lecture de Multica… (la première lecture des exécutions peut prendre environ 20 s)</p>`;
    else if (st?.error) body = `<p class="error">Lecture impossible : ${esc(st.error)}</p>`;
    else {
      const rows = tab === "runs" || tab === "chats" ? rowsRuns(items) : tab === "schedules" ? rowsSchedules(items) : rowsIssues(items);
      if (!rows.length) body = `<p class="muted">Aucun résultat avec ce filtre.</p>`;
      else {
        // Agrupa por dia: Hoje, Ontem, …
        let last = "";
        body = rows
          .slice(0, 400)
          .map((r) => {
            const k = dayKey(r.at);
            const h = k !== last ? `<h3 class="h-day">${esc(dayLabel(r.at))}</h3>` : "";
            last = k;
            return h + r.html;
          })
          .join("");
      }
    }
    const more = tab === "issues" && !found && loaded.issues?.more
      ? `<button type="button" class="wide" data-h="more">${icon("chevron-down")} Charger 200 tickets plus anciens (actuellement ${items.length})</button>` : "";
    el.innerHTML = `<div class="h-wrap">${head(items)}${loading && st ? `<p class="muted">Actualisation…</p>` : ""}<div class="h-list">${body}</div>${more}</div>`;
  }

  el.addEventListener("click", async (e) => {
    const sel = e.target.closest(".h-sel");
    if (sel) {
      if (sel.checked) selected.add(sel.dataset.sel);
      else selected.delete(sel.dataset.sel);
      return render();
    }
    const b = e.target.closest("button");
    if (!b) {
      const row = e.target.closest("[data-open-issue], [data-open-run]");
      if (row?.dataset.openIssue) return onIssue(row.dataset.openIssue);
      if (row?.dataset.openRun) {
        const r = (loaded.runs?.items ?? []).find((x) => x.id === row.dataset.openRun);
        if (r) return onRun(r);
      }
      return;
    }
    if (b.dataset.h === "unselect") return selected.clear(), render();
    if (b.dataset.h === "more") {
      issuePages = Math.min(20, issuePages + 2);
      b.disabled = true;
      b.textContent = "Chargement…";
      return load(true);
    }
    if (b.dataset.h === "unfind") return (found = null), render();
    if (b.dataset.h === "bulk") {
      const status = el.querySelector(".h-bulk-status").value;
      if (!confirm(`Passer ${selected.size} ticket(s) à « ${statusLabel(status)} » ?`)) return;
      b.disabled = true;
      try {
        const r = await api("/api/manage/bulk-status", { ids: [...selected], status });
        toast(`${r.ok.length} mis à jour${r.failed.length ? `, ${r.failed.length} en échec` : ""}.`, !r.failed.length);
        selected.clear();
        found = null;
      } catch (err) {
        toast(`Échec : ${err.message}`, false);
      }
      return load(true);
    }
    if (b.dataset.h === "login") return login();
    if (b.dataset.h === "reload") return load(true);
    if (b.dataset.tab) {
      tab = b.dataset.tab;
      filter = "all";
      found = null;
      return load();
    }
    if (b.dataset.f) {
      filter = b.dataset.f;
      return render();
    }
    if (b.dataset.agent) return onAgent(b.dataset.agent);
    if (b.dataset.sched) return onSchedule(b.dataset.sched);
  });
  el.addEventListener("input", (e) => {
    if (!e.target.classList.contains("h-search")) return;
    q = e.target.value.trim();
    const pos = e.target.selectionStart;
    render();
    const inp = el.querySelector(".h-search");
    inp.focus();
    inp.setSelectionRange(pos, pos);
  });

  // Enter na aba Issues: busca no servidor (inclui descrições, comentários e concluídas).
  el.addEventListener("keydown", async (e) => {
    if (e.key !== "Enter" || !e.target.classList.contains("h-search") || tab !== "issues") return;
    const text = e.target.value.trim();
    if (text.length < 2) return;
    found = { q: text, items: [], loading: true };
    q = "";
    render();
    try {
      found = { q: text, items: (await api(`/api/manage/search?q=${encodeURIComponent(text)}`)).issues };
    } catch (err) {
      found = null;
      toast(`Échec de la recherche : ${err.message}`, false);
    }
    render();
  });

  return { load, render };
}
