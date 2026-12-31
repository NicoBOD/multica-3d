// Verset du jour (mode muslim) : le texte du cadre de la salle de prière, et la fenêtre pour le lire.
import { closeOutside } from "./dismiss.js";
import { icon } from "./icons.js";
import { keepFocus } from "./keep-focus.js";
import { LOCALE } from "./locale.js";
import { civil } from "./prayer.js";
import { settings } from "./rites.js";
import { SOURCE } from "./verses-data.js";
import { arabicOf, frenchOf, verseOf } from "./verses.js";

const DAY = 86_400_000;
const ARABIC = '"Amiri","Amiri Quran","Scheherazade New","Scheherazade","Noto Naskh Arabic","Traditional Arabic",serif';
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

let french = null, asked = null, lost = false; // { translator, verses } ; lost : la lecture a échoué
const watchers = new Set();
/** Demande la traduction au serveur, une seule fois. Après un échec, la prochaine demande réessaie. */
export function loadFrench() {
  asked ??= fetch("/api/verses").then((r) => (r.ok ? r.json() : null)).catch(() => null).then((t) => {
    french = t?.verses ? t : null;
    lost = !t;
    asked = t ? true : null;
    for (const f of watchers) f();
  });
  return asked;
}
export const today = (shift = 0) => verseOf(civil(Date.now() + shift * DAY, settings.place.tz));

/** Coupe un texte en lignes de moins de max pixels. */
function wrap(x, text, max) {
  const lines = [];
  let line = "";
  for (const w of text.split(" ")) {
    const next = line ? `${line} ${w}` : w;
    if (line && x.measureText(next).width > max) lines.push(line), (line = w);
    else line = next;
  }
  return lines.concat(line);
}
/** Plus grande taille à laquelle le texte tient dans la place donnée. */
function fit(x, text, font, max, height, big, small, leading) {
  for (let size = big; ; size -= 3) {
    x.font = font(size);
    const lines = wrap(x, text, max);
    if (lines.length * size * leading <= height || size <= small) return { lines, size, step: size * leading };
  }
}
/** Dessine le passage du jour sur le cadre. Ne redessine que s'il a changé. */
export function drawVerse(board) {
  const p = today(), fr = frenchOf(p, french?.verses), sig = p.ref + Boolean(fr);
  if (sig === board.sig) return;
  board.sig = sig;
  const x = board.canvas.getContext("2d"), { width: w, height: h } = board.canvas;
  x.direction = "ltr";
  x.fillStyle = "#fbf4e2", x.fillRect(0, 0, w, h);
  x.strokeStyle = "#1f5a41", x.lineWidth = 14, x.strokeRect(30, 30, w - 60, h - 60);
  x.strokeStyle = "#c99a3a", x.lineWidth = 5, x.strokeRect(50, 50, w - 100, h - 100);
  for (const [cx, cy] of [[50, 50], [w - 50, 50], [50, h - 50], [w - 50, h - 50]])
    for (const turn of [0, Math.PI / 4]) x.save(), x.translate(cx, cy), x.rotate(turn), (x.fillStyle = "#c99a3a"), x.fillRect(-17, -17, 34, 34), x.restore();
  x.textAlign = "center", x.textBaseline = "middle";
  const max = w - 230, top = 105, foot = h - 118, ar = fit(x, arabicOf(p), (s) => `${s}px ${ARABIC}`, max, fr ? (foot - top) * 0.56 : foot - top - 40, 104, 40, 1.72);
  const tr = fr && fit(x, fr, (s) => `${s}px Georgia, "Noto Serif", serif`, max, foot - top - ar.lines.length * ar.step - 50, 46, 22, 1.36);
  let y = top + (foot - top - ar.lines.length * ar.step - (tr ? tr.lines.length * tr.step + 50 : 0)) / 2;
  x.fillStyle = "#17372a", x.font = `${ar.size}px ${ARABIC}`, x.direction = "rtl";
  for (const l of ar.lines) x.fillText(l, w / 2, y + ar.step / 2), (y += ar.step);
  x.direction = "ltr";
  if (tr) {
    x.fillStyle = "#c99a3a", x.fillRect(w / 2 - 90, y + 22, 180, 4), (y += 50);
    x.fillStyle = "#3c4438", x.font = `${tr.size}px Georgia, "Noto Serif", serif`;
    for (const l of tr.lines) x.fillText(l, w / 2, y + tr.step / 2), (y += tr.step);
  }
  x.fillStyle = "#1f5a41", x.font = "600 34px system-ui, sans-serif";
  x.fillText(p.ref, w / 2, h - 92);
  board.tex.needsUpdate = true;
}

/** Fenêtre de lecture. onChange : la traduction vient d'arriver, le cadre est à redessiner. */
export function createVerse({ onChange = () => {} } = {}) {
  const dlg = document.createElement("dialog");
  dlg.className = "verse-dlg";
  dlg.setAttribute("aria-label", "Verset du jour");
  document.body.appendChild(dlg);
  let shift = 0;
  watchers.add(() => (onChange(), dlg.open && render()));

  /** La traduction peut arriver après l'ouverture : le bouton utilisé garde la main. */
  const render = () => keepFocus(dlg, draw, '[data-v="next"]');
  function draw() {
    const p = today(shift), fr = frenchOf(p, french?.verses);
    const day = new Date(Date.now() + shift * DAY).toLocaleDateString(LOCALE, { timeZone: settings.place.tz, weekday: "long", day: "numeric", month: "long" });
    dlg.innerHTML = `<header><div><h2>Verset du jour</h2><p>${shift ? esc(day) : "Aujourd’hui"}</p></div><button type="button" class="close" data-v="close" aria-label="Fermer">${icon("x")}</button></header>
      <blockquote><p lang="ar" dir="rtl">${esc(arabicOf(p))}</p>${fr ? `<p class="fr">${esc(fr)}</p>` : ""}<footer>${esc(p.ref)}</footer></blockquote>
      ${fr ? "" : asked !== true && !lost ? `<p class="v-note">Lecture de la traduction…</p>` : lost ? `<p class="v-note">La traduction n’a pas pu être lue. Ferme cette fenêtre et rouvre-la pour réessayer.</p>` : `<p class="v-note">La traduction française n’est pas installée. Lance <code>npm run traduction</code> dans le dossier du projet pour l’ajouter.</p>`}
      <div class="v-nav"><button type="button" data-v="prev">${icon("chevron-left")} Jour précédent</button>${shift ? `<button type="button" data-v="today">Aujourd’hui</button>` : ""}<button type="button" data-v="next">Jour suivant ${icon("chevron-right")}</button></div>
      <p class="v-note">Arabe : <a href="${esc(SOURCE.page(p.page))}" target="_blank" rel="noopener">${esc(SOURCE.label)}</a>, vérifié avec <a href="${esc(SOURCE.textUrl)}" target="_blank" rel="noopener">${esc(SOURCE.text)}</a>.${fr ? ` Traduction : ${esc(french.translator)}.` : ""}</p>`;
  }
  closeOutside(dlg);
  dlg.addEventListener("click", (e) => {
    const act = e.target.closest("[data-v]")?.dataset.v;
    if (!act) return;
    if (act === "close") return dlg.close();
    shift = act === "today" ? 0 : shift + (act === "next" ? 1 : -1);
    render();
  });
  return {
    open() {
      shift = 0;
      loadFrench();
      render();
      if (!dlg.open) dlg.showModal();
    },
  };
}
