// « Annuler » pendant huit secondes. L'action part tout de suite : ce que l'on voit est vrai, pour toi
// comme pour les autres, et fermer la page ne la perd pas. Annuler la défait ensuite, sans jamais
// lancer d'agent. Ce qui ne se défait pas (arrêter ou lancer un agent) passe par une question.
export const UNDO_MS = 8000;

export function createUndo({ toast, now = () => Date.now() }) {
  let stack = []; // les dernières actions encore annulables
  return {
    /** `back()` défait l'action ; le message la nomme. */
    offer(text, back) {
      stack.at(-1)?.close?.(); // un seul bouton à la fois ; Z remonte aussi aux précédentes
      const one = { back, until: now() + UNDO_MS };
      one.close = toast(text, true, { action: { label: "Annuler", run: () => ((stack = stack.filter((x) => x !== one)), back()) }, ms: UNDO_MS });
      stack.push(one);
    },
    /** Touche Z : la plus récente d'abord. Rend false s'il n'y a plus rien à défaire. */
    last() {
      stack = stack.filter((x) => x.until > now());
      const one = stack.pop();
      if (!one) return false;
      one.close?.();
      one.back();
      return true;
    },
  };
}
