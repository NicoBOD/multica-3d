// Le nom des chats : le même pour tous ceux qui regardent le bureau, gardé dans data/cats.json.
// Tout le monde peut lire ; pour écrire, voir mayName dans server.mjs.
import { OLD_PAGE } from "./health.mjs";
import { readJson, writeJson } from "./store.mjs";

const ID = /^(bureau|rue):[^\p{Cc}]{1,120}$/u, MOST = 200, LONG = 20;
/** Un nom court, sur une ligne, sans balise ni caractère invisible. */
export const cleanName = (v) => [...String(v ?? "").normalize("NFC").replace(/[\p{C}<>]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, LONG).join("").trim();

export function createCatNames({ file = null, initial = {}, onChange = () => {} } = {}) {
  let names = { ...initial }, saving = Promise.resolve();
  const keep = (raw) => Object.fromEntries(Object.entries(raw ?? {}).filter(([id, n]) => ID.test(id) && cleanName(n)).slice(0, MOST).map(([id, n]) => [id, cleanName(n)]));

  /** Retient un nom, ou l'efface s'il est vide. Renvoie [statut, réponse]. */
  function set(id, name) {
    if (typeof id !== "string" || !ID.test(id)) return [400, { error: "Ce chat n’est plus là. Recharge la page." }];
    const n = cleanName(name);
    if (n && !(id in names) && Object.keys(names).length >= MOST) return [400, { error: "Il y a déjà trop de chats nommés." }];
    if (n) names = { ...names, [id]: n };
    else ({ [id]: name, ...names } = names);
    if (file) saving = saving.then(() => writeJson(file, { names })).catch((e) => console.error(`chats : ${e.message}`));
    onChange();
    return [200, { id, name: n || null }];
  }
  async function body(req) {
    let text = "";
    for await (const c of req) if ((text += c).length > 2000) throw new Error("trop long");
    return JSON.parse(text || "{}");
  }
  return {
    async load() {
      const raw = file && (await readJson(file));
      if (raw) names = keep(raw.names);
    },
    all: () => names,
    set,
    saved: () => saving,
    /** POST /api/cats { id, name }. may(req) : true si cette personne peut écrire, sinon la raison. */
    async handle(req, res, path, may) {
      if (path !== "/api/cats") return false;
      const send = (status, out) => (res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }), res.end(JSON.stringify(out)), true);
      if (req.method === "GET") return send(200, { names });
      if (req.method !== "POST") return send(405, { error: OLD_PAGE });
      if (req.headers["x-painel"] !== "1") return send(403, { error: OLD_PAGE });
      const ok = may(req);
      if (ok !== true) return send(401, { error: ok || "Connecte-toi pour nommer un chat." });
      try {
        const { id, name } = await body(req);
        return send(...set(id, name));
      } catch {
        return send(400, { error: "Ce nom n’est pas arrivé en entier. Réessaie." });
      }
    },
  };
}
