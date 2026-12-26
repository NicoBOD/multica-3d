import test from "node:test";
import assert from "node:assert/strict";
import { markdown } from "../public/markdown.js";

const ID = "f0000000-0000-4000-8000-000000009900", AT = `/api/attachments/${ID}/download`;

test("une image et un fichier joints passent par le bureau, avec leur nom échappé", () => {
  assert.match(markdown(`![vue du port](${AT})`), new RegExp(`<button type="button" class="md-img" data-ok data-file="${ID}" data-name="vue du port"><img src="/api/files/${ID}"`));
  assert.match(markdown(`!file[rapport\\[v2\\].pdf](https://multica.test${AT}?x=1)`), new RegExp(`<a class="md-file" href="/api/files/${ID}\\?telecharger" download="rapport\\[v2\\].pdf">`));
  const bad = markdown(`![" onerror="alert(1)](${AT})`);
  assert.ok(!/ onerror="/.test(bad) && bad.includes("&quot; onerror=&quot;"));
  assert.ok(!markdown("![x](https://ailleurs.test/pixel.png)").includes("<img")); // rien ne se charge d'un autre site
});

test("les mentions se lisent comme des noms et un ticket mentionné ouvre sa fiche", () => {
  assert.ok(markdown(`[@Designer](mention://agent/${ID})`).includes(`<p><b class="at">@Designer</b></p>`));
  assert.match(markdown(`[DEMO-1](mention://issue/${ID})`), new RegExp(`<a href="#t=${ID}">DEMO-1</a>`));
});

test("un texte ne peut pas imiter les marques internes, ni bloquer la page", () => {
  const u = "\u0001";
  assert.ok(markdown(`${u}9${u} \`a\``).includes("<p>9 <code>a</code></p>"));
  assert.ok(!/data-name="[^"]*<a /.test(markdown(`[lien](https://a.test/) ![${u}0${u}](${AT})`)));
  const start = Date.now();
  markdown("[".repeat(60_000));
  markdown("[a".repeat(30_000));
  assert.ok(Date.now() - start < 3000);
});
