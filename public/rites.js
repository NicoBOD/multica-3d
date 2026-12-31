// Le rythme des prières dans la scène : heures réelles de la ville choisie, ou aperçu lancé par un bouton.
// Aucune 3D ici : seulement « que se passe-t-il maintenant, où, et depuis combien de secondes ? ».
import { PRAYER, TZ } from "./locale.js";
import { BETWEEN, salat } from "./poses.js";
import { PLACES, PRAYERS, addPlace, defaultPlace, defaultShift, moment, placeNamed, sceneHour } from "./prayer.js";

const store = globalThis.localStorage ?? { getItem: () => null, setItem() {}, removeItem() {} };
const read = (k) => store.getItem(`painel-priere-${k}`);
const write = (k, v) => (v == null ? store.removeItem(`painel-priere-${k}`) : store.setItem(`painel-priere-${k}`, String(v)));
const oneOf = (v, list) => (list.includes(v) ? v : list[0]);

addPlace(PRAYER);
/** Réglages de ce navigateur. */
export const settings = {
  get place() {
    return placeNamed(read("ville")) ?? defaultPlace(PRAYER?.name, TZ);
  },
  set place(name) {
    write("ville", name);
  },
  /** Vrai si rien ne désigne la ville : ni choix, ni réglage du serveur, ni fuseau connu. On montre alors La Mecque. */
  get guessed() {
    return !placeNamed(read("ville")) && !placeNamed(PRAYER?.name) && !PLACES.some((p) => p.tz === TZ);
  },
  /** Décalage de la date hégirienne, en jours. */
  get shift() {
    const n = Number(read("jour") ?? NaN);
    return Number.isInteger(n) && Math.abs(n) <= 2 ? n : defaultShift(this.place);
  },
  set shift(n) {
    write("jour", n);
  },
  /** Entre deux prières : "varie" (lecture du Coran, invocations et prière), "coran", "invocations" ou "continu" (la prière en boucle). */
  get between() {
    return oneOf(read("entre"), BETWEEN);
  },
  set between(v) {
    write("entre", v);
  },
  /** Décorations : "auto" (selon le calendrier), "ramadan", "aid" ou "aucune". */
  get decor() {
    return oneOf(read("decor"), ["auto", "ramadan", "aid", "aucune"]);
  },
  set decor(v) {
    write("decor", v);
  },
  /** Appel à la prière sonore : coupé par défaut. */
  get sound() {
    return read("appel") === "oui";
  },
  set sound(on) {
    write("appel", on ? "oui" : "non");
  },
};

const FOUR = { id: "dhuhr", label: "Dohr", rakaa: 4 }, MAGHRIB = PRAYERS.find((p) => p.id === "maghrib");
/** Aperçus : les mêmes scènes qu'en vrai, en plus court. Durées en secondes. */
export const PREVIEWS = {
  priere: { label: "Une prière", icon: "mosque", hour: null, prayer: FOUR, steps: [["wudu", 54], ["prayer", salat(4).length + 22]] },
  vendredi: { label: "Prière du vendredi", icon: "users", hour: 12.4, prayer: { id: "dhuhr", label: "Prière du vendredi", rakaa: 2, friday: true }, steps: [["khutba", 60], ["prayer", salat(2).length + 16]] },
  iftar: { label: "Rupture du jeûne", icon: "sunset", hour: 17.75, season: "ramadan", prayer: MAGHRIB, steps: [["iftar", 60], ["wudu", 48], ["prayer", salat(3).length + 14], ["repas", 60]] },
  couscous: { label: "Couscous du vendredi", icon: "soup", hour: 13.1, prayer: null, steps: [["couscous", 90]] },
  cercle: { label: "Cercle de science", icon: "book-open", hour: 18.7, prayer: null, steps: [["cercle", 90]] },
  aid: { label: "Matin de l’Aïd", icon: "star", hour: 8.2, season: "fitr", prayer: { id: "aid", label: "Prière de l’Aïd", rakaa: 2 }, steps: [["prayer", salat(2).length + 30], ["khutba", 50]] },
};

const WHERE = { wudu: "ablutions", iftar: "table", repas: "table", couscous: "table", tarawih: "salle", cercle: "cercle" };
/** Ce que font les agents, en quelques mots. */
export const PHASES = { wudu: "Ablutions", iftar: "Rupture du jeûne", khutba: "Sermon à la grande mosquée", prayer: "Prière en cours", repas: "Repas d’iftar", tarawih: "Prière de tarawih", couscous: "Couscous du vendredi", cercle: "Cercle de science" };

