// Les rubriques de Multica : une liste, une fiche et ses actions. On y vient par les cinq entrées (entries.js).
// Les rubriques, les champs et les droits viennent du serveur (/api/catalog, voir catalog.mjs) :
// cette page ne fait que les dessiner.
import { api } from "./agent-panel.js";
import { setPlace, setPlaceName } from "./address.js";
import { face } from "./faces.js";
import { firstAgent, noAgent } from "./first-agent.js";
import { finder } from "./find.js";
import { closeOutside } from "./dismiss.js";
import { icon } from "./icons.js";
import { canSee } from "./readonly.js";
import { LOCALE, TZ } from "./locale.js";
import { markdown } from "./markdown.js";
import { statusClass, statusLabel } from "./statuses.js";
import { nextOf } from "./later.js";
import { isCut, sameName, toCopy } from "./typed.js";
import { ASK } from "./tips.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { createTray, uploadAll } from "./attach.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const PRIORITY = { none: "Sans priorité", low: "Basse", medium: "Moyenne", high: "Haute", urgent: "Urgente" };
const PAGE = 100, FRESH = 60_000; // lignes dessinées d'un coup ; au-delà d'une minute, on relit en revenant
// Formulaires où l’on écrit vraiment : ces champs gardent leur brouillon jusqu’à l’envoi réussi.
const DRAFTS = { "issue-create": ["title", "description"], "comment-add": ["content"] };
const draftKeyOf = (d, f) => (d.action === "comment-add" ? ["ticket", d.with?.id, d.with?.parent].filter(Boolean).join(":") : ["nouveau", d.with?.parent, f].filter(Boolean).join(":"));
const NEW_SCHEDULE = { label: "Nouvelle tâche planifiée", icon: "plus", tone: "primary", fields: [] };

