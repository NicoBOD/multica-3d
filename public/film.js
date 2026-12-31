// Réunion filmée : la caméra va sur la personne qui parle, avec ce qu'elle a écrit en sous-titre.
// Les paroles sont les vrais messages du ticket ; les nouveaux s'ajoutent tant que la fenêtre est ouverte.
import { icon } from "./icons.js";
import { holdFocus, keepFocus } from "./keep-focus.js";
import { LOCALE, TZ } from "./locale.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const MAX = 210;

/** Coupe un long message en sous-titres, aux fins de phrase quand c'est possible. */
export function subtitles(text, max = MAX) {
  const out = [];
  let line = "";
  const push = () => (line.trim() && out.push(line.trim()), (line = ""));
  for (const part of String(text ?? "").replace(/\s+/g, " ").trim().match(/[^.!?…]+(?:[.!?…]+(?=\s|$)|$|[.!?…]+)\s*/g) ?? []) {
    if (line && (line + part).trim().length > max) push();
    if (part.trim().length <= max) line += part;
    else for (const word of part.split(" ")) {
      if ((`${line} ${word}`).trim().length > max) push();
      line += `${line && !line.endsWith(" ") ? " " : ""}${word}`;
    }
  }
  push();
  return out;
}
/** Temps de lecture d'un sous-titre, en secondes. */
export const readingTime = (text) => Math.min(14, Math.max(2.8, 1 + text.length / 16));

