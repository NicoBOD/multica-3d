// Ce qui ne doit pas arriver dans la page : e-mails, téléphones, clés et jetons. Une seule façon de masquer,
// partagée par tout le bureau : mask(). C'est une aide, pas une garantie.
//
// Ces expressions lisent tout ce qu'écrivent les agents. Aucune ne doit relire le texte depuis chacun de ses
// signes : un vidage de 80 000 signes sans espace figerait le serveur. test/regex.test.mjs mesure la durée,
// test/mask.test.mjs tient les deux listes d'exemples, « à masquer » et « à laisser ».

const HIDDEN = "[secret]";

// ---------- e-mails et téléphones ----------
const EMAIL = /([\p{L}\p{M}\p{N}_.%+-])[\p{L}\p{M}\p{N}_.%+-]*(@[\p{L}\p{M}\p{N}.-]+\.\p{L}{2,})?/gu;
const SEP = "[^\\S\\n]?[.-]?[^\\S\\n]?";
// Avec indicatif (un chiffre pour 1 et 7, deux ou trois ailleurs, « (0) » permis), ou écriture nationale :
// 06 12 34 56 78, 079 123 45 67, 0612 345 678.
const PHONE = new RegExp(`(?<![\\w.-])(?:(?:\\+|00)(?:[17]\\)?(?:${SEP}\\(?\\d\\)?){10}|[2-9]\\d\\)?(?:${SEP}\\(?\\d\\)?){8,13})`
  + `|0[1-9](?:[\\s.-]?\\d{2}){4}|0\\d{2}([\\s.-])\\d{3}\\1\\d{2}\\1\\d{2}|0\\d{3}([\\s.-])\\d{3}\\2\\d{3})(?![\\w-])`, "g");
const DATE = /^\d\d[\s.-]\d\d[\s.-](?:19|20)\d\d[\s.-]\d\d$/; // 01-12-2026 10:30 n'est pas un numéro

/** Les e-mails deviennent « f***@domaine », les téléphones « (téléphone) ». */
export function redact(text) {
  let s = String(text ?? "");
  if (s.includes("@")) s = s.replace(EMAIL, (word, first, domain) => (domain ? `${first}***${domain}` : word));
  return s.replace(PHONE, (n) => (DATE.test(n) ? n : "(téléphone)"));
}

