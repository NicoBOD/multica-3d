import { icon } from "./icons.js";
import { face } from "./faces.js";
import { isMuslim, setWear, wearOf } from "./muslim.js";
import { HATS, OUTFITS, choiceOf, setClothes } from "./wardrobe.js";
import { clockAt } from "./locale.js";
import { lasted } from "./when.js";
import { canSee, guard, sayReadOnly, setupHtml } from "./readonly.js";
import { isEnded, kindLabel, runState, statusLabel, statusOptions } from "./statuses.js";
import { winsLine } from "./wins.js";
import { bindDraft, failed, keyed } from "./sender.js";
import { draftOf, dropDraft } from "./drafts.js";
import { createTray, uploadAll } from "./attach.js";
import { WAITS, busyOn, cutNote, isOff } from "./work.js";
import { SILENT, noteCut, reach, refusal } from "./reach.js";
import { ask } from "./pick.js";
import { createUndo } from "./undo.js";
import { every, put, syncRows } from "./reread.js";
import { holdFocus, keepFocus } from "./keep-focus.js";

// Painel do agente: resumo público e, depois do login, histórico de runs
// (com os passos de cada uma), issues atribuídas e ações.

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** L'état d'une exécution, avec son signe. */
const runTag = (status) => (([label, , ic]) => `${icon(ic)} ${label}`)(runState(status));
const LIVE = ["running", "dispatched", "queued"];
const STATE_LABEL = { working: "Au travail", blocked: "Bloqué", idle: "Disponible", offline: "Hors ligne" };

function ago(iso) {
  if (!iso) return "";
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return "maintenant";
  if (min < 60) return `il y a ${min} min`;
  if (min < 48 * 60) return `il y a ${Math.round(min / 60)} h`;
  return `il y a ${Math.round(min / 1440)} j`;
}
const duration = (a, b) => (a ? lasted(a, b ?? undefined) : "");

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
  // La session est finie : dit une fois pour toute la page (voir expired, plus bas), quel que soit l'écran qui demandait.
  if (res.status === 401 && path !== "/api/login") globalThis.dispatchEvent?.(new CustomEvent("bureau:401", { detail: { act: Boolean(body) } }));
  if ([502, 503, 504].includes(res.status)) noteCut();
  if (!res.ok) throw Object.assign(new Error(json.error ? plainError(json.error) : refusal(res.status)), { status: res.status, gone: json.gone === true, unsure: json.unsure === true });
  return json;
}

const TABS = [
  ["activity", "history", "Activité", "Ses dernières exécutions, sur tous ses tickets."], ["chat", "messages-square", "Discussion", "Tout ce que vous vous êtes dit, et de quoi lui répondre."], ["issues", "clipboard-list", "Tickets", "Les tickets dont il est responsable."],
  ["new", "plus", "Confier", "Écris un ticket pour lui : il s’y met dès l’envoi."], ["look", "shirt", "Tenue", "Ses vêtements et son objet de métier. Seulement pour l’œil."], ["config", "sliders-horizontal", "Configurer", "Son nom, ses consignes, sa machine et ses compétences."],
];
/** Ce que fait l'agent, en une ligne : quand elle change, ses exécutions et ses tickets ont changé aussi. */
const workOf = (a) => (a ? [a.state, a.today?.runs, ...(a.work ?? []).map((w) => `${w.id}${w.queued ? " en file" : ""}`), ...(a.blocked ?? []).map((b) => b.identifier)].join("|") : "");

