// La fiche ticket : une seule, complète, ouverte de partout. Elle se relit toute seule sans gêner
// (texte en cours, curseur et défilement restent en place), se pilote au clavier et a son adresse.
import { api } from "./agent-panel.js";
import { createTray, uploadAll } from "./attach.js";
import { createComposer } from "./composer.js";
import { draftInfo, draftOf, dropDraft, keepDraft } from "./drafts.js";
import { setTicket } from "./address.js";
import { face } from "./faces.js";
import { icon } from "./icons.js";
import { ask, closePick, pick, pickOpen } from "./pick.js";
import { createQuestionCards, plainOf } from "./question-card.js";
import { canSee, guard, sayReadOnly } from "./readonly.js";
import { act, createEditor } from "./ticket-edit.js";
import { createMore, quickActions, quickKnown } from "./ticket-more.js";
import { arrivals, lateness, merge } from "./ticket-read.js";
import { createView, esc, late, patch, still, threadsOf } from "./ticket-view.js";
import { isEnded } from "./statuses.js";
import { recents } from "./recent.js";
import { REF } from "./ref.js";
import { keyed, notDone } from "./sender.js";
import { createUndo } from "./undo.js";
import { isOff } from "./work.js";
import { ago, lasted, when } from "./when.js";

const HELP = [["S", "Statut"], ["A", "Responsable"], ["P", "Priorité"], ["R", "Répondre au dernier message"], ["C", "Écrire un nouveau message"], ["Q", "Lancer une action rapide"], ["G", "Glisser une consigne à l’agent au travail"], ["E", "Suivre les exécutions"], ["Z", "Annuler la dernière action"], ["Ctrl + Entrée", "Envoyer"], ["Échap", "Fermer"]];
const MAX_STEPS = 600;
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
  const editing = new Set(); // « title », « desc », « kid » : ces parties ne se redessinent pas
  let unfolded = false, seen = 0;
  const open = new Set(), shown = new Set(); // discussions résolues dépliées ; exécutions dont on lit les étapes
  const steps = new Map(); // exécution → { list, last, cut, loading, error }
  let parts = null, composer = null;
  let at = 0, busy = 0, stamp = 0, timer = null, readAt = 0, stepsAt = 0;
  let applied = 0, flying = null; // dernière lecture affichée ; celle qui est en route : { mine, since }
  let aroundAt = 0, aroundFor = null, stateAt = 0;
  let arrived = []; // messages arrivés pendant la lecture, pas encore vus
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
    soon: () => setTimeout(() => (chat ? !el.hidden && readSteps({ state: true }) : !closed() && load()), 250),
  };
  async function people() {
    try {
      const r = await api("/api/ticket/people");
      (folk = r.people), (me = r.me);
      if (!el.hidden) (render(), composer?.refresh());
    } catch {} // les agents ont déjà leur nom ; le reste s'affiche en générique
  }
  /** Rend true si la fiche est à jour, false si la lecture a échoué, null si elle ne compte plus. */
  async function load({ around = false } = {}) {
    if (!ref) return null;
    const mine = ++at, from = stamp, want = ref;
    flying = { mine, since: Date.now() };
    let got;
    try {
      got = await api(`/api/ticket/${encodeURIComponent(want)}?recent=${recent}`);
    } catch (e) {
      got = { error: e.message, failure: e };
    }
    // Une réponse lente compte, tant qu'aucune plus récente n'est déjà affichée.
    if (mine <= applied || want !== ref || el.hidden) return null;
    if (flying?.mine === mine) flying = null;
    readAt = Date.now(); // le délai court à partir de la réponse : Multica a le temps de souffler
    if (got.error && mine !== at) return null;
    if (d?.issue && (busy || from !== stamp)) return reload.soon(), null; // une écriture est passée entre-temps
    applied = mine;
    if (got.error) {
      if (!d?.issue) return (d = { error: got.error }), render(), false;
      d.late = lateness(got.failure, when(d.at)); // la fiche déjà lue reste, et le dit
      return render(), false;
    }
    const first = !d?.issue, was = d;
    arrived.push(...arrivals(was, got, me));
    d = { ...merge(was, got), at: new Date().toISOString(), around: d?.around ?? null, aroundReady: d?.aroundReady ?? null, timeline: d?.timeline ?? null, cut: d?.cut ?? false };
    const done = !first && was.runs.some((r) => r.live && !d.runs.find((x) => x.id === r.id)?.live);
    setTicket(d.issue.identifier ?? d.issue.id, { name: [d.issue.identifier, d.issue.title].filter(Boolean).join(" "), same: true });
    if (first) {
      onRead(d.issue);
      for (const r of d.runs) if (r.live) shown.add(r.id);
      if (tab === "runs" && !shown.size && d.runs[0]) shown.add(d.runs[0].id);
    }
    if (first || around || done || d.issue.projectId !== aroundFor || (Date.now() - aroundAt > 60_000 && follows())) readAround();
    if (first && can()) quickActions().then(() => d?.issue && render());
    if (tab === "time") readTimeline();
    if (first) build();
    render();
    composer.refresh();
    readSteps();
    return true;
  }
  /** Y a-t-il de quoi relire les sous-tickets et les pull requests ? Une fois par minute au plus, seulement si quelque chose peut encore bouger. */
  const follows = () => !d.around || d.runs.some((r) => r.live) || d.around.children?.some((c) => !isEnded(c.status)) || d.around.prs?.some((p) => ["open", "draft"].includes(p.state));
  function readAround() {
    const { id, projectId } = d.issue;
    (aroundAt = Date.now()), (aroundFor = projectId);
    d.aroundReady = api(`/api/ticket/${encodeURIComponent(id)}/around`).then((a) => {
      if (d?.issue?.id === id) (d.around = a), render();
      return a;
    }).catch(() => null);
    if (projectId && !parts?.projects?.some((p) => p.value === projectId)) api("/api/catalog/options/projects").then((r) => ((parts && (parts.projects = r.options)), render()), () => {});
  }
  async function readTimeline() {
    const id = d.issue.id;
    const got = await api(`/api/ticket/${encodeURIComponent(id)}/timeline`).catch((e) => ({ timeline: { error: e.message } }));
    if (d?.issue?.id === id) (d.timeline = got.timeline), (d.cut = got.cut), renderTab();
  }
  const atWork = (run) => Boolean(agentOf(run.agentId)?.work?.some((w) => w.id === run.id));
  const runsShown = () => (chat ? [chat] : (d?.runs ?? []).filter((r) => shown.has(r.id)));
  /** Les étapes affichées, plus celles de l'exécution en cours : sa dernière phrase est en haut de la fiche. */
  async function readSteps({ all = true, state = false } = {}) {
    stepsAt = Date.now();
    // Une exécution sans ticket : quand le bureau ne la voit plus chez son agent, on demande où elle en est.
    const ask = chat?.live && (state || Date.now() - stateAt > (atWork(chat) ? 60_000 : 15_000));
    if (ask) stateAt = Date.now();
    const live = (d?.runs ?? []).filter((r) => r.live).slice(0, 1);
    const list = [...new Map([...(tab === "runs" || chat ? runsShown() : []), ...live].map((r) => [r.id, r])).values()];
    await Promise.all(list.map(async (r) => {
      const s = steps.get(r.id) ?? { list: [], last: 0 };
      if (s.loading || (!all && !r.live) || (s.done && !r.live)) return;
      steps.set(r.id, s), (s.loading = true);
      try {
        const got = await api(`/api/ticket/run/${encodeURIComponent(r.id)}?since=${s.last}${ask && r === chat ? `&agent=${encodeURIComponent(r.agentId)}` : ""}`);
        const all = [...s.list, ...got.steps];
        if (all.length > MAX_STEPS) s.cut = true; // la page garde les dernières, et le dit
        s.list = all.slice(-MAX_STEPS);
        if (r === chat && got.run !== undefined) {
          const { live, status, startedAt, completedAt } = got.run ?? { live: false, status: "completed" }; // sortie de la liste : finie depuis longtemps
          Object.assign(chat, { live, status, startedAt, completedAt });
        }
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
    el.innerHTML = `<header class="tk-bar"></header><p class="tk-late" role="status"></p>
      <div class="tk-scroll"><div class="tk-cols"><div class="tk-head"><div class="tk-top1"></div><div class="tk-now"></div></div><aside class="tk-side" aria-label="Propriétés"></aside>
        <div class="tk-main"><section class="tk-about"></section><section class="tk-below"></section>
          <nav class="tabs tk-tabs" role="tablist"></nav><div class="tk-body" role="tabpanel"></div></div></div></div>
      <footer class="tk-foot"><button type="button" class="tk-new" data-ok data-k="newest" hidden></button><div class="tk-composer"></div></footer>`;
    const $ = (s) => el.querySelector(s);
    parts = { bar: $(".tk-bar"), late: $(".tk-late"), head: $(".tk-top1"), now: $(".tk-now"), side: $(".tk-side"), about: $(".tk-about"), below: $(".tk-below"), tabs: $(".tk-tabs"), body: $(".tk-body"), foot: $(".tk-foot"), fresh: $(".tk-new"), scroll: $(".tk-scroll"), projects: parts?.projects };
    parts.scroll.addEventListener("scroll", () => arrived.length && pillNew(), { passive: true });
    if (chat) return void (parts.foot.hidden = true);
    // Un envoi peut finir après la fermeture de la fiche, ou sur un autre ticket : la zone garde le sien.
    const { id } = d.issue;
    let mine = d;
    composer = createComposer($(".tk-composer"), {
      drop: el, toast, nameOf, portrait,
      context() {
        if (d?.issue?.id === id) mine = d;
        return { id, identifier: mine.issue.identifier, owner: mine.issue.who, people: folk, comments: mine.comments, runs: mine.runs };
      },
      onSent: async (out, was) => {
        onChanged();
        if (d?.issue?.id === id) await load();
        if (d?.issue?.id !== id) return;
        if (tab !== "talk" && was.kind !== "guide") showTab("talk");
        if (out.id && was.kind !== "guide") parts.body.querySelector(`[data-c="${CSS.escape(out.id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
      },
    });
    composer.start();
    parts.foot.hidden = !can();
  }
  /**
   * À appeler avant de redessiner : rend de quoi redonner la main au bouton ou au champ qui l'avait, curseur
   * compris. Sans elle, la suite d'une phrase tapée dans la carte d'une question deviendrait des raccourcis.
   */
  function holding(box) {
    const on = box.contains(document.activeElement) ? document.activeElement : null, is = (names) => names.map((n) => (on.dataset[n] === undefined ? "" : `[data-${n}="${CSS.escape(on.dataset[n])}"]`)).join("");
    if (!on) return () => {};
    const card = on.closest("[data-q]")?.dataset.q, own = is(["k", "id", "n", "qt", "qa", "o"]) || (on.name ? `[name="${CSS.escape(on.name)}"][value="${CSS.escape(on.value)}"]` : "");
    const caret = on.matches("textarea") && [on.selectionStart, on.selectionEnd];
    return () => {
      const next = document.activeElement !== on && own && box.querySelector(`${card ? `[data-q="${CSS.escape(card)}"] ` : ""}${own}`);
      if (!next) return;
      if (next.closest("details")) next.closest("details").open = true;
      next.focus({ preventScroll: true });
      if (caret) next.setSelectionRange(...caret);
    };
  }
  /** Une partie ne se redessine que si son contenu a changé. */
  function keep(name, html) {
    const box = parts?.[name], sig = still(html);
    if (!box || box.sig === sig) return false;
    const back = holding(box);
    (box.innerHTML = html), (box.sig = sig);
    back();
    return true;
  }
  const latest = () => {
    const r = d.runs.find((x) => x.live), s = r && steps.get(r.id)?.list.findLast?.((x) => (x.type === "text" || x.type === "tool") && (x.text || x.what));
    return !s ? null : s.type === "tool" ? `${s.tool} : ${s.what || s.text.split("\n")[0]}`.slice(0, 160) : s.text.replace(/[*_`#]/g, "").replace(/\s+/g, " ").slice(0, 160);
  };
  /** Le numéro du ticket pendant qu'il se lit : l'identifiant interne ne dirait rien à personne. */
  const nameOfRef = (id) => (REF.test(id) ? id : (getData()?.agents ?? []).flatMap((a) => [...(a.work ?? []).map((w) => w.issue), ...(a.blocked ?? [])]).find((i) => i?.id === id)?.identifier ?? recents().find((r) => r.id === id)?.key ?? "Ticket");
  const headHtml = () => view.head({ issue: d.issue, around: d.around, quick: can() ? quickKnown() : null, live: d.runs.some((r) => r.live) });
  const nowHtml = () => view.now({ runs: d.runs, latest: latest() });
  function render() {
    if (el.hidden || chat) return;
    if (!d?.issue) {
      parts = null;
      el.classList.remove("solo");
      el.innerHTML = `<header class="tk-bar"><span class="tk-id">${esc(nameOfRef(ref))}</span><span class="spacer"></span><button type="button" class="icon-btn" data-ok data-k="close" aria-label="Fermer la fiche">${icon("x")}</button></header>
        ${d?.error ? `<div class="x-empty"><p class="error">Ce ticket ne s’ouvre pas : ${esc(d.error.replace(/^Échec : /, ""))}</p>${canSee(getAuth()) ? `<button type="button" data-ok data-k="reload">Réessayer</button>` : getAuth()?.enabled ? `<button type="button" class="primary" data-ok data-k="login">Se connecter</button>` : ""}</div>` : `<div class="x-wait" role="status"><span class="sr">Chargement…</span>${"<i></i>".repeat(6)}</div>`}`;
      return;
    }
    if (!parts) build();
    parts.foot.hidden = !can();
    keep("bar", view.bar({ issue: d.issue, back: back.at(-1) }));
    keep("late", d.late ? `${icon("triangle-alert")}<span>${esc(d.late.text)}</span>` : "");
    if (!editing.has("title")) keep("head", headHtml());
    keep("now", nowHtml());
    keep("side", view.side({ issue: d.issue, around: d.around, project: parts.projects?.find((p) => p.value === d.issue.projectId)?.label }));
    if (!editing.has("desc") && keep("about", view.desc({ issue: d.issue }))) fold();
    if (!editing.has("kid")) keep("below", view.kids({ around: d.around }));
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
    const tabs = [["talk", `${icon("message-circle")}<span>Discussion</span> <b>${n}${d.more ? "+" : ""}</b>`], ["runs", live ? `<i class="tk-pulse"></i><span>En direct</span>` : `${icon("play")}<span>Exécutions</span> <b>${d.runs.length}${d.runsMore ? "+" : ""}</b>`], ["time", `${icon("history")}<span>Chronologie</span>`]];
    keep("tabs", tabs.map(([k, l]) => `<button type="button" role="tab" data-ok data-k="tab" data-id="${k}" aria-selected="${tab === k}" tabindex="${tab === k ? 0 : -1}">${l}</button>`).join(""));
    if (parts.body.dataset.tab !== tab) (parts.body.innerHTML = ""), (parts.body.dataset.tab = tab), (parts.body.sig = null);
    const back = holding(parts.body);
    if (tab === "talk") patch(parts.body, view.talk({ ...d, open, can: can() }), "tk-thread"), cards.sync(), back();
    else if (tab === "runs") renderRuns();
    else keep("body", view.timeline(d.timeline, d.cut));
    pillNew();
  }
  function renderRuns() {
    if (!d.runs.length) return void patch(parts.body, [{ key: "none", html: `<p class="muted">${d.runsError ? "Les exécutions n’ont pas pu être lues. Appuie sur « Relire »." : "Aucun agent n’a encore travaillé sur ce ticket."}</p>` }]);
    const back = holding(parts.body);
    // L'en-tête change souvent ; la zone des étapes reste la même, avec son défilement et ses détails ouverts.
    patch(parts.body, [...(d.runsError ? [{ key: "late", html: late("Les exécutions n’ont pas pu être relues"), cls: "tk-note" }] : []), ...d.runs.map((r) => ({ key: r.id, html: `<div class="tk-top"></div><div class="tk-steps" tabindex="0" aria-label="Étapes" hidden></div>` })), ...(d.runsMore ? [{ key: "rest", html: `<p class="muted">${d.runsMore > 1 ? `${d.runsMore} exécutions plus anciennes sont` : "Une exécution plus ancienne est"} dans Multica.</p>`, cls: "tk-note" }] : [])], "tk-run");
    for (const r of d.runs) {
      const [top, list] = parts.body.querySelector(`[data-key="${CSS.escape(r.id)}"]`).children;
      patch(top, [{ key: "top", html: view.run(r, { shown: shown.has(r.id), can: can() }) }]);
      list.hidden = !shown.has(r.id);
      if (list.hidden) list.replaceChildren();
      else renderSteps(list, r);
    }
    back();
  }
  /** La liste suit l'agent, sauf si l'on est remonté lire. */
  function renderSteps(box, r) {
    if (!box) return;
    const low = !box.children.length || box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    patch(box, view.steps(steps.get(r.id), r.live));
    if (low && r.live) box.scrollTop = box.scrollHeight;
  }
  const messageOf = (id) => parts.body.querySelector(`[data-c="${CSS.escape(id)}"]`);
  const inView = (x) => {
    const r = x?.getBoundingClientRect(), s = parts.scroll.getBoundingClientRect();
    return Boolean(r) && r.top < s.bottom - 40 && r.bottom > s.top + 60;
  };
  /** Un message arrivé compte tant qu'il n'est pas passé à l'écran : une réponse va souvent dans un fil plus haut. */
  function pillNew() {
    arrived = arrived.filter((id) => d.comments.some((c) => c.id === id && !c.deleted) && !(tab === "talk" && inView(messageOf(id))));
    parts.fresh.hidden = !arrived.length;
    if (arrived.length) parts.fresh.innerHTML = `${icon("message-circle")}<span>${arrived.length > 1 ? `${arrived.length} nouveaux messages` : "Nouveau message"}</span>`;
  }
  /** Va au premier message arrivé, déplie son fil s'il est rangé, et le montre un instant. */
  function newest() {
    const id = arrived.shift(), thread = threadsOf(d.comments).find((t) => t.list.some((c) => c.id === id));
    if (thread?.list[0].resolved) open.add(thread.id);
    showTab("talk");
    const box = messageOf(id);
    box?.scrollIntoView({ block: "center", behavior: "smooth" });
    box?.classList.add("fresh");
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
    keep("head", `<h2 class="tk-title">${portrait({ type: "agent", id: chat.agentId })}<span>${esc(nameOf({ type: "agent", id: chat.agentId }))}</span></h2><p class="muted small">${esc(when(chat.createdAt))}${chat.completedAt ? `, ${lasted(chat.startedAt ?? chat.createdAt, chat.completedAt)}` : ""}${chat.by ? `, demandé par ${esc(chat.by)}` : ""}</p>
      ${chat.about ? `<div class="m-ctx"><b>De quoi il s’agit</b>${esc(chat.about)}</div>` : ""}
      <p class="muted small">${chat.kind === "chat" ? "Cette discussion se lit ici sans pouvoir y répondre. Pour écrire à cet agent, ouvre sa fiche." : "Cette exécution n’est liée à aucun ticket."}</p>
      <div class="tk-acts">${view.state(chat)}<button type="button" data-ok data-k="agent" data-id="${esc(chat.agentId)}">${icon("user")}<span>Voir l’agent</span></button>${live ? `<button type="button" class="danger" data-k="stop" data-id="${esc(chat.id)}">${icon("circle-stop")}<span>Arrêter</span></button>` : ""}</div>`);
    if (!parts.body.querySelector(".tk-steps")) parts.body.innerHTML = `<div class="tk-run"><div class="tk-steps" tabindex="0"></div></div>`;
    renderSteps(parts.body.querySelector(".tk-steps"), chat);
  }

  // ---------- modifier ----------
  const editor = createEditor({ get: () => d, render: () => (render(), composer?.refresh()), nameOf, portrait, people: () => folk, off: (w) => w?.type === "agent" && isOff(agentOf(w.id)), toast, undo, onChanged, reload });
  const more = createMore({
    get: () => d, nameOf, toast, onForm, onFull, once: editor.once,
    onRan: (i) => {
      onChanged();
      if (i && d?.issue?.id === i.id) showTab("talk"), load({ around: true }); // la fiche a pu être fermée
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
        const out = await (it.linked ? api(`/api/answer/${encodeURIComponent(id)}`, body, { keepalive }) : keyed([it.issue, id, text], (again) => api(`/api/ticket/${encodeURIComponent(it.issue)}/comment`, { text, parent: id, again }, { keepalive })));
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
    if (editing.has("title")) return;
    editing.add("title");
    const h = parts.head.querySelector(".tk-title"), was = d.issue.raw?.title ?? d.issue.title;
    h.innerHTML = `<textarea rows="1" maxlength="200" aria-label="Titre"></textarea>`;
    const f = h.firstChild;
    f.value = was;
    const fit = () => ((f.style.height = "auto"), (f.style.height = `${f.scrollHeight}px`));
    const end = (save) => {
      if (!f.isConnected || !editing.delete("title")) return;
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
    if (editing.has("desc")) return;
    editing.add("desc");
    const i = d.issue, key = `ticket:${i.id}:description`;
    let was = i.raw?.description ?? i.description, from = { revision: i.revision, text: was }; // ce que Multica a, et la version que ce texte modifie
    const kept = draftInfo(key), draft = kept && kept.text !== was ? { text: kept.text, from: kept.from ?? from } : null, moved = draft && draft.from.text !== was;
    if (draft) from = draft.from;
    parts.about.innerHTML = `<div class="tk-editdesc">${draft ? `<p class="tk-resumed" role="status"><span>Ton brouillon (${esc(when(new Date(kept.at).toISOString()))}) est repris.${moved ? " <b>La description a changé depuis</b> : compare avant d’enregistrer." : ""}</span><button type="button" data-e="swap">Voir la version actuelle</button></p>` : ""}<textarea rows="12" aria-label="Description" maxlength="60000"></textarea><div class="tk-tray" hidden></div><p class="error" role="alert" hidden></p>
      <div class="tk-acts"><button type="button" class="primary" data-e="save">${icon("save")}<span>Enregistrer</span></button><button type="button" data-e="quit">Annuler</button><button type="button" data-e="file">${icon("paperclip")}<span>Joindre</span></button><small class="muted">Mise en forme : **gras**, ## titre, - liste</small></div></div>`;
    const box = parts.about.firstElementChild, f = box.querySelector("textarea"), err = box.querySelector(".error"), save = box.querySelector("[data-e=save]");
    f.value = draft?.text ?? was;
    // Un brouillon repris et la version actuelle se gardent côte à côte : écrire dans l'une ne perd pas l'autre.
    let other = draft && { text: was, from: { revision: i.revision, text: was } }, resumed = true;
    const store = () => {
      const x = f.value !== was ? { text: f.value, from } : other;
      if (!x || x.text === was) dropDraft(key);
      else if (draftOf(key) !== x.text) keepDraft(key, x.text, x.from); // seulement regardé, il garde sa date
    };
    const swap = (b) => {
      const shown = { text: f.value, from };
      (f.value = other.text), (from = other.from), (other = shown), (resumed = !resumed);
      b.textContent = resumed ? "Voir la version actuelle" : "Revenir à mon brouillon";
      store(), f.focus({ preventScroll: true });
    };
    const tray = createTray({ tray: box.querySelector(".tk-tray"), field: f, drop: box, toast });
    const end = () => (editing.delete("desc"), (parts.about.sig = null), render(), parts.about.querySelector("[data-k=desc]")?.focus({ preventScroll: true }));
    f.addEventListener("input", store);
    f.addEventListener("keydown", (e) => {
      if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), f.value === was ? end() : box.querySelector("[data-e=quit]").focus();
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) save.click();
    });
    box.addEventListener("click", async (e) => {
      const what = e.target.closest("[data-e]")?.dataset.e;
      if (what === "file") tray.choose();
      if (what === "swap") swap(e.target.closest("button"));
      if (what === "quit") f.value === was && !tray.files.length ? (store(), end()) : ask(e.target.closest("button"), { text: f.value === was ? "Fermer sans joindre le fichier ?" : "Abandonner tes changements ?", choices: [{ label: "Continuer à écrire", run: () => f.focus() }, { label: "Abandonner", tone: "danger", run: () => ((f.value = was), store(), end()) }] });
      if (what !== "save" || save.disabled) return;
      const sent = f.value, text = sent.trim();
      (save.disabled = true), (err.hidden = true);
      const old = was, wrote = text !== was.trim(), here = () => box.isConnected; // on a pu changer de ticket pendant l'envoi
      const back = () => (old.trim() ? undo.offer("Description enregistrée.", () => editor.once(() => act("issue-describe", { id: i.id, description: old }), "Description d’avant remise.")) : toast("Description enregistrée."));
      let saved = !wrote;
      try {
        await reload.during((async () => {
          if (wrote) await act("issue-describe", { id: i.id, description: text, ...(from.revision ? { revision: from.revision } : {}) }), (saved = true);
          if (draftOf(key) === sent) dropDraft(key); // écrit pendant l'envoi : ce n'est pas ce qui vient de partir
          if (tray.files.length) await api(`/api/ticket/${encodeURIComponent(i.id)}/files`, { files: await uploadAll(tray.files) });
        })());
        if (here()) end();
        onChanged(), await load();
        wrote ? back() : toast("Description enregistrée.");
      } catch (e2) {
        const why = e2.message.replace(/[\s.]*$/, ""), half = saved && wrote;
        // Le texte est déjà dans Multica : le prochain essai n'envoie que le fichier.
        if (half) (was = sent), (other = null), box.querySelector(".tk-resumed")?.remove(), onChanged(), await load();
        if (half && d?.issue?.id === i.id) from = { revision: d.issue.revision, text: was };
        if (half) back();
        const says = half ? `La description est enregistrée, mais pas le fichier : ${why}.` : !wrote ? `Le fichier n’est pas joint : ${why}.` : `${notDone("Pas enregistré", e2).replace(/[\s.]*$/, "")}. Ton texte est gardé.`;
        if (!here()) return toast(`${i.identifier} : ${says}`, false, { ms: 8000 });
        (save.disabled = false), (err.hidden = false), (err.textContent = half ? `${says} « Enregistrer » ne renverra que le fichier.` : says);
      }
    });
    f.focus({ preventScroll: true }), parts.about.scrollIntoView({ block: "start" });
  }
  /** Un ou plusieurs sous-tickets à la suite : un titre, Entrée, et le champ reste prêt. */
  function addKid() {
    editing.add("kid");
    const i = d.issue, key = `ticket:${i.id}:sous-ticket`, form = parts.below.querySelector(".tk-kid");
    form.innerHTML = `<input type="text" maxlength="200" placeholder="Titre du sous-ticket, puis Entrée" aria-label="Titre du sous-ticket" /><button type="submit" class="primary">${icon("plus")}<span>Créer</span></button><button type="button" data-more>Plus d’options</button><button type="button" class="icon-btn" data-quit aria-label="Fermer">${icon("x")}</button>`;
    const f = form.querySelector("input"), b = form.querySelector("[type=submit]");
    f.value = draftOf(key);
    const end = () => (editing.delete("kid"), (parts.below.sig = null), render());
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
        if (f.value.trim() === title) dropDraft(key), (f.value = ""); // le titre suivant, déjà commencé, reste
        onChanged();
        const a = await api(`/api/ticket/${encodeURIComponent(i.id)}/around`);
        if (d?.issue?.id === i.id && form.isConnected) {
          d.around = a;
          // La liste se met à jour sous le champ, sans le redessiner.
          const next = document.createElement("div");
          next.innerHTML = view.kids({ around: a });
          for (const x of [...parts.below.children]) if (x !== form) x.remove();
          form.before(...[...next.children].filter((x) => !x.matches("form")));
        }
        toast(`« ${title} » est créé.`);
      } catch (err) {
        toast(`${notDone("Pas créé", err).replace(/[\s.]*$/, "")}. Le titre est gardé.`, false, { ms: 6000 });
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
  /** « Relire » dit toujours son résultat. */
  async function again() {
    if (chat) return readSteps({ state: true });
    const had = Boolean(d?.issue);
    people();
    const ok = await load({ around: true });
    if (had && ok) d.commentsError || d.runsError ? toast("Ticket relu, sauf une partie que Multica n’a pas rendue.", false) : toast("Ticket relu.");
    if (had && ok === false) toast(d.late.text, false);
  }
  async function older(b) {
    const label = b.textContent, focus = document.activeElement === b;
    (b.disabled = true), (b.textContent = "Lecture…"), (recent += 40);
    const ok = await load();
    if (ok === false) (recent -= 40), toast("Les messages plus anciens n’ont pas pu être lus. Réessaie.", false);
    if (!b.isConnected) return;
    (b.disabled = false), (b.textContent = label);
    if (focus) b.focus({ preventScroll: true });
  }
  const anchorOf = (k) => parts?.side.querySelector(`[data-k="${k}"]`) ?? parts?.bar.querySelector(`[data-k="${k}"]`) ?? el;
  const DO = {
    close: () => close(), login, back: () => { const to = back.pop(); show(to, { keepBack: true }); },
    link: () => copy(`${location.origin}${location.pathname}#t=${d.issue.identifier ?? d.issue.id}`, "Lien copié."),
    reload: again, plus: (b) => more.more(b), wake: (b) => more.wake(b), quickall: (b) => more.all(b), quick: (b) => more.run(b, quickKnown().find((q) => q.value === b.dataset.id)), help: (b) => help(b),
    tab: (b) => showTab(b.dataset.id, { go: !parts.tabs.contains(b) }), agent: (b) => onAgent(b.dataset.id), open: (b) => show(b.dataset.id, { from: d?.issue?.identifier }),
    older, thread: (b) => (open.has(b.dataset.id) ? open.delete(b.dataset.id) : open.add(b.dataset.id), renderTab()),
    unfold: () => ((unfolded = !unfolded), fold()), newest,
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
  }, z: () => {
    const held = el.querySelector('[data-qa="undo"]'); // une réponse qui n'est pas encore partie se retient d'abord
    if (held) held.click();
    else if (!undo.last()) toast("Rien à annuler.");
  } };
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
    if (!can()) return getAuth()?.enabled ? toast("Connecte-toi pour agir.", false) : sayReadOnly(toast);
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
    if (d?.issue && !d.late?.gone && !busy && !(flying && now - flying.since < 60_000) && now - readAt > (direct ? 60_000 : live ? 8000 : 15_000)) load();
  }
  window.addEventListener("bureau:retour", () => !el.hidden && ref && (d?.error || d?.late) && !d.late?.gone && load());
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
  /** Un lien vers un autre ticket, suivi depuis cette fiche : sa flèche y ramène. */
  const follow = (t) => t !== ref && show(t, { from: d?.issue?.identifier });
  window.addEventListener("hashchange", () => {
    const t = new URLSearchParams(location.hash.slice(1)).get("t");
    if (t) follow(t);
  });

  // ---------- ouvrir, fermer ----------
  function reset() {
    closePick();
    composer?.stop();
    (d = null), (chat = null), (parts = null), (composer = null), (unfolded = false), (recent = 25), (arrived = []), (flying = null), (aroundAt = stateAt = 0);
    editing.clear();
    open.clear(), shown.clear(), steps.clear();
    applied = ++at; // ce qui est encore en route ne compte plus
  }
  function show(id, { wanted = null, from = null, keepBack = false } = {}) {
    if (!/^[A-Za-z0-9-]{3,40}$/.test(id ?? "")) return;
    if (d?.issue && [d.issue.id, d.issue.identifier].includes(id)) return wanted && showTab(wanted), load({ around: true });
    if (el.hidden) (opener = document.activeElement), (back = []);
    else if (from && !keepBack) back.push(from);
    else if (!keepBack) back = [];
    reset();
    ref = id;
    setTicket(id);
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
    open: (id, wanted) => show(id, { wanted: TAB_OF[wanted] ?? null }), openRun, follow, close,
    get isOpen() {
      return !el.hidden;
    },
    authChanged: () => !el.hidden && ref && show(ref, { keepBack: true }),
  };
}
