// Joindre le bureau, et dire en français quand il ne répond pas : « Failed to fetch » change avec le navigateur et n'aide personne.
export const SILENT = "Le bureau ne répond pas. Vérifie le réseau, puis réessaie.";

/** fetch(), avec une phrase claire quand la connexion est coupée. */
let cut = false;
export const reach = (path, options) => fetch(path, options).catch((cause) => {
  cut = true;
  throw Object.assign(new Error(SILENT), { cause });
});
/** Une demande s'est-elle perdue depuis la dernière fois ? Demandé à chaque lecture réussie : le bureau est revenu. */
export const wasCut = () => cut && !(cut = false);
export const noteCut = () => (cut = true);
/** Une réponse sans explication : 502, 503 et 504 viennent du relais (Caddy, Tailscale…), le bureau est éteint derrière. */
export const refusal = (status) => ([502, 503, 504].includes(status) ? SILENT : `Le bureau a répondu par une erreur (code ${status}). Réessaie dans un instant.`);
