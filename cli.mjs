// Appel de la commande « multica » : la réponse en JSON, sans shell.
import { execFile } from "node:child_process";

/**
 * Certaines commandes (delete) n'acceptent pas --output : { json: false } rend alors le texte brut.
 * MULTICA_TOKEN sert à l'écoute en direct ; la commande le prendrait à la place de sa propre connexion, et
 * un jeton expiré couperait tout le bureau. Elle ne le reçoit donc que si elle n'est pas connectée elle-même.
 */
export function createCli({ bin = "multica", workspace = "", token = "", env = process.env } = {}) {
  const { MULTICA_TOKEN, ...own } = env;
  let borrowed = false;
  const turn = createTurns();
  const go = async (args, options) => {
    const lent = borrowed; // ce que cet essai-ci reçoit : d'autres lectures partent en même temps
    try {
      return await run(bin, workspace, lent ? { ...own, MULTICA_TOKEN: token } : own, args, options);
    } catch (e) {
      if (!token || lent || !/not (?:authenticated|logged in)|multica login/i.test(e.stderr ?? "")) throw e;
      borrowed = true;
      return run(bin, workspace, { ...own, MULTICA_TOKEN: token }, args, options);
    }
  };
  /** background : la même commande pour les lectures du bureau lui-même, qui passent après ce que demande une personne. */
  return Object.assign((args, options) => turn(() => go(args, options)), { background: (args, options) => turn(() => go(args, options), true) });
}
/**
 * Chaque commande est un programme : dix au plus à la fois, quel que soit le nombre d'agents. Une lecture de fond
 * n'en prend que six : il reste toujours de la place pour une action.
 */
export function createTurns({ most = 10, quiet = 6 } = {}) {
  let running = 0;
  const first = [], later = [];
  const next = () => {
    for (let job; (job = running < most ? first.shift() : null) ?? (job = running < quiet ? later.shift() : null); job()) running++;
  };
  return (fn, background = false) => new Promise((ok, ko) => {
    (background ? later : first).push(() => fn().finally(() => (running--, next())).then(ok, ko));
    next();
  });
}
const run = (bin, workspace, env, args, { json = true } = {}) =>
  new Promise((resolve, reject) => {
    const script = process.platform === "win32" && /\.m?js$/.test(bin); // un script (les essais) : Windows ne sait pas le lancer seul
    execFile(
      script ? process.execPath : bin,
      [...(script ? [bin] : []), ...(workspace ? ["--workspace-id", workspace] : []), ...(json ? [...args, "--output", "json"] : args)],
      { maxBuffer: 64 * 1024 * 1024, timeout: args.some((a) => a.startsWith("--attachment=") || a.startsWith("--output-dir=")) ? 300_000 : 60_000, killSignal: "SIGKILL", windowsHide: true, env }, // une commande qui refuserait de s'arrêter garderait sa place pour toujours
      (err, stdout, stderr) => {
        // stdout aussi : un lot refusé en partie écrit le détail par ticket, puis sort en erreur.
        if (err) return reject(Object.assign(err, { stderr, stdout }));
        if (!json) return resolve(stdout);
        try {
          resolve(JSON.parse(stdout));
        } catch (e) {
          reject(new Error(`JSON invalide renvoyé par multica ${args.slice(0, 3).join(" ")} : ${e.message}`));
        }
      },
    );
  });

/** Les agents que Multica a refusé de réveiller, d'après sa réponse à un commentaire qui les mentionne. */
export const refusedIn = (res) => (res?.trigger_outcomes ?? []).filter((o) => o.status === "blocked" && o.target_id).map((o) => o.target_id);
/** La raison donnée par Multica, sur une ligne ; jamais la ligne de commande, que Node met dans le message de l'erreur. */
export const reasonOf = (e) => String(e.stderr ?? "").trim().split("\n").at(-1).slice(0, 200) || (e.cmd === undefined ? String(e.message).slice(0, 200) : "pas de réponse");

/** Une commande et ses `extras`, des options utiles mais récentes : refusée avant tout envoi, elle repart sans celle que cette CLI ne connaît pas. */
export function withExtras(cli) {
  const unknown = new Set(), flagOf = (x) => x.split("=")[0];
  return async (args, extras = []) => {
    for (;;) {
      const more = extras.filter((x) => !unknown.has(`${args[0]} ${args[1]} ${flagOf(x)}`));
      try {
        return await cli([...args, ...more]);
      } catch (e) {
        const flag = /unknown flag: (--[a-z-]+)/.exec(String(e.stderr || e.message))?.[1];
        if (!flag || !more.some((x) => flagOf(x) === flag)) throw e;
        unknown.add(`${args[0]} ${args[1]} ${flag}`);
      }
    }
  };
}
/** La clé d'un envoi, donnée par la page (sender.js) : le même message, renvoyé après une coupure, n'est publié qu'une fois. */
export const sendKey = (again) => (/^[0-9a-f]{32}$/.test(again ?? "") ? [`--idempotency-key=${again}`] : []);
