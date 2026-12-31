// Fichiers de l'interface et réponses JSON : compressés, et gardés par le navigateur tant qu'ils n'ont pas changé.
// La compression se fait hors du fil principal, une seule fois par fichier, et reste en mémoire.

import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";

export const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".glb": "model/gltf-binary",
  ".txt": "text/plain; charset=utf-8",
};
// Les images et les polices sont déjà compressées ; les modèles 3D (.glb) ne le sont pas.
const SHRINKS = new Set([".html", ".js", ".css", ".svg", ".glb", ".txt"]);
const SMALL = 1024; // en dessous, compresser ne change rien

/** Le nom et le logo de l'installation (BRAND_NAME, BRAND_LOGO), protégés selon l'endroit : texte d'une page, ou chaîne entre guillemets droits d'un script. */
export function rebrand(text, file, { name = "", logo = "" }) {
  const safe = /\.html$/.test(file) ? (v) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`) : (v) => JSON.stringify(v).slice(1, -1);
  if (name) text = text.replaceAll("Multica 3D", () => safe(name));
  if (logo) text = text.replaceAll("/brand/logo.svg", () => safe(logo));
  return text;
}

/** En-têtes de toute réponse : le type annoncé fait foi, et l'adresse du bureau (qui peut contenir un ticket) ne part nulle part. */
export const SAFE_HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
/**
 * En-têtes d'une page : rien ne s'exécute sauf nos fichiers et les scripts écrits dans la page, reconnus à leur empreinte.
 * Une valeur mal échappée resterait donc sans effet. Les styles en ligne servent partout : ils restent permis.
 * logo : une image prise sur un autre site (BRAND_LOGO).
 */
export function pageHeaders(html, { logo = "" } = {}) {
  const own = [...String(html).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].filter(([, attrs]) => !/\bsrc=/.test(attrs))
    .map(([, , code]) => `'sha256-${createHash("sha256").update(code.replace(/\r\n?/g, "\n")).digest("base64")}'`); // le navigateur lit les fins de ligne ainsi
  const at = /^(https?:)?\/\//i.exec(logo) && URL.canParse(logo, "http://x") ? new URL(logo, "http://x") : null, from = at ? ` ${/^h/i.test(logo) ? at.origin : at.host}` : ""; // « //site/logo.svg » suit le protocole de la page
  const policy = { "default-src": "'self'", "script-src": ["'self'", ...own].join(" "), "style-src": "'self' 'unsafe-inline'", "img-src": `'self' data: blob:${from}`, "media-src": "'self' blob:",
    "connect-src": "'self' blob: data:", "object-src": "'none'", "base-uri": "'none'", "form-action": "'self'", "frame-ancestors": "'none'" };
  return { "content-security-policy": Object.entries(policy).map((d) => d.join(" ")).join("; "), "x-frame-options": "DENY" };
}

const gzip = promisify(zlib.gzip), brotli = zlib.brotliCompress && promisify(zlib.brotliCompress), C = zlib.constants;
const pack = {
  br: (body, quality) => brotli(body, { params: { [C.BROTLI_PARAM_QUALITY]: quality, [C.BROTLI_PARAM_SIZE_HINT]: body.length } }),
  gzip: (body, level) => gzip(body, { level }),
};

/** Le meilleur format accepté par le navigateur : « br », « gzip », ou null pour l'original. */
export function encodingOf(header) {
  const ok = new Set();
  for (const part of String(header ?? "").toLowerCase().split(",")) {
    const [name, ...rest] = part.split(";").map((x) => x.trim());
    if (!rest.some((x) => /^q=0(?:\.0*)?$/.test(x))) ok.add(name);
  }
  return brotli && ok.has("br") ? "br" : ok.has("gzip") || ok.has("*") ? "gzip" : null;
}
/** Le navigateur a-t-il déjà cette version ? */
export function fresh(header, tag) {
  const bare = (t) => t.trim().replace(/^W\//, "");
  return Boolean(header) && String(header).split(",").some((t) => t.trim() === "*" || bare(t) === bare(tag));
}

/**
 * Sert les fichiers de `dir`. shape(contenu, nom) peut les transformer (marque, fuseau) : l'empreinte et la
 * compression portent sur le résultat. Un fichier modifié sur le disque est relu tout seul.
 */
export function createStatic({ dir, shape = (body) => body, longCache = () => false, page = pageHeaders }) {
  const kept = new Map(); // nom → { mark, tag, body, more, packed: Map }

  async function load(name) {
    const path = join(dir, name), info = await stat(path);
    if (!info.isFile()) throw Object.assign(new Error("pas un fichier"), { code: "ENOENT" });
    const mark = `${info.mtimeMs}:${info.size}`, hit = kept.get(name);
    if (hit?.mark === mark) return hit;
    const body = shape(await readFile(path), name);
    const it = { mark, body, more: extname(name).toLowerCase() === ".html" ? page(body.toString("utf8")) : {}, tag: `W/"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"`, packed: new Map() };
    kept.set(name, it);
    return it;
  }
  /** Compressé une fois ; les demandes simultanées attendent la même compression. null : l'original est aussi petit. */
  function packed(it, name, encoding) {
    if (!it.packed.has(encoding)) it.packed.set(encoding, pack[encoding](it.body, 9).then((b) => (b.length < it.body.length * 0.9 ? b : null), () => null));
    return it.packed.get(encoding);
  }

  /** Répond à la demande ; faux si le fichier n'existe pas. */
  return async function serve(req, res, name) {
    const rel = normalize(name), ext = extname(rel).toLowerCase();
    if (rel.startsWith("..") || rel.includes("\0")) return false;
    let it;
    try {
      it = await load(rel);
    } catch (e) {
      if (["ENOENT", "ENOTDIR", "EISDIR", "ENAMETOOLONG"].includes(e.code)) return false;
      throw e;
    }
    const shrinks = SHRINKS.has(ext) && it.body.length >= SMALL;
    const headers = { ...it.more, "content-type": TYPES[ext] ?? "application/octet-stream", etag: it.tag, "cache-control": longCache(rel) ? "private, max-age=604800" : "private, no-cache", ...(shrinks ? { vary: "accept-encoding" } : {}) };
    if (fresh(req.headers["if-none-match"], it.tag)) {
      res.writeHead(304, headers).end();
      return true;
    }
    const encoding = shrinks ? encodingOf(req.headers["accept-encoding"]) : null;
    const small = encoding ? await packed(it, rel, encoding) : null;
    const body = small ?? it.body;
    res.writeHead(200, { ...headers, ...(small ? { "content-encoding": encoding } : {}), "content-length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
    return true;
  };
}

/**
 * Un flux d'événements (SSE), compressé si le navigateur l'accepte. Chaque message part aussitôt, et ne pèse presque
 * que ce qui a changé depuis le précédent : la compression garde les derniers 32 Ko en mémoire.
 */
export function openStream(req, res, headers = {}) {
  const small = encodingOf(req.headers["accept-encoding"]) && /\bgzip\b/i.test(req.headers["accept-encoding"]);
  res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store, no-transform", connection: "keep-alive", "x-accel-buffering": "no", vary: "accept-encoding", ...(small ? { "content-encoding": "gzip" } : {}), ...headers });
  if (!small) return { write: (msg) => res.write(msg), end: () => res.end(), destroy: () => res.destroy(), get waiting() { return res.writableLength; } };
  const zip = zlib.createGzip({ flush: C.Z_SYNC_FLUSH, level: 5, memLevel: 7 });
  zip.on("error", () => res.destroy()), res.on("close", () => zip.destroy());
  zip.pipe(res);
  return { write: (msg) => zip.destroyed || zip.write(msg), end: () => zip.end(), destroy: () => res.destroy(), get waiting() { return zip.writableLength + zip.readableLength + res.writableLength; } };
}

const HEAVY = 2048; // une réponse JSON plus courte part telle quelle
/** Répond en JSON, compressé vite (les données changent sans cesse) quand c'est assez gros. */
export function sendJson(res, status, value, headers = {}) {
  const body = Buffer.from(JSON.stringify(value)), encoding = body.length > HEAVY ? encodingOf(res.req?.headers["accept-encoding"]) : null;
  const head = { "content-type": "application/json", "cache-control": "no-store", ...headers };
  const reply = (bytes, more = {}) => {
    if (res.destroyed || res.headersSent) return;
    res.writeHead(status, { ...head, ...more, "content-length": bytes.length });
    res.end(bytes);
  };
  if (!encoding) return reply(body);
  pack[encoding](body, 4).then((small) => reply(small, { vary: "accept-encoding", "content-encoding": encoding }), () => reply(body));
}