// ---------- clés et jetons ----------
const PREFIXED = new RegExp(`(?<![A-Za-z0-9])(?:${[
  "mul_(?:[a-z]+_)?[A-Za-z0-9]{16,}", "gh[pousr]_[A-Za-z0-9]{10,}", "github_pat_\\w{10,}", "gl(?:pat|ptt|dt|rt|cbt|oas|soat|ft)-[\\w-]{16,}", "npm_[A-Za-z0-9]{20,}", "hf_[A-Za-z0-9]{20,}",
  "whsec_[A-Za-z0-9+/=]{16,}", "xox[abeoprs]-[\\w-]{10,}", "xapp-[\\w-]{10,}", "A[KS]IA[A-Z0-9]{10,}", "AIza[\\w-]{20,}", "scrypt\\$[0-9a-f$]{20,}",
  "[spr]k[-_](?:(?:live|test)_[A-Za-z0-9]{10,}|(?:ant|proj|or|svcacct|admin)-[\\w-]{10,}|[A-Za-z0-9]{16,})[\\w-]*",
].join("|")})`, "g");
const JWT = /(?<![\w-])eyJ[\w-]{8,}\.[\w-]{8,}(?:\.[\w-]*)?/g;
const HOOK = /((?:hooks\.slack\.com\/(?:services|workflows)|discord(?:app)?\.com\/api\/webhooks)\/)[\w/-]{10,}/gi;
const LOGIN = /(:\/\/[^\s:/@"']*:)[^\s@/"']+(?=@)/g; // https://nom:mot-de-passe@site
const HEADER = /(authorization\\?["']?\s*[:=]\s*\\?["']?(?:basic|bearer|token|digest)\s+)[^\s"'\\]{6,}/gi;
const BEARER = /(bearer\s+)([A-Za-z0-9._~+/=-]{12,})/gi;
const NAMED = /(pass(?:word|wd|phrase)|senha|\bmdp|mot[ _-]?de[ _-]?passe|secret(?:[_-]?key)?|token|(?:api|access|private)[_-]?key|cl[ée][ _-]api)([\\"'*_`]{0,4}\s*[:=]{1,3}>?[*_]{0,2}\s*)(\\?"[^"\n]{4,200}"|'[^'\n]{4,200}'|`[^`\n]{4,200}`|«[^»\n]{4,200}»|[^\s"'`,}]{4,})/gi;
const LONG = /\b[A-Za-z0-9+/]{40,}={0,2}/g;

// Après « mot de passe : », ce qui n'en est pas un : un type, un mot d'explication, une variable, du code.
const WORDS = /^(?:string|str|text|null|undefined|none|true|false|empty|hidden|required|optional|missing|(?:in)?valid|(?:in)?correct|wrong|expired|obligatoire|requis|facultati(?:f|ve)|optionnel|manquante?|vide|aucune?|oublié|incorrecte?|(?:in)?valide|expirée?|changer|modifier|vérifier|saisir|choisir|demander)$/i;
const CODE = /^(?:\$[A-Z_][A-Z0-9_]*$|\$?\{|%\w+%$|<|\[secret|\*+$|\.{3}|…|(?:process\.env|import\.meta|os\.environ|env|req|request|body|params|options|opts|config|this|self|form|document|await|new)\b[.[(?])/;
/** Sans les guillemets et la ponctuation autour. La fin se cherche à reculons : une expression la chercherait depuis chaque signe. */
function bare(v) {
  let end = v.length;
  while (end && /[\\"'`»\s;.)\]]/.test(v[end - 1])) end--;
  return v.slice(0, end).replace(/^[\\"'`«\s]+/, "");
}

/** Des lettres et des chiffres mélangés, comme dans une clé tirée au hasard ; un mot ou un chemin change rarement de genre. */
function random(s, enough = 0.42) {
  const kind = (c) => (c >= "0" && c <= "9" ? 0 : c >= "a" && c <= "z" ? 1 : c >= "A" && c <= "Z" ? 2 : 3);
  let turns = 0;
  for (let i = 1; i < s.length; i++) if (kind(s[i]) !== kind(s[i - 1])) turns++;
  return turns / (s.length - 1) > enough;
}
/** Une valeur sans guillemets après « token : » : un vrai jeton, ou la suite de la phrase ? */
function tokenish(v) {
  if (/\s/.test(v) || /^(?:https?:|[~.]{0,2}\/)/.test(v) || /^[A-Za-z_$][\w$]*\(/.test(v)) return false;
  if (/^[A-Za-z_$][\w$]{0,15}(?:\.[A-Za-z_$][\w$]{0,15})+$/.test(v)) return false; // réponse.data.token
  if (/\d/.test(v) && /\p{L}/u.test(v)) return v.length >= 6;
  return v.length >= 16 && random(v);
}
function named(all, key, sep, value) {
  const v = bare(value), pass = /^(?:pass|senha|mdp|mot)/i.test(key), quoted = /^\\?["'`«]/.test(value);
  if (!v || WORDS.test(v) || CODE.test(v)) return all;
  if (/^\d+$/.test(v)) return pass || v.length > 7 ? `${key}${sep}${HIDDEN}` : all; // max_token = 4096
  // client_secret=…, JWT_SECRET: …, "secret": "…" : une affectation, quelle que soit la valeur. Sinon, elle doit ressembler à une clé.
  const given = pass ? !/\n/.test(sep) || quoted : quoted ? !/\s/.test(v) : sep === "=" || (key === key.toUpperCase() && /^(?:: ?| = )$/.test(sep));
  if (!given && !tokenish(v)) return all;
  const [open, close] = quoted ? [/^\\?["'`«]/.exec(value)[0], /\\?["'`»]$/.exec(value)?.[0] ?? ""] : ["", ""];
  return `${key}${sep}${open}${HIDDEN}${close}`;
}
const HASH = /^(?:[0-9a-f]{40}|[0-9a-f]{64}|[0-9a-f]{96}|[0-9a-f]{128})$/i; // un commit, une empreinte SHA
const WORD = /^(?:[A-Z]?[a-z]+(?:[A-Z][a-z]+)*\d{0,4}|[A-Z]+\d{0,4}|\d*|[0-9a-f]{7,})$/; // dossier, NomDeFichier, README, 2026, 5ebec30
/** Une longue suite sans espace : une clé en base 64, ou un chemin, une adresse, un numéro de commit ? */
function blob(run) {
  if (HASH.test(run)) return run;
  if (!run.includes("/")) return !WORD.test(run) || /^[\da-f]+$/.test(run) ? (/\d/.test(run) || random(run) ? HIDDEN : run) : run;
  const parts = run.split("/"), odd = parts.filter((p) => !WORD.test(p) && !HASH.test(p)).join("");
  if (odd.length > run.length / 2 && /\d/.test(odd) && random(odd, 0.3)) return HIDDEN;
  // Un chemin ordinaire : seul un morceau qui ressemble à une clé disparaît.
  return parts.map((p) => (p.length >= 20 && /\d/.test(p) && !WORD.test(p) && !HASH.test(p) && random(p) ? HIDDEN : p)).join("/");
}

/** Les clés et les jetons qui traînent dans les textes et les sorties d'outils deviennent « [secret] ». */
export function redactSecrets(text) {
  return String(text ?? "")
    .replace(HEADER, `$1${HIDDEN}`)
    .replace(BEARER, (all, word, v) => (/\d/.test(v) || random(v) ? word + HIDDEN : all))
    .replace(JWT, HIDDEN).replace(PREFIXED, HIDDEN)
    .replace(HOOK, `$1${HIDDEN}`).replace(LOGIN, `$1${HIDDEN}`)
    .replace(NAMED, named).replace(LONG, blob);
}

/** Tout ce que le bureau masque. À appliquer sur le texte brut, avant de le raccourcir ou d'en ôter le Markdown. */
export const mask = (text) => redact(redactSecrets(text));
