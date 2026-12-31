// Le bureau 3D, chargé dès l'ouverture ou seulement quand on le demande (téléphone, « Accueil sans 3D »).
//
// En attendant, app.js parle à une doublure : elle retient les réglages, met les gestes de côté, et répond
// par des valeurs calmes. Quand la vue 3D s'affiche, office3d.js se charge et reçoit tout ce qu'il a manqué.
// Si la 3D ne vient pas (fichier manquant, pas de carte graphique), la doublure reste et le reste marche.
import { keep, kept } from "./kept.js";
import { isMuslim, setMuslim } from "./muslim.js";
import { DOZE_KEY } from "./pace.js";
import { createRites } from "./rites.js";
import { savedSeason, seasonLook } from "./season.js";

const START = "painel-accueil";
export const STARTS = { auto: "Selon l’écran", bureau: "Le bureau en 3D", accueil: "L’accueil sans 3D" };
export const startMode = () => (STARTS[kept(START)] ? kept(START) : "auto");
export const setStartMode = (v) => keep(START, STARTS[v] ? v : "auto");
/** Décidé dans index.html avant le premier affichage, pour ne rien charger de trop. */
export const startsLight = () => document.documentElement.dataset.start === "accueil";

// Réglages : seule la dernière valeur compte.
const STATE = ["setHour", "setSeason", "setWeather", "setSchedules", "setGarden", "setFilter", "setSelected", "setCampus", "update"];
// Gestes : ils n'ont de sens qu'en 3D, donc ils la font venir.
const GESTURES = ["goTo", "walk", "setMode", "focus", "focusSchedule", "follow", "showRite", "focusBuilding", "setBehind"];
// Sans objet tant que rien n'est dessiné.
const QUIET = ["highlight", "visit", "clearVisits", "unfollow", "hold", "refreshWear", "refreshVerses", "refreshMe", "replay"];
const LEVELS = { eco: "eco", legere: "legere", belle: "belle", maximale: "maximale", leve: "legere" };

/** build(host, handlers) crée le vrai bureau : celui d'office3d.js, ou un faux pour les essais. */
export function createStandIn(host, handlers, build) {
  let real = null, coming = null, paused = true;
  const state = new Map(), gestures = [], rites = createRites();
  let campus = { mode: "sede", key: null, groupBy: "machine" };

  const standIn = {
    ready: false,
    /** Charge le bureau. Une panne de réseau se rattrape : le prochain essai recommence. */
    load() {
      if (real) return Promise.resolve(real);
      host.classList.add("coming");
      return (coming ??= build(host, handlers, { rites }).then((office) => {
        const { onPlace } = handlers;
        for (const [name, args] of state) office[name](...args);
        real = office;
        for (const [name, args] of gestures.splice(0)) office[name](...args);
        office.setPaused(paused);
        host.classList.remove("coming");
        onPlace?.();
        return office;
      }).catch((e) => {
        coming = null, gestures.length = 0;
        host.classList.remove("coming");
        handlers.onFail?.(e); // une fois par essai, même si plusieurs gestes l'attendaient
        throw e;
      }));
    },
    setPaused(on) {
      paused = Boolean(on);
      if (!paused) standIn.load().catch(() => {});
    },
    setMuslim: (on) => setMuslim(on),
    refreshRites: () => rites.refresh(),
    setQuality: (q) => keep("painel-qualidade", q),
    setDoze: (v) => keep(DOZE_KEY, v),
    setTheme: (t) => keep("painel-tema", t),
    setMiniature: (on) => keep("painel-maquette", on ? "oui" : "non"),
    places: () => [], ears: () => null, film: () => null,
    rites,
    // Les petites scènes attendent un public ; ce qui dépend de leur réponse reste vrai.
    delights: { ended() {}, nameOf: () => "", pet() {}, visit: () => false, choose() {}, surprise: () => false, deliver: () => false, celebrate: () => false, nap: () => false },
    get quality() {
      return LEVELS[kept("painel-qualidade")] ?? "belle";
    },
    get theme() {
      return ["premium", "classico", "minimal"].includes(kept("painel-tema")) ? kept("painel-tema") : "premium";
    },
    get miniature() {
      return kept("painel-maquette") === "oui";
    },
    get season() {
      return seasonLook(state.get("setSeason")?.[0] ?? savedSeason()).name;
    },
    get hour() {
      return state.get("setHour")?.[0] ?? (isMuslim() ? rites.hour : new Date().getHours());
    },
    get campus() {
      return campus;
    },
    place: "tout", mode: "interior", walking: false, behind: false, following: null, rooms: new Map(), rows: 0, cats: [], buildings: [], labels: null,
  };
  for (const name of STATE) standIn[name] = (...args) => {
    // Deux réglages partiels du bâtiment se complètent, comme dans le vrai bureau.
    if (name === "setCampus") campus = { ...campus, ...args[0] }, (args = [campus]);
    state.delete(name), state.set(name, args);
  };
  for (const name of GESTURES) standIn[name] = (...args) => {
    gestures.push([name, args]);
    standIn.load().catch(() => {});
    return true;
  };
  for (const name of QUIET) standIn[name] = () => {};

  return new Proxy(standIn, {
    get(_, name) {
      if (!real || name === "load") return standIn[name];
      return name === "ready" ? true : real[name];
    },
    has: (_, name) => name in (real ?? standIn),
  });
}

const build = (host, handlers, given) => import("./office3d.js").then((m) => m.createOffice(host, handlers, given));
/** La doublure tout de suite ; le vrai bureau prend sa place dès qu'on lui demande de dessiner. */
export const openOffice = (host, handlers) => createStandIn(host, handlers, build);
