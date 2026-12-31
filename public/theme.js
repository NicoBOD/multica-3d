// Les couleurs de l'interface : clair, sépia, sombre, ou celles de l'appareil. La scène 3D n'est pas concernée.
// Le script en tête d'index.html (et de login.html) les pose avant le premier dessin ; il reste seul à le faire :
// ici, on garde le choix et on le prévient. Attention : « painel-tema » et #theme désignent le décor 3D.
import { keep, kept } from "./kept.js";

const KEY = "painel-couleurs";
export const COLORS = [["clair", "Clair"], ["sepia", "Sépia"], ["sombre", "Sombre"], ["appareil", "Comme l’appareil"]];
/** Le choix gardé dans ce navigateur ; une valeur inconnue vaut « clair ». */
export const colorsKept = () => COLORS.find(([k]) => k === kept(KEY))?.[0] ?? "clair";
/** La barre du téléphone suit celle du bureau, après un changement de couleurs ou de mode. */
export function syncBar() {
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--bar").trim();
}
export function setColors(value) {
  keep(KEY, value);
  dispatchEvent(new Event("couleurs"));
  syncBar();
}
/** La liste des réglages. */
export function createColors(select) {
  select.innerHTML = COLORS.map(([k, label]) => `<option value="${k}">${label}</option>`).join("");
  select.value = colorsKept();
  select.addEventListener("change", () => (setColors(select.value), (select.value = colorsKept()))); // stockage interdit : le choix ne tient pas, la liste le montre
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", syncBar);
}