export function createFilm(el, { api, office, onOpen, onClose, onMinutes, toast }) {
  const TRIES = 12; // une personne en chemin vers sa chaise : on la recadre pendant 18 s au plus
  let id = null, meeting = null, takes = [], i = 0, playing = true, noRoom = false, timer = null, poll = null, aiming = null, known = 0, shot = 0, lastSpeaker = null, back = () => {}; // back : rend la main à ce qui l'avait
  let seen = new Set(); // messages déjà ajoutés

  /** Ajoute les messages pas encore vus ; renvoie combien. */
  function add(messages) {
    const fresh = messages.filter((m) => !seen.has(m.id));
    for (const m of fresh) {
      seen.add(m.id);
      takes.push(...subtitles(m.text).map((text, n) => ({ text, n, message: known, name: m.name, agentId: m.agentId, at: m.at })));
      known++;
    }
    return fresh.length;
  }

  async function open(meetingId) {
    const fresh = el.hidden;
    if (fresh) (back = holdFocus()), onOpen();
    clearTimeout(timer), clearTimeout(aiming), clearInterval(poll);
    [id, meeting, takes, i, known, playing, lastSpeaker, seen] = [meetingId, null, [], 0, 0, true, null, new Set()];
    el.hidden = false;
    document.body.classList.add("filming");
    noRoom = office.film(id) === null;
    render();
    if (fresh) el.focus({ preventScroll: true });
    try {
      const json = await api(`/api/meetings/${meetingId}/thread`);
      if (id !== meetingId) return;
      meeting = json.meeting;
      add(json.messages);
      poll = setInterval(more, 12_000);
      show();
    } catch (e) {
      toast(`Réunion illisible : ${e.message}`, false);
      close();
    }
  }
  async function more() {
    const mine = id, json = await api(`/api/meetings/${mine}/thread`).catch(() => null);
    if (!json || id !== mine) return;
    const waiting = i >= takes.length;
    if (!add(json.messages)) return;
    if (waiting) show();
    else render();
  }

  /** Cadre la personne qui parle ; si elle marche encore vers sa chaise, on montre la salle et on réessaie. */
  function aim(take, n, tries = 0) {
    clearTimeout(aiming);
    const seated = office.film(id, take.agentId, n, tries > 0);
    noRoom = seated === null;
    if (seated === false && tries < TRIES) aiming = setTimeout(() => id && takes[i]?.message === take.message && aim(take, n, tries + 1), 1500);
  }
  /** Montre la prise i : la caméra bouge quand la parole change de personne. */
  function show() {
    clearTimeout(timer);
    const take = takes[i];
    if (!take) office.film(id), (lastSpeaker = null);
    else if (lastSpeaker !== take.message) aim(take, shot++), (lastSpeaker = take.message);
    render();
    if (take && playing) timer = setTimeout(() => (i++, show()), readingTime(take.text) * 1000);
  }
  function go(step) {
    // Reculer : au début du message, puis au message précédent.
    if (step < 0) {
      const cur = takes[Math.min(i, takes.length - 1)], first = takes.findIndex((x) => x.message === cur?.message);
      const target = i > first && i < takes.length ? first : takes.findIndex((x) => x.message === takes[Math.max(0, first - (i < takes.length ? 1 : 0))]?.message);
      i = Math.max(0, target);
    } else {
      const next = takes.findIndex((x, k) => k > i && x.message !== takes[i]?.message);
      i = next < 0 ? takes.length : next;
    }
    show();
  }

  function render() {
    const take = takes[i], end = meeting && !take;
    // Les cadres restent : la zone lue à voix haute annonce la suite, et le bouton utilisé garde le focus.
    if (!el.firstChild) el.innerHTML = `<div class="fm-top"></div><div class="fm-sub" aria-live="polite"></div><div class="fm-ctl"><div class="fm-keys"></div><span class="muted small fm-count"></span></div>`;
    const fill = (part, html) => {
      const box = el.querySelector(part);
      if (box.drawn !== html) (box.drawn = html), (box.innerHTML = html);
    };
    keepFocus(el, () => {
      fill(".fm-top", `<span class="fm-title">${meeting ? `<b>${esc(meeting.identifier ?? "Réunion")}</b> ${esc(meeting.title)}` : "Ouverture de la réunion…"}</span>
        <button type="button" data-fm="minutes" ${meeting && takes.length ? "" : "disabled"}>${icon("file-text")} Compte rendu</button>
        <button type="button" class="icon-btn" data-fm="close" aria-label="Quitter la réunion" title="Quitter la réunion">${icon("x")}</button>`);
      fill(".fm-sub", `${take ? `<b>${esc(take.name)}</b><small>${esc(new Date(take.at).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" }))}</small><p>${esc(take.text)}</p>`
        : end ? `<p>${takes.length ? "Tout a été dit pour l’instant. La suite s’affichera ici." : "Personne n’a encore écrit. Les messages s’afficheront ici dès leur arrivée."}</p>` : ""}${noRoom ? `<p class="fm-note">Cette réunion est hors de la vue actuelle. Pour voir la salle, retire le filtre des agents ou choisis « Siège » dans Réglages, Bâtiment.</p>` : ""}`);
      fill(".fm-keys", `<button type="button" class="icon-btn" data-fm="prev" aria-label="Message précédent" title="Message précédent" ${takes.length && i > 0 ? "" : "disabled"}>${icon("skip-back")}</button>
        <button type="button" class="primary rp-play" data-fm="play" aria-label="${playing && take ? "Pause" : "Lecture"}" ${takes.length ? "" : "disabled"}>${icon(playing && take ? "pause" : "play")}</button>
        <button type="button" class="icon-btn" data-fm="next" aria-label="Message suivant" title="Message suivant" ${take ? "" : "disabled"}>${icon("skip-forward")}</button>`);
      fill(".fm-count", takes.length ? `Message ${Math.min(known, (take?.message ?? known - 1) + 1)} sur ${known}` : "");
    }, '[data-fm="play"]', '[data-fm="close"]');
  }
  el.addEventListener("click", (e) => {
    const act = e.target.closest("[data-fm]")?.dataset.fm;
    if (!act) return;
    if (act === "close") return close();
    if (act === "minutes") {
      playing = false;
      show();
      return onMinutes(id);
    }
    if (act === "play") {
      if (i >= takes.length) (i = 0), (playing = true), (lastSpeaker = null);
      else playing = !playing;
      show();
    } else go(act === "prev" ? -1 : 1);
  });

  function close() {
    if (el.hidden) return;
    clearTimeout(timer), clearTimeout(aiming), clearInterval(poll);
    id = null;
    const inside = el.contains(document.activeElement);
    el.hidden = true;
    document.body.classList.remove("filming");
    office.film(null);
    onClose();
    if (inside) back();
  }
  return {
    open, close,
    get active() {
      return !el.hidden;
    },
  };
}
