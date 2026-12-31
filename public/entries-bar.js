// La barre du haut : cinq entrées, et sous elles les pages de l'entrée ouverte. Voir entries.js pour ce qui va où.
import { ENTRIES, TOOLS, entryOf, target } from "./entries.js";
import { icon } from "./icons.js";
import { inFront } from "./layouts.js";

/** open(page) change d'écran ; tools = { feed(), usage()… } ouvre une fenêtre. */
export function createEntries(nav, sub, { open, tools }) {
  const last = new Map();
  let page = null, drawn = null;
  const badges = new Map(); // geste → nombre à montrer
  const all = new Set(); // entrées dépliées par « Tout voir »
  nav.innerHTML = ENTRIES.filter((e) => !e.aside).map((e) => `<button type="button" data-entry="${e.id}" data-tip="${e.id}">${icon(e.icon)}<span>${e.short ? `${e.short}<span class="long">${e.label.slice(e.short.length)}</span>` : e.label}</span></button>`).join("");

  function drawSub(e) {
    // Une seule page et aucun geste (le bureau) : rien à choisir, tout l'écran lui revient.
    sub.hidden = !e || (e.pages.length < 2 && !e.tools);
    if (drawn === e || sub.hidden) return;
    drawn = e;
    sub.setAttribute("aria-label", e.label);
    sub.innerHTML = `${e.aside ? `<b class="sub-name">${e.label}</b>` : ""}<div class="sub-pages">${e.pages.map(([p, label, ic]) => `<button type="button" data-page="${p}" data-tip="page:${p}">${icon(ic)}<span>${label}</span></button>`).join("")}<button type="button" class="sub-all" data-all data-tip="toutvoir"></button></div>${e.tools ? `<div class="sub-tools">${e.tools.map((t) => `<button type="button" id="${t}-btn" data-tool="${t}" data-tip="${TOOLS[t].tip}">${icon(TOOLS[t].icon)}<span>${TOOLS[t].label}</span><b class="count-badge" hidden></b></button>`).join("")}</div>` : ""}<div class="sub-more"><button type="button" data-more title="Montre la suite de cette barre" aria-label="Montrer la suite" tabindex="-1">${icon("chevron-right")}<b class="count-badge" hidden></b></button></div>`;
    for (const t of badges.keys()) drawBadge(t);
  }
  function drawBadge(t) {
    const b = sub.querySelector(`[data-tool="${t}"] .count-badge`), n = badges.get(t);
    if (b) (b.hidden = !n), (b.textContent = n || "");
  }
  /** Sur un écran étroit, la barre défile : une flèche dit qu'elle a une suite, avec le nombre qui s'y cache. */
  function more() {
    const rest = sub.scrollWidth - sub.clientWidth - sub.scrollLeft > 6, edge = sub.getBoundingClientRect().right - 40, b = sub.querySelector("[data-more] .count-badge");
    sub.classList.toggle("more", rest);
    if (!rest || !b) return;
    const n = [...sub.querySelectorAll(".sub-tools .count-badge:not([hidden])")].filter((x) => x.getBoundingClientRect().right > edge).reduce((t, x) => t + Number(x.textContent), 0);
    b.hidden = !n, b.textContent = n || "";
  }
  /** Un seul arrêt de Tab par barre, sur la page affichée ; les flèches vont aux autres boutons. */
  function oneStop() {
    for (const bar of [nav, sub]) {
      const list = [...bar.querySelectorAll("button:not([hidden], [data-more])")], stop = list.find((b) => b === document.activeElement) ?? list.find((b) => b.hasAttribute("aria-current")) ?? list[0];
      for (const b of list) b.tabIndex = b === stop ? 0 : -1;
    }
  }
  /** La disposition choisit ce qui passe devant ; la page affichée se montre toujours. */
  function sort(e) {
    const back = e.pages.filter(([p]) => p !== page && !inFront(p, e)).map(([p]) => p), open = all.has(e.id), b = sub.querySelector("[data-all]");
    for (const x of sub.querySelectorAll("[data-page]")) x.hidden = !open && back.includes(x.dataset.page);
    if (!b) return;
    b.hidden = !back.length;
    b.setAttribute("aria-expanded", String(open));
    b.setAttribute("aria-label", open ? "Voir moins de pages" : `Tout voir : ${back.length} ${back.length > 1 ? "autres pages" : "autre page"}`);
    b.textContent = open ? "Voir moins" : `Tout voir (${back.length})`;
  }
  const current = (el, on) => (on ? el.setAttribute("aria-current", "page") : el.removeAttribute("aria-current"));

  nav.addEventListener("click", (e) => {
    const id = e.target.closest("[data-entry]")?.dataset.entry;
    if (id) open(target(id, page, last));
  });
  sub.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b && "all" in b.dataset) all.has(drawn.id) ? all.delete(drawn.id) : all.add(drawn.id), sort(drawn), b.focus(), oneStop(), more();
    else if (b && "more" in b.dataset) sub.scrollBy({ left: sub.clientWidth * 0.7, behavior: "smooth" });
    else if (b?.dataset.page) open(b.dataset.page);
    else if (b?.dataset.tool) tools[b.dataset.tool]();
  });
  // Flèches gauche et droite d'une entrée ou d'une page à l'autre.
  for (const bar of [nav, sub]) bar.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], list = [...bar.querySelectorAll("button:not([hidden], [data-more])")].filter((b) => b.offsetParent), i = list.indexOf(document.activeElement);
    if (step && i >= 0) e.preventDefault(), e.stopPropagation(), list[(i + step + list.length) % list.length].focus(), oneStop();
  });
  sub.addEventListener("scroll", more, { passive: true });
  new ResizeObserver(more).observe(sub);

  return {
    /** L'écran affiché vient de changer. */
    sync(next) {
      const e = entryOf(next);
      if (!e) return;
      page = next;
      last.set(e.id, next);
      drawSub(e);
      if (!sub.hidden) sort(e);
      for (const b of nav.children) current(b, b.dataset.entry === e.id);
      for (const b of sub.querySelectorAll("[data-page]")) current(b, b.dataset.page === next);
      for (const b of sub.querySelectorAll("[data-tool]")) b.hidden = Boolean(TOOLS[b.dataset.tool].on && !TOOLS[b.dataset.tool].on.includes(next));
      for (const box of sub.querySelectorAll(".sub-tools")) box.hidden = !box.querySelector("button:not([hidden])");
      sub.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
      oneStop(), more();
    },
    /** La disposition a changé. */
    layout: () => (all.clear(), drawn && !sub.hidden && sort(drawn), oneStop(), more()),
    badge: (tool, n) => (badges.set(tool, n), drawBadge(tool), more()),
    go: (id) => open(target(id, page, last)),
    use: (tool) => tools[tool](),
    get page() {
      return page;
    },
  };
}
