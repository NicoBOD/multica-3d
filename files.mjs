// Fichiers joints aux tickets : reçus du navigateur en flux, passés à la CLI (--attachment), puis
// effacés ; et lecture des fichiers déjà joints (attachment download).
//
// Rien de ce qui vient du navigateur ou de Multica n'est cru sur parole : le nom est nettoyé, le
// dossier est tiré au hasard, la taille est comptée pendant l'envoi, et le type d'une image se lit
// dans ses premiers octets. Tout le reste se télécharge, sans jamais s'ouvrir dans la page.

import { createWriteStream } from "node:fs";
import { lstat, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export const MAX_SIZE = 10 * 1024 * 1024, MAX_FILES = 5;
const MAX_WAITING = 40; // fichiers reçus et pas encore envoyés, tous navigateurs confondus
const WAIT_MS = 10 * 60_000, KEEP_MS = 30 * 60_000, KEEP_BYTES = 48 * 1024 * 1024, MAX_READ = 30 * 1024 * 1024;
const TOKEN = /^[0-9a-f]{32}$/;
export const FILE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const fail = (status, message) => Object.assign(new Error(message), { status });

/** Un nom simple, sans dossier, sans caractère invisible, qui ne peut pas passer pour une option. */
export function safeName(raw) {
  let s = String(raw ?? "").normalize("NFC").split(/[\\/]/).at(-1)
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/gu, "").replace(/[<>:"|?*`$,]/g, "_").replace(/\s+/g, " ").trim().replace(/^[.\-\s]+/, "").replace(/[.\s]+$/, "");
  const ext = /\.[A-Za-z0-9]{1,10}$/.exec(s)?.[0] ?? "";
  const stem = [...s.slice(0, s.length - ext.length)].slice(0, 80).join("").trim();
  return stem ? stem + ext : `fichier${ext}`;
}

/** Le type d'une image d'après ses premiers octets ; null pour tout le reste (SVG et HTML compris). */
export function imageType(b) {
  const at = (n, s) => b.length >= n + s.length && b.toString("latin1", n, n + s.length) === s;
  if (at(0, "\x89PNG\r\n\x1a\n")) return "image/png";
  if (at(0, "\xff\xd8\xff")) return "image/jpeg";
  if (at(0, "GIF87a") || at(0, "GIF89a")) return "image/gif";
  if (at(0, "RIFF") && at(8, "WEBP")) return "image/webp";
  return null;
}

/** En-têtes d'un fichier rendu au navigateur : une vraie image s'affiche, tout le reste se télécharge. */
export function headersOf(name, data, { download = false } = {}) {
  const type = download ? null : imageType(data);
  const clean = safeName(name), ascii = clean.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\%]/g, "_") || "fichier";
  return {
    "content-type": type ?? "application/octet-stream",
    "content-length": data.length,
    "content-disposition": `${type ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(clean).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    "cross-origin-resource-policy": "same-origin",
    "cache-control": "private, max-age=3600",
  };
}

/** closed : la démonstration en lecture seule, où un fichier reçu ne partirait nulle part. */
export function createFiles({ multica, dir = tmpdir(), now = () => Date.now(), closed = false }) {
  const waiting = new Map(); // jeton → { folder, path, name, size, at, busy }
  let incoming = 0;

  const drop = async (token) => {
    const f = waiting.get(token);
    waiting.delete(token);
    if (f) await rm(f.folder, { recursive: true, force: true }).catch(() => {});
  };
  const sweep = () => Promise.all([...waiting].filter(([, f]) => !f.busy && now() - f.at > WAIT_MS).map(([t]) => drop(t)));
  setInterval(() => (sweep(), prune()), 60_000).unref();
  // Un arrêt brutal a pu laisser des fichiers, ou le texte d'une demande (actions.mjs) : au démarrage, ceux de plus d'une heure s'en vont.
  const tidy = async () => {
    for (const n of await readdir(dir)) {
      const old = /^painel-((fichier|lecture)-)?\w{6}$/.test(n) && (await lstat(join(dir, n)).catch(() => null));
      if (old && now() - old.mtimeMs > 60 * 60_000) await rm(join(dir, n), { recursive: true, force: true }).catch(() => {});
    }
  };
  tidy().catch(() => {});

  /** Un fichier envoyé tel quel dans le corps de la requête, écrit au fur et à mesure. */
  async function receive(req, rawName) {
    if (Number(req.headers["content-length"] ?? 0) > MAX_SIZE) throw fail(413, "Fichier trop gros : 10 Mo au maximum.");
    await sweep();
    if (waiting.size + incoming >= MAX_WAITING) throw fail(429, "Trop de fichiers en attente. Réessaie dans quelques minutes.");
    incoming++;
    let folder = null;
    try {
      folder = await mkdtemp(join(dir, "painel-fichier-"));
      const name = safeName(rawName), path = join(folder, name);
      let size = 0;
      await pipeline(req, new Transform({
        transform(chunk, _enc, next) {
          size += chunk.length;
          next(size > MAX_SIZE ? fail(413, "Fichier trop gros : 10 Mo au maximum.") : null, chunk);
        },
      }), createWriteStream(path, { flags: "wx", mode: 0o600 }));
      if (!size) throw fail(400, "Ce fichier est vide.");
      const token = randomBytes(16).toString("hex");
      waiting.set(token, { folder, path, name, size, at: now(), busy: false });
      return { id: token, name, size };
    } catch (e) {
      if (folder) await rm(folder, { recursive: true, force: true }).catch(() => {});
      throw e.status ? e : fail(400, "Le fichier n’est pas arrivé en entier.");
    } finally {
      incoming--;
    }
  }

  /** Donne les chemins à `fn`, puis efface les fichiers, que l'envoi ait réussi ou non. */
  async function use(tokens, fn) {
    const list = tokens ?? [];
    if (!Array.isArray(list) || list.length > MAX_FILES) throw fail(400, `${MAX_FILES} fichiers au maximum.`);
    const ids = [...new Set(list)];
    const found = ids.map((t) => (TOKEN.test(t) ? waiting.get(t) : null));
    if (found.some((f) => !f || f.busy)) throw fail(410, "Un fichier joint n’est plus là : ajoute-le de nouveau.");
    for (const f of found) f.busy = true;
    try {
      return await fn(found.map((f) => f.path));
    } finally {
      await Promise.all(ids.map(drop));
    }
  }

  // ---------- fichiers déjà joints ----------
  const kept = new Map(); // identifiant → { at, file } ; un fichier joint ne change jamais
  const asked = new Map(); // lectures en route
  /** Les fichiers gardés trop longtemps, ou de trop, s'en vont : à chaque lecture, et chaque minute même si personne n'en ouvre. */
  function prune() {
    let total = 0;
    for (const [k, v] of [...kept].reverse()) if ((total += v.file.data.length) > KEEP_BYTES || now() - v.at > KEEP_MS) kept.delete(k);
  }
  let running = 0;
  const queue = [];
  /** Quatre lectures à la fois : une fiche pleine d'images ne lance pas vingt commandes d'un coup. */
  async function turn(fn) {
    if (running >= 4) await new Promise((r) => queue.push(r));
    running++;
    try {
      return await fn();
    } finally {
      running--;
      queue.shift()?.();
    }
  }
  async function download(id) {
    const folder = await mkdtemp(join(dir, "painel-lecture-"));
    try {
      await multica(["attachment", "download", id, `--output-dir=${folder}`], { json: false });
      const [name] = await readdir(folder);
      const info = name && await lstat(join(folder, name));
      if (!info?.isFile()) throw fail(404, "Fichier introuvable.");
      if (info.size > MAX_READ) throw fail(413, "Fichier trop gros pour passer par le bureau : ouvre-le dans Multica.");
      return { name, data: await readFile(join(folder, name)) };
    } finally {
      await rm(folder, { recursive: true, force: true }).catch(() => {});
    }
  }
  async function read(id) {
    const hit = kept.get(id);
    if (hit && now() - hit.at < KEEP_MS) return hit.file;
    if (!asked.has(id)) asked.set(id, turn(() => download(id)).finally(() => asked.delete(id)));
    const file = await asked.get(id);
    kept.delete(id);
    kept.set(id, { at: now(), file });
    prune();
    return file;
  }

  /** Routes /api/files*. Rend true si la requête était pour ici. */
  async function handle(req, res, path, url, { send, access }) {
    if (path === "/api/files" && req.method === "POST") {
      if (!access?.canAct) throw fail(403, "Connecte-toi pour joindre un fichier.");
      if (closed) throw fail(403, "La démonstration ne garde aucun fichier.");
      let name = "";
      try {
        name = decodeURIComponent(req.headers["x-file-name"] ?? "");
      } catch {}
      return send(res, 200, await receive(req, name)), true;
    }
    const m = /^\/api\/files\/([^/]+)$/.exec(path);
    if (m && req.method === "GET") {
      if (!FILE_ID.test(m[1])) throw fail(400, "Ce fichier n’existe plus. Actualise la fiche.");
      const file = await read(m[1].toLowerCase());
      // Sans mot de passe, le bureau masque les secrets dans les textes : un fichier, lui, ne peut pas l'être.
      if (!access?.canAct && !imageType(file.data)) throw fail(403, "Connecte-toi pour télécharger ce fichier.");
      res.writeHead(200, headersOf(file.name, file.data, { download: url.searchParams.has("telecharger") }));
      res.end(file.data);
      return true;
    }
    return false;
  }

  return { receive, use, read, handle, get waiting() { return waiting.size; }, get kept() { return kept.size; } };
}
