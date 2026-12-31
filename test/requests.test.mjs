import test from "node:test";
import assert from "node:assert/strict";
import { connect } from "node:net";
import { hashPassword } from "../actions.mjs";
import { launch } from "./serveur.mjs";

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
