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
export function createStatic({ dir, shape = (body) => body, longCache = () => false }) {
  const kept = new Map(); // nom → { mark, tag, body, packed: Map }

  async function load(name) {
    const path = join(dir, name), info = await stat(path);
    if (!info.isFile()) throw Object.assign(new Error("pas un fichier"), { code: "ENOENT" });
    const mark = `${info.mtimeMs}:${info.size}`, hit = kept.get(name);
    if (hit?.mark === mark) return hit;
    const body = shape(await readFile(path), name);
    const it = { mark, body, tag: `W/"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"`, packed: new Map() };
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
    const headers = { "content-type": TYPES[ext] ?? "application/octet-stream", etag: it.tag, "cache-control": longCache(rel) ? "private, max-age=604800" : "private, no-cache", ...(shrinks ? { vary: "accept-encoding" } : {}) };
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
