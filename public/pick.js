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

/** La fiche a pu se redessiner depuis l'appui : le même bouton, celui qui est à l'écran maintenant. */
export function onScreen(anchor) {
  const { k, id, n } = anchor?.dataset ?? {};
  if (!k || anchor.isConnected) return anchor;
  return document.querySelector(Object.entries({ k, id, n }).map(([name, v]) => (v === undefined ? "" : `[data-${name}="${CSS.escape(v)}"]`)).join("")) ?? anchor;
}

function popup(anchor, cls, { onClose = () => {} } = {}) {
  anchor = onScreen(anchor);
  open?.close();
  const box = document.createElement("div"), back = document.activeElement;
  box.className = `tk-pop ${cls}`;
  (anchor?.closest?.("dialog[open]") ?? document.body).append(box); // derrière une fenêtre ouverte, rien ne se voit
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
  box.innerHTML = `<header>${esc(title)}</header>${search ? `<label class="tk-find">${icon("search")}<input type="text" role="combobox" aria-expanded="true" aria-controls="tk-choices" aria-autocomplete="list" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" autocomplete="off" spellcheck="false" /></label>` : ""}<ul id="tk-choices" role="listbox" aria-label="${esc(title)}"${multi ? ' aria-multiselectable="true"' : ""} tabindex="-1"></ul><p class="sr" role="status"></p>`;
  const input = box.querySelector("input"), ul = box.querySelector("ul"), count = box.querySelector("[role=status]");
  // Le curseur reste dans le champ : c'est lui qui dit au lecteur d'écran quelle ligne est visée.
  const aim = () => (input ?? ul).setAttribute("aria-activedescendant", shown.length ? `tk-choice-${at}` : "");
  let shown = [], at = Math.max(0, options.findIndex(on)), typed = "";
  function draw() {
    const q = input?.value ?? typed, extra = free?.(q.trim());
    shown = [...filterOptions(options, q), ...(extra ? [extra] : [])];
    at = Math.min(at, Math.max(0, shown.length - 1));
    let group = null;
    ul.innerHTML = shown.length ? shown.map((o, k) => {
      const head = !q && o.group && o.group !== group ? `<li class="tk-group" role="presentation">${esc((group = o.group))}</li>` : "";
      return `${head}<li role="option" id="tk-choice-${k}" data-n="${k}" class="${k === at ? "at" : ""}" aria-selected="${on(o)}">${o.html ?? ""}<span>${esc(o.label)}${o.hint ? `<small>${esc(o.hint)}</small>` : ""}${o.note ? `<em>${esc(o.note)}</em>` : ""}</span>${on(o) ? icon("check") : ""}</li>`;
    }).join("") : `<li class="tk-none" role="presentation">Aucun choix ne correspond.</li>`;
    aim();
    const says = !q ? "" : shown.length ? `${shown.length} choix` : "Aucun choix ne correspond.";
    if (count.textContent !== says) count.textContent = says;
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
    if (li && Number(li.dataset.n) !== at) ul.querySelector(".at")?.classList.remove("at"), (at = Number(li.dataset.n)), li.classList.add("at"), aim();
  });
  ul.addEventListener("click", (e) => choose(shown[e.target.closest("[data-n]")?.dataset.n]));
  draw(), place();
  (input ?? ul).focus({ preventScroll: true });
  return close;
}

/**
 * Une valeur à taper, déjà remplie avec celle d'avant : Entrée enregistre, « Vider » est à part.
 * read(texte) → { value } ou { why } ; `lines` : une valeur par ligne (alors Ctrl + Entrée). `verb` et `tone` : le bouton,
 * quand il fait autre chose qu'enregistrer.
 */
export function typeIn(anchor, { title, value = "", placeholder = "", lines = false, hint = "", verb = "Enregistrer", tone = "primary", read, onSave, onClear = null }) {
  const { box, close, place } = popup(anchor, "tk-ask tk-type");
  box.setAttribute("role", "dialog"), box.setAttribute("aria-label", title);
  box.innerHTML = `<form><label><b>${esc(title)}</b>${lines ? `<textarea rows="4" maxlength="1000"></textarea>` : `<input type="text" maxlength="1000" autocomplete="off" />`}</label>${hint ? `<small class="muted">${esc(hint)}</small>` : ""}<p class="error" role="alert" hidden></p>
    <div><button type="submit" class="${tone}">${esc(verb)}</button>${onClear ? `<button type="button" data-clear>Vider</button>` : ""}<button type="button" data-quit>Ne rien changer</button></div></form>`;
  const form = box.firstChild, field = form.querySelector("input, textarea"), error = form.querySelector(".error");
  (field.value = value), (field.placeholder = placeholder);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const got = read(field.value.trim());
    if (got.why) return (error.hidden = false), (error.textContent = got.why), place(), field.focus();
    close(), onSave(got.value);
  });
  form.querySelector("[data-clear]")?.addEventListener("click", () => (close(), onClear()));
  form.querySelector("[data-quit]").addEventListener("click", () => close());
  box.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") e.preventDefault(), close();
    else if (lines && e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.preventDefault(), form.requestSubmit();
  });
  place(), field.focus({ preventScroll: true }), field.select();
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
