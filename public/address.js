// L'adresse de la page dit tout ce que l'on regarde : #v= page, #m= rubrique, #p= bâtiment, #a= agent, #s= tâche planifiée, #t= ticket.
// Elle s'écrit ici et nulle part ailleurs, à partir de l'état complet. Une seule règle pour « Retour » : ouvrir quelque
// chose ajoute une étape, le refermer reprend la précédente, et un réglage (le bâtiment) n'en ajoute pas.
import { openedPlace } from "./recent.js";

const KEYS = { view: "v", place: "m", building: "p", agent: "a", sched: "s", ticket: "t" };

export function parse(hash) {
  const h = new URLSearchParams(hash.replace(/^#/, ""));
  // #t ou #t=1 : « À toi de jouer » ; #t=question:… : ce point ; #t=ABC-123 : ce ticket.
  const t = h.has("t") ? h.get("t") || "1" : null, point = t === "1" || t?.includes(":");
  const [section, task] = (h.get("m") ?? "").split("/"), old = section === "planifiees" && task; // une tâche planifiée avait là sa page : elle n'a plus qu'une fiche
  return { agent: h.get("a"), sched: h.get("s") ?? (old || null), building: h.get("p"), view: h.get("v"), place: old ? section : h.get("m"), todo: point ? t : null, ticket: point ? null : t };
}
/** base : la vue d'ouverture de cet écran. Elle ne s'écrit pas, sauf avec un bâtiment, qui sinon ouvrirait la 3D. */
export function format(state, base) {
  const h = new URLSearchParams();
  for (const [name, key] of Object.entries(KEYS)) {
    const v = state[name];
    if (!v || (name === "view" && v === base && !state.building) || (name === "place" && state.view !== "multica")) continue;
    h.set(key, v);
  }
  return h.size ? `#${h}` : "";
}
/** De `was` à `next` : « same », « replace », « push » (une étape de plus) ou « back » (reprendre l'étape `from`). */
export function step(was, next, from, base) {
  if (was === next) return "same";
  const seen = (hash) => (({ view, ...rest }) => ({ ...rest, view: view ?? base }))(parse(hash)), a = seen(was), b = seen(next), here = (h) => [h.view, h.place, h.agent, h.sched, h.ticket].join("\n");
  if (here(a) === here(b)) return "replace";
  // Refermé : la même page, avec quelque chose en moins.
  const up = b.place === a.place || Boolean(b.place && a.place?.startsWith(`${b.place}/`));
  if (a.view !== b.view || !up || ["agent", "sched", "ticket"].some((k) => b[k] && b[k] !== a[k])) return "push";
  return from === next ? "back" : "replace";
}

let app = null, place = "", ticket = null, names = {};
let at = { n: 0, hash: "", from: null }, foreign = true; // foreign : cette adresse vient d'un lien, d'un favori ou du clavier
let soon = false, held = 0, swap = false, leaving = false;

/** Quelque chose s'est ouvert ou fermé : l'adresse suit, une fois tout le geste fini. */
export function changed() {
  if (soon) return;
  soon = true;
  queueMicrotask(write);
}
/** Le temps qu'un écran arrive, l'adresse attend : écrite trop tôt, elle dirait l'endroit d'avant. */
export function during(work) {
  held++;
  const done = () => (held--, changed());
  return Promise.resolve(work).then(done, done);
}
/** Le prochain changement ne vient pas de la personne : il remplace l'étape au lieu d'en ajouter une. */
export const instead = () => (swap = true);
export const canBack = () => at.n > 0;

function write() {
  soon = false;
  if (!app || held || leaving) return;
  const next = format({ ...app.state(), place, ticket }, app.base), how = step(at.hash, next, at.n ? at.from : null, app.base);
  document.title = [...new Set([names.ticket, ...app.title(names.place), "Multica 3D"])].filter(Boolean).join(" · ");
  if (how === "back" && !swap && !foreign) {
    leaving = true;
    setTimeout(() => leaving && ((leaving = false), instead(), write()), 1500); // un navigateur qui ne recule pas : l'adresse se corrige sur place
    return history.back();
  }
  const push = how === "push" && !swap && !foreign;
  if (push) at = { n: at.n + 1, hash: next, from: at.hash };
  else at.hash = next;
  if (how !== "same" || foreign) history[push ? "pushState" : "replaceState"]({ n: at.n, from: at.from }, "", next || location.pathname + location.search);
  swap = foreign = false;
  app.onStep();
}

/**
 * state() rend { view, agent, sched, building } ; title(nom) les mots de l'onglet, du plus précis au plus large ;
 * go(adresse, { all }) ouvre ce qu'elle dit (all : ce qu'elle ne dit pas se referme) ; onPlace(rubrique) : on en change.
 */
export function startAddress(given) {
  app = given;
  const mine = history.state?.n !== undefined;
  at = { n: 0, from: null, ...history.state, hash: location.hash }, foreign = !mine;
  addEventListener("popstate", () => {
    const was = at.hash, kept = history.state?.n !== undefined;
    foreign = !kept;
    at = kept ? { ...history.state, hash: location.hash } : { n: at.n + 1, from: was, hash: location.hash };
    if (leaving) return (leaving = false), write();
    instead(); // on suit l'historique : si l'écran ne peut pas s'ouvrir tel quel, l'étape se corrige sans en ajouter ni en sauter une
    const h = parse(location.hash), over = foreign && (h.ticket || h.todo) && !h.view && !h.agent && !h.sched && !h.building;
    during(app.go(h, { all: !over, foreign })); // « #t=ABC-123 » cliqué dans un texte s'ouvre par-dessus l'écran où l'on est
  });
  during(app.go(parse(location.hash), { all: false, foreign: true }));
}

/** La fiche ticket ouverte. same : c'est le même, sous son vrai numéro. */
export function setTicket(id, { name = "", same = false } = {}) {
  if (same && ticket && ticket !== id) swap = true;
  ticket = id, names.ticket = name;
  changed();
}
export const openTicket = () => ticket;
/** La rubrique ouverte dans la vue « Multica » : tickets/<id>/<onglet>. */
export function setPlace(next) {
  const item = (p) => p.split("/").slice(0, 2).join("/");
  if (item(next) !== item(place)) (names.place = ""), place && app?.onPlace(next); // un autre onglet du même élément n'est pas un départ, la première rubrique ouverte non plus
  place = next;
  openedPlace(next);
  changed();
}
export const openPlace = () => place;
/** Le nom de l'élément ouvert dans une rubrique, pour l'onglet du navigateur. */
export const setPlaceName = (name) => ((names.place = name), changed());
