// Champs et modèles de commande de la vue « Multica » (voir catalog.mjs).

import { createHmac, randomBytes } from "node:crypto";
import * as json from "./catalog-json.mjs";
import { ACTOR, ID, SLUG, bad, block, oneLine } from "./catalog-json.mjs";
import { GONE } from "./health.mjs";
import { cronOk } from "./public/cron.js";
import { REF } from "./public/ref.js";

export { ACTOR, ID, bad, oneLine };

// ---------- empreintes ----------
// Le navigateur renvoie l'empreinte de ce qu'il a affiché, jamais la valeur : le serveur sait alors
// si l'état a changé depuis (étapes d'un flux, choix d'une propriété), ou de quel dépôt il s'agit
// quand son adresse contient un identifiant qui ne doit pas sortir.

const SALT = randomBytes(16);
export const mark = (value) => createHmac("sha256", SALT).update(JSON.stringify(value)).digest("hex").slice(0, 24);
export const markOfOptions = (p) => mark((p?.config?.options ?? []).map((o) => [o.name, o.color ?? ""]));
export const markOfSteps = (w) => mark((w?.steps ?? []).map((s) => [s.status_key, s.handler?.type ?? "none", s.handler?.id ?? "", s.next_status_key ?? "", s.back_status_key ?? "", Boolean(s.route_by_instructions), s.instructions ?? ""]));

// ---------- modèles de commande ----------
// « {champ} » : la valeur seule. « {champ...} » : une valeur par élément de la liste.
// `clear` : l'option à employer quand le champ est vidé, si « --option= » ne suffit pas.

/** « --option=valeur », ou rien si le champ est absent. `filled` : rien non plus s'il est vidé. */
export const opt = (flag, field, { prefix = "", clear = null, filled = false } = {}) => ({ flag, field, prefix, clear, filled });
/** « --option= », seulement si le champ est vidé. */
export const emptied = (flag, field) => ({ flag, field, emptied: true });
/** « --option » si la case est cochée. */
export const on = (flag, field) => ({ flag, field, bare: true });
/** Une « --option=valeur » par élément de la liste. */
export const many = (flag, field, { clear = null } = {}) => ({ flag, field, many: true, clear });
/** « --option=a,b,c ». */
export const joined = (flag, field, { clear = null } = {}) => ({ flag, field, joined: true, clear });
/** Options figées, selon le choix fait. */
export const choose = (field, map) => ({ field, choose: map });
/** « type:identifiant » réparti sur deux options. */
export const split = (flags, field) => ({ field, split: flags });
/** « type:identifiant » → l'option prévue pour ce type. */
export const byType = (flags, field, { clear = null } = {}) => ({ field, byType: flags, clear });
/** « --option=clé=valeur », à partir de deux champs. */
export const paired = (flag, field, value) => ({ flag, field, value });
/** Texte long : écrit dans un fichier temporaire, « --option=/chemin ». */
export const file = (flag, field, { external = false, footer = false, clear = null } = {}) => ({ flag, field, file: true, external, footer, clear });
/** Texte libre en dernier argument, protégé par « -- ». */
export const tail = (field) => ({ tail: field });

// ---------- contrôle des champs ----------

const fits = (re, msg) => (v) => {
  const s = oneLine(v);
  if (!re.test(s)) throw bad(msg);
  return s;
};

