import test from "node:test";
import assert from "node:assert/strict";
import { redactSecrets } from "../actions.mjs";
import { inFrench } from "../answers.mjs";
import { firstSentence, plain, redact, summarize } from "../context.mjs";
import { flat } from "../find.mjs";
import { plain as minutes } from "../meetings.mjs";

// Tout ce qu'écrit un agent passe par ces fonctions, sur le fil principal : leur durée doit suivre la longueur
// du texte, pas son carré. 100 000 signes se lisent en quelques millisecondes ; au carré, il faut plus de dix secondes.
const reads = { redact, redactSecrets, plain, flat, minutes, inFrench, firstSentence: (t) => firstSentence(t, 160),
  summarize: (t) => summarize([{ seq: 1, type: "text", content: t }, { seq: 2, type: "tool_use", tool: "Bash", input: { command: t } }]) };
const long = { "un vidage hexadécimal": "0a1f", "des crochets ouverts": "[", "des images sans fin": "![a](", "des mentions sans fin": "[@a](mention://agent/", "des retours à la ligne": "\n", "des espaces": " ", "des arobases": "a@", "des domaines sans fin": "a@b." };

for (const [name, read] of Object.entries(reads)) test(`${name} : un très long texte ne fige pas le serveur`, () => {
  for (const [what, unit] of Object.entries(long)) {
    const text = `${unit.repeat(100_000 / unit.length)}x`, start = performance.now();
    read(text);
    const ms = performance.now() - start;
    assert.ok(ms < 1000, `${what} : ${Math.round(ms)} ms`);
  }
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
