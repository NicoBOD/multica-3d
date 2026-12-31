// Discuter avec un agent, sans ticket : une bulle par-dessus n'importe quel écran. Les messages vivent dans
// Multica (discussion privée) ; sans jeton sur le bureau, la bulle dit comment l'activer et propose un ticket.
import { face } from "./faces.js";
import { icon } from "./icons.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { holdFocus, keepFocus } from "./keep-focus.js";
import { LOCALE, TZ } from "./locale.js";
import { markdown } from "./markdown.js";
import { put, syncRows } from "./reread.js";
import { offNote } from "./work.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const at = (d, o) => d.toLocaleString(LOCALE, { timeZone: TZ, ...o });
/** L'heure pour aujourd'hui, « jeu. 14:05 » cette semaine, la date ensuite. */
export function when(iso, now = Date.now()) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const time = at(d, { hour: "2-digit", minute: "2-digit" }), day = (x) => at(x, { year: "numeric", month: "2-digit", day: "2-digit" });
  if (day(d) === day(new Date(now))) return time;
  return now - d < 6 * 864e5 ? `${at(d, { weekday: "short" })} ${time}` : at(d, { day: "numeric", month: "short" });
}
/** Un numéro par envoi : le même message, renvoyé après une coupure, n'est compté qu'une fois. */
const newKey = () => globalThis.crypto?.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) => (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16));

/**
 * getData, getAuth, login, toast : ceux de app.js. onTicket(id) ouvre la conversation par ticket ; onAgent(id) sa fiche.
 */
