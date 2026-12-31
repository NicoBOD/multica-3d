// Accès direct à Multica, en option : l'adresse de son serveur et un jeton personnel, lus une fois au
// démarrage (MULTICA_URL, MULTICA_TOKEN). Sert à l'écoute en direct et aux discussions ; tout le reste
// passe par la commande « multica ». Le jeton ne quitte ce fichier que vers le serveur de Multica.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (v) => typeof v === "string" && UUID.test(v);

/** « wss://multica.example/ws » → « https://multica.example ». null si l'adresse n'en est pas une. */
export function readUrl(value) {
  try {
    const u = new URL(String(value ?? "").trim().replace(/^ws(s?):/i, "http$1:"));
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    return `${u.origin}${u.pathname.replace(/\/ws\/?$/, "").replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}
/** Un jeton en clair sur le réseau : à éviter hors de cet ordinateur ou du réseau privé. */
export function exposed(url) {
  const { protocol, hostname } = new URL(url);
  return protocol === "http:" && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[::1\]|\[f[cd])/i.test(hostname) && hostname.includes(".");
}
/** L'adresse et l'espace de travail connus de la commande « multica » (config show n'affiche aucun secret). */
export function readConfig(text) {
  const of = (key) => new RegExp(`^${key}:\\s+(\\S+)\\s*$`, "m").exec(String(text ?? ""))?.[1] ?? null;
  const workspace = of("workspace_id");
  return { url: readUrl(of("server_url")), workspace: isId(workspace) ? workspace : null };
}

const jsonOf = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const SAYS = {
  401: "Multica refuse le jeton d’accès : il a expiré, ou il a été supprimé. Crée-en un nouveau et remplace MULTICA_TOKEN.",
  403: "Multica ne t’y autorise pas avec ce jeton d’accès.",
  404: "Multica ne trouve pas cet élément. Il a peut-être été supprimé.",
  409: "Multica ne peut pas le faire maintenant : l’agent est archivé, sans machine, ou déjà occupé à autre chose.",
};
/** Une phrase simple pour chaque refus. Jamais le détail technique, ni l'adresse, ni le jeton. */
function refusal(status, headers) {
  if (status === 429) {
    const s = Number(headers.get("retry-after"));
    return `Multica demande d’attendre${s > 0 ? ` ${s < 90 ? `${Math.ceil(s)} s` : `${Math.ceil(s / 60)} min`}` : " un peu"} avant de continuer.`;
  }
  return SAYS[status] ?? (status >= 500 ? "Le serveur de Multica a une panne. Réessaie dans un instant." : "Multica a refusé la demande.");
}

/** Appels à l'API de Multica : api("GET", "/api/chat/sessions") → le JSON rendu, ou une erreur { status, message }. */
export function createApi({ url, token, workspace, fetch: ask = globalThis.fetch, timeoutMs = 20_000 }) {
  return async function api(method, path, body, { timeoutMs: patience = timeoutMs } = {}) {
    const oops = (status, message, more) => Object.assign(new Error(message), { status, simple: true, ...more });
    let res, text;
    try {
      res = await ask(`${url}${path}`, {
        method, redirect: "error", signal: AbortSignal.timeout(patience), // un renvoi vers une autre adresse n'emporte jamais le jeton
        headers: { authorization: `Bearer ${token}`, "x-workspace-id": workspace, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      text = await res.text();
    } catch (e) {
      throw oops(502, e?.name === "TimeoutError" ? "Multica met trop de temps à répondre." : "Le serveur de Multica est injoignable.", { unsure: true });
    }
    // 401 est réservé à la connexion au bureau. data : le détail, pour le serveur du bureau seulement, jamais montré.
    if (!res.ok) throw oops(res.status === 401 ? 502 : res.status, refusal(res.status, res.headers), { data: jsonOf(text), unsure: [502, 504].includes(res.status) });
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw oops(502, "La réponse de Multica est illisible. Vérifie l’adresse MULTICA_URL.");
    }
  };
}

/**
 * Réunit l'adresse, le jeton et l'espace de travail. Rend { on: true, url, token, workspace, api }, ou
 * { on: false, why } : why = « off » sans jeton, sinon une phrase simple.
 */
export async function openLink({ env = process.env, multica, fetch = globalThis.fetch }) {
  const token = String(env.MULTICA_TOKEN ?? "").trim();
  if (!token) return { on: false, why: "off" };
  if (/[^\x21-\x7e]/.test(token)) return { on: false, why: "Le jeton d’accès contient des caractères inattendus. Recopie-le en entier, sans espace." };
  let url = env.MULTICA_URL ? readUrl(env.MULTICA_URL) : null, workspace = isId(env.MULTICA_WORKSPACE_ID) ? env.MULTICA_WORKSPACE_ID : null;
  if (env.MULTICA_URL && !url) return { on: false, why: "L’adresse MULTICA_URL n’est pas valable. Exemple : https://api.multica.ai" };
  if (!url || !workspace) {
    const known = readConfig(await multica(["config", "show"], { json: false }).catch(() => ""));
    url ??= known.url;
    workspace ??= known.workspace;
  }
  if (!url) return { on: false, why: "Il manque l’adresse du serveur de Multica (MULTICA_URL)." };
  if (!workspace) {
    // Un seul espace : c'est forcément celui-là.
    const list = await createApi({ url, token, workspace: "", fetch })("GET", "/api/workspaces").catch((e) => e);
    if (list instanceof Error) return { on: false, why: list.message, again: true };
    if (!Array.isArray(list) || list.length !== 1 || !isId(list[0]?.id)) return { on: false, why: "Il manque l’espace de travail (MULTICA_WORKSPACE_ID)." };
    workspace = list[0].id;
  }
  return { on: true, url, token, workspace, api: createApi({ url, token, workspace, fetch }) };
}
