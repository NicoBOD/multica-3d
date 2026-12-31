// Ce qu'une relecture change dans la fiche d'un ticket. Logique pure, sans page.

/** Multica a raté une partie de la lecture : on garde ce que la fiche montrait, au lieu de tout vider. */
export function merge(was, got) {
  return {
    ...got,
    ...(got.commentsError && was?.comments?.length ? { comments: was.comments, more: was.more, full: was.full } : {}),
    ...(got.runsError && was?.runs?.length ? { runs: was.runs, runsMore: was.runsMore } : {}),
  };
}
/** Les messages arrivés depuis la dernière lecture, sauf les siens, du plus ancien au plus récent : leurs identifiants. */
export function arrivals(was, got, me) {
  // Une discussion qui n'avait pas pu être lue n'est pas une discussion vide : rien n'y est nouveau.
  if (!was?.comments || got.commentsError || (was.commentsError && !was.comments.length)) return [];
  const known = new Set(was.comments.map((c) => c.id)), last = was.comments.reduce((m, c) => (c.at > m ? c.at : m), "");
  return got.comments.filter((c) => !known.has(c.id) && c.at > last && !(c.who?.type === "member" && c.who.id === me)).sort((a, b) => String(a.at).localeCompare(String(b.at))).map((c) => c.id);
}
/** Une lecture ratée, dite dans la fiche : { text, gone }. `at` : l'heure de la dernière lecture réussie, déjà écrite. */
export function lateness(e, at) {
  if ([401, 403].includes(e.status)) return { text: `Connecte-toi pour relire ce ticket. Fiche lue ${at}.` };
  if (e.status === 404 || /\b404\b|\bissue\b.{0,80}not found/i.test(e.message)) return { text: "Ce ticket n’existe plus dans Multica.", gone: true };
  return { text: `${e.status ? "Multica" : "Le bureau"} ne répond pas. Fiche lue ${at}.` };
}