/** clock = heure actuelle en ms (remplacée dans les tests). */
export function createRites({ clock = Date.now } = {}) {
  let preview = null; // { id, start }
  let cache = null, cachedAt = 0;
  const tickets = new Map(); // ordre de passage aux ablutions, par bâtiment
  let ticketsFor = "";

  function previewState(now) {
    if (!preview) return null;
    const def = PREVIEWS[preview.id];
    let left = (now - preview.start) / 1000;
    for (const [phase, len] of def.steps) {
      if (left < len) return { phase, elapsed: left, len, since: now - left * 1000, prayer: def.prayer, preview: preview.id };
      left -= len;
    }
    preview = null; // terminé : retour à l'heure réelle
    return null;
  }

  /** L'instant présent : { phase, elapsed, len, prayer, where, season, next, hijri, times, preview… }. */
  function state() {
    const now = clock();
    if (!cache || now - cachedAt > 1000 || now < cachedAt) {
      const { decor, place, shift } = settings;
      cache = { ...moment(now, place, { shift }), place, between: settings.between };
      // Le dernier soir du Ramadan, ses tables restent dressées jusqu'à la fin du repas ; celles de l'Aïd viennent après.
      const iftar = cache.fasted && cache.prayer?.id === "maghrib";
      cache.decor = decor === "auto" ? (iftar ? "ramadan" : cache.season) : decor === "aucune" ? null : decor === "aid" ? "fitr" : "ramadan";
      cachedAt = now;
    }
    const s = { ...cache, elapsed: cache.phase ? (now - cache.since) / 1000 : 0, len: cache.phase ? (cache.until - cache.since) / 1000 : 0, preview: null };
    const p = previewState(now);
    if (p) Object.assign(s, p, { decor: PREVIEWS[p.preview].season ?? s.decor });
    // Tables dressées dans le patio : couscous le vendredi, sinon selon le calendrier.
    s.table = s.phase === "couscous" || (s.friday && !s.season && !(p && PREVIEWS[p.preview].season)) ? "couscous" : s.decor;
    // Pas de thé servi en journée pendant le ramadan : on jeûne.
    s.tea = s.season !== "ramadan" && s.decor !== "ramadan";
    s.serving = s.phase === "couscous" && s.elapsed > s.len * 0.45; // le thé suit le plat
    s.where = !s.phase ? null : WHERE[s.phase] ?? (s.prayer.friday || s.prayer.id === "aid" ? "mosquee" : "salle");
    // Aux ablutions, on passe par groupes. Un aperçu n'en montre qu'un : les autres ont déjà fait les leurs.
    s.turn = s.preview ? s.len - 14 : 42;
    s.turns = s.preview ? 1 : Math.max(1, Math.floor((s.len - 40) / s.turn));
    return s;
  }

  return {
    state,
    /** Lance un aperçu (voir PREVIEWS), ou revient à l'heure réelle avec null. */
    show(id) {
      preview = PREVIEWS[id] ? { id, start: clock() } : null;
    },
    refresh: () => (cache = null),
    /** Aux ablutions : "wait" (pas encore son tour), "wash" ou "done". seats = places à la fontaine. */
    turnOf(s, site, id, seats) {
      const key = `${s.preview}:${Math.round(s.since / 1000)}`;
      if (key !== ticketsFor) tickets.clear(), (ticketsFor = key);
      if (!tickets.has(site)) tickets.set(site, new Map());
      const line = tickets.get(site);
      if (!line.has(id)) line.set(id, line.size);
      const n = line.get(id), turn = Math.floor(n / seats), now = Math.floor(s.elapsed / s.turn);
      if (turn >= s.turns || now > turn) return { step: "done" };
      return now < turn ? { step: "wait" } : { step: "wash", seat: n % seats };
    },
    /** Change quand les agents doivent changer de place. */
    signature(s = state()) {
      return [s.phase, s.preview, s.prayer?.id, s.phase === "wudu" ? Math.floor(s.elapsed / s.turn) : s.serving, s.decor, s.table].join("|");
    },
    /** Heure du décor : celle du soleil dans la ville choisie, ou celle de l'aperçu. */
    hour() {
      const s = state();
      return (s.preview && PREVIEWS[s.preview].hour) ?? sceneHour(clock(), s.place);
    },
  };
}
