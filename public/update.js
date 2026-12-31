// Une page ouverte garde le code chargé à son arrivée. Quand le bureau est mis à jour, elle le dit ; elle ne se
// recharge seule que sur un écran que personne ne touche, sans rien d'ouvert ni d'écrit.

/** L'empreinte du code de cette page, lue dans sa propre adresse (voir static.mjs) ; null si elle n'en porte pas. */
export const buildOf = (url) => /\/v-([0-9a-f]{10})\//.exec(url)?.[1] ?? null;

const OPEN = "dialog[open], .drawer:not([hidden]), .deck:not([hidden]), #issue-detail:not([hidden]), #chat:not([hidden]), #photo:not([hidden]), #furnish:not([hidden])";
/** Rien d'ouvert et rien d'écrit : la recharger ne ferait rien perdre. */
export function untouched(page = document) {
  if (page.querySelector(OPEN)) return false;
  return ![...page.querySelectorAll('textarea, input:not([type]), input[type="text"], input[type="search"], [contenteditable="true"]')].some((f) => ("value" in f ? f.value !== f.defaultValue : f.textContent.trim()));
}

const DONE = "painel-recharge"; // la version pour laquelle on a déjà rechargé : jamais deux fois, même si la page revient ancienne
/**
 * mine : l'empreinte de cette page. idle() : affichée, mais sans un geste depuis longtemps. onNews() : une autre version est servie.
 * seen(build) se dit à chaque état reçu du serveur.
 */
export function createUpdate({ mine, idle, onNews, page = document, store = null, reload = () => location.reload() }) {
  let told = null;
  return {
    seen(build) {
      if (!mine || !build || build === mine) return;
      if (told !== build) (told = build), onNews(build);
      if (!idle() || page.hidden || !untouched(page)) return;
      try {
        const s = store ?? sessionStorage; // interdit par le navigateur, il lève une erreur dès qu'on le nomme
        if (s.getItem(DONE) === build) return;
        s.setItem(DONE, build);
      } catch {
        return; // sans mémoire, on ne risque pas une boucle
      }
      reload();
    },
    /** Cette page est-elle d'une ancienne version ? */
    get old() {
      return told !== null;
    },
  };
}
