// Painel de gestão de uma issue (ou de uma execução avulsa, como um chat):
// dados, status, prioridade, responsável, comentários, execuções com os passos,
// linha do tempo e consumo — e as ações (comentar chamando o agente, rodar de
// novo, cancelar execução, concluir/cancelar a issue).

import { icon } from "./icons.js";
import { api } from "./agent-panel.js";
import { LOCALE, TZ as ZONE } from "./locale.js";
import { statusLabel, statusOptions } from "./statuses.js";
import { guard } from "./readonly.js";
import { draftOf, keepDraft } from "./drafts.js";
import { createSender } from "./sender.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const TZ = { timeZone: ZONE };
const when = (d) => (d ? new Date(d).toLocaleString(LOCALE, { ...TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const dur = (a, b) => {
  if (!a || !b) return "";
  const s = Math.max(0, (new Date(b) - new Date(a)) / 1000);
  return s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
};
const fmtK = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n ?? 0));
const PRIORITY = { none: "Sans priorité", low: "Basse", medium: "Moyenne", high: "Haute", urgent: "Urgente" };
const LIVE = new Set(["queued", "dispatched", "running", "waiting_local_directory", "pending"]);
const RUN_LABEL = { completed: `${icon("circle-check")} Terminée`, failed: `${icon("circle-x")} Échouée`, cancelled: `${icon("circle-stop")} Annulée`, running: `${icon("hourglass")} En cours`, dispatched: `${icon("hourglass")} Démarrage`, queued: `${icon("clock")} En file` };
const ACTION = { created: "a créé", status_changed: "a changé le statut", assignee_changed: "a changé le responsable", priority_changed: "a changé la priorité", title_changed: "a changé le titre", description_changed: "a modifié la description" };

export function createIssueDrawer(el, { getData, getAuth, toast, onAgent, onFull = () => {}, onAssign = () => {}, onChanged = () => {} }) {
  let ref = null; // id ou identificador da issue aberta
  let run = null; // execução avulsa aberta (sem issue)
  let detail = null;
  let tab = "comments";
  const openSteps = new Map(); // runId → passos
  const draftKey = () => `ticket:${detail.issue.id}`;
  let failure = null;
  const sender = createSender({
    send: (text, { again, agent }) => api(`/api/issues/${detail.issue.id}/comment`, { text, again, ...(agent ? { agentId: agent.id, agentName: agent.name } : {}) }),
    onState: ({ busy, error }) => {
      failure = error;
      const b = el.querySelector("[data-m=comment]");
      if (b) b.disabled = busy;
    },
  });
  guard(el, getAuth);

  const agents = () => (getData()?.agents ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const agentOf = (id) => getData()?.agents.find((a) => a.id === id);
  const agentName = (id) => {
    const a = agentOf(id);
    return a?.name ?? "agent";
  };

  async function open(issueRef, wanted) {
    if (wanted) tab = wanted;
    const same = detail?.issue && [detail.issue.id, detail.issue.identifier].includes(issueRef); // relecture : on garde ce qui est affiché
    ref = issueRef;
    run = null;
    if (!same) (detail = failure = null), openSteps.clear();
    el.hidden = false;
    if (!same) render();
    let d;
    try {
      d = await api(`/api/manage/issues/${encodeURIComponent(issueRef)}`);
    } catch (e) {
      d = { error: e.message };
    }
    if (ref !== issueRef || el.hidden) return; // outra issue foi aberta (ou o painel fechou) enquanto carregava
    detail = d;
    render();
  }

  /** Execução sem issue (ex.: chat): mostra os passos direto. */
  async function openRun(r) {
    ref = null;
    run = r;
    detail = null;
    el.hidden = false;
    render();
    await loadSteps(r.id);
    if (run === r) render();
  }

  function close() {
    el.hidden = true;
    ref = run = detail = null;
  }

  async function loadSteps(runId) {
    try {
      openSteps.set(runId, (await api(`/api/runs/${encodeURIComponent(runId)}/messages`)).messages ?? []);
    } catch (e) {
      openSteps.set(runId, [{ type: "error", text: e.message }]);
    }
  }

  const steps = (runId) => {
    const list = openSteps.get(runId);
    if (!list) return `<p class="muted">Chargement des étapes…</p>`;
    if (!list.length) return `<p class="muted">Aucune étape enregistrée.</p>`;
    return `<div class="m-steps">${list
      .map((m) =>
        m.type === "text" ? `<div class="m-step text">${esc(m.text)}</div>`
        : m.type === "tool" ? `<div class="m-step tool">${icon("wrench")} <b>${esc(m.tool)}</b> <code>${esc(m.text)}</code></div>`
        : m.type === "result" ? `<div class="m-step result">${esc(m.text)}</div>`
        : m.type === "error" ? `<div class="m-step err">${esc(m.text)}</div>` : "")
      .join("")}</div>`;
  };

  /** Redessine sans perdre la phrase en cours, le curseur ni l'endroit où l'on lisait. */
  function render() {
    const at = el.contains(document.activeElement) && document.activeElement.matches("textarea") ? document.activeElement : null;
    const caret = at && [at.selectionStart, at.selectionEnd], top = el.scrollTop;
    draw();
    el.scrollTop = top;
    const box = at && el.querySelector(".m-reply textarea");
    if (box) box.focus({ preventScroll: true }), box.setSelectionRange(...caret);
  }
  function draw() {
    if (run) {
      el.innerHTML = `<button class="close" type="button" data-m="close" aria-label="Fermer">${icon("x")}</button>
        <div class="m-head"><h2>${run.kind === "chat" ? `${icon("message-circle")} Chat` : `${icon("play")} Exécution`} · ${esc(agentName(run.agentId))}</h2>
          <div class="muted">${esc(when(run.createdAt))}${run.by ? ` · par ${esc(run.by)}` : ""} · ${RUN_LABEL[run.status] ?? esc(run.status)}</div>
          ${run.about ? `<div class="m-ctx"><b>De quoi il s’agit</b>${esc(run.about)}</div>` : ""}
          ${run.now ? `<div class="m-ctx"><b>Maintenant</b>${esc(run.now)}</div>` : ""}
          <p class="muted small">Ici, une discussion Multica se lit sans pouvoir y répondre. Pour écrire à cet agent, ouvre sa fiche puis l’onglet « Conversation ».</p>
          <div class="m-actions">${LIVE.has(run.status) ? `<button type="button" class="danger" data-m="cancel-run" data-run="${esc(run.id)}">${icon("circle-stop")} Annuler l’exécution</button>` : ""}
            <button type="button" data-m="agent" data-agent="${esc(run.agentId)}">Ouvrir l’agent</button>
            <button type="button" data-m="run-reload">${icon("refresh-cw")} Actualiser les étapes</button></div></div>
        <div class="m-body">${steps(run.id)}</div>`;
      return;
    }
    if (!detail) {
      el.innerHTML = `<button class="close" type="button" data-m="close" aria-label="Fermer">${icon("x")}</button><p class="muted">Chargement ${esc(ref)}…</p>`;
      return;
    }
    if (detail.error) {
      el.innerHTML = `<button class="close" type="button" data-m="close" aria-label="Fermer">${icon("x")}</button><p class="error">Ouverture impossible : ${esc(detail.error)}</p>`;
      return;
    }
    const { issue: i, comments, runs, timeline, usage } = detail;
    const live = runs.find((r) => LIVE.has(r.status));
    const opts = (map, cur) => Object.entries(map).map(([k, v]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${esc(v)}</option>`).join("");
    const assigneeOpts =
      `<option value="">— sans responsable —</option>` +
      (i.assigneeType && i.assigneeType !== "agent" ? `<option value="__keep" selected>membre/équipe (actuel)</option>` : "") +
      agents().map((a) => `<option value="${esc(a.id)}" ${a.id === i.assignee ? "selected" : ""}>${esc(a.name)}</option>`).join("") +
      `<option value="__other">Une personne ou une équipe…</option>`;
    const tabs = [["comments", `${icon("message-circle")} Commentaires (${comments.length})`], ["runs", `${icon("clock")} Exécutions (${runs.length})`], ["timeline", `${icon("history")} Chronologie`], ["desc", `${icon("file-text")} Description`]];
    let body = "";
    if (tab === "comments") {
      body = (comments.length
        ? comments.map((c) => `<div class="m-comment ${c.authorType === "agent" ? "agent" : "member"}"><div class="m-meta">${c.authorType === "agent" ? esc(agentName(c.author)) : `membre`} · ${esc(when(c.at))}</div><div class="m-text">${esc(c.text)}</div></div>`).join("")
        : `<p class="muted">Aucun commentaire.</p>`) +
        `<div class="m-reply"><textarea name="text" rows="3" placeholder="Écris un commentaire ou une consigne…">${esc(draftOf(draftKey()))}</textarea>
          <label class="m-check"><input type="checkbox" name="wake" ${i.assignee ? "checked" : ""} ${i.assignee ? "" : "disabled"} /> appeler ${i.assignee ? esc(agentName(i.assignee)) : "le responsable"} (la mention réveille l’agent)</label>
          ${failure ? `<p class="error" role="alert">Commentaire non envoyé : ${esc(failure)}. Ton texte est gardé.</p>` : ""}
          <button type="button" class="primary" data-m="comment">${failure ? `${icon("refresh-cw")} Réessayer` : `${icon("message-circle")} Commenter`}</button></div>`;
    } else if (tab === "runs") {
      body = runs.length
        ? runs.map((r) => `<div class="m-run"><div class="m-run-head">
            <span>${RUN_LABEL[r.status] ?? esc(r.status)}</span><b>${esc(agentName(r.agentId))}</b>
            <small class="muted">${esc(when(r.createdAt))}${r.completedAt ? ` · ${dur(r.startedAt ?? r.createdAt, r.completedAt)}` : ""}</small></div>
            ${r.trigger ? `<small class="muted">${esc(r.trigger)}</small>` : ""}
            ${r.error ? `<small class="h-err">${esc(r.error)}</small>` : ""}
            <div class="m-actions"><button type="button" data-m="steps" data-run="${esc(r.id)}">${openSteps.has(r.id) ? `${icon("chevron-up")} Masquer les étapes` : `${icon("chevron-down")} Voir les étapes`}</button>
              ${LIVE.has(r.status) ? `<button type="button" class="danger" data-m="cancel-run" data-run="${esc(r.id)}">${icon("circle-stop")} Annuler</button>` : ""}</div>
            ${openSteps.has(r.id) ? steps(r.id) : ""}</div>`).join("")
        : `<p class="muted">Aucune exécution.</p>`;
    } else if (tab === "timeline") {
      body = timeline.length
        ? `<ul class="m-timeline">${timeline.map((e) => `<li><small>${esc(when(e.at))}</small> <b>${esc(e.actor)}</b> ${esc(ACTION[e.action] ?? e.action)}${e.to ? ` → ${esc(e.action === "status_changed" ? statusLabel(e.to) : e.to)}` : ""}</li>`).join("")}</ul>`
        : `<p class="muted">Aucun événement.</p>`;
    } else body = `<div class="m-desc">${esc(i.description) || '<span class="muted">Aucune description.</span>'}</div>`;

    el.innerHTML = `<button class="close" type="button" data-m="close" aria-label="Fermer">${icon("x")}</button>
      <div class="m-head">
        <h2><span class="m-id">${esc(i.identifier)}</span> ${esc(i.title)} <button type="button" class="m-edit" data-m="title" title="Modifier le titre">${icon("pencil")}</button></h2>
        <div class="muted small">créé ${esc(when(i.createdAt))} · mis à jour ${esc(when(i.updatedAt))}${usage ? ` · ${usage.runs} exécutions · ${fmtK(usage.input + usage.cacheRead)} tokens lus, ${fmtK(usage.output)} écrits` : ""}</div>
        <div class="m-fields">
          <label>Statut<select data-m="status">${opts(Object.fromEntries(statusOptions()), i.status)}</select></label>
          <label>Priorité<select data-m="priority">${opts(PRIORITY, i.priority)}</select></label>
          <label>Responsable<select data-m="assign">${assigneeOpts}</select></label>
          <label>Échéance<input type="date" data-m="due" value="${esc((i.dueDate ?? "").slice(0, 10))}" /></label>
        </div>
        <div class="m-actions">
          ${i.assigneeType === "agent" ? `<button type="button" data-m="rerun">${icon("repeat-2")} Relancer</button>` : ""}
          ${live ? `<button type="button" class="danger" data-m="cancel-run" data-run="${esc(live.id)}">${icon("circle-stop")} Annuler l’exécution en cours</button>` : ""}
          ${i.status !== "done" ? `<button type="button" class="primary" data-m="set" data-status="done">${icon("circle-check")} Terminer</button>` : ""}
          ${i.status !== "cancelled" ? `<button type="button" class="danger" data-m="set" data-status="cancelled">${icon("ban")} Annuler le ticket</button>` : ""}
          ${i.assignee && agentOf(i.assignee) ? `<button type="button" data-m="agent" data-agent="${esc(i.assignee)}">Ouvrir l’agent</button>` : ""}
          <button type="button" data-m="full" title="Sous-tickets, étiquettes, propriétés, dépendances, réveils, pull requests…">Toutes les actions</button>
          <button type="button" data-m="reload" title="Actualiser" aria-label="Actualiser">${icon("refresh-cw")}</button>
        </div>
      </div>
      <div class="m-tabs">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join("")}</div>
      <div class="m-body">${body}</div>`;
  }

  /** Executa uma ação, avisa e recarrega o detalhe. */
  async function act(fn, ok) {
    try {
      await fn();
      toast(ok);
      onChanged();
      if (ref && !el.hidden) await open(ref);
    } catch (e) {
      toast(`Échec : ${e.message}`, false);
      if (ref) render();
    }
  }

  el.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.m === "close") return close();
    if (d.tab) return (tab = d.tab), render();
    if (d.m === "reload") return ref && open(ref);
    if (d.m === "run-reload" && run) {
      openSteps.delete(run.id);
      render();
      await loadSteps(run.id);
      return render();
    }
    if (d.m === "comment") return comment();
    if (d.m === "title") {
      const t = prompt("Nouveau titre :", detail.issue.title);
      if (t == null || !t.trim() || t.trim() === detail.issue.title) return;
      return act(() => api(`/api/manage/issues/${detail.issue.id}/edit`, { title: t.trim() }), "Titre mis à jour.");
    }
    if (d.m === "agent") return onAgent(d.agent);
    if (d.m === "full") return onFull(detail.issue.id);
    if (d.m === "steps") {
      if (openSteps.has(d.run)) openSteps.delete(d.run);
      else {
        openSteps.set(d.run, undefined); // aberto, carregando
        render();
        await loadSteps(d.run);
      }
      return render();
    }
    const id = detail?.issue?.id;
    if (d.m === "cancel-run" && confirm("Annuler cette exécution ? L’agent est interrompu.")) {
      return act(() => api(`/api/runs/${encodeURIComponent(d.run)}/cancel`, {}), "Exécution annulée.").then(() => run && openRun({ ...run, status: "cancelled" }));
    }
    if (d.m === "rerun" && confirm(`Lancer ${detail.issue.identifier} de nouveau avec ${agentName(detail.issue.assignee)}?`)) {
      return act(() => api(`/api/issues/${id}/rerun`, {}), "Remis en file.");
    }
    if (d.m === "set" && confirm(`${d.status === "done" ? "Terminer" : "Annuler"} ${detail.issue.identifier}?`)) {
      return act(() => api(`/api/issues/${id}/status`, { status: d.status }), d.status === "done" ? "Ticket terminé." : "Ticket annulé.");
    }
  });

  el.addEventListener("change", (e) => {
    const s = e.target.closest("select[data-m], input[data-m]");
    if (!s || !detail?.issue) return;
    if (s.dataset.m === "due" && !s.value) return act(() => api("/api/board/move", { id: detail.issue.id, set: { due: null } }), "Échéance retirée.");
    if (s.dataset.m === "due") return act(() => api(`/api/manage/issues/${detail.issue.id}/edit`, { dueDate: s.value }), s.value ? `Échéance : ${s.value.split("-").reverse().join("/")}.` : "Échéance retirée.");
    const id = detail.issue.id;
    if (s.dataset.m === "status") {
      if (["done", "cancelled"].includes(s.value) && !confirm(`Passer ${detail.issue.identifier} à « ${statusLabel(s.value)} » ?`)) return render();
      return act(() => api(`/api/issues/${id}/status`, { status: s.value }), `Statut : ${statusLabel(s.value)}.`);
    }
    if (s.dataset.m === "priority") return act(() => api(`/api/manage/issues/${id}/priority`, { priority: s.value }), `Priorité : ${PRIORITY[s.value]}.`);
    if (s.dataset.m === "assign" && s.value === "__other") return render(), onAssign(detail.issue);
    if (s.dataset.m === "assign" && s.value !== "__keep") {
      const label = s.value ? agentName(s.value) : "personne";
      if (!confirm(`Attribuer ${detail.issue.identifier} à ${label} ?${s.value ? " Cela peut lancer une exécution." : ""}`)) return render();
      return act(() => api(`/api/manage/issues/${id}/assign`, { agentId: s.value || null }), `Attribué à ${label}.`);
    }
  });

  el.addEventListener("input", (e) => e.target.matches(".m-reply textarea") && keepDraft(draftKey(), e.target.value));
  async function comment() {
    const box = el.querySelector(".m-reply textarea");
    const text = box.value.trim();
    if (!text) return box.focus();
    const i = detail.issue;
    const wake = el.querySelector(".m-reply [name=wake]")?.checked && i.assignee;
    const out = await sender.submit(draftKey(), box.value, { agent: wake ? { id: i.assignee, name: agentOf(i.assignee)?.name ?? "agent" } : null });
    if (!out) return failure && detail?.issue?.id === i.id ? render() : undefined;
    toast(wake ? "Commentaire envoyé et agent appelé." : "Commentaire envoyé.");
    onChanged();
    if (detail?.issue?.id === i.id && !el.hidden) await open(i.id);
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !el.hidden && !e.target.closest?.("textarea, input") && !document.querySelector("dialog[open]")) close();
  });

  return { open, openRun, close };
}
