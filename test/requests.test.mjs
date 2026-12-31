import test from "node:test";
import assert from "node:assert/strict";
import { connect } from "node:net";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { hashPassword } from "../actions.mjs";
import { launch, until } from "./serveur.mjs";

/** Une demande écrite telle quelle : un client ordinaire corrigerait l'adresse avant de l'envoyer. */
const raw = (port, path, headers = "") => new Promise((ok, ko) => {
  let got = "";
  const s = connect(port, "127.0.0.1", () => s.write(`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n${headers}\r\n`));
  s.on("data", (d) => (got += d)).on("close", () => ok(Number(/^HTTP\/1\.1 (\d+)/.exec(got)?.[1]) || null)).on("error", ko);
});

test("une adresse illisible reçoit un refus, et le bureau reste ouvert", async () => {
  const s = await launch(3127);
  try {
    for (const path of ["//", "/\\", "http://[", "//#t=1"]) {
      assert.equal(await raw(3127, path), 400, path);
      assert.equal(await raw(3127, "/robots.txt"), 200, `après ${path}`);
    }
    assert.equal(s.child.exitCode, null);
  } finally {
    await s.stop();
  }
});

test("un cookie illisible vaut une absence de cookie, et le bureau reste ouvert", async () => {
  const s = await launch(3128, { ADMIN_PASSWORD_HASH: hashPassword("essai"), SESSION_SECRET: "essai" });
  try {
    for (const cookie of ["%", "%E0%A4%A", "%.%", "."]) {
      assert.equal(await raw(3128, "/api/office", `Cookie: painel_3128=${cookie}\r\n`), 401, cookie);
      assert.equal(await raw(3128, "/", `Cookie: painel_3128=${cookie}\r\n`), 200, "la page de connexion s'affiche");
    }
    // Une vraie session marche toujours.
    const login = await s.ask("/api/login", { method: "POST", headers: { "content-type": "application/json", "x-painel": "1" }, body: JSON.stringify({ password: "essai" }) });
    const cookie = String(login.headers["set-cookie"]).split(";")[0];
    login.resume();
    assert.equal(await raw(3128, "/api/office", `Cookie: ${cookie}\r\n`) === 401, false);
    assert.equal(s.child.exitCode, null);
  } finally {
    await s.stop();
  }
});

test("démonstration en ligne : un visiteur ne remplit ni les fichiers ni le disque", async () => {
  const s = await launch(31812, { DEMO: "1" });
  try {
    const post = (path, body) => s.text(path, { method: "POST", headers: { "x-painel": "1", "content-type": "application/json" }, body: JSON.stringify(body) });
    const id = (n) => `abcd0000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    await until(async () => (await s.text("/api/office")).status === 200);
    const { json } = await s.json("/api/office");
    assert.equal((await post(`/api/agents/${id(1)}/look`, { outfit: "terno" })).status, 404, "agent inventé");
    assert.equal((await post(`/api/agents/${json.agents[0].id}/look`, { outfit: "terno" })).status, 200);
    for (let n = 0; n < 230; n++) await post("/api/acks", { id: id(n) });
    assert.equal(Object.keys(JSON.parse(readFileSync(join(s.dir, "ACK_FILE.json"), "utf8")).runs).length, 200);
    assert.equal(Object.keys(JSON.parse(readFileSync(join(s.dir, "LOOK_FILE.json"), "utf8"))).length, 1);
    const file = await s.text("/api/files", { method: "POST", headers: { "x-painel": "1", "x-file-name": "a.png" }, body: "contenu" });
    assert.equal(file.status, 403), assert.match(file.body.toString(), /démonstration/);
  } finally {
    await s.stop();
  }
});

test("toute réponse interdit de deviner le type, et la page refuse les cadres", async () => {
  const s = await launch(31813, { DEMO: "1", BRAND_NAME: 'Chez "Nico"' });
  try {
    for (const path of ["/", "/app.js", "/api/me", "/absent"]) {
      const { headers } = await s.text(path);
      assert.deepEqual([headers["x-content-type-options"], headers["referrer-policy"]], ["nosniff", "no-referrer"], path);
    }
    const page = await s.text("/");
    assert.match(page.headers["content-security-policy"], /script-src 'self' 'sha256-/), assert.equal(page.headers["x-frame-options"], "DENY");
    assert.match(page.body.toString(), /<title>Bureau des agents · Chez &#34;Nico&#34;<\/title>/);
    assert.match((await s.text("/looks.js")).body.toString(), /"Polo Chez \\"Nico\\""/);
  } finally {
    await s.stop();
  }
});
