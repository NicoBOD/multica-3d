// Appel de la commande « multica » : la réponse en JSON, sans shell.
import { execFile } from "node:child_process";

/** Certaines commandes (delete) n'acceptent pas --output : { json: false } rend alors le texte brut. */
export const createCli = ({ bin = "multica", workspace = "" } = {}) => (args, { json = true } = {}) =>
  new Promise((resolve, reject) => {
    execFile(
      bin,
      [...(workspace ? ["--workspace-id", workspace] : []), ...(json ? [...args, "--output", "json"] : args)],
      { maxBuffer: 64 * 1024 * 1024, timeout: args.some((a) => a.startsWith("--attachment=") || a.startsWith("--output-dir=")) ? 300_000 : 60_000, windowsHide: true },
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
