import { icon } from "./icons.js";
import { face } from "./faces.js";
import { isMuslim, setWear, wearOf } from "./muslim.js";
import { HATS, OUTFITS, choiceOf, setClothes } from "./wardrobe.js";
import { LOCALE, TZ } from "./locale.js";
import { READ_ONLY, canSee, guard } from "./readonly.js";
import { statusLabel, statusOptions } from "./statuses.js";
import { winsLine } from "./wins.js";
import { bindDraft, failed } from "./sender.js";
import { dropDraft } from "./drafts.js";
import { createTray, uploadAll } from "./attach.js";
import { WAITS, isOff } from "./work.js";
import { reach, refusal } from "./reach.js";

// Painel do agente: resumo público e, depois do login, histórico de runs
// (com os passos de cada uma), issues atribuídas e ações.

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const RUN_STATUS = {
  running: `${icon("play")} en cours`,
  dispatched: `${icon("send")} envoyée`,
  queued: `${icon("hourglass")} en file`,
  completed: `${icon("circle-check")} terminée`,
  failed: `${icon("circle-x")} échouée`,
  cancelled: `${icon("circle-stop")} annulée`,
};
const STATE_LABEL = { working: "Au travail", blocked: "Bloqué", idle: "Disponible", offline: "Hors ligne" };

