// « À toi de jouer » : tout ce qui attend une réponse, dans une seule liste.
// Le résumé (combien, qui) arrive avec chaque lecture ; les textes viennent de /api/todo.
import { api } from "./agent-panel.js";
import { face } from "./faces.js";
import { icon } from "./icons.js";
import { LOCALE, TZ } from "./locale.js";
import { markdown } from "./markdown.js";
import { canSee, guard } from "./readonly.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { failed } from "./sender.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const KINDS = {
  question: { title: "Questions", icon: "message-circle", says: "te pose une question" },
  decision: { title: "Décisions à prendre", icon: "hand", says: "attend ta décision" },
  blocked: { title: "Tickets bloqués", icon: "octagon-alert", says: "est bloqué" },
  failed: { title: "Tâches planifiées en échec", icon: "triangle-alert", says: "a échoué sur une tâche planifiée" },
  review: { title: "À relire", icon: "eye", says: "te demande une relecture" },
};
export const URGENT = new Set(["question", "decision", "blocked", "failed"]);
export const saysOf = (kind) => KINDS[kind]?.says ?? "t’attend";
const LATER_MS = 3 * 3600_000;
const LATER_KEY = "painel-plus-tard";

function ago(iso) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
  if (m < 60) return m < 1 ? "à l’instant" : `il y a ${m} min`;
  if (m < 48 * 60) return `il y a ${Math.round(m / 60)} h`;
  return `le ${new Date(iso).toLocaleDateString(LOCALE, { timeZone: TZ, day: "numeric", month: "long" })}`;
}

