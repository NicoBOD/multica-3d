// État de la liaison avec Multica : dernière bonne lecture, raison d'une panne en mots simples, et
// version de la commande. Ce qui part aux pages ne contient jamais la commande lancée ni son message brut.

/** La commande Multica avec laquelle le bureau a été vérifié (test/multica-0.17.1.txt). */
export const TESTED = "0.17.1";
const GRACE = 20_000; // un raté isolé ne se dit pas

const WHY = [
  [/ENOENT|command not found|is not recognized/i, "La commande « multica » est introuvable sur l’ordinateur du bureau."],
  [/EACCES|EPERM|permission denied/i, "L’ordinateur du bureau n’a pas le droit de lancer la commande « multica »."],
  [/not (?:authenticated|logged in)|unauthori[sz]ed|invalid token|token (?:has )?expired|multica login|\b401\b/i, "La connexion à Multica a expiré. Lance « multica login » sur l’ordinateur du bureau."],
  [/no server configured|multica setup/i, "Multica n’est pas encore configuré sur l’ordinateur du bureau. Lance « multica setup »."],
  [/workspace[_ ]id is required|workspace not found|not a member/i, "L’espace de travail Multica est introuvable."],
  [/rate limit|too many requests|\b429\b/i, "Multica demande de ralentir : trop de lectures en peu de temps."],
  [/ETIMEDOUT|timed? ?out|deadline exceeded|délai dépassé/i, "Multica met trop de temps à répondre."],
  [/connection refused|ECONNREFUSED|no such host|ENOTFOUND|EAI_AGAIN|network is unreachable|no route to host|connection reset|ECONNRESET|dial tcp|\bEOF\b|tls:/i, "Le serveur de Multica est injoignable."],
  [/\b(?:50[0-4])\b|internal server error|bad gateway|service unavailable/i, "Le serveur de Multica a une panne."],
  [/JSON/i, "La réponse de Multica est illisible."],
];
/** La raison d'un échec, en une phrase simple. */
export function reasonOf(err) {
  if (err?.killed) return "Multica met trop de temps à répondre.";
  const text = [err?.code, err?.stderr, err?.cmd ? "" : err?.message].filter(Boolean).join(" ").slice(0, 4000);
  return WHY.find(([re]) => re.test(text))?.[1] ?? "La lecture de Multica a échoué.";
}

/** « 0.17.1 » dans « multica 0.17.1 (commit: …) » ou « v0.17.1 » ; null pour une version de développement. */
export const versionIn = (text) => /\bv?(\d+\.\d+\.\d+)\b/.exec(String(text ?? ""))?.[1] ?? null;

export function createHealth({ now = () => Date.now(), onChange = () => {}, tested = TESTED } = {}) {
  let good = null, failures = 0, error = null, down = false, version = null;
  return {
    /** Une lecture a réussi. */
    ok() {
      good = now(), failures = 0, error = null;
      if (down) (down = false), onChange();
    },
    fail(err) {
      failures++;
      const reason = reasonOf(err), before = down ? error : null;
      error = reason;
      down = good === null || (failures > 1 && now() - good >= GRACE);
      if (down && before !== error) onChange();
    },
    knows(v) {
      if (!v || v === version) return;
      version = v;
      onChange();
    },
    get failures() {
      return failures;
    },
    get down() {
      return down;
    },
    /** Pour les pages. since : la dernière bonne lecture, quand Multica ne répond plus. */
    of: () => ({
      ok: !down, since: down && good !== null ? new Date(good).toISOString() : null, error: down ? error : null, version,
      warning: version && version !== tested ? `Multica est en version ${version}. Le bureau a été vérifié avec la ${tested} : il devrait marcher, mais un écran peut avoir changé.` : null,
    }),
  };
}

/** Version de la commande, sans bruit si elle ne sait pas répondre. */
export async function readVersion(multica) {
  const json = await multica(["version"]).catch(() => null);
  if (json?.version) return versionIn(json.version);
  return versionIn(await multica(["version"], { json: false }).catch(() => ""));
}
