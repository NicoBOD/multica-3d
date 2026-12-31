import { test } from "node:test";
import assert from "node:assert/strict";
import { advance, summarize, plain, firstSentence } from "../context.mjs";

test("about = primeira fala do agente; now = última fala", () => {
  const r = summarize([
    { seq: 3, type: "text", content: "Pronto: **rótulo** publicado nas duas instalações. Detalhes abaixo." },
    { seq: 1, type: "text", content: "Vou mostrar no rótulo quantas atividades cada agente tem.\n\nDepois testo." },
    { seq: 2, type: "tool_use", tool: "Bash", input: { command: "npm test" } },
  ]);
  assert.equal(r.about, "Vou mostrar no rótulo quantas atividades cada agente tem.");
  assert.equal(r.now, "Pronto: rótulo publicado nas duas instalações.");
});

test("now = ferramenta em uso quando é a última coisa", () => {
  const r = summarize([
    { seq: 1, type: "text", content: "Vou rodar os testes." },
    { seq: 2, type: "tool_use", tool: "Bash", input: { command: "npm   test" } },
    { seq: 3, type: "tool_result", output: "ok" },
  ]);
  assert.equal(r.now, "🔧 Bash: npm test");
});

test("sem mensagens úteis: vazio; markdown, links, imagens e menções viram texto", () => {
  assert.deepEqual(summarize([]), { about: "", now: "" });
  assert.deepEqual(summarize(null), { about: "", now: "" });
  assert.equal(plain("Veja [o site](https://x.y) e ![img](a.png) com [@Ana](mention://agent/1) `npm`"), "Veja o site e com @Ana npm");
});

test("prefere a fala de planejamento a um status curto; ferramenta sem caminhos internos", () => {
  const r = summarize([
    { seq: 1, type: "text", content: "Servidor pronto." },
    { seq: 2, type: "text", content: "Vou ajustar o rótulo para mostrar o contexto real da tarefa." },
    { seq: 3, type: "tool_use", tool: "Read", input: { file_path: String.raw`C:\Users\x\work\repo\public\app.js` } },
  ]);
  assert.equal(r.about, "Vou ajustar o rótulo para mostrar o contexto real da tarefa.");
  assert.equal(r.now, "🔧 Read: app.js");
  const b = summarize([{ seq: 1, type: "tool_use", tool: "Bash", input: { command: 'cd "/c/Users/x/multica/workdir/repo" && npm test', description: "Rodar os testes" } }]);
  assert.equal(b.now, "🔧 Bash: Rodar os testes");
  const c = summarize([{ seq: 1, type: "tool_use", tool: "Bash", input: { command: "node /home/u/app/tools/build.mjs --out /home/u/app/dist\nsegunda linha" } }]);
  assert.equal(c.now, "🔧 Bash: node build.mjs --out dist");
});

test("frase curta demais continua no texto", () => {
  const r = summarize([{ seq: 1, type: "text", content: "Servidor pronto. Agora a parte visual: o rótulo mostra o assunto real." }]);
  assert.equal(r.about, "Servidor pronto. Agora a parte visual: o rótulo mostra o assunto real.");
});

test("frase longa é cortada com reticências", () => {
  const s = firstSentence("a".repeat(300), 50);
  assert.equal(s.length, 50);
  assert.ok(s.endsWith("…"));
});

const tool = (input, name = "Bash") => summarize([{ seq: 1, type: "tool_use", tool: name, input }]).now;
test("un chemin relatif, une adresse et un nom à tirets bas restent entiers", () => {
  assert.equal(tool({ command: "cat src/components/App.jsx" }), "🔧 Bash: cat src/components/App.jsx");
  assert.equal(tool({ file_path: "src/pages/mon_module.py" }, "Read"), "🔧 Read: src/pages/mon_module.py");
  assert.equal(tool({ file_path: "/home/x/projet/user_service.py" }, "Read"), "🔧 Read: user_service.py");
  assert.equal(tool({ url: "https://docs.example.com/guide/install" }, "WebFetch"), "🔧 WebFetch: https://docs.example.com/guide/install");
  assert.equal(tool({ description: "Relire docs/guide/plan.md" }), "🔧 Bash: Relire docs/guide/plan.md");
  assert.equal(tool({ command: "ls *.js | grep -v '#' > /tmp/sortie/liste.txt" }), "🔧 Bash: ls *.js | grep -v '#' > liste.txt");
  assert.equal(tool({ command: "node --out=/home/u/app/dist ~/projet/src/a.js" }), "🔧 Bash: node --out=dist a.js");
  assert.equal(plain("Relis `mon_module.py`, _vite_ et __fort__"), "Relis mon_module.py , vite et fort");
});

test("la coupe ne laisse jamais un demi-émoji", () => {
  for (let n = 60; n < 75; n++) assert.ok(tool({ description: `${"a".repeat(n)}🚀👩‍💻🚀🚀🚀🚀🚀🚀🚀` }).isWellFormed?.() ?? true, String(n));
  assert.equal(firstSentence(`${"a".repeat(8)}🚀bbbbbbb`, 10), "aaaaaaaa…");
});

test("ce que fait l'agent est masqué avant d'être raccourci", () => {
  const key = "ghp_abcDEF123456ghiJKL7890";
  assert.equal(tool({ command: `export GITHUB_TOKEN=${key}` }), "🔧 Bash: export GITHUB_TOKEN=[secret]");
  assert.equal(tool({ command: `curl -H "Authorization: Bearer ${key}" https://x.test` }), "🔧 Bash: curl -H \"Authorization: Bearer [secret]\" https://x.test");
  const r = summarize([{ seq: 1, type: "text", content: `Je vais essayer la clé ${key} de jean_paul@exemple.fr, au +212 6 12 34 56 78, tout de suite.` }]);
  assert.equal(r.about, "Je vais essayer la clé [secret] de j***@exemple.fr, au (téléphone), tout de suite.");
});

test("lire seulement la suite donne le même résumé que tout relire, sans garder les sorties d'outils (#256)", () => {
  const all = [];
  for (let n = 1; n <= 60; n++) all.push(n % 3 === 0 ? { seq: n, type: "tool_result", output: "x".repeat(4000) } : n % 3 === 1 ? { seq: n, type: "tool_use", tool: "Write", input: { file_path: `/home/x/projet/f${n}.js`, content: "y".repeat(9000) } } : { seq: n, type: "text", content: n === 8 ? "Je vais corriger la page d'accueil." : `Étape ${n} terminée.` });
  let ctx = null;
  for (let at = 0; at < all.length; at += 7) {
    ctx = advance(ctx, all.slice(0, at + 7).filter((m) => m.seq > (ctx?.last ?? 0)));
    const { about, now } = summarize(all.slice(0, at + 7));
    assert.deepEqual({ about: ctx.about, now: ctx.now }, { about, now }, `après ${at + 7}`);
  }
  assert.equal(ctx.last, 60);
  assert.ok(JSON.stringify(ctx.kept).length < 1500, "peu de mémoire");
  assert.deepEqual(advance(ctx, []).now, ctx.now, "rien de neuf");
  assert.deepEqual(advance(ctx, all).about, ctx.about, "une commande qui rend tout ne compte rien deux fois");
});
