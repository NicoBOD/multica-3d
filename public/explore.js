// Vue « Multica » : un menu par rubrique, une liste, une fiche et ses actions.
// Les menus, les champs et les droits viennent du serveur (/api/catalog, voir catalog.mjs) :
// cette page ne fait que les dessiner.
import { api } from "./agent-panel.js";
import { setPlace } from "./extras.js";
import { face } from "./faces.js";
import { icon } from "./icons.js";
import { LOCALE, TZ } from "./locale.js";
import { markdown } from "./markdown.js";
import { statusClass, statusLabel } from "./statuses.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const PRIORITY = { none: "Sans priorité", low: "Basse", medium: "Moyenne", high: "Haute", urgent: "Urgente" };
const PAGE = 100;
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
const plainDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export function createExplore(el, { getData, getAuth, login, toast, onAgent, onSchedule, onIssue, onRun, onNewSchedule, onChanged }) {
  let catalog = null, error = null;
  let section = null, itemId = null, tab = null;
  let list = null, detail = null, tabView = null;
  let filters = {}; // rubrique → { champ: valeur }
  let run = 0; // la dernière demande gagne
  let armed = false;
  let showing = PAGE; // lignes dessinées de la liste
  let openFilters = null; // rubrique dont les filtres sont dépliés
  const options = new Map();

  el.innerHTML = `<nav class="x-nav" aria-label="Rubriques de Multica"></nav><section class="x-list" aria-label="Liste"></section><section class="x-detail" aria-label="Détail" aria-live="polite"></section>`;
  const [nav, listEl, detailEl] = el.children;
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
    if (v.list) return `<span class="x-vals">${v.list.map((x) => val(x, { link })).join(" ")}</span>`;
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
    const a = actionOf(d.action);
    if (!a) return "";
    const n = shown.push({ ...d, owner }) - 1;
    const label = d.label ?? a.label;
    const full = fullLabel(d.action, label);
    const off = catalog.canAct ? (full === label ? "" : ` aria-label="${esc(full)}"`) : ` disabled title="${esc(catalog.reason)}"`;
    return `<button type="button" class="${a.tone ?? ""}${small ? " x-small" : ""}" data-do="${n}"${off}>${icon(a.icon)}<span>${esc(label)}</span></button>`;
  }
  const menu = (items, label, html, owner) => (items.length ? `<details class="x-menu"><summary${html ? "" : ` aria-label="${esc(label)}" title="${esc(label)}"`}>${html || icon("ellipsis")}</summary><div class="x-pop">${items.map((d) => button(d, { owner })).join("")}${catalog.canAct ? "" : `<p class="x-why">${icon("lock")} ${esc(catalog.reason)}</p>`}</div></details>` : "");
  const rowActions = (r) => (!r.do?.length ? "" : r.do.length === 1 ? button(r.do[0], { small: true, owner: r }) : menu(r.do, "Actions", "", r));

  /** Redessiner une colonne ne doit pas faire perdre sa place à qui navigue au clavier. */
  function keepFocus(root, draw) {
    const at = root.contains(document.activeElement) ? document.activeElement : null;
    const key = at && ["section", "item", "page", "xtab", "reloadItem"].find((k) => k in at.dataset);
    const value = key && at.dataset[key];
    draw();
    if (key && !at.isConnected) [...root.querySelectorAll(`[data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}]`)].find((x) => x.dataset[key] === value)?.focus({ preventScroll: true });
  }

  // ---------- menus de gauche ----------

  const renderNav = () => keepFocus(nav, drawNav);
  function drawNav() {
    const groups = [...new Set(catalog.sections.map((s) => s.group))];
    nav.innerHTML = groups.map((g) => `<h2>${esc(g)}</h2><ul>${catalog.sections.filter((s) => s.group === g)
      .map((s) => `<li><button type="button" data-section="${s.id}"${s === section ? ' aria-current="page"' : ""}>${icon(s.icon)}<span>${esc(s.label)}</span></button></li>`).join("")}</ul>`).join("");
    nav.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "center" });
  }

  // ---------- liste ----------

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
        <p class="muted">${esc(s.what)}</p>
        ${lockLine()}
        ${makers.length ? `<div class="x-actions">${makers.length > 2 ? menu(makers, "Actions", `${icon("check")}<span>Trier la boîte</span>${icon("chevron-down")}`) : makers.map((d) => button(d)).join("")}</div>` : ""}
        ${s.list ? `<label class="x-search">${icon("search")}<input type="search" data-q placeholder="${esc(s.search ?? "Filtrer cette liste…")}" aria-label="${esc(s.search ?? "Filtrer cette liste")}" value="${esc(f.q ?? "")}" /></label>` : ""}
        ${s.filters?.length ? `<${s.filters.length > 2 ? `details class="x-more"${s === openFilters ? " open" : ""}><summary>${icon("sliders-horizontal")}<span>Filtrer et trier</span><b data-count></b>${icon("chevron-down")}</summary` : "div"}><div class="x-filters">${s.filters.map((x) => `<label><span>${esc(x.label)}</span><select data-filter="${x.name}">${filterOptions(x, f[x.name] ?? "")}</select></label>`).join("")}</div></${s.filters.length > 2 ? "details" : "div"}>` : ""}
      </header>
      <div class="x-rows"></div>`;
    countFilters();
    listEl.querySelector(".x-more")?.addEventListener("toggle", (e) => (openFilters = e.target.open ? s : null));
    for (const x of (s.filters ?? []).filter((y) => y.ref)) {
      if (!catalog.canRead) break;
      choices(x.ref).then((all) => {
        const sel = listEl.querySelector(`select[data-filter="${x.name}"]`);
        if (sel && section === s) sel.innerHTML = `<option value="">${esc(x.all?.[1] ?? "Tous")}</option>${optionList(all, f[x.name] ?? "")}`;
      }).catch(() => {});
    }
  }
  function countFilters() {
    const n = (section.filters ?? []).filter((x) => filters[section.id]?.[x.name]).length;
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
    if (!options.has(kind)) {
      options.set(kind, api(`/api/catalog/options/${kind}`).then((r) => r.options).catch((e) => {
        options.delete(kind);
        throw e;
      }));
    }
    return options.get(kind);
  }

  /** Les rubriques sans recherche côté serveur filtrent ce qui est déjà affiché. */
  const localRows = () => {
    const q = section.search ? "" : (filters[section.id]?.q ?? "").trim().toLowerCase();
    return (list?.rows ?? []).filter((r) => !q || `${r.key ?? ""} ${typeof r.title === "string" ? r.title : r.title?.text} ${(r.sub ?? []).map((v) => (typeof v === "string" ? v : v?.text ?? "")).join(" ")}`.toLowerCase().includes(q));
  };
  const renderRows = () => keepFocus(listEl, drawRows);
  function drawRows() {
    const box = listEl.querySelector(".x-rows");
    if (!box) return;
    if (!catalog.canRead) return void (box.innerHTML = closedDoor());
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
          ${r.badge ? val(r.badge) : ""}</button></li>`).join("")}</ul>
         ${all.length > rows.length ? `<button type="button" class="wide" data-show>Afficher la suite (${rows.length} sur ${all.length})</button>` : list.next ? `<button type="button" class="wide" data-more>Afficher la suite${list.total ? ` (${list.rows.length} sur ${list.total})` : ""}</button>` : ""}
         ${list.note ? `<p class="muted small">${esc(list.note)}</p>` : ""}`
      : `<div class="x-empty"><p>${filtered ? "Rien ne correspond à cette recherche." : "Rien ici pour l’instant."}</p>${filtered ? `<button type="button" data-clear>Effacer les filtres</button>` : ""}</div>`;
  }

  async function loadList(more = false) {
    if (!section.list || !catalog.canRead) return renderRows();
    const mine = ++run;
    const f = { ...(filters[section.id] ?? {}) };
    if (!section.search) delete f.q;
    const prev = more ? list : null;
    if (!more) {
      showing = PAGE;
      list = null;
      renderRows();
    }
    let got;
    try {
      got = await get(section.list, { ...f, ...(prev?.next ?? {}) });
    } catch (e) {
      got = { error: e.message };
    }
    if (mine !== run) return;
    list = prev && !got.error ? { ...got, rows: [...prev.rows, ...got.rows] } : got;
    renderRows();
    // Une rubrique sans commande de lecture unique porte sa fiche dans la liste.
    if (itemId && !section.tabs) showInline();
  }
  function showInline() {
    detail = list?.rows?.find((r) => r.id === itemId)?.inline ?? null;
    if (!detail) detail = { error: "Cet élément n’est plus dans la liste." };
    renderDetail();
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
    return `<header class="x-dhead"><h2>À faire dans le terminal</h2><p class="muted">Tout le reste de Multica se trouve dans les menus de gauche. Voici ce qui n’y est pas, et pourquoi.</p></header>
      <ul class="x-term">${catalog.terminal.map((t) => `<li><h3>${esc(t.label)}</h3><p>${esc(t.why)}</p><p class="x-cmds">${t.commands.map((c) => `<code>${esc(c)}</code>`).join("")}</p></li>`).join("")}</ul>
      <p class="muted">Pour la liste complète des options d’une commande, ajoute <code>--help</code> à la fin.</p>`;
  }

  const renderDetail = () => keepFocus(detailEl, drawDetail);
  function drawDetail() {
    el.classList.toggle("open", Boolean(itemId || section.pages || section.terminal));
    const back = `<button type="button" class="x-back" data-back>${icon("arrow-left")} ${esc(section.label)}</button>`;
    if (section.terminal) return void (detailEl.innerHTML = terminalPage());
    if (!catalog.canRead) return void (detailEl.innerHTML = section.pages ? closedDoor() : previewActions());
    if (!itemId && !section.pages) return void (detailEl.innerHTML = `<div class="x-empty x-pick">${icon(section.icon)}<p>Choisis un élément dans la liste pour l’ouvrir.</p></div>`);
    if (!detail) return void (detailEl.innerHTML = `${back}<div class="x-wait" role="status"><span class="sr">Chargement…</span>${"<i></i>".repeat(5)}</div>`);
    if (detail.error) return void (detailEl.innerHTML = `${back}<div class="x-empty"><p class="error">${esc(detail.error)}</p><button type="button" data-reload-item>Réessayer</button></div>`);
    const d = detail, t = currentTab();
    const first = section.pages ? t : section.tabs?.[0];
    const isFirst = !section.tabs || t === first;
    const body = isFirst ? d : tabView;
    const acts = d.do ?? [];
    const sheet = section.sheet && !d.archived ? `<button type="button" data-sheet>${icon(section.sheet === "agent" ? "user" : "panel-left")}<span>Fiche complète</span></button>` : "";
    detailEl.innerHTML = `${back}
      <header class="x-dhead">
        <div class="x-title">${d.face ? face(agentOf(d.face), "big") : swatch(d.color)}<h2>${d.key ? `<span class="x-key">${esc(d.key)}</span> ` : ""}${esc(d.title)}</h2>${d.badge ? val(d.badge) : ""}</div>
        <div class="x-actions">${acts.slice(0, 3).map((x) => button(x, { owner: d })).join("")}${menu(acts.slice(3), "Autres actions", `<span>Autres actions</span>${icon("chevron-down")}`, d)}${sheet}<button type="button" class="icon-btn" data-reload-item title="Actualiser" aria-label="Actualiser cette fiche">${icon("refresh-cw")}</button></div>
        ${lockLine()}
      </header>
      ${(section.tabs?.length ?? 0) > 1 ? `<div class="tabs x-tabs" role="tablist" aria-label="${esc(d.title)}">${section.tabs.map((x) => `<button type="button" role="tab" data-xtab="${x.id}" aria-selected="${x === t}" tabindex="${x === t ? 0 : -1}"${x.sheet ? ' title="S’ouvre dans la fiche complète"' : ""}>${esc(x.label)}${x.sheet ? icon("panel-left") : ""}</button>`).join("")}</div>` : ""}
      <div class="x-body" ${section.tabs ? 'role="tabpanel"' : ""}>${
        !body ? `<div class="x-wait" role="status"><span class="sr">Chargement…</span>${"<i></i>".repeat(3)}</div>`
        : body.error ? `<div class="x-empty"><p class="error">${esc(body.error)}</p><button type="button" data-reload-item>Réessayer</button></div>`
        : `${!isFirst && body.do?.length ? `<div class="x-actions">${body.do.map((x) => button(x, { small: true, owner: { name: d.name, values: body.values } })).join("")}</div>` : ""}${body.blocks.map(blockHtml).join("")}${body.next ? `<button type="button" data-next>Afficher la suite</button>` : ""}`}
      </div>`;
  }
  /** Sans droit de lecture, montre quand même ce que la rubrique permet. */
  function previewActions() {
    const names = Object.keys(catalog.actions).filter((k) => FAMILIES[section.id]?.includes(k.split("-")[0]));
    return `<div class="x-block"><h3>Ce que tu pourras faire ici</h3><div class="x-actions">${names.map((a) => button({ action: a, label: fullLabel(a, actionOf(a).label) }, { small: true })).join("") || "Consulter, sans rien changer."}</div></div>`;
  }

  async function loadItem() {
    if (!catalog.canRead) return renderDetail();
    if (section.terminal || (!itemId && !section.pages)) return renderDetail();
    if (!section.tabs && !section.pages) return list ? showInline() : renderDetail();
    const mine = ++loadItem.n, want = `${section.id}/${itemId}`;
    const first = section.pages ? currentTab() : section.tabs[0];
    if (loadItem.of !== want || section.pages) detail = null;
    loadItem.of = want;
    tabView = null;
    renderDetail();
    const read = async (name, params) => {
      try {
        return await get(name, params);
      } catch (e) {
        return { error: e.message };
      }
    };
    const params = itemId ? { id: itemId } : {};
    const t = currentTab();
    await Promise.all([
      detail ? null : read(first.read, params).then((v) => mine === loadItem.n && ((detail = v), renderDetail())),
      t === first ? null : read(t.read, params).then((v) => mine === loadItem.n && ((tabView = v), detail && renderDetail())),
    ]);
  }
  loadItem.n = 0;
  async function loadNext(b) {
    b.disabled = true;
    const isFirst = currentTab() === section.tabs[0];
    const cur = isFirst ? detail : tabView;
    try {
      const more = await get(currentTab().read, { id: itemId, ...cur.next });
      const last = cur.blocks.at(-1);
      last.items.push(...more.blocks.at(-1).items);
      cur.next = more.next;
      renderDetail();
    } catch (e) {
      toast(e.message, false);
      b.disabled = false;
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
    if (s.pages) {
      itemId = null;
      tab = s.pages.find((p) => p.id === id)?.id ?? s.pages[0].id;
    } else {
      itemId = id;
      tab = s.tabs?.find((t) => t.id === tid && t.read)?.id ?? s.tabs?.[0].id ?? null;
    }
    setPlace(path(s.id, s.pages ? tab : itemId, !s.pages && tab !== s.tabs?.[0].id ? tab : null));
    if (changed) {
      shown = [];
      renderNav();
      list = null;
      el.classList.toggle("no-list", Boolean(s.terminal));
      if (s.pages) renderPages();
      else if (!s.terminal) renderListHead(), loadList();
      else listEl.innerHTML = "";
    } else if (s.pages) renderPages();
    else renderRows();
    loadItem();
    if (focus) (itemId ? detailEl : listEl).querySelector("h2")?.scrollIntoView({ block: "nearest" });
  }
  const renderPages = () => keepFocus(listEl, drawPages);
  function drawPages() {
    renderListHead();
    listEl.querySelector(".x-rows").innerHTML = `<ul>${section.pages.map((p) => `<li><button type="button" class="x-row" data-page="${p.id}"${p.id === tab ? ' aria-current="true"' : ""}>${icon(p.icon)}<span class="x-main"><span class="x-name">${esc(p.label)}</span></span></button></li>`).join("")}</ul>`;
  }

  // ---------- formulaires ----------

  function fieldHtml(f, value, editing) {
    const name = `name="${f.name}"`, req = f.required ? " required" : "", ph = f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : "";
    const label = `<span>${esc(f.label)}${f.required || editing ? "" : ' <small class="muted">facultatif</small>'}</span>`;
    if (f.type === "bool") return `<label class="x-check"><input type="checkbox" ${name}${value ? " checked" : ""} /> ${esc(f.label)}</label>`;
    if (f.list && f.type !== "line") return `<fieldset data-list="${f.name}"><legend>${esc(f.label)}</legend><div class="x-checks"${f.ref ? ` data-ref="${f.ref}"` : ""}>${(f.options ?? []).map(([k, l]) => checkHtml(f.name, k, l)).join("") || '<span class="muted">Chargement…</span>'}</div></fieldset>`;
    if (f.ref) return `<label>${label}<select ${name}${req} data-ref="${f.ref}" data-value="${esc(value ?? "")}"><option value="">Chargement…</option></select></label>`;
    if (f.options) return `<label>${label}<select ${name}${req}>${f.required && value ? "" : `<option value="">${f.required ? "Choisir…" : "Ne rien préciser"}</option>`}${f.options.map(([k, l]) => `<option value="${esc(k)}"${k === value ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
    if (f.type === "long" || f.list) return `<label>${label}<textarea ${name}${req}${ph} rows="${f.rows ?? 5}"${f.max ? ` maxlength="${f.max}"` : ""}>${esc(value ?? "")}</textarea></label>`;
    const type = { day: "date", int: "number", color: "color", email: "email" }[f.type] ?? "text";
    return `<label>${label}<input type="${type}" ${name}${req}${ph} value="${esc(value ?? (type === "color" ? "#59625d" : ""))}"${f.max && type === "text" ? ` maxlength="${f.max}"` : ""}${type === "number" ? ` min="${f.min ?? 0}" max="${f.max ?? ""}"` : ""} /></label>`;
  }
  const checkHtml = (name, k, l) => `<label class="x-check"><input type="checkbox" data-item-of="${name}" value="${esc(k)}" /> ${esc(l)}</label>`;

  function openAction(d) {
    if (!catalog.canAct) return;
    if (d.action === "new-schedule") return onNewSchedule();
    const a = actionOf(d.action);
    const fixed = Object.fromEntries(a.fields.filter((f) => f.fixed && d.with?.[f.name] !== undefined).map((f) => [f.name, d.with[f.name]]));
    const open = a.fields.filter((f) => !f.fixed);
    const same = (v) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n") : v); // comme le fera le champ de texte
    const start = Object.fromEntries(open.map((f) => [f.name, d.with?.[f.name] ?? (d.blank ? undefined : same(d.owner?.values?.[f.name])) ?? (a.diff ? undefined : f.value)]));
    // Rien à remplir ni à confirmer : on agit tout de suite.
    if (!open.length && !a.confirm) return send(d, a, fixed);
    const target = d.owner?.name ?? detail?.name;
    const label = d.label ?? a.label;
    const verb = a.diff ? "Enregistrer" : /^Nouve/.test(label) ? "Créer" : label;
    dlg.innerHTML = `<form method="dialog">
      <header><h2>${esc(fullLabel(d.action, label))}</h2><button type="button" class="close" data-close aria-label="Fermer">${icon("x")}</button></header>
      ${a.hint ? `<p class="muted">${esc(a.hint)}</p>` : ""}
      ${open.map((f) => fieldHtml(f, start[f.name], a.diff)).join("")}
      ${a.confirm ? `<p class="x-confirm${a.tone === "danger" ? " bad" : ""}">${icon(a.tone === "danger" ? "triangle-alert" : "circle-alert")}<span>${esc(a.confirm)}</span></p>` : ""}
      ${a.typed ? `<label><span>Pour confirmer, recopie ${esc(a.typed)} : <b>${esc(target)}</b></span><input type="text" data-typed autocomplete="off" spellcheck="false" /></label>` : ""}
      <p class="error" hidden role="alert"></p>
      <footer><button type="button" data-close>Annuler</button><button type="submit" class="${a.tone === "danger" ? "danger" : "primary"}"${a.typed ? " disabled" : ""}>${icon(a.icon)} ${esc(verb)}</button></footer></form>`;
    const form = dlg.querySelector("form"), submit = form.querySelector("[type=submit]"), typed = form.querySelector("[data-typed]");
    typed?.addEventListener("input", () => (submit.disabled = typed.value.trim() !== String(target ?? "").trim()));
    for (const x of form.querySelectorAll("[data-ref]")) {
      choices(x.dataset.ref).then((all) => {
        if (x.tagName === "SELECT") x.innerHTML = `<option value="">${x.required ? "Choisir…" : a.diff ? "Aucun" : "Ne rien préciser"}</option>${optionList(all, x.dataset.value)}`;
        else x.innerHTML = all.map((o) => checkHtml(x.parentElement.dataset.list, o.value, o.label)).join("");
      }).catch((e) => (x.innerHTML = x.tagName === "SELECT" ? `<option value="">${esc(e.message)}</option>` : `<span class="error">${esc(e.message)}</span>`));
    }
    const read = () => {
      const params = { ...fixed };
      for (const f of open) {
        let v;
        if (f.list && f.type !== "line") v = [...form.querySelectorAll(`[data-item-of="${f.name}"]:checked`)].map((x) => x.value);
        else {
          const input = form.elements[f.name];
          v = f.type === "bool" ? input.checked : f.list ? input.value.split("\n").map((l) => l.trim()).filter(Boolean) : input.value;
        }
        if (a.diff) {
          if (String(v) === String(start[f.name] ?? "")) continue;
          if (v === "" && !f.clearable) throw new Error(`${f.label} : ce champ ne peut pas être vidé.`);
        } else if (v === "" || v === false || (Array.isArray(v) && !v.length)) continue;
        params[f.name] = v;
      }
      if (a.diff && Object.keys(params).length === Object.keys(fixed).length) throw new Error("Rien n’a changé.");
      return params;
    };
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const box = form.querySelector(".error");
      submit.disabled = true;
      try {
        await send(d, a, read(), typed?.value, true);
        dlg.close();
      } catch (err) {
        box.hidden = false;
        box.textContent = err.message;
        submit.disabled = false;
      }
    });
    dlg.showModal();
    (form.querySelector("label input:not([type=checkbox]), textarea, select") ?? submit).focus();
  }

  async function send(d, a, params, typedName, rethrow = false) {
    let r;
    try {
      r = await api(`/api/catalog/do/${d.action}`, { params, confirmed: Boolean(a.confirm), typedName });
    } catch (e) {
      if (rethrow) throw e;
      return toast(e.message, false);
    }
    toast(a.done ?? "C’est fait.");
    options.clear();
    onChanged();
    if (a.typed || d.action === "repo-remove") itemId = null;
    const created = section.create?.includes(d.action) && r.id && section.tabs ? r.id : itemId;
    loadItem.of = null;
    const place = here(created);
    if (!section.pages) loadList();
    go(place);
  }

  /** Une lecture secondaire (une ancienne version, par exemple) s'ouvre par-dessus la fiche. */
  async function openRead(r) {
    dlg.innerHTML = `<div class="x-read"><header><h2>${esc(detail?.title ?? "")}</h2><button type="button" class="close" data-close aria-label="Fermer">${icon("x")}</button></header><div class="x-wait"><i></i><i></i><i></i></div></div>`;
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

  dlg.addEventListener("click", (e) => (e.target === dlg || e.target.closest("[data-close]")) && dlg.close());
  document.addEventListener("click", (e) => {
    for (const m of document.querySelectorAll(".x-menu[open]")) if (!m.contains(e.target) || e.target.closest("[data-do]")) m.open = false;
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    const s = b.dataset;
    if (s.section) return go(s.section);
    if (s.item) return go(`${section.id}/${encodeURIComponent(s.item)}`, { focus: true });
    if (s.page) return go(`${section.id}/${s.page}`);
    if (s.go) return go(s.go, { focus: true });
    if (s.do !== undefined) return openAction(shown[Number(s.do)]);
    if (s.run !== undefined) return onRun(shown[Number(s.run)]);
    if (s.read !== undefined) return openRead(shown[Number(s.read)]);
    if (s.xtab) {
      const t = section.tabs.find((x) => x.id === s.xtab);
      if (t.sheet) return onIssue(itemId, t.sheet); // déjà fait par la fiche complète du ticket
      return go(`${section.id}/${encodeURIComponent(itemId)}/${t.id}`);
    }
    if ("sheet" in s) return section.sheet === "agent" ? onAgent(itemId) : section.sheet === "schedule" ? onSchedule(itemId) : onIssue(itemId);
    if ("show" in s) return (showing += PAGE), renderRows();
    if ("more" in s) return (showing = Infinity), loadList(true);
    if ("next" in s) return loadNext(b);
    if ("reload" in s) return section.pages ? loadItem() : loadList();
    if ("reloadItem" in s) {
      loadItem.of = null;
      return section.tabs || section.pages ? loadItem() : loadList();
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
  // Au clavier : flèches dans les menus, les listes et les onglets.
  el.addEventListener("keydown", (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[e.key];
    const from = e.target.closest?.(e.key === "ArrowDown" || e.key === "ArrowUp" ? ".x-row, .x-nav button" : "[data-xtab]");
    if (e.key === "Escape" && el.querySelector(".x-menu[open]")) {
      const m = el.querySelector(".x-menu[open]");
      m.open = false;
      m.querySelector("summary").focus();
      return e.stopPropagation();
    }
    if (!step || !from) return;
    const group = [...(from.matches("[data-xtab]") ? from.parentElement : from.closest(".x-nav, .x-rows")).querySelectorAll(from.matches("[data-xtab]") ? "[data-xtab]" : ".x-row, .x-nav button")];
    group[(group.indexOf(from) + step + group.length) % group.length].focus();
    e.preventDefault();
  });

  async function load() {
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
        armed = true;
        if (!catalog) await load();
        if (!catalog) return;
        section = null;
      }
      if (place || !section) go(place);
    },
    async authChanged() {
      options.clear();
      await load();
      const at = here(); // après l'attente : un lien direct a pu ouvrir une rubrique entre-temps
      if (armed && catalog && section) {
        section = null;
        detail = null;
        loadItem.of = null;
        go(at);
      }
    },
    /** Entrées de la recherche rapide (Ctrl+K). */
    commands(open) {
      if (!catalog) return [];
      return [
        ...catalog.sections.map((s) => ({ type: "Multica", icon: s.icon, label: s.label, sub: s.what, run: () => open(s.id) })),
        ...catalog.sections.flatMap((s) => (s.create ?? []).map((a) => ({ type: "Multica", icon: actionOf(a).icon, label: actionOf(a).label, sub: catalog.canAct ? s.label : catalog.reason, run: async () => { await open(s.id); openAction({ action: a }); } }))),
      ];
    },
  };
}

// Début du nom des actions de chaque rubrique, pour les montrer même sans droit de lecture.
const FAMILIES = { tickets: ["issue", "comment", "wakeup"], projets: ["project"], vues: ["view"], reception: ["inbox"], agents: ["agent"], equipes: ["squad"], competences: ["skill"], machines: ["runtime"], planifiees: ["schedule"], rapides: ["quick"], flux: ["workflow"], documents: ["doc", "folder"], depots: ["repo"], statuts: ["status"], etiquettes: ["label"], proprietes: ["property"] };

// « Retirer » suffit sur la ligne concernée ; ailleurs, on dit quoi.
const NOUNS = {
  issue: "le ticket", "issue-label": "l’étiquette", "issue-property": "la propriété", "issue-subscriber": "cette personne", "issue-pr": "la pull request", comment: "le commentaire", wakeup: "le réveil",
  project: "le projet", "project-member": "le membre", "project-resource": "la ressource", agent: "l’agent", "agent-skill": "la compétence", "agent-mcp": "le serveur MCP", squad: "l’équipe", "squad-member": "le membre",
  schedule: "la tâche", "schedule-trigger": "le déclencheur", quick: "l’action rapide", inbox: "le message", doc: "le document", folder: "le dossier", view: "la vue", workflow: "le flux", status: "le statut", label: "l’étiquette",
  property: "la propriété", skill: "la compétence", "skill-file": "le fichier", "skill-label": "l’étiquette", runtime: "la machine", workspace: "l’espace de travail", repo: "le dépôt", profile: "le profil",
};
function fullLabel(name, label) {
  const noun = NOUNS[name.split("-").slice(0, -1).join("-")];
  return noun && !label.includes(" ") && /(er|ir)$/.test(label) ? `${label} ${noun}` : label;
}
