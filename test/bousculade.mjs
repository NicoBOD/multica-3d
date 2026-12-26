// Quelqu'un de pressé, dans le faux navigateur (voir scripts/banc.mjs) : modes, décors, qualités, fêtes, colis,
// chats, photo et visite à pied s'enchaînent sans attendre la fin de rien. Puis les mêmes changements, encore et
// encore : la mémoire graphique ne doit pas grossir. Sort en erreur si quelque chose casse.
import { open } from "../scripts/banc.mjs";

const { Object3D } = await import("three");
const wrong = [], say = console.error, note = (e) => wrong.push(String(e?.stack ?? e).split("\n").slice(0, 4).join("\n"));
console.error = (...a) => a.forEach(note);
let gpu = null, world = null; // le rendu et la grande scène, vus au passage
Object3D.prototype.onBeforeRender = function (renderer, scene) {
  if ((gpu = renderer) && scene.children.length > 9) world = scene;
};
let seed = Number(process.argv[2] ?? 7);
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)];
const { scene, data, run, settle } = await open({ quality: "belle" }), team = data.agents;
const work = (n) => [{ kind: "issue", runId: `r${n}`, startedAt: new Date().toISOString(), status: "running", issue: { id: `t${n}`, identifier: `ESSAI-${n}`, title: "Une tâche" } }];
const { COLORS, FACADES, LOGOS, LOOKS, PLACES } = await import("../public/facade-prefs.js");
const acts = {
  facade: () => scene.setFacade({ normal: pick(FACADES.normal), muslim: pick(FACADES.muslim) }), rue: () => scene.showFront(pick(["facade", "enseigne", "entree"])),
  enseigne: () => scene.setFacade({ sign: { text: pick(["", "Atelier", "Un nom vraiment très long, coupé"]), logo: pick(Object.keys(LOGOS)), look: pick(Object.keys(LOOKS)), color: pick(Object.keys(COLORS)), where: pick(Object.keys(PLACES)) } }),
  lieu: () => scene.goTo(pick(scene.places()).id), muslim: () => scene.setMuslim(rnd() < 0.5), decor: () => scene.setTheme(pick(["minimal", "classico", "premium"])), qualite: () => scene.setQuality(pick(["eco", "legere", "belle", "maximale"])),
  quartier: () => scene.setCampus({ mode: "bairro", groupBy: "machine", key: null }), siege: () => scene.setCampus({ mode: "sede", key: null }), marche: () => scene.walk(!scene.walking), dos: () => scene.setBehind(rnd() < 0.5),
  surprise: () => scene.delights.surprise(), fete: () => scene.delights.celebrate(), colis: () => scene.delights.deliver(), sieste: () => scene.delights.nap(), caresse: () => scene.cats.length && scene.delights.pet(pick(scene.cats).id),
  discret: () => scene.setDiscreet(rnd() < 0.5), photo: () => scene.shoot([1080, 1920], () => {}), saison: () => scene.setSeason(pick(["printemps", "ete", "automne", "hiver"])), heure: () => scene.setHour(Math.floor(rnd() * 24)), oreilles: () => scene.ears(),
  suivre: () => scene.follow(pick(data.agents).id, rnd() < 0.5), lacher: () => scene.unfollow(), choisir: () => scene.setSelected(rnd() < 0.5 ? null : pick(data.agents).id), maquette: () => scene.setMiniature(rnd() < 0.5),
  etats: () => { for (const a of data.agents) if (rnd() < 0.4) (a.state = pick(["idle", "working", "blocked", "offline"])), (a.wins = Math.floor(rnd() * 400)), (a.work = a.state === "working" ? work(Math.floor(rnd() * 999)) : []); scene.update(data); },
  equipe: () => ((data.agents = team.slice(Math.floor(rnd() * 4))), scene.update(data)), tenue: () => ((pick(data.agents).look = { hair: Math.floor(rnd() * 6), tool: pick(["casque", "aucun", "loupe"]) }), scene.update(data)), modeles: settle,
};
for (let i = 0; i < 48; i++) {
  const k = i < 27 ? Object.keys(acts)[i] : pick(Object.keys(acts));
  try {
    await acts[k](), run(1 + Math.floor(rnd() ** 3 * 90));
  } catch (e) {
    note(`${k} : ${e.stack}`);
  }
}

// Retour au calme, puis le même tour, plusieurs fois.
scene.walk(false), scene.unfollow(), scene.setTheme("premium"), scene.setQuality("belle"), scene.setCampus({ mode: "sede", key: null }), scene.setFacade({ normal: "verre", muslim: "medina", sign: { text: "", logo: "marque", look: "panneau", color: "auto", where: "partout" } }), scene.setDiscreet(false), scene.setHour(12);
for (const [i, a] of team.entries()) (a.state = i % 3 ? "working" : "idle"), (a.wins = 300), (a.work = i % 3 ? work(i) : []);
data.agents = team;
const lap = () => { for (const on of [true, false]) scene.setMuslim(on), scene.goTo("travail"), scene.update(data), run(25), scene.delights.celebrate(), run(15); };
lap(), lap(), run(120), lap();
const before = { ...gpu.info.memory }, street = () => { for (const normal of FACADES.normal) scene.setFacade({ normal, sign: { look: pick(Object.keys(LOOKS)) } }), run(2); };
for (let i = 0; i < 5; i++) lap(), street();
const more = { formes: gpu.info.memory.geometries - before.geometries, images: gpu.info.memory.textures - before.textures };
if (more.formes > 15 || more.images > 3) wrong.push(`La mémoire graphique grossit à chaque changement de mode : ${JSON.stringify(more)} en cinq tours (${gpu.info.memory.geometries} formes).`);

// Mode photo discret : les colis sont là, leurs références non.
const labels = () => { let on = 0; world.traverseVisible((o) => (on += o.isInstancedMesh && o.count > 0 && /etiquettes-colis/.test(o.material.customProgramCacheKey()) ? 1 : 0)); return on; };
if (!labels()) wrong.push("aucun colis étiqueté sur les bureaux");
scene.setDiscreet(true), run(2);
if (labels()) wrong.push("mode photo discret : on lit encore les références des colis");
if (wrong.length) say([...new Set(wrong)].slice(0, 6).join("\n"));
process.exit(wrong.length ? 1 : 0);
