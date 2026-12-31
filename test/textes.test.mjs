// Les mots de l'écran : un seul par chose (glossaire de CONTRIBUTING.md), une ponctuation française, et rien d'anglais.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { stringsOf } from "./textes.mjs";

const root = new URL("../", import.meta.url), read = (f) => readFile(new URL(f, root), "utf8");
/** Déjà écrits dans des tickets : le bureau les reconnaît à ces mots. */
const SIGNED = /Envoyé depuis le panneau|^(💬 )?Conversation depuis le panneau$/;
// Des listes de mots à reconnaître, des textes religieux et la démonstration, dont les tickets sont inventés.
const APART = /^(demo.*\.mjs|public\/(trade|verses-data|prayer|circle|packs|templates|mentions)\.js)$/;

const CODE = /\b(vec[234]|float|uniform|varying|attribute)\b|^\s*[.#[]/; // des programmes de la carte graphique, et des sélecteurs

/** Ce qui se lit à l'écran dans une chaîne : le texte entre les balises, et les attributs qui se voient ou s'entendent. */
function phrases(text) {
  const said = [...text.matchAll(/\b(?:title|aria-label|placeholder|alt)="([^"]*)"/g)].map((m) => m[1]);
  return [...text.replace(/<[^<>]*>/g, "\n").split("\n"), ...said].map((x) => x.replace(/\s+/g, " ").trim()).filter((x) => /^[«…\s]*\p{Lu}.*\p{Ll}{2}|\p{Ll}{2,} \p{Ll}{2,}/u.test(x) && !/^[\w./-]+$/.test(x) || /^\p{Lu}\p{Ll}+$/u.test(x));
}
async function shown() {
  const files = [...(await readdir(root)).filter((f) => f.endsWith(".mjs")), ...(await readdir(new URL("public/", root))).filter((f) => f.endsWith(".js")).map((f) => `public/${f}`)].filter((f) => !APART.test(f));
  const out = [];
  for (const f of files) for (const { line, text } of stringsOf(await read(f))) if (!SIGNED.test(text.trim()) && !CODE.test(text)) out.push(...phrases(text).map((said) => ({ at: `${f}:${line}`, said })));
  const html = (await read("public/index.html")).replace(/<(script|style)[\s\S]*?<\/\1>/g, "");
  return [...out, ...phrases(html).map((said) => ({ at: "public/index.html", said }))];
}
const said = await shown(), refuse = (rule, not = /$^/) => said.filter((x) => rule.test(x.said) && !not.test(x.said)).map((x) => `${x.at} : ${x.said.slice(0, 140)}`);

test("les textes de l'écran se lisent bien dans le code", () => {
  assert.ok(said.length > 2500, `${said.length} textes seulement`);
  assert.deepEqual(stringsOf('// "a"\nconst x = "b", r = /["/]/, y = `c ${z ? "d" : 1} e`;').map((s) => [s.line, s.text]), [[2, "b"], [2, "d"], [2, "c … e"]]);
});

test("un seul mot par chose, celui du glossaire (#317, #318)", () => {
  const OLD = {
    "compétence": /\bskills?\b(?!\.sh)/i, "machine ou outil d’IA": /\bruntimes?\b|\bmoteurs?\b/i, "consignes": /\binstructions?\b|prompt système/i, "réflexion": /\braisonnement/i, "en même temps": /exécutions? simultanée/i,
    "discussion": /\bconversations?\b|\bChats? avec\b|^Chats$/i, "jetons": /\btokens?\b/i, "jeton d’accès": /\b(le|un|ce) jeton\b(?! d’accès| mesuré)/i, "appel extérieur": /\bwebhooks?\b|\blivraisons? de\b|^Livraisons$/i, "réveil": /\bfaire revenir\b|\bretours prévus/i,
    "exécution réussie": /tâches? (?:… )?réussie/i, "bureau": /\bpanneau\b(?! des heures)/i, "En réserve": /\bbacklog\b/i, "hors ligne": /\boffline\b/i, "Place d’origine": /disposition d’origine/i,
  };
  // « multica … » : une commande à taper. « SKILL.md » : le nom d'un vrai fichier.
  assert.deepEqual(Object.entries(OLD).flatMap(([good, bad]) => refuse(bad, /^multica |SKILL\.md|« skill »|^Panneau$|^pour avec sans|^resume commentaires/).map((x) => `« ${good} » dans ${x}`)), []);
});

test("pluriels accordés, guillemets français, espace avant les signes doubles (#319)", () => {
  assert.deepEqual(refuse(/\p{Ll}\(s\)/u), [], "accorde avec plural() de public/locale.js");
  assert.deepEqual(refuse(/[\p{Ll}’»…][?!;](\s|$)/u), [], "une espace avant « ? ! ; »");
  assert.deepEqual(refuse(/[\p{Ll}»] ?"[\p{L}…]/u, /=|\{|px /), [], "« … » plutôt que des guillemets droits");
  assert.deepEqual(refuse(/\p{Ll}'\p{Ll}/u), [], "l'apostrophe ’");
});

test("aucun message ne dit « invalide » sans dire quoi faire, ni ne renvoie à un fichier (#320, #321)", () => {
  assert.deepEqual(refuse(/\binvalides?\b|\binconnue?s?\b/i, /exemple|5 champs|cinq champs|chemin invalide|(tarif|modèle|État|actuel) inconnu|de nouveau|écris |est utilisé|est ignoré|^JSON invalide renvoyé/i), [], "dis ce qui s’est passé, puis un geste");
  assert.deepEqual(refuse(/README|docs\/\w/), [], "mets un lien : guideLink() de public/guide.js");
});
