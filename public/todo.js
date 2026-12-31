// « À toi de jouer » : tout ce qui attend une réponse, un point après l'autre.
// Le résumé (combien, qui) arrive avec chaque lecture ; les textes viennent de /api/todo.
// Répondre, régler ou reporter fait passer au point suivant ; le serveur (todo.mjs) range aussi dans Multica.
import { api } from "./agent-panel.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { face } from "./faces.js";
import { icon } from "./icons.js";
import { holdFocus } from "./keep-focus.js";
import { keep, kept } from "./kept.js";
import { digitOf, handIn } from "./keys.js";
import { clock, fromField, nextOf, presets, toField, whenText } from "./later.js";
import { dateAt } from "./locale.js";
import { markdown } from "./markdown.js";
import { ask } from "./pick.js";
import { guideLink } from "./guide.js";
import { canSee, guard, lockedNote, notReady, setupHtml } from "./readonly.js";
import { restScene } from "./rest-scene.js";
import { UNDO_MS } from "./undo.js";
import { WAITS, isOff } from "./work.js";
import { keyed } from "./sender.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const KINDS = {
  question: { title: "Questions", icon: "message-circle", says: "te pose une question" },
  decision: { title: "Décisions à prendre", icon: "hand", says: "attend ta décision" },
  blocked: { title: "Tickets bloqués", icon: "octagon-alert", says: "est bloqué" },
  failed: { title: "Tâches planifiées en échec", icon: "triangle-alert", says: "a échoué sur une tâche planifiée" },
  message: { title: "Messages non lus", icon: "inbox", says: "t’a écrit" },
  review: { title: "À relire", icon: "eye", says: "te demande une relecture" },
};
export const URGENT = new Set(["question", "decision", "blocked", "failed"]);
export const saysOf = (kind) => KINDS[kind]?.says ?? "t’attend";
const LATER_KEY = "painel-plus-tard"; // en lecture seule, un report ne vit que sur ce navigateur
const QUICK = ["D’accord, vas-y.", "Non, pas cette fois.", "Donne-moi plus de détails."];

export function ago(iso) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (m < 60) return m < 1 ? "à l’instant" : `il y a ${m} min`;
  if (m < 48 * 60) return `il y a ${Math.round(m / 60)} h`;
  return `le ${dateAt(iso, { day: "numeric", month: "long" })}`;
}
/** Ce qu'un point dit de lui-même, en une ligne. */
export const titleOf = (i) => i.issue?.title || i.schedule?.title || i.title || "Message";
export const draftKey = (i) => (i.issue ? `ticket:${i.issue.id}` : `point:${i.key}`);