export function createAgentPanel(el, { toast, getAgent, getAgents = () => [], onClose, onAuthChange, onExpired = () => {}, onChanged = () => {}, onMeet = () => {}, onWear = () => {}, onFollow = () => {}, onChat = () => {}, usageLine = () => "", onUsage = () => {} }) {
  let cleanup = () => {};
  let agentId = null;
  let tab = "activity";
  // unknown : le serveur n'a pas dit si l'on est connecté. Ce n'est pas « pas de mot de passe ».
  let auth = { enabled: false, auth: false, unknown: "wait" }, checking = false; // « wait », puis « silent » si le serveur n'a pas répondu
  let activity = null, asked = 0, reading = false;
  let seen = "", stale = false; // le travail de l'agent à la dernière lecture, et s'il a changé depuis
  let poller = () => {}; // arrête la relecture des étapes
  let faith = isMuslim();
  let back = null; // ce qui avait la main avant l'ouverture
  const openRuns = new Set();
  const undo = createUndo({ toast });

  el.innerHTML = `<button class="close" type="button" aria-label="Fermer">${icon("x")}</button><div class="head"></div><div class="body"></div>`;
  const head = el.querySelector(".head");
  const body = el.querySelector(".body");
  el.querySelector(".close").onclick = () => onClose();
  guard(el, () => auth);
  head.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    if (handleFailAction(b)) return;
    if (b.dataset.act === "usage") return onUsage();
    if (b.dataset.act === "give") return give();
    if (b.dataset.act === "say") return onChat(agentId);
    if (b.dataset.act === "follow" || b.dataset.act === "eyes") return onFollow(agentId, b.dataset.act === "eyes");
    if (b.dataset.act === "meet" || b.dataset.act === "talk") return onMeet(agentId, b.dataset.act === "talk");
    if (b.dataset.act === "rerun") rerun(b);
  });
  /** « Confier un travail » : le formulaire, prêt à écrire. */
  function give() {
    if (!canSee(auth)) return login();
    if (!body.querySelector(".new-task")) (tab = "new"), renderBody();
    const title = body.querySelector("[name=title]");
    title?.scrollIntoView({ block: "center" }), title?.focus({ preventScroll: true });
  }
  const nameOf = () => getAgent(agentId)?.name ?? "cet agent";
  /** Relance le responsable du ticket : Multica prend celui du moment, même s'il a changé depuis la lecture. */
  const rerun = (b) => ask(b, { text: `Relancer ${nameOf()} sur ${b.dataset.label} ?`, hint: "Le responsable actuel du ticket refait un passage. Cela consomme à nouveau.", choices: [
    { label: "Relancer", tone: "primary", run: () => run(() => api(`/api/issues/${b.dataset.issue}/rerun`, {}), `${b.dataset.label} remis en file.`) },
  ] });

  /** Barbe ou hijab, puis la tenue et la coiffe. */
  function clothesRow(a) {
    const wear = wearOf(a), c = choiceOf(a.id, wear);
    const pick = (part, label, list) => `<label>${label}<select data-clothes="${part}">${[["auto", "Au hasard"], ...list].map(([k, l]) => `<option value="${k}"${c[part] === k ? " selected" : ""}>${l}</option>`).join("")}</select></label>`;
    return `<div class="section-title">En mode muslim</div><div class="wear" role="group" aria-label="Barbe ou hijab">${[["barbe", "Barbe"], ["hijab", "Hijab"]].map(([k, l]) => `<button type="button" data-act="wear" data-wear="${k}" aria-pressed="${wear === k}">${l}</button>`).join("")}</div>
      <div class="clothes">${pick("outfit", "Tenue", OUTFITS[wear])}${wear === "barbe" ? pick("hat", "Coiffe", HATS) : ""}</div><p class="muted small">Ce choix reste dans ce navigateur.</p>`;
  }
  const dress = () => {
    const box = body.querySelector(".wear-at"), a = getAgent(agentId);
    if (box) keepFocus(box, () => put(box, a && isMuslim() ? clothesRow(a) : ""));
  };
  body.addEventListener("change", (e) => {
    const { clothes } = e.target.dataset;
    if (!clothes) return;
    setClothes(agentId, wearOf(getAgent(agentId)), clothes, e.target.value);
    dress(), renderHead(), onWear();
  });

  let drawn = "";
  /** L'en-tête suit l'agent en direct. */
  function renderHead() {
    const a = getAgent(agentId);
    if (!a) return;
    const html = `
      <h2>${face(a, "big")}<span id="detail-nom">${esc(a.name)}</span></h2>
      <div class="meta"><span class="dot ${a.state}"></span> ${STATE_LABEL[a.state]} · ${esc(a.machine)} · ${esc(a.provider)}${a.squad ? ` · ${esc(a.squad)}${a.leader ? " (chef)" : ""}` : ""}</div>
      <div class="meta">${a.today?.runs ? `<b>${a.today.runs}</b> exécution${a.today.runs > 1 ? "s" : ""} aujourd’hui · ${a.today.ok} terminée${a.today.ok > 1 ? "s" : ""}${a.today.failed ? ` · ${a.today.failed} en échec` : ""}${a.today.lastAt ? ` · dernière à ${clockAt(a.today.lastAt)}` : ""}` : "N’a encore rien fait aujourd’hui"}${a.review ? ` · ${a.review} en revue` : ""}</div>
      ${winsLine(a.wins) ? `<div class="meta wins">${icon("trophy")} ${esc(winsLine(a.wins, isMuslim()))}</div>` : ""}
      ${usageLine(agentId)}
      <div class="head-actions">
        <button type="button" class="primary" data-act="give" title="Écrire un ticket pour cet agent">${icon("send")} Confier un travail</button>
        <button type="button" data-act="say" title="Lui parler, sans créer de ticket. L’onglet « Discussion » garde tout ce que vous vous êtes dit.">${icon("message-circle")} Discuter</button></div>
      <div class="head-actions">
        <button type="button" data-act="follow" title="La caméra accompagne cet agent partout">${icon("locate-fixed")} Suivre</button>
        <button type="button" data-act="eyes" title="Voir ce que cet agent voit">${icon("eye")} Voir par ses yeux</button></div>
      ${canSee(auth) ? `<div class="head-actions">
        <button type="button" data-act="talk" title="Ouvre une discussion entre cet agent et un autre, dans le même ticket">${icon("messages-square")} Le faire discuter avec un autre</button>
        <button type="button" data-act="meet" title="Réunion de plusieurs agents sur un même sujet">${icon("users-round")} Appeler en réunion</button></div>` : ""}
      ${a.work.length ? `<div class="section-title">Maintenant${a.work.filter((w) => !w.queued).length > 1 ? ` · ${a.work.filter((w) => !w.queued).length} en même temps` : ""}</div>${a.work.map((w) => `<div class="item clickable" data-wrun="${esc(w.id ?? "")}" data-wissue="${esc(w.issue?.id ?? "")}" data-wagent="${esc(a.id)}" title="Voir le détail">${w.queued ? icon("clock") : w.kind === "chat" ? icon("message-circle") : w.kind === "autopilot" ? icon("alarm-clock") : icon("clipboard-list")} <button type="button" class="bare" data-at="${esc(w.id ?? w.issue?.id ?? "")}">${w.issue ? `<b>${esc(w.issue.identifier)}</b> ${esc(w.issue.title)}` : esc(w.about || w.label || kindLabel(w.kind))}</button>${w.issue ? `${w.issue.project ? ` <small>· ${icon("folder")} ${esc(w.issue.project)}</small>` : ""}` : ""} <small>· ${w.queued ? "en file" : ago(w.startedAt)}${w.by ? ` · par ${esc(w.by)}` : ""}</small>${w.issue && w.about ? `<div class="sub">${icon("file-text")} ${esc(w.about)}</div>` : ""}${w.now ? `<div class="sub">${icon("pencil")} ${esc(w.now)}</div>` : ""}</div>`).join("")}` : ""}
      ${a.blocked.length ? `<div class="section-title">En attente (${a.blocked.length} bloqué${a.blocked.length > 1 ? "s" : ""})</div>${a.blocked
        .map((b) => `<div class="item pend"><div>${ticketHtml(b)}</div>${canSee(auth) && b.id ? `<div class="run-actions">
            <button type="button" class="primary" data-act="rerun" data-issue="${b.id}" data-label="${esc(b.identifier)}">${icon("repeat-2")} Relancer</button>
            <button type="button" data-act="issue-status" data-status="todo" data-issue="${b.id}" data-label="${esc(b.identifier)}">${icon("undo-2")} Remettre en file</button>
            ${endButtons(b, "blocked")}</div>` : ""}</div>`)
        .join("")}` : ""}
      ${a.description ? `<p class="desc">${esc(a.description)}</p>` : ""}`;
    if (html === drawn) return;
    const at = head.contains(document.activeElement) ? document.activeElement : null; // le bouton utilisé garde la main
    const key = at && Object.entries(at.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join("");
    (head.innerHTML = html), (drawn = html);
    if (key) head.querySelector(key)?.focus({ preventScroll: true });
  }

  /** Terminer ou annuler un ticket : jamais le bouton mis en avant, et rien si c'est déjà fait. `was` : son statut, pour y revenir. */
  const endButtons = (issue, was) => (isEnded(was) ? "" : [["done", "circle-check", "Terminer"], ["cancelled", "ban", "Annuler"]].map(([to, ic, verb]) => `<button type="button"${to === "cancelled" ? ' class="danger"' : ""} data-act="issue-status" data-status="${to}" data-was="${esc(was)}" data-issue="${issue.id}" data-label="${esc(issue.identifier)}">${icon(ic)} ${verb} le ticket</button>`).join(""));
  /** Botões para uma execução que falhou: resolver a issue ou arquivar a falha. */
  function failActions(runId, issue, acked) {
    return `${issue ? endButtons(issue, issue.status) : ""}<button type="button" data-act="ack" data-run="${runId}" data-ack="${acked ? "0" : "1"}">${acked ? `${icon("undo-2")} Désarchiver l’échec` : `${icon("archive")} Archiver l’échec`}</button>`;
  }

  const STATUS_MSG = { done: "terminé", cancelled: "annulé", todo: "remis en file", in_progress: "en cours" };
  /** Change le statut d'un ticket de cet agent, après avoir dit qui se mettra au travail. Rend faux si on renonce. */
  async function toStatus(anchor, ticket, status, done) {
    const go = await import("./starters.js").then((m) => m.confirmStatus(anchor, { tickets: [{ ...ticket, owner: `agent:${agentId}` }], status, agents: getAgents() }), () => toast("Rien n’a changé : la page n’a pas pu se charger. Réessaie.", false));
    return Boolean(go) && run(() => api(`/api/issues/${ticket.id}/status`, { status, ...(go.noStart ? { noStart: true } : {}) }), done);
  }
  /** Trata os botões de falha/pendência (no cabeçalho ou no corpo). Retorna true se tratou. */
  function handleFailAction(b) {
    const { act: kind, run: runId, issue, label, status, was } = b.dataset;
    if (kind === "issue-status") {
      // Remettre en file peut lancer un agent : on dit lequel. Le projet d'un ticket bloqué n'est pas connu ici.
      if (status === "todo") {
        const known = activity?.issues?.find((i) => i.id === issue);
        toStatus(b, { id: issue, identifier: label, status: "blocked", project: known?.project, by: known?.by }, status, `${label} ${STATUS_MSG[status]}.`);
        return true;
      }
      // Cela se défait : on le fait tout de suite, avec « Annuler » dans le message. Sauf si un agent est en plein dedans.
      const go = () => run(() => api(`/api/issues/${issue}/status`, { status }), `${label} ${STATUS_MSG[status] ?? status}.`, () => api(`/api/issues/${issue}/status`, { status: was, noStart: true }));
      const busy = busyOn(getAgents(), issue);
      if (busy) ask(b, { text: `${busy.name} travaille encore sur ${label}`, hint: "Changer le statut n’arrête pas forcément son travail.", choices: [{ label: `${status === "done" ? "Terminer" : "Annuler"} le ticket`, run: go }] });
      else go();
      return true;
    }
    if (kind === "ack") {
      const on = b.dataset.ack === "1";
      run(() => api("/api/acks", { id: runId, ack: on }), on ? "Échec archivé : il n’est plus en attente." : "Échec désarchivé.");
      return true;
    }
    return false;
  }

  function renderBody() {
    poller(), (poller = () => {});
    cleanup();
    cleanup = () => {};
    faith = isMuslim();
    if (auth.unknown) {
      body.innerHTML = auth.unknown === "silent" ? `<p class="muted">${SILENT}</p><button type="button" data-act="recheck">Réessayer</button>` : `<p class="muted">Chargement…</p>`;
      return;
    }
    const dressed = `<div class="wear-at"></div>`; // la tenue du mode muslim se choisit aussi sans être connecté
    if (!auth.enabled && !auth.read) {
      body.innerHTML = `<div class="muted small">${setupHtml("Ce bureau ne montre pas encore ce que fait cet agent.")}</div>${dressed}`;
      return dress();
    }
    if (!canSee(auth)) {
      body.innerHTML = `<button type="button" class="primary wide" data-act="login">${icon("lock")} Se connecter pour voir l’historique et les actions</button>${dressed}`;
      return dress();
    }
    body.innerHTML = `
      <div class="tabs" role="tablist" aria-label="Rubriques de la fiche">
        ${TABS.map(([k, ic, l, about]) => `<button type="button" role="tab" title="${about}" id="detail-${k}" aria-controls="detail-onglet" data-tab="${k}" aria-selected="${tab === k}" tabindex="${tab === k ? 0 : -1}">${icon(ic)} ${l}</button>`).join("")}
      </div>
      ${tab === "look" ? dressed : ""}<div class="tab-body" id="detail-onglet" role="tabpanel" aria-labelledby="detail-${tab}"></div>`;
    dress();
    const tb = body.querySelector(".tab-body");
    if (tab === "new") return renderNew(tb);
    const extra = { chat: "renderTalks", config: "renderConfig", look: "renderLook" }[tab];
    if (extra) {
      const a = getAgent(agentId);
      let left = false, end = null; // l'onglet peut changer avant que son code soit arrivé
      cleanup = () => ((left = true), end?.());
      import("./agent-extra.js").then((m) => left || (end = m[extra](tb, { agent: a, api, toast, onChanged: (info) => onChanged(agentId, info) }) ?? null), () => left || (tb.innerHTML = `<p class="error">Cet onglet n’a pas pu se charger. Réessaie.</p>`));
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
    freshen();
  }
  const shows = () => ["activity", "issues"].includes(tab); // les onglets faits de cette lecture
  /** Après une lecture : les autres onglets ne bougent pas, on y écrit peut-être. */
  function drawActivity() {
    if (!shows()) return;
    const tb = body.querySelector(".tab-body");
    if (!canSee(auth) || !activity || activity.error || !tb?.querySelector(".rows")) return renderBody();
    keepFocus(body, () => (tab === "activity" ? renderActivity(tb) : renderIssues(tb)));
  }
  /** Le travail de l'agent a changé : on relit si l'onglet le montre et si quelqu'un regarde ; sinon, plus tard. */
  function freshen() {
    if (stale && !reading && activity && agentId && shows() && canSee(auth) && !document.hidden) loadActivity();
  }
  document.addEventListener("visibilitychange", freshen);

  /** Le cadre d'un onglet en liste, puis ses lignes : redessinées une à une, sans refermer ce qui est ouvert. */
  function listIn(tb, title) {
    if (!tb.querySelector(".rows")) tb.innerHTML = `<div class="toolbar"><small class="muted"></small><button type="button" data-act="reload">${icon("refresh-cw")} Actualiser</button></div><div class="rows"></div>`;
    tb.querySelector(".toolbar small").textContent = title;
    return tb.querySelector(".rows");
  }

  function renderActivity(tb) {
    const runs = activity.runs, list = listIn(tb, runs.length > 1 ? `Les ${runs.length} dernières exécutions` : "La dernière exécution");
    syncRows(list, runs.length ? runs.map((r) => ({ key: r.id, html: `<div class="run" data-run="${r.id}"><div class="run-info"></div><div class="steps" hidden></div></div>` })) : [{ key: "", html: `<p class="muted">Aucune exécution récente.</p>` }]);
    for (const r of runs) {
      const row = list.querySelector(`.run[data-run="${r.id}"]`), steps = row.querySelector(".steps");
      const live = LIVE.includes(r.status), failed = r.status === "failed", open = openRuns.has(r.id);
      const what = r.issue ? ticketHtml(r.issue) : r.kind === "chat" ? `Discussion${r.by ? ` avec ${esc(r.by)}` : ""}` : kindLabel(r.kind);
      const again = r.issue && !live ? `<button type="button"${failed && !r.acked ? ' class="primary"' : ""} data-act="again" data-run="${r.id}" data-label="${esc(r.issue.identifier)}">${icon("repeat-2")} Relancer</button>` : "";
      row.className = `run ${live ? "live" : ""} ${failed ? (r.acked ? "acked" : "failed") : ""}`;
      put(row.querySelector(".run-info"), `<div class="run-top"><span class="pill">${runTag(r.status)}${failed && r.acked ? ` · ${icon("archive")} archivé` : ""}</span><small class="muted">${[ago(r.createdAt), duration(r.startedAt, r.completedAt)].filter(Boolean).join(" · ")}</small></div>
                <div class="run-what">${what}</div>
                ${r.error ? `<div class="error small">${esc(r.error)}</div>` : ""}
                <div class="run-actions">
                  ${failed ? again : ""}
                  <button type="button" data-act="steps" data-run="${r.id}" aria-expanded="${open}">${open ? `${icon("chevron-up")} Masquer les étapes` : `${icon("chevron-down")} Voir les étapes`}</button>
                  ${live ? `<button type="button" class="danger" data-act="cancel" data-run="${r.id}">${icon("circle-stop")} Arrêter</button>` : ""}
                  ${failed ? failActions(r.id, r.issue, r.acked) : again}
                </div>`);
      steps.hidden = !open;
      if (open && steps.dataset.status !== r.status) loadSteps(r);
    }
    // Enquanto houver run ao vivo aberta, atualiza os passos a cada 6 s.
    const follow = () => runs.filter((r) => openRuns.has(r.id) && LIVE.includes(r.status));
    poller();
    poller = follow().length ? every(6000, () => Promise.all(follow().map(loadSteps))) : () => {};
  }

  async function loadSteps(r) {
    const box = body.querySelector(`.run[data-run="${r.id}"] .steps`);
    if (!box) return;
    box.dataset.status = r.status;
    if (!box.innerHTML) box.innerHTML = `<p class="muted">Chargement des étapes…</p>`;
    try {
      const { messages, cut } = await api(`/api/runs/${r.id}/messages`);
      const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 10;
      const html = {
        text: (m) => `<div class="step text">${icon("message-circle")} ${esc(m.text)}</div>`,
        tool: (m) => `<div class="step tool">${icon("wrench")} <b>${esc(m.tool)}</b> <code>${esc(m.text)}</code></div>`,
        result: (m) => `<details class="step result"><summary>résultat</summary><pre>${esc(m.text)}</pre></details>`,
      };
      const rows = messages.filter((m) => Object.hasOwn(html, m.type)).map((m, k) => ({ key: m.seq ?? `n${k}`, html: html[m.type](m) }));
      if (cut) rows.unshift({ key: "cut", html: `<p class="muted">${cutNote(cut)}</p>` });
      syncRows(box, rows.length ? rows : [{ key: "", html: `<p class="muted">Aucune étape enregistrée (les discussions ne gardent pas toujours leurs messages).</p>` }]);
      if (atBottom) box.scrollTop = box.scrollHeight;
    } catch (e) {
      delete box.dataset.status;
      if (!box.querySelector(".step")) syncRows(box, [{ key: "", html: `<p class="error">${esc(e.message)}</p>` }]); // une relecture ratée n'efface pas ce qui est lu
    }
  }

  function renderIssues(tb) {
    const issues = activity.issues, list = listIn(tb, issues.length > 1 ? `Ses ${issues.length} tickets les plus récents` : "Ses tickets");
    // Le formulaire reste hors de ce qui se redessine : on y écrit peut-être.
    syncRows(list, issues.length ? issues.map((i) => ({ key: i.id, html: `<div class="issue" data-issue="${i.id}"><div class="issue-info"></div>
                <form class="instruct" data-issue="${i.id}" hidden>
                  <textarea required rows="3" aria-label="Consigne pour ${esc(i.identifier)}" placeholder="Que doit faire l’agent sur ce ticket ?"></textarea>
                  <small class="muted">Elle s’ajoute à la discussion du ticket, et le met au travail.</small>
                  <button type="submit" class="primary" title="L’agent se met au travail dès l’envoi.">Envoyer à l’agent</button>
                </form></div>` })) : [{ key: "", html: `<p class="muted">Aucun ticket attribué.</p>` }]);
    for (const i of issues) {
      const row = list.querySelector(`.issue[data-issue="${i.id}"]`), info = row.querySelector(".issue-info"), field = row.querySelector("textarea");
      if (!info.querySelector("select:focus")) put(info, `<div>${ticketHtml(i)}</div>
                <div class="issue-actions">
                  <select data-act="status" data-issue="${i.id}" data-label="${esc(i.identifier)}" aria-label="Statut de ${esc(i.identifier)}" title="L’étape où en est le ticket. Si un agent doit se mettre au travail, une question te le dit d’abord.">
                    ${statusOptions().map(([k, l]) => `<option value="${k}" ${k === i.status ? "selected" : ""}>${esc(l)}</option>`).join("")}
                  </select>
                  <button type="button" data-act="instruct" data-issue="${i.id}" title="Écris ce qu’il doit faire de plus sur ce ticket. Il s’y met dès l’envoi.">${icon("message-circle")} Donner une consigne</button>
                  <button type="button" data-act="rerun" data-issue="${i.id}" data-label="${esc(i.identifier)}">${icon("repeat-2")} Relancer</button>
                </div>`);
      if (!field.dataset.bound) (field.dataset.bound = "1"), bindDraft(field, `ticket:${i.id}`);
    }
  }

  function renderNew(tb) {
    const a = getAgent(agentId);
    tb.innerHTML = `<form class="new-task">
        <label>Titre<input name="title" required maxlength="200" placeholder="Ex. : Rapport hebdomadaire des prospects" /></label>
        <label>Consignes<textarea name="prompt" required rows="7" placeholder="Décris le travail pour ${esc(a?.name ?? "l’agent")}…"></textarea></label>
        <div class="x-files"><button type="button" data-join>${icon("paperclip")} Joindre une image ou un fichier</button> <small class="muted">ou colle-la dans les consignes</small><div class="tk-tray" hidden></div></div>
        <button type="submit" class="primary wide">${icon("send")} Créer le ticket et le lancer</button>
        <p class="muted small">Crée un ticket attribué à l’agent${isOff(a) ? `. ${WAITS}` : " ; l’exécution démarre aussitôt."}</p>
        <div class="result"></div>
      </form>`;
    const form = tb.querySelector("form");
    form.tray = createTray({ tray: form.querySelector(".tk-tray"), field: form.elements.prompt, drop: form, toast });
    form.querySelector("[data-join]").addEventListener("click", form.tray.choose);
    bindDraft(tb.querySelector("[name=title]"), `agent:${agentId}:titre`);
    bindDraft(tb.querySelector("[name=prompt]"), `agent:${agentId}:tache`);
  }

  async function loadActivity() {
    const id = agentId, mine = ++asked;
    if (!id) return;
    (seen = workOf(getAgent(id))), (stale = false), (reading = true);
    let got;
    try {
      got = await api(`/api/agents/${id}/activity`);
    } catch (e) {
      got = { error: e.message, status: e.status };
    }
    if (mine !== asked) return; // un autre agent, ou une lecture plus récente
    reading = false;
    if (id !== agentId) return;
    if (got.error && activity && !activity.error && got.status !== 401) return void (stale = true); // ce qui est affiché reste, on réessaiera
    activity = got;
    drawActivity();
    freshen();
  }

  /** Une action : dit ce qui s'est passé, puis relit. `undoing` la défait ; il est alors proposé huit secondes. */
  async function run(fn, said, undoing = null) {
    const on = agentId;
    try {
      await fn();
    } catch (e) {
      toast(e.message, false);
      return false;
    }
    if (undoing) undo.offer(said, () => run(undoing, "Action annulée."));
    else toast(said);
    if (on === agentId) {
      if (activity && shows()) loadActivity();
      else activity = null;
    }
    onChanged(on);
    return true;
  }

  body.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act], [data-tab]");
    if (!b || b.tagName === "SELECT") return;
    if (b.dataset.tab) {
      if (tab === b.dataset.tab && body.querySelector(".tab-body")) return; // déjà là : ce qui est écrit reste
      tab = b.dataset.tab;
      return keepFocus(body, renderBody);
    }
    const { act: kind, run: runId, issue, label } = b.dataset;
    if (kind === "login") return login();
    if (kind === "recheck") return recheck();
    if (kind === "wear") return setWear(agentId, b.dataset.wear), dress(), renderHead(), onWear();
    if (handleFailAction(b)) return;
    if (kind === "reload") {
      activity = null;
      return renderBody();
    }
    if (kind === "steps") {
      if (openRuns.has(runId)) openRuns.delete(runId), delete body.querySelector(`.run[data-run="${runId}"] .steps`).dataset.status; // rouvertes, elles se relisent
      else openRuns.add(runId);
      return drawActivity();
    }
    if (kind === "cancel") {
      return ask(b, { text: "Arrêter cette exécution ?", hint: "Son travail en cours s’interrompt. Ce qui est déjà fait reste.", choices: [
        { label: "Arrêter l’exécution", tone: "danger", run: () => run(() => api(`/api/runs/${runId}/cancel`, {}), "Exécution arrêtée.") },
      ] });
    }
    if (kind === "rerun") return rerun(b);
    if (kind === "again") {
      return ask(b, { text: `Relancer cette exécution de ${label} ?`, hint: `${nameOf()} reprend ce travail. Cela consomme à nouveau.`, choices: [
        { label: "Relancer", tone: "primary", run: () => run(() => api(`/api/runs/${runId}/rerun`, {}), `${label} remis en file.`) },
      ] });
    }
    if (kind === "instruct") {
      const f = body.querySelector(`form.instruct[data-issue="${issue}"]`);
      f.hidden = !f.hidden;
      if (!f.hidden) f.querySelector("textarea").focus();
    }
  });
  // Les flèches vont d'un onglet à l'autre ; Entrée ouvre celui qui a la main, pour ne pas tout lire au passage.
  body.addEventListener("keydown", (e) => {
    const at = e.target.closest?.('[role="tab"]'), all = [...body.querySelectorAll('[role="tab"]')], k = all.indexOf(at);
    const to = { ArrowRight: (k + 1) % all.length, ArrowLeft: k - 1, Home: 0, End: -1 }[e.key];
    if (!at || to === undefined) return;
    e.preventDefault(), e.stopPropagation(); // la vue 3D suit aussi les flèches
    all.at(to).focus();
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
        const title = f.elements.title.value, prompt = f.elements.prompt.value;
        const { issue } = await api(`/api/agents/${to}/task`, { title, prompt, files: await uploadAll(f.tray.files) });
        f.tray.set([]);
        // On a pu changer d'onglet pendant l'envoi : le formulaire affiché n'est plus celui-là.
        const shown = to === agentId ? body.querySelector(".new-task") : null;
        if (shown !== f) toast(`Créé : ${issue.identifier}.`);
        f.querySelector(".result").innerHTML = `<p class="ok">${icon("circle-check")} Créé : <b>${esc(issue.identifier)}</b>. ${isOff(getAgent(to)) ? WAITS : "L’agent l’a déjà reçu."} <button type="button" class="link" data-wrun="" data-wissue="${esc(issue.id)}">Ouvrir le ticket</button></p>`;
        // Écrit pendant l'envoi : ce n'est pas ce qui vient de partir, on le garde.
        for (const [n, sent, key] of [["title", title, "titre"], ["prompt", prompt, "tache"]]) {
          for (const x of new Set([f, shown])) if (x?.elements[n].value === sent) x.elements[n].value = "";
          if (draftOf(`agent:${to}:${key}`) === sent) dropDraft(`agent:${to}:${key}`);
        }
        if (to === agentId) (stale = true), freshen();
      } else if (f.classList.contains("instruct")) {
        const a = getAgent(agentId);
        const field = f.querySelector("textarea"), text = field.value, key = `ticket:${f.dataset.issue}`;
        const { refused } = await keyed([f.dataset.issue, agentId, text], (again) => api(`/api/issues/${f.dataset.issue}/comment`, { text, agentId, agentName: a?.name, again }));
        if (draftOf(key) === text) dropDraft(key);
        toast(refused ? "Consigne envoyée, mais Multica n’a pas voulu réveiller cet agent." : isOff(a) ? `Consigne envoyée. ${WAITS}` : "Consigne envoyée ; l’agent a été réveillé.", !refused);
        if (field.value === text) (field.value = ""), (f.hidden = true);
      }
    } catch (err) {
      toast(failed(err), false);
    } finally {
      btn.disabled = false;
    }
  });

  async function login() {
    if (auth.unknown) return toast(SILENT, false), recheck();
    if (!auth.enabled) return sayReadOnly(toast); // pas de mot de passe sur ce serveur : rien à saisir
    if (document.querySelector("dialog.login")) return;
    const dlg = document.createElement("dialog");
    dlg.className = "login";
    dlg.setAttribute("aria-labelledby", "login-titre");
    dlg.innerHTML = `<form method="dialog">
        <h3 id="login-titre">Se connecter au bureau</h3>
        <label>Mot de passe administrateur<input type="password" name="password" autocomplete="current-password" required /></label>
        <p class="error small" role="alert" hidden></p>
        <div class="row"><button type="button">Annuler</button><button class="primary" type="submit">Se connecter</button></div>
      </form>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    const form = dlg.querySelector("form"), go = form.querySelector("[type=submit]"), p = form.querySelector(".error");
    form.querySelector("[type=button]").addEventListener("click", () => dlg.close());
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (go.disabled) return;
      (go.disabled = true), (p.hidden = true);
      try {
        await api("/api/login", { password: form.password.value });
        auth = await api("/api/me");
        onAuthChange(auth);
        dlg.close();
        activity = null;
        // La session a pu expirer pendant qu'on écrivait : le formulaire ouvert reste.
        if (agentId) body.querySelector(".tab-body") ? drawActivity() : renderBody();
      } catch (err) {
        p.hidden = false;
        p.textContent = err.message;
      }
      go.disabled = false;
    });
    dlg.addEventListener("close", () => dlg.remove());
  }

  /**
   * La session est finie, page ouverte. L'écran garde ce qu'il montre et ce qu'on y écrivait ; act : un geste vient
   * d'échouer, la fenêtre de connexion s'ouvre par-dessus, et il suffira de le refaire.
   */
  function expired(act = false) {
    if (!auth.enabled) return;
    if (auth.auth) (auth = { ...auth, auth: false }), onExpired(auth);
    if (act && navigator.userActivation?.isActive !== false) login();
  }
  globalThis.addEventListener?.("bureau:401", (e) => expired(e.detail.act));
  // Le bureau répond de nouveau : ce qui n'avait pas pu se lire se relit.
  globalThis.addEventListener?.("bureau:retour", () => agentId && activity?.error && loadActivity());

  /** Demande au serveur si l'on est connecté. Sans réponse, on ne sait pas : on redemandera. */
  async function check() {
    if (checking) return auth;
    checking = true;
    const got = await api("/api/me").catch(() => null), first = auth.unknown === "wait";
    checking = false;
    auth = got ?? { ...auth, unknown: "silent" };
    if (got || first) onAuthChange(auth);
    if (agentId && (got || first)) renderBody();
    return auth;
  }
  const recheck = () => void (auth.unknown === "silent" && check());

  return {
    init: check,
    /** Le bureau répond de nouveau : la question restée sans réponse repart. */
    recheck,
    login,
    expired,
    get auth() {
      return auth;
    },
    /** « Configurer » a des changements pas encore enregistrés. */
    get dirty() {
      return Boolean(agentId && body.querySelector("form.cfg")?.unsaved?.());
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
      if (!id || (tab === t && body.querySelector(".tab-body"))) return;
      tab = t;
      renderBody();
    },
    show(id) {
      const same = id === agentId, inside = el.contains(document.activeElement);
      if (!same) {
        agentId = id;
        activity = null;
        openRuns.clear();
        tab = "activity";
      }
      if (id && !inside) back = holdFocus();
      el.hidden = !id;
      if (!id) {
        poller(), cleanup();
        poller = cleanup = () => {};
        if (inside) back?.();
        back = null;
        return;
      }
      renderHead();
      if (!same) renderBody(); // le même agent : ce qu'on écrit dans sa fiche reste
      if (!inside) el.focus({ preventScroll: true });
    },
    /**
     * A cada atualização do escritório: o resumo, e as execuções se o trabalho do agente mudou.
     * live = false : une journée revue en accéléré, rien n'est à relire.
     */
    refresh(live = true) {
      if (!agentId) return;
      renderHead();
      if (faith !== isMuslim()) (faith = isMuslim()), body.querySelector(".wear-at") && dress();
      if (!live) return;
      const now = workOf(getAgent(agentId));
      if (now !== seen) (seen = now), (stale = true);
      freshen();
    },
  };
}
