// Garde-robe du mode muslim : quelle tenue porte chaque agent. Les choix seulement ; la couture est
// dans tailor.js.
const KEY = "painel-muslim-habits";
const store = globalThis.localStorage ?? { getItem: () => null, setItem() {} };

/** Tenues et coiffes possibles : [clé, nom affiché]. */
export const OUTFITS = {
  barbe: [["qamis", "Qamis"], ["djellaba", "Djellaba"], ["burnous", "Burnous"]],
  hijab: [["robe", "Robe longue"], ["djellaba", "Djellaba"], ["caftan", "Caftan"]],
};
export const HATS = [["kufi", "Kufi"], ["turban", "Turban"], ["nue", "Tête nue"]];

const has = (list, k) => list.some(([id]) => id === k);
function all() {
  try {
    return JSON.parse(store.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
}
/** Le choix fait dans la fiche : { outfit, hat }, "auto" si rien n'est choisi. Un par façon de s'habiller. */
export function choiceOf(agentId, wear) {
  const c = all()[agentId]?.[wear] ?? {};
  return { outfit: has(OUTFITS[wear], c.outfit) ? c.outfit : "auto", hat: has(HATS, c.hat) ? c.hat : "auto" };
}
export function setClothes(agentId, wear, part, value) {
  const list = all();
  list[agentId] = { ...list[agentId], [wear]: { ...choiceOf(agentId, wear), [part]: value } };
  store.setItem(KEY, JSON.stringify(list));
}

/** Tirage stable de 0 à 1, propre à l'agent et à la question posée. */
function draw(id, salt) {
  let h = 2166136261;
  for (const c of `${salt}:${id}`) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
const among = (k, ...shares) => shares.find(([, upTo]) => k < upTo)[0];
/** Ce que l'agent porte vraiment : { wear, outfit, hat }. */
export function clothesOf(agent, wear) {
  const id = String(agent.id ?? agent.name), c = choiceOf(id, wear);
  if (wear === "hijab") return { wear, hat: null, outfit: c.outfit !== "auto" ? c.outfit : among(draw(id, "tenue"), ["robe", 0.4], ["djellaba", 0.72], ["caftan", 1]) };
  return {
    wear,
    outfit: c.outfit !== "auto" ? c.outfit : among(draw(id, "tenue"), ["qamis", 0.42], ["djellaba", 0.78], ["burnous", 1]),
    hat: c.hat !== "auto" ? c.hat : among(draw(id, "coiffe"), ["kufi", 0.5], ["turban", 0.78], ["nue", 1]),
  };
}
