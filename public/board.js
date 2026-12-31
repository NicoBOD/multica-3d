// Vue « Kanban » : tous les tickets de Multica en colonnes, à déplacer d'un statut à l'autre.
// Aussi en couloirs, en liste, en grille et en planning. Les règles sont dans board-data.js,
// le dessin dans board-view.js ; ici, ce qui se passe quand on clique, qu'on tire ou qu'on tape.
import { api } from "./agent-panel.js";
import {
  CARD, DIMS, DUES, LAYOUTS, PRESETS, PRIORITIES, PROJECT_STATES, SORTS, TABLE, ZOOMS, allows, blankFilters, blankState, columnsOf, contextOf, countFilters, createPending, dayIn, defaultDir,
  definitionOf, effectOf, filterOf, flowName, ganttOf, hiddenIn, isDone, lanesOf, lostIn, nameOf, nearLanes, orderOf, ownState, placeIn, progressOf, projectName, restoreState, sameSetup, screenOf, soleProject, sorter, stateOfView, toCsv,
} from "./board-data.js";
import { createDrag } from "./board-drag.js";
import { createPicker } from "./board-pick.js";
import { bars, cardHtml, cellText, chipText, colName, columnHead, dot, esc, ganttHtml, plainDay, priorityName, rowHtml, tableHead, tableRow, who } from "./board-view.js";
import { face } from "./faces.js";
import { icon } from "./icons.js";
import { LOCALE, TZ } from "./locale.js";
import { activeWork } from "./work.js";

