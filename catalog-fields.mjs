// Champs et modèles de commande de la vue « Multica » (voir catalog.mjs).

export const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

// ---------- modèles de commande ----------

/** « --option=valeur », ou rien si le champ est absent. */
export const opt = (flag, field) => ({ flag, field });
/** « --option » si la case est cochée. */
export const on = (flag, field) => ({ flag, field, bare: true });
/** Une « --option=valeur » par élément de la liste. */
export const many = (flag, field) => ({ flag, field, many: true });
/** Texte long : écrit dans un fichier temporaire, « --option=/chemin ». */
export const file = (flag, field, { external = false, footer = false } = {}) => ({ flag, field, file: true, external, footer });
/** Texte libre en dernier argument, protégé par « -- ». */
export const tail = (field) => ({ tail: field });

// ---------- contrôle des champs ----------

export const ID = /^[0-9a-f][0-9a-f-]{7,39}$/i;
const ISSUE = /^[A-Z][A-Z0-9]{1,9}-\d{1,7}$/i;
const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
// Les caractères de contrôle n'ont rien à faire dans une valeur (un octet nul ferait échouer la commande).
const oneLine = (v) => String(v).replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
const block = (v) => String(v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "");
const fits = (re, msg) => (v) => {
  const s = oneLine(v);
  if (!re.test(s)) throw bad(msg);
  return s;
};

const TYPES = {
  id: fits(ID, "identifiant invalide"),
  issue: (v) => {
    const s = oneLine(v);
    if (ID.test(s)) return s;
    if (ISSUE.test(s)) return s.toUpperCase();
    throw bad("ticket invalide (exemple : ABC-123)");
  },
  slug: fits(SLUG, "clé invalide"),
  folder: (v) => (v === "root" ? v : TYPES.id(v)),
  workflow: (v) => (v === "default" ? v : TYPES.id(v)),
  handler: (v) => (["none", "project_lead", "creator"].includes(v) ? v : TYPES.id(v)),
  limit: fits(/^(none|[1-9]\d{0,2})$/, "indique un nombre, ou « none » pour aucune limite"),
  day: fits(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "date invalide"),
  color: fits(/^#[0-9a-f]{6}$/i, "couleur invalide"),
  email: fits(/^[a-z0-9][\w.%+-]*@[a-z0-9.-]+\.[a-z]{2,}$/i, "adresse e-mail invalide"),
  delay: fits(/^(?=\d)(\d{1,4}h)?(\d{1,4}m)?$/, "durée invalide (exemples : 30m, 2h, 1h30m)"),
  cron: fits(/^[\d*/,-]+(\s+[\d*/,-]+){4}$/, "horaire invalide (5 champs, par exemple 0 9 * * 1-5)"),
  path: fits(/^(?!.*\.\.)[\w][\w ./-]{0,199}$/, "chemin invalide"),
  url: (v) => {
    const s = oneLine(v);
    let u;
    try {
      u = new URL(s);
    } catch {
      throw bad("adresse invalide");
    }
    if (!/^https?:$/.test(u.protocol) || /\s/.test(s) || s.length > 500) throw bad("adresse invalide : elle doit commencer par https://");
    if (u.username || u.password) throw bad("adresse refusée : elle contient un identifiant ou un mot de passe");
    return s;
  },
  repo: (v) => (/^git@[\w.-]+:[\w./-]+$/.test(oneLine(v)) ? oneLine(v) : TYPES.url(v)),
  line: (v) => {
    const s = oneLine(v);
    if (!s || s.length > 80) throw bad("80 caractères au maximum par ligne");
    return s;
  },
  bool: (v) => {
    if (typeof v === "boolean") return v;
    if (["1", "true", "0", "false"].includes(String(v))) return ["1", "true"].includes(String(v));
    throw bad("valeur invalide");
  },
};
/** Types admis sans protection dans la commande : aucun ne peut commencer par un tiret. */
export const SAFE_POSITIONAL = new Set(["id", "issue", "slug", "folder", "workflow", "limit", "email", "enum", "url"]);

/** Contrôle un champ ; undefined = non fourni. Une valeur vide n'est gardée que si le champ peut être vidé. */
export function checkField(f, value) {
  if (value === undefined || value === null || value === "" || (Array.isArray(value) && !value.length)) {
    if (f.required) throw bad(`${f.label ?? f.name} : à remplir.`);
    return value === "" && f.clearable ? "" : undefined;
  }
  const wrong = (e) => bad(`${f.label ?? f.name} : ${e.message}.`);
  try {
    if (f.list) {
      if (!Array.isArray(value) || value.length > 50) throw bad("liste invalide");
      return value.map((v) => checkField({ ...f, list: false, label: "élément", required: true }, v));
    }
    if (f.type === "text" || f.type === "long") {
      if (typeof value !== "string") throw bad("texte attendu");
      const s = f.type === "text" ? oneLine(value) : block(value);
      const max = f.max ?? (f.type === "text" ? 200 : 100_000);
      if (!s.trim() && f.required) throw bad("à remplir");
      if (s.length > max) throw bad(`${max} caractères au maximum`);
      return s;
    }
    if (f.type === "enum") {
      if (!f.options.some(([k]) => k === value)) throw bad("choix inconnu");
      return value;
    }
    if (f.type === "int") {
      const n = Number(value);
      if (!Number.isInteger(n) || n < (f.min ?? 0) || n > (f.max ?? 1e9)) throw bad("nombre invalide");
      return n;
    }
    return TYPES[f.type](value);
  } catch (e) {
    throw e.status === 400 ? wrong(e) : e;
  }
}
/** Contrôle tous les champs et refuse ceux qui ne sont pas prévus. */
export function checkParams(fields, input) {
  const known = new Set(fields.map((f) => f.name));
  for (const k of Object.keys(input ?? {})) if (!known.has(k)) throw bad(`champ inattendu : ${oneLine(k).slice(0, 40)}`);
  const out = {};
  for (const f of fields) {
    const v = checkField(f, input?.[f.name]);
    if (v !== undefined) out[f.name] = v;
  }
  return out;
}

/**
 * Remplit un modèle de commande avec des valeurs déjà contrôlées.
 * `files` reçoit les textes à écrire dans un fichier avant de lancer la commande.
 */
export function buildArgs(template, params, files = new Map()) {
  const args = [];
  let last = null;
  for (const t of template) {
    if (typeof t === "string") {
      const m = /^\{(\w+)\}$/.exec(t);
      if (!m) args.push(t);
      else if (params[m[1]] === undefined || params[m[1]] === "") throw bad(`${m[1]} : à remplir.`);
      else args.push(String(params[m[1]]));
      continue;
    }
    if (t.tail) {
      last = params[t.tail];
      continue;
    }
    const v = params[t.field];
    if (v === undefined) continue;
    if (t.bare) {
      if (v) args.push(t.flag);
    } else if (t.many) args.push(...v.map((x) => `${t.flag}=${x}`));
    else if (t.file && v !== "") {
      args.push(`${t.flag}=${files.get(t.field) ?? "(fichier)"}`);
      if (t.external) args.push("--allow-external-file");
    } else args.push(`${t.flag}=${v}`);
  }
  return { args, last };
}
