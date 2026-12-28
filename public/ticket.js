// La fiche ticket : une seule, complète, ouverte de partout. Elle se relit toute seule sans gêner
// (texte en cours, curseur et défilement restent en place), se pilote au clavier et a son adresse.
import { api } from "./agent-panel.js";
import { createTray, uploadAll } from "./attach.js";
import { createComposer } from "./composer.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { setTicket } from "./extras.js";
import { face } from "./faces.js";
import { icon } from "./icons.js";
import { ask, closePick, pick, pickOpen } from "./pick.js";
import { createQuestionCards, plainOf } from "./question-card.js";
import { READ_ONLY, canSee, guard } from "./readonly.js";
import { act, createEditor } from "./ticket-edit.js";
import { createMore, quickActions, quickKnown } from "./ticket-more.js";
import { createView, esc, patch } from "./ticket-view.js";
import { createUndo } from "./undo.js";
import { ago, lasted, when } from "./when.js";

const HELP = [["S", "Statut"], ["A", "Responsable"], ["P", "Priorité"], ["R", "Répondre au dernier message"], ["C", "Écrire un nouveau message"], ["Q", "Lancer une action rapide"], ["G", "Glisser une consigne à l’agent au travail"], ["E", "Suivre les exécutions"], ["Z", "Annuler la dernière action"], ["Ctrl + Entrée", "Envoyer"], ["Échap", "Fermer"]];
const TABS = ["talk", "runs", "time"];
// L'onglet demandé par les autres vues, avec les noms de l'ancienne fiche.
const TAB_OF = { comments: "talk", runs: "runs", timeline: "time", talk: "talk", time: "time" };
const hueOf = (s) => [...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export function createTicketSheet(el, { getData, getAuth, login = () => {}, toast, onAgent, onFull = () => {}, onForm = () => {}, onChanged = () => {}, onRead = () => {} }) {
  el.classList.add("tk");
  el.setAttribute("aria-label", "Ticket");
  el.tabIndex = -1;
  let d = null; // { issue, comments, runs, more, around, aroundReady, timeline, error }
  let ref = null, chat = null; // ticket demandé, ou exécution sans ticket
  let tab = "talk", recent = 25, back = [], opener = null;
  let folk = [], me = null; // personnes de l'espace de travail
  let editing = null; // « title » ou « desc » : cette partie ne se redessine pas
  let unfolded = false, seen = 0;
  const open = new Set(), shown = new Set(); // discussions résolues dépliées ; exécutions dont on lit les étapes
  const steps = new Map(); // exécution → { list, last, cut, loading, error }
  let parts = null, composer = null;
  let at = 0, busy = 0, stamp = 0, timer = null, readAt = 0, stepsAt = 0, arrived = 0;
  guard(el, getAuth);

  const can = () => Boolean(getAuth()?.auth);
  const agentOf = (id) => getData()?.agents.find((a) => a.id === id);
  const personOf = (w) => folk.find((p) => p.id === w?.id);
  const nameOf = (w, other) => (w && ((w.type === "agent" && agentOf(w.id)?.name) || personOf(w)?.name)) || (other !== undefined ? other : { agent: "agent retiré", squad: "équipe", member: "membre" }[w?.type] ?? "Multica");
  function portrait(w, cls = "") {
    if (w?.type === "agent" && agentOf(w.id)) return face(agentOf(w.id), cls);
    if (w?.type === "member") {
      const n = nameOf(w), letters = n.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
      return `<span class="face tk-face" style="--h:${hueOf(w.id)}" aria-hidden="true">${esc(letters)}</span>`;
    }
    return `<span class="face tk-face plain" aria-hidden="true">${icon(w?.type === "squad" ? "users-round" : w?.type === "agent" ? "user" : "settings")}</span>`;
  }
  const view = createView({ nameOf, portrait });
  const undo = createUndo({ toast });
  const closed = () => el.hidden || !d?.issue;

  // ---------- lecture ----------
  const reload = {
    /** Pendant une écriture, une lecture partie avant ne doit pas effacer ce qu'on vient de changer. */
    async during(p) {
      busy++;
      try {
        return await p;
      } finally {
        busy--;
        stamp++;
      }
    },
    soon: () => setTimeout(() => !closed() && load(), 250),
  };
  async function people() {
    try {
      const r = await api("/api/ticket/people");
      (folk = r.people), (me = r.me);
      if (!el.hidden) (render(), composer?.refresh());
    } catch {} // les agents ont déjà leur nom ; le reste s'affiche en générique
  }
  async function load({ around = false } = {}) {
    if (!ref) return;
    const mine = ++at, from = stamp, want = ref;
    readAt = Date.now();
    let got;
    try {
      got = await api(`/api/ticket/${encodeURIComponent(want)}?recent=${recent}`);
    } catch (e) {
      got = { error: e.message };
    }
    if (mine !== at || want !== ref || el.hidden) return;
    if (busy || from !== stamp) return void reload.soon(); // une écriture est passée entre-temps
    if (got.error) {
      if (d?.issue) return; // la fiche déjà lue reste ; la prochaine relecture dira la suite
      d = { error: got.error };
      return render();
    }
    const first = !d?.issue;
    if (!first) {
      const known = new Set(d.comments.map((c) => c.id)), last = d.comments.reduce((m, c) => (c.at > m ? c.at : m), "");
      arrived += got.comments.filter((c) => !known.has(c.id) && c.at > last && !(c.who?.type === "member" && c.who.id === me)).length;
    }
    d = { ...got, around: d?.around ?? null, aroundReady: d?.aroundReady ?? null, timeline: d?.timeline ?? null };
    setTicket(d.issue.identifier ?? d.issue.id);
    if (first) {
      onRead(d.issue);
      for (const r of d.runs) if (r.live) shown.add(r.id);
      if (tab === "runs" && !shown.size && d.runs[0]) shown.add(d.runs[0].id);
    }
    if (first || around) readAround();
    if (first && can()) quickActions().then(() => d?.issue && render());
    if (tab === "time") readTimeline();
    if (first) build();
    render();
    composer.refresh();
    readSteps();
  }
  function readAround() {
    const of = d;
    d.aroundReady = api(`/api/ticket/${encodeURIComponent(d.issue.id)}/around`).then((a) => {
      if (d?.issue?.id === of.issue.id) (d.around = a), render();
      return a;
    }).catch(() => null);
    if (d.issue.projectId) api("/api/catalog/options/projects").then((r) => ((parts && (parts.projects = r.options)), render()), () => {});
  }
  async function readTimeline() {
    const id = d.issue.id;
    const got = await api(`/api/ticket/${encodeURIComponent(id)}/timeline`).then((r) => r.timeline, (e) => ({ error: e.message }));
    if (d?.issue?.id === id) (d.timeline = got), renderTab();
  }
  const runsShown = () => (chat ? [chat] : (d?.runs ?? []).filter((r) => shown.has(r.id)));
  /** Les étapes affichées, plus celles de l'exécution en cours : sa dernière phrase est en haut de la fiche. */
  async function readSteps({ all = true } = {}) {
    stepsAt = Date.now();
    const live = (d?.runs ?? []).filter((r) => r.live).slice(0, 1);
    const list = [...new Map([...(tab === "runs" || chat ? runsShown() : []), ...live].map((r) => [r.id, r])).values()];
    await Promise.all(list.map(async (r) => {
      const s = steps.get(r.id) ?? { list: [], last: 0 };
      if (s.loading || (!all && !r.live) || (s.done && !r.live)) return;
      steps.set(r.id, s), (s.loading = true);
      try {
        const got = await api(`/api/ticket/run/${encodeURIComponent(r.id)}?since=${s.last}`);
        s.list = [...s.list, ...got.steps].slice(-600);
        (s.last = got.last), (s.cut ||= got.cut), (s.error = null), (s.done = !r.live);
      } catch (e) {
        s.error = e.message;
      }
      s.loading = false;
    }));
    if (el.hidden || !(d?.issue || chat)) return;
    if (chat) renderChat();
    else (keep("now", nowHtml()), tab === "runs" && renderRuns());
  }

  // ---------- dessin ----------
  /** Le squelette d'une fiche, posé une fois : ensuite chaque partie change seule. */
  function build() {
    el.classList.toggle("solo", Boolean(chat));
    el.innerHTML = `<header class="tk-bar"></header>
      <div class="tk-scroll"><div class="tk-cols"><div class="tk-head"><div class="tk-top1"></div><div class="tk-now"></div></div><aside class="tk-side" aria-label="Propriétés"></aside>
        <div class="tk-main"><section class="tk-about"></section><section class="tk-below"></section>
          <nav class="tabs tk-tabs" role="tablist"></nav><div class="tk-body" role="tabpanel"></div></div></div></div>
      <footer class="tk-foot"><button type="button" class="tk-new" data-ok data-k="newest" hidden></button><div class="tk-composer"></div></footer>`;
    const $ = (s) => el.querySelector(s);
    parts = { bar: $(".tk-bar"), head: $(".tk-top1"), now: $(".tk-now"), side: $(".tk-side"), about: $(".tk-about"), below: $(".tk-below"), tabs: $(".tk-tabs"), body: $(".tk-body"), foot: $(".tk-foot"), fresh: $(".tk-new"), scroll: $(".tk-scroll"), projects: parts?.projects };
    parts.scroll.addEventListener("scroll", () => arrived && atEnd() && ((arrived = 0), pillNew()), { passive: true });
    if (chat) return void (parts.foot.hidden = true);
    composer = createComposer($(".tk-composer"), {
      drop: el, toast, nameOf, portrait,
      context: () => ({ id: d.issue.id, identifier: d.issue.identifier, owner: d.issue.who, people: folk, comments: d.comments, runs: d.runs }),
      onSent: async (out, was) => {
        onChanged();
        await load();
        if (tab !== "talk" && was.kind !== "guide") showTab("talk");
        if (out.id && was.kind !== "guide") parts.body.querySelector(`[data-c="${CSS.escape(out.id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      },
    });
    composer.start();
    parts.foot.hidden = !can();
  }
  /** Une partie ne se redessine que si son contenu a changé, et rend la main au bouton qui l'avait. */
  function keep(name, html) {
    const box = parts?.[name];
    if (!box || box.sig === html) return false;
    const on = box.contains(document.activeElement) ? document.activeElement : null, key = on?.dataset.k && `[data-k="${on.dataset.k}"]${on.dataset.id ? `[data-id="${CSS.escape(on.dataset.id)}"]` : ""}`;
    (box.innerHTML = html), (box.sig = html);
    if (key) box.querySelector(key)?.focus({ preventScroll: true });
    return true;
  }
  const latest = () => {
    const r = d.runs.find((x) => x.live), s = r && steps.get(r.id)?.list.findLast?.((x) => (x.type === "text" || x.type === "tool") && (x.text || x.what));
    return !s ? null : s.type === "tool" ? `${s.tool} : ${s.what || s.text.split("\n")[0]}`.slice(0, 160) : s.text.replace(/[*_`#]/g, "").replace(/\s+/g, " ").slice(0, 160);
  };
  const headHtml = () => view.head({ issue: d.issue, around: d.around, quick: can() ? quickKnown() : null });
  const nowHtml = () => view.now({ runs: d.runs, latest: latest() });
  function render() {
    if (el.hidden || chat) return;
    if (!d?.issue) {
      parts = null;
      el.classList.remove("solo");
      el.innerHTML = `<header class="tk-bar"><span class="tk-id">${esc(ref)}</span><span class="spacer"></span><button type="button" class="icon-btn" data-ok data-k="close" aria-label="Fermer la fiche">${icon("x")}</button></header>
        ${d?.error ? `<div class="x-empty"><p class="error">Ce ticket ne s’ouvre pas : ${esc(d.error.replace(/^Échec : /, ""))}</p>${canSee(getAuth()) ? `<button type="button" data-ok data-k="reload">Réessayer</button>` : getAuth()?.enabled ? `<button type="button" class="primary" data-ok data-k="login">Se connecter</button>` : ""}</div>` : `<div class="x-wait" role="status"><span class="sr">Chargement…</span>${"<i></i>".repeat(6)}</div>`}`;
      return;
    }
    if (!parts) build();
    parts.foot.hidden = !can();
    keep("bar", view.bar({ issue: d.issue, back: back.at(-1) }));
    if (editing !== "title") keep("head", headHtml());
    keep("now", nowHtml());
    keep("side", view.side({ issue: d.issue, around: d.around, project: parts.projects?.find((p) => p.value === d.issue.projectId)?.label }));
    if (editing !== "desc" && keep("about", view.desc({ issue: d.issue }))) fold();
    if (editing !== "kid") keep("below", view.kids({ around: d.around }));
    renderTab();
  }
  /** Une longue description se replie d'elle-même ; la discussion reste à portée. */
  function fold() {
    const box = parts.about.querySelector(".tk-desc"), b = parts.about.querySelector("[data-k=unfold]");
    if (!box) return;
    box.classList.toggle("folded", !unfolded);
    const long = box.scrollHeight > 460;
    if (!long) box.classList.remove("folded");
    b.hidden = !long;
    b.innerHTML = `${icon(unfolded ? "chevron-up" : "chevron-down")}<span>${unfolded ? "Replier" : "Tout afficher"}</span>`;
  }
  function renderTab() {
    const live = d.runs.some((r) => r.live), n = d.comments.filter((c) => !c.deleted).length;
    const tabs = [["talk", `${icon("message-circle")}<span>Discussion</span> <b>${n}${d.more ? "+" : ""}</b>`], ["runs", live ? `<i class="tk-pulse"></i><span>En direct</span>` : `${icon("play")}<span>Exécutions</span> <b>${d.runs.length}</b>`], ["time", `${icon("history")}<span>Chronologie</span>`]];
    keep("tabs", tabs.map(([k, l]) => `<button type="button" role="tab" data-ok data-k="tab" data-id="${k}" aria-selected="${tab === k}" tabindex="${tab === k ? 0 : -1}">${l}</button>`).join(""));
    if (parts.body.dataset.tab !== tab) (parts.body.innerHTML = ""), (parts.body.dataset.tab = tab), (parts.body.sig = null);
    if (tab === "talk") patch(parts.body, view.talk({ ...d, open, can: can() }), "tk-thread"), cards.sync();
    else if (tab === "runs") renderRuns();
    else keep("body", view.timeline(d.timeline));
    pillNew();
  }
  function renderRuns() {
    if (!d.runs.length) return void patch(parts.body, [{ key: "none", html: `<p class="muted">Aucun agent n’a encore travaillé sur ce ticket.</p>` }]);
    patch(parts.body, d.runs.map((r) => ({ key: r.id, html: `<div class="tk-top">${view.run(r, { shown: shown.has(r.id), can: can() })}</div>${shown.has(r.id) ? '<div class="tk-steps" tabindex="0" aria-label="Étapes"></div>' : ""}` })), "tk-run");
    for (const r of d.runs) if (shown.has(r.id)) renderSteps(parts.body.querySelector(`[data-key="${CSS.escape(r.id)}"] .tk-steps`), r);
  }
  /** La liste suit l'agent, sauf si l'on est remonté lire. */
  function renderSteps(box, r) {
    if (!box) return;
    const low = !box.children.length || box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    patch(box, view.steps(steps.get(r.id), r.live));
    if (low && r.live) box.scrollTop = box.scrollHeight;
  }
  const atEnd = () => parts.scroll.scrollTop + parts.scroll.clientHeight >= parts.scroll.scrollHeight - 80;
  function pillNew() {
    const show = arrived > 0 && !(tab === "talk" && atEnd());
    if (!show) arrived = 0;
    parts.fresh.hidden = !show;
    if (show) parts.fresh.innerHTML = `${icon("arrow-down")}<span>${arrived > 1 ? `${arrived} nouveaux messages` : "Nouveau message"}</span>`;
  }
  function showTab(k, { focus = false, go = false } = {}) {
    tab = k;
    if (k === "runs" && !d.runs.some((r) => shown.has(r.id)) && d.runs[0]) shown.add((d.runs.find((r) => r.live) ?? d.runs[0]).id);
    renderTab();
    if (k === "time" && !d.timeline) readTimeline();
    if (k === "runs") readSteps();
    if (focus) parts.tabs.querySelector('[aria-selected="true"]')?.focus({ preventScroll: true });
    // Demandé depuis le haut de la fiche : on y va, au lieu de changer quelque chose hors de l'écran.
    if (go) parts.scroll.scrollBy({ top: parts.body.getBoundingClientRect().top - parts.scroll.getBoundingClientRect().top - parts.tabs.offsetHeight - 16, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }

  // ---------- exécution sans ticket (une discussion, une tâche lancée seule) ----------
  function renderChat() {
    if (!parts) build();
    const live = chat.live;
    keep("bar", `<span class="tk-id">${chat.kind === "chat" ? "Discussion" : "Exécution"}</span><span class="spacer"></span><button type="button" class="icon-btn" data-ok data-k="reload" aria-label="Relire">${icon("refresh-cw")}</button><button type="button" class="icon-btn" data-ok data-k="close" aria-label="Fermer la fiche">${icon("x")}</button>`);
    keep("head", `<h2 class="tk-title">${portrait({ type: "agent", id: chat.agentId })}<span>${esc(nameOf({ type: "agent", id: chat.agentId }))}</span></h2><p class="muted small">${esc(when(chat.createdAt))}${chat.by ? `, demandé par ${esc(chat.by)}` : ""}</p>
      ${chat.about ? `<div class="m-ctx"><b>De quoi il s’agit</b>${esc(chat.about)}</div>` : ""}
      <p class="muted small">${chat.kind === "chat" ? "Cette discussion se lit ici sans pouvoir y répondre. Pour écrire à cet agent, ouvre sa fiche." : "Cette exécution n’est liée à aucun ticket."}</p>
      <div class="tk-acts"><button type="button" data-ok data-k="agent" data-id="${esc(chat.agentId)}">${icon("user")}<span>Voir l’agent</span></button>${live ? `<button type="button" class="danger" data-k="stop" data-id="${esc(chat.id)}">${icon("circle-stop")}<span>Arrêter</span></button>` : ""}</div>`);
    if (!parts.body.querySelector(".tk-steps")) parts.body.innerHTML = `<div class="tk-run"><div class="tk-steps" tabindex="0"></div></div>`;
    renderSteps(parts.body.querySelector(".tk-steps"), chat);
  }

  // ---------- modifier ----------
  const editor = createEditor({ get: () => d, render: () => (render(), composer?.refresh()), nameOf, portrait, people: () => folk, toast, undo, onChanged, reload });
  const more = createMore({
    get: () => d, nameOf, toast, onForm, onFull, once: editor.once,
    onRan: (i) => {
      onChanged();
      if (d?.issue?.id === i.id) showTab("talk"), load({ around: true });
    },
  });
  // ---------- répondre en un clic ----------
  const cards = createQuestionCards(el, {
    toast,
    of: (id) => {
      const c = d?.comments?.find((x) => x.id === id);
      return c?.ask ? { ask: c.ask, linked: d.linked, name: nameOf(c.who), issue: d.issue.id } : null;
    },
    async send(id, body, { it, text, keepalive }) {
      try {
        const out = await (it.linked ? api(`/api/answer/${encodeURIComponent(id)}`, body, { keepalive }) : api(`/api/ticket/${encodeURIComponent(it.issue)}/comment`, { text, parent: id }, { keepalive }));
        toast(out.started === false ? `Réponse gardée, mais ${it.name} n’a pas démarré : écris-lui sous la question.` : it.linked ? `${it.name} reprend avec ta réponse.` : "Réponse envoyée comme message.", out.started !== false, { ms: 6000 });
        onChanged();
      } finally {
        if (d?.issue?.id === it.issue) load();
      }
    },
    close: (id, b) => ask(b, { text: "Fermer cette question sans y répondre ?", hint: "L’agent ne reprend pas le travail, et la question ne pourra plus être rouverte.", choices: [{ label: "Fermer la question", tone: "danger", run: () => editor.once(() => api(`/api/answer/${encodeURIComponent(id)}/close`, {}), "Question fermée.") }] }),
  });
  /** Un réglage proposé par l'agent : le même chemin, les mêmes précautions et le même « Annuler » que dans la fiche. */
  function offer(b) {
    const o = d.comments.find((c) => c.id === b.dataset.id)?.offers?.[b.dataset.n], i = d.issue;
    if (!o) return;
    if (o.kind === "status") return editor.setStatus(o.to, b);
    if (o.kind === "assign") return editor.setOwner(o.to, b);
    if (o.kind === "priority") return editor.setPriority(o.to);
    if (o.kind === "resolve") return editor.once(() => act("comment-resolve", { comment: b.dataset.id }), "Discussion résolue.");
    ask(b, { text: `Marquer ${i.identifier} comme doublon${o.name ? ` de ${o.name}` : ""} ?`, hint: "Ce ticket sera annulé et relié à l’autre.", choices: [{ label: "Marquer comme doublon", tone: "danger", run: () => editor.once(() => act("issue-duplicate", { id: i.id, of: o.to }), `${i.identifier} est marqué comme doublon.`) }] });
  }
  function editTitle() {
    if (editing) return;
    editing = "title";
    const h = parts.head.querySelector(".tk-title"), was = d.issue.raw?.title ?? d.issue.title;
    h.innerHTML = `<textarea rows="1" maxlength="200" aria-label="Titre"></textarea>`;
    const f = h.firstChild;
    f.value = was;
    const fit = () => ((f.style.height = "auto"), (f.style.height = `${f.scrollHeight}px`));
    const end = (save) => {
      if (editing !== "title") return;
      editing = null;
      parts.head.sig = null;
      const text = f.value.replace(/\s+/g, " ").trim();
      if (save && text && text !== was) editor.title(text);
      render();
      parts.head.querySelector("[data-k=title]")?.focus({ preventScroll: true });
    };
    f.addEventListener("input", fit);
    f.addEventListener("keydown", (e) => {
      if (e.key === "Enter") e.preventDefault(), end(true);
      if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), end(false);
    });
    f.addEventListener("blur", () => end(true));
    fit(), f.focus(), f.select();
  }
  function editDesc() {
    if (editing) return;
    editing = "desc";
    const i = d.issue, key = `ticket:${i.id}:description`, was = i.raw?.description ?? i.description;
    parts.about.innerHTML = `<div class="tk-editdesc"><textarea rows="12" aria-label="Description" maxlength="60000"></textarea><div class="tk-tray" hidden></div><p class="error" role="alert" hidden></p>
      <div class="tk-acts"><button type="button" class="primary" data-e="save">${icon("save")}<span>Enregistrer</span></button><button type="button" data-e="quit">Annuler</button><button type="button" data-e="file">${icon("paperclip")}<span>Joindre</span></button><small class="muted">Mise en forme : **gras**, ## titre, - liste</small></div></div>`;
    const box = parts.about.firstElementChild, f = box.querySelector("textarea"), err = box.querySelector(".error"), save = box.querySelector("[data-e=save]");
    f.value = draftOf(key) || was;
    const tray = createTray({ tray: box.querySelector(".tk-tray"), field: f, drop: box, toast });
    const end = () => ((editing = null), (parts.about.sig = null), render(), parts.about.querySelector("[data-k=desc]")?.focus({ preventScroll: true }));
    f.addEventListener("input", () => (f.value === was ? dropDraft(key) : keepDraft(key, f.value)));
    f.addEventListener("keydown", (e) => {
      if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), f.value === was ? end() : box.querySelector("[data-e=quit]").focus();
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save.click();
    });
    box.addEventListener("click", async (e) => {
      const what = e.target.closest("[data-e]")?.dataset.e;
      if (what === "file") tray.choose();
      if (what === "quit") f.value === was && !tray.files.length ? (dropDraft(key), end()) : ask(e.target.closest("button"), { text: "Abandonner tes changements ?", choices: [{ label: "Continuer à écrire", run: () => f.focus() }, { label: "Abandonner", tone: "danger", run: () => (dropDraft(key), end()) }] });
      if (what !== "save" || save.disabled) return;
      const text = f.value.trim();
      if (!text && was.trim()) return void ((err.hidden = false), (err.textContent = "Multica ne sait pas vider une description d’ici : laisse au moins un mot."));
      (save.disabled = true), (err.hidden = true);
      try {
        await reload.during((async () => {
          if (text !== was.trim()) await act("issue-describe", { id: i.id, description: text, ...(i.revision ? { revision: i.revision } : {}) });
          if (tray.files.length) await api(`/api/ticket/${encodeURIComponent(i.id)}/files`, { files: await uploadAll(tray.files) });
        })());
        dropDraft(key);
        if (d?.issue?.id === i.id) end();
        onChanged(), await load();
        if (text !== was.trim() && was.trim()) undo.offer("Description enregistrée.", () => editor.once(() => act("issue-describe", { id: i.id, description: was }), "Description d’avant remise."));
        else toast("Description enregistrée.");
      } catch (e2) {
        (save.disabled = false), (err.hidden = false), (err.textContent = `Pas enregistré : ${e2.message.replace(/^Échec : /, "")}. Ton texte est gardé.`);
      }
    });
    f.focus({ preventScroll: true }), parts.about.scrollIntoView({ block: "start" });
  }
  /** Un ou plusieurs sous-tickets à la suite : un titre, Entrée, et le champ reste prêt. */
  function addKid() {
    editing = "kid";
    const i = d.issue, key = `ticket:${i.id}:sous-ticket`, form = parts.below.querySelector(".tk-kid");
    form.innerHTML = `<input type="text" maxlength="200" placeholder="Titre du sous-ticket, puis Entrée" aria-label="Titre du sous-ticket" /><button type="submit" class="primary">${icon("plus")}<span>Créer</span></button><button type="button" data-more>Plus d’options</button><button type="button" class="icon-btn" data-quit aria-label="Fermer">${icon("x")}</button>`;
    const f = form.querySelector("input"), b = form.querySelector("[type=submit]");
    f.value = draftOf(key);
    const end = () => ((editing = null), (parts.below.sig = null), render());
    f.addEventListener("input", () => keepDraft(key, f.value));
    f.addEventListener("keydown", (e) => e.key === "Escape" && (e.preventDefault(), e.stopPropagation(), end()));
    form.querySelector("[data-quit]").addEventListener("click", end);
    form.querySelector("[data-more]").addEventListener("click", () => (end(), onForm({ action: "issue-create", with: { parent: i.identifier ?? i.id, project: i.projectId ?? undefined, title: draftOf(key) || undefined } }, () => (dropDraft(key), load({ around: true })))));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = f.value.trim();
      if (!title || b.disabled) return;
      b.disabled = true;
      try {
        await act("issue-create", { title, parent: i.identifier ?? i.id, status: "todo", ...(i.projectId ? { project: i.projectId } : {}) });
        dropDraft(key), (f.value = "");
        onChanged();
        const a = await api(`/api/ticket/${encodeURIComponent(i.id)}/around`);
        if (d?.issue?.id === i.id) {
          d.around = a;
          // La liste se met à jour sous le champ, sans le redessiner.
          const next = document.createElement("div");
          next.innerHTML = view.kids({ around: a });
          for (const x of [...parts.below.children]) if (x !== form) x.remove();
          form.before(...[...next.children].filter((x) => !x.matches("form")));
        }
        toast(`« ${title} » est créé.`);
      } catch (err) {
        toast(`Pas créé : ${err.message.replace(/^Échec : /, "")}. Le titre est gardé.`, false, { ms: 6000 });
      }
      b.disabled = false;
      f.focus();
    }, { once: false });
    f.focus();
  }
  function moreOn(c, anchor) {
    const mine = me && c.who?.type === "member" && c.who.id === me, root = !c.parent;
    const run = (name, say) => editor.once(() => act(name, { comment: c.id }), say);
    pick(anchor, { title: `Message de ${nameOf(c.who)}`, options: [
      { value: "pin", label: c.pinned ? "Ne plus épingler" : "Épingler", html: icon(c.pinned ? "pin-off" : "pin"), run: () => run(c.pinned ? "comment-unpin" : "comment-pin", c.pinned ? "Épingle retirée." : "Message épinglé.") },
      ...(root ? [{ value: "done", label: c.resolved ? "Rouvrir la discussion" : "Marquer comme résolue", html: icon(c.resolved ? "undo-2" : "check"), run: () => run(c.resolved ? "comment-unresolve" : "comment-resolve", c.resolved ? "Discussion rouverte." : "Discussion résolue.") }] : []),
      { value: "copy", label: "Copier le texte", html: icon("copy"), run: () => copy([c.text, c.ask && plainOf(c.ask)].filter(Boolean).join("\n\n"), "Texte copié.") },
      ...(mine && c.raw !== undefined ? [{ value: "edit", label: "Modifier", html: icon("pencil"), run: () => onForm({ action: "comment-edit", with: { comment: c.id, revision: c.revision }, owner: { values: { content: c.raw } } }, () => load()) }] : []),
      { value: "del", label: "Supprimer…", html: icon("trash-2"), run: () => ask(anchor, { text: "Supprimer ce message pour de bon ?", choices: [{ label: "Supprimer", tone: "danger", run: () => run("comment-delete", "Message supprimé.") }] }) },
    ], onPick: (o) => o.run() });
  }
  function copy(text, say) {
    const no = () => toast("Copie impossible à cette adresse : sélectionne le texte et copie-le.", false);
    if (!navigator.clipboard) return no();
    navigator.clipboard.writeText(text).then(() => toast(say), no);
  }
  const threadOf = (id) => {
    const by = new Map(d.comments.map((c) => [c.id, c]));
    const root = (c) => (c.parent && by.has(c.parent) ? root(by.get(c.parent)) : c.id);
    return d.comments.filter((c) => root(c) === root(by.get(id))).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  };
  function reply(id) {
    const c = d.comments.find((x) => x.id === id);
    if (c) composer.reply(c, threadOf(id));
  }
  function guide(id) {
    const r = d.runs.find((x) => x.live && x.canGuide !== false && (!id || x.id === id));
    if (!r) return toast("Aucun agent au travail ne peut recevoir de consigne sur ce ticket.", false);
    shown.add(r.id);
    showTab("runs", { go: true });
    composer.guide(r);
  }

  // ---------- actions ----------
  const anchorOf = (k) => parts?.side.querySelector(`[data-k="${k}"]`) ?? parts?.bar.querySelector(`[data-k="${k}"]`) ?? el;
  const DO = {
    close: () => close(), login, back: () => { const to = back.pop(); show(to, { keepBack: true }); },
    link: () => copy(`${location.origin}${location.pathname}#t=${d.issue.identifier ?? d.issue.id}`, "Lien copié."),
    reload: () => (chat ? readSteps() : (people(), load({ around: true }))), plus: (b) => more.more(b), wake: (b) => more.wake(b), quickall: (b) => more.all(b), quick: (b) => more.run(b, quickKnown().find((q) => q.value === b.dataset.id)), help: (b) => help(b),
    tab: (b) => showTab(b.dataset.id, { go: !parts.tabs.contains(b) }), agent: (b) => onAgent(b.dataset.id), open: (b) => show(b.dataset.id, { from: d?.issue?.identifier }),
    older: (b) => ((b.disabled = true), (recent += 40), load()), thread: (b) => (open.has(b.dataset.id) ? open.delete(b.dataset.id) : open.add(b.dataset.id), renderTab()),
    unfold: () => ((unfolded = !unfolded), fold()), newest: () => ((arrived = 0), showTab("talk"), parts.body.lastElementChild?.scrollIntoView({ block: "end", behavior: "smooth" }), pillNew()),
    steps: (b) => (shown.has(b.dataset.id) ? shown.delete(b.dataset.id) : shown.add(b.dataset.id), renderRuns(), readSteps()),
    title: editTitle, desc: editDesc, descfile: () => (editDesc(), parts.about.querySelector("[data-e=file]").click()), kid: addKid,
    status: (b) => editor.status(b), assign: (b) => editor.owner(b), priority: (b) => editor.priority(b), project: (b) => editor.project(b), labels: (b) => editor.labels(b), due: (b) => editor.due(b), start: (b) => editor.start(b), prop: (b) => editor.prop(b, b.dataset.id), addprop: (b) => editor.addProp(b),
    done: (b) => editor.setStatus("done", b), cancel: (b) => editor.setStatus("cancelled", b), rerun: (b) => editor.rerun(b),
    stop: (b) => editor.stop(b, chat ?? d.runs.find((r) => r.id === b.dataset.id)), guide: (b) => guide(b.dataset.id), reply: (b) => reply(b.dataset.id), offer: (b) => offer(b), more: (b) => moreOn(d.comments.find((c) => c.id === b.dataset.id), b),
  };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-k]");
    if (b && !b.disabled) DO[b.dataset.k]?.(b);
  });
  function help(anchor) {
    pick(anchor ?? anchorOf("help"), { title: "Raccourcis de la fiche", options: HELP.map(([k, l]) => ({ value: k, label: l, html: `<kbd>${k}</kbd>` })), onPick: () => {} });
  }

  // Tant que la fiche est ouverte, ses raccourcis passent avant ceux de la page et de la visite à pied.
  const KEYS = { s: () => editor.status(anchorOf("status")), a: () => editor.owner(anchorOf("assign")), p: () => editor.priority(anchorOf("priority")), c: () => composer.write(), q: () => more.all(parts.head.querySelector("[data-k=quickall]") ?? el), g: () => guide(), r: () => {
    const last = d.comments.filter((c) => !c.deleted).sort((x, y) => String(x.at).localeCompare(String(y.at))).at(-1);
    last ? reply(last.id) : composer.write();
    if (last) parts.body.querySelector(`[data-c="${CSS.escape(last.id)}"]`)?.scrollIntoView({ block: "nearest" });
  }, z: () => el.querySelector('[data-qa="undo"]')?.click() ?? (undo.last() || toast("Rien à annuler.")) };
  window.addEventListener("keydown", (e) => {
    if (el.hidden || document.querySelector("dialog[open]") || pickOpen() || e.ctrlKey || e.metaKey || e.altKey) return;
    const on = document.activeElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(on?.tagName ?? "") && !["range", "checkbox", "radio"].includes(on.type);
    if (typing) return;
    const k = e.key.toLowerCase();
    if (k.length > 1 && k !== "escape") {
      const step = { arrowright: 1, arrowleft: -1 }[k];
      if (step && on?.getAttribute("role") === "tab" && parts?.tabs.contains(on)) e.preventDefault(), e.stopPropagation(), showTab(TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length], { focus: true });
      return;
    }
    if (k === " ") return;
    e.stopPropagation(); // ni la visite à pied, ni « revoir la journée », ni la photo
    if (k === "escape") return e.preventDefault(), close();
    if (!d?.issue) return;
    if (k === "?") return e.preventDefault(), help();
    if (k === "e") return e.preventDefault(), showTab("runs", { focus: true, go: true });
    if (!KEYS[k] || e.repeat) return;
    e.preventDefault();
    if (!can()) return toast(getAuth()?.enabled ? "Connecte-toi pour agir." : `${READ_ONLY}.`, false);
    KEYS[k]();
  }, true);

  // ---------- rester à jour ----------
  /** Avec l'écoute en direct, la relecture n'est qu'un filet ; sans elle, quelques secondes. Rien quand personne ne regarde. */
  function tick() {
    if (el.hidden || document.hidden) return;
    for (const x of el.querySelectorAll("[data-since]")) x.textContent = lasted(x.dataset.since);
    if (++seen % 20 === 0) for (const x of el.querySelectorAll("[data-ago]")) x.textContent = ago(x.dataset.ago);
    const direct = getData()?.direct === true, now = Date.now(), live = chat?.live || d?.runs?.some((r) => r.live);
    if (live && now - stepsAt > (direct ? 15_000 : 3500)) readSteps({ all: false });
    if (d?.issue && !busy && now - readAt > (direct ? 60_000 : live ? 8000 : 15_000)) load();
  }
  let nudge = null;
  window.addEventListener("multica:direct", ({ detail: x = {} }) => {
    if (el.hidden || document.hidden) return;
    const run = x.runId && (chat?.id === x.runId || d?.runs?.some((r) => r.id === x.runId));
    if (x.type === "steps" && run) return void readSteps({ all: false });
    if (!d?.issue || (x.issueId !== d.issue.id && !run)) return;
    clearTimeout(nudge);
    nudge = setTimeout(() => load({ around: x.type === "issue" }), 200);
  });
  document.addEventListener("visibilitychange", () => !document.hidden && !el.hidden && d?.issue && Date.now() - readAt > 3000 && load());
  window.addEventListener("hashchange", () => {
    const t = new URLSearchParams(location.hash.slice(1)).get("t");
    if (t && t !== ref) show(t, { from: d?.issue?.identifier }); // un autre ticket, depuis cette fiche (sinon, app.js l'ouvre)
  });

  // ---------- ouvrir, fermer ----------
  function reset() {
    closePick();
    (d = null), (chat = null), (parts = null), (composer = null), (editing = null), (unfolded = false), (recent = 25), (arrived = 0);
    open.clear(), shown.clear(), steps.clear();
    at++;
  }
  function show(id, { wanted = null, from = null, keepBack = false } = {}) {
    if (!/^[A-Za-z0-9-]{3,40}$/.test(id ?? "")) return;
    if (d?.issue && [d.issue.id, d.issue.identifier].includes(id)) return wanted && showTab(wanted), load({ around: true });
    if (el.hidden) (opener = document.activeElement), (back = []);
    else if (from && !keepBack) back.push(from);
    else if (!keepBack) back = [];
    reset();
    ref = id;
    tab = wanted ?? "talk";
    el.hidden = false;
    render();
    el.focus({ preventScroll: true });
    timer ??= setInterval(tick, 1000);
    if (!canSee(getAuth())) return (d = { error: "connecte-toi pour le lire." }), render();
    people();
    load();
  }
  function openRun(r) {
    if (el.hidden) opener = document.activeElement;
    reset();
    (back = []), (ref = null);
    chat = { ...r, live: ["queued", "dispatched", "running", "pending", "waiting_local_directory"].includes(r.status) };
    setTicket(null);
    el.hidden = false;
    build(), renderChat();
    el.focus({ preventScroll: true });
    timer ??= setInterval(tick, 1000);
    readSteps();
  }
  function close() {
    if (el.hidden) return;
    el.hidden = true;
    clearInterval(timer), (timer = null);
    reset();
    (ref = null), (back = []);
    el.innerHTML = "";
    setTicket(null);
    if (opener?.isConnected) opener.focus?.({ preventScroll: true });
  }

  return {
    open: (id, wanted) => show(id, { wanted: TAB_OF[wanted] ?? null }), openRun, close,
    get isOpen() {
      return !el.hidden;
    },
    authChanged: () => !el.hidden && ref && show(ref, { keepBack: true }),
  };
}
