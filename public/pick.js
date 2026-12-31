// Un choix sur place : une petite liste près du bouton, filtrable au clavier, et une question claire
// à la place de confirm(). Sur téléphone, la même liste monte du bas de l'écran.
import { icon } from "./icons.js";
import { norm } from "./mentions.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
let open = null; // une seule à la fois

/** Les options qui répondent à la recherche ; le début du nom passe devant. */
export function filterOptions(options, q) {
  const want = norm(q).trim();
  if (!want) return options;
  const score = (o) => {
    const n = norm(`${o.label} ${o.also ?? ""}`);
    return n.startsWith(want) ? 0 : n.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(want)) ? 1 : n.includes(want) ? 2 : 9;
  };
  return options.map((o, k) => ({ o, k, s: score(o) })).filter((x) => x.s < 9).sort((a, b) => a.s - b.s || a.k - b.k).map((x) => x.o);
}

export const closePick = () => open?.close();
export const pickOpen = () => Boolean(open);

function popup(anchor, cls, { onClose = () => {} } = {}) {
  open?.close();
  const box = document.createElement("div"), back = document.activeElement;
  box.className = `tk-pop ${cls}`;
  document.body.append(box);
  const outside = (e) => !box.contains(e.target) && close();
  function close({ focus = true } = {}) {
    if (open !== self) return;
    open = null;
    document.removeEventListener("pointerdown", outside, true);
    window.removeEventListener("resize", close);
    box.remove();
    if (focus) (back?.isConnected ? back : anchor?.isConnected ? anchor : null)?.focus?.({ preventScroll: true });
    onClose();
  }
  const self = { close };
  open = self;
  document.addEventListener("pointerdown", outside, true);
  window.addEventListener("resize", close);
  /** Sous le bouton s'il y a la place, sinon au-dessus ; jamais hors de l'écran. */
  const place = () => {
    if (innerWidth <= 640 || !anchor?.isConnected) return void box.classList.toggle("sheet", innerWidth <= 640);
    const r = anchor.getBoundingClientRect(), h = box.offsetHeight, w = box.offsetWidth, below = innerHeight - r.bottom - 12;
    box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
    box.style.top = `${below >= h || below > r.top ? Math.max(8, Math.min(r.bottom + 6, innerHeight - h - 8)) : Math.max(8, r.top - h - 6)}px`;
  };
  return { box, close, place };
}

/**
 * options : [{ value, label, html, group, hint, note, also }] (hint à droite, note dessous) ; value : le choix actuel (ou un Set si multi).
 * onPick(option) ; avec multi, la liste reste ouverte et chaque appui bascule un choix.
 * free(texte) → option : permet une valeur tapée (une date, un lien).
 */
export function pick(anchor, { title, options, value = null, multi = false, placeholder = "Filtrer…", free = null, search = options.length > 6 || Boolean(free), onPick, onClose }) {
  const { box, close, place } = popup(anchor, "tk-pick", { onClose });
  const on = (o) => (multi ? value.has(o.value) : o.value === value);
  box.classList.toggle("notes", options.some((o) => o.note));
  box.setAttribute("role", "dialog"), box.setAttribute("aria-label", title);
  box.innerHTML = `<header>${esc(title)}</header>${search ? `<label class="tk-find">${icon("search")}<input type="text" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" spellcheck="false" /></label>` : ""}<ul role="listbox" aria-label="${esc(title)}" tabindex="-1"></ul>`;
  const input = box.querySelector("input"), ul = box.querySelector("ul");
  let shown = [], at = Math.max(0, options.findIndex(on)), typed = "";
  function draw() {
    const q = input?.value ?? typed, extra = free?.(q.trim());
    shown = [...filterOptions(options, q), ...(extra ? [extra] : [])];
    at = Math.min(at, Math.max(0, shown.length - 1));
    let group = null;
    ul.innerHTML = shown.length ? shown.map((o, k) => {
      const head = !q && o.group && o.group !== group ? `<li class="tk-group" role="presentation">${esc((group = o.group))}</li>` : "";
      return `${head}<li role="option" data-n="${k}" class="${k === at ? "at" : ""}" aria-selected="${on(o)}">${o.html ?? ""}<span>${esc(o.label)}${o.hint ? `<small>${esc(o.hint)}</small>` : ""}${o.note ? `<em>${esc(o.note)}</em>` : ""}</span>${on(o) ? icon("check") : ""}</li>`;
    }).join("") : `<li class="tk-none">Aucun choix ne correspond.</li>`;
    ul.querySelector(".at")?.scrollIntoView({ block: "nearest" });
  }
  function choose(o) {
    if (!o) return;
    if (!multi) return close(), onPick(o);
    value.has(o.value) ? value.delete(o.value) : value.add(o.value);
    onPick(o, value.has(o.value));
    draw();
  }
  box.addEventListener("keydown", (e) => {
    e.stopPropagation(); // aucun raccourci de la page tant que la liste est ouverte
    if (e.key === "ArrowDown" || e.key === "ArrowUp") at = (at + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % (shown.length || 1);
    else if (e.key === "Enter" || (multi && e.key === " " && !input)) choose(shown[at]);
    else if (e.key === "Escape" || e.key === "Tab") close();
    else if (!input && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      const k = options.findIndex((o) => norm(o.label).startsWith(norm(e.key)));
      if (k >= 0) at = k;
    } else return;
    e.preventDefault();
    if (open) draw();
  });
  input?.addEventListener("input", () => ((at = 0), draw()));
  ul.addEventListener("pointermove", (e) => {
    const li = e.target.closest("[data-n]");
    if (li && Number(li.dataset.n) !== at) ul.querySelector(".at")?.classList.remove("at"), (at = Number(li.dataset.n)), li.classList.add("at");
  });
  ul.addEventListener("click", (e) => choose(shown[e.target.closest("[data-n]")?.dataset.n]));
  draw(), place();
  (input ?? ul).focus({ preventScroll: true });
  return close;
}

/** Une question avec ses réponses : [{ label, tone, run }], la plus sûre d'abord. Seule, une action qui ne se défait pas ne prend pas la main : c'est « Ne rien faire ». */
export function ask(anchor, { text, hint = "", choices, onClose }) {
  const { box, close, place } = popup(anchor, "tk-ask", { onClose });
  box.setAttribute("role", "alertdialog"), box.setAttribute("aria-label", text);
  box.innerHTML = `<p>${icon("circle-alert")}<span>${esc(text)}${hint ? `<small>${esc(hint)}</small>` : ""}</span></p><div>${choices.map((c, k) => `<button type="button" data-n="${k}" class="${c.tone ?? ""}">${esc(c.label)}</button>`).join("")}<button type="button" data-n="-1">Ne rien faire</button></div>`;
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-n]");
    if (b) close(), choices[b.dataset.n]?.run();
  });
  box.addEventListener("keydown", (e) => {
    e.stopPropagation();
    const all = [...box.querySelectorAll("button")], k = all.indexOf(document.activeElement);
    if (e.key === "Escape") close();
    else if (["ArrowRight", "ArrowDown", "Tab"].includes(e.key) && !e.shiftKey) all[(k + 1) % all.length].focus();
    else if (["ArrowLeft", "ArrowUp", "Tab"].includes(e.key)) all[(k - 1 + all.length) % all.length].focus();
    else return;
    e.preventDefault();
  });
  place();
  box.querySelector(choices.length > 1 ? "button" : '[data-n="-1"]').focus({ preventScroll: true });
}