export function createTodoPanel(el, { getData, getAuth, login, toast, onAgent, onIssue, onSchedule, onOpen, onChanged, onNew, onCount }) {
  let items = null; // dernière réponse de /api/todo
  let error = "";
  let sig = "";
  let known = null; // points de la lecture précédente
  let sending = false; // réponse en route : on ne redessine rien, on n'envoie pas deux fois
  const opened = new Set(); // textes dépliés
  let replying = null; // point auquel on répond
  let showLater = false;
  const draftKey = (i) => (i.issue ? `ticket:${i.issue.id}` : `point:${i.key}`); // le même brouillon que dans la fiche du ticket
  const later = new Map(Object.entries(JSON.parse(localStorage.getItem(LATER_KEY) ?? "{}")));

  const agentOf = (id) => getData()?.agents.find((a) => a.id === id);
  const isLater = (key) => (later.get(key) ?? 0) > Date.now();
  const saveLater = () => localStorage.setItem(LATER_KEY, JSON.stringify(Object.fromEntries([...later].filter(([, t]) => t > Date.now()))));
  const summary = () => getData()?.todo?.items ?? [];

  function count() {
    onCount(summary().filter((i) => !isLater(i.key)).length);
  }

  async function load() {
    if (!canSee(getAuth())) return render();
    try {
      items = (await api("/api/todo")).items;
      error = "";
    } catch (e) {
      error = e.message;
    }
    render();
  }

  function card(i) {
    const a = agentOf(i.agentId), open = replying === i.key;
    const title = i.issue ? `<button type="button" class="td-ticket" data-td="open"><b>${esc(i.issue.identifier)}</b> ${esc(i.issue.title)}</button>`
      : i.schedule ? `<button type="button" class="td-ticket" data-td="schedule">${esc(i.schedule.title)}</button>` : "";
    return `<article class="td-item ${i.kind}" data-key="${esc(i.key)}">
      <header>${a ? face(a) : `<span class="td-ic">${icon(KINDS[i.kind].icon)}</span>`}
        <span class="td-who">${a ? `<button type="button" data-td="agent" title="Voir l’agent">${esc(a.name)}</button>` : "Aucun agent"}<small>${esc([i.kind === "decision" || i.kind === "question" ? i.label : null, ago(i.at)].filter(Boolean).join(", "))}</small></span></header>
      ${title}
      ${i.text ? `<div class="td-text ${opened.has(i.key) ? "full" : ""}">${markdown(i.text)}</div><button type="button" class="td-more" data-td="more" ${opened.has(i.key) ? "" : "hidden"}>${opened.has(i.key) ? "Réduire" : "Tout lire"}</button>` : ""}
      ${open ? `<label class="td-reply"><span>Ta réponse${a ? ` à ${esc(a.name)}` : ""}</span><textarea rows="3" placeholder="Écris ta réponse…">${esc(draftOf(draftKey(i)))}</textarea></label>` : ""}
      <footer>${open
        ? `<button type="button" class="primary" data-td="send">${icon("send")} Envoyer</button><button type="button" data-td="cancel">Annuler</button>`
        : `${i.issue ? `<button type="button" class="primary" data-td="reply">${icon("corner-down-left")} Répondre</button>` : i.schedule ? `<button type="button" class="primary" data-td="schedule">${icon("eye")} Voir la tâche</button>` : a ? `<button type="button" class="primary" data-td="agent">${icon("eye")} Voir l’agent</button>` : ""}
           ${i.inbox?.length ? `<button type="button" data-td="read">${icon("check")} Marquer comme lue</button>` : ""}
           ${isLater(i.key) ? `<button type="button" data-td="now">${icon("undo-2")} Remettre dans la liste</button>` : `<button type="button" data-td="later" title="Le cacher pendant 3 heures, sur cet écran">${icon("clock")} Plus tard</button>`}`}</footer>
    </article>`;
  }

  function render() {
    if (el.hidden || sending) return;
    const typing = el.contains(document.activeElement) && document.activeElement.tagName === "TEXTAREA";
    if (typing) return; // on n'efface jamais une réponse en cours
    const top = el.scrollTop;
    const head = `<button type="button" class="close icon-btn" data-td="close" aria-label="Fermer">${icon("x")}</button><h2>À toi de jouer</h2>`;
    if (!canSee(getAuth())) {
      const n = summary().length;
      el.innerHTML = `${head}<p>${n ? `${n} point${n > 1 ? "s" : ""} ${n > 1 ? "attendent" : "attend"} ta réponse.` : "Rien ne t’attend."} Connecte-toi pour les lire et répondre.</p><button type="button" class="primary" data-td="login">${icon("lock")} Connexion</button>`;
      return;
    }
    const now = (items ?? []).filter((i) => !isLater(i.key)), put = (items ?? []).filter((i) => isLater(i.key));
    const urgent = now.filter((i) => URGENT.has(i.kind)).length, rest = now.length - urgent;
    const lead = error ? `<p class="td-error">Lecture impossible : ${esc(error)}</p>`
      : items === null ? `<p class="muted">Chargement…</p>`
      : !now.length ? `<div class="td-empty">${icon("circle-check")}<p><b>Rien ne t’attend.</b><br />Les questions, décisions et blocages des agents s’afficheront ici.</p></div>`
      : `<p class="muted">${[urgent ? `${urgent} point${urgent > 1 ? "s" : ""} ${urgent > 1 ? "attendent" : "attend"} ta réponse` : "", rest ? `${rest} relecture${rest > 1 ? "s" : ""}` : ""].filter(Boolean).join(" et ")}.</p>`;
    el.innerHTML = `${head}${lead}${Object.entries(KINDS).map(([k, v]) => {
      const list = now.filter((i) => i.kind === k);
      return list.length ? `<h3 class="section-title">${v.title} <span class="count">${list.length}</span></h3>${list.map(card).join("")}` : "";
    }).join("")}${put.length ? `<button type="button" class="wide td-put" data-td="toggle-later" aria-expanded="${showLater}">${icon("clock")} ${put.length} remis à plus tard</button>${showLater ? put.map(card).join("") : ""}` : ""}`;
    for (const t of el.querySelectorAll(".td-text")) if (t.scrollHeight > t.clientHeight + 6) t.nextElementSibling.hidden = false;
    el.scrollTop = top;
  }

  const find = (t) => items?.find((i) => i.key === t.closest("[data-key]")?.dataset.key);
  /** Marque la ou les questions d'un point comme lues dans Multica. */
  async function markRead(i) {
    for (const id of i.inbox ?? []) await api("/api/catalog/do/inbox-read", { params: { id } });
  }
  function drop(i) {
    items = items.filter((x) => x.key !== i.key);
    if (replying === i.key) replying = null;
    render();
    onChanged();
  }

  el.addEventListener("input", (e) => {
    const i = e.target.matches("textarea") && find(e.target);
    if (i) keepDraft(draftKey(i), e.target.value);
  });
  el.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && e.target.matches("textarea")) el.querySelector('[data-td="send"]')?.click();
  });
  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-td]");
    if (!b) return;
    const act = b.dataset.td, i = find(b);
    if (act === "close") return close();
    if (act === "login") return login();
    if (act === "toggle-later") return (showLater = !showLater), render();
    if (!i) return;
    if (act === "agent") return onAgent(i.agentId);
    if (act === "open") return onIssue(i.issue.id);
    if (act === "schedule") return onSchedule(i.schedule.id);
    if (act === "more") {
      const full = b.previousElementSibling.classList.toggle("full");
      opened[full ? "add" : "delete"](i.key);
      return void (b.textContent = full ? "Réduire" : "Tout lire");
    }
    if (act === "later" || act === "now") {
      if (act === "later") later.set(i.key, Date.now() + LATER_MS);
      else later.delete(i.key);
      saveLater();
      count();
      return render();
    }
    if (act === "reply" || act === "cancel") {
      document.activeElement?.blur();
      replying = act === "reply" ? i.key : null;
      render();
      return el.querySelector(".td-reply textarea")?.focus();
    }
    if (sending) return;
    b.disabled = sending = true;
    try {
      if (act === "read") {
        await markRead(i);
        toast("Question marquée comme lue.");
      } else if (act === "send") {
        const text = draftOf(draftKey(i)).trim();
        if (!text) return void (b.disabled = sending = false), el.querySelector(".td-reply textarea")?.focus();
        const a = agentOf(i.agentId);
        await api(`/api/issues/${i.issue.id}/comment`, { text, agentId: a?.id, agentName: a?.name });
        dropDraft(draftKey(i));
        // La réponse est partie : si la question ne peut pas être cochée, ce n'est pas un échec.
        await markRead(i).catch(() => {});
        toast(a ? `Réponse envoyée à ${a.name}.` : "Réponse ajoutée au ticket.");
        document.activeElement?.blur();
        replying = null;
        sending = false;
        if (i.kind !== "question") return void load(); // le ticket garde son statut : il reste dans la liste
      }
      sending = false;
      drop(i);
    } catch (err) {
      b.disabled = sending = false;
      toast(act === "send" ? `Réponse non envoyée. ${failed(err)}` : `Échec : ${err.message}`, false, { ms: 7000 });
    }
  });
  guard(el, getAuth);

  function open() {
    el.hidden = false;
    onOpen();
    render();
    load();
  }
  function close() {
    el.hidden = true;
    replying = null;
  }
  setInterval(count, 60_000); // un point remis à plus tard revient tout seul

  return {
    open, close, load,
    toggle: () => (el.hidden ? open() : close()),
    get isOpen() {
      return !el.hidden;
    },
    /** À chaque lecture : compte les points et signale les nouveaux. */
    onData() {
      const list = summary(), next = JSON.stringify(list);
      if (known) {
        const fresh = list.filter((i) => !known.has(i.key) && URGENT.has(i.kind));
        if (fresh.length) onNew(fresh);
      }
      // Un point revenu après être parti s'annonce de nouveau ; celui que cachait une question, non.
      known = new Set(list.flatMap((i) => (i.over ? [i.key, i.over] : [i.key])));
      count();
      if (next !== sig) {
        sig = next;
        if (!el.hidden) load();
      } else render();
    },
    authChanged: () => !el.hidden && load(),
  };
}

