// Petite liste de choix posée près d'un bouton : filtres, menus d'une carte, réglages du tableau.
// Une seule à la fois ; elle rend la main au bouton en se fermant.
import { icon } from "./icons.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const flat = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const MAX = 200; // lignes dessinées : au-delà, la recherche prend le relais

export function createPicker({ fill = () => {} } = {}) {
  const pop = document.createElement("div");
  pop.className = "b-pop";
  pop.hidden = true;
  pop.setAttribute("role", "dialog");
  document.body.appendChild(pop);
  let now = null, at = null, box = null;

  /**
   * Ouvre la liste. options : [{ value, label, group, html, hint, disabled, danger, keep }].
   * multi : cases à cocher (value : Set), onChange à chaque clic ; sinon onPick, puis fermeture.
   * not : « est / n'est pas » (booléen), avec onNot. refind : le bouton, s'il a été redessiné.
   * home : où rendre le focus en fermant, si ce n'est pas au bouton. onClose : appelé dans tous les cas.
   */
  function open(anchor, o) {
    const before = now;
    now = o;
    before?.onClose?.(); // revenir en arrière ne doit pas perdre ce qui vient d'être coché
    at = anchor?.isConnected ? anchor : at;
    box = (anchor ?? at)?.getBoundingClientRect?.() ?? { left: innerWidth / 2 - 130, right: innerWidth / 2 + 130, top: 120, bottom: 120 };
    pop.setAttribute("aria-label", o.title ?? "Choisir");
    const search = o.search ?? o.options.length > 9;
    pop.innerHTML = `${o.title || o.back ? `<header>${o.back ? `<button type="button" class="icon-btn" data-back aria-label="Revenir">${icon("arrow-left")}</button>` : ""}<b>${esc(o.title)}</b>
        ${o.not === undefined ? "" : `<span class="segmented"><button type="button" data-not="" aria-pressed="${!o.not}">est</button><button type="button" data-not="1" aria-pressed="${o.not}">n’est pas</button></span>`}</header>` : ""}
      ${search ? `<label class="b-find">${icon("search")}<input type="search" placeholder="Chercher…" aria-label="Chercher dans la liste" autocomplete="off" /></label>` : ""}
      <div class="b-opts" role="${o.multi ? "group" : "menu"}"></div>
      ${o.multi && o.clear !== false ? `<footer><button type="button" class="x-small" data-none>Tout décocher</button><button type="button" class="x-small primary" data-ok>Fermer</button></footer>` : ""}`;
    draw();
    pop.hidden = false;
    settle();
    (pop.querySelector("input") ?? pop.querySelector(".b-opts button:not(:disabled)"))?.focus({ preventScroll: true });
  }
  function draw() {
    const q = flat(pop.querySelector(".b-find input")?.value.trim());
    const list = now.options.filter((x) => !q || flat(`${x.label} ${x.hint ?? ""}`).includes(q)), shown = list.slice(0, MAX);
    let group = null;
    pop.querySelector(".b-opts").innerHTML = shown.map((x) => {
      const head = (x.group ?? "") !== (group ?? "") && x.group ? `<h3>${esc(x.group)}</h3>` : "";
      group = x.group ?? "";
      const on = now.multi && now.value.has(x.value);
      return `${head}<button type="button" data-n="${now.options.indexOf(x)}" role="${now.multi ? "checkbox" : "menuitem"}"${now.multi ? ` aria-checked="${on}"` : x.value !== undefined && x.value === now.value ? ' aria-current="true"' : ""}${x.disabled ? " disabled" : ""} class="${x.danger ? "danger" : ""}">
        ${now.multi ? `<span class="b-tick">${on ? icon("check") : ""}</span>` : ""}${x.html ?? ""}<span class="b-lab">${esc(x.label)}${x.hint ? `<small>${esc(x.hint)}</small>` : ""}</span>${!now.multi && x.value !== undefined && x.value === now.value ? icon("check") : x.more ? icon("chevron-right") : ""}</button>`;
    }).join("") + (list.length > shown.length ? `<p class="muted small">Et ${list.length - shown.length} autres : cherche par nom.</p>` : "") || `<p class="muted small">Rien ne correspond.</p>`;
    fill(pop);
  }
  /** Sous le bouton s'il y a la place, sinon au-dessus ; toujours en entier dans la fenêtre. */
  function settle() {
    pop.style.maxHeight = "";
    const below = innerHeight - box.bottom - 12, above = box.top - 12, h = pop.offsetHeight, up = h > below && above > below;
    pop.style.maxHeight = `${Math.max(180, up ? above : below)}px`;
    const w = pop.offsetWidth;
    pop.style.left = `${Math.max(8, Math.min(now.right ? box.right - w : box.left, innerWidth - w - 8))}px`;
    pop.style.top = up ? "auto" : `${box.bottom + 4}px`;
    pop.style.bottom = up ? `${innerHeight - box.top + 4}px` : "auto";
  }
  function close(back = true) {
    if (pop.hidden) return;
    const o = now, held = pop.contains(document.activeElement) || document.activeElement === document.body;
    pop.hidden = true;
    now = null;
    // Le bouton a pu être redessiné entre-temps : on retrouve son remplaçant.
    if (back && held) (o.home?.() ?? (at?.isConnected ? at : o.refind?.()))?.focus({ preventScroll: true });
    o?.onClose?.();
  }
  function choose(x) {
    if (!now.multi) {
      const { onPick } = now, a = at;
      if (!x.more) close();
      return onPick(x.value, x, a);
    }
    now.value.has(x.value) ? now.value.delete(x.value) : now.value.add(x.value);
    now.onChange(now.value);
    const n = now.options.indexOf(x);
    draw();
    pop.querySelector(`[data-n="${n}"]`)?.focus({ preventScroll: true });
  }

  pop.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !now) return;
    if (b.dataset.n !== undefined) return choose(now.options[Number(b.dataset.n)]);
    if ("back" in b.dataset) return now.back();
    if ("ok" in b.dataset) return close();
    if ("none" in b.dataset) return now.value.clear(), now.onChange(now.value), draw();
    if ("not" in b.dataset) {
      now.not = Boolean(b.dataset.not);
      for (const x of pop.querySelectorAll("[data-not]")) x.setAttribute("aria-pressed", String(Boolean(x.dataset.not) === now.not));
      now.onNot(now.not);
    }
  });
  pop.addEventListener("input", () => draw());
  pop.addEventListener("keydown", (e) => {
    if (!e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation(); // les raccourcis de la page attendent que la liste se ferme
    const list = [...pop.querySelectorAll(".b-opts button:not(:disabled)")], i = list.indexOf(document.activeElement);
    if (e.key === "Escape") return e.preventDefault(), now?.back ? now.back() : close();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? i + 1 : i - 1;
      return next < 0 ? (pop.querySelector(".b-find input") ?? list.at(-1))?.focus() : list[next % list.length]?.focus();
    }
    if (e.key === "Enter" && e.target.matches?.("input")) return e.preventDefault(), list[0]?.click();
    if (e.key === "Tab" && !pop.contains(e.relatedTarget)) {
      const all = [...pop.querySelectorAll("button:not(:disabled), input")];
      if (e.target === all[e.shiftKey ? 0 : all.length - 1]) e.preventDefault(), close();
    }
  });
  document.addEventListener("pointerdown", (e) => !pop.hidden && !pop.contains(e.target) && !at?.contains(e.target) && close(false), true);
  addEventListener("resize", () => close(false));
  return { open, close, get isOpen() { return !pop.hidden; }, isFor: (a) => !pop.hidden && at === a };
}
