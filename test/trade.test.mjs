import assert from "node:assert/strict";
import { test } from "node:test";
import "./three.mjs";
import { createAdmin } from "../admin.mjs";
import { iconPath } from "../public/icons.js";
import { TOOLS, TOOL_IDS, guessTool, isTool, toolOf } from "../public/trade.js";

const { HELD, LAID, giveTool, placeOf, toolShape } = await import("../public/props.js");
const { newPose } = await import("../public/poses.js");
const { THREE } = await import("./three.mjs");

test("le métier se devine en français et en anglais, accents et majuscules compris", () => {
  const expected = {
    loupe: ["Auditeur SEO", "SEO Auditor", "Researcher", "ENQUÊTEUR"], palette: ["Designer", "Graphiste", "UI artist"], casque: ["Accueil clients", "Customer Support", "Hotline"],
    crayon: ["Rédacteur actus", "Copywriter", "Lettre d’information"], camera: ["Monteur vidéo", "Video Editor"], cle: ["DevOps", "Réparation du site"], livre: ["Formateur", "Teacher"],
    globe: ["Traductrice", "Translator", "Guides de voyage"], porteVoix: ["Réseaux sociaux", "Marketing"], bouclier: ["Sentinelle sécurité", "Security Guard"], fiole: ["Testeur qualité", "QA"],
    balance: ["Veille juridique", "Legal Counsel"], calculette: ["Comptable", "Accountant"], boite: ["Archiviste"], calendrier: ["Assistant personnel"], jumelles: ["Prospection"], journal: ["Revue de presse"],
    parapluie: ["Bulletin météo"], ordinateur: ["Relecteur de code", "Frontend Developer"], enveloppe: ["Résumé des mails"], graphique: ["Tableaux de bord", "Data Analyst"],
  };
  for (const [id, names] of Object.entries(expected)) for (const name of names) assert.equal(guessTool({ name }), id, name);
  assert.deepEqual(Object.keys(expected).sort(), [...TOOL_IDS].sort(), "chaque objet a son exemple");
});

test("sans indice, pas d’objet ; la description aide, mais le nom compte plus", () => {
  for (const name of ["Paul", "Claude", "", undefined]) assert.equal(guessTool({ name }), "aucun");
  assert.equal(guessTool({ name: "Paul", description: "Traduit les articles en anglais." }), "globe");
  assert.equal(guessTool({ name: "Traducteur", description: "Prépare aussi la photo du jour." }), "globe");
  assert.equal(guessTool({ name: "Martin", description: "Paul est parti." }), "aucun", "« art » ne se devine pas dans « Martin » ni « parti »");
});

test("le choix de la fiche passe avant le métier, un choix inconnu est ignoré", () => {
  assert.equal(toolOf({ name: "Designer", look: { tool: "globe" } }), "globe");
  assert.equal(toolOf({ name: "Designer", look: { tool: "aucun" } }), "aucun");
  assert.equal(toolOf({ name: "Designer", look: { tool: "sabre" } }), "palette");
  assert.equal(toolOf({ name: "Designer" }), "palette");
  assert.ok(isTool("aucun") && !isTool("sabre") && !isTool("toString") && !isTool(null));
  for (const id of TOOL_IDS) assert.ok(iconPath(TOOLS[id].icon), `icône de ${id}`);
});

test("le serveur garde l’objet avec la tenue et refuse un objet inconnu", async () => {
  const saved = {}, out = {};
  const admin = createAdmin({ multica: async () => ({}), clean: String, readJson: async (r) => r.body, send: (_, code, body) => Object.assign(out, { code, body }), looks: { set: async (id, v) => (saved[id] = v) } });
  const run = Object.values(admin).find((f) => typeof f === "function") ?? admin, id = "00000000-0000-4000-8000-000000000001";
  const post = (body) => run({ method: "POST", body }, {}, `/api/agents/${id}/look`);
  await post({ outfit: "liso", tool: "loupe" });
  assert.equal(saved[id].tool, "loupe");
  await post({ outfit: "liso" });
  assert.equal(JSON.parse(JSON.stringify(saved[id])).tool, undefined);
  saved[id] = "inchangé";
  await post({ outfit: "liso", tool: "sabre" });
  assert.equal(out.code, 400);
  assert.equal(saved[id], "inchangé");
});

test("les objets sont légers, posés sur leur base, et à la bonne taille", () => {
  for (const id of TOOL_IDS) {
    const g = toolShape(id), n = g.index.count / 3;
    assert.ok(n <= 1150, `${id} : ${n} triangles`);
    assert.ok([...g.attributes.position.array].every(Number.isFinite), id);
    if (id === "casque") continue;
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    assert.ok(Math.abs(min.y) < 0.03 && max.y > 0.2 && max.y < 0.55 && max.x - min.x < 0.52, id);
  }
});

test("l’objet suit le geste : à la main, posé, ou rangé pendant la prière et les repas", () => {
  for (const k of ["pray", "salat", "dhikr", "quran", "dua", "wash", "listen", "sermon", "teach", "study", "eat", "serve", "sleep"]) assert.equal(placeOf(k), "range", k);
  for (const k of HELD) assert.equal(placeOf(k), "main");
  for (const k of Object.keys(LAID)) assert.equal(placeOf(k), "pose");
  const G = () => new THREE.Group(), av = { person: G(), head: G(), arms: [{ hand: G() }] };
  const tool = giveTool(av, "loupe", { material: new THREE.MeshStandardMaterial() }), [bone, base] = tool.bones, p = newPose();
  let t = 0;
  const play = (kind, seconds) => { for (let i = 0; i < seconds * 30; i++) Object.assign(p, newPose()), tool.tick(kind, p, (t += 1 / 30)); };
  play("walk", 1);
  assert.ok(bone.parent === av.arms[0].hand && bone.scale.x > 0.95 && base.scale.x < 0.01 && tool.held === 1);
  assert.ok(p.lz < -0.3 && p.ly > 0.25, "le bras se lève pour le tenir");
  play("desk", 1);
  assert.ok(bone.parent === av.person && bone.scale.x > 0.95 && base.scale.x > 0.95 && tool.held === 0);
  play("salat", 1);
  assert.ok(bone.scale.x < 0.01 && base.scale.x < 0.01, "rangé pendant la prière");
  assert.equal(giveTool(av, "aucun", {}), null);
});
