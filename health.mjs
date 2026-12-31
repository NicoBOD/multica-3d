// État de la liaison avec Multica : dernière bonne lecture, raison d'une panne en mots simples, et
// version de la commande. Ce qui part aux pages ne contient jamais la commande lancée ni son message brut.

/** La commande Multica avec laquelle le bureau a été vérifié (test/multica-0.17.4.txt). */
export const TESTED = "0.17.4";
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
  // Deux sortes de lectures : « full » voit tout, « fast » seulement l'état des agents. Si l'une échoue sans
  // cesse, l'écran vieillit, même quand l'autre marche.
  const kinds = { full: { good: null, missed: 0, error: null }, fast: { good: null, missed: 0, error: null } };
  let down = null, version = null; // down : { since, error }
  function judge() {
    const bad = Object.values(kinds).filter((k) => k.missed && (k.good === null ? kinds.full.good === null : k.missed > 1 && now() - k.good >= GRACE)).sort((a, b) => (a.good ?? 0) - (b.good ?? 0))[0];
    const next = bad ? { since: bad.good, error: bad.error } : null, before = JSON.stringify(down);
    down = next;
    if (JSON.stringify(down) !== before) onChange();
  }
  return {
    /** Une lecture a réussi. Une lecture complète vaut aussi pour la rapide. Rend « vrai » si cette sorte de lecture échouait. */
    ok(kind = "full") {
      const back = kinds[kind].missed > 0;
      for (const k of kind === "full" ? Object.values(kinds) : [kinds[kind]]) Object.assign(k, { good: now(), missed: 0, error: null });
      judge();
      return back;
    },
    /** Rend « vrai » si c'est nouveau : le premier échec, ou une autre cause. */
    fail(err, kind = "full") {
      const why = reasonOf(err), fresh = kinds[kind].error !== why;
      kinds[kind].missed++;
      kinds[kind].error = why;
      judge();
      return fresh;
    },
    knows(v) {
      if (!v || v === version) return;
      version = v;
      onChange();
    },
    /** Échecs de suite d'une sorte de lecture. */
    missed: (kind) => kinds[kind].missed,
    /** Pour les pages. since : la dernière bonne lecture, quand Multica ne répond plus. */
    of: () => ({
      ok: !down, since: down?.since ? new Date(down.since).toISOString() : null, error: down?.error ?? null, version,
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