function ago(iso) {
  if (!iso) return "";
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return "maintenant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 48 * 60) return `il y a ${Math.round(min / 60)} h`;
  return `il y a ${Math.round(min / 1440)} j`;
}
function duration(a, b) {
  if (!a) return "";
  const s = Math.round(((b ? new Date(b) : Date.now()) - new Date(a)) / 1000);
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`;
}

/** Le numéro et le titre d'un ticket, qui ouvrent sa fiche (voir le clic sur [data-wrun] dans app.js). */
const ticketHtml = (i) => {
  const text = `<b>${esc(i.identifier)}</b> ${esc(i.title)}`;
  return i.id ? `<button type="button" class="link" data-wrun="" data-wissue="${esc(i.id)}" title="Ouvrir le ticket">${text}</button>` : text;
};
/** Le serveur fait commencer ses erreurs par « Échec : » ; chaque écran a déjà son propre début, on ne garde donc que la raison. */
export const plainError = (text) => String(text).replace(/^Échec : (.)/, (_, c) => c.toUpperCase());

export async function api(path, body, { keepalive = false } = {}) {
  const res = await reach(path, {
    method: body ? "POST" : "GET",
    credentials: "same-origin",
    headers: body ? { "content-type": "application/json", "x-painel": "1" } : {},
    body: body ? JSON.stringify(body) : undefined, keepalive, // vrai : la demande survit à la fermeture de la page
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error ? plainError(json.error) : refusal(res.status)), { status: res.status, gone: json.gone === true });
  return json;
}

export function createAgentPanel(el, { getAgent, getAgents = () => [], onClose, onAuthChange, onChanged = () => {}, onMeet = () => {}, onWear = () => {}, onFollow = () => {}, onChat = () => {}, usageLine = () => "", onUsage = () => {} }) {
  let cleanup = () => {};
  let agentId = null;
  let tab = "activity";
  let auth = { enabled: false, auth: false };
  let activity = null;
  let poller = null;
  const openRuns = new Set();

  el.innerHTML = `<button class="close" type="button" aria-label="Fermer">${icon("x")}</button><div class="head"></div><div class="body"></div>`;
  const head = el.querySelector(".head");
  const body = el.querySelector(".body");
  el.querySelector(".close").onclick = () => onClose();
  guard(el, () => auth);
  head.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (handleFailAction(b)) return;
    if (b.dataset.act === "wear") {
      setWear(agentId, b.dataset.wear);
      renderHead();
      return onWear();
    }
    if (b.dataset.act === "usage") return onUsage();
    if (b.dataset.act === "say") return onChat(agentId);
    if (b.dataset.act === "follow" || b.dataset.act === "eyes") return onFollow(agentId, b.dataset.act === "eyes");
    if (b.dataset.act === "meet" || b.dataset.act === "talk") return onMeet(agentId, b.dataset.act === "talk");
    if (b.dataset.act === "rerun" && confirm(`Lancer ${b.dataset.label} de nouveau avec cet agent ?`)) {
      actRaw(() => api(`/api/issues/${b.dataset.issue}/rerun`, {}), `${b.dataset.label} remis en file.`);
    }
  });

  head.addEventListener("change", (e) => {
    const { clothes } = e.target.dataset;
    if (!clothes) return;
    setClothes(agentId, wearOf(getAgent(agentId)), clothes, e.target.value);
    renderHead(true);
    head.querySelector(`[data-clothes="${clothes}"]`)?.focus();
    onWear();
  });

  /** Barbe ou hijab, puis la tenue et la coiffe. */
  function clothesRow(a) {
    const wear = wearOf(a), c = choiceOf(a.id, wear);
    const pick = (part, label, list) => `<label>${label}<select data-clothes="${part}">${[["auto", "Au hasard"], ...list].map(([k, l]) => `<option value="${k}"${c[part] === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>`;
    return `<div class="wear" role="group" aria-label="Barbe ou hijab">${[["barbe", "Barbe"], ["hijab", "Hijab"]].map(([k, l]) => `<button type="button" data-act="wear" data-wear="${k}" aria-pressed="${wear === k}">${l}</button>`).join("")}</div>
      <div class="clothes">${pick("outfit", "Tenue", OUTFITS[wear])}${wear === "barbe" ? pick("hat", "Coiffe", HATS) : ""}</div>`;
  }

  let drawn = "";
  /** L'en-tête suit l'agent en direct, sans jamais fermer une liste que l'on est en train d'utiliser. */
  function renderHead(force = false) {
    const a = getAgent(agentId);
    if (!a || (!force && document.activeElement?.matches("select") && head.contains(document.activeElement))) return;
    const html = `
      <h2>${face(a, "big")}<span>${esc(a.name)}</span></h2>
      <div class="meta"><span class="dot ${a.state}"></span> ${STATE_LABEL[a.state]} · ${esc(a.machine)} · ${esc(a.provider)}${a.squad ? ` · ${esc(a.squad)}${a.leader ? " (chef)" : ""}` : ""}</div>
      <div class="meta">${a.today?.runs ? `<b>${a.today.runs}</b> exécution${a.today.runs > 1 ? "s" : ""} aujourd’hui · ${a.today.ok} terminée${a.today.ok > 1 ? "s" : ""}${a.today.failed ? ` · ${a.today.failed} en échec` : ""}${a.today.lastAt ? ` · dernière à ${new Date(a.today.lastAt).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}` : ""}` : "N’a encore rien fait aujourd’hui"}${a.review ? ` · ${a.review} en revue` : ""}</div>
      ${winsLine(a.wins) ? `<div class="meta wins">${icon("trophy")} ${esc(winsLine(a.wins, isMuslim()))}</div>` : ""}
      ${isMuslim() ? clothesRow(a) : ""}
      ${usageLine(agentId)}
      <div class="head-actions">
        <button type="button" data-act="say" title="Lui parler, sans créer de ticket">${icon("message-circle")} Discuter</button>
        <button type="button" data-act="follow" title="La caméra accompagne cet agent partout">${icon("locate-fixed")} Suivre</button>
        <button type="button" data-act="eyes" title="Voir ce que cet agent voit">${icon("eye")} Voir par ses yeux</button></div>
      ${canSee(auth) ? `<div class="head-actions">
        <button type="button" data-act="talk" title="Ouvre une conversation entre cet agent et un autre, dans le même fil">${icon("messages-square")} Le faire discuter avec un autre</button>
        <button type="button" data-act="meet" title="Réunion de plusieurs agents sur une même tâche">${icon("users-round")} Appeler en réunion</button></div>` : ""}
      ${a.work.length ? `<div class="section-title">Maintenant${a.work.length > 1 ? ` · ${a.work.filter((w) => !w.queued).length} en même temps` : ""}</div>${a.work.map((w) => `<div class="item clickable" data-wrun="${esc(w.id ?? "")}" data-wissue="${esc(w.issue?.id ?? "")}" data-wagent="${esc(a.id)}" title="Voir le détail">${w.queued ? icon("clock") : w.kind === "chat" ? icon("message-circle") : w.kind === "autopilot" ? icon("alarm-clock") : icon("clipboard-list")} ${w.issue ? `<b>${esc(w.issue.identifier)}</b> ${esc(w.issue.title)}${w.issue.project ? ` <small>· ${icon("folder")} ${esc(w.issue.project)}</small>` : ""}` : esc(w.about || w.label || w.kind)} <small>· ${w.queued ? "en file" : ago(w.startedAt)}${w.by ? ` · par ${esc(w.by)}` : ""}</small>${w.issue && w.about ? `<div class="sub">${icon("file-text")} ${esc(w.about)}</div>` : ""}${w.now ? `<div class="sub">${icon("pencil")} ${esc(w.now)}</div>` : ""}</div>`).join("")}` : ""}
      ${a.blocked.length ? `<div class="section-title">En attente (${a.blocked.length} bloqué${a.blocked.length > 1 ? "s" : ""})</div>${a.blocked
        .map((b) => `<div class="item pend"><div>${ticketHtml(b)}</div>${canSee(auth) && b.id ? `<div class="run-actions">
            <button type="button" class="primary" data-act="issue-status" data-status="done" data-issue="${b.id}" data-label="${esc(b.identifier)}">${icon("circle-check")} Terminer</button>
            <button type="button" data-act="issue-status" data-status="todo" data-issue="${b.id}" data-label="${esc(b.identifier)}">${icon("undo-2")} Remettre en file</button>
            <button type="button" data-act="rerun" data-issue="${b.id}" data-label="${esc(b.identifier)}">${icon("repeat-2")} Relancer</button>
            <button type="button" class="danger" data-act="issue-status" data-status="cancelled" data-issue="${b.id}" data-label="${esc(b.identifier)}">${icon("ban")} Annuler</button></div>` : ""}</div>`)
        .join("")}` : ""}
      ${a.description ? `<p class="desc">${esc(a.description)}</p>` : ""}`;
    if (html === drawn) return;
    const at = head.contains(document.activeElement) ? document.activeElement : null; // le bouton utilisé garde la main
    const key = at && Object.entries(at.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join("");
    (head.innerHTML = html), (drawn = html);
    if (key) head.querySelector(key)?.focus({ preventScroll: true });
  }

  /** Botões para uma execução que falhou: resolver a issue ou arquivar a falha. */
  function failActions(runId, issue, acked) {
    const iss = issue
      ? `<button type="button" class="primary" data-act="issue-status" data-status="done" data-issue="${issue.id}" data-label="${esc(issue.identifier)}">${icon("circle-check")} Terminer le ticket</button>
         <button type="button" class="danger" data-act="issue-status" data-status="cancelled" data-issue="${issue.id}" data-label="${esc(issue.identifier)}">${icon("ban")} Annuler le ticket</button>`
      : "";
    return `${iss}<button type="button" data-act="ack" data-run="${runId}" data-ack="${acked ? "0" : "1"}">${acked ? `${icon("undo-2")} Désarchiver l’échec` : `${icon("archive")} Archiver l’échec`}</button>`;
  }

  const STATUS_MSG = { done: "terminé", cancelled: "annulé", todo: "remis en file", in_progress: "en cours" };
  /** Change le statut d'un ticket de cet agent, après avoir dit qui se mettra au travail. Rend faux si on renonce. */
  async function toStatus(anchor, ticket, status, done) {
    const go = await import("./starters.js").then((m) => m.confirmStatus(anchor, { tickets: [{ ...ticket, owner: `agent:${agentId}` }], status, agents: getAgents() }), () => flash("Rien n’a changé : la page n’a pas pu se charger. Réessaie.", false));
    if (go) await actRaw(() => api(`/api/issues/${ticket.id}/status`, { status, ...(go.noStart ? { noStart: true } : {}) }), done);
    return Boolean(go);
  }
  /** Trata os botões de falha/pendência (no cabeçalho ou no corpo). Retorna true se tratou. */
  function handleFailAction(b) {
    const { act: kind, run, issue, label, status } = b.dataset;
    if (kind === "issue-status") {
      // Remettre en file peut lancer un agent : on dit lequel. Le projet d'un ticket bloqué n'est pas connu ici.
      if (status === "todo") {
        const known = activity?.issues?.find((i) => i.id === issue);
        toStatus(b, { id: issue, identifier: label, status: "blocked", project: known?.project, by: known?.by }, status, `${label} ${STATUS_MSG[status]}.`);
        return true;
      }
      const verb = { done: "Terminer", cancelled: "Annuler" }[status] ?? status;
      if (!confirm(`${verb} ${label} ?`)) return true;
      actRaw(() => api(`/api/issues/${issue}/status`, { status }), `${label} ${STATUS_MSG[status] ?? status}.`);
      return true;
    }
    if (kind === "ack") {
      const on = b.dataset.ack === "1";
      actRaw(() => api("/api/acks", { id: run, ack: on }), on ? "Échec archivé : il ne figure plus en attente." : "Échec désarchivé.");
      return true;
    }
    return false;
  }

  function renderBody() {
    clearInterval(poller);
    cleanup();
    cleanup = () => {};
    if (!auth.enabled && !auth.read) {
      body.innerHTML = `<p class="muted">L’historique et les actions sont désactivés sur ce serveur (aucun mot de passe administrateur défini).</p>`;
      return;
    }
    if (!canSee(auth)) {
      body.innerHTML = `<button type="button" class="primary wide" data-act="login">${icon("lock")} Se connecter pour voir l’historique et les actions</button>`;
      return;
    }
    body.innerHTML = `
      <div class="tabs" role="tablist">
        ${[["activity", `${icon("history")} Activité`], ["chat", `${icon("message-circle")} Conversation`], ["chats", `${icon("messages-square")} Chats`], ["issues", `${icon("clipboard-list")} Tickets`], ["new", `${icon("plus")} Tâche`], ["look", `${icon("shirt")} Tenue`], ["config", `${icon("sliders-horizontal")} Configurer`]]
          .map(([k, l]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}">${l}</button>`)
          .join("")}
      </div>
      <div class="tab-body"></div>`;
    const tb = body.querySelector(".tab-body");
    if (tab === "new") return renderNew(tb);
    const extra = { chat: "renderConversation", chats: "renderChats", config: "renderConfig", look: "renderLook" }[tab];
    if (extra) {
      const a = getAgent(agentId);
      let left = false, end = null; // l'onglet peut changer avant que son code soit arrivé
      cleanup = () => ((left = true), end?.());
      import("./agent-extra.js").then((m) => left || (end = m[extra](tb, { agent: a, api, flash, onChanged: (info) => onChanged(agentId, info) }) ?? null), () => left || (tb.innerHTML = `<p class="error">Cet onglet n’a pas pu se charger. Réessaie.</p>`));
      return;
    }
    if (!activity) {
      tb.innerHTML = `<p class="muted">Chargement…</p>`;
      loadActivity();
      return;
    }
    if (activity.error) {
      tb.innerHTML = `<p class="error">${esc(activity.error)}</p><button type="button" data-act="reload">Réessayer</button>`;
      return;
    }
    if (tab === "activity") renderActivity(tb);
    else renderIssues(tb);
  }

  function renderActivity(tb) {
    const runs = activity.runs;
    tb.innerHTML =
      `<div class="toolbar"><small class="muted">${runs.length} dernières exécutions</small><button type="button" data-act="reload">${icon("refresh-cw")} Actualiser</button></div>` +
      (runs.length
        ? runs
            .map((r) => {
              const live = ["running", "dispatched", "queued"].includes(r.status);
              const what = r.issue ? ticketHtml(r.issue) : r.kind === "chat" ? `Chat${r.by ? ` avec ${esc(r.by)}` : ""}` : esc(r.kind);
              const failed = r.status === "failed";
              return `<div class="run ${live ? "live" : ""} ${failed ? (r.acked ? "acked" : "failed") : ""}" data-run="${r.id}">
                <div class="run-top"><span class="pill">${RUN_STATUS[r.status] ?? esc(r.status)}${failed && r.acked ? ` · ${icon("archive")} archivé` : ""}</span><small class="muted">${[ago(r.createdAt), duration(r.startedAt, r.completedAt)].filter(Boolean).join(" · ")}</small></div>
                <div class="run-what">${what}</div>
                ${r.error ? `<div class="error small">${esc(r.error)}</div>` : ""}
                <div class="run-actions">
                  <button type="button" data-act="steps" data-run="${r.id}">${openRuns.has(r.id) ? `${icon("chevron-up")} Masquer les étapes` : `${icon("chevron-down")} Voir les étapes`}</button>
                  ${live ? `<button type="button" class="danger" data-act="cancel" data-run="${r.id}">${icon("circle-stop")} Annuler</button>` : ""}
                  ${r.issue && !live ? `<button type="button" data-act="rerun" data-issue="${r.issue.id}" data-label="${esc(r.issue.identifier)}">${icon("repeat-2")} Relancer</button>` : ""}
                  ${failed ? failActions(r.id, r.issue, r.acked) : ""}
                </div>
                <div class="steps" ${openRuns.has(r.id) ? "" : "hidden"}></div>
              </div>`;
            })
            .join("")
        : `<p class="muted">Aucune exécution récente.</p>`);
    for (const id of openRuns) loadSteps(id);
    // Enquanto houver run ao vivo aberta, atualiza os passos a cada 6 s.
    if (runs.some((r) => openRuns.has(r.id) && ["running", "dispatched", "queued"].includes(r.status))) {
      poller = setInterval(() => {
        for (const id of openRuns) loadSteps(id);
      }, 6000);
    }
  }

  async function loadSteps(runId) {
    const box = body.querySelector(`.run[data-run="${runId}"] .steps`);
    if (!box) return;
    if (!box.innerHTML) box.innerHTML = `<p class="muted">Chargement des étapes…</p>`;
    try {
      const { messages } = await api(`/api/runs/${runId}/messages`);
      const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 10;
      box.innerHTML = messages.length
        ? messages
            .map((m) =>
              m.type === "text"
                ? `<div class="step text">${icon("message-circle")} ${esc(m.text)}</div>`
                : m.type === "tool"
                  ? `<div class="step tool">${icon("wrench")} <b>${esc(m.tool)}</b> <code>${esc(m.text)}</code></div>`
                  : m.type === "result"
                    ? `<details class="step result"><summary>résultat</summary><pre>${esc(m.text)}</pre></details>`
                    : "",
            )
            .join("")
        : `<p class="muted">Aucune étape enregistrée (les discussions ne gardent pas toujours leurs messages).</p>`;
      if (atBottom) box.scrollTop = box.scrollHeight;
    } catch (e) {
      box.innerHTML = `<p class="error">${esc(e.message)}</p>`;
    }
  }

  function renderIssues(tb) {
    const issues = activity.issues;
    tb.innerHTML =
      `<div class="toolbar"><small class="muted">Tickets attribués (${issues.length} plus récents)</small><button type="button" data-act="reload">${icon("refresh-cw")} Actualiser</button></div>` +
      (issues.length
        ? issues
            .map(
              (i) => `<div class="issue" data-issue="${i.id}">
                <div>${ticketHtml(i)}</div>
                <div class="issue-actions">
                  <select data-act="status" data-issue="${i.id}" data-label="${esc(i.identifier)}" aria-label="Statut de ${esc(i.identifier)}">
                    ${statusOptions().map(([k, l]) => `<option value="${k}" ${k === i.status ? "selected" : ""}>${esc(l)}</option>`).join("")}
                  </select>
                  <button type="button" data-act="instruct" data-issue="${i.id}">${icon("message-circle")} Donner une consigne</button>
                  <button type="button" data-act="rerun" data-issue="${i.id}" data-label="${esc(i.identifier)}">${icon("repeat-2")} Relancer</button>
                </div>
                <form class="instruct" data-issue="${i.id}" hidden>
                  <textarea required rows="3" placeholder="Que doit faire l’agent sur ce ticket ?"></textarea>
                  <button type="submit" class="primary">Envoyer à l’agent</button>
                </form>
              </div>`,
            )
            .join("")
        : `<p class="muted">Aucun ticket attribué.</p>`);
    for (const f of tb.querySelectorAll("form.instruct")) bindDraft(f.querySelector("textarea"), `ticket:${f.dataset.issue}`);
  }

  function renderNew(tb) {
    const a = getAgent(agentId);
    tb.innerHTML = `<form class="new-task">
        <label>Titre<input name="title" required maxlength="200" placeholder="Ex. : Rapport hebdomadaire des prospects" /></label>
        <label>Consignes<textarea name="prompt" required rows="7" placeholder="Décris la tâche pour ${esc(a?.name ?? "l’agent")}…"></textarea></label>
        <div class="x-files"><button type="button" data-join>${icon("paperclip")} Joindre une image ou un fichier</button> <small class="muted">ou colle-la dans les consignes</small><div class="tk-tray" hidden></div></div>
        <button type="submit" class="primary wide">${icon("send")} Créer la tâche et la lancer</button>
        <p class="muted small">Crée un ticket attribué à l’agent${isOff(a) ? `. ${WAITS}` : " ; l’exécution démarre aussitôt."}</p>
        <div class="result"></div>
      </form>`;
    const form = tb.querySelector("form");
    form.tray = createTray({ tray: form.querySelector(".tk-tray"), field: form.elements.prompt, drop: form, toast: flash });
    form.querySelector("[data-join]").addEventListener("click", form.tray.choose);
    bindDraft(tb.querySelector("[name=title]"), `agent:${agentId}:titre`);
    bindDraft(tb.querySelector("[name=prompt]"), `agent:${agentId}:tache`);
  }

  async function loadActivity() {
    const id = agentId;
    if (!id) return;
    try {
      const a = await api(`/api/agents/${id}/activity`);
      if (id !== agentId) return;
      activity = a;
    } catch (e) {
      if (e.status === 401) {
        auth.auth = false;
        onAuthChange(auth);
      }
      activity = { error: e.message };
    }
    renderBody();
  }

  function flash(msg, ok = true) {
    const t = document.createElement("div");
    t.className = `toast ${ok ? "" : "bad"}`;
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }

  async function act(fn, okMsg) {
    return actRaw(fn, okMsg);
  }

  async function actRaw(fn, okMsg) {
    try {
      await fn();
      flash(okMsg);
      activity = null;
      renderBody();
      onChanged(agentId);
    } catch (e) {
      flash(e.message, false);
    }
  }

  body.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act], [data-tab]");
    if (!b || b.tagName === "SELECT") return;
    if (b.dataset.tab) {
      tab = b.dataset.tab;
      return renderBody();
    }
    const { act: kind, run, issue, label } = b.dataset;
    if (kind === "login") return login();
    if (handleFailAction(b)) return;
    if (kind === "reload") {
      activity = null;
      return renderBody();
    }
    if (kind === "steps") {
      if (openRuns.has(run)) openRuns.delete(run);
      else openRuns.add(run);
      return renderActivity(body.querySelector(".tab-body"));
    }
    if (kind === "cancel" && confirm("Annuler cette exécution ? L’agent est interrompu aussitôt.")) {
      return act(() => api(`/api/runs/${run}/cancel`, {}), "Exécution annulée.");
    }
    if (kind === "rerun" && confirm(`Lancer ${label} de nouveau avec cet agent ?`)) {
      return act(() => api(`/api/issues/${issue}/rerun`, {}), `${label} remis en file.`);
    }
    if (kind === "instruct") {
      const f = body.querySelector(`form.instruct[data-issue="${issue}"]`);
      f.hidden = !f.hidden;
      if (!f.hidden) f.querySelector("textarea").focus();
    }
  });

  body.addEventListener("change", (e) => {
    const s = e.target.closest('select[data-act="status"]');
    if (!s) return;
    const ticket = activity.issues.find((i) => i.id === s.dataset.issue);
    toStatus(s, ticket, s.value, `${s.dataset.label} : ${statusLabel(s.value)}.`).then((sent) => sent || (s.value = ticket.status));
  });

  body.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      if (f.classList.contains("new-task")) {
        const to = agentId; // on peut ouvrir un autre agent pendant l’envoi
        const { issue } = await api(`/api/agents/${to}/task`, { title: f.elements.title.value, prompt: f.elements.prompt.value, files: await uploadAll(f.tray.files) });
        f.tray.set([]);
        dropDraft(`agent:${to}:titre`), dropDraft(`agent:${to}:tache`);
        f.querySelector(".result").innerHTML = `<p class="ok">${icon("circle-check")} Créé : <b>${esc(issue.identifier)}</b>. ${isOff(getAgent(to)) ? WAITS : "L’agent a déjà reçu la tâche."} <button type="button" class="link" data-wrun="" data-wissue="${esc(issue.id)}">Ouvrir le ticket</button></p>`;
        f.reset();
        activity = null;
      } else if (f.classList.contains("instruct")) {
        const a = getAgent(agentId);
        const { refused } = await api(`/api/issues/${f.dataset.issue}/comment`, { text: f.querySelector("textarea").value, agentId, agentName: a?.name });
        dropDraft(`ticket:${f.dataset.issue}`);
        flash(refused ? "Consigne envoyée, mais Multica n’a pas voulu réveiller cet agent." : isOff(a) ? `Consigne envoyée. ${WAITS}` : "Consigne envoyée ; l’agent a été réveillé.", !refused);
        f.reset();
        f.hidden = true;
      }
    } catch (err) {
      flash(failed(err), false);
    } finally {
      btn.disabled = false;
    }
  });

  async function login() {
    if (!auth.enabled) return flash(`${READ_ONLY}.`, false); // pas de mot de passe sur ce serveur : rien à saisir
    const dlg = document.createElement("dialog");
    dlg.className = "login";
    dlg.innerHTML = `<form method="dialog">
        <h3>Se connecter au panneau</h3>
        <input type="password" name="password" autocomplete="current-password" required placeholder="Mot de passe administrateur" />
        <p class="error small" hidden></p>
        <div class="row"><button value="cancel" formnovalidate type="submit">Annuler</button><button class="primary" value="ok" type="submit">Se connecter</button></div>
      </form>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    const form = dlg.querySelector("form");
    form.addEventListener("submit", async (e) => {
      if (e.submitter?.value !== "ok") return dlg.close();
      e.preventDefault();
      try {
        await api("/api/login", { password: form.password.value });
        auth = await api("/api/me");
        onAuthChange(auth);
        dlg.close();
        activity = null;
        if (agentId) renderBody();
      } catch (err) {
        const p = form.querySelector(".error");
        p.hidden = false;
        p.textContent = err.message;
      }
    });
    dlg.addEventListener("close", () => dlg.remove());
  }

  return {
    async init() {
      auth = await api("/api/me").catch(() => ({ enabled: false, auth: false }));
      onAuthChange(auth);
      return auth;
    },
    login,
    get auth() {
      return auth;
    },
    async logout() {
      await api("/api/logout", {}).catch(() => {});
      auth = { ...auth, auth: false };
      onAuthChange(auth);
      if (agentId) renderBody();
    },
    /** Abre o painel do agente já numa aba (ex.: "new", "chat"). */
    showTab(id, t) {
      this.show(id);
      if (!id) return;
      tab = t;
      renderBody();
    },
    show(id) {
      if (id !== agentId) {
        agentId = id;
        activity = null;
        openRuns.clear();
        tab = "activity";
      }
      el.hidden = !id;
      if (!id) {
        cleanup();
        cleanup = () => {};
        return clearInterval(poller);
      }
      renderHead(true);
      renderBody();
    },
    /** A cada atualização do escritório: só o resumo, para não apagar formulários. */
    refresh() {
      if (agentId) renderHead();
    },
  };
}
