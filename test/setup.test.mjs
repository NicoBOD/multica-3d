// Le bureau tel qu'on le découvre : lancé sans mot de passe ni OPEN_READ. L'écran dit quoi régler, avec un lien vers
// la bonne page du guide, et une demande ratée dit quoi faire.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import "./three.mjs";
import { openWindow, press, write } from "./petit-dom.mjs";
import { launch, until } from "./serveur.mjs";
import { readDocs } from "../config.mjs";
import { GUIDE, PAGES, guideLink, guideUrl } from "../public/guide.js";
import { rebrand } from "../static.mjs";

let s, page;
const $ = (q) => page.querySelector(q), text = (q) => ($(q)?.textContent ?? "").replace(/\s+/g, " ").trim();

before(async () => {
  s = await launch(0);
  page = openWindow({ html: new URL("../public/index.html", import.meta.url), storage: { "painel-accueil": "accueil" } });
  const real = globalThis.fetch;
  globalThis.fetch = (path, o = {}) => real(new URL(path, `http://127.0.0.1:${s.port}`), o);
  console.error = () => {}; // pas de carte graphique ici
  await import("../public/app.js");
  await until(() => /OPEN_READ/.test(text("#home .hm-todo")));
});
after(() => s?.stop());

test("sans mot de passe, rien n'invite à se connecter : l'écran dit quoi régler (#201)", async () => {
  const ready = (box) => {
    assert.match(text(box), /OPEN_READ=1.*mot de passe administrateur/, box);
    assert.doesNotMatch(text(box), /connecte-toi|se connecter|connexion/i, box);
    assert.equal($(`${box} a`).getAttribute("href"), guideUrl("actions"), box);
  };
  ready("#home .hm-todo");
  $("#todo-btn").click();
  await until(() => !$("#todo").hidden && text("#todo").length > 60);
  ready("#todo");
  press("Escape");
  $('[data-page="history"]').click();
  await until(() => $("#history .h-empty"));
  ready("#history");
  $("#palette-btn").click();
  write($("dialog.palette input"), "lettre");
  await until(() => $("dialog.palette .p-note a"));
  assert.doesNotMatch(text("dialog.palette .p-note"), /connecte-toi/i);
});

test("une demande illisible est une erreur de la demande, une adresse inconnue dit de recharger (#287, #320)", async () => {
  const demo = await launch(0, { DEMO: "1" });
  try {
    const post = (body, path = "/api/acks") => demo.json(path, { method: "POST", headers: { "x-painel": "1", "content-type": "application/json" }, body });
    for (const body of ["{pas json", "null", "3"]) {
      const r = await post(body);
      assert.equal(r.status, 400, body), assert.match(r.json.error, /illisible\. Recharge la page/);
    }
    const lost = await demo.json("/api/nimporte");
    assert.equal(lost.status, 404), assert.match(lost.json.error, /trop ancienne : recharge-la/);
    assert.match((await post("{}")).json.error, /n’existe plus\. Actualise la page/);
  } finally {
    await demo.stop();
  }
});

test("chaque renvoi au guide mène à une vraie section, et une copie du projet choisit le sien (#321)", async () => {
  const slug = (title) => title.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s/g, "-");
  for (const [key, path] of Object.entries(PAGES)) {
    const [file, anchor] = path.split("#"), doc = await readFile(new URL(`../docs/${file}`, import.meta.url), "utf8");
    if (anchor) assert.ok([...doc.matchAll(/^#+ (.+)$/gm)].some(([, title]) => slug(title) === anchor), `${key} : ${path}`);
  }
  assert.match(guideLink("telephone"), /target="_blank" rel="noopener noreferrer"/);
  assert.ok((await readFile(new URL("../public/index.html", import.meta.url), "utf8")).includes(`href="${GUIDE}`), "le lien des réglages suit DOCS_URL");
  assert.equal(readDocs("https://exemple.test/guide"), "https://exemple.test/guide/");
  assert.equal(readDocs('https://exemple.test/a"><b'), "https://exemple.test/a%22%3E%3Cb/", "elle va telle quelle dans des liens");
  for (const bad of ["", "javascript:alert(1)", "guide", "https://a b"]) assert.equal(readDocs(bad), GUIDE, bad);
  assert.equal(rebrand(`const G = "${GUIDE}";`, "guide.js", { docs: 'https://x.test/"a/' }), 'const G = "https://x.test/\\"a/";');
});
