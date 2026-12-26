// Construire sans bloquer la page. Un gros décor est écrit comme une suite d'étapes (function*, une
// étape entre deux yield) ; le chantier en fait quelques-unes par image, juste après le dessin.
// Sans three.js, testable avec Node.

/** Fait toutes les étapes d'un trait et rend le résultat. */
export function finish(steps) {
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/** clock = heure en millisecondes ; onDone = tout ce qui était demandé est construit. */
export function createSite({ clock = () => performance.now(), onDone = () => {} } = {}) {
  const queue = []; // { key, steps } dans l'ordre
  let working = false; // une étape peut demander la suite : on ne se mord pas la queue
  function next() {
    const job = queue[0];
    let over = true;
    try {
      over = (job.run ??= job.steps()).next().done;
    } catch (e) {
      console.error(`Décor « ${job.key} »`, e); // une pièce ratée n'empêche pas les suivantes
    }
    if (over) queue.shift();
  }
  function work(limit) {
    if (working || !queue.length) return;
    working = true;
    try {
      const until = clock() + limit;
      do next(); while (queue.length && clock() < until);
    } finally {
      working = false;
    }
    if (!queue.length) onDone();
  }
  return {
    /** Demande une pièce, une seule fois par nom. */
    add(key, steps) {
      if (!queue.some((j) => j.key === key)) queue.push({ key, steps });
    },
    /** Travaille pendant ms millisecondes au plus (une étape au moins). */
    work,
    /** Termine tout, tout de suite : quelqu'un en a besoin. */
    finish: () => work(Infinity),
    get busy() {
      return queue.length > 0;
    },
  };
}
