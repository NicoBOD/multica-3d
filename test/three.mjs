// Donne « three » et ses compléments aux essais Node, comme l'importmap de la page.
import { register } from "node:module";

const base = new URL("../public/vendor/three/", import.meta.url).href;
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) {
  const url = s === "three" ? "${base}three.module.min.js" : s.startsWith("three/addons/") ? "${base}addons/" + s.slice(13) : null;
  return url ? { url, shortCircuit: true } : next(s, c);
}`));
export const THREE = await import(`${base}three.module.min.js`);
