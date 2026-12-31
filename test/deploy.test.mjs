import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fileURLToPath(new URL("../deploy/update.sh", import.meta.url));

/** De vrais dépôts Git, et de fausses commandes sudo, systemctl et sleep : rien ne touche à la machine. */
function bench(t, names) {
  const root = mkdtempSync(join(tmpdir(), "bureau-maj-")), at = (...p) => join(root, ...p);
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const d of ["bin", "source", "etat"]) mkdirSync(at(d));
  const tool = (name, body) => writeFileSync(at("bin", name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  tool("sudo", 'shift 2; exec "$@"');
  tool("sleep", ":");
  // Un service « tourne » si son dossier ne contient pas le fichier « casse » ; « restart » refuse un service nommé dans etat/refus.
  tool("systemctl", `
echo "$*" >> "${root}/etat/appels"
for s; do :; done
case "$1" in
  cat) [ -d "${root}/$s" ];;
  restart) ! grep -qx "$s" "${root}/etat/refus" 2>/dev/null && [ ! -e "${root}/$s/refus" ];;
  is-active) [ ! -e "${root}/$s/casse" ];;
esac`);
  const env = { PATH: `${at("bin")}:${process.env.PATH}`, HOME: root, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "Essai", GIT_AUTHOR_EMAIL: "essai@exemple.test", GIT_COMMITTER_NAME: "Essai", GIT_COMMITTER_EMAIL: "essai@exemple.test", CONF: at("instances.conf") };
  const git = (dir, ...args) => execFileSync("git", ["-C", at(dir), ...args], { env, encoding: "utf8" }).trim();
  const head = (dir) => git(dir, "rev-parse", "HEAD");
  const publish = (files) => {
    for (const [name, text] of Object.entries(files)) text === null ? rmSync(at("source", name)) : writeFileSync(at("source", name), text);
    git("source", "add", "-A"), git("source", "commit", "-qm", "version");
    return head("source");
  };
  git("source", "init", "-qb", "main"), publish({ "app.txt": "1", "autre.txt": "1" });
  for (const n of names) execFileSync("git", ["clone", "-q", at("source"), at(n)], { env });
  const conf = (lines) => writeFileSync(at("instances.conf"), `# nom dossier service\n${lines.join("\n")}\n`);
  conf(names.map((n) => `${n} ${at(n)} ${n}`));
  return {
    at, git, head, publish, conf,
    run(...args) {
      rmSync(at("etat", "appels"), { force: true });
      const { status, stdout, stderr } = spawnSync("bash", [SCRIPT, ...args], { env, encoding: "utf8" });
      let calls = "";
      try { calls = readFileSync(at("etat", "appels"), "utf8"); } catch {}
      return { status, out: stdout + stderr, restarts: calls.split("\n").filter((l) => l.startsWith("restart")).map((l) => l.slice(8)) };
    },
  };
}
const skip = process.platform !== "linux" && "le script de mise à jour est pour Linux";

test("mise à jour : ne redémarre que ce qui a changé", { skip }, (t) => {
  const b = bench(t, ["un", "deux"]);
  assert.deepEqual([b.run().status, b.run().restarts], [0, []]);
  const next = b.publish({ "app.txt": "2" }), r = b.run();
  assert.deepEqual([r.status, r.restarts, b.head("un"), b.head("deux")], [0, ["un", "deux"], next, next]);
  b.git("un", "commit", "-qm", "à moi", "--allow-empty");
  assert.deepEqual([b.run().restarts, b.run("--force").restarts], [[], ["un", "deux"]], "un commit local en avance ne relance pas le bureau toutes les cinq minutes");
});

test("une version qui ne démarre pas n'est essayée qu'une fois, puis la suivante passe (#101)", { skip }, (t) => {
  const b = bench(t, ["un"]), good = b.head("un");
  b.publish({ casse: "" });
  writeFileSync(b.at("un", "autre.txt"), "réglage local");
  const first = b.run();
  assert.deepEqual([first.status, first.restarts, b.head("un")], [1, ["un", "un"], good]);
  assert.equal(readFileSync(b.at("un", "autre.txt"), "utf8"), "réglage local", "le retour en arrière n'efface pas un changement local");
  const again = b.run();
  assert.deepEqual([again.status, again.restarts, b.head("un")], [1, [], good], "le bureau qui marche n'est plus coupé, et systemd voit l'échec");
  assert.match(again.out, /ne démarre pas/);
  assert.equal(b.run("--force").restarts.length, 2);
  const fixed = b.publish({ casse: null }), last = b.run();
  assert.deepEqual([last.status, last.restarts, b.head("un")], [0, ["un"], fixed]);
});

test("une installation en erreur n'arrête pas les suivantes (#102)", { skip }, (t) => {
  const b = bench(t, ["un", "deux", "trois"]), old = b.head("un");
  b.conf([`absent ${b.at("nulle-part")} un`, `faute ${b.at("deux")} deuxx`, `un ${b.at("un")} un`, `trois ${b.at("trois")} trois`]);
  writeFileSync(b.at("etat", "refus"), "un\n"); // « systemctl restart » rend une erreur
  const next = b.publish({ "app.txt": "2" }), r = b.run();
  assert.equal(r.status, 1);
  assert.match(r.out, /absent: dossier illisible/), assert.match(r.out, /faute: service systemd inconnu/), assert.match(r.out, /un: ÉCHEC du démarrage/);
  assert.deepEqual([b.head("deux"), b.head("un"), b.head("trois")], [old, old, next], "revenu à l'ancienne version, et la dernière installation est à jour");
  // L'ancienne ne démarrait pas non plus : la panne n'est pas celle de la version, elle sera réessayée.
  rmSync(b.at("etat", "refus"));
  assert.deepEqual([b.run().restarts, b.head("un")], [["un"], next]);
});
