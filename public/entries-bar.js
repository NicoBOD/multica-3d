// La barre du haut : cinq entrées, et sous elles les pages de l'entrée ouverte. Voir entries.js pour ce qui va où.
import { ENTRIES, TOOLS, entryOf, target } from "./entries.js";
import { icon } from "./icons.js";

/** open(page) change d'écran ; tools = { feed(), usage()… } ouvre une fenêtre. */
export function createEntries(nav, sub, { open, tools }) {
  const last = new Map();
  let page = null, drawn = null;
  const badges = new Map(); // geste → nombre à montrer
  nav.innerHTML = ENTRIES.filter((e) => !e.aside).map((e) => `<button type="button" data-entry="${e.id}" data-tip="${e.id}">${icon(e.icon)}<span>${e.label}</span></button>`).join("");

  function drawSub(e) {
    // Une seule page et aucun geste (le bureau) : rien à choisir, tout l'écran lui revient.
    sub.hidden = !e || (e.pages.length < 2 && !e.tools);
    if (drawn === e || sub.hidden) return;
    drawn = e;
    sub.setAttribute("aria-label", e.label);
    sub.innerHTML = `${e.aside ? `<b class="sub-name">${e.label}</b>` : ""}<div class="sub-pages">${e.pages.map(([p, label, ic]) => `<button type="button" data-page="${p}" data-tip="page:${p}">${icon(ic)}<span>${label}</span></button>`).join("")}</div>${e.tools ? `<div class="sub-tools">${e.tools.map((t) => `<button type="button" id="${t}-btn" data-tool="${t}" data-tip="${TOOLS[t].tip}">${icon(TOOLS[t].icon)}<span>${TOOLS[t].label}</span><b class="count-badge" hidden></b></button>`).join("")}</div>` : ""}`;
    for (const t of badges.keys()) drawBadge(t);
  }
  function drawBadge(t) {
    const b = sub.querySelector(`[data-tool="${t}"] .count-badge`), n = badges.get(t);
    if (b) (b.hidden = !n), (b.textContent = n || "");
  }
  const current = (el, on) => (on ? el.setAttribute("aria-current", "page") : el.removeAttribute("aria-current"));

  nav.addEventListener("click", (e) => {
    const id = e.target.closest("[data-entry]")?.dataset.entry;
    if (id) open(target(id, page, last));
  });
  sub.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.page) open(b.dataset.page);
    else if (b?.dataset.tool) tools[b.dataset.tool]();
  });
  // Flèches gauche et droite d'une entrée ou d'une page à l'autre.
  for (const bar of [nav, sub]) bar.addEventListener("keydown", (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], all = [...bar.querySelectorAll("button")], i = all.indexOf(document.activeElement);
    if (step && i >= 0) e.preventDefault(), e.stopPropagation(), all[(i + step + all.length) % all.length].focus();
  });

  return {
    /** L'écran affiché vient de changer. */
    sync(next) {
      const e = entryOf(next);
      if (!e) return;
      page = next;
      last.set(e.id, next);
      drawSub(e);
      for (const b of nav.children) current(b, b.dataset.entry === e.id);
      for (const b of sub.querySelectorAll("[data-page]")) current(b, b.dataset.page === next);
      for (const b of sub.querySelectorAll("[data-tool]")) b.hidden = Boolean(TOOLS[b.dataset.tool].on && !TOOLS[b.dataset.tool].on.includes(next));
      for (const box of sub.querySelectorAll(".sub-tools")) box.hidden = !box.querySelector("button:not([hidden])");
      sub.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
    },
    badge: (tool, n) => (badges.set(tool, n), drawBadge(tool)),
    go: (id) => open(target(id, page, last)),
    get page() {
      return page;
    },
  };
}