const time = (iso) => new Date(iso).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const dayOf = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
function when(iso) {
  if (!iso || Number.isNaN(Date.parse(iso))) return "";
  const today = dayOf(Date.now());
  if (dayOf(iso) === today) return `aujourd’hui à ${time(iso)}`;
  if (dayOf(iso) === dayOf(Date.now() - 86_400_000)) return `hier à ${time(iso)}`;
  const year = dayOf(iso).slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" };
  return `${new Date(iso).toLocaleDateString(LOCALE, { timeZone: TZ, day: "numeric", month: "short", ...year })} à ${time(iso)}`;
}
const path = (...parts) => parts.filter(Boolean).map(encodeURIComponent).join("/");
/** Heure affichée ↔ instant exact : le champ de date du navigateur ne connaît pas le fuseau du bureau. */
const wall = (ms) => new Date(ms).toLocaleString("sv-SE", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).replace(" ", "T");
const toWall = (iso) => (iso && !Number.isNaN(Date.parse(iso)) ? wall(Date.parse(iso)) : "");
function fromWall(v) {
  if (!v) return "";
  const want = Date.parse(`${v}:00Z`);
  let ms = want;
  for (let k = 0; k < 2; k++) ms += want - Date.parse(`${wall(ms)}:00Z`);
  return new Date(ms).toISOString();
}
const plainDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export function createExplore(el, { getData, getAuth, login, toast, onAgent, onSchedule, onIssue, onRun, onNewSchedule, onChanged, onBoard, onBoardView, onChat = () => {}, onSection = () => {} }) {
  let catalog = null, error = null;
  let section = null, itemId = null, tab = null;
  let list = null, detail = null, tabView = null;
  let filters = {}; // rubrique → { champ: valeur }
  let run = 0; // la dernière demande gagne
  let armed = false;
  let showing = PAGE; // lignes dessinées de la liste
  let openFilters = null; // rubrique dont les filtres sont dépliés
  let dirty = false; // une action lancée d'ailleurs (le tableau) a pu changer ce qui est affiché ici
  let readAt = 0, askedAt = 0; // lecture de ce que montre la rubrique : arrivée, et demandée
  let leaving = null; // l'élément qu'une action vient peut-être de sortir de la liste, et celui à ouvrir ensuite
  const options = new Map(); // listes de choix, gardées une minute

  el.innerHTML = `<section class="x-list" aria-label="Liste"></section><section class="x-detail" aria-label="Détail"></section><p class="sr" role="status"></p>`;
  const [listEl, detailEl, sayEl] = el.children;
  const dlg = document.createElement("dialog");
  dlg.className = "x-dlg";
  document.body.appendChild(dlg);

  const agentOf = (id) => getData()?.agents.find((a) => a.id === id);
  const sectionOf = (id) => catalog?.sections.find((s) => s.id === id);
  const actionOf = (name) => (name === "new-schedule" ? NEW_SCHEDULE : catalog.actions[name]);
  const get = (name, params = {}) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "" && v !== undefined && v !== null));
    return api(`/api/catalog/read/${name}${q.size ? `?${q}` : ""}`);
  };

  // ---------- valeurs ----------

  const pill = (text, tone = "muted") => `<span class="h-st ${tone}">${esc(text)}</span>`;
  /** Une valeur venue du serveur → HTML. */
  function val(v, { link = true } = {}) {
    if (v === null || v === undefined || v === "") return "";
    if (typeof v !== "object") return esc(v);
    const pre = v.prefix ? esc(v.prefix) : "";
    if (v.list) return `${pre}<span class="x-vals">${v.list.map((x) => val(x, { link })).join(" ")}</span>`;
    if (v.date) return `${pre}<time datetime="${esc(v.date)}">${esc(when(v.date))}</time>`;
    if (v.day) return `${pre}${esc(plainDay(v.day))}`;
    if (v.status) return v.plain ? `${pre}${esc(statusLabel(v.status))}` : pre + pill(statusLabel(v.status), statusClass(v.status));
    if (v.priority) return `${pre}${esc(PRIORITY[v.priority] ?? v.priority)}`;
    if (v.tag) return pre + pill(v.tag, v.tone);
    if (v.url) return /^https?:/.test(v.url) ? `<a href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">${esc(v.url.replace(/^https?:\/\//, ""))}</a>` : esc(v.url);
    if (v.agent) return `${pre}${link ? `<button type="button" class="x-link" data-go="agents/${esc(v.agent)}">${face(agentOf(v.agent))}${esc(v.text)}</button>` : esc(v.text)}`;
    if (v.section) return `${pre}${link ? `<button type="button" class="x-link" data-go="${esc(v.section)}${v.id ? `/${esc(v.id)}` : ""}">${esc(v.text)}</button>` : esc(v.text)}`;
    return pre + esc(v.text ?? "");
  }
  const subs = (r, o) => (r.sub ?? []).map((v) => val(v, o)).filter(Boolean).join('<span class="x-dot" aria-hidden="true"> · </span>');
  const swatch = (c) => (/^#[0-9a-f]{3,8}$/i.test(c ?? "") ? `<span class="x-swatch" style="background:${c}"></span>` : "");

  // ---------- actions ----------

  // Les actions affichées sont rangées ici ; le bouton n'en porte que le numéro.
  let shown = [];
  function button(d, { small = false, owner = null } = {}) {
    if (d.read) return `<button type="button"${small ? ' class="x-small"' : ""} data-read="${shown.push(d.read) - 1}">${icon(d.icon)}<span>${esc(d.label)}</span></button>`;
    if (d.chat) return `<button type="button" class="primary${small ? " x-small" : ""}" data-chat="${shown.push(d.chat) - 1}">${icon(d.icon)}<span>${esc(d.label)}</span></button>`;
    const a = actionOf(d.action);
    if (!a) return "";
    const n = shown.push({ ...d, owner }) - 1;
    const label = d.label ?? a.label;
    const full = fullLabel(d.action, label);
    const off = catalog.canAct ? (full === label ? "" : ` aria-label="${esc(full)}"`) : ` disabled title="${esc(catalog.reason)}"`;
    return `<button type="button" class="${a.tone ?? ""}${small ? " x-small" : ""}" data-do="${n}" data-tip="do:${d.action}"${off}>${icon(d.icon ?? a.icon)}<span>${esc(label)}</span></button>`;
  }
  const menu = (items, label, html, owner) => (items.length ? `<details class="x-menu"><summary${html ? "" : ` aria-label="${esc(label)}" title="${esc(label)}"`}>${html || icon("ellipsis")}</summary><div class="x-pop">${items.map((d) => button(d, { owner })).join("")}${catalog.canAct ? "" : `<p class="x-why">${icon("lock")} ${esc(catalog.reason)}</p>`}</div></details>` : "");
  const rowActions = (r) => (!r.do?.length ? "" : r.do.length === 1 ? button(r.do[0], { small: true, owner: r }) : menu(r.do, "Actions", "", r));

  /** Redessiner une colonne ne doit pas faire perdre sa place à qui navigue au clavier. */
  function keepFocus(root, draw) {
    const at = root.contains(document.activeElement) ? document.activeElement : null;
    const key = at && ["item", "page", "xtab", "reloadItem"].find((k) => k in at.dataset);
    const value = key && at.dataset[key];
    draw();
    if (key && !at.isConnected) [...root.querySelectorAll(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`)].find((x) => x.dataset[key] === value)?.focus({ preventScroll: true });
  }

  // ---------- liste ----------

  const shutOut = () => getAuth()?.enabled && !canSee(getAuth()); // la session a expiré pendant qu'on regardait
  const lockLine = () => (catalog.canAct ? "" : `<p class="x-lock">${icon("lock")}<span>${esc(catalog.reason)}.</span></p>`);
  function closedDoor() {
    const auth = getAuth();
    return auth.enabled
      ? `<div class="x-empty"><p>Connecte-toi pour voir ce que contient Multica.</p><button type="button" class="primary" data-x-login>${icon("lock")} Se connecter</button></div>`
      : `<div class="x-empty"><p>Les menus sont là, mais ce bureau ne montre pas encore leur contenu.</p><p>Pour tout voir sur cet ordinateur, ajoute <code>OPEN_READ=1</code> dans ses réglages. Pour agir aussi, définis un mot de passe administrateur. Le README explique les deux.</p></div>`;
  }

  function renderListHead() {
    const s = section, f = filters[s.id] ?? {};
    const makers = (s.create ?? []).map((a) => ({ action: a }));
    listEl.innerHTML = `
      <header class="x-head">
        <div class="x-title"><h2>${esc(s.label)}</h2><button type="button" class="icon-btn" data-reload title="Relire depuis Multica" aria-label="Actualiser">${icon("refresh-cw")}</button></div>
        <p class="muted">${esc(s.what)}<span data-at></span></p>
        ${lockLine()}
        ${makers.length ? `<div class="x-actions">${makers.length > 2 ? menu(makers, "Actions", `${icon("check")}<span>Trier la boîte</span>${icon("chevron-down")}`) : makers.map((d) => button(d)).join("")}</div>` : ""}
        ${s.list ? `<label class="x-search">${icon("search")}<input type="search" data-q placeholder="${esc(s.search ?? "Filtrer cette liste…")}" aria-label="${esc(s.search ?? "Filtrer cette liste")}" value="${esc(f.q ?? "")}" /></label>` : ""}
        ${s.filters?.length ? `<${s.filters.length > 2 ? `details class="x-more"${s === openFilters ? " open" : ""}><summary>${icon("sliders-horizontal")}<span>Filtrer et trier</span><b data-count></b>${icon("chevron-down")}</summary` : "div"}><div class="x-filters">${s.filters.map((x) => `<label><span>${esc(x.label)}</span><select data-filter="${x.name}">${filterOptions(x, f[x.name] ?? "")}</select></label>`).join("")}</div></${s.filters.length > 2 ? "details" : "div"}>` : ""}
      </header>
      <div class="x-rows"></div>`;
    countFilters();
    tellAge();
    listEl.querySelector(".x-more")?.addEventListener("toggle", (e) => (openFilters = e.target.open ? s : null));
    fillFilters();
  }
  /** Les choix des filtres viennent de Multica ; une lecture ratée se voit dans la liste au lieu de la laisser vide. */
  function fillFilters() {
    const s = section;
    for (const x of (s.filters ?? []).filter((y) => y.ref)) {
      if (!catalog.canRead) break;
      const fill = (html) => {
        const sel = listEl.querySelector(`select[data-filter="${x.name}"]`);
        if (sel && section === s) sel.innerHTML = `<option value="">${esc(x.all?.[1] ?? "Tous")}</option>${html(filters[s.id]?.[x.name] ?? "")}`;
      };
      choices(x.ref).then((all) => fill((cur) => optionList(all, cur)), () => fill((cur) => `${cur ? `<option value="${esc(cur)}" selected>Choix actuel</option>` : ""}<option disabled>Choix illisibles, actualise</option>`));
    }
  }
  function tellAge() {
    const at = listEl.querySelector("[data-at]");
    if (at) at.textContent = readAt ? ` Lu à ${time(readAt)}.` : "";
  }
  /** « off » : ce filtre ne sert à rien avec le choix fait dans un autre (les rappels de la boîte de réception). */
  const idle = (x) => Object.entries(x.off ?? {}).some(([k, v]) => filters[section.id]?.[k] === v);
  function countFilters() {
    for (const x of (section.filters ?? []).filter((y) => y.off)) {
      const sel = listEl.querySelector(`select[data-filter="${x.name}"]`);
      if (sel) (sel.disabled = idle(x)), (sel.title = idle(x) ? "Multica ne filtre pas cet affichage" : "");
    }
    const n = (section.filters ?? []).filter((x) => filters[section.id]?.[x.name] && !idle(x)).length;
    const b = listEl.querySelector("[data-count]");
    if (b) b.textContent = n ? String(n) : "";
  }
  const filterOptions = (x, cur) => (x.options ?? [x.all ?? ["", "Tous"]]).map(([k, l]) => `<option value="${esc(k)}"${k === cur ? " selected" : ""}>${esc(l)}</option>`).join("");
  function optionList(all, cur) {
    const groups = [...new Set(all.map((o) => o.group ?? ""))];
    const opts = (g) => all.filter((o) => (o.group ?? "") === g).map((o) => `<option value="${esc(o.value)}"${o.value === cur ? " selected" : ""}>${esc(o.label)}</option>`).join("");
    return groups.map((g) => (g ? `<optgroup label="${esc(g)}">${opts(g)}</optgroup>` : opts(g))).join("");
  }
  function choices(kind) {
    const hit = options.get(kind);
    if (hit && Date.now() - hit.at < FRESH) return hit.list;
    const list = api(`/api/catalog/options/${kind}`).then((r) => r.options).catch((e) => {
      options.delete(kind);
      throw e;
    });
    options.set(kind, { at: Date.now(), list });
    return list;
  }

  /** Les rubriques sans recherche côté serveur filtrent ce qui est déjà affiché. */
  const localRows = () => {
    const fits = finder(section.search ? "" : filters[section.id]?.q);
    return (list?.rows ?? []).filter((r) => fits(`${r.key ?? ""} ${typeof r.title === "string" ? r.title : r.title?.text} ${(r.sub ?? []).map((v) => (typeof v === "string" ? v : v?.text ?? "")).join(" ")}`));
  };
  /** Une tâche planifiée dont le dernier départ a échoué, sans que l'échec soit archivé : le bureau le sait déjà. */
  const failing = (r) => section.sheet === "schedule" && getData()?.schedules?.some((s) => s.id === r.id && s.lastRun?.status === "failed" && !s.lastRun.acked);
  const renderRows = () => keepFocus(listEl, drawRows);
  function drawRows() {
    const box = listEl.querySelector(".x-rows");
    if (!box) return;
    if (!catalog.canRead) return void (box.innerHTML = closedDoor());
    if (list?.error && shutOut()) return void (box.innerHTML = closedDoor());
    if (list?.error) return void (box.innerHTML = `<div class="x-empty"><p class="error">${esc(list.error)}</p><button type="button" data-reload>Réessayer</button></div>`);
    if (!list) return void (box.innerHTML = `<div class="x-wait" role="status"><span class="sr">Chargement…</span>${"<i></i>".repeat(6)}</div>`);
    const all = localRows();
    const rows = all.slice(0, showing); // une boîte de réception peut compter des milliers de messages
    const filtered = Object.values(filters[section.id] ?? {}).some(Boolean);
    box.innerHTML = rows.length
      ? `<ul>${rows.map((r) => `<li><button type="button" class="x-row" data-item="${esc(r.id)}"${r.id === itemId ? ' aria-current="true"' : ""}>
          ${r.face ? face(agentOf(r.face)) : r.color ? swatch(r.color) : r.icon ? icon(r.icon) : ""}
          <span class="x-main"><span class="x-name">${r.key ? `<span class="x-key">${esc(r.key)}</span> ` : ""}${val(r.title, { link: false })}</span>
          ${subs(r) || r.at ? `<small>${subs(r, { link: false })}${r.at ? `${subs(r, { link: false }) ? " · " : ""}${esc(when(r.at))}` : ""}</small>` : ""}
          ${r.percent === undefined ? "" : `<span class="x-track" aria-label="${r.percent} % terminé"><i style="width:${r.percent}%"></i></span>`}</span>
          ${failing(r) ? val({ tag: "Dernier échec", tone: "bad" }) : ""}${r.badge ? val(r.badge) : ""}</button></li>`).join("")}</ul>
         ${all.length > rows.length ? `<button type="button" class="wide" data-show>Afficher la suite (${rows.length} sur ${all.length})</button>` : list.next ? `<button type="button" class="wide" data-more>Afficher la suite${list.total ? ` (${list.rows.length} sur ${list.total})` : ""}</button>` : ""}
         ${list.trouble ? `<p class="error small" role="alert">La suite n’a pas pu être lue : ${esc(list.trouble)}</p>` : ""}
         ${list.note ? `<p class="muted small">${esc(list.note)}</p>` : ""}`
      : !filtered && NEEDS.includes(section.id) && noAgent(getData()) ? `<div class="x-empty">${firstAgent(getData())}</div>`
      : `<div class="x-empty"><p>${list.note ? esc(list.note) : filtered ? "Rien ne correspond à cette recherche." : "Rien ici pour l’instant."}</p>${filtered ? `<button type="button" data-clear>Effacer les filtres</button>` : ""}</div>`;
  }

  /**
   * Lit la liste. `more` : la page suivante. `keep` : la même, relue sans perdre ni les lignes chargées ni la place.
   * Un échec laisse à l'écran ce qui y était.
   */
  async function loadList({ more = false, keep = false } = {}) {
    if (!section.list || !catalog.canRead) return renderRows();
    const mine = ++run;
    const f = { ...(filters[section.id] ?? {}) };
    if (!section.search) delete f.q;
    const old = (more || keep) && list?.rows ? list : null;
    if (!old) {
      showing = PAGE;
      list = null;
      renderRows();
    }
    const sign = listEl.querySelector(".x-title [data-reload]"), want = keep && old && "next" in old ? old.rows.length : 0;
    const page = (from, n) => get(section.list, { ...f, ...from, ...(n > 50 ? { count: Math.min(100, n) } : {}) });
    sign?.setAttribute("aria-busy", "true");
    if (!more) askedAt = Date.now();
    let got;
    try {
      got = await page(more && old ? old.next : {}, want);
      while (mine === run && got.next && got.rows.length < want) {
        const after = await page(got.next, want - got.rows.length);
        got = { ...after, rows: [...got.rows, ...after.rows] };
      }
    } catch (e) {
      got = { error: e.message };
    }
    if (mine !== run) return;
    sign?.removeAttribute("aria-busy");
    if (got.error && !more) askedAt = 0;
    if (got.error && old) {
      if (more) list = { ...old, trouble: got.error };
      else toast(got.error, false);
    } else {
      // Un ticket créé entre deux pages décale la suite : le même ne s'affiche pas deux fois.
      list = more && old ? { ...got, rows: [...new Map([...old.rows, ...got.rows].map((r) => [r.id, r])).values()] } : got;
      if (!got.error && !more) readAt = Date.now();
      tellAge();
    }
    renderRows();
    if (itemId && (!section.tabs || inlineOf())) showInline();
  }
  /** « Afficher la suite » disparaît : la main passe à la première ligne ajoutée. */
  function focusRow(n) {
    if (document.activeElement && document.activeElement !== document.body) return;
    (listEl.querySelectorAll(".x-row")[n] ?? listEl.querySelector("[data-more]"))?.focus({ preventScroll: true });
  }
  /** Un élément sans commande de lecture à lui (un dossier, une étiquette) porte sa fiche dans la liste. */
  const inlineOf = () => list?.rows?.find((r) => r.id === itemId)?.inline;
  function showInline() {
    if (!inlineOf() && leaving?.id === itemId && list && !list.error) {
      const { next } = leaving; // il vient d'être rangé : on passe au suivant, ou on revient à la liste
      leaving = null;
      return go(path(section.id, next));
    }
    loadItem.n++;
    detail = inlineOf() ? { ...inlineOf(), alone: true } : { error: list?.error ?? "Cet élément n’est plus dans la liste." };
    renderDetail();
    announce();
  }
  /** Une phrase pour les lecteurs d'écran, à la place de toute la fiche. */
  function announce() {
    const key = `${section.id}/${itemId}`, name = itemId && detail && !detail.error ? [detail.key, detail.title].filter(Boolean).join(" ") : "";
    setPlaceName(name);
    if (!name || announce.of === key) return;
    announce.of = key;
    sayEl.textContent = `Fiche ouverte : ${name}`;
  }

  // ---------- fiche ----------

  const currentTab = () => (section.pages ?? section.tabs ?? []).find((t) => t.id === tab);
  function blockHtml(b) {
    const head = b.label ? `<h3>${esc(b.label)}</h3>` : "";
    const note = b.note ? `<p class="muted small">${esc(b.note)}</p>` : "";
    if (b.type === "facts") return b.items.length ? `<dl class="facts x-facts">${b.items.map((f) => `<dt>${esc(f.label)}</dt><dd>${val(f.value)}</dd>`).join("")}</dl>` : "";
    if (b.type === "text") return `<div class="x-block">${head}${b.text?.trim() ? (b.markdown ? markdown(b.text) : `<p class="x-text">${esc(b.text)}</p>`) : `<p class="muted">${esc(b.empty ?? "Vide.")}</p>`}</div>`;
    if (b.type === "progress") {
      const total = b.parts.reduce((n, p) => n + p.value, 0) || 1;
      return `<div class="x-block"><h3>${esc(b.label)} <span class="muted">${b.percent} %</span></h3><div class="x-stack" role="img" aria-label="${b.percent} % terminé">${b.parts.map((p) => `<i class="${p.tone}" style="flex-grow:${p.value / total}"></i>`).join("")}</div><p class="x-legend">${b.parts.map((p) => `<span><i class="${p.tone}"></i>${esc(p.label)} ${p.value}</span>`).join("")}</p></div>`;
    }
    if (b.type === "bars") {
      const top = Math.max(1, ...b.items.map((x) => x.max ?? x.value));
      return `<div class="x-block">${head}<div class="x-bars">${b.items.map((x) => `<span class="x-lab">${val(x.label)}</span><span class="x-track"><i style="width:${Math.round((100 * x.value) / (x.max || top))}%"></i></span><span class="x-num">${esc(x.text)}</span>`).join("")}</div></div>`;
    }
    if (b.type === "comments") {
      return `<div class="x-block">${head}${b.items.length ? b.items.map((c) => `<article class="x-comment${c.reply ? " reply" : ""}"><header>${c.who?.agent ? face(agentOf(c.who.agent)) : ""}<b>${esc(c.who?.text ?? "Multica")}</b> <small class="muted">${esc(when(c.at))}</small>${c.tags.map((t) => val(t)).join("")}<span class="spacer"></span>${rowActions(c)}</header>${markdown(c.text)}</article>`).join("") : `<p class="muted">${esc(b.empty)}</p>`}${note}</div>`;
    }
    if (b.type === "files") {
      return `<div class="x-block">${head}${b.items.length ? b.items.map((f) => `<details class="x-file"><summary>${icon("file-text")}<span>${esc(f.title)}</span></summary><div class="x-actions">${f.do.map((d) => button(d, { small: true, owner: f })).join("")}</div>${/\.(md|markdown)$/i.test(f.title) ? markdown(f.text) : `<pre>${esc(f.text)}</pre>`}</details>`).join("") : `<p class="muted">${esc(b.empty)}</p>`}</div>`;
    }
    return `<div class="x-block">${head}${b.items.length ? `<ul class="x-items">${b.items.map((r) => {
      const main = `${r.key ? `<span class="x-key">${esc(r.key)}</span> ` : ""}${val(r.title, { link: !r.open })}`;
      const go = r.open?.run ? `data-run="${shown.push(r.open.run) - 1}"` : r.open ? `data-go="${esc(r.open.section)}/${esc(r.open.id)}"` : r.read ? `data-read="${shown.push(r.read) - 1}"` : "";
      return `<li>${r.face ? face(agentOf(r.face)) : swatch(r.color)}<div class="x-main">${go ? `<button type="button" class="x-link x-name" ${go}>${main}</button>` : `<span class="x-name">${main}</span>`}
        ${subs(r) || r.at ? `<small>${subs(r)}${r.at ? `${subs(r) ? " · " : ""}${esc(when(r.at))}` : ""}</small>` : ""}${r.text ? markdown(r.text) : ""}</div>${r.badge ? val(r.badge) : ""}${rowActions(r)}</li>`;
    }).join("")}</ul>` : `<p class="muted">${esc(b.empty ?? "Rien ici.")}</p>`}${note}</div>`;
  }

  function terminalPage() {
    return `<header class="x-dhead"><h2>À faire dans le terminal</h2><p class="muted">Ces commandes de Multica ne passent pas par ce bureau. Voici lesquelles, et pourquoi.</p></header>
      <ul class="x-term">${catalog.terminal.map((t) => `<li><h3>${esc(t.label)}</h3><p>${esc(t.why)}</p><p class="x-cmds">${t.commands.map((c) => `<code>${esc(c)}</code>`).join("")}</p></li>`).join("")}</ul>
      <p class="muted">Pour la liste complète des options d’une commande, ajoute <code>--help</code> à la fin.</p>`;
  }

  function webPage() {
    const go = catalog.appUrl ? `<p class="x-actions"><a class="btn" href="${esc(catalog.appUrl)}" target="_blank" rel="noopener noreferrer">${icon("external-link")}<span>Ouvrir Multica</span></a></p>` : "";
    return `<header class="x-dhead"><h2>Seulement dans Multica</h2><p class="muted">Multica n’a pas de commande pour ces réglages : ils se trouvent sur son site.</p>${go}</header>
      <ul class="x-term">${catalog.web.map((t) => `<li><h3>${esc(t.label)}</h3><p>${esc(t.what)}</p></li>`).join("")}</ul>`;
  }
  /** Une rubrique faite d'une seule page de texte, sans liste. */
  const paper = (s) => Boolean(s?.terminal || s?.web);

  const renderDetail = () => keepFocus(detailEl, drawDetail);
  function drawDetail() {
    el.classList.toggle("open", Boolean(itemId || section.pages || paper(section)));
    const back = `<button type="button" class="x-back" data-back>${icon("arrow-left")} ${esc(section.label)}</button>`;
    if (paper(section)) return void (detailEl.innerHTML = section.web ? webPage() : terminalPage());
    if (!catalog.canRead) return void (detailEl.innerHTML = section.pages ? closedDoor() : previewActions());
    if (!itemId && !section.pages) return void (detailEl.innerHTML = `<div class="x-empty x-pick">${icon(section.icon)}<p>Choisis un élément dans la liste pour l’ouvrir.</p></div>`);
    if (!detail) return void (detailEl.innerHTML = `${back}<div class="x-wait" role="status"><span class="sr">Chargement…</span>${"<i></i>".repeat(5)}</div>`);
    if (detail.error && shutOut()) return void (detailEl.innerHTML = `${back}${closedDoor()}`);
    if (detail.error) return void (detailEl.innerHTML = `${back}<div class="x-empty"><p class="error">${esc(detail.error)}</p><button type="button" data-reload-item>Réessayer</button></div>`);
    const d = detail, t = currentTab();
    const first = section.pages ? t : section.tabs?.[0];
    const isFirst = d.alone || !section.tabs || t === first;
    const body = isFirst ? d : tabView;
    const acts = d.do ?? [];
    const sheet = section.sheet && !d.archived && !d.alone ? `<button type="button" data-sheet>${icon(section.sheet === "agent" ? "user" : "panel-left")}<span>${{ issue: "Fiche du ticket", schedule: "Fiche rapide" }[section.sheet] ?? "Fiche complète"}</span></button>` : "";
    const toBoard = !d.alone && { projets: onBoard, vues: onBoardView }[section.id] ? `<button type="button" data-board>${icon("square-kanban")}<span>Voir en tableau</span></button>` : "";
    detailEl.innerHTML = `${back}
      <header class="x-dhead">
        <div class="x-title">${d.face ? face(agentOf(d.face), "big") : swatch(d.color)}<h2>${d.key ? `<span class="x-key">${esc(d.key)}</span> ` : ""}${esc(d.title)}</h2>${d.badge ? val(d.badge) : ""}</div>
        <div class="x-actions">${acts.slice(0, 3).map((x) => button(x, { owner: d })).join("")}${menu(acts.slice(3), "Autres actions", `<span>Autres actions</span>${icon("chevron-down")}`, d)}${toBoard}${sheet}<button type="button" class="icon-btn" data-reload-item title="Actualiser" aria-label="Actualiser cette fiche">${icon("refresh-cw")}</button></div>
        ${lockLine()}
      </header>
      ${(section.tabs?.length ?? 0) > 1 && !d.alone ? `<div class="tabs x-tabs" role="tablist" aria-label="${esc(d.title)}">${section.tabs.map((x) => `<button type="button" role="tab" data-xtab="${x.id}" data-tip="tab:${x.id}" aria-selected="${x === t}" tabindex="${x === t ? 0 : -1}"${x.sheet ? ' title="S’ouvre dans la fiche rapide"' : ""}>${esc(x.label)}${x.sheet ? icon("panel-left") : ""}</button>`).join("")}</div>` : ""}
      <div class="x-body" ${section.tabs ? 'role="tabpanel"' : ""}>${
        !body ? `<div class="x-wait" role="status"><span class="sr">Chargement…</span>${"<i></i>".repeat(3)}</div>`
        : body.error ? `<div class="x-empty"><p class="error">${esc(body.error)}</p><button type="button" data-reload-item>Réessayer</button></div>`
        : `${!isFirst && body.do?.length ? `<div class="x-actions">${body.do.map((x) => button(x, { small: true, owner: { name: d.name, values: body.values } })).join("")}</div>` : ""}${body.blocks.map(blockHtml).join("")}${body.next ? `<button type="button" data-next>${esc(body.more ?? "Afficher la suite")}</button>` : ""}`}
      </div>`;
  }
  /** Sans droit de lecture, montre quand même ce que la rubrique permet. */
  function previewActions() {
    const names = Object.keys(catalog.actions).filter((k) => !actionOf(k).hidden && FAMILIES[section.id]?.includes(k.split("-")[0]));
    return `<div class="x-block"><h3>Ce que tu pourras faire ici</h3><div class="x-actions">${names.map((a) => button({ action: a, label: fullLabel(a, actionOf(a).label) }, { small: true })).join("") || "Consulter, sans rien changer."}</div></div>`;
  }

  async function loadItem() {
    if (!catalog.canRead) return renderDetail();
    if (paper(section) || (!itemId && !section.pages)) return renderDetail();
    if (!section.tabs && !section.pages) return list ? showInline() : renderDetail();
    if (itemId && inlineOf()) return showInline();
    const mine = ++loadItem.n, want = `${section.id}/${itemId ?? tab}`;
    const first = section.pages ? currentTab() : section.tabs[0];
    // « stale » : le même élément se relit, et l'ancien texte reste affiché en attendant.
    const again = loadItem.stale;
    if (loadItem.of !== want || detail?.error) detail = null;
    if (loadItem.of !== want || loadItem.tab !== tab || tabView?.error) tabView = null;
    loadItem.of = want;
    loadItem.tab = tab;
    if (section.pages && (again || !detail)) askedAt = Date.now();
    renderDetail();
    const read = async (name, params) => {
      try {
        return await get(name, params);
      } catch (e) {
        return { error: e.message };
      }
    };
    const t = currentTab();
    const params = itemId ? { id: itemId } : loadItem.fresh && t?.fresh ? { fresh: 1 } : {};
    loadItem.fresh = false;
    await Promise.all([
      detail && !again ? null : read(first.read, params).then((v) => {
        if (mine !== loadItem.n) return;
        detail = v;
        if (section.pages) (readAt = askedAt = v.error ? 0 : Date.now()), tellAge();
        renderDetail();
        announce();
      }),
      t === first || (tabView && !again) ? null : read(t.read, params).then((v) => mine === loadItem.n && ((tabView = v), detail && renderDetail())),
    ]);
    if (mine === loadItem.n) loadItem.stale = false;
  }
  loadItem.n = 0;
  async function loadNext(b) {
    b.disabled = true;
    const isFirst = currentTab() === section.tabs[0];
    const cur = isFirst ? detail : tabView, mine = loadItem.n;
    try {
      const more = await get(currentTab().read, { id: itemId, ...cur.next });
      if (mine !== loadItem.n) return; // une autre fiche, ou la même relue, a pris la place
      const last = cur.blocks.at(-1), n = last.items.length;
      if (more.whole) isFirst ? (detail = more) : (tabView = more);
      else last.items.push(...more.blocks.at(-1).items), (cur.next = more.next);
      renderDetail();
      const row = detailEl.querySelectorAll(".x-body > .x-block:last-of-type .x-items > li")[n], to = more.whole ? detailEl.querySelector("[data-next]") : row?.querySelector("button") ?? row;
      if (to === row && row) row.tabIndex = -1;
      if (document.activeElement === document.body) to?.focus({ preventScroll: true });
    } catch (e) {
      toast(e.message, false);
      b.disabled = false;
      b.focus();
    }
  }

  // ---------- navigation ----------

  /** Adresse de l'endroit affiché ; l'onglet ne compte que si l'élément reste le même. */
  const here = (id = itemId) => (!section ? "" : section.pages ? path(section.id, tab) : path(section.id, id, id && id === itemId ? tab : null));

  function go(place, { focus = false } = {}) {
    const [sid, id = null, tid = null] = String(place ?? "").split("/").map((x) => decodeURIComponent(x));
    const s = sectionOf(sid) ?? section ?? catalog.sections[0];
    const changed = s !== section;
    section = s;
    onSection(s.id);
    if (s.pages) {
      itemId = null;
      tab = s.pages.find((p) => p.id === id)?.id ?? s.pages[0].id;
    } else {
      itemId = id;
      if (!id) announce.of = null;
      tab = s.tabs?.find((t) => t.id === tid && t.read)?.id ?? s.tabs?.[0].id ?? null;
    }
    setPlace(path(s.id, s.pages ? tab : itemId, !s.pages && tab !== s.tabs?.[0].id ? tab : null));
    if (changed) {
      shown = [];
      list = null;
      readAt = 0;
      run++; // la liste de l'ancienne rubrique peut encore arriver
      loadItem.of = null; // sa fiche se relit si l'on revient : elle a pu changer
      el.classList.toggle("no-list", paper(s));
      if (s.pages) renderPages();
      else if (!paper(s)) renderListHead(), loadList();
      else listEl.innerHTML = "";
    } else if (s.pages) renderPages();
    else renderRows();
    const ready = loadItem();
    if (focus) (itemId ? detailEl : listEl).querySelector("h2")?.scrollIntoView({ block: "nearest" });
    return ready;
  }
  /** Le bouton employé a été redessiné : sans ceci, le clavier repartirait du haut de la page. */
  function focusTitle() {
    const at = document.activeElement;
    if (dlg.open || (at && at !== document.body) || !el.offsetParent) return;
    const h = (itemId || section.pages ? detailEl : listEl).querySelector("h2");
    if (!h) return;
    h.tabIndex = -1;
    h.focus({ preventScroll: true });
  }
  const renderPages = () => keepFocus(listEl, drawPages);
  function drawPages() {
    renderListHead();
    listEl.querySelector(".x-rows").innerHTML = `<ul>${section.pages.map((p) => `<li><button type="button" class="x-row" data-page="${p.id}" data-tip="${p.id === "mcp" ? "mcppartages" : `tab:${p.id}`}"${p.id === tab ? ' aria-current="true"' : ""}>${icon(p.icon)}<span class="x-main"><span class="x-name">${esc(p.label)}</span></span></button></li>`).join("")}</ul>`;
  }

  // ---------- formulaires ----------

  const optional = (f, editing) => (f.required || editing ? "" : ' <small class="muted">facultatif</small>');
  const lines = (f) => f.lines || (f.list && f.type === "line"); // une valeur par ligne
  /** Un texte collé trop long se dit : une limite posée sur la case couperait la fin sans rien dire. */
  function fits(name, v, max) {
    if (typeof v === "string" && max && v.length > max) throw new Error(`${name} : ${max.toLocaleString(LOCALE)} caractères au maximum, et ce texte en compte ${v.length.toLocaleString(LOCALE)}.`);
  }
  /** Le choix vide n'est proposé que s'il veut dire quelque chose : rien n'est choisi, ou le champ peut être vidé. */
  const noBlank = (f, value, editing) => !isBlank(value) && (f.required || (editing && !f.clearable));
  const blankOf = (f, editing) => (f.required ? "Choisir…" : f.empty ?? (editing && f.clearable ? "Aucun" : editing ? "Non réglé" : "Ne rien préciser"));
  function fieldHtml(f, value, editing) {
    const name = `name="${f.name}"`, req = f.required ? " required" : "", ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
    const label = `<span>${esc(f.label)}${optional(f, editing)}</span>`;
    if (f.by) return `<div class="x-by" data-by="${f.by}">${label}<input type="text" ${name} aria-label="${esc(f.label)}" value="${esc(value ?? "")}" /></div>`;
    if (f.type === "upload") return `<div class="x-files" data-files="${f.name}"><button type="button" class="x-small" data-join>${icon("paperclip")}<span>Joindre une image ou un fichier</span></button> <small class="muted">ou colle-la dans le texte</small><div class="tk-tray" hidden></div></div>`;
    if (f.type === "bool") return `<label class="x-check"><input type="checkbox" ${name}${value ? " checked" : ""} /> ${esc(f.label)}</label>`;
    if (f.cols) return `<fieldset class="x-lines" data-rows="${f.name}"><legend>${esc(f.label)}${optional(f, editing)}</legend><ol>${(value ?? []).map((row, k) => lineHtml(f, row, k)).join("")}</ol><button type="button" class="x-small" data-add="${f.name}">${icon("plus")}<span>${esc(f.add ?? "Ajouter")}</span></button></fieldset>`;
    if (lines(f)) return `<label>${label}<textarea ${name}${req}${ph} rows="${f.rows ?? 3}" spellcheck="false" class="x-code">${esc((value ?? []).join("\n"))}</textarea></label>`;
    if (f.list) {
      const on = value ?? [];
      return `<fieldset data-list="${f.name}"><legend>${esc(f.label)}${optional(f, editing)}</legend><div class="x-checks"${f.ref ? ` data-ref="${f.ref}" data-value="${esc(JSON.stringify(on))}"` : ""}>${[...(f.options ? on.filter((v) => !f.options.some(([k]) => k === v)).map((v) => checkHtml(f.name, v, v, true)) : []), ...(f.options ?? []).map(([k, l]) => checkHtml(f.name, k, l, on.includes(k)))].join("") || '<span class="muted">Chargement…</span>'}</div></fieldset>`;
    }
    const none = noBlank(f, value, editing) ? "" : esc(blankOf(f, editing));
    if (f.ref) return `<label>${label}<select ${name}${req} data-ref="${f.ref}" data-value="${esc(value ?? "")}" data-empty="${none}"><option value="">Chargement…</option></select>${f.alone ? `<small class="muted x-alone" data-alone="${f.name}" role="status">${esc(f.alone)}</small>` : ""}</label>`;
    if (f.options) return `<label>${label}<select ${name}${req}>${none && `<option value="">${none}</option>`}${isBlank(value) || f.options.some(([k]) => k === value) ? "" : `<option value="${esc(value)}" selected>Valeur actuelle</option>`}${f.options.map(([k, l]) => `<option value="${esc(k)}"${k === value ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    if (f.type === "long" || f.code) return `<label>${label}<textarea ${name}${req}${ph} rows="${f.rows ?? 5}"${f.code ? ' class="x-code" spellcheck="false"' : ""}>${esc(value ?? "")}</textarea></label>`;
    if (f.type === "moment") return `<label>${label}<input type="datetime-local" ${name}${req} value="${esc(toWall(value))}" data-at="${esc(value ?? "")}" /></label>`;
    const type = { day: "date", int: "number", color: "color", email: "email" }[f.type] ?? "text";
    return `<label>${label}<input type="${type}" ${name}${req}${ph} value="${esc(value ?? (type === "color" ? "#59625d" : ""))}"${type === "number" ? ` min="${f.min ?? 0}" max="${f.max ?? ""}"` : ""} /></label>`;
  }
  const checkHtml = (name, k, l, on = false) => `<label class="x-check"><input type="checkbox" data-item-of="${name}" value="${esc(k)}"${on ? " checked" : ""} /> ${esc(l)}</label>`;
  /** Une ligne à plusieurs cases : une étape de flux, une propriété et sa valeur… */
  function lineHtml(f, row = {}, k = 0) {
    const kept = Object.fromEntries((f.keep ?? []).filter((x) => row[x] !== undefined).map((x) => [x, row[x]]));
    const cell = (c) => {
      const v = row[c.name];
      if (c.bool) return `<label class="x-check" data-cell="${c.name}"><input type="checkbox" data-col="${c.name}"${v ? " checked" : ""} /> ${esc(c.label)}</label>`;
      if (c.ref) return `<label data-cell="${c.name}"><span>${esc(c.label)}</span><select data-col="${c.name}" data-ref="${c.ref}" data-value="${esc(v ?? "")}" data-empty="${esc(c.empty ?? "Choisir…")}"><option value="">Chargement…</option></select></label>`;
      if (c.by) return `<div class="x-by" data-by="${c.by}" data-cell="${c.name}"><span>${esc(c.label)}</span><input type="text" data-col="${c.name}" aria-label="${esc(c.label)}" value="${esc(v ?? "")}" /></div>`;
      const attrs = `data-col="${c.name}"${c.placeholder ? ` placeholder="${esc(c.placeholder)}"` : ""}`;
      return `<label data-cell="${c.name}"${c.long ? ' class="wide"' : ""}><span>${esc(c.label)}</span>${c.long ? `<textarea ${attrs} rows="3">${esc(v ?? "")}</textarea>` : `<input type="text" ${attrs} value="${esc(v ?? "")}" />`}</label>`;
    };
    const tool = (what, name, text) => `<button type="button" class="icon-btn" data-line="${what}" title="${text}" aria-label="${text}">${icon(name)}</button>`;
    return `<li class="${row.route ? "routed" : ""}" data-keep="${esc(JSON.stringify(kept))}"><div class="x-cells">${f.cols.map(cell).join("")}</div><div class="x-tools">${f.ordered ? tool("up", "arrow-up", "Monter") + tool("down", "arrow-down", "Descendre") : ""}${tool("remove", "x", "Retirer cette ligne")}</div></li>`;
  }

  /** Remplit les listes de choix d'un formulaire. La valeur en place reste proposée même si elle a été archivée. */
  function fillRefs(root) {
    for (const x of root.querySelectorAll("[data-ref]:not([data-asked])")) {
      x.dataset.asked = "";
      choices(x.dataset.ref).then((all) => {
        if (x.tagName === "SELECT") {
          const now = x.dataset.value;
          const lost = now && !all.some((o) => o.value === now) ? `<option value="${esc(now)}" selected>Valeur actuelle</option>` : "";
          // « Personne » dit déjà « aucun » : pas de second choix vide à côté.
          const none = x.dataset.empty && !all.some((o) => o.value === "none") ? `<option value="">${esc(x.dataset.empty)}</option>` : "";
          x.innerHTML = none + lost + optionList(all, now);
        } else {
          const on = JSON.parse(x.dataset.value), name = x.parentElement.dataset.list;
          x.innerHTML = [...on.filter((v) => !all.some((o) => o.value === v)).map((v) => checkHtml(name, v, "Valeur actuelle", true)), ...all.map((o) => checkHtml(name, o.value, o.group ? `${o.label} (${o.group.toLowerCase()})` : o.label, on.includes(o.value)))].join("") || '<span class="muted">Rien à choisir.</span>';
        }
        x.dataset.ready = "";
      }).catch((e) => (x.innerHTML = x.tagName === "SELECT" ? `<option value="">${esc(e.message)}</option>` : `<span class="error">${esc(e.message)}</span>`));
    }
  }
  /**
   * La valeur d'une propriété se remplit avec une commande de son type : liste, date, cases, personnes. La case de
   * texte reste dessous et garde ce qui part vers Multica : l'identifiant d'un choix, jamais son nom, car un réveil
   * compare avec ce que Multica a gardé. Plusieurs valeurs : à la suite pour remplir, en JSON pour un réveil.
   */
  async function dress(box, id) {
    const input = box.querySelector("input[name], [data-col]"), name = input.getAttribute("aria-label"), mine = (dress.n = (dress.n ?? 0) + 1);
    box.dataset.turn = mine;
    const def = id && (await choices("properties").catch(() => [])).find((o) => o.value === id), kind = def?.type ?? "text";
    const people = /actor$/.test(kind) ? (await choices("members").catch(() => [])).map((m) => ({ id: `member:${m.value}`, name: m.label, value: `member:${m.value}` })) : null;
    if (box.dataset.turn !== String(mine) || !box.isConnected) return;
    box.querySelector("[data-dress]")?.remove();
    const all = people ?? def?.options.map((o) => ({ ...o, value: o.id ?? o.name })) ?? [], known = (v) => all.find((o) => o.value === v || o.name === v);
    const was = input.value, list = kind.startsWith("multi_") ? (was.startsWith("[") ? parsed(was) : was.split(",").map((x) => x.trim()).filter(Boolean)) : [was];
    const select = (opts) => `<select data-dress aria-label="${esc(name)}"><option value="">Choisir…</option>${was && !opts.some((o) => o.value === (known(was)?.value ?? was)) ? `<option value="${esc(was)}" selected>Valeur actuelle</option>` : ""}${opts.map((o) => `<option value="${esc(o.value)}"${o.value === (known(was)?.value ?? was) ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select>`;
    const html = kind === "select" || kind === "actor" ? select(all)
      : kind === "checkbox" ? select([{ value: "true", name: "Oui" }, { value: "false", name: "Non" }])
      : kind === "date" ? `<input type="date" data-dress aria-label="${esc(name)}" value="${esc(was.slice(0, 10))}" />`
      : kind === "number" ? `<input type="text" inputmode="decimal" data-dress aria-label="${esc(name)}" placeholder="12 ou 3,5" value="${esc(was.replace(".", ","))}" />`
      : kind === "multi_select" || kind === "multi_actor" ? `<div class="x-checks" data-dress role="group" aria-label="${esc(name)}">${[...list.filter((v) => !known(v)).map((v) => ({ value: v, name: "Valeur actuelle" })), ...all].map((o) => `<label class="x-check"><input type="checkbox" value="${esc(o.value)}"${list.some((v) => (known(v)?.value ?? v) === o.value) ? " checked" : ""} /> ${esc(o.name)}</label>`).join("") || '<span class="muted">Rien à choisir.</span>'}</div>`
      : kind.startsWith("multi_") ? `<textarea data-dress rows="3" aria-label="${esc(name)}" placeholder="Une valeur par ligne">${esc(list.join("\n"))}</textarea>` : "";
    input.hidden = Boolean(html);
    input.placeholder = kind === "url" ? "https://…" : "";
    box.insertAdjacentHTML("beforeend", html);
    const tool = box.querySelector("[data-dress]");
    const several = (all) => (!all.length ? "" : (tool.matches("textarea") || box.dataset.by === "untilProperty") ? JSON.stringify(all) : all.join(","));
    tool?.addEventListener("input", () => (input.value = tool.matches("div") ? several([...tool.querySelectorAll(":checked")].map((x) => x.value)) : tool.matches("textarea") ? several(tool.value.split("\n").map((x) => x.trim()).filter(Boolean)) : kind === "number" ? tool.value.trim().replace(",", ".") : tool.value));
  }
  const parsed = (text) => {
    try {
      return [JSON.parse(text)].flat().map(String);
    } catch {
      return [text];
    }
  };
  const chosen = (x) => (x.dataset.ref && !("ready" in x.dataset) ? x.dataset.value : x.value); // liste pas encore arrivée
  function readField(form, f) {
    if (f.type === "upload") return undefined; // voir « trays »
    if (f.cols) {
      return [...form.querySelectorAll(`[data-rows="${f.name}"] > ol > li`)].map((li) => {
        const row = JSON.parse(li.dataset.keep);
        for (const c of f.cols) {
          const x = li.querySelector(`[data-col="${c.name}"]`), v = c.bool ? x.checked : chosen(x);
          if (v !== "" && v !== false) row[c.name] = v;
        }
        if (row.route) delete row.next, delete row.back;
        return row;
      });
    }
    if (f.list && !lines(f)) {
      const box = form.querySelector(`[data-list="${f.name}"] > .x-checks`);
      return box.dataset.ref && !("ready" in box.dataset) ? JSON.parse(box.dataset.value) : [...box.querySelectorAll("input:checked")].map((x) => x.value);
    }
    const x = form.elements[f.name];
    if (f.type === "bool") return x.checked;
    if (f.type === "moment") return x.value && x.value === toWall(x.dataset.at) ? x.dataset.at : fromWall(x.value); // pas touché : l'instant exact, secondes comprises
    return lines(f) ? x.value.split("\n").map((l) => l.trim()).filter(Boolean) : chosen(x);
  }
  const isBlank = (v) => v === false || v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
  /** Des cases cochées n'ont pas d'ordre ; des lignes, si. */
  const sameValue = (f, a, b) => (isBlank(a) && isBlank(b)) || JSON.stringify(f.list && !lines(f) ? [...a].sort() : a) === JSON.stringify(f.list && !lines(f) ? [...b].sort() : b);

  // Le formulaire ouvert a-t-il une saisie à perdre ?
  let unsaved = () => false;
  let sending = null; // le formulaire parti : sa fenêtre attend la réponse
  /** Question posée dans le formulaire, à la place de ses boutons. */
  function ask(text, yes, no) {
    const form = dlg.querySelector("form"), footer = form.querySelector("footer");
    form.querySelector("[data-ask]")?.remove();
    footer.hidden = true;
    footer.insertAdjacentHTML("beforebegin", `<div class="x-ask" data-ask role="alertdialog" aria-label="${esc(text)}"><p>${icon("circle-alert")}<span>${esc(text)}</span></p><div><button type="button" data-no>${esc(no)}</button><button type="button" class="danger" data-yes>${esc(yes)}</button></div></div>`);
    const box = form.querySelector("[data-ask]"), before = document.activeElement, rest = [...form.children].filter((x) => x !== box);
    for (const x of rest) x.inert = true; // la réponse porte sur ce qui est écrit : on ne le change pas entre-temps
    box.scrollIntoView({ block: "nearest" });
    box.querySelector("[data-no]").focus();
    return new Promise((done) => box.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      box.remove();
      footer.hidden = false;
      for (const x of rest) x.inert = false;
      if ("no" in b.dataset && before?.isConnected) before.focus();
      done("yes" in b.dataset);
    }));
  }
  async function leave() {
    if (sending?.isConnected) {
      const box = dlg.querySelector("footer > [role=alert]");
      box.className = "muted", box.hidden = false; // un message ordinaire passerait sous la fenêtre
      return void (box.textContent = "Envoi en cours : la fenêtre se fermera toute seule.");
    }
    if (dlg.querySelector("[data-ask]")) return dlg.querySelector("[data-ask] [data-no]").click(); // déjà demandé : on continue la saisie
    if (!unsaved() || await ask("Fermer sans enregistrer ? Ce que tu as saisi sera perdu.", "Fermer", "Continuer la saisie")) dlg.close();
  }

  /** Des modèles en tête d'un formulaire vide : ils le remplissent, on relit, puis on enregistre. */
  function models(form, fields, action, { list: all, bindChips, chipsHtml, stepsOf }) {
    const flow = action === "workflow-create";
    form.querySelector("header").insertAdjacentHTML("afterend", chipsHtml(all, icon, esc));
    let asked = 0;
    /** Les étapes : celles que la personne a posées restent ; sinon le modèle les remplace. */
    async function steps(m) {
      const f = fields.find((x) => x.name === "steps"), ol = form.querySelector('[data-rows="steps"] > ol'), mine = ++asked;
      form.querySelector(".tpl-miss")?.remove();
      if (ol.children.length && ol.dataset.by !== "tpl") return toast("Tes étapes sont gardées : retire-les pour prendre celles du modèle.", false);
      let got;
      try {
        got = stepsOf(m, await choices("statuses"));
      } catch (e) {
        return toast(e.message, false);
      }
      if (mine !== asked || !form.isConnected) return;
      // Les étapes possibles se voient tout de suite : on sait ce qui serait créé en l'état.
      ol.innerHTML = got.steps.map((row, k) => lineHtml(f, row, k)).join("");
      ol.dataset.by = "tpl";
      fillRefs(ol);
      if (!got.missing.length) return;
      const names = got.missing.map((s) => `« ${s.name} »`), many = names.length > 1;
      form.querySelector(".tpl").insertAdjacentHTML("afterend", `<div class="tpl-miss" role="status"><p>${icon("circle-alert")}<span>Il manque ${many ? `${names.length} statuts` : "un statut"} pour ce modèle : ${esc(names.join(", "))}.<small>${many ? "Ils serviront" : "Il servira"} à tous les tickets de ton espace de travail.</small></span></p><button type="button">${icon("plus")}<span>${many ? "Créer ces statuts" : "Créer ce statut"}</span></button></div>`);
      form.querySelector(".tpl-miss button").addEventListener("click", async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        try {
          for (const s of got.missing) await api("/api/catalog/do/status-create", { params: { name: s.name, category: s.category, color: s.category === "started" ? "#2f7d50" : "#8b948f" } });
        } catch (err) {
          toast(err.message, false, { ms: 6000 });
        }
        options.clear(), onChanged(); // une partie a pu être créée : on relit, et il ne reste que ce qui manque
        steps(m);
      });
    }
    bindChips(form, all, (m) => (flow ? (steps(m), { name: m.label, description: m.about }) : { name: m.label, prompt: m.text, description: m.about }));
    form.addEventListener("click", (e) => e.target.closest("[data-add], [data-line]") && delete form.querySelector('[data-rows="steps"] > ol')?.dataset.by);
    form.addEventListener("change", (e) => e.target.closest('[data-rows="steps"]') && delete form.querySelector('[data-rows="steps"] > ol').dataset.by);
  }

  // Les actions sans formulaire déjà parties : un deuxième clic ne les renvoie pas.
  const flying = new Set();
  async function fire(d, a, params, from) {
    const key = JSON.stringify([d.action, params]), marks = [from, from?.closest("details.x-menu")?.querySelector("summary")].filter(Boolean);
    if (flying.has(key)) return;
    flying.add(key);
    for (const x of marks) x.setAttribute("aria-busy", "true");
    try {
      return await send(d, a, params);
    } finally {
      flying.delete(key);
      for (const x of marks) x.removeAttribute("aria-busy");
    }
  }

  function openAction(d, from = null) {
    if (!catalog.canAct) return;
    if (d.action === "new-schedule") return onNewSchedule();
    const a = actionOf(d.action);
    if (!a) return;
    const fixed = Object.fromEntries(a.fields.filter((f) => f.fixed && d.with?.[f.name] !== undefined).map((f) => [f.name, d.with[f.name]]));
    // `unless` : inutile quand ce réglage est déjà donné (les filtres d'une vue enregistrée depuis le tableau).
    const open = a.fields.filter((f) => !f.fixed && !(f.unless && fixed[f.unless] !== undefined));
    const plain = (f, v) => (typeof v !== "string" ? v : f.ref === "assignees" ? v.replace(/^(agent|squad|member):/, "") : v.replace(/\r\n?/g, "\n")); // comme le fera le champ de texte
    const locked = d.owner?.locked ?? {}; // champ → raison
    const start = Object.fromEntries(open.map((f) => [f.name, plain(f, d.with?.[f.name] ?? (d.blank ? undefined : d.owner?.values?.[f.name]) ?? (a.diff ? undefined : f.value))]));
    const kept = DRAFTS[d.action] ?? [];
    for (const f of kept) start[f] ||= draftOf(draftKeyOf(d, f));
    // Rien à remplir ni à confirmer : on agit tout de suite.
    if (!open.length && !a.confirm) return fire(d, a, fixed, from);
    const count = fixed[a.phraseOf]?.length;
    const target = a.phrase ? a.phrase[count > 1 ? 1 : 0].replace("{n}", count) : (d.owner?.name ?? (d.onDone ? undefined : detail?.name));
    const label = d.label ?? a.label;
    const verb = a.verb ?? (a.diff ? "Enregistrer" : /^Nouve/.test(label) ? "Créer" : label);
    const title = a.verb && d.label ? `${a.label} : ${label[0].toLowerCase()}${label.slice(1)}` : fullLabel(d.action, label);
    const draw = (f) => {
      const html = locked[f.name] ? `<p class="muted small x-shut">${icon("lock")} ${esc(f.label)} : ${esc(locked[f.name])}</p>` : fieldHtml(f, start[f.name], a.diff);
      return f.only ? `<div class="x-when" data-when="${f.name}">${html}</div>` : html;
    };
    const extra = open.filter((f) => f.more);
    const showExtra = !a.diff && extra.some((f) => !isBlank(start[f.name]) && start[f.name] !== f.value);
    dlg.classList.toggle("large", open.some((f) => f.cols?.some((c) => c.long) || f.rows > 10));
    dlg.innerHTML = `<form method="dialog">
      <header><h2>${esc(title)}</h2>${ASK}<button type="button" class="close" data-close aria-label="Fermer">${icon("x")}</button></header>
      ${a.hint ? `<p class="muted">${esc(a.hint)}</p>` : ""}
      ${d.action === "issue-create" && noAgent(getData()) ? firstAgent(getData()) : ""}
      ${open.filter((f) => !f.more).map(draw).join("")}
      ${extra.length ? `<details class="x-extra"${showExtra ? " open" : ""}><summary>${icon("sliders-horizontal")}<span>Plus d’options</span>${icon("chevron-down")}</summary><div>${extra.map(draw).join("")}</div></details>` : ""}
      ${a.confirm ? `<p class="x-confirm${a.tone === "danger" ? " bad" : ""}">${icon(a.tone === "danger" ? "triangle-alert" : "circle-alert")}<span>${esc(a.confirm)}</span></p>` : ""}
      ${a.typed ? `<label><span>Pour confirmer, recopie ${esc(a.typed)}${isCut(target) ? " (son début suffit)" : ""} : <b>${esc(toCopy(target))}</b></span><input type="text" data-typed autocomplete="off" spellcheck="false" /><small class="muted x-alone" role="status" data-unlike hidden>Ce n’est pas encore le même texte.</small></label>` : ""}
      <footer><p class="error" hidden role="alert"></p><button type="button" data-close>Annuler</button><button type="submit" class="${a.tone === "danger" ? "danger" : "primary"}"${a.typed ? " disabled" : ""}>${icon(a.icon)}<span> ${esc(verb)}</span></button></footer></form>`;
    const form = dlg.querySelector("form"), submit = form.querySelector("[type=submit]"), typed = form.querySelector("[data-typed]");
    if (d.action === "quick-create" || d.action === "workflow-create") Promise.all([import("./templates.js"), import("./packs.js")]).then(([t, p]) => form.isConnected && models(form, open, d.action, { ...t, list: p.models(d.action === "quick-create" ? "quick" : "flow") }), () => {});
    typed?.addEventListener("input", () => {
      submit.disabled = !sameName(typed.value, target);
      form.querySelector("[data-unlike]").hidden = !submit.disabled || !typed.value.trim();
    });
    fillRefs(form);
    // Fichiers joints : gardés dans la page, envoyés au bureau seulement quand le formulaire part.
    const trays = [...form.querySelectorAll("[data-files]")].map((box) => {
      const tray = createTray({ tray: box.querySelector(".tk-tray"), field: form.querySelector("textarea"), drop: form, toast });
      box.querySelector("[data-join]").addEventListener("click", tray.choose);
      return [box.dataset.files, tray];
    });
    const live = open.filter((f) => !locked[f.name]);
    const current = (f) => readField(form, f);
    const initial = Object.fromEntries(live.map((f) => [f.name, current(f)]));

    /** Montre les champs qui vont avec les choix faits ; rend ceux qui comptent. */
    const settle = () => {
      const now = { ...fixed }, on = [];
      for (const f of live) {
        const ok = !f.only || f.only.in.includes(isBlank(now[f.only.field]) && now[f.only.field] !== false ? null : now[f.only.field]);
        const box = f.only && form.querySelector(`[data-when="${f.name}"]`);
        if (box && box.hidden === ok) {
          box.hidden = !ok;
          for (const x of box.querySelectorAll("input, select, textarea")) x.disabled = !ok;
        }
        if (ok) on.push(f), (now[f.name] = current(f));
        if (f.alone) form.querySelector(`[data-alone="${f.name}"]`).hidden = !isBlank(now[f.name]);
      }
      return { now, on };
    };
    settle();
    // La case d'une valeur suit la propriété choisie, dans le formulaire ou sur sa ligne.
    for (const f of live.filter((x) => x.by && start[x.by])) dress(form.querySelector(`[data-by="${f.by}"]`), start[f.by]);
    form.addEventListener("change", (e) => {
      const key = e.target.tagName === "SELECT" && (e.target.dataset.col ?? e.target.name), box = key && (e.target.closest("li") ?? form).querySelector(`[data-by="${key}"]`);
      if (box) (box.querySelector("input[name], [data-col]").value = ""), dress(box, e.target.value);
      if (e.target.dataset.col === "route") e.target.closest("li").classList.toggle("routed", e.target.checked);
      settle();
    });
    // Un champ obligatoire rangé sous « Plus d'options » doit pouvoir se montrer.
    form.addEventListener("invalid", (e) => e.target.closest("details")?.setAttribute("open", ""), true);
    form.addEventListener("click", (e) => {
      const add = e.target.closest("[data-add]"), tool = e.target.closest("[data-line]");
      if (add) {
        const f = live.find((x) => x.name === add.dataset.add), ol = add.previousElementSibling;
        if (ol.children.length >= f.rows) return toast(`${f.rows} lignes au maximum.`, false);
        ol.insertAdjacentHTML("beforeend", lineHtml(f, {}, ol.children.length));
        fillRefs(ol);
        ol.lastElementChild.querySelector("input, select, textarea")?.focus();
      } else if (tool) {
        const li = tool.closest("li"), ol = li.parentElement;
        if (tool.dataset.line === "remove") {
          li.remove();
          ol.nextElementSibling.focus();
        } else {
          const up = tool.dataset.line === "up", other = up ? li.previousElementSibling : li.nextElementSibling;
          if (other) up ? other.before(li) : other.after(li);
          tool.focus();
        }
      }
    });

    const read = () => {
      const params = { ...fixed };
      const { now, on } = settle();
      const moved = new Set(on.filter((f) => !sameValue(f, now[f.name], initial[f.name])).map((f) => f.name));
      for (const f of on) {
        const v = now[f.name];
        const changed = moved.has(f.name) || (a.diff && f.only && moved.has(f.only.field) && !isBlank(v));
        if (f.required && isBlank(v) && (!a.diff || changed || !f.only || moved.has(f.only.field))) throw new Error(`${f.label} : à remplir.`);
        if (a.diff ? !changed : isBlank(v) && !(f.clearable && moved.has(f.name))) continue;
        if (f.type === "text" || f.type === "long") fits(f.label, v, f.max ?? (f.type === "text" ? 200 : 100_000)); // comme le serveur
        if (f.cols) v.forEach((row, k) => f.cols.forEach((c) => fits(`${f.label}, ligne ${k + 1}, ${c.label}`, row[c.name], c.max)));
        if (a.diff && isBlank(v) && v !== false && !f.clearable) throw new Error(`${f.label} : ce champ ne peut pas être vidé.`);
        params[f.name] = v;
        // Le serveur doit connaître le choix dont ce champ dépend, même s'il n'a pas changé.
        if (f.only && params[f.only.field] === undefined && !isBlank(now[f.only.field])) params[f.only.field] = now[f.only.field];
      }
      if (a.diff && !on.some((f) => !f.aside && moved.has(f.name))) throw new Error("Rien n’a changé.");
      return params;
    };
    unsaved = () => {
      const { now, on } = settle();
      return trays.some(([, t]) => t.files.length) || on.some((f) => !kept.includes(f.name) && !sameValue(f, now[f.name], initial[f.name]));
    };
    /** L'envoi en cours se voit sur le bouton. */
    const wait = (on) => {
      if (on || sending === form) sending = on ? form : null;
      submit.disabled = on;
      submit.setAttribute("aria-busy", on);
      submit.lastChild.textContent = on ? " Envoi…" : ` ${verb}`;
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (submit.disabled || sending === form) return;
      const box = form.querySelector("footer > [role=alert]");
      wait(true);
      box.hidden = true;
      try {
        const params = read();
        for (const [name, t] of trays) if (t.files.length) params[name] = await uploadAll(t.files);
        let r = await send(d, a, params, { typedName: typed?.value, rethrow: true });
        // Le serveur a une question de plus (des choix qui vont disparaître).
        if (r?.ask) {
          wait(false);
          if (!await ask(r.ask, "Enregistrer quand même", "Revenir au formulaire")) return;
          wait(true);
          r = await send(d, a, params, { typedName: typed?.value, rethrow: true, sure: true }); // aucune action qui questionne ainsi ne joint de fichier
        }
        for (const f of kept) dropDraft(draftKeyOf(d, f));
        wait(false);
        if (form.isConnected) dlg.close();
      } catch (err) {
        wait(false);
        // Un navigateur peut fermer la fenêtre malgré tout (le bouton Retour d'un téléphone) : l'échec se dit quand même.
        if (!form.isConnected || !dlg.open) return void toast(err.message, false, { ms: 8000 });
        box.className = "error", box.hidden = false;
        box.textContent = err.message;
        submit.focus();
      }
    });
    form.addEventListener("input", (e) => kept.includes(e.target.name) && keepDraft(draftKeyOf(d, e.target.name), e.target.value));
    dlg.setAttribute("aria-label", title);
    dlg.showModal();
    (form.querySelector("label input:not([type=checkbox]):not(:disabled), textarea:not(:disabled), select:not(:disabled)") ?? submit).focus();
  }

  /** Un fichier préparé par le serveur (une équipe exportée) → téléchargement. */
  function saveFile({ name, type, data }) {
    const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type }));
    Object.assign(document.createElement("a"), { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  /** Une commande sur plusieurs tickets peut n'en changer qu'une partie : on le dit. */
  function tellBatch(a, r) {
    const left = r.skipped.length + (r.missing ?? 0);
    if (!left) return toast(a.done);
    const why = r.skipped.slice(0, 3).map((x) => `${x.identifier} (${x.reason})`).join(", ");
    toast(`${r.updated} sur ${r.updated + r.unchanged + left} : ${left > 1 ? `${left} tickets n’ont` : "un ticket n’a"} pas pu être traité${left > 1 ? "s" : ""}${why ? ` : ${why}` : ""}.`, false);
  }

  /** Un ticket créé depuis un autre écran n'y est pas forcément visible : on donne de quoi l'ouvrir, ou de quoi le faire avancer. */
  function tellTicket(d, params, r) {
    const name = r.key ?? "Ticket";
    if (!params.assignee && !r.taken) return toast(`${name} créé, mais personne ne s’en charge.`, true, { ms: 12_000, action: { label: "Choisir un agent", run: () => openAction({ action: "issue-assign", with: { id: r.id }, owner: {}, onDone: d.onDone }) } });
    toast(`${name} créé.`, true, d.onDone ? { action: { label: "Ouvrir", run: () => onIssue(r.id) } } : {});
  }

  async function send(d, a, params, { typedName, rethrow = false, sure = false } = {}) {
    let r;
    try {
      r = await api(`/api/catalog/do/${d.action}`, { params, confirmed: sure || Boolean(a.confirm), typedName });
    } catch (e) {
      if (rethrow) throw e;
      return void toast(e.message, false);
    }
    if (r.ask) return r;
    if (r.file) saveFile(r.file);
    if (a.batch) tellBatch(a, r);
    else if (d.action === "issue-create" && r.id) tellTicket(d, params, r);
    else toast(r.note ?? a.done ?? "C’est fait.", !r.note);
    options.clear();
    onChanged();
    // Action demandée par une autre vue : elle décide de la suite.
    if (d.onDone) {
      dirty = true;
      return void d.onDone(r);
    }
    if (a.typed || d.action === "repo-remove") itemId = null;
    const created = section.create?.includes(d.action) && r.id && section.tabs ? r.id : itemId;
    loadItem.stale = true;
    // Un message archivé ou mis de côté quitte la boîte : le suivant s'ouvre. Ailleurs, on revient à la liste.
    leaving = itemId ? { id: itemId, next: section.id === "reception" ? nextOf(localRows().map((x) => ({ key: x.id })), itemId) : null } : null;
    const place = here(created);
    const rows = section.pages ? null : loadList({ keep: created === itemId });
    Promise.allSettled([rows, go(place)]).then(() => ((leaving = null), focusTitle()));
  }

  /** Une lecture secondaire (une ancienne version, par exemple) s'ouvre par-dessus la fiche. */
  async function openRead(r) {
    dlg.innerHTML = `<div class="x-read"><header><h2>${esc(detail?.title ?? "")}</h2><button type="button" class="close" data-close aria-label="Fermer">${icon("x")}</button></header><div class="x-wait"><i></i><i></i><i></i></div></div>`;
    dlg.setAttribute("aria-label", detail?.title ?? "Détail");
    dlg.showModal();
    const box = dlg.querySelector(".x-read");
    try {
      const v = await get(r.read, r.with);
      box.querySelector(".x-wait").outerHTML = v.blocks.map(blockHtml).join("");
    } catch (e) {
      box.querySelector(".x-wait").outerHTML = `<p class="error">${esc(e.message)}</p>`;
    }
  }

  // ---------- événements ----------

  dlg.addEventListener("click", (e) => e.target.closest("[data-close]") && leave());
  closeOutside(dlg, () => leave());
  dlg.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    e.stopPropagation();
    leave();
  });
  dlg.addEventListener("cancel", (e) => {
    if (e.target !== dlg) return; // une liste de fichiers ou de dates qui se ferme
    e.preventDefault();
    leave();
  });
  dlg.addEventListener("close", () => (unsaved = () => false));
  document.addEventListener("click", (e) => {
    for (const m of document.querySelectorAll(".x-menu[open]")) if (!m.contains(e.target) || e.target.closest("[data-do], [data-read]")) m.open = false;
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const s = b.dataset;
    // Un ticket s'ouvre partout dans la même fiche ; sa page à onglets est derrière « Plus », « Toutes les actions ».
    if (s.item && section.sheet === "issue") return onIssue(s.item);
    if (s.item) return go(`${section.id}/${encodeURIComponent(s.item)}`, { focus: true });
    if (s.page) return go(`${section.id}/${s.page}`);
    const ticket = /^tickets\/([^/]+)$/.exec(s.go ?? "")?.[1]; // un onglet précis, lui, reste une page
    if (ticket) return onIssue(ticket);
    if (s.go) return go(s.go, { focus: true });
    if (s.do !== undefined) return openAction(shown[Number(s.do)], b);
    if (s.run !== undefined) return onRun(shown[Number(s.run)]);
    if (s.chat !== undefined) return onChat(shown[Number(s.chat)]);
    if (s.read !== undefined) return openRead(shown[Number(s.read)]);
    if (s.xtab) {
      const t = section.tabs.find((x) => x.id === s.xtab);
      if (t.sheet) return onIssue(itemId, t.sheet); // déjà fait par la fiche rapide du ticket
      return go(`${section.id}/${encodeURIComponent(itemId)}/${t.id}`);
    }
    if ("board" in s) return section.id === "vues" ? onBoardView(itemId) : onBoard(itemId);
    if ("sheet" in s) return section.sheet === "agent" ? onAgent(itemId) : section.sheet === "schedule" ? onSchedule(itemId) : onIssue(itemId);
    if ("show" in s) {
      const n = showing;
      showing += PAGE;
      renderRows();
      return focusRow(n);
    }
    if ("more" in s) {
      if (b.hasAttribute("aria-busy")) return;
      const n = list.rows.length;
      b.setAttribute("aria-busy", "true");
      showing = Infinity;
      return loadList({ more: true }).then(() => focusRow(n));
    }
    if ("next" in s) return loadNext(b);
    if ("reload" in s) {
      options.clear();
      fillFilters();
      if (!section.pages) return loadList({ keep: true });
      loadItem.stale = loadItem.fresh = true;
      return loadItem();
    }
    if ("reloadItem" in s) {
      if (inlineOf() || !(section.tabs || section.pages)) return loadList({ keep: true }); // sa fiche est dans la liste
      loadItem.stale = loadItem.fresh = true;
      return loadItem();
    }
    if ("clear" in s) {
      filters[section.id] = {};
      renderListHead();
      return loadList();
    }
    if ("back" in s) {
      const from = itemId;
      go(section.id);
      listEl.querySelector(`[data-item="${CSS.escape(from ?? "")}"]`)?.focus();
      if (section.pages) el.classList.remove("open");
      return;
    }
    if ("xLogin" in s) return login();
  });
  let typing = null;
  listEl.addEventListener("input", (e) => {
    if (!e.target.matches("[data-q]")) return;
    (filters[section.id] ??= {}).q = e.target.value;
    clearTimeout(typing);
    if (section.search) typing = setTimeout(() => loadList(), 400);
    else renderRows();
  });
  listEl.addEventListener("change", (e) => {
    const f = e.target.closest("[data-filter]");
    if (!f) return;
    (filters[section.id] ??= {})[f.dataset.filter] = f.value;
    countFilters();
    loadList();
  });
  // Au clavier : flèches dans les listes et les onglets.
  el.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const from = e.target.closest?.(e.key === "ArrowDown" || e.key === "ArrowUp" ? ".x-row" : "[data-xtab]");
    if (e.key === "Escape" && el.querySelector(".x-menu[open]")) {
      const m = el.querySelector(".x-menu[open]");
      m.open = false;
      m.querySelector("summary").focus();
      return e.stopPropagation();
    }
    if (!step || !from) return;
    const group = [...(from.matches("[data-xtab]") ? from.parentElement : from.closest(".x-rows")).querySelectorAll(from.matches("[data-xtab]") ? "[data-xtab]" : ".x-row")];
    group[(group.indexOf(from) + step + group.length) % group.length].focus();
    e.preventDefault();
  });

  let pending = null, wanted; // wanted : l'endroit demandé, tant que les menus n'ont pas pu se lire
  // Le bureau répond de nouveau : ce qui n'avait pas pu se lire se relit, sans rien toucher d'autre.
  addEventListener("bureau:retour", async () => {
    if (!armed || el.hidden) return;
    if (!catalog || error) {
      await load();
      if (!catalog || error) return;
      section = null;
      return go(wanted ?? here());
    }
    if (list?.error) loadList();
    if (detail?.error || tabView?.error) loadItem();
  });
  const load = () => (pending ??= fetchCatalog().finally(() => (pending = null)));
  async function fetchCatalog() {
    try {
      catalog = await api("/api/catalog");
      error = null;
    } catch (e) {
      error = e.message;
      listEl.innerHTML = `<div class="x-empty"><p class="error">${esc(error)}</p></div>`;
    }
    return catalog;
  }

  return {
    load,
    /** Affiche la vue, à la rubrique demandée (« tickets/<id>/<onglet> ») ou là où on l'avait laissée. */
    async show(place) {
      if (!armed || !catalog) {
        armed = true, wanted = place;
        if (!catalog) await load();
        if (!catalog) return;
        section = null;
      }
      // Une action lancée d'ailleurs, ou une lecture de plus d'une minute : on montre l'ancien, et on relit.
      const was = section, old = Boolean(was) && (dirty || Date.now() - askedAt > FRESH);
      dirty = false;
      if (old) loadItem.stale = true;
      if (place || !section) go(place);
      else if (old) loadItem();
      if (old && was === section && section.list) loadList({ keep: true });
    },
    /**
     * Ouvre le formulaire d'une action depuis une autre vue, sans quitter celle-ci. `with` remplit
     * les champs, `owner.name` est le nom à recopier s'il en faut un. Réussie, l'action appelle onDone(réponse).
     */
    async act(d, { onDone = () => {} } = {}) {
      if (pending || !catalog) await (pending ?? load());
      if (!catalog) return toast(error ?? "Multica ne répond pas.", false);
      if (!catalog.canAct) return getAuth()?.enabled ? login() : toast(`${catalog.reason}.`, false);
      openAction({ ...d, owner: d.owner ?? {}, onDone });
    },
    /** Listes de choix des formulaires : statuts, projets, responsables… */
    choices,
    /** Ce que la personne connectée peut faire. Une lecture ratée est une erreur, pas un refus. */
    async catalogInfo() {
      if (pending || !catalog || error) await (pending ?? load());
      if (!catalog || error) throw new Error(error ?? "Multica ne répond pas.");
      return { canRead: catalog.canRead, canAct: catalog.canAct, reason: catalog.reason };
    },
    async authChanged() {
      options.clear();
      await pending; // une lecture partie avant la connexion rendrait les anciens droits
      await load();
      const at = here(); // après l'attente : un lien direct a pu ouvrir une rubrique entre-temps
      if (armed && catalog && section) {
        section = null;
        detail = null;
        loadItem.of = null;
        go(at);
      }
    },
    /** Ce que l'on peut créer dans chaque rubrique, pour la recherche rapide (Ctrl+K). Les rubriques elles-mêmes viennent d'entries.js. */
    commands(open) {
      if (!catalog) return [];
      return [
        ...catalog.sections.flatMap((s) => (s.create ?? []).filter(actionOf).map((a) => ({ type: "Multica", icon: actionOf(a).icon, label: actionOf(a).label, sub: catalog.canAct ? s.label : catalog.reason, run: async () => { await open(s.id); openAction({ action: a }); } }))),
      ];
    },
  };
}

const NEEDS = ["tickets", "agents", "planifiees", "equipes"]; // vides tant qu'il n'y a pas d'agent
// Début du nom des actions de chaque rubrique, pour les montrer même sans droit de lecture.
const FAMILIES = { tickets: ["issue", "comment", "wakeup"], projets: ["project"], vues: ["view"], reception: ["inbox"], agents: ["agent"], equipes: ["squad"], competences: ["skill"], machines: ["runtime"], planifiees: ["schedule"], rapides: ["quick"], flux: ["workflow"], documents: ["doc", "folder"], depots: ["repo"], statuts: ["status"], etiquettes: ["label"], proprietes: ["property"] };

// « Retirer » suffit sur la ligne concernée ; ailleurs, on dit quoi.
const NOUNS = {
  issue: "le ticket", "issue-rerun": "l’exécution", "issue-metadata": "la donnée", mcp: "le serveur MCP", "issue-label": "l’étiquette", "issue-property": "la propriété", "issue-subscriber": "cette personne", "issue-pr": "la pull request", comment: "le commentaire", wakeup: "le réveil",
  project: "le projet", "project-member": "le membre", "project-resource": "la ressource", agent: "l’agent", "agent-skill": "la compétence", "agent-mcp": "le serveur MCP", squad: "l’équipe", "squad-member": "le membre",
  schedule: "la tâche", "schedule-trigger": "le déclencheur", quick: "l’action rapide", inbox: "le message", doc: "le document", folder: "le dossier", view: "la vue", workflow: "le flux", status: "le statut", label: "l’étiquette",
  property: "la propriété", skill: "la compétence", "skill-file": "le fichier", "skill-label": "l’étiquette", runtime: "la machine", workspace: "l’espace de travail", repo: "le dépôt", profile: "le profil",
};
function fullLabel(name, label) {
  if (label === "Répondre") return name === "doc-reply" ? "Répondre au commentaire du document" : "Répondre au commentaire";
  const noun = NOUNS[name.split("-").slice(0, -1).join("-")];
  return noun && !label.includes(" ") && label !== "Commenter" && /(er|ir|re)$/.test(label) ? `${label} ${noun}` : label;
}