export function createChat(el, { api, getData, getAuth, login, toast, onTicket, onAgent }) {
  let agentId = null, sessions = null, unlisted = 0, current = null, talk = null, off = null, error = "", busy = false, listing = false;
  let timer = null, soon = null, turn = 0, key = null, sent = null, older = false, readTo = null, lost = null; // lost : un envoi raté hors de vue
  let stopping = false; // « Arrêter » : « wait » tant que l'exécution n'est pas connue, puis « sent »
  const drafts = () => `agent:${agentId}:discussion`;
  const agent = (id = agentId) => getData()?.agents.find((a) => a.id === id);
  const live = () => Boolean(getData()?.direct);
  const shown = () => !el.hidden && !document.hidden;

  el.innerHTML = `<header class="ch-head"></header><div class="ch-log" role="log" aria-live="polite" tabindex="0" aria-label="Messages"></div>
    <form class="ch-send" hidden><textarea rows="1" aria-label="Ton message"></textarea><button type="submit" class="primary" aria-label="Envoyer" title="Envoyer (Entrée)">${icon("send")}</button></form>`;
  const head = el.querySelector(".ch-head"), log = el.querySelector(".ch-log"), form = el.querySelector("form"), input = form.querySelector("textarea"), go = form.querySelector("button");
  const touch = globalThis.matchMedia?.("(pointer: coarse)").matches;

  // ---------- lecture ----------
  /** Lance fn ; si l'on a changé de discussion entre-temps, son résultat est oublié. */
  async function mine(fn) {
    const t = turn, out = await fn().then((v) => [v], (e) => [null, e]);
    return t === turn && !el.hidden ? out : null;
  }
  async function loadList() {
    const got = await mine(() => api(`/api/chat${agentId ? `?agent=${agentId}` : ""}`));
    if (!got) return;
    const [r, e] = got;
    if (e) return e.status === 401 || e.status === 403 ? lock(e.message) : fail(e);
    if (!r.on) return (off = r.why || "off"), draw();
    off = null, error = "";
    sessions = r.sessions, unlisted = r.more ?? 0;
    if (agentId && !current && !listing && sessions.length) return open(sessions[0].id);
    draw();
  }
  async function loadTalk() {
    if (!current) return;
    const got = await mine(() => api(`/api/chat/${current}`));
    if (!got) return;
    const [r, e] = got;
    if (e) return e.status === 404 ? ((current = talk = null), loadList()) : fail(e);
    error = "";
    // Les pages plus anciennes déjà ouvertes restent au-dessus.
    const kept = older && talk ? talk.messages.filter((m) => !r.messages.some((x) => x.id === m.id) && r.messages[0] && String(m.at) < String(r.messages[0].at)) : [];
    const was = talk;
    if (stopping === "sent" || !r.pending) stopping = false;
    talk = { ...r, messages: [...kept, ...r.messages], older: kept.length ? talk.older : r.older };
    // La réponse vient d'être annulée avant de commencer : Multica a retiré le message, on le rend à la zone de texte.
    if (sent?.stopped && !r.pending) {
      if (!r.messages.some((m) => m.role === "user" && m.text.trim() === sent.text.trim() && String(m.at) >= sent.at)) giveBack(sent.text);
      sent = null;
    }
    draw(!was);
    markRead(!was);
    next();
    if (stopping === "wait" && talk.pending?.runId) stop(); // demandé avant que l'exécution soit connue
  }
  /** Lu : quand une nouvelle réponse vient de s'afficher, ou à l'ouverture d'une discussion non lue. */
  function markRead(first) {
    const last = talk.messages.findLast((m) => m.role !== "user")?.id, s = sessions?.find((x) => x.id === current);
    if (!last || !shown() || last === readTo) return;
    readTo = last;
    if (first && s && !s.unread) return;
    if (s) s.unread = false;
    api(`/api/chat/${current}/read`, {}).catch(() => {});
  }
  function fail(e) {
    error = e.message;
    draw();
    next();
  }
  /** En direct, les relectures sont une sécurité ; sinon, plus souvent tant qu'une réponse arrive. */
  function next() {
    clearTimeout(timer);
    if (el.hidden || !current) return;
    const wait = talk?.pending ? (live() ? 12_000 : talk.pending.live && Date.now() - new Date(talk.pending.at) < 60_000 ? 2500 : 6000) : live() ? 90_000 : 20_000;
    timer = setTimeout(() => (shown() ? loadTalk() : next()), wait);
  }
  window.addEventListener("multica:direct", ({ detail: d }) => {
    if (d.type === "chat" && d.action === "done" && !(shown() && d.sessionId === current)) return announce(d);
    if (el.hidden) return;
    const here = d.sessionId ? d.sessionId === current : d.runId && d.runId === talk?.pending?.runId;
    if (here && ["chat", "run", "steps"].includes(d.type)) clearTimeout(soon), (soon = setTimeout(loadTalk, 250));
  });
  /** Une réponse est arrivée ailleurs qu'à l'écran. */
  async function announce(d) {
    if (!getAuth().auth) return;
    const id = d.agentId ?? sessions?.find((s) => s.id === d.sessionId)?.agentId ?? (await api("/api/chat").catch(() => null))?.sessions?.find((s) => s.id === d.sessionId)?.agentId, who = agent(id);
    if (who) toast(`${who.name} t’a répondu.`, true, { action: { label: "Lire", run: () => show(id, d.sessionId) } });
  }

  // ---------- affichage ----------
  const option = (a) => `<option value="${a.id}">${esc(a.name)}${offNote(a)}</option>`;
  function drawHead() {
    const a = agent(), s = sessions?.find((x) => x.id === current);
    const ready = !off && sessions;
    head.innerHTML = `${a ? `<button type="button" class="ch-who" data-c="agent" title="Voir la fiche de cet agent">${face(a, a.state)}<span><b>${esc(a.name)}</b><small>${esc(current ? s?.title || "Discussion" : listing ? "Tes discussions" : "Nouvelle discussion")}</small></span></button>` : `<div class="ch-who">${icon("message-circle")}<span><b>Discuter</b><small>Sans créer de ticket</small></span></div>`}
      ${ready && a ? `${sessions.length ? `<button type="button" class="icon-btn" data-c="list" aria-pressed="${listing}" title="Tes discussions avec cet agent" aria-label="Tes discussions avec cet agent">${icon("history")}</button>` : ""}<button type="button" class="icon-btn" data-c="new" title="Nouvelle discussion" aria-label="Nouvelle discussion">${icon("plus")}</button>` : ""}
      <button type="button" class="icon-btn" data-c="close" title="Fermer (Échap)" aria-label="Fermer">${icon("x")}</button>`;
  }
  const row = (s) => `<button type="button" class="ch-row${s.unread ? " unread" : ""}" data-open="${s.id}" data-agent="${s.agentId}">${agentId ? "" : agent(s.agentId) ? face(agent(s.agentId)) : icon("message-circle")}<span><b>${esc(s.title || "Discussion")}</b><small>${[agentId ? "" : esc(agent(s.agentId)?.name ?? "Agent parti"), s.last && `${s.mine ? "Toi : " : ""}${esc(s.last)}`].filter(Boolean).join(" · ")}</small></span><time>${esc(when(s.at))}</time></button>`;
  const bubble = (m) => (m.role === "note" ? `<p class="ch-note">${esc(m.text)}</p>` : `<div class="ch-msg ${m.role === "user" ? "mine" : "theirs"}${m.failed ? " failed" : ""}" data-id="${esc(m.id)}">${m.text ? markdown(m.text) : ""}${(m.files ?? []).map((f) => `<p class="ch-file">${icon("file-text")} ${esc(f)} <small>à ouvrir dans Multica</small></p>`).join("")}${m.failed ? `<p class="ch-bad">${icon("circle-alert")} ${esc(m.failed)}</p>` : ""}<time>${esc(when(m.at))}</time></div>`);

  const rest = () => (unlisted ? `<p class="ch-note">${unlisted > 1 ? `${unlisted} discussions plus anciennes sont` : "Une discussion plus ancienne est"} dans Multica.</p>` : "");
  function body() {
    if (off) return offText();
    if (error && !talk && !sessions) return `<div class="ch-empty"><p class="error">${esc(error)}</p><button type="button" data-c="retry">Réessayer</button></div>`;
    if (!sessions) return `<p class="ch-note">Chargement…</p>`;
    if (!agentId) {
      const all = getData()?.agents ?? [];
      return `<label class="ch-pick">Avec qui ?<select data-c="pick"><option value="">Choisis un agent</option>${[...all].sort((a, b) => a.name.localeCompare(b.name)).map(option).join("")}</select></label>
        ${sessions.length ? `<h3>Tes discussions</h3>${sessions.map(row).join("")}${rest()}` : `<p class="ch-note">Aucune discussion pour l’instant.</p>`}`;
    }
    if (listing) return sessions.map(row).join("") + rest();
    if (!current) return `<div class="ch-empty">${icon("message-circle")}<p>Pose une question, demande un avis, confie une petite chose à ${esc(agent()?.name ?? "cet agent")}. Aucun ticket n’est créé.</p><p class="muted">Les personnes qui ont le mot de passe de ce bureau peuvent lire cette discussion.</p></div>`;
    if (!talk) return `<p class="ch-note">Chargement…</p>`;
    // Une ligne par message : seul ce qui est nouveau s'écrit, et se lit à voix haute.
    return [
      ...(talk.older ? [{ key: "older", html: `<button type="button" class="ch-older" data-c="older">Voir les messages plus anciens</button>` }] : []),
      ...talk.messages.map((m) => ({ key: m.id, html: bubble(m) })), ...(talk.pending ? pending(talk.pending) : []),
      ...(error ? [{ key: "error", html: `<p class="ch-note error">${esc(error)}</p>` }] : []),
    ];
  }
  function pending(p) {
    const doing = p.live ? p.doing || (p.text ? "Écrit…" : "Réfléchit…") : "En attente : l’agent est occupé, ou sa machine est éteinte.";
    return [...(p.text ? [{ key: "live", html: `<div class="ch-msg theirs live">${markdown(p.text)}</div>` }] : []), { key: "wait", html: `<div class="ch-wait"><i class="ch-dots" aria-hidden="true"><b></b><b></b><b></b></i><span>${esc(stopping ? "Arrêt demandé…" : doing)}</span><button type="button" data-c="stop" title="L’agent s’arrête aussitôt"${stopping ? " disabled" : ""}>${icon("circle-stop")} Arrêter</button></div>` }, ...p.queued.map((t, k) => ({ key: `queued${k}`, html: `<div class="ch-msg mine queued">${markdown(t)}<time>en file</time></div>` }))];
  }
  function offText() {
    const auth = getAuth();
    const text = off === "lock" ? (auth.enabled ? "Connecte-toi pour discuter avec les agents." : "Pour discuter ici, le bureau a besoin d’un mot de passe administrateur (voir le README).")
      : off === "off" ? "Pour discuter ici, ajoute une fois au bureau un jeton personnel créé dans Multica (la marche à suivre est dans docs/configuration.md, « Suivre, discuter et répondre en direct »)."
      : off;
    return `<div class="ch-empty">${icon("message-circle")}<p>${esc(text)}</p>${off === "lock" && auth.enabled ? `<button type="button" class="primary" data-c="login">Se connecter</button>` : ""}
      ${off !== "lock" && agentId ? `<p class="muted">En attendant, tu peux lui parler dans un ticket.</p><button type="button" class="primary" data-c="ticket">${icon("clipboard-list")} Écrire dans un ticket</button>` : ""}</div>`;
  }
  function lock() {
    off = "lock";
    draw();
  }
  function draw(bottom = false) {
    if (el.hidden) return;
    drawHead();
    const near = log.scrollTop + log.clientHeight >= log.scrollHeight - 60, html = body();
    let moved = false;
    keepFocus(log, () => (moved = Array.isArray(html) ? syncRows(log, html) : put(log, html)));
    if (moved && (bottom || (near && current && !listing))) log.scrollTop = log.scrollHeight;
    form.hidden = Boolean(off) || !agentId || listing || !sessions;
    input.placeholder = `Écris à ${agent()?.name ?? "l’agent"}…${touch ? "" : " Maj+Entrée : à la ligne"}`;
    sync();
  }
  function sync() {
    go.disabled = busy || !input.value.trim();
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight + 2, 160)}px`;
  }

  // ---------- gestes ----------
  function open(id) {
    turn++, current = id, talk = null, listing = older = stopping = false, sent = null, error = "";
    draw();
    loadTalk();
  }
  function fresh() {
    turn++, clearTimeout(timer);
    current = talk = null, listing = older = stopping = false, sent = null, error = "";
    draw();
    input.focus();
  }
  function giveBack(text) {
    if (!text || input.value.trim()) return;
    input.value = text;
    keepDraft(drafts(), text);
    sync();
  }
  async function send() {
    const text = input.value.trim();
    if (!text || busy) return;
    busy = true, error = "";
    key ??= lost?.who === agentId && lost.text === text ? lost.key : newKey(); // gardé tant que l'envoi n'a pas réussi
    sync();
    const who = agentId, t = turn, mark = key, name = agent(who)?.name ?? "l’agent";
    let id = current;
    try {
      id ??= (await api("/api/chat", { agentId: who })).session.id;
      if (t === turn && !current) current = id; // un nouvel essai reprendra la même discussion
      const { runId, queued } = await api(`/api/chat/${id}/message`, { text, key: mark, agentId: who });
      if (key === mark) key = null;
      if (lost?.key === mark) lost = null; // parti : le même texte, plus tard, sera un nouveau message
      // Écrit pendant l'envoi : ce n'est pas ce qui vient de partir, on le garde.
      if (draftOf(`agent:${who}:discussion`).trim() === text) dropDraft(`agent:${who}:discussion`);
      if (agentId === who && input.value.trim() === text) input.value = ""; // même bulle refermée puis rouverte entre-temps
      if (t !== turn) return;
      sent = { text, at: new Date(Date.now() - 5000).toISOString(), stopped: false };
      // Le message s'affiche sans attendre la relecture.
      talk = { older: null, ...talk, messages: [...(talk?.messages ?? []), { id: "envoi", role: "user", text, at: new Date().toISOString() }], pending: talk?.pending ?? { runId: queued ? null : runId, live: true, text: "", doing: "", queued: [], at: new Date().toISOString() } };
      draw(true);
      loadTalk().then(() => mine(() => api(`/api/chat?agent=${who}`))).then((r) => r?.[0]?.on && ((sessions = r[0].sessions), drawHead()));
    } catch (e) {
      if (t === turn) return (error = `${e.message} Ton message est gardé ici.`), draw(true), toast("Message non envoyé. Il est toujours dans la zone de texte.", false);
      // La bulle est fermée, ou montre une autre discussion : on le dit quand même, avec de quoi y revenir.
      lost = { who, text, key: mark };
      toast(`Ton message à ${name} n’est pas parti : ${e.message}`, false, { ms: 12_000, action: { label: "Revenir", run: () => (show(who, id), giveBack(text)) } });
    } finally {
      busy = false;
      sync();
      if (t === turn && !touch) input.focus();
    }
  }
  async function stop() {
    const runId = talk?.pending?.runId;
    if (!runId) return (stopping = "wait"), draw(), loadTalk(); // pas encore connue : on arrête dès qu'elle l'est
    (stopping = "sent"), draw();
    if (sent) sent.stopped = true;
    try {
      const r = await api(`/api/chat/${current}/stop`, { runId });
      if (r.text) giveBack(r.text), (sent = null);
    } catch (e) {
      toast(e.message, false);
    }
    loadTalk();
  }
  async function more() {
    const { at: a, id } = talk.older, from = log.scrollHeight - log.scrollTop;
    const got = await mine(() => api(`/api/chat/${current}?at=${encodeURIComponent(a)}&from=${id}`));
    if (!got) return;
    if (got[1]) return toast(got[1].message, false);
    older = true;
    talk = { ...talk, older: got[0].older, messages: [...got[0].messages, ...talk.messages] };
    draw();
    log.scrollTop = log.scrollHeight - from; // on reste devant le même message
  }

  el.addEventListener("click", (e) => {
    const r = e.target.closest("[data-open]");
    if (r) {
      if (r.dataset.agent !== agentId) show(r.dataset.agent, r.dataset.open);
      else open(r.dataset.open);
      return;
    }
    const act = e.target.closest("button[data-c]")?.dataset.c;
    if (act === "close") close();
    else if (act === "new") fresh();
    else if (act === "list") (listing = !listing), draw();
    else if (act === "agent") onAgent(agentId);
    else if (act === "login") login();
    else if (act === "ticket") close(), onTicket(agentId);
    else if (act === "stop") stop();
    else if (act === "older") more();
    else if (act === "retry") (error = ""), draw(), loadList();
  });
  el.addEventListener("change", (e) => e.target.matches("[data-c=pick]") && e.target.value && show(e.target.value));
  form.addEventListener("submit", (e) => (e.preventDefault(), send()));
  input.addEventListener("input", () => (keepDraft(drafts(), input.value), (key = null), sync()));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !touch) e.preventDefault(), send();
  });
  el.addEventListener("keydown", (e) => e.key === "Escape" && (e.stopPropagation(), close()));
  document.addEventListener("visibilitychange", () => shown() && current && loadTalk());

  let back = null; // ce qui avait la main avant l'ouverture
  function show(id = null, session = null) {
    if (el.hidden) back = holdFocus();
    turn++, clearTimeout(timer);
    if (id !== agentId) sessions = null;
    agentId = id, current = session, talk = null, off = null, error = "", listing = older = stopping = false, sent = null, key = null;
    el.hidden = false;
    input.value = id ? draftOf(drafts()) : "";
    if (!getAuth().auth) return lock(), enter();
    draw();
    if (session) loadTalk();
    loadList();
    if (id && !touch) input.focus({ preventScroll: true });
    else enter();
  }
  /** Rien à écrire encore : la main va au moins à la bulle, qui s'annonce, et Tab mène à son premier choix. */
  const enter = () => el.contains(document.activeElement) || el.focus({ preventScroll: true });
  function close() {
    turn++, clearTimeout(timer);
    const inside = el.contains(document.activeElement) || document.activeElement === document.body;
    el.hidden = true;
    if (inside) back?.();
    back = null;
  }
  return {
    show, close,
    get open() {
      return !el.hidden;
    },
    /** Connexion ouverte ou fermée : la bulle se relit. */
    authChanged: () => el.hidden || show(agentId, current),
  };
}
