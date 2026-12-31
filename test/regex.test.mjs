import test from "node:test";
import assert from "node:assert/strict";
import { inFrench } from "../answers.mjs";
import { firstSentence, plain, summarize } from "../context.mjs";
import { flat } from "../find.mjs";
import { mask, redact, redactSecrets } from "../mask.mjs";
import { plain as minutes } from "../meetings.mjs";
import { markdown } from "../public/markdown.js";

// Tout ce qu'écrit un agent passe par ces fonctions, sur le fil principal : leur durée doit suivre la longueur
// du texte, pas son carré. 100 000 signes se lisent en quelques millisecondes ; au carré, il faut plus de dix secondes.
const reads = { mask, redact, redactSecrets, plain, flat, minutes, inFrench, firstSentence: (t) => firstSentence(t, 160),
  summarize: (t) => summarize([{ seq: 1, type: "text", content: t }, { seq: 2, type: "tool_use", tool: "Bash", input: { command: t } }]) };
const long = { "un vidage hexadécimal": "0a1f", "des crochets ouverts": "[", "des images sans fin": "![a](", "des mentions sans fin": "[@a](mention://agent/", "des retours à la ligne": "\n", "des espaces": " ", "des arobases": "a@", "des domaines sans fin": "a@b.",
  "des lettres": "a", "des tirets bas": "a_", "des tirets": "-eyJ", "des jetons à moitié écrits": "eyJabcdefghi.", "des majuscules mêlées": "aB3/", "des chiffres": "0 1", "des indicatifs": "+33 6 ", "des mots de passe": "password: ", "des clés sans valeur": "token \"",
  "des guillemets ouverts": "secret=\"a", "des adresses à moitié écrites": "://a:b", "des clés à tirets": "sk-ant-", "des porteurs": "bearer ", "des chemins": "/a/b=", "des en-têtes": "authorization: basic " };
const alone = { "un seul jeton sans point": `eyJ${"a".repeat(100_000)}`, "un domaine sans fin": `a@${"b".repeat(100_000)}`, "un mot de passe d'adresse sans fin": `://a:${"b".repeat(100_000)}`, "des parenthèses après un nom": `token: ${")".repeat(100_000)}x`, "une suite de tirets bas": `a${"_".repeat(100_000)}b`, "des espaces après un nom": `password${" ".repeat(100_000)}x` };

const time = (fn) => { const start = performance.now(); fn(); return performance.now() - start; };
/** Une machine lente (Windows sur GitHub) peut dépasser la limite : là, un texte quatre fois plus long doit prendre environ quatre fois plus de temps, pas seize. */
function quick(limit, what, run) {
  const ms = time(() => run(1));
  if (ms < limit) return;
  const quarter = time(() => run(4));
  assert.ok(ms < 5 * limit && ms < 8 * quarter, `${what} : ${Math.round(ms)} ms, et ${Math.round(quarter)} ms pour le quart du texte`);
}

for (const [name, read] of Object.entries(reads)) test(`${name} : un très long texte ne fige pas le serveur`, () => {
  for (const [what, text] of [...Object.entries(long).map(([k, unit]) => [k, `${unit.repeat(100_000 / unit.length)}x`]), ...Object.entries(alone)]) {
    quick(1000, what, (part) => read(text.slice(-text.length / part)));
  }
});

test("la mise en forme d'un très long texte ne fige pas la page, quels que soient les signes répétés", () => {
  const units = ["`", "``a`", "[", "[a", "[a](", "[a](\\(a\\)", "**", "**a", "__", "__a ", " _a", "*a**b", "~~", "~~a", "<https://", "https://a.fr)", "https://a.fr!", "!", "|", "| a ", "`a|", "|-", "> ", ">", "- ", "1. a\n", "  - a\n", "\n", " ", "- - ", "\\", "<br ", "~~~\n", "# "];
  for (const unit of units) {
    quick(1500, JSON.stringify(unit), (part) => {
      const text = unit.repeat(100_000 / part / unit.length);
      markdown(`${text}x`), markdown(`a | b\n${text}\n[a](${text}`);
    });
  }
  assert.ok(time(() => markdown(Array.from({ length: 1000 }, (_, k) => `${"  ".repeat(k)}- x`).join("\n"))) < 1500, "des listes emboîtées sans fin");
});

test("e-mails et téléphones restent masqués, où qu'ils soient dans la phrase", () => {
  assert.equal(redact("Écris à jean.dupont+x@exemple.fr, puis à b@c.co.uk."), "Écris à j***@exemple.fr, puis à b***@c.co.uk.");
  assert.equal(redact("a@b.com_bob@c.fr"), "a***@b.com_***@c.fr");
  assert.equal(redact("un@deux@trois.fr et @seul"), "un@d***@trois.fr et @seul");
  assert.equal(redact("Appelle le 06 12 34 56 78 (réf. 2026-12-31)"), "Appelle le (téléphone) (réf. 2026-12-31)");
  assert.equal(redact(null), "");
});

test("liens, images et mentions : le texte lisible ne change pas", () => {
  const text = "Vois [le site](https://x.y/a_(b)) et ![vue](a.png) avec [@Ana](mention://agent/1).";
  assert.equal(plain(text), "Vois le site) et avec @Ana.");
  assert.equal(minutes("Fait par [@Ana](mention://agent/1)\n\n\n---\n_Envoyé depuis le panneau._\n"), "Fait par @Ana");
  assert.equal(inFrench("Lequel ?\n - Other (write your own answer)"), "Lequel ?");
});