export function createTodoPanel(el, { getData, getAuth, login, toast, onAgent, onIssue, onSchedule, onOpen, onChanged, onNew, onCount, onList = () => {}, covered = () => false }) {
  let items = null, later = [], rest = null; // dernière réponse de /api/todo
  let error = "";
  let sig = "", known = null; // résumé et points de la lecture précédente
  let current = null, wish = null, menu = false, showLater = false, wanted = false; // wish : le point demandé, pas encore dans la liste reçue ; wanted : on lit la liste même panneau fermé (page d'accueil)
  let back = null; // le point quitté pour ouvrir sa tâche ou son agent : on y revient en rouvrant la liste
  let handled = 0; // points réglés depuis l'ouverture : la barre avance
  let undo = null; // { key, name, ready, until } : la dernière action, si elle s'annule, et tant que son message est là
  let loading = 0, hush = () => {}; // hush : retire le dernier message
  const quietly = new Set(); // points que tu viens de faire revenir : pas d'annonce
  const busy = new Set(); // points en route vers le serveur : déjà partis de la liste
  const full = new Set(); // textes dépliés
  const lasts = new Map(); // point → dernier commentaire du ticket (ou les choix d'une question), « … » pendant la lecture
  let choices = null, cards = null; // la carte d'une question à choix : son code n'arrive qu'avec la première
  let local = new Map();
  try {
    local = new Map(Object.entries(JSON.parse(kept(LATER_KEY) ?? "{}")));
  } catch {}

  el.innerHTML = `<button type="button" class="close icon-btn" data-td="close" aria-label="Fermer">${icon("x")}</button><h2 id="todo-titre">À toi de jouer</h2>
    <div class="td-lead" role="status"></div><div class="td-now" tabindex="-1"></div><div class="td-list"></div>
    <p class="td-keys" aria-hidden="true"><span><kbd>J</kbd> <kbd>K</kbd> changer</span><span><kbd>R</kbd> répondre</span><span><kbd>E</kbd> c’est réglé</span><span><kbd>H</kbd> plus tard</span><span><kbd>Entrée</kbd> ouvrir</span><span><kbd>Z</kbd> annuler</span></p>`;
  const lead = el.querySelector(".td-lead"), box = el.querySelector(".td-now"), rows = el.querySelector(".td-list"), keysHelp = el.querySelector(".td-keys");

  const agentOf = (id) => getData()?.agents.find((a) => a.id === id);
  const canAct = () => Boolean(getAuth()?.auth);
  const isLocal = (key) => !canAct() && (local.get(key) ?? 0) > Date.now();
  const summary = () => getData()?.todo?.items ?? [];
  const list = () => (items ?? []).filter((i) => !busy.has(i.key) && !isLocal(i.key));
  const putAside = () => [...later.filter((i) => !busy.has(i.key)), ...(items ?? []).filter((i) => isLocal(i.key)).map((i) => ({ ...i, later: { until: new Date(local.get(i.key)).toISOString(), where: "ecran" } }))];
  const find = (key) => items?.find((i) => i.key === key);

  function count() {
    onCount(summary().filter((i) => !isLocal(i.key) && !busy.has(i.key)).length, Boolean(getData()?.todo?.more));
  }
  function take(answer) {
    items = answer.items ?? [], later = answer.later ?? [], rest = answer.rest ?? null, error = "";
  }
  /** Ce que Multica garde en plus de cette liste, en une ligne. */
  const restLine = () => (rest ? `<p class="muted small">Il y en a d’autres dans Multica : ${[rest.messages ? `${rest.messages} message${rest.messages > 1 ? "s" : ""} plus ancien${rest.messages > 1 ? "s" : ""}` : "", rest.tickets ? "des tickets au-delà des 500 premiers" : ""].filter(Boolean).join(" et ")}.</p>` : "");
  async function load() {
    if (!canSee(getAuth())) return render();
    const mine = ++loading;
    try {
      const got = await api("/api/todo");
      if (mine === loading) take(got);
    } catch (e) {
      if (mine === loading) error = e.message;
    }
    if (mine === loading) render(), error || (wish = null);
  }
  /** « Réessayer » : le message d'erreur laisse la place à la lecture. */
  const reload = () => ((error = ""), render(), void load());
  /** Les choix d'une question ne changent pas : les garder évite de redessiner la carte sous le doigt. */
  const forget = () => [...lasts].forEach(([k, v]) => v?.ask || lasts.delete(k));
  /** Ce que l'agent a dit en dernier, quand le point lui-même n'a pas de texte. */
  function readLast(i) {
    if (!i?.issue || (i.text && !i.comment) || lasts.has(i.key)) return;
    lasts.set(i.key, "…");
    api(`/api/todo/last?key=${encodeURIComponent(i.key)}`).then(async (r) => {
      if (r.ask && !choices) (choices = await import("./question-card.js")), (cards = choices.createQuestionCards(box, { toast, of: askOf, send: answer, close: shut }));
      lasts.set(i.key, r.ask ? { ask: r.ask, linked: r.linked } : r.last);
    }).catch(() => lasts.set(i.key, null)).then(() => current === i.key && renderCard());
  }

  // ---------- affichage ----------
  const whoOf = (i) => agentOf(i.agentId)?.name ?? i.from ?? (i.kind === "message" ? "Multica" : "Aucun agent");
  const picture = (i) => (agentOf(i.agentId) ? face(agentOf(i.agentId)) : `<span class="td-ic">${icon(KINDS[i.kind].icon)}</span>`);

  /** La question à choix d'un point, tant qu'elle attend. */
  function askOf(id) {
    const i = (items ?? []).find((x) => x.comment === id), got = i && lasts.get(i.key);
    return got?.ask ? { ...got, i, name: agentOf(i.agentId)?.name ?? "L’agent" } : null;
  }
  /** Une question à choix qui attend encore : l'agent ne reprendra pas tant qu'elle n'a pas sa réponse. */
  const isOpen = (said) => said.ask?.ask.state === "open";
  function textOf(i) {
    const last = lasts.get(i.key);
    if (i.kind === "failed") return i.text ? { text: i.text, plain: true, note: "Raison de l’échec" } : { text: "Multica n’a pas donné la raison de l’échec.", plain: true };
    if (last?.ask) return { text: last.ask.text, ask: last };
    if (i.text) return { text: i.text, ...(i.comment && last === "…" ? { soon: true } : {}) }; // soon : des choix arrivent peut-être, la zone de réponse attend
    if (last === "…") return { wait: true };
    return last ? { text: last.text, note: `Dernier commentaire${last.agentId ? `, de ${esc(agentOf(last.agentId)?.name ?? "un agent")}` : " d’un membre"}, ${ago(last.at)}` } : {};
  }
  function laterMenu() {
    const now = Date.now();
    return `<div class="td-when" role="group" aria-label="Quand le remontrer ?">${presets(now).map((p, k) => `<button type="button" data-td="until" data-at="${p.at}"><kbd>${k + 1}</kbd><span>${p.label}</span><small>${clock(p.at)}</small></button>`).join("")}
      <label><span>À une date</span><input type="datetime-local" min="${toField(now + 120_000)}" max="${toField(now + 364 * 864e5)}" value="${toField(presets(now).find((p) => p.id === "demain").at + 864e5)}" /></label><button type="button" data-td="date">${icon("check")} Choisir</button></div>`;
  }
  let eager = false; // on a cliqué « Répondre » : la main va à la réponse dès qu'elle est là
  const handOver = () => box.querySelector(".q-opt:not(:disabled), .td-reply textarea")?.focus({ preventScroll: true });
  let shown = ""; // ce que montre la carte : on ne la redessine que si cela change
  function renderCard(force = false) {
    const i = find(current), all = list();
    if (!i || !all.includes(i)) {
      shown = "";
      return void (box.innerHTML = "");
    }
    readLast(i);
    const a = agentOf(i.agentId), said = textOf(i), act = canAct();
    const now = JSON.stringify([i, said, menu, act, a?.name, full.has(i.key)]);
    if (now === shown && !force) return;
    const typing = box.contains(document.activeElement) && /^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName), same = box.dataset.key === i.key;
    if (typing && same && !force) return; // on n'interrompt jamais une réponse en cours
    shown = now, box.dataset.key = i.key;
    const about = i.issue ? `<button type="button" class="td-ticket" data-td="open"><b>${esc(i.issue.identifier)}</b> ${esc(i.issue.title)}${icon("chevron-right")}</button>`
      : i.schedule ? `<button type="button" class="td-ticket" data-td="schedule">${esc(i.schedule.title)}${icon("chevron-right")}</button>` : i.title ? `<p class="td-ticket">${esc(i.title)}</p>` : "";
    const does = i.kind === "message" ? (i.label ?? "Message") : saysOf(i.kind);
    box.innerHTML = `<article class="td-item ${i.kind}" aria-label="${esc(`${whoOf(i)} : ${titleOf(i)}`)}">
      <header>${picture(i)}<span class="td-who">${a ? `<button type="button" data-td="agent" title="Voir l’agent">${esc(a.name)}</button>` : `<b>${esc(whoOf(i))}</b>`}<small>${esc(does)}${i.kind === "decision" && i.label && !/décision/i.test(i.label) ? ` (${esc(i.label)})` : ""}, ${ago(i.at)}</small></span></header>
      ${about}
      ${said.wait ? `<p class="muted td-wait">Lecture du dernier commentaire…</p>` : said.text ? `${said.note ? `<p class="td-from">${said.note}</p>` : ""}<div class="td-text ${full.has(i.key) ? "full" : ""}">${said.plain ? `<p>${esc(said.text)}</p>` : markdown(said.text)}</div><button type="button" class="td-more" data-td="more" hidden>${full.has(i.key) ? "Réduire" : "Tout lire"}</button>` : ""}
      ${said.ask ? choices.questionHtml(said.ask.ask, { id: i.comment, can: act, linked: said.ask.linked, name: a?.name, keys: true }) : ""}
      ${i.issue && !said.soon && !isOpen(said) ? `<div class="td-reply"><textarea rows="1" placeholder="Ta réponse${a ? ` à ${esc(a.name)}` : ""}…" aria-label="Ta réponse${a ? ` à ${esc(a.name)}` : ""}" enterkeyhint="enter">${esc(draftOf(draftKey(i)))}</textarea>
        <div class="td-send"><span class="td-quick">${["question", "decision"].includes(i.kind) ? QUICK.map((q) => `<button type="button" data-td="quick">${q}</button>`).join("") : ""}</span><button type="button" class="primary" data-td="send" title="Envoyer (Ctrl+Entrée)">${icon("send")} Envoyer</button></div></div>` : ""}
      <footer>${i.schedule ? `<button type="button" class="primary" data-td="rerun" title="La tâche repart tout de suite, et l’échec est rangé">${icon("repeat-2")} Relancer</button>` : ""}
        ${isOpen(said) ? "" : `<button type="button" data-td="done"${said.soon ? " disabled" : ""} title="${i.inbox?.length ? "Le message est archivé dans Multica" : "Le point quitte la liste"}${i.issue ? " ; le ticket garde son statut" : ""} (E)">${icon("check")} C’est réglé</button>`}
        <button type="button" data-td="later" aria-expanded="${menu}" title="Le remontrer plus tard (H)">${icon("clock")} Plus tard</button>
        ${i.kind === "review" ? `<button type="button" data-td="approve" title="Le ticket passe à « Terminé » dans Multica">${icon("circle-check")} Terminer le ticket</button>` : ""}
        ${i.schedule ? `<button type="button" data-td="schedule">${icon("eye")} Voir la tâche</button>` : ""}
        ${isOpen(said) ? `<button type="button" data-td="done" title="Sans répondre : l’agent attendra toujours (E)">${icon("x")} Retirer de la liste</button>` : ""}</footer>
      ${menu ? laterMenu() : ""}</article>`;
    if (said.ask) cards.sync();
    const t = box.querySelector(".td-text"), area = box.querySelector(".td-reply textarea");
    if (t && (full.has(i.key) || t.scrollHeight > t.clientHeight + 6)) t.nextElementSibling.hidden = false;
    if (area) grow(area);
    if (eager && !wish && !said.soon) (eager = false), handOver();
  }
  /** La zone de réponse suit le texte ; « Envoyer » apparaît dès qu'il y a quelque chose à envoyer. */
  function grow(t) {
    t.closest(".td-reply").classList.toggle("filled", Boolean(t.value.trim()));
    t.style.height = "auto";
    t.style.height = `${Math.min(t.scrollHeight + 2, innerHeight * 0.4)}px`;
  }
  const line = (i, more = "") => `<li><button type="button" class="td-row ${i.key === current ? "on" : ""}" data-key="${esc(i.key)}" data-td="pick" ${i.key === current ? 'aria-current="true"' : ""}>${picture(i)}<span><b>${esc(titleOf(i))}</b><small>${esc([i.issue?.identifier, i.kind === "message" || agentOf(i.agentId) ? whoOf(i) : null, ago(i.at)].filter(Boolean).join(" · "))}</small></span></button>${more}</li>`;
  const asideLine = (i) => {
    const l = i.later, where = l.answered ? "Répondu, " : "";
    return `<li class="td-aside"><span><b>${esc(titleOf(i))}</b><small>${esc([i.issue?.identifier].filter(Boolean).join(""))}${i.issue?.identifier ? " · " : ""}${where}revient ${whenText(l.until)}${l.where === "multica" ? ", aussi dans Multica" : l.where === "ecran" ? ", sur cet écran seulement" : ""}</small></span><button type="button" data-key="${esc(i.key)}" data-td="now" title="Remettre dans la liste">${icon("undo-2")} Remettre</button></li>`;
  };
  function render() {
    const all = list();
    onList({ items: all, ready: items !== null, error });
    if (el.hidden) return;
    const seen = canSee(getAuth());
    keysHelp.hidden = !seen || !all.length || !canAct();
    if (!seen) {
      const n = summary().length;
      const waits = n ? `${n} point${n > 1 ? "s" : ""} ${n > 1 ? "attendent" : "attend"} ta réponse.` : "Rien ne t’attend.";
      lead.innerHTML = notReady(getAuth()) ? setupHtml(`${waits} Ce bureau ne montre pas encore les tickets.`)
        : `<p>${waits}${n ? ` Connecte-toi pour ${n > 1 ? "les" : "le"} lire et y répondre.` : ""}</p><button type="button" class="primary" data-td="login">${icon("lock")} Se connecter</button>`;
      return void (box.innerHTML = rows.innerHTML = shown = "");
    }
    if (wish && all.some((i) => i.key === wish)) (current = wish), (wish = null);
    if (current && !all.some((i) => i.key === current)) current = null;
    current ??= all[0]?.key ?? null;
    const urgent = all.filter((i) => URGENT.has(i.kind)).length, n = all.length, put = putAside();
    lead.innerHTML = error ? `<p class="td-error">Lecture impossible : ${esc(error)} <button type="button" class="link" data-td="reload">Réessayer</button></p>`
      : items === null ? `<p class="muted">Chargement…</p>`
      : n ? `<p><b>${n}</b> ${n > 1 ? "points restent" : "point reste"}${urgent && urgent < n ? `, dont ${urgent} qui ${urgent > 1 ? "attendent" : "attend"} ta réponse` : ""}.</p>${handled ? `<progress max="${handled + n}" value="${handled}" aria-label="${handled} sur ${handled + n}"></progress>` : ""}` : "";
    renderCard();
    rows.innerHTML = `${n || error || items === null ? "" : restScene({ handled, next: put[0] ? `Prochain rappel ${whenText(put[0].later.until)}.` : "" })}${n > 1 ? Object.entries(KINDS).map(([k, v]) => {
      const some = all.filter((i) => i.kind === k);
      return some.length ? `<h3 class="section-title">${v.title} <span class="count">${some.length}</span></h3><ul>${some.map((i) => line(i)).join("")}</ul>` : "";
    }).join("") : ""}${restLine()}${put.length ? `<button type="button" class="wide td-put" data-td="toggle-later" aria-expanded="${showLater}">${icon("clock")} ${put.length} remis à plus tard</button>${showLater ? `<ul>${put.map(asideLine).join("")}</ul>` : ""}` : ""}`;
  }

  // ---------- gestes ----------
  function go(key, { focus = false } = {}) {
    current = key, wish = null, menu = false;
    render();
    if (key) rows.querySelector(".td-row.on")?.scrollIntoView({ block: "nearest" });
    if (focus) box.focus({ preventScroll: true });
    el.scrollTop = 0;
  }
  const step = (n) => {
    const all = list(), at = all.findIndex((i) => i.key === current);
    if (all.length) go(all[Math.min(all.length - 1, Math.max(0, at + n))].key, { focus: true });
  };
  /** Sort le point tout de suite, ouvre le suivant, puis prévient le serveur. En cas d'échec, le point revient. */
  async function leave(i, send, says, { undoable = true, stay = false } = {}) {
    const next = stay ? current : nextOf(list(), i.key), mine = { key: i.key, name: i.issue?.identifier || `« ${titleOf(i).slice(0, 60)} »` };
    busy.add(i.key), handled++;
    count();
    stay ? render() : go(next, { focus: true }); // déjà passé à un autre point : on ne l'en sort pas
    undo = undoable ? mine : null; // une réponse envoyée ne s'annule pas : Z ne doit pas défaire l'action d'avant
    mine.ready = send().then(
      (r) => {
        if (r?.items) loading++, take(r);
        mine.done = r?.done ?? {};
        hush(); // un seul « Annuler » à la fois : le dernier
        hush = toast(says(mine.done), true, undoable ? { action: { label: "Annuler", key: "Z", run: () => revert(mine) }, ms: UNDO_MS } : {});
        mine.until = Date.now() + UNDO_MS;
        return true;
      },
      (e) => {
        handled = Math.max(0, handled - 1);
        if (undo === mine) undo = null;
        toast(`${titleOf(i).slice(0, 60)} : ${e.message}`, false, { action: { label: "Y revenir", run: () => (el.hidden ? open(i.key) : go(i.key, { focus: true })) } });
        return false;
      },
    );
    await mine.ready;
    busy.delete(i.key);
    count(), render(), onChanged();
  }
  async function revert(mine = undo?.until < Date.now() && !hush.shown?.() ? null : undo) {
    if (!mine) return void toast("Rien à annuler.");
    if (undo === mine) undo = null;
    hush();
    if (!(await mine.ready)) return;
    quietly.add(mine.key);
    try {
      const r = await (mine.revert ?? (() => api("/api/todo/act", { key: mine.key, act: "back" })))();
      if (r?.items) loading++, take(r);
      handled = Math.max(0, handled - 1);
      if (!el.hidden) go(find(mine.key)?.key ?? current, { focus: true });
      else render();
      toast(`Annulé : ${mine.name} est revenu.`);
      count(), onChanged();
    } catch (e) {
      toast(`Impossible d’annuler : ${e.message}`, false);
    }
  }
  const send = (i, act, more) => () => api("/api/todo/act", { key: i.key, act, ...more });
  const only = (d) => (d.refused ? ", ici seulement : Multica n’a pas pris le report" : d.where === "multica" ? ", ici et dans Multica" : ", noté dans le bureau");

  function putLater(i, at) {
    menu = false;
    if (!canAct()) {
      // Lecture seule : rien ne s'écrit sur le serveur.
      local.set(i.key, at);
      keep(LATER_KEY, JSON.stringify(Object.fromEntries([...local].filter(([, t]) => t > Date.now()))));
      const next = nextOf([...list(), i], i.key);
      toast(`Revient ${whenText(at)}, sur cet écran seulement.`);
      return count(), go(next === i.key ? null : next);
    }
    return leave(i, send(i, "later", { until: new Date(at).toISOString() }), (d) => `Revient ${whenText(d.until ?? at)}${only(d)}.`);
  }
  function reply(i) {
    const key = draftKey(i), text = draftOf(key).trim(), a = agentOf(i.agentId);
    if (!text) return box.querySelector("textarea")?.focus();
    // Le brouillon ne part qu'une fois la réponse arrivée.
    leave(i, async () => {
      await keyed([i.issue.id, text], (again) => api(`/api/issues/${i.issue.id}/comment`, { text, agentId: a?.id, agentName: a?.name, again }));
      if (draftOf(key).trim() === text) dropDraft(key);
      return api("/api/todo/act", { key: i.key, act: "answered" }).catch(() => null); // la réponse est partie : le reste n'est pas un échec
    }, () => (a ? `Réponse envoyée à ${a.name}.` : "Réponse ajoutée au ticket."), { undoable: false });
  }
  /** Un choix cliqué : la carte attend l'accord de Multica, puis le point suivant s'ouvre. */
  async function answer(id, body, { it, text, keepalive }) {
    const { i, name, linked } = it;
    let out;
    try {
      out = await (linked ? api(`/api/answer/${encodeURIComponent(id)}`, body, { keepalive }) : keyed([i.issue.id, id, text], (again) => api(`/api/ticket/${encodeURIComponent(i.issue.id)}/comment`, { text, parent: id, again }, { keepalive })));
    } catch (e) {
      if (e.gone) lasts.delete(i.key), load();
      throw e;
    }
    leave(i, () => api("/api/todo/act", { key: i.key, act: "answered" }).catch(() => null), () => (out.started === false ? `Réponse gardée, mais ${name} n’a pas démarré : écris-lui dans le ticket.` : linked ? `${name} reprend avec ta réponse.` : `Réponse envoyée à ${name}.`), { undoable: false, stay: current !== i.key });
  }
  const shut = (id, b) => ask(b, { text: "Fermer cette question sans y répondre ?", hint: "L’agent ne reprend pas le travail, et la question ne pourra plus être rouverte.", choices: [{ label: "Fermer la question", tone: "danger", run: () => {
    const { i } = askOf(id);
    leave(i, async () => (await api(`/api/answer/${encodeURIComponent(id)}/close`, {}), api("/api/todo/act", { key: i.key, act: "answered" }).catch(() => null)), () => "Question fermée.", { undoable: false });
  } }] });
  function done(i, b = box.querySelector('[data-td="done"]')) {
    const said = textOf(i);
    if (said.soon) return; // des choix arrivent peut-être
    if (!isOpen(said)) return leave(i, send(i, "done"), (d) => `Réglé${d.where === "multica" ? ", et archivé dans Multica" : ""}.${d.stays ? " Le ticket garde son statut." : ""}`);
    ask(b, { text: "L’agent attend toujours ta réponse.", hint: "Retirée de la liste, la question reste ouverte dans son ticket, et plus rien ne te la rappellera.", choices: [
      { label: "Retirer de la liste", run: () => leave(i, send(i, "done"), () => `Retiré de la liste. La question reste ouverte dans ${i.issue.identifier}.`) },
      ...(said.ask.linked ? [{ label: "Fermer la question", tone: "danger", run: () => shut(i.comment, b) }] : []),
    ] });
  }
  /** Relance la tâche planifiée ; son échec est alors compris, donc rangé. */
  const rerun = (i) => leave(i, async () => {
    await api(`/api/schedules/${i.schedule.id}/trigger`, {});
    return api("/api/todo/act", { key: i.key, act: "done" }).catch(() => null);
  }, () => (isOff(agentOf(i.agentId)) ? `« ${i.schedule.title} » est relancée. ${WAITS}` : `« ${i.schedule.title} » est relancée.`), { undoable: false });
  function approve(i) {
    const url = `/api/issues/${i.issue.id}/status`;
    leave(i, async () => {
      await api(url, { status: "done" });
      return api("/api/todo/act", { key: i.key, act: "done" }).catch(() => null);
    }, () => `${i.issue.identifier} est terminé.`);
    undo.revert = async () => (await api(url, { status: "in_review" }), api("/api/todo/act", { key: i.key, act: "back" }));
  }

  function run(act, i, b) {
    if (act === "close") return close();
    if (act === "login") return login();
    if (act === "reload") return reload();
    if (act === "toggle-later") return (showLater = !showLater), render();
    if (act === "pick") return go(b.dataset.key, { focus: matchMedia("(hover: hover)").matches });
    if (act === "now") {
      const key = b.dataset.key;
      if (!canAct()) return local.delete(key), keep(LATER_KEY, JSON.stringify(Object.fromEntries(local))), count(), render();
      b.disabled = true, quietly.add(key);
      return void api("/api/todo/act", { key, act: "back" }).then((r) => (loading++, take(r), count(), onChanged(), toast("Remis dans la liste.")), (e) => toast(`Impossible : ${e.message}`, false)).then(render);
    }
    if (!i) return;
    if (["agent", "schedule"].includes(act)) back = i.key;
    if (act === "agent") return onAgent(i.agentId);
    if (act === "open") return onIssue(i.issue.id);
    if (act === "schedule") return onSchedule(i.schedule.id);
    if (act === "more") return full[full.has(i.key) ? "delete" : "add"](i.key), renderCard(true);
    if (act === "later") return (menu = !menu), renderCard(true), box.querySelector(menu ? ".td-when button" : '[data-td="later"]')?.focus({ preventScroll: true }), menu && box.querySelector(".td-when").scrollIntoView({ block: "nearest" });
    if (act === "until") return putLater(i, Number(b.dataset.at));
    if (act === "date") {
      const at = fromField(box.querySelector(".td-when input").value);
      return at > Date.now() + 60_000 && at < Date.now() + 365 * 864e5 ? putLater(i, at) : toast("Choisis une date à venir, dans l’année.", false);
    }
    if (!canAct()) return login();
    if (act === "quick") {
      const t = box.querySelector("textarea");
      t.value = t.value.trim() ? `${t.value.trim()} ${b.textContent}` : b.textContent;
      keepDraft(draftKey(i), t.value), grow(t);
      return box.querySelector('[data-td="send"]').focus({ preventScroll: true });
    }
    if (act === "send") return reply(i);
    if (act === "done") return done(i, b);
    if (act === "rerun") return rerun(i);
    if (act === "approve") return approve(i);
  }

  el.addEventListener("input", (e) => {
    const i = e.target.matches(".td-reply textarea") && find(current);
    if (i) keepDraft(draftKey(i), e.target.value), grow(e.target), (wish = null);
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-td]");
    // Le second clic d'un double clic tomberait sur le point suivant, déjà à la même place.
    if (b && !(e.detail > 1 && ["done", "approve", "rerun"].includes(b.dataset.td))) run(b.dataset.td, find(current), b);
  });
  // Au clavier, sans toucher à la souris. En phase de capture : ces touches ne pilotent pas le bureau derrière.
  addEventListener("keydown", (e) => {
    if (el.hidden || covered() || e.altKey || document.querySelector("dialog[open]")) return;
    const at = document.activeElement, field = /^(TEXTAREA|INPUT|SELECT)$/.test(at?.tagName ?? ""), stop = () => (e.preventDefault(), e.stopPropagation());
    if (!handIn(el, at)) return;
    if (e.key === "Escape" && (field || menu)) {
      stop();
      if (menu) (menu = false), renderCard(true);
      return box.focus({ preventScroll: true });
    }
    if (field) {
      if (at.tagName === "TEXTAREA" && e.key === "Enter" && (e.ctrlKey || e.metaKey) && !at.matches("[data-qt]")) stop(), run("send", find(current));
      if (at.type === "datetime-local" && e.key === "Enter") stop(), run("date", find(current));
      return;
    }
    if (e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase(), i = find(current), n = digitOf(e), press = (act) => i && (stop(), run(act, i));
    if (k === "j" || k === "arrowdown") return stop(), step(1);
    if (k === "k" || k === "arrowup") return stop(), step(-1);
    // Une touche gardée enfoncée fait défiler les points ; elle n'agit qu'une fois.
    if (e.repeat && (n || ["e", "h", "r", "z", "enter"].includes(k))) return stop();
    if (k === "z") {
      const held = box.querySelector('[data-qa="undo"]'); // une réponse pas encore partie : c'est elle qu'on retient
      return stop(), held ? held.click() : revert();
    }
    if (menu && n) return stop(), box.querySelectorAll('[data-td="until"]')[n - 1]?.click();
    const nth = n && box.querySelectorAll(".q-card button.q-opt")[n - 1];
    if (nth) return stop(), nth.click();
    if (k === "e") return press("done");
    if (k === "h") return press("later");
    if (k === "r") {
      const t = box.querySelector(".td-reply textarea, .q-card textarea");
      if (t?.closest("details")) t.closest("details").open = true;
      return i?.issue ? (stop(), t?.focus()) : undefined;
    }
    if (k === "enter" && (at === box || !el.contains(at))) return press(i?.issue ? "open" : i?.schedule ? "schedule" : "agent");
  }, true);
  // En direct : un message arrivé sur le point ouvert s'affiche sans attendre la prochaine lecture.
  let soon = null;
  addEventListener("multica:direct", (e) => {
    if (!["inbox", "comment", "issue"].includes(e.detail?.type) || (el.hidden && !wanted)) return;
    forget();
    clearTimeout(soon), (soon = setTimeout(load, 900));
  });
  guard(el, getAuth);

  let opener = null; // ce qui avait la main avant l'ouverture
  /** Ouvre la liste, sur un point précis si key est donné ; answer = la zone de réponse est prête. */
  function open(key = null, { answer = false } = {}) {
    const was = el.hidden;
    if (was) handled = 0;
    el.hidden = false, menu = false;
    wish = key, back = null;
    onOpen(); // une autre fiche se ferme : elle a rendu la main
    if (was) opener = holdFocus();
    render();
    if (!answer) return box.focus({ preventScroll: true }), load();
    eager = Boolean(wish) || !box.querySelector(".q-opt, .td-reply textarea");
    eager ? box.focus({ preventScroll: true }) : handOver();
    load();
  }
  function close() {
    const inside = el.contains(document.activeElement);
    el.hidden = true, menu = false, current = wish = null;
    if (inside) opener?.();
    opener = null;
  }
  // Un point remis à plus tard revient tout seul, et une lecture ratée se retente.
  setInterval(() => (count(), error ? again() : local.size && render()), 60_000);
  const again = () => (!el.hidden || wanted) && load();

  return {
    open, close, load, reload,
    toggle: () => (el.hidden ? open(back) : close()),
    get isOpen() {
      return !el.hidden;
    },
    /** La page d'accueil suit la même liste (onList), même panneau fermé. */
    watch(on) {
      if (on === wanted) return;
      if ((wanted = on)) load();
    },
    /** À chaque lecture : compte les points et signale les nouveaux. */
    onData() {
      const list = summary(), next = JSON.stringify(list);
      if (known) {
        const fresh = list.filter((i) => !known.has(i.key) && !quietly.has(i.key) && URGENT.has(i.kind));
        for (const i of list) quietly.delete(i.key);
        if (fresh.length) onNew(fresh);
      }
      // Un point revenu après être parti s'annonce de nouveau ; celui que cachait une question, non.
      known = new Set(list.flatMap((i) => (i.over ? [i.key, i.over] : [i.key])));
      count();
      if (next !== sig) {
        sig = next;
        forget();
        again();
      } else error ? again() : render();
    },
    authChanged: again,
  };
}

