// Lance le vrai serveur avec la fausse commande « multica », ses fichiers rangés dans un dossier d'essai.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const FILES = ["LOOK_FILE", "MEETING_FILE", "ACK_FILE", "NOTIFY_FILE", "REMINDER_FILE", "USAGE_FILE", "GARDEN_FILE", "FEATS_FILE", "CAT_FILE", "TRANSLATION_FILE", "SESSION_FILE", "TALK_FILE", "TODO_FILE", "SEEN_FILE", "PUSH_FILE"];
const here = (p) => fileURLToPath(new URL(p, import.meta.url));

/** Ce qui passe de la machine au serveur d'essai : ses propres réglages (ADMIN_PASSWORD_HASH, ALLOWED_HOSTS…) n'y ont pas leur place. */
const KEEP = ["PATH", "Path", "PATHEXT", "SystemRoot", "HOME", "TMPDIR", "TEMP", "TMP", "LANG", "TZ", "NODE_V8_COVERAGE"];
const base = Object.fromEntries(KEEP.filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));

// Windows n'a pas de signal d'arrêt : « kill » y coupe net. Le serveur d'essai reçoit alors l'arrêt par un message, comme Ctrl+C le lui donnerait.
const WINDOWS = process.platform === "win32";
const LISTEN = WINDOWS ? ["--import", `data:text/javascript,${encodeURIComponent('process.on("message", (s) => process.emit(s)); process.channel.unref();')}`] : [];

/** port 0 : un port libre, donné par le système, pour que deux suites lancées en même temps ne se gênent pas. */
export async function launch(port, env = {}, { root = here("../") } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "bureau-essai-"));
  const child = spawn(process.execPath, [...LISTEN, "server.mjs"], {
    cwd: root, stdio: ["ignore", "pipe", "pipe", ...(WINDOWS ? ["ipc"] : [])],
    env: { ...base, PROFIL: "poste", HOST: "127.0.0.1", PORT: String(port), MULTICA_BIN: here("faux-multica.mjs"), FAUX_DIR: dir, ...Object.fromEntries(FILES.map((f) => [f, join(dir, `${f}.json`)])), ...env },
  });
  let log = "";
  const ended = new Promise((ok) => child.once("exit", ok));
  child.stderr.on("data", (d) => (log += d));
  await new Promise((ok, ko) => {
    child.stdout.on("data", (d) => {
      const at = /Bureau des agents sur http:\/\/\S*:(\d+) /.exec((log += d));
      if (at) (port = Number(at[1])), ok();
    });
    child.once("exit", () => ko(new Error(log)));
  });
  const ask = (path, { method = "GET", headers = {}, body } = {}) => new Promise((ok, ko) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers: { host: "localhost", ...headers } }, ok).on("error", ko);
    req.end(body);
  });
  return {
    child, ended, dir, ask, port, log: () => log,
    async text(path, options) {
      const res = await ask(path, options), parts = [];
      for await (const d of res) parts.push(d);
      return { status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) };
    },
    async json(path, options) {
      const r = await this.text(path, options);
      return { ...r, json: JSON.parse(r.body.toString()) };
    },
    /** Une page ouverte : rend les messages reçus, et de quoi la fermer. */
    async page(path = "/api/events") {
      const res = await ask(path), got = [];
      let rest = "";
      res.on("data", (d) => {
        const parts = (rest + d).split("\n\n");
        rest = parts.pop();
        for (const p of parts) {
          const data = /^data: (.*)$/m.exec(p)?.[1];
          if (data) got.push({ name: /^event: (.*)$/m.exec(p)?.[1] ?? "message", data: JSON.parse(data) });
        }
      });
      res.on("error", () => {});
      return { got, close: () => res.destroy() };
    },
    calls: () => {
      try {
        return readFileSync(join(dir, "appels.log"), "utf8").trim().split("\n").map((l) => ({ at: Number(l.split(" ")[0]), args: l.slice(l.indexOf(" ") + 1) }));
      } catch {
        return [];
      }
    },
    /** Demande l'arrêt soigné, celui d'un redémarrage du service. */
    askStop: () => void (WINDOWS ? child.send("SIGTERM") : child.kill("SIGTERM")),
    async stop() {
      child.kill("SIGKILL"), await ended;
      await clear(dir);
    },
  };
}
/** Une fausse commande « multica » d'un essai : quelques lignes de Node (args, token). Un programme sans extension, comme la vraie ; Windows, lui, demande un script. Rend son chemin. */
export function fakeCommand(t, code) {
  const dir = mkdtempSync(join(tmpdir(), "multica-3d-")), bin = join(dir, WINDOWS ? "multica.mjs" : "multica");
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(bin, `#!/usr/bin/env node\nconst args = process.argv.slice(2).join(" "), token = process.env.MULTICA_TOKEN;\n${code}\n`, { mode: 0o755 });
  return bin;
}
/** Une commande lancée juste avant l'arrêt lui survit un instant et peut encore écrire dans le dossier : on recommence. */
export async function clear(dir, tries = 40) {
  for (;;) {
    try {
      return rmSync(dir, { recursive: true, force: true });
    } catch (e) {
      if (!["ENOTEMPTY", "EBUSY", "EPERM"].includes(e.code) || !--tries) throw e;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}
/** Attend qu'une condition soit vraie, sans boucle serrée. Le délai est large : une machine occupée n'est pas une erreur. */
export async function until(fn, ms = 30_000, step = 50) {
  for (const end = Date.now() + ms; Date.now() < end; ) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, step));
  }
  throw new Error(`rien au bout de ${ms} ms`);
}
