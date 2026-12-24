// Tarifs publics en dollars par million de tokens, pour ESTIMER un coût quand Multica n'en donne pas.
// Relevés le 10 décembre 2026 (tarifs directs d'Anthropic, prompts courants). Un abonnement ne se
// facture pas ainsi : l'interface parle toujours d'« équivalent au tarif public ».
// PRICES_FILE (fichier JSON de même forme) complète ou remplace ce tableau.
// in = entrée, out = sortie, read = lecture du cache, write = écriture du cache (5 minutes).
import { readFile } from "node:fs/promises";

const row = (input, out, read = input * 0.1) => ({ in: input, out, read, write: input * 1.25 });
export const PRICES = {
  "claude-fable-5-2": row(8, 40, 0.2),
  "claude-fable-5-1": row(10, 50, 0.25),
  "claude-fable-5": row(10, 50),
  "claude-opus-5-6": row(4, 20, 0.2),
  "claude-opus-5-5": row(4, 20, 0.2),
  "claude-opus-5": row(5, 25),
  "claude-opus-4-8": row(5, 25),
  "claude-opus-4-7": row(5, 25),
  "claude-opus-4-6": row(5, 25),
  "claude-sonnet-5-6": row(2, 10, 0.1),
  "claude-sonnet-5-5": row(2, 10, 0.1),
  "claude-sonnet-5": row(2, 10),
  "claude-sonnet-4-6": row(3, 15),
  "claude-haiku-5-5": row(0.1, 0.5),
  "claude-haiku-4-5": row(1, 5),
};

const valid = (p) => ["in", "out", "read", "write"].every((k) => Number.isFinite(p?.[k]) && p[k] >= 0);
/** Tableau des tarifs, complété par le fichier de l'installation s'il existe. */
export async function loadPrices(file) {
  if (!file) return PRICES;
  try {
    const own = JSON.parse(await readFile(file, "utf8"));
    return { ...PRICES, ...Object.fromEntries(Object.entries(own).filter(([, p]) => valid(p))) };
  } catch (e) {
    console.error(`PRICES_FILE illisible (${e.message}) : tarifs par défaut.`);
    return PRICES;
  }
}

/** Coût estimé en dollars, ou null si le modèle n'est pas dans le tableau. Le nom doit être exact (à une date près). */
export function estimate(prices, u) {
  const p = prices[String(u.model ?? "").replace(/-\d{8}$/, "")];
  return p ? (u.in * p.in + u.out * p.out + u.read * p.read + u.write * p.write) / 1e6 : null;
}
