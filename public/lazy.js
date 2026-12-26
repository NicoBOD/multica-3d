// Écrans chargés à la demande : leur code n'arrive qu'au premier usage, puis d'avance quand la page est au calme.

const waiting = new Set(); // écrans pas encore demandés, dans l'ordre où ils ont été déclarés

/** Pour `idle` : un appel qui ne charge l'écran que si test(…) est vrai (« montre-toi » oui, « cache-toi » non). */
export const only = (test) => Object.assign(() => {}, { test });

/**
 * Remplace un écran tant qu'il n'a pas servi. take() charge son module ; make(module) le construit, une fois.
 * idle décrit ce qu'il répond en attendant : une valeur, ou une fonction pour un appel qui peut être ignoré.
 * Tout autre appel charge l'écran, puis s'exécute : les appels gardent leur ordre. Un échec se retente au suivant.
 * Une fonction posée dessus (écran.open = …) passe avant tout, chargé ou non : on peut ainsi envelopper un appel.
 */
export function lazy(take, make, idle = {}, { el = null, onError = () => {} } = {}) {
  let real = null, coming = null;
  const start = () => {
    if (!coming) {
      waiting.delete(start.take);
      el?.setAttribute("aria-busy", "true");
      coming = take().then((m) => (real = make(m))).catch((e) => {
        coming = null;
        onError(e);
        throw e;
      }).finally(() => el?.removeAttribute("aria-busy"));
    }
    return coming;
  };
  start.take = take;
  waiting.add(take);
  return new Proxy({}, {
    get(own, name) {
      if (Object.hasOwn(own, name)) return own[name];
      if (real) return typeof real[name] === "function" ? real[name].bind(real) : real[name];
      if (name === "then" || typeof name === "symbol") return undefined; // ce n'est pas une promesse
      const known = Object.hasOwn(idle, name), quiet = idle[name];
      if (known && typeof quiet !== "function") return quiet;
      return (...args) => {
        if (known && !coming && !quiet.test?.(...args)) return quiet(...args);
        return start().then((r) => r[name](...args), () => undefined);
      };
    },
    has: (_, name) => (real ? name in real : name in idle),
  });
}

/** Un module à charger d'avance lui aussi (un écran déjà construit qui n'en a besoin que plus tard). */
export const later = (take) => void waiting.add(take);

/** Charge d'avance ce qui n'a pas encore servi, un module après l'autre, sans rien construire. */
export async function preload({ rest = () => new Promise((r) => (globalThis.requestIdleCallback ? requestIdleCallback(r, { timeout: 3000 }) : setTimeout(r, 200))) } = {}) {
  for (const take of [...waiting]) {
    await rest();
    if (!waiting.delete(take)) continue;
    await take().catch(() => {}); // hors ligne : l'écran le redemandera
  }
}
