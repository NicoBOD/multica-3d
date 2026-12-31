// Le guide du projet : chaque renvoi est un lien vers la bonne page, jamais un nom de fichier à chercher.
// Le serveur met à la place l'adresse choisie avec DOCS_URL (voir static.mjs) ; index.html emploie la même.
export const GUIDE = "https://github.com/NicoBOD/multica-3d/blob/main/docs/";

/** Les pages citées à l'écran, avec leur section. */
export const PAGES = {
  actions: "configuration.md#activer-les-actions",
  direct: "configuration.md#suivre-discuter-et-répondre-en-direct",
  chef: "configuration.md#agent-chef-de-projet",
  reglages: "configuration.md#réglages",
  telephone: "telephone.md",
};
export const guideUrl = (page, base = GUIDE) => base + PAGES[page];
/** Un lien qui s'ouvre à côté : ce qui est écrit dans le bureau reste. */
export const guideLink = (page, text = "Voir comment faire") => `<a class="guide" href="${guideUrl(page)}" target="_blank" rel="noopener noreferrer">${text}</a>`;
/** Le même, en bouton d'un message bref. */
export const guideButton = (page) => ({ label: "Voir comment", run: () => open(guideUrl(page), "_blank", "noopener,noreferrer") });
