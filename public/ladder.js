// La qualité « Belle » s'adapte à la machine : quand l'affichage rame, elle descend marche par marche, et
// remonte dès que tout va bien. Rien ici ne touche au réglage choisi. Sans three.js, testable avec Node.

/**
 * Marches, dans l'ordre où l'on descend. image = allège la carte graphique seulement : si l'affichage n'y
 * gagne rien, c'est le processeur qui freine, et on passe aux marches suivantes.
 */
export const STEPS = [
  { id: "finesse", image: true }, // image un peu moins fine
  { id: "finesse+", image: true }, // encore un peu moins
  { id: "ombres" }, // ombres plus petites, refaites moins souvent
  { id: "passants" }, // gens et véhicules simplifiés de plus près, moins loin
  { id: "herbe" }, // plus de brins d'herbe
];
const GAIN = 0.93; // en dessous de 7 % de mieux, la marche n'a servi à rien
const PATIENCE = 4, LONG = 30; // mesures à attendre avant de remonter, et avant de réessayer une marche inutile

/** measure(ms, free) : durée moyenne d'une image, et durée visée. Renvoie vrai si les marches ont changé. */
export function createLadder(steps = STEPS) {
  const on = new Set(), useless = new Map(); // marches descendues ; marches sans effet → mesures avant un nouvel essai
  let trial = null, calm = 0, risen = 0, patience = PATIENCE; // risen : on vient de remonter, il y a peu
  const next = () => steps.find((s) => !on.has(s.id) && !useless.has(s.id));
  function down(ms) {
    const step = next();
    if (!step) return false;
    on.add(step.id), (trial = { step, ms }), (calm = 0);
    return true;
  }
  return {
    on: (id) => on.has(id),
    get list() {
      return steps.filter((s) => on.has(s.id)).map((s) => s.id);
    },
    reset() {
      on.clear(), useless.clear(), (trial = null), (calm = risen = 0), (patience = PATIENCE);
    },
    measure(ms, free) {
      for (const [id, n] of useless) n > 1 ? useless.set(id, n - 1) : useless.delete(id);
      if (risen) risen--;
      const slow = ms > Math.max(28, free * 1.35), t = trial;
      trial = null;
      if (t && ms > t.ms * GAIN && slow) {
        // Pas plus fluide : on rend ce qu'on avait retiré. Si l'image n'y est pour rien, ses autres marches non plus.
        for (const s of steps) if (s === t.step || (t.step.image && s.image && !on.has(s.id))) useless.set(s.id, LONG);
        on.delete(t.step.id);
        return down(ms) || true;
      }
      if (slow) {
        if (risen) patience = Math.min(LONG, patience * 2); // remonté trop tôt : on attendra plus la prochaine fois
        return down(ms);
      }
      if (!on.size || ms > free * 1.06 || ++calm < patience) return false;
      // Fluide depuis un moment : on remonte d'une marche, la dernière descendue.
      on.delete([...on].at(-1)), (calm = 0), (risen = 3);
      return true;
    },
  };
}