/**
 * Notifications : envoyées par l'ordinateur quand le serveur le permet (DESKTOP_NOTIFY),
 * sinon par le navigateur, qui les réserve aux adresses sécurisées (localhost ou HTTPS).
 */
export function createNotices({ row, input, note, getAuth, toast, onOpen }) {
  const KEY = "painel-notifs";
  const inBrowser = window.isSecureContext && "Notification" in window;
  let server = { available: false, on: false };
  const browserOn = () => inBrowser && Notification.permission === "granted" && localStorage.getItem(KEY) === "oui";

  function show() {
    const locked = server.available && !getAuth()?.auth;
    row.hidden = false;
    input.checked = server.available ? server.on : browserOn();
    input.disabled = server.available ? locked : !inBrowser || Notification.permission === "denied";
    note.textContent = locked ? "Connecte-toi pour changer ce réglage"
      : server.available ? "Quand un agent t’attend, même onglet caché"
      : !inBrowser ? "À activer sur le serveur (voir le README)"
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
        localStorage.setItem(KEY, on ? "oui" : "non");
      }
      toast(on ? "Notifications activées." : "Notifications coupées.");
    } catch (e) {
      toast(`Réglage impossible : ${e.message}`, false);
    }
    show();
  });
  return {
    sync,
    /** Nouveaux points : le navigateur prévient seulement si l'ordinateur ne le fait pas déjà et que la page n'est pas devant. */
    tell(items, nameOf) {
      if (server.available || !browserOn() || document.visibilityState === "visible") return;
      const one = items.length === 1 ? items[0] : null;
      const n = new Notification(one ? `${nameOf(one.agentId) ?? "Un agent"} ${saysOf(one.kind)}` : `${items.length} points t’attendent`, {
        body: one?.ref ? `Ticket ${one.ref}` : "Ouvre le bureau pour répondre.", icon: "/brand/logo.svg", tag: "multica-3d",
      });
      n.onclick = () => (window.focus(), onOpen(), n.close());
    },
  };
}