const TYPES = {
  id: fits(ID, "ce choix n’existe plus, actualise la page"),
  issue: (v) => {
    const s = oneLine(v);
    if (ID.test(s)) return s;
    if (REF.test(s)) return s.toUpperCase();
    throw bad("écris le numéro d’un ticket, par exemple ABC-123");
  },
  slug: fits(SLUG, "seulement des lettres sans accent, des chiffres, « - » ou « _ », sans espace"),
  upload: fits(/^[0-9a-f]{32}$/, "fichier inconnu, ajoute-le de nouveau"),
  mark: fits(/^[0-9a-f]{24}$/, "fiche périmée, actualise-la"),
  event: fits(/^[a-z][a-z_]*(\.[a-z_]+)+$/, "choisis un événement de la liste"),
  folder: (v) => (v === "root" ? v : TYPES.id(v)),
  workflow: (v) => (v === "default" ? v : TYPES.id(v)),
  handler: (v) => (["none", "project_lead", "creator"].includes(v) ? v : TYPES.id(v)),
  limit: fits(/^(none|[1-9]\d{0,2})$/, "indique un nombre de 1 à 999, ou laisse vide pour aucune limite"),
  day: fits(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "choisis une date dans le calendrier"),
  color: fits(/^#[0-9a-f]{6}$/i, "choisis une couleur, par exemple #2f7d50"),
  email: fits(/^[a-z0-9][\w.%+-]*@[a-z0-9.-]+\.[a-z]{2,}$/i, "écris une adresse e-mail entière, par exemple nom@exemple.fr"),
  // « 2 h », « 30 min », « 1h30 », « 7 jours » → « 2h », « 30m », « 1h30m », « 168h », la seule écriture que la commande connaît.
  delay: (v) => {
    const [all, week, day, hour, rest, min, sec] = /^(?:(\d{1,3})(?:semaines?|sem))?(?:(\d{1,4})(?:jours?|j))?(?:(\d{1,5})(?:heures?|h)(?:(\d{1,2})$)?)?(?:(\d{1,5})(?:minutes?|min|mn|m))?(?:(\d{1,5})(?:secondes?|sec|s))?$/.exec(oneLine(v).toLowerCase().replace(/\s+/g, "")) ?? [];
    if (!/[1-9]/.test(all ?? "")) throw bad("durée invalide (exemples : 30 min, 2 h, 1 h 30, 7 jours)");
    const hours = 168 * (week ?? 0) + 24 * (day ?? 0) + Number(hour ?? 0), minutes = min ?? rest;
    return (hours || hour ? `${hours}h` : "") + (minutes === undefined ? "" : `${Number(minutes)}m`) + (sec === undefined ? "" : `${Number(sec)}s`);
  },
  // Cinq champs dans leurs limites ; les mois et les jours peuvent porter leur nom anglais. Le fuseau a son propre champ.
  cron: (v) => {
    const s = oneLine(v);
    if (/=/.test(s) || !cronOk(s)) throw bad("horaire invalide (5 champs, par exemple 0 9 * * 1-5 ou 0 9 * * MON-FRI)");
    return s;
  },
  // La commande reçoit plusieurs dossiers séparés par des virgules : une virgule ou un guillemet les mélangerait.
  path: (v) => {
    const s = String(v).trim();
    if (!s || s.length > 400 || /^[/-]|\.\.|[,"\u0000-\u001f\u007f]/.test(s)) throw bad("chemin invalide (ni « .. », ni virgule, ni guillemet, et pas de « / » ou de « - » au début)");
    return s;
  },
  folderPath: fits(/^(?!.*(^|[\\/])\.\.([\\/]|$))(\/|[A-Za-z]:[\\/])[^,]{1,400}$/, "indique le chemin complet du dossier, par exemple /home/moi/projet"),
  // Un responsable : son identifiant, avec ou sans « agent: » devant (le tableau connaît le type).
  person: (v) => TYPES.id(oneLine(v).replace(/^(agent|squad|member):/i, "")),
  key: fits(/^[a-z0-9][\w.:-]{0,127}$/i, "écris un nom sans espace ni accent"),
  zone: fits(/^[A-Za-z][A-Za-z0-9_+-]{0,30}(\/[A-Za-z0-9_+-]{1,30}){0,2}$/, "fuseau horaire invalide (exemple : Europe/Paris)"),
  window: (v) => {
    const [, from, to] = /^((?:[01]\d|2[0-3]):[0-5]\d)\s*-\s*((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(oneLine(v).trim()) ?? [];
    if (!from || from === to) throw bad("plage invalide (exemple : 23:00-08:00)");
    return `${from}-${to}`;
  },
  actor: fits(ACTOR, "choisis une personne ou un agent de la liste"),
  moment: (v) => {
    const s = oneLine(v);
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,9})?)?(Z|[+-]\d\d:\d\d)$/.test(s) || Number.isNaN(Date.parse(s))) throw bad("choisis une date et une heure");
    return new Date(s).toISOString().replace(/\.\d+Z$/, "Z");
  },
  emoji: fits(/^(?=.*(\p{Extended_Pictographic}|\p{Regional_Indicator}))[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0f\u{e0020}-\u{e007f}]{1,16}$/u, "mets un seul emoji"),
  float: (v) => {
    const n = typeof v === "number" ? v : /^-?\d+([.,]\d+)?$/.test(oneLine(v)) ? Number(oneLine(v).replace(",", ".")) : NaN;
    if (!Number.isFinite(n) || Math.abs(n) > 1e9) throw bad("écris un nombre, par exemple 12 ou 3,5");
    return n;
  },
  // Champs composés : voir catalog-json.mjs.
  definition: json.definition, steps: json.steps, starters: json.starters, args: json.args, config: json.config, filters: json.filters, pairs: json.pairs, mapping: json.mapping,
  url: (v) => {
    const s = oneLine(v);
    let u;
    try {
      u = new URL(s);
    } catch {
      throw bad("écris une adresse entière, qui commence par https://");
    }
    if (!/^https?:$/.test(u.protocol) || /\s/.test(s) || s.length > 500) throw bad("écris une adresse entière, qui commence par https://");
    if (u.username || u.password) throw bad("retire l’identifiant ou le mot de passe de cette adresse");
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
    throw bad("réponds par oui ou par non");
  },
};
/** Types admis sans protection dans la commande : aucun ne peut commencer par un tiret. */
export const SAFE_POSITIONAL = new Set(["id", "issue", "slug", "folder", "workflow", "limit", "email", "enum", "url"]);
/** Ce que la commande attend quand un champ JSON est vidé. */
const EMPTY = { starters: "[]", args: "[]", config: "{}", limit: "none" };
/** Un texte fait seulement d'espaces compte comme vide. */
const isEmpty = (v) => v === undefined || v === null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);