/** Le texte d'une notification du navigateur. Elle remplace la précédente : elle dit aussi combien de points attendent en tout. */
export function noticeOf(items, nameOf, total = 0) {
  const one = items.length === 1 ? items[0] : null, all = total > items.length ? ` ${total} points t’attendent en tout.` : "";
  return { title: one ? `${nameOf(one.agentId) ?? "Un agent"} ${saysOf(one.kind)}` : `${items.length} points t’attendent`, body: (one?.ref ? `Ticket ${one.ref}.` : "Ouvre le bureau pour répondre.") + all };
}

/**
 * Notifications : envoyées par l'ordinateur quand le serveur le permet (DESKTOP_NOTIFY),
 * sinon par le navigateur, qui les réserve aux adresses sécurisées (localhost ou HTTPS).
 */
export function createNotices({ row, input, note, getAuth, toast, onOpen }) {
  const KEY = "painel-notifs";
  const inBrowser = window.isSecureContext && "Notification" in window;
  let server = { available: false, on: false };
  const browserOn = () => inBrowser && Notification.permission === "granted" && kept(KEY) === "oui";

  function show() {
    const locked = server.available && !getAuth()?.auth;
    // Au doigt, le navigateur ne montre pas de notification depuis la page : « Prévenir cet appareil » s'en charge (phone.js).
    row.hidden = !server.available && matchMedia("(pointer: coarse)").matches;
    input.checked = server.available ? server.on : browserOn();
    input.disabled = server.available ? locked : !inBrowser || Notification.permission === "denied";
    note.innerHTML = locked ? lockedNote(getAuth())
      : server.available ? "Quand un agent t’attend, même onglet caché"
      : !inBrowser ? `Ce navigateur ne sait pas le faire. Il faut l’activer sur le serveur : ${guideLink("reglages", "réglage DESKTOP_NOTIFY")}`
      : Notification.permission === "denied" ? "Bloquées par le navigateur"
      : "Quand un agent t’attend, tant que cette page est ouverte";
  }
  async function sync() {
    if (canSee(getAuth())) server = await api("/api/notify").catch(() => server);
    show();
  }
  input.addEventListener("change", async () => {
    const on = input.checked;
    try {
      if (server.available) server = await api("/api/notify", { on, test: on });
      else {
        if (on && (await Notification.requestPermission()) !== "granted") throw new Error("le navigateur a refusé");
        keep(KEY, on ? "oui" : "non");
      }
      toast(on ? "Notifications activées." : "Notifications coupées.");
    } catch (e) {
      toast(`Réglage impossible : ${e.message}`, false);
      if (server.available) return sync(); // l'ordinateur n'y arrive pas : le navigateur peut prendre le relais
    }
    show();
  });
  return {
    sync,
    pushed: false, // cet appareil reçoit déjà les notifications du bureau (phone.js) : pas deux fois la même
    /** Nouveaux points : le navigateur prévient seulement si l'ordinateur ne le fait pas déjà et que la page n'est pas devant. */
    async tell(items, nameOf, total) {
      if (this.pushed || document.visibilityState === "visible") return;
      if (server.available) await sync(); // l'ordinateur a pu échouer depuis : c'est alors au navigateur de prévenir
      if (server.available || !browserOn()) return;
      const { title, body } = noticeOf(items, nameOf, total);
      const show = () => {
        const n = new Notification(title, { body, icon: "/brand/logo.svg", tag: "multica-3d", renotify: true });
        n.onclick = () => (window.focus(), onOpen(), n.close());
      };
      // Chaque onglet ouvert reçoit la même nouvelle : un seul la fait sonner.
      if (!navigator.locks) return show();
      await navigator.locks.request(`annonce:${items.map((i) => i.key).join()}`, { ifAvailable: true }, (first) => first && (show(), new Promise((r) => setTimeout(r, 5000))));
    },
  };
}
