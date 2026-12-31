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

const body = (t) => /^<div class="md">([\s\S]*)<\/div>$/.exec(markdown(t))[1];
const a = (href, text = href) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;

test("les listes gardent leurs numéros et leurs niveaux", () => {
  assert.equal(body("1. Installer\n   - node\n   - git\n2. Lancer"), "<ol><li>Installer<ul><li>node</li><li>git</li></ul></li><li>Lancer</li></ol>");
  assert.equal(body("1. a\n\n2. b\n\n   suite\n3. c"), "<ol><li>a</li><li>b<p>suite</p></li><li>c</li></ol>");
  assert.equal(body("1. a\n```\nx\n```\n2. b"), '<ol><li>a</li></ol><pre>x</pre><ol start="2"><li>b</li></ol>');
  assert.equal(body("1. a\n   ```sh\n   ls\n     -l\n   ```\n2. b"), "<ol><li>a<pre>ls\n  -l</pre></li><li>b</li></ol>");
  assert.equal(body("3. c\n4. d\n7. g"), '<ol start="3"><li>c</li><li>d</li><li value="7">g</li></ol>');
  assert.equal(body("1. a\n1. b\n1. c"), "<ol><li>a</li><li>b</li><li>c</li></ol>"); // tout à 1 : la page compte
  assert.equal(body("1. a\n2. b\n\n1. autre"), "<ol><li>a</li><li>b</li></ol><ol><li>autre</li></ol>");
  assert.equal(body("- a\n  suite\n- b\n    - c\n      - d\nfin"), "<ul><li>a<br>suite</li><li>b<ul><li>c<ul><li>d</li></ul></li></ul></li></ul><p>fin</p>");
  assert.equal(body("- [ ] à faire\n- [x] fait"), '<ul><li><input type="checkbox" disabled> à faire</li><li><input type="checkbox" disabled checked> fait</li></ul>');
  assert.equal(body("> - a\n> - b"), "<blockquote><ul><li>a</li><li>b</li></ul></blockquote>");
  assert.equal(body("> un\n> deux"), "<blockquote>un<br>deux</blockquote>");
  assert.equal(body("1. a\n\t- b\n\t\t- c\n2. d"), "<ol><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ol>"); // retrait par tabulation
  assert.equal(body("- ```sh\n  ls\n  ```\n- b\n\nfin"), "<ul><li><pre>ls</pre></li><li>b</li></ul><p>fin</p>"); // code dès la ligne du point
});

test("tableaux : barre protégée ou dans du code, ligne de tirets, sans barres au bord, retour à la ligne", () => {
  const table = (...rows) => `<div class="md-table"><table>${rows.map((r, k) => `<tr>${r.map((c) => (k ? `<td>${c}</td>` : `<th>${c}</th>`)).join("")}</tr>`).join("")}</table></div>`;
  assert.equal(body("| a | b |\n|:--|--:|\n| `x \\| y` | 1 |\n| `p | q` | 2 |\n| - | - |\n| u<br>v | w \\| z |"), table(["a", "b"], ["<code>x | y</code>", "1"], ["<code>p | q</code>", "2"], ["-", "-"], ["u<br>v", "w | z"]));
  assert.equal(body("a | b\n---|---\n1 | 2\nfin"), `${table(["a", "b"], ["1", "2"])}<p>fin</p>`);
  assert.equal(body("a<br>b | c"), "<p>a&lt;br&gt;b | c</p>");
});

test("signes protégés, gras, barré, blocs de code", () => {
  assert.equal(body("\\*a\\* \\_b\\_ \\<c> C:\\Temp"), "<p>*a* _b_ &lt;c&gt; C:\\Temp</p>");
  assert.equal(body("__gras__ ~~barré~~ **2 * 3** ***tout***"), "<p><b>gras</b> <s>barré</s> <b>2 * 3</b> <em><b>tout</b></em></p>");
  assert.equal(body("mon__nom__ici __init__.py a_b_c"), "<p>mon__nom__ici __init__.py a_b_c</p>");
  assert.equal(body("````md\n```js\nx\n```\n````\nfin"), "<pre>```js\nx\n```</pre><p>fin</p>");
  assert.equal(body("```a``` puis"), "<p><code>a</code> puis</p>");
});

test("les adresses web sont des liens, http et https seulement, sans la ponctuation qui suit", () => {
  assert.equal(body("Voir https://exemple.fr/p_a_b?x=1&y=2, puis (https://b.fr/y). <https://c.fr/z>"), `<p>Voir ${a("https://exemple.fr/p_a_b?x=1&amp;y=2")}, puis (${a("https://b.fr/y")}). ${a("https://c.fr/z")}</p>`);
  assert.equal(body('[doc](https://a.fr "Titre") [w](https://a.fr/A_(b)) https://a.fr/A_(b)'), `<p>${a("https://a.fr", "doc")} ${a("https://a.fr/A_(b)", "w")} ${a("https://a.fr/A_(b)")}</p>`);
  assert.equal(body("**https://a.fr** [voir https://b.fr](https://c.fr)"), `<p><b>${a("https://a.fr")}</b> ${a("https://c.fr", "voir https://b.fr")}</p>`);
  for (const t of ["`https://a.fr`", "```\nhttps://a.fr\n```", "javascript:alert(1)", "[x](javascript:alert(1))", "<javascript:alert(1)>", "ftp://a.fr", "https://", "[x](data:text/html,a)"]) assert.ok(!markdown(t).includes("<a "), t);
  for (const t of ['https://a.fr/"onmouseover="alert(1)', '<https://a.fr/"onmouseover="x">', '[x](https://a.fr/"onmouseover="x)', "[x](https://a.fr/'><img src=x>)"]) {
    const tags = markdown(t).match(/<[^>]*>/g).join("").replaceAll(/href="[^"]*"/g, "");
    assert.doesNotMatch(tags, /onmouseover|<img/, t);
  }
});