/** Contrôle un champ ; undefined = non fourni. Une valeur vide n'est gardée que si le champ peut être vidé. */
export function checkField(f, value) {
  try {
    return valueOf(f, value);
  } catch (e) {
    throw e.status === 400 ? bad(`${f.label ?? f.name} : ${e.message.replace(/\.$/, "")}.`) : e;
  }
}
function valueOf(f, value) {
  if (isEmpty(value)) {
    if (f.required) throw bad("à remplir");
    if (value === undefined || value === null || !f.clearable) return undefined;
    return f.list ? [] : (EMPTY[f.type] ?? "");
  }
  if (f.list) {
    if (!Array.isArray(value)) throw bad("choisis dans la liste");
    if (value.length > (f.many ?? 50)) throw bad(`${f.many ?? 50} ${f.lines ? "lignes" : "éléments"} au maximum`);
    return [...new Set(value.map((v, k) => {
      try {
        return valueOf({ ...f, list: false, required: true }, v);
      } catch (e) {
        throw e.status === 400 ? bad(`${f.lines ? "ligne" : "élément"} ${k + 1}, ${e.message}`) : e;
      }
    }))];
  }
  if (f.type === "text" || f.type === "long") {
    if (typeof value !== "string") throw bad("écris du texte");
    const s = f.type === "text" ? oneLine(value) : block(value);
    const max = f.max ?? (f.type === "text" ? 200 : 100_000);
    if (!s.trim()) return valueOf(f, ""); // il n'y avait que des caractères de contrôle
    if (s.length > max) throw bad(`${max} caractères au maximum`);
    return s;
  }
  if (f.type === "enum") {
    if (!f.options.some(([k]) => k === value)) throw bad("choisis une valeur de la liste");
    return value;
  }
  if (f.type === "int") {
    const n = Number(value);
    if (!Number.isInteger(n) || n < (f.min ?? 0) || n > (f.max ?? 1e9)) throw bad(`écris un nombre entier${f.max ? ` de ${f.min ?? 0} à ${f.max}` : ""}`);
    return n;
  }
  return TYPES[f.type](value);
}
/** Contrôle tous les champs et refuse ceux qui ne sont pas prévus. */
export function checkParams(fields, input) {
  const known = new Set(fields.map((f) => f.name));
  for (const k of Object.keys(input ?? {})) if (!known.has(k)) throw bad(`Cette page est trop ancienne : recharge-la (champ inattendu : ${oneLine(k).slice(0, 40)}).`);
  const out = {};
  for (const f of fields) {
    // `only` : le champ n'existe que pour certains choix d'un champ placé avant lui.
    if (f.only && !f.only.in.includes(out[f.only.field] ?? null)) {
      if (!isEmpty(input?.[f.name]) && input[f.name] !== false) throw bad(`${f.label ?? f.name} : ne va pas avec le choix fait au-dessus.`);
      continue;
    }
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
      const m = /^\{(\w+)(\.\.\.)?\}$/.exec(t);
      const v = m && params[m[1]];
      if (!m) args.push(t);
      else if (isEmpty(v)) throw bad(GONE);
      else if (m[2] ? !Array.isArray(v) : Array.isArray(v)) throw bad(GONE);
      else args.push(...(m[2] ? v : [v]).map(String));
      continue;
    }
    if (t.tail) {
      last = params[t.tail];
      continue;
    }
    const v = params[t.field];
    if (v === undefined) continue;
    const empty = isEmpty(v);
    if (empty && t.clear) args.push(t.clear);
    else if (t.emptied) args.push(...(empty ? [`${t.flag}=`] : []));
    else if (t.choose) args.push(...(t.choose[v] ?? []));
    else if (t.split) {
      const [, type, id] = ACTOR.exec(v);
      args.push(`${t.split[0]}=${type}`, `${t.split[1]}=${id}`);
    } else if (t.value) args.push(`${t.flag}=${v}=${params[t.value]}`);
    else if (t.bare) args.push(...(v ? [t.flag] : []));
    else if (t.byType) {
      const [, type, id] = ACTOR.exec(v) ?? [];
      if (!t.byType[type]) throw bad("Ce choix n’est pas possible ici : prends-en un autre.");
      args.push(`${t.byType[type]}=${id}`);
    } else if (t.many) args.push(...v.map((x) => `${t.flag}=${x}`));
    else if (t.joined) args.push(`${t.flag}=${v.join(",")}`);
    else if (t.file) {
      if (empty) continue;
      args.push(`${t.flag}=${files.get(t.field) ?? "(fichier)"}`);
      if (t.external) args.push("--allow-external-file");
    } else if (!(empty && t.filled)) args.push(`${t.flag}=${v === "" ? "" : `${t.prefix ?? ""}${v}`}`);
  }
  return { args, last };
}