const SAVE = "painel-kanban", STEP = 30, ROWS = 120, EVERY = 12_000;
const LOT = 200, LOT_DELETE = 100; // tickets par commande : les limites de Multica
const dayOf = dayIn(TZ);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString(LOCALE)} ${n > 1 ? many : one}`;

export function createBoard(el, { getData, getAuth, login, toast, onIssue, explore, onChanged = () => {}, onViews = () => {} }) {
  let state = blankState(), opened = null; // opened : l'état tel qu'une vue enregistrée l'a posé
  try {
    state = restoreState(JSON.parse(localStorage.getItem(SAVE)));
  } catch {}
  let meta = null, ctx = contextOf(null), all = new Map(), epoch = null, seq = 0, over = false;
  const UNREAD = { canRead: false, canAct: false, reason: "" }; // les droits, tant qu'on ne les a pas lus
  let access = UNREAD;
  let error = null, visible = false, timer = null, loading = null, readAt = 0;
  let only = null, asked = 0, onlyAt = 0; // tickets d'une vue dont Multica seul sait faire le tri ; only.wait : pas encore lus, only.failed : pas pu être lus
  const pend = createPending(); // ticket → ce qu'on vient de changer, en attendant la réponse
  const picked = new Set(), shown = new Map(), folds = new Map(), shut = new Set();
  let limit = ROWS, focusId = null, stale = false, dirty = 0;
  let last = { tickets: [], masked: [], columns: [], lanes: [] }; // masked : trouvés, mais dans un statut masqué

  el.innerHTML = `<header class="b-bar">
      <div class="b-row">
        <button type="button" class="b-views" data-b="view" aria-haspopup="menu"></button>
        <label class="b-search">${icon("search")}<input type="search" placeholder="Chercher un ticket…" aria-label="Chercher un ticket" autocomplete="off" /></label>
        <div class="segmented b-layouts" role="group" aria-label="Disposition">${LAYOUTS.map(([k, l, i]) => `<button type="button" data-layout="${k}" title="${l}">${icon(i)}<span>${l}</span></button>`).join("")}</div>
        <span class="b-gap"></span>
        <button type="button" data-b="filter" aria-haspopup="menu" title="Filtrer" aria-label="Filtrer">${icon("list-filter")}<span>Filtrer</span></button>
        <button type="button" data-b="group" aria-haspopup="menu"></button>
        <div class="segmented b-zoom" role="group" aria-label="Échelle du planning">${ZOOMS.map(([k, l]) => `<button type="button" data-zoom="${k}">${l}</button>`).join("")}</div>
        <button type="button" data-b="sort" aria-haspopup="menu"></button>
        <button type="button" data-b="show" aria-haspopup="menu" title="Affichage" aria-label="Affichage">${icon("sliders-horizontal")}<span>Affichage</span></button>
        <button type="button" class="icon-btn" data-b="reload" title="Relire tous les tickets dans Multica" aria-label="Actualiser">${icon("refresh-cw")}</button>
        <button type="button" class="primary" data-b="new">${icon("plus")}<span>Nouveau ticket</span></button>
      </div>
      <div class="b-row b-chips"></div>
    </header>
    <div class="b-body" tabindex="-1"></div>
    <div class="b-sel" role="toolbar" aria-label="Tickets choisis" hidden></div>
    <p class="sr" role="status" data-say></p>`;
  const $ = (s) => el.querySelector(s);
  const body = $(".b-body"), chips = $(".b-chips"), bar = $(".b-sel"), input = $(".b-search input");
  const pick = createPicker({ fill: faces });
  const ask = document.createElement("dialog");
  ask.className = "x-dlg b-ask";
  document.body.appendChild(ask);
  // « Annuler » n'est pas un bouton d'envoi : Entrée dans une date actionne donc bien « Enregistrer ».
  ask.addEventListener("click", (e) => e.target.closest("[data-cancel]") && ask.close(""));
  const CANCEL = `<button type="button" data-cancel>Annuler</button>`;

  // ---------- petites aides ----------

  const today = () => dayOf(Date.now());
  const say = (s) => ($("[data-say]").textContent = s);
  const get = (id) => pend.over(all.get(id));
  const view = () => meta?.views.find((v) => v.id === state.view) ?? null;
  const save = () => { try { localStorage.setItem(SAVE, JSON.stringify({ ...state, q: "" })); } catch {} };
  const initials = (n) => n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  /** Les portraits : le visage 3D d'un agent, les initiales d'une personne, un groupe pour une équipe. */
  function faces(root) {
    const agents = new Map((getData()?.agents ?? []).map((a) => [`agent:${a.id}`, a]));
    for (const x of root.querySelectorAll("[data-who]")) {
      const k = x.dataset.who, a = agents.get(k);
      x.removeAttribute("data-who");
      x.innerHTML = a ? face(a) : k.startsWith("squad:") ? icon("users") : k ? `<span class="b-ini">${esc(initials(nameOf(ctx, k)))}</span>` : icon("user");
    }
  }
  function refreshContext() {
    const running = new Map();
    for (const a of getData()?.agents ?? []) for (const w of activeWork(a)) if (w.issue?.id) running.set(w.issue.id, a.id);
    ctx = contextOf(meta, { agents: getData()?.agents ?? [], running });
  }

  // ---------- lecture ----------

  /** Une lecture à la fois ; après un changement, la suivante part dès que celle en cours est finie. */
  function load(how = {}) {
    if (loading && !how.force && !how.soon) return loading;
    const job = (loading && how.soon ? loading.then(() => read(how)) : read(how)).finally(() => loading === job && (loading = null));
    return (loading = job);
  }
  async function read({ force = false, soon = false }) {
    clearTimeout(timer);
    if (force) $("[data-b=reload]").classList.add("spin");
    try {
      const info = await explore.catalogInfo();
      access = info;
      if (!info.canRead) return (error = null), render();
      const got = await api(`/api/board?epoch=${epoch ?? ""}&since=${seq}${force ? "&force=1" : ""}${soon ? "&soon=1" : ""}`);
      const back = Boolean(error);
      error = null;
      readAt = Date.now();
      if (got.full) all = new Map();
      for (const id of got.gone) all.delete(id), picked.delete(id);
      for (const t of got.issues) all.set(t.id, t);
      ({ epoch, seq, over } = got);
      if (got.meta) {
        const first = !meta;
        meta = got.meta;
        refreshContext();
        if (first) await restoreView();
      }
      // Les tickets d'une vue triée par Multica changent aussi : relus à la demande, sinon une fois par minute.
      const sift = only && view() && (force || ((got.issues.length || only.failed) && Date.now() - onlyAt > 60_000));
      if (sift) await onlyOf(view());
      const newDay = last.v && last.v.today !== today(); // « demain » est devenu « aujourd’hui »
      if (back || got.full || got.meta || got.issues.length || got.gone.length || sift || newDay || force) render();
    } catch (e) {
      const news = error !== e.message;
      error = e.message;
      if (news) render();
      if (force && all.size) toast(e.message, false);
    } finally {
      $("[data-b=reload]").classList.remove("spin");
      plan();
    }
  }
  /** Une petite lecture de temps en temps, seulement quand le tableau est sous les yeux. */
  function plan() {
    clearTimeout(timer);
    if (visible && !document.hidden && (access.canRead || error)) timer = setTimeout(() => load(), error && meta ? EVERY * 3 : EVERY);
  }
  document.addEventListener("visibilitychange", () => (document.hidden ? clearTimeout(timer) : visible && load()));

  // ---------- vues enregistrées ----------

  async function restoreView() {
    const v = view();
    if (!v) return void (state.view = null);
    const got = stateOfView(v, state);
    opened = got.state;
    if (!got.exact) await onlyOf(v);
  }
  /** Renvoie faux si on a ouvert autre chose pendant la lecture : la réponse ne compte plus. */
  async function onlyOf(v) {
    const n = ++asked;
    onlyAt = Date.now();
    let got = null;
    only ??= Object.assign(new Set(), { wait: true });
    try {
      got = await api(`/api/board/view/${v.id}`);
    } catch (e) {
      if (n !== asked || state.view !== v.id) return false;
      // Sans ses tickets, la vue reste vide : tout montrer sous son nom tromperait.
      if (!only || only.wait || only.failed) only = Object.assign(new Set(), { failed: e.message });
      else toast(`Cette vue n’a pas pu être relue : ${e.message}`, false);
    }
    if (n !== asked || state.view !== v.id) return false;
    if (got) (only = new Set(got.ids)), (only.over = got.over);
    return true;
  }
  async function openView(id) {
    only = null;
    asked++;
    picked.clear();
    input.value = "";
    if (!id) {
      state = ownState(state);
      opened = null;
      return changed();
    }
    const v = meta?.views.find((x) => x.id === id);
    if (!v) return toast("Cette vue n’existe plus dans Multica.", false);
    const got = stateOfView(v, state);
    state = { ...got.state, mine: ownState(state) };
    opened = structuredClone(got.state);
    if (!got.exact && !(await onlyOf(v))) return;
    changed();
  }
  const exact = () => { const v = view(); return !v || stateOfView(v, state).exact; };
  const modified = () => Boolean(view() && opened && !sameSetup(state, opened));
  async function saveView(asNew) {
    const v = view(), whole = exact(), lost = lostIn(state);
    if (lost.length && !(await confirmLoss(lost))) return;
    const after = (id) => async () => {
      await load({ force: true });
      if (id && meta.views.some((x) => x.id === id)) openView(id);
    };
    if (!asNew) return explore.act({ action: "view-definition", with: { id: v.id, definition: definitionOf(state, v, whole) }, owner: { name: v.name } }, { onDone: after(v.id) });
    if (whole) {
      const { revision, ...definition } = definitionOf(state, v, true); // une vue neuve n'a pas de révision
      return explore.act({ action: "view-create", with: { definition } }, { onDone: (r) => after(r?.id)() });
    }
    // Les filtres de cette vue ne se refont pas ici : on la fait copier par Multica, puis on y range l'affichage.
    const { display } = definitionOf(state, v, false), restyled = modified();
    explore.act({ action: "view-copy", with: { id: v.id, name: `${v.name} (copie)`.slice(0, 80) }, owner: { name: v.name } }, { onDone: async (r) => {
      if (r?.id && restyled) await api("/api/catalog/do/view-definition", { params: { id: r.id, definition: { display } } }).catch((e) => toast(`La copie est faite, mais pas son affichage : ${e.message}`, false));
      after(r?.id)();
    } });
  }
  function confirmLoss(lost) {
    const list = lost.length > 1 ? `${lost.slice(0, -1).join(", ")} et ${lost.at(-1)}` : lost[0];
    ask.innerHTML = `<form method="dialog"><header><h2>Enregistrer sans ${lost.length > 1 ? "ces réglages" : "ce réglage"} ?</h2></header><p>Une vue de Multica ne peut pas garder ${esc(list)}. Le reste sera enregistré.</p><footer>${CANCEL}<button value="ok" class="primary">Continuer</button></footer></form>`;
    return new Promise((done) => {
      ask.returnValue = "";
      ask.onclose = () => done(ask.returnValue === "ok");
      ask.showModal();
    });
  }

  // ---------- dessin ----------

  let frame = 0;
  function changed() {
    limit = ROWS;
    shown.clear();
    save();
    render();
  }
  function render() {
    stale = false;
    if (drag?.active) return void (stale = true);
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }
  function draw() {
    if (!visible) return void (stale = true);
    if (drag.active) return void (stale = true);
    dirty++;
    const keep = holdFocus();
    drawBar();
    const screen = screenOf({ access: access === UNREAD ? null : access, meta, error });
    if (screen !== "board") {
      body.dataset.layout = "none";
      wipe({ door, wait: waiting, error: () => failed(error) }[screen]());
      bar.hidden = true;
      return;
    }
    const order = orderOf(state), list = [...all.keys()].map(get), keepIt = filterOf(ctx, state, { today: today(), dayOf, only });
    const found = list.filter(keepIt).sort(sorter(ctx, order.sort, order.dir));
    const hide = hiddenIn(state), masked = found.filter((t) => hide.has(t.status)), tickets = masked.length ? found.filter((t) => !hide.has(t.status)) : found;
    const v = { ctx, state, progress: progressOf(ctx, list), today: today(), picked, pending: pend, canAct: access.canAct };
    last = { v, tickets, masked, columns: [], lanes: [] };
    if (only?.failed || only?.wait) {
      body.dataset.layout = "none";
      wipe(only.wait ? waiting() : failed(`La vue « ${view()?.name ?? ""} » n’a pas pu être lue. ${only.failed}`));
      drawChips(0, list.length);
      return drawSelection();
    }
    if (body.dataset.layout !== state.layout) wipe(), body.scrollTo(0, 0);
    body.dataset.layout = state.layout;
    ({ board: drawBoard, swimlane: drawLanes, list: drawList, table: drawTable, gantt: drawGantt })[state.layout](v, tickets);
    drawChips(found.length, list.length);
    drawSelection();
    faces(body);
    watchEnds();
    keep();
  }
  const failed = (text) => `<div class="x-empty"><p class="error">${esc(text)}</p><button type="button" data-retry>Réessayer</button></div>`;
  const waiting = () => `<div class="b-wait" role="status"><span class="sr">Lecture des tickets…</span>${`<i>${"<b></b>".repeat(4)}</i>`.repeat(5)}</div>`;
  function door() {
    return getAuth().enabled
      ? `<div class="x-empty"><p>Connecte-toi pour voir les tickets de Multica.</p><button type="button" class="primary" data-login>${icon("lock")} Se connecter</button></div>`
      : `<div class="x-empty"><p>Ce bureau ne montre pas encore les tickets.</p><p>Définis un mot de passe administrateur pour les lire et agir. Pour seulement les lire sur cet ordinateur, ajoute <code>OPEN_READ=1</code> dans les réglages. Le README explique les deux.</p></div>`;
  }
  /** Redessiner ne doit pas faire perdre sa place à qui navigue au clavier. */
  const MARKS = ["more", "pick", "open", "edit", "shut", "sortby", "chip", "unchip", "clear", "save", "saveas", "csv", "add", "colmenu", "unfold", "openid", "grow", "unhide"];
  const twin = (node) => {
    const id = node.closest("[data-id]")?.dataset.id, zone = node.closest("[data-zone]")?.dataset.zone;
    const mark = node.matches("[data-id]") ? "" : MARKS.filter((k) => k in node.dataset).map((k) => `[data-${k}${node.dataset[k] ? `="${CSS.escape(node.dataset[k])}"` : ""}]`)[0];
    if (mark === undefined || (!mark && !id)) return null;
    return `${id ? `[data-id="${CSS.escape(id)}"]` : zone !== undefined ? `[data-zone="${CSS.escape(zone)}"]` : ""}${mark && (id || zone !== undefined) ? " " : ""}${mark}`;
  };
  function holdFocus() {
    const at = document.activeElement, path = at && (body.contains(at) || chips.contains(at)) ? twin(at) : null;
    return () => {
      if (!path || at.isConnected || (document.activeElement !== document.body && document.activeElement)) return;
      el.querySelector(path)?.focus({ preventScroll: true });
    };
  }

  const groupName = (g) => ({ status: "Statut", assignee: "Responsable", project: "Projet", parent: "Ticket parent", none: "Aucun" })[g] ?? ctx.props.get(g.slice(9))?.name ?? "Propriété";
  const sortName = (s) => SORTS.find(([k]) => k === s)?.[1] ?? (s.startsWith("property:") ? ctx.props.get(s.slice(9))?.name : TABLE.find(([k]) => k === s)?.[1]) ?? "Ordre";
  /** Le nom d'un bouton dont le texte se cache quand la place manque. */
  const named = (b, text) => ((b.title = text), b.setAttribute("aria-label", text));
  function drawBar() {
    const v = view(), l = state.layout;
    $("[data-b=view]").innerHTML = `${icon("layers")}<span>${esc(v?.name ?? "Tous les tickets")}</span>${icon("chevron-down")}`;
    for (const b of el.querySelectorAll("[data-layout]")) if (b.tagName === "BUTTON") b.setAttribute("aria-pressed", String(b.dataset.layout === l));
    const g = $("[data-b=group]"), by = l === "swimlane" ? state.lanes : l === "table" ? state.tableGroup : state.group;
    g.hidden = l === "gantt";
    const kind = l === "swimlane" ? "Couloirs" : l === "board" ? "Colonnes" : "Groupes";
    g.innerHTML = `<span class="muted">${kind}</span><span>${esc(groupName(by))}</span>`;
    named(g, `${kind} : ${groupName(by)}`);
    const s = $("[data-b=sort]");
    s.hidden = l === "gantt";
    const order = sortName(orderOf(state).sort);
    s.innerHTML = `${icon("arrow-up-down")}<span>${esc(order)}</span>`;
    named(s, `Trier par : ${order}`);
    $(".b-zoom").hidden = l !== "gantt";
    for (const b of el.querySelectorAll("[data-zoom]")) b.setAttribute("aria-pressed", String(b.dataset.zoom === state.zoom));
    const make = $("[data-b=new]");
    make.disabled = Boolean(meta) && !access.canAct;
    make.title = make.disabled ? access.reason : "Nouveau ticket";
  }
  function drawChips(n, total) {
    const { f } = state, chip = (key, name, text, not) => `<span class="b-chip"><button type="button" data-chip="${esc(key)}" aria-haspopup="menu">${esc(name)}${text ? ` <span class="muted">${not ? "n’est pas" : "est"}</span> <b>${esc(text)}</b>` : ""}</button><button type="button" data-unchip="${esc(key)}" aria-label="Retirer le filtre ${esc(name)}">${icon("x")}</button></span>`;
    const list = [
      ...DIMS.filter(([k]) => f[k].length).map(([k, name]) => chip(k, name, chipText(ctx, k, f), f.not.includes(k))),
      ...Object.keys(f.props).filter((id) => f.props[id].length).map((id) => chip(`property:${id}`, ctx.props.get(id)?.name ?? "Propriété", chipText(ctx, `property:${id}`, f))),
      f.running ? chip("running", "Un agent y travaille") : "", f.idle ? chip("idle", "Aucun agent au travail") : "", f.blocked ? chip("blocked", "Bloqué par un autre ticket") : "",
      f.date ? chip("date", `${f.date.field === "created_at" ? "Créé" : "Modifié"} ${{ today: "aujourd’hui", last_3_days: "ces 3 derniers jours", last_7_days: "ces 7 derniers jours" }[f.date.preset] ?? `du ${plainDay(f.date.from, today())} au ${plainDay(f.date.to, today())}`}`) : "",
      only ? `<span class="b-chip fixed" title="Multica fait ce tri : les filtres de cette vue ne se modifient pas ici">Filtres de la vue <b>${esc(view()?.name ?? "")}</b>${only.over ? ` (${only.size.toLocaleString(LOCALE)} premiers tickets)` : ""}</span>` : "",
    ].join("");
    const limits = { open: " (il y en a trop : une partie n’est pas affichée)", done: " (sans les plus anciens terminés)" }[over] ?? "";
    const late = error ? `<span class="b-late" role="status">${icon("triangle-alert")}Multica ne répond pas. Tickets lus à ${new Date(readAt).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" })}.</span>` : "";
    const some = countFilters(f) || state.q;
    put(chips, `${late}<span class="b-count">${some || only || !state.subs ? `${n.toLocaleString(LOCALE)} sur ${plural(total, "ticket")}` : plural(total, "ticket")}${limits}${last.masked.length ? `, dont ${maskedText()}` : ""}</span>${last.masked.length ? SHOW : ""}${list}
      ${some ? `<button type="button" class="b-link" data-clear>Effacer les filtres</button>` : ""}
      ${access.canAct && modified() ? `<button type="button" class="b-link" data-save>Enregistrer dans « ${esc(view().name)} »</button>` : ""}
      ${access.canAct && meta && (some || modified()) ? `<button type="button" class="b-link" data-saveas>Enregistrer comme vue</button>` : ""}
      ${state.layout === "table" && n ? `<button type="button" class="b-link" data-csv>Enregistrer pour un tableur</button>` : ""}
      ${access.canAct ? "" : `<span class="b-lock">${icon("lock")}${esc(access.reason)}</span>`}`);
    const b = $("[data-b=filter]");
    b.classList.toggle("on", Boolean(countFilters(f)));
  }

  /** Ne réécrit un morceau que si son contenu a changé. */
  function put(node, html) {
    if (node.b_html === html) return false;
    node.b_html = html;
    node.innerHTML = html;
    return true;
  }
  /** Vide la zone, et oublie ce qu'elle montrait : sinon le même dessin serait pris pour déjà fait. */
  const wipe = (html = "") => ((body.b_html = null), (body.innerHTML = html));
  /** Redessine une zone qui défile sans la ramener en haut. */
  function putKeeping(selector, html) {
    const { scrollLeft = 0, scrollTop = 0 } = body.querySelector(selector) ?? {};
    if (!put(body, html)) return false;
    const box = body.querySelector(selector);
    if (box) (box.scrollLeft = scrollLeft), (box.scrollTop = scrollTop);
    return true;
  }
  /** Garde les éléments d'une liste d'une fois sur l'autre, reconnus à leur clé. */
  function keyed(parent, list, make) {
    const old = new Map([...parent.children].filter((c) => c.dataset.key !== undefined).map((c) => [c.dataset.key, c]));
    let prev = null;
    for (const x of list) {
      const n = old.get(x.key) ?? make(x);
      old.delete(x.key);
      n.dataset.key = x.key;
      if ((prev ? prev.nextElementSibling : parent.firstElementChild) !== n) prev ? prev.after(n) : parent.prepend(n);
      prev = n;
    }
    for (const n of old.values()) n.remove();
  }

  const manualOrder = () => state.sort === "position" && state.group === "status";
  const isFolded = (c, some) => folds.get(`${state.group}:${c.key}`) ?? (state.group === "status" && !c.tickets.length && some);
  function boardColumns(tickets, group = state.group) {
    const hide = hiddenIn(state);
    return columnsOf(ctx, state, tickets, group).filter((c) => !hide.has(c.key));
  }
  function drawBoard(v, tickets) {
    const columns = boardColumns(tickets), some = columns.some((c) => c.tickets.length);
    last.columns = columns;
    let track = body.querySelector(".b-cols");
    if (!track) wipe(`<div class="b-cols" data-pan></div>`), (track = body.firstChild);
    // La carte où Tab s'arrête doit être dessinée : ni repliée, ni dans la suite d'une longue colonne.
    if (!columns.some((c) => !isFolded(c, some) && c.tickets.slice(0, shown.get(c.key) ?? STEP).some((t) => t.id === focusId))) focusId = columns.find((c) => c.tickets.length && !isFolded(c, some))?.tickets[0].id ?? null;
    keyed(track, columns, () => Object.assign(document.createElement("section"), { className: "b-col", innerHTML: `<header></header><div class="b-cards"></div>` }));
    columns.forEach((c, i) => {
      const n = track.children[i], [head, cards] = n.children, folded = isFolded(c, some), size = shown.get(c.key) ?? STEP;
      n.classList.toggle("folded", folded);
      n.dataset.zone = c.key;
      n.setAttribute("aria-label", `${c.name}, ${plural(c.tickets.length, "ticket")}`);
      put(head, columnHead(v, c, folded));
      cards.hidden = folded;
      if (folded) return void put(cards, "");
      put(cards, c.tickets.slice(0, size).map((t) => cardHtml(v, t, { tab: t.id === focusId })).join("")
        + (c.tickets.length > size ? `<button type="button" class="b-more" data-end="${esc(c.key)}">Afficher la suite (${size} sur ${c.tickets.length})</button>` : c.tickets.length ? "" : `<p class="b-none">Aucun ticket</p>`));
    });
    faces(track);
  }

  function drawLanes(v, tickets) {
    const columns = boardColumns(tickets, "status"), lanes = lanesOf(ctx, state, tickets, all);
    last.columns = columns;
    last.lanes = lanes;
    let grid = body.querySelector(".b-lanes");
    if (!grid) wipe(`<div class="b-lanes" data-pan><div class="b-lhead"></div><div class="b-lrows"></div><div></div></div>`), (grid = body.firstChild);
    // Une colonne vide reste là pour y poser une carte, mais étroite.
    grid.style.setProperty("--cols", columns.map((c) => (c.tickets.length ? "var(--col)" : "132px")).join(" "));
    put(grid.children[0], columns.map((c) => `<h3>${dot(c.color)}<span>${esc(c.name)}</span><b>${c.tickets.length}</b></h3>`).join(""));
    const near = nearLanes(lanes, columns, { limit, closed: (l) => shut.has(`lane:${l.key}`), size: (l, c) => shown.get(`${l.key}|${c.key}`) ?? 6 });
    const cards = near.flatMap((x) => x.cells.flatMap(({ list, size }) => list.slice(0, size)));
    if (!cards.some((t) => t.id === focusId)) focusId = cards[0]?.id ?? null;
    keyed(grid.children[1], near, () => Object.assign(document.createElement("section"), { className: "b-lane" }));
    near.forEach(({ l, closed, cells }, i) => {
      const n = grid.children[1].children[i];
      put(n, `<header><button type="button" data-shut="lane:${esc(l.key)}" aria-expanded="${!closed}">${icon(closed ? "chevron-right" : "chevron-down")}${l.owner !== undefined ? who(l.owner) : ""}${l.ref ? `<span class="b-key">${esc(l.ref)}</span>` : ""}<b>${esc(l.name)}</b><span class="muted">${l.tickets.length}</span></button>${l.open ? `<button type="button" class="b-link" data-openid="${l.open}">Ouvrir</button>` : ""}</header>
        ${closed ? "" : `<div class="b-cells">${cells.map(({ c, list, size }) => {
          return `<div class="b-cellbox" data-zone="${esc(c.key)}" data-lane="${esc(l.key)}" aria-label="${esc(`${l.name}, ${c.name}`)}"><div class="b-cards">${list.slice(0, size).map((t) => cardHtml(v, t, { group: state.lanes, tab: t.id === focusId })).join("")}</div>${list.length > size ? `<button type="button" class="b-more" data-grow="${esc(`${l.key}|${c.key}`)}">${list.length - size} de plus</button>` : ""}</div>`;
        }).join("")}</div>`}`);
    });
    put(grid.children[2], near.length < lanes.length ? `<button type="button" class="b-more" data-end="*">Afficher la suite (${near.length} couloirs sur ${lanes.length})</button>` : "");
    if (!lanes.length) wipe(nothing());
  }

  const SHOW = `<button type="button" class="b-link" data-unhide title="Montrer aussi les tickets de ces statuts">Montrer</button>`;
  /** « 2 dans un statut masqué (Annulé) » */
  function maskedText() {
    const names = [...new Set(last.masked.map((t) => statusName(t.status)))];
    return `${last.masked.length.toLocaleString(LOCALE)} dans ${names.length > 1 ? "des statuts masqués" : "un statut masqué"} (${esc(names.join(", "))})`;
  }
  const nothing = () => `<div class="x-empty"><p>${last.masked.length ? `Aucun ticket à montrer ici, mais ${maskedText()}.</p><button type="button" data-unhide>Montrer</button>` : "Aucun ticket ne correspond.</p>"}${countFilters(state.f) || state.q ? `<button type="button" data-clear>Effacer les filtres</button>` : ""}</div>`;
  function drawList(v, tickets) {
    const groups = boardColumns(tickets).filter((c) => c.tickets.length);
    last.columns = groups;
    let left = limit;
    const html = groups.map((c) => {
      const closed = shut.has(`list:${c.key}`), rows = closed ? [] : c.tickets.slice(0, Math.max(0, left));
      left -= rows.length;
      return `<section class="b-group"><h3><button type="button" data-shut="list:${esc(c.key)}" aria-expanded="${!closed}">${icon(closed ? "chevron-right" : "chevron-down")}${c.owner !== undefined ? who(c.owner) : c.color ? dot(c.color) : ""}<span>${esc(c.name)}</span><b>${c.tickets.length}</b></button></h3>${closed ? "" : `<ul>${rows.map((t) => rowHtml(v, t)).join("")}</ul>`}</section>`;
    }).join("");
    put(body, groups.length ? `<div class="b-list">${html}${left <= 0 ? `<button type="button" class="b-more" data-end="*">Afficher la suite</button>` : ""}</div>` : nothing());
  }

  function drawTable(v, tickets) {
    const groups = state.tableGroup === "none" ? [{ key: "all", tickets }] : columnsOf(ctx, state, tickets, state.tableGroup).filter((c) => c.tickets.length);
    last.columns = groups;
    let left = limit;
    const rows = groups.map((c) => {
      const closed = shut.has(`table:${c.key}`), list = closed ? [] : c.tickets.slice(0, Math.max(0, left));
      left -= list.length;
      return `<tbody>${c.name === undefined ? "" : `<tr class="b-tg"><th colspan="${state.cols.length + 1}"><button type="button" data-shut="table:${esc(c.key)}" aria-expanded="${!closed}">${icon(closed ? "chevron-right" : "chevron-down")}${c.color ? dot(c.color) : ""}<span>${esc(c.name)}</span><b>${c.tickets.length}</b></button></th></tr>`}${list.map((t) => tableRow(v, t)).join("")}</tbody>`;
    }).join("");
    putKeeping(".b-table", tickets.length ? `<div class="b-table" data-pan><table><thead>${tableHead(v)}</thead>${rows}</table>${left <= 0 ? `<button type="button" class="b-more" data-end="*">Afficher la suite</button>` : ""}</div>` : nothing());
  }

  function drawGantt(v, tickets) {
    const g = ganttOf(ctx, state, tickets, today(), body.clientWidth), first = !body.querySelector(".g-wrap") || body.b_zoom !== state.zoom || body.b_from !== g.from;
    if (!g.rows.length) return void put(body, `<div class="x-empty"><p>Aucun de ces tickets n’a de date de début ni d’échéance.</p><p class="muted">Ajoute des dates depuis le menu d’une carte (…, puis « Dates »), et il apparaîtra ici.</p></div>`);
    if (!putKeeping(".g-wrap", `${ganttHtml(v, g, limit)}<p class="g-note muted">${g.undated ? `${plural(g.undated, "ticket")} sans date ${g.undated > 1 ? "ne sont" : "n’est"} pas ici.` : ""}</p>`)) return;
    body.b_zoom = state.zoom;
    body.b_from = g.from;
    const wrap = body.querySelector(".g-wrap");
    if (first) wrap.scrollLeft = Math.max(0, wrap.querySelector(".g-today").offsetLeft - wrap.clientWidth * 0.45);
  }

  // La suite arrive toute seule quand on approche de la fin.
  const ends = new IntersectionObserver((list) => {
    for (const e of list) if (e.isIntersecting) grow(e.target.dataset.end);
  }, { rootMargin: "400px 200px" });
  function watchEnds() {
    ends.disconnect();
    for (const b of body.querySelectorAll("[data-end]")) ends.observe(b);
  }
  function grow(key) {
    if (key === "*") limit += ROWS;
    else shown.set(key, (shown.get(key) ?? STEP) + STEP);
    render();
  }

  // ---------- choisir plusieurs tickets ----------

  let anchorId = null;
  /** De l'un à l'autre, parmi ce qui est dessiné : jamais une carte qu'on ne voit pas. */
  const span = (a, b) => {
    const list = [...body.querySelectorAll("[data-id]")].map((n) => n.dataset.id), [i, j] = [list.indexOf(a), list.indexOf(b)].sort((x, y) => x - y);
    return i < 0 ? [b] : list.slice(i, j + 1);
  };
  function toggle(id, range) {
    if (range && anchorId) for (const x of span(anchorId, id)) picked.add(x);
    else picked.has(id) ? picked.delete(id) : picked.add(id);
    anchorId = id;
    render();
  }
  function drawSelection() {
    for (const id of picked) if (!all.has(id)) picked.delete(id);
    bar.hidden = !picked.size;
    el.classList.toggle("choosing", picked.size > 0);
    if (!picked.size) return;
    const off = access.canAct ? "" : ` disabled title="${esc(access.reason)}"`, seen = new Set(last.tickets.map((t) => t.id)), out = [...picked].filter((id) => !seen.has(id)).length;
    const b = (k, i, l, cls = "") => `<button type="button" data-many="${k}" class="${cls}" aria-haspopup="menu" aria-label="${l}"${off || ` title="${l}"`}>${icon(i)}<span>${l}</span></button>`;
    put(bar, `<b>${plural(picked.size, "ticket choisi", "tickets choisis")}${out ? `, dont ${out} masqué${out > 1 ? "s" : ""} par les filtres` : ""}</b>${out && out < picked.size ? `<button type="button" class="b-link" data-seen>Garder les visibles</button>` : ""}${b("status", "circle-dot", "Statut")}${b("owner", "user", "Responsable")}${b("priority", "trending-up", "Priorité")}${b("project", "folder", "Projet")}${b("labels", "tag", "Étiquettes")}${b("dates", "calendar-days", "Échéance")}${b("delete", "trash-2", "Supprimer", "danger")}<button type="button" class="icon-btn" data-unpick aria-label="Ne plus rien choisir" title="Ne plus rien choisir">${icon("x")}</button>`);
  }

  // ---------- agir ----------

  function mayAct() {
    if (access.canAct) return true;
    if (getAuth().enabled && !getAuth().auth) login();
    else toast(`${access.reason}.`, false);
    return false;
  }
  /** Prévient avant de mettre des agents au travail. Renvoie "go", "quiet" ou null. */
  function confirmRun(title, text, verb) {
    ask.innerHTML = `<form method="dialog"><header><h2>${esc(title)}</h2></header><p>${text}</p><footer>${CANCEL}<button value="quiet">${esc(verb)} sans lancer</button><button value="go" class="primary" autofocus>${icon("play")} ${esc(verb)} et lancer</button></footer></form>`;
    faces(ask);
    return new Promise((done) => {
      ask.returnValue = "";
      ask.onclose = () => done(ask.returnValue || null);
      ask.showModal();
    });
  }
  const statusName = (k) => ctx.statuses.get(k)?.name ?? k;
  const plainly = (e) => String(e.message ?? e);
  function describe(set) {
    if (set.status) return `est maintenant dans « ${statusName(set.status)} »${"owner" in set ? `, ${set.owner ? `confié à ${nameOf(ctx, set.owner)}` : "sans responsable"}` : "project" in set ? `, ${set.project ? `projet « ${projectName(ctx, set.project)} »` : "sans projet"}` : ""}`;
    if ("owner" in set) return set.owner ? `est confié à ${nameOf(ctx, set.owner)}` : "n’a plus de responsable";
    if ("project" in set) return set.project ? `est dans le projet « ${projectName(ctx, set.project)} »` : "n’est plus dans un projet";
    if ("priority" in set) return `a la priorité « ${priorityName(set.priority)} »`;
    if (set.property) return `a changé de « ${ctx.props.get(set.property.id)?.name ?? "propriété"} »`;
    if ("start" in set || "due" in set) return "a de nouvelles dates";
    return "est modifié";
  }

  /** Change un ticket : l'écran d'abord, Multica ensuite, et retour en arrière s'il refuse. */
  async function change(id, set, place = {}, position) {
    if (!mayAct()) return;
    const t = get(id);
    if (!t) return;
    const home = "project" in set ? set.project : t.project;
    if (set.status && !allows(ctx, t, set.status, home)) return toast(`« ${statusName(set.status)} » ne fait pas partie du flux « ${flowName(ctx, t, home)} ».`, false);
    const effect = effectOf(ctx, t, set);
    let noStart = false;
    if (effect?.run) {
      const whoStarts = effect.to ? `<b>${esc(nameOf(ctx, effect.to))}</b> se mettra` : "Un agent peut se mettre";
      const what = [set.status ? `passe dans « ${esc(statusName(set.status))} »` : "", "project" in set ? (set.project ? `rejoint le projet « ${esc(projectName(ctx, set.project))} »` : "quitte son projet") : "", "owner" in set ? "change de responsable" : ""].filter(Boolean).join(" et ");
      const give = "owner" in set && !set.status;
      const got = await confirmRun(give ? `Confier ${t.key} à ${nameOf(ctx, set.owner)} ?` : `Déplacer ${t.key} ?`, `<span class="b-ticket">${esc(t.title)}</span> ${what}. ${whoStarts} au travail dessus.`, give ? "Confier" : "Déplacer");
      if (!got) return;
      noStart = got === "quiet";
    }
    const next = { ...set };
    if (set.property) (next.props = { ...t.props, [set.property.id]: set.property.value ?? undefined }), delete next.property;
    if (next.priority === "none") next.priority = undefined;
    if (effect?.to && !("owner" in set)) next.owner = effect.to;
    if (position !== undefined) next.position = position;
    for (const k of ["owner", "project", "start", "due"]) if (next[k] === null) next[k] = undefined;
    const settle = pend.add(id, next);
    focusId = id;
    render();
    try {
      const r = await api("/api/board/move", { id, set, ...place, ...(noStart ? { noStart } : {}) });
      if (r.issue) all.set(id, r.issue);
      if (r.warning) toast(r.warning, false);
      else if (Object.keys(set).length) say(`${t.key} ${describe(set)}.`), toast(`${t.key} ${describe(set)}${effect?.run && !noStart && effect.to ? `. ${nameOf(ctx, effect.to)} se met au travail` : ""}.`);
      onChanged();
    } catch (e) {
      toast(`${t.key} n’a pas changé : ${plainly(e)}`, false);
    } finally {
      settle();
      render();
      load({ soon: true });
    }
  }

  /** Le même changement pour tous les tickets choisis, en une commande par lot de 200. */
  async function changeMany(ids, params, text) {
    if (!mayAct()) return;
    const set = { ...(params.status ? { status: params.status } : {}), ...(params.assignee ? { owner: params.assignee } : params.unassign ? { owner: null } : {}), ...("project" in params ? { project: params.project || null } : {}) };
    const go = ids.map(get).filter((t) => t && effectOf(ctx, t, set)?.run);
    if (go.length) {
      const got = await confirmRun(`Changer ${plural(ids.length, "ticket")} ?`, `${plural(go.length, "ticket va", "tickets vont")} mettre un agent au travail.`, "Changer");
      if (!got) return;
      if (got === "quiet") params = { ...params, noStart: true };
    }
    let sent = 0;
    try {
      const skipped = [];
      for (; sent < ids.length; sent += LOT) skipped.push(...((await api("/api/catalog/do/issues-batch-update", { params: { ids: ids.slice(sent, sent + LOT), ...params } })).skipped ?? []));
      const ok = ids.length - skipped.length;
      if (skipped.length) toast(`${plural(ok, "ticket modifié", "tickets modifiés")}, ${skipped.length} refusé${skipped.length > 1 ? "s" : ""} : ${skipped.slice(0, 3).map((s) => `${s.identifier ?? "ticket"}${s.reason ? ` (${s.reason})` : ""}`).join(" ; ")}`, false);
      else toast(`${plural(ok, "ticket modifié", "tickets modifiés")} : ${text}.`);
      if (ids.length > 1) picked.clear();
      onChanged();
    } catch (e) {
      toast(`${sent ? `Les ${sent} premiers tickets sont modifiés, puis Multica a refusé : ` : ""}${plainly(e)}`, false);
    }
    render();
    load({ soon: true });
  }

  function newTicket(set = {}) {
    if (!mayAct()) return;
    const sole = soleProject(state), given = { ...(sole ? { project: sole } : {}), ...set };
    explore.act({ action: "issue-create", with: given }, { onDone: () => load({ soon: true }) });
  }

  // ---------- listes de choix ----------

  const refind = (id) => () => { const box = body.querySelector(`[data-id="${id}"]`); return box?.matches(".b-card") ? box : box?.querySelector("[data-more], [data-open]"); };
  const people = (none = "Personne") => [
    { value: "none", label: none, html: who("") },
    ...(ctx.me ? [{ value: ctx.me, label: `${nameOf(ctx, ctx.me)} (moi)`, html: who(ctx.me), group: "Moi" }] : []),
    ...(getData()?.agents ?? []).map((a) => ({ value: `agent:${a.id}`, label: a.name, html: who(`agent:${a.id}`), group: "Agents" })).sort((a, b) => a.label.localeCompare(b.label, "fr")),
    ...(meta?.squads ?? []).map((s) => ({ value: `squad:${s.id}`, label: s.name, html: who(`squad:${s.id}`), group: "Équipes" })),
    ...(meta?.members ?? []).filter((m) => `member:${m.id}` !== ctx.me).map((m) => ({ value: `member:${m.id}`, label: m.name, html: who(`member:${m.id}`), group: "Personnes" })),
  ];
  const statusList = (ok = () => true) => [...ctx.statuses.values()].filter((s) => !s.archived).map((s) => ({ value: s.key, label: s.name, html: dot(s.color), disabled: !ok(s.key), hint: ok(s.key) ? "" : "absent du flux" }));
  const projectList = () => [{ value: "none", label: "Sans projet" }, ...[...ctx.projects.values()].map((p) => ({ value: p.id, label: p.name, html: icon("folder") }))];
  const priorityList = () => PRIORITIES.map(([k, l]) => ({ value: k, label: l, html: bars(k) || `<span class="b-prio"><i></i><i></i><i></i></span>` }));
  const labelList = () => (meta?.labels ?? []).map((l) => ({ value: l.id, label: l.name, html: dot(l.color) }));
  const optionList = (p) => p.options.map((o) => ({ value: o.id, label: o.name, html: o.color ? dot(o.color) : "" }));

  /** Un champ d'un ou plusieurs tickets, choisi dans une liste. */
  function editField(anchor, ids, field, back, home) {
    const one = ids.length === 1 ? get(ids[0]) : null, many = (params, text) => changeMany(ids, params, text);
    const o = { back, home, ...(one ? { refind: refind(one.id) } : {}), title: { status: "Déplacer vers", owner: "Confier à", priority: "Priorité", project: "Projet", labels: "Étiquettes" }[field] ?? ctx.props.get(field.slice(9))?.name };
    if (field === "dates") return pick.close(), editDates(ids);
    if (field === "status") {
      const tickets = ids.map(get).filter(Boolean);
      return pick.open(anchor, { ...o, options: statusList((k) => tickets.every((t) => allows(ctx, t, k))), value: one?.status, onPick: (k) => (one ? one.status !== k && change(one.id, { status: k }) : many({ status: k }, statusName(k))) });
    }
    if (field === "owner") return pick.open(anchor, { ...o, options: people(), value: one ? one.owner ?? "none" : undefined, onPick: (k) => (one ? (one.owner ?? "none") !== k && change(one.id, { owner: k === "none" ? null : k }) : many(k === "none" ? { unassign: true } : { assignee: k }, nameOf(ctx, k === "none" ? null : k))) });
    if (field === "priority") return pick.open(anchor, { ...o, options: priorityList(), value: one ? one.priority ?? "none" : undefined, onPick: (k) => (one ? (one.priority ?? "none") !== k && change(one.id, { priority: k }) : many({ priority: k }, priorityName(k))) });
    if (field === "project") return pick.open(anchor, { ...o, options: projectList(), value: one ? one.project ?? "none" : undefined, onPick: (k) => (one ? (one.project ?? "none") !== k && change(one.id, { project: k === "none" ? null : k }) : many({ project: k === "none" ? "" : k }, projectName(ctx, k === "none" ? null : k))) });
    if (field === "labels") {
      const before = new Set(one?.labels ?? []), now = new Set(before);
      return pick.open(anchor, { ...o, title: one ? "Étiquettes" : "Ajouter des étiquettes", options: labelList(), multi: true, clear: true, value: now, onChange: () => {}, onClose: () => {
        const add = [...now].filter((x) => !before.has(x)), drop = [...before].filter((x) => !now.has(x));
        if (add.length || drop.length) many({ ...(add.length ? { addLabels: add } : {}), ...(drop.length ? { removeLabels: drop } : {}) }, "étiquettes");
      } });
    }
    const p = ctx.props.get(field.slice(9));
    if (p && one) pick.open(anchor, { ...o, options: [{ value: "none", label: "Sans valeur" }, ...optionList(p)], value: one.props?.[p.id] ?? "none", onPick: (k) => change(one.id, { property: { id: p.id, value: k === "none" ? null : k } }) });
  }
  function editDates(ids) {
    if (!mayAct()) return;
    const one = ids.length === 1 ? get(ids[0]) : null;
    ask.innerHTML = `<form method="dialog"><header><h2>${one ? `Dates de ${esc(one.key)}` : `Dates de ${plural(ids.length, "ticket")}`}</h2></header>${one ? `<p class="b-ticket">${esc(one.title)}</p>` : ""}
      <label><span>Début</span><input type="date" name="start" value="${one?.start ?? ""}" /></label><label><span>Échéance</span><input type="date" name="due" value="${one?.due ?? ""}" /></label>
      ${one ? `<p class="muted small">Vide une case pour retirer la date.</p>` : `<p class="muted small">Une case vide ne change rien.</p>`}<p class="error" hidden role="alert"></p>
      <footer>${CANCEL}<button value="ok" class="primary">Enregistrer</button></footer></form>`;
    const form = ask.firstElementChild, val = () => ({ start: form.elements.start.value, due: form.elements.due.value });
    form.onsubmit = (e) => {
      const { start, due } = val(), box = form.querySelector(".error");
      if (e.submitter?.value !== "ok" || !start || !due || start <= due) return;
      e.preventDefault();
      box.hidden = false;
      box.textContent = "Le début doit venir avant l’échéance.";
    };
    ask.returnValue = "";
    ask.onclose = () => {
      if (ask.returnValue !== "ok") return;
      const { start, due } = val();
      if (!one) return (start || due) && changeMany(ids, { ...(start ? { startDate: start } : {}), ...(due ? { dueDate: due } : {}) }, "dates");
      const set = { ...(start !== (one.start ?? "") ? { start: start || null } : {}), ...(due !== (one.due ?? "") ? { due: due || null } : {}) };
      if (Object.keys(set).length) change(one.id, set);
    };
    ask.showModal();
  }
  function removeTickets(ids) {
    if (!mayAct()) return;
    if (ids.length > LOT_DELETE) return toast(`Multica supprime ${LOT_DELETE} tickets à la fois au maximum : tu en as choisi ${ids.length}.`, false);
    const one = ids.length === 1 ? get(ids[0]) : null;
    const done = { onDone: () => (ids.forEach((id) => (all.delete(id), picked.delete(id))), render(), load({ force: true })) };
    if (one) explore.act({ action: "issue-delete", with: { id: one.id }, owner: { name: one.key } }, done);
    else explore.act({ action: "issues-batch-delete", with: { ids }, owner: { name: String(ids.length) } }, done);
  }

  /** home : la carte, quand le menu a été ouvert au clavier. Le focus y retourne en le fermant. */
  function ticketMenu(anchor, id, home) {
    const t = get(id), list = last.columns.find((c) => c.tickets.some((x) => x.id === id))?.tickets ?? [], i = list.findIndex((x) => x.id === id), hand = manualOrder() && state.layout === "board";
    const back = () => ticketMenu(anchor, id, home), can = access.canAct;
    pick.open(anchor, {
      title: t.key, right: true, search: false, refind: refind(id), home,
      options: [
        { value: "open", label: "Ouvrir la fiche", html: icon("panel-left") },
        ...(can ? [
          { value: "status", label: "Déplacer vers…", html: icon("arrow-right"), more: true }, { value: "owner", label: "Confier à…", html: icon("user"), more: true }, { value: "priority", label: "Priorité…", html: icon("trending-up"), more: true },
          { value: "project", label: "Projet…", html: icon("folder"), more: true }, { value: "labels", label: "Étiquettes…", html: icon("tag"), more: true }, { value: "dates", label: "Dates…", html: icon("calendar-days") },
          ...(hand && list.length > 1 ? [
            { value: "up", label: "Monter d’un rang", html: icon("arrow-up"), disabled: i < 1, group: "Ordre dans la colonne" }, { value: "down", label: "Descendre d’un rang", html: icon("arrow-down"), disabled: i >= list.length - 1, group: "Ordre dans la colonne" },
            { value: "top", label: "Tout en haut", html: icon("chevron-up"), disabled: i < 1, group: "Ordre dans la colonne" }, { value: "bottom", label: "Tout en bas", html: icon("chevron-down"), disabled: i >= list.length - 1, group: "Ordre dans la colonne" }] : []),
          { value: "child", label: "Nouveau sous-ticket", html: icon("plus"), group: " " }] : []),
        { value: "pick", label: picked.has(id) ? "Ne plus choisir" : "Choisir (pour agir sur plusieurs)", html: icon("check"), group: " " }, { value: "copy", label: "Copier la référence", html: icon("copy"), group: " " },
        ...(can ? [{ value: "delete", label: "Supprimer…", html: icon("trash-2"), danger: true, group: " " }] : []),
      ],
      onPick: (k) => {
        if (k === "open") return onIssue(id);
        if (k === "pick") return toggle(id);
        if (k === "copy") return navigator.clipboard?.writeText(t.key).then(() => toast(`${t.key} copié.`), () => toast(t.key));
        if (k === "child") return newTicket({ parent: t.key, ...(t.project ? { project: t.project } : {}) });
        if (k === "delete") return removeTickets([id]);
        if (k === "up") return shift(list, id, i - 1);
        if (k === "down") return shift(list, id, i + 1);
        if (k === "top" || k === "bottom") return shift(list, id, k === "top" ? 0 : list.length - 1);
        editField(anchor, [id], k, back, home);
      },
    });
  }
  const between = (list, id, at) => {
    const rest = list.filter((t) => t.id !== id), a = rest[at - 1]?.position, b = rest[at]?.position;
    return a === undefined && b === undefined ? 0 : a === undefined ? b - 1 : b === undefined ? a + 1 : (a + b) / 2;
  };
  const shift = (list, id, at) => change(id, {}, placeIn(list, id, at), between(list, id, at));

  function columnMenu(anchor, key) {
    const c = last.columns.find((x) => x.key === key);
    pick.open(anchor, {
      title: c.name, right: true,
      options: [
        ...(access.canAct ? [{ value: "add", label: "Nouveau ticket ici", html: icon("plus") }] : []),
        { value: "fold", label: "Replier la colonne", html: icon("panel-left") },
        ...(state.group === "status" ? [{ value: "hide", label: "Masquer la colonne", html: icon("eye-off") }] : []),
        ...(c.tickets.length ? [{ value: "all", label: `Choisir ses ${plural(c.tickets.length, "ticket")}`, html: icon("check") }] : []),
      ],
      onPick: (k) => {
        if (k === "add") return newTicket(createIn(c));
        if (k === "fold") return folds.set(`${state.group}:${c.key}`, true), render();
        if (k === "hide") return (state.hidden = [...new Set([...state.hidden, c.key])]), changed(), toast(`« ${c.name} » est masquée. Retrouve-la dans « Affichage ».`);
        for (const t of c.tickets) picked.add(t.id);
        render();
      },
    });
  }
  const createIn = (c) => ({ ...(c.set.status ? { status: c.set.status } : {}), ...(c.set.owner ? { assignee: c.set.owner } : {}), ...(c.set.project ? { project: c.set.project } : {}), ...(c.set.property?.value ? { properties: [{ property: c.set.property.id, value: c.name }] } : {}) });

  // ---------- barre : vues, filtres, réglages ----------

  function pickView(anchor) {
    const v = view();
    pick.open(anchor, {
      title: "Vues enregistrées", value: state.view ?? "",
      options: [
        { value: "", label: "Tous les tickets", html: icon("layers") },
        ...(meta?.views ?? []).map((x) => ({ value: x.id, label: x.name, html: icon("eye"), hint: x.shared ? "partagée" : "", group: "Dans Multica" })),
        ...(access.canAct ? [{ value: "+", label: "Enregistrer l’affichage actuel comme vue…", html: icon("plus"), group: " " }] : []),
        ...(v ? [{ value: "?", label: `Renommer, partager ou supprimer « ${v.name} »`, html: icon("pencil"), group: " " }] : []),
      ],
      onPick: (k) => (k === "+" ? saveView(true) : k === "?" ? onViews(v.id) : openView(k)),
    });
  }
  const toggles = [["running", "Un agent y travaille"], ["idle", "Aucun agent au travail"], ["blocked", "Bloqué par un autre ticket"]];
  function pickFilter(anchor) {
    pick.open(anchor, {
      title: "Filtrer par", search: false,
      options: [
        ...DIMS.map(([k, l]) => ({ value: k, label: l, more: true })), { value: "date", label: "Créé ou modifié", more: true },
        ...(meta?.properties ?? []).filter((p) => p.options.length || p.type === "checkbox").map((p) => ({ value: `property:${p.id}`, label: p.name, more: true, group: "Propriétés" })),
        ...toggles.map(([k, l]) => ({ value: k, label: l, html: `<span class="b-tick">${state.f[k] ? icon("check") : ""}</span>`, group: "En ce moment" })),
      ],
      onPick: (k) => {
        if (toggles.some(([x]) => x === k)) return (state.f[k] = !state.f[k]), k === "running" && state.f.running && (state.f.idle = false), k === "idle" && state.f.idle && (state.f.running = false), changed();
        editFilter(anchor, k, () => pickFilter(anchor));
      },
    });
  }
  function editFilter(anchor, k, back) {
    const { f } = state, prop = /^property:(.+)$/.exec(k)?.[1];
    if (k === "date") return editRange(anchor, back);
    if (toggles.some(([x]) => x === k)) return pickFilter(anchor);
    const p = prop && ctx.props.get(prop);
    const options = prop ? [{ value: "none", label: "Sans valeur" }, ...(p.type === "checkbox" ? [{ value: "true", label: "Oui" }, { value: "false", label: "Non" }] : optionList(p))]
      : { status: () => statusList(), priority: priorityList, owner: () => people(), creator: () => people().slice(1), project: projectList, projectStatus: () => PROJECT_STATES.map(([v, l]) => ({ value: v, label: l })), label: () => [{ value: "none", label: "Sans étiquette" }, ...labelList()], due: () => DUES.map(([v, l]) => ({ value: v, label: l })) }[k]();
    pick.open(anchor, {
      title: prop ? p.name : DIMS.find(([x]) => x === k)[1], options, multi: true, back, value: new Set(prop ? f.props[prop] ?? [] : f[k]),
      ...(prop ? {} : { not: f.not.includes(k), onNot: (on) => ((f.not = on ? [...new Set([...f.not, k])] : f.not.filter((x) => x !== k)), changed()) }),
      onChange: (set) => (prop ? (f.props[prop] = [...set]) : (f[k] = [...set]), changed()),
    });
  }
  function editRange(anchor, back) {
    const cur = state.f.date, options = [["updated_at", "Modifié"], ["created_at", "Créé"]].flatMap(([field, l]) => PRESETS.map(([p, t]) => ({ value: `${field}|${p}`, label: t, group: l })));
    pick.open(anchor, {
      title: "Créé ou modifié", back, options: [...options, { value: "custom", label: "Entre deux dates…", html: icon("calendar-days"), group: " " }], value: cur?.preset ? `${cur.field}|${cur.preset}` : cur ? "custom" : undefined,
      onPick: (k) => {
        if (k !== "custom") return ([state.f.date] = [{ field: k.split("|")[0], preset: k.split("|")[1] }]), changed();
        ask.innerHTML = `<form method="dialog"><header><h2>Entre deux dates</h2></header><label><span>Tickets</span><select name="field"><option value="updated_at">modifiés</option><option value="created_at"${cur?.field === "created_at" ? " selected" : ""}>créés</option></select></label>
          <label><span>Du</span><input type="date" name="from" required value="${cur?.from ?? ""}" /></label><label><span>Au</span><input type="date" name="to" required value="${cur?.to ?? today()}" /></label><footer>${CANCEL}<button value="ok" class="primary">Filtrer</button></footer></form>`;
        const x = ask.firstElementChild.elements;
        ask.returnValue = "";
        ask.onclose = () => {
          if (ask.returnValue !== "ok") return;
          const [from, to] = [x.from.value, x.to.value].sort();
          state.f.date = { field: x.field.value, from, to };
          changed();
        };
        ask.showModal();
      },
    });
  }
  const selects = () => (meta?.properties ?? []).filter((p) => p.type === "select" && p.options.length);
  function pickGroup(anchor) {
    const l = state.layout, k = l === "swimlane" ? "lanes" : l === "table" ? "tableGroup" : "group";
    const list = l === "swimlane" ? ["project", "assignee", "parent"] : [...(l === "table" ? ["none"] : []), "status", "assignee", "project", ...selects().map((p) => `property:${p.id}`)];
    pick.open(anchor, { title: l === "swimlane" ? "Un couloir par" : l === "board" ? "Une colonne par" : "Grouper par", options: list.map((v) => ({ value: v, label: groupName(v) })), value: state[k], onPick: (v) => ((state[k] = v), changed()) });
  }
  function pickSort(anchor) {
    const hand = state.group === "status" || ["swimlane", "table"].includes(state.layout);
    const list = [...SORTS.filter(([k]) => k !== "position" || hand), ...selects().map((p) => [`property:${p.id}`, p.name])];
    pick.open(anchor, {
      title: "Trier par", value: state.sort,
      options: [...list.map(([value, label]) => ({ value, label })), ...(state.sort === "position" ? [] : [{ value: "!", label: state.dir === "desc" ? "Mettre dans l’ordre croissant" : "Mettre dans l’ordre décroissant", html: icon("arrow-up-down"), group: " " }])],
      onPick: (v) => (v === "!" ? (state.dir = state.dir === "desc" ? "asc" : "desc") : ((state.sort = v), (state.dir = defaultDir(v))), changed()),
    });
  }
  function pickShow(anchor) {
    const l = state.layout, on = new Set();
    const options = [];
    const add = (value, label, group, active) => (options.push({ value, label, group }), active && on.add(value));
    if (l === "board" || l === "swimlane") {
      for (const [k, name] of CARD) add(`card:${k}`, name, "Sur les cartes", state.card[k]);
      for (const p of meta?.properties ?? []) add(`prop:${p.id}`, p.name, "Sur les cartes", state.cardProps.includes(p.id));
    }
    if (l === "table") for (const k of [...TABLE.map(([x]) => x), ...(meta?.properties ?? []).map((p) => `property:${p.id}`)]) add(`col:${k}`, colName(ctx, k), "Colonnes de la grille", state.cols.includes(k));
    add("subs", "Montrer les sous-tickets", "Tickets", state.subs);
    if (l === "gantt") add("ganttDone", "Montrer les tickets terminés", "Tickets", state.ganttDone);
    if (["board", "swimlane", "list"].includes(l)) for (const s of ctx.statuses.values()) if (!s.archived) add(`status:${s.key}`, s.name, "Statuts affichés", !state.hidden.includes(s.key));
    pick.open(anchor, {
      title: "Affichage", right: true, multi: true, clear: false, options: [...options], value: on,
      onChange: (set) => {
        state.card = Object.fromEntries(CARD.map(([k]) => [k, l === "board" || l === "swimlane" ? set.has(`card:${k}`) : state.card[k]]));
        if (l === "board" || l === "swimlane") state.cardProps = (meta?.properties ?? []).map((p) => p.id).filter((id) => set.has(`prop:${id}`));
        if (l === "table") {
          const want = [...TABLE.map(([x]) => x), ...(meta?.properties ?? []).map((p) => `property:${p.id}`)].filter((k) => set.has(`col:${k}`));
          state.cols = [...state.cols.filter((k) => want.includes(k)), ...want.filter((k) => !state.cols.includes(k))];
          if (!state.cols.includes("title")) state.cols.unshift("title");
        }
        state.subs = set.has("subs");
        if (l === "gantt") state.ganttDone = set.has("ganttDone");
        if (["board", "swimlane", "list"].includes(l)) state.hidden = [...ctx.statuses.keys()].filter((k) => !ctx.statuses.get(k).archived && !set.has(`status:${k}`));
        changed();
      },
    });
  }
  function unchip(k) {
    const { f } = state, prop = /^property:(.+)$/.exec(k)?.[1];
    if (prop) delete f.props[prop];
    else if (k === "date") f.date = null;
    else if (Array.isArray(f[k])) (f[k] = []), (f.not = f.not.filter((x) => x !== k));
    else f[k] = false;
    changed();
  }
  function clearFilters() {
    state.f = blankFilters();
    state.q = input.value = "";
    changed();
  }
  function exportCsv() {
    const { v, tickets } = last, cols = state.cols.filter((k) => k !== "identifier");
    // Dates complètes : un tableur sait les trier.
    const cell = (t, k) => (k === "created_at" || k === "updated_at" ? dayOf(t[k.slice(0, -3)]) : cellText(v, t, k));
    const rows = [["Référence", ...cols.map((k) => colName(ctx, k))], ...tickets.map((t) => [t.key, ...cols.map((k) => cell(t, k))])];
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" })), download: `tickets-${today()}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    toast(`${plural(tickets.length, "ticket enregistré", "tickets enregistrés")} dans un fichier pour tableur.`);
  }

  // ---------- tirer une carte ----------

  /** Ce que veut dire poser une carte ici : c, la colonne ; lane, le couloir visé s'il change. */
  const setOf = (c, lane) => ({ ...(state.layout === "swimlane" ? { status: c.key } : c.set), ...lane?.set });
  const moves = (t, set) => (set.status !== undefined && set.status !== t.status) || ["owner", "project"].some((k) => k in set && (set[k] ?? null) !== (t[k] ?? null)) || (set.property && (t.props?.[set.property.id] ?? null) !== set.property.value);
  /** Toutes les cartes choisies d'un coup, comme depuis la barre du bas. */
  function dropMany(ids, c, to) {
    // Toutes déjà dans ce couloir : seul le statut change, le flux garde la main sur le responsable.
    const lane = to && ids.every((x) => to.tickets.some((t) => t.id === x)) ? null : to;
    const set = setOf(c, lane), go = ids.filter((x) => get(x) && moves(get(x), set)), p = set.property;
    if (!go.length) return toast("Les tickets choisis sont déjà là.");
    changeMany(go, {
      ...(set.status ? { status: set.status } : {}), ...("owner" in set ? (set.owner ? { assignee: set.owner } : { unassign: true }) : {}), ...("project" in set ? { project: set.project ?? "" } : {}),
      ...(p ? (p.value ? { properties: [{ property: p.id, value: c.name }] } : { unsetProperties: [p.id] }) : {}),
    }, lane?.set ? `${lane.name}, ${c.name}` : c.name);
  }
  let held = []; // les tickets qu'emporte la carte tenue
  const drag = createDrag(body, {
    canDrag: (id) => access.canAct ? !pend.has(id) : (mutter(), false),
    begin(id) {
      const t = get(id);
      if (!t) return null;
      pick.close(false);
      const lane = state.layout === "swimlane" ? last.lanes.find((l) => l.tickets.some((x) => x.id === id)) : null;
      held = picked.has(id) ? [...picked].filter((x) => all.has(x)) : [id];
      const no = new Set(), group = held.map(get);
      for (const z of body.querySelectorAll("[data-zone]")) {
        const c = last.columns.find((x) => x.key === z.dataset.zone), to = lane && last.lanes.find((l) => l.key === z.dataset.lane), other = lane && to !== lane;
        const there = other ? to?.set : {}, set = setOf(c, other || held.length > 1 ? to : null), { status } = set;
        const stuck = status && group.find((x) => !allows(ctx, x, status, "project" in set ? set.project : x.project));
        const why = c.archived ? (status ? "Statut archivé" : "Choix supprimé") : !there ? "Change le parent depuis la fiche" : stuck ? `Absent du flux${held.length > 1 ? ` de ${stuck.key}` : ""}` : "";
        const e = why || held.length > 1 ? null : effectOf(ctx, t, set);
        z.classList.toggle("no", Boolean(why));
        z.dataset.hint = why || (e?.to ? `${e.run ? "Lance" : "Confie à"} ${nameOf(ctx, e.to)}` : "");
        if (why) no.add(z);
      }
      return { ordered: held.length < 2 && (manualOrder() || (lane && state.sort === "position")), blocked: (z) => no.has(z), label: held.length > 1 ? plural(held.length, "ticket") : "" };
    },
    end() {
      for (const z of body.querySelectorAll("[data-zone]")) z.classList.remove("no"), delete z.dataset.hint;
      if (stale) render();
    },
    drop({ id, zone, index }) {
      const c = last.columns.find((x) => x.key === zone.dataset.zone), t = get(id);
      if (!c || !t) return;
      if (held.length > 1) return dropMany(held, c, last.lanes.find((l) => l.key === zone.dataset.lane));
      if (state.layout === "swimlane") {
        const lane = last.lanes.find((l) => l.key === zone.dataset.lane), mine = lane.tickets.some((x) => x.id === id);
        const set = { ...(t.status !== c.key ? { status: c.key } : {}), ...(mine ? {} : lane.set ?? {}) };
        const list = lane.tickets.filter((x) => x.status === c.key);
        if (index !== null && state.sort === "position") {
          if (!Object.keys(set).length && list.findIndex((x) => x.id === id) === index) return;
          return change(id, set, placeIn(list, id, index), between(list, id, index));
        }
        return Object.keys(set).length && change(id, set);
      }
      const same = c.tickets.some((x) => x.id === id);
      if (!manualOrder()) return same ? undefined : change(id, c.set);
      if (same && c.tickets.findIndex((x) => x.id === id) === index) return;
      // Le rang visé compte les cartes affichées, sans celle qu'on tient.
      change(id, same ? {} : c.set, placeIn(c.tickets, id, index ?? 0), between(c.tickets, id, index ?? 0));
    },
  });
  // Sans droit d'agir, un clic doit rester un clic : on ne parle que si la souris a vraiment tiré la carte.
  function mutter() {
    const stop = () => (removeEventListener("pointermove", go), removeEventListener("pointerup", stop)), from = {};
    const go = (e) => {
      from.x ??= e.clientX;
      from.y ??= e.clientY;
      if (Math.hypot(e.clientX - from.x, e.clientY - from.y) > 24) stop(), e.pointerType === "mouse" && toast(`${access.reason || "Lecture seule"}.`, false);
    };
    addEventListener("pointermove", go);
    addEventListener("pointerup", stop);
  }

  // ---------- événements ----------

  el.addEventListener("click", (e) => {
    const b = e.target.closest("button"), id = e.target.closest("[data-id]")?.dataset.id, s = b?.dataset ?? {};
    if (b?.disabled) return;
    if (s.b) {
      if (pick.isFor(b)) return pick.close();
      if (s.b === "reload") return load({ force: true });
      if (s.b === "new") return newTicket();
      if (!meta) return;
      return { view: pickView, filter: pickFilter, group: pickGroup, sort: pickSort, show: pickShow }[s.b](b);
    }
    if (s.zoom) return (state.zoom = s.zoom), changed();
    if ("csv" in s) return exportCsv();
    if (s.layout) return (state.layout = s.layout), changed();
    if (s.chip) return s.chip === "date" || !toggles.some(([k]) => k === s.chip) ? editFilter(b, s.chip) : unchip(s.chip);
    if (s.unchip) return unchip(s.unchip);
    if ("clear" in s) return clearFilters();
    if ("unhide" in s) {
      const found = new Set(last.masked.map((t) => t.status));
      return (state.hidden = state.hidden.filter((k) => !found.has(k))), changed();
    }
    if ("save" in s) return saveView(false);
    if ("saveas" in s) return saveView(true);
    if ("login" in s) return login();
    if ("retry" in s) return load({ force: true });
    if ("unpick" in s) return picked.clear(), render();
    if ("seen" in s) return [...picked].forEach((x) => last.tickets.some((t) => t.id === x) || picked.delete(x)), render();
    if (s.many) return s.many === "delete" ? removeTickets([...picked]) : editField(b, [...picked], s.many);
    if (s.shut) return shut.has(s.shut) ? shut.delete(s.shut) : shut.add(s.shut), render();
    if (s.end) return grow(s.end);
    if (s.grow) return shown.set(s.grow, (shown.get(s.grow) ?? 6) + 20), render();
    if (s.openid) return onIssue(s.openid);
    if (s.sortby) return state.sort === s.sortby ? (state.dir = state.dir === "desc" ? "asc" : "desc") : ((state.sort = s.sortby), (state.dir = defaultDir(s.sortby))), changed();
    const col = e.target.closest("[data-zone]")?.dataset.zone;
    if ("unfold" in s) return folds.set(`${state.group}:${col}`, false), render();
    if ("add" in s) return newTicket(createIn(last.columns.find((c) => c.key === col)));
    if ("colmenu" in s) return pick.isFor(b) ? pick.close() : columnMenu(b, col);
    if (!id) return;
    if ("more" in s) return pick.isFor(b) ? pick.close() : ticketMenu(b, id);
    if ("pick" in s) return toggle(id, e.shiftKey);
    if (s.edit) return editField(b, [id], s.edit);
    if ("open" in s) return onIssue(id);
    const card = e.target.closest(".b-card"), chosen = getSelection();
    // Du texte sélectionné dans la carte même : on voulait le copier, pas l'ouvrir.
    if (b || !card || (chosen && !chosen.isCollapsed && card.contains(chosen.anchorNode))) return;
    if (e.ctrlKey || e.metaKey || e.shiftKey) return toggle(id, e.shiftKey);
    focusId = id;
    onIssue(id);
  });
  /** Flèches entre les cartes, Entrée pour ouvrir, X pour choisir, M pour le menu. */
  body.addEventListener("keydown", (e) => {
    const card = e.target.closest?.(".b-card");
    if (!card || e.target !== card || e.ctrlKey || e.metaKey || e.altKey) return;
    const { id } = card.dataset, go = (n) => n && (n.focus(), n.scrollIntoView({ block: "nearest", inline: "nearest" }));
    const k = e.key;
    if (k === "Enter") return e.preventDefault(), onIssue(id);
    if (k === "x" || k === "X" || k === " ") return e.preventDefault(), e.stopPropagation(), toggle(id);
    if (k === "m" || k === "M" || k === "ContextMenu") return e.preventDefault(), e.stopPropagation(), ticketMenu(card.querySelector("[data-more]"), id, () => body.querySelector(`.b-card[data-id="${id}"]`));
    if (!k.startsWith("Arrow")) return;
    e.preventDefault();
    const zone = card.closest("[data-zone]"), list = [...zone.querySelectorAll(".b-card")], i = list.indexOf(card);
    if (k === "ArrowDown" || k === "ArrowUp") {
      const way = k === "ArrowDown" ? 1 : -1;
      if (list[i + way] || zone.dataset.lane === undefined) return go(list[i + way]);
      // Au bout d'une case, la même colonne du couloir voisin.
      const column = [...body.querySelectorAll(`[data-zone="${CSS.escape(zone.dataset.zone)}"]`)].filter((z) => z === zone || z.querySelector(".b-card"));
      return go([...(column[column.indexOf(zone) + way]?.querySelectorAll(".b-card") ?? [])].at(way > 0 ? 0 : -1));
    }
    const zones = [...body.querySelectorAll(zone.dataset.lane !== undefined ? `[data-lane="${CSS.escape(zone.dataset.lane)}"]` : "[data-zone]")].filter((z) => z.querySelector(".b-card"));
    const z = zones[zones.indexOf(zone) + (k === "ArrowRight" ? 1 : -1)], cards = z?.querySelectorAll(".b-card");
    go(cards?.[Math.min(i, cards.length - 1)]);
  });
  body.addEventListener("focusin", (e) => {
    const card = e.target.closest?.(".b-card");
    if (!card) return;
    for (const c of body.querySelectorAll('.b-card[tabindex="0"]')) if (c !== card) c.tabIndex = -1;
    card.tabIndex = 0;
    focusId = card.dataset.id;
  });
  let typing = null;
  input.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(() => ((state.q = input.value), (limit = ROWS), shown.clear(), render()), 140);
  });
  input.addEventListener("keydown", (e) => e.key === "Escape" && input.value && (e.stopPropagation(), (input.value = state.q = ""), render()));

  return {
    show() {
      visible = true;
      if (stale || !dirty) render();
      load();
    },
    hide() {
      visible = false;
      clearTimeout(timer);
      pick.close(false);
      drag.cancel();
    },
    /** Des agents ont commencé ou fini : les cartes « en cours » changent. */
    sync() {
      if (!meta) return;
      const before = [...ctx.running.entries()].join(), names = ctx.people.size;
      refreshContext();
      if (before !== [...ctx.running.entries()].join() || names !== ctx.people.size) render();
    },
    authChanged() {
      access = UNREAD;
      error = null;
      all = new Map();
      meta = null;
      epoch = null;
      seq = 0;
      picked.clear();
      // Une lecture partie avant la connexion répondrait avec les anciens droits.
      Promise.resolve(loading).then(() => visible && load());
    },
    restyle: () => render(),
    reload: () => visible && load({ soon: true }),
    search: () => input.focus(),
    openView: async (id) => {
      if (!meta) await load();
      openView(id);
    },
    /** Depuis une autre rubrique : le tableau d'un seul projet. */
    openProject: async (id) => {
      if (!meta) await load();
      state = { ...ownState(state), f: { ...blankFilters(), project: [id] } };
      input.value = "";
      picked.clear();
      opened = only = null;
      asked++;
      changed();
    },
    escape: () => (picked.size ? (picked.clear(), render(), true) : false),
    get isDone() { return (k) => isDone(ctx, k); },
  };
}
