// Fiche du jardin (mode muslim) : le bilan du mois, ce que vaut chaque plante, et les mois d'avant.
import { PLANTS, daysIn, plantsOf, summary } from "./beds.js";
import { icon } from "./icons.js";
import { LOCALE } from "./locale.js";

const many = (n) => `${n.toLocaleString(LOCALE)} exécution${n > 1 ? "s" : ""} réussie${n > 1 ? "s" : ""}`;
const words = (date, opt) => new Date(`${date}T12:00:00Z`).toLocaleDateString(LOCALE, { timeZone: "UTC", ...opt });
const dateOf = (month, day) => `${month}-${String(day).padStart(2, "0")}`;

/** onShow(data) : le mois à faire pousser dans la scène. */
export function createGardenCard(el, { onShow, onError }) {
  let live = null, past = null, picked = null, asked = 0; // past = mois passé affiché, sinon null
  const shown = () => past ?? live;

  function render() {
    const g = shown();
    if (!g || el.hidden) return;
    const s = summary(g), at = g.months.indexOf(g.month), name = words(`${g.month}-15`, { month: "long", year: "numeric" });
    const parts = picked && plantsOf(g.days[picked]);
    const list = parts && PLANTS.filter((p) => parts[p.kind]).map((p) => `${parts[p.kind]} ${p.label.toLowerCase()}${parts[p.kind] > 1 ? "s" : ""}`).join(", ");
    const html = `<header><button type="button" data-g="prev" aria-label="Mois précédent"${at > 0 ? "" : " disabled"}>${icon("chevron-left")}</button><h2>Jardin, ${name}</h2><button type="button" data-g="next" aria-label="Mois suivant"${at < g.months.length - 1 ? "" : " disabled"}>${icon("chevron-right")}</button></header>
      <p class="gd-total">${s.total ? `<b>${many(s.total)}</b>${s.now === null ? "" : `, dont ${s.now.toLocaleString(LOCALE)} aujourd’hui`}` : "Aucune exécution réussie pour l’instant."}</p>
      ${s.best && s.total > s.best.n ? `<p>Meilleur jour : le ${words(dateOf(g.month, s.best.day), { day: "numeric", month: "long" })}, avec ${s.best.n.toLocaleString(LOCALE)}.</p>` : ""}
      <ul>${[...PLANTS].reverse().map((p) => `<li><span class="${p.kind}"></span>${p.label}<b>${p.n}</b></li>`).join("")}</ul>
      <div class="gd-pick"><button type="button" data-d="-1" aria-label="Jour précédent"${(picked ?? 2) > 1 ? "" : " disabled"}>${icon("chevron-left")}</button><p class="gd-day" aria-live="polite">${picked ? `<b>${words(dateOf(g.month, picked), { weekday: "long", day: "numeric", month: "long" })}</b> : ${g.days[picked] ? `${many(g.days[picked])} (${list}).` : dateOf(g.month, picked) > g.today ? "à venir." : "aucune exécution réussie."}` : "Une plate-bande par jour. Clique sur l’une d’elles pour voir son détail."}</p><button type="button" data-d="1" aria-label="Jour suivant"${(picked ?? 0) < daysIn(g.month) ? "" : " disabled"}>${icon("chevron-right")}</button></div>`;
    if (el.dataset.html === html) return;
    // La fiche est redessinée : le bouton utilisé garde la main, au clavier aussi.
    const used = el.contains(document.activeElement) ? document.activeElement.closest("button") : null;
    const key = used && (used.dataset.g ? `[data-g="${used.dataset.g}"]` : `[data-d="${used.dataset.d}"]`);
    (el.innerHTML = html), (el.dataset.html = html);
    if (key) (el.querySelector(`${key}:not(:disabled)`) ?? el.querySelector("button:not(:disabled)"))?.focus({ preventScroll: true });
  }
  async function go(month) {
    const turn = ++asked; // une réponse en retard ne compte plus
    picked = null;
    if (month === live?.month) past = null;
    else {
      const r = await fetch(`/api/garden?month=${month}`).catch(() => null);
      if (turn !== asked) return;
      if (!r?.ok) return onError("Ce mois n’a pas pu être lu.");
      past = await r.json();
    }
    onShow(shown());
    render();
  }
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-g]"), d = Number(e.target.closest("[data-d]")?.dataset.d), g = shown();
    if (!g) return;
    // Au premier appui, on part d'aujourd'hui, ou du début d'un mois passé.
    if (d) (picked = picked ? picked + d : past ? 1 : Number(g.today.slice(8))), render();
    if (b) go(g.months[g.months.indexOf(g.month) + (b.dataset.g === "prev" ? -1 : 1)]);
  });
  return {
    /** Dernier état reçu du serveur. */
    update(g) {
      if (!g) return;
      if (!past && live && live.month !== g.month) picked = null;
      live = g;
      if (!past) onShow(g);
      render();
    },
    pick(day) {
      const g = shown();
      if (!g || day > daysIn(g.month)) return;
      picked = day;
      render();
    },
    /** La fiche n'est là que devant le jardin ; on y revient toujours sur le mois en cours. */
    show(on) {
      if (el.hidden === !on) return;
      el.hidden = !on;
      if (!on) {
        asked++;
        picked = null;
        if (past) (past = null), onShow(live);
      }
      render();
    },
  };
}
