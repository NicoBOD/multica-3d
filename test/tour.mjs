// Fait le tour du bureau dans le faux navigateur (voir scripts/banc.mjs) : changements de mode, de
// saison, de qualité, de décor, visite à pied avant la fin du chantier… Sort en erreur si l'un casse.
import { open } from "../scripts/banc.mjs";
import { clear, drawn } from "../scripts/faux-navigateur.mjs";
import { FACADES } from "../public/facade-prefs.js";

const wrong = [], say = console.error;
console.error = (...a) => wrong.push(a.map((x) => x?.stack ?? x).join(" "));
const { scene, data, run, settle } = await open();
function look(name, n = 12) {
  run(n), clear(), run(1);
  if (!(drawn.triangles > 50_000)) wrong.push(`${name} : image vide (${drawn.triangles} triangles)`);
}

scene.goTo("plage"), scene.walk(true), look("à pied sur la plage, avant la fin du chantier");
scene.walk(false), await settle(), look("retour dans le bureau");
scene.setMuslim(true), look("mode muslim, premières images", 2);
for (const { id } of scene.places()) scene.goTo(id), look(`muslim, ${id}`);
scene.goTo("jardin"), scene.walk(true), look("jardin à pied"), scene.walk(false);
for (const s of ["printemps", "ete", "automne", "hiver", "auto"]) scene.setSeason(s), look(`saison ${s}`, 2);
scene.setMuslim(false), look("retour au mode normal");
for (const { id } of scene.places()) scene.goTo(id), look(`normal, ${id}`);
for (const q of ["eco", "legere", "maximale", "belle"]) scene.setQuality(q), scene.goTo("facade"), look(`qualité ${q}`);
for (const [mode, ids] of Object.entries(FACADES)) {
  scene.setMuslim(mode === "muslim");
  for (const id of ids) scene.setFacade({ [mode]: id, sign: { look: id === "verre" ? "neon" : "lettres" } }), scene.showFront("enseigne"), look(`façade ${id}`, 3);
}
scene.setMuslim(false), scene.goTo("facade");
for (const t of ["minimal", "classico", "premium"]) scene.setTheme(t), look(`décor ${t}`);
scene.setCampus({ mode: "bairro", groupBy: "machine", key: null }), look("un bâtiment par machine"), scene.setCampus({ mode: "sede", key: null }), look("siège");
if (!scene.follow(data.agents[5].id, true)) wrong.push("impossible de suivre un agent");
look("par les yeux d'un agent"), scene.unfollow();
scene.setHour(21), scene.setWeather("averse"), scene.goTo("facade"), look("nuit de pluie");
if (wrong.length) say([...new Set(wrong)].slice(0, 8).join("\n"));
process.exit(wrong.length ? 1 : 0);
