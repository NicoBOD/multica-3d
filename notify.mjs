// Notifications du bureau (l'ordinateur, pas la page) : `notify-send` sous Linux.
// Utile quand l'onglet est caché, ou quand l'adresse n'est pas « sécurisée » pour le navigateur.
// DESKTOP_NOTIFY=1 les autorise ; l'interrupteur des réglages les coupe et les remet.

import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const GAP = 5000;
const WHY = { question: "te pose une question", decision: "attend ta décision", blocked: "est bloqué", failed: "a échoué sur une tâche planifiée" };

/** Le texte d'une notification. Jamais le contenu d'une question : l'écran peut être vu par d'autres. */
export function describe(items, nameOf) {
  if (!items.length) return null;
  if (items.length > 1) {
    const names = [...new Set(items.map((i) => nameOf(i.agentId)).filter(Boolean))];
    return { title: `${items.length} points t’attendent`, body: names.length ? `${names.slice(0, 3).join(", ")}${names.length > 3 ? ` et ${names.length - 3} autres` : ""}` : "Ouvre le bureau pour les voir." };
  }
  const [i] = items, who = nameOf(i.agentId) ?? (i.kind === "failed" ? "Un agent" : "Un ticket");
  return { title: `${who} ${WHY[i.kind] ?? "t’attend"}`, body: i.issue?.identifier ? `Ticket ${i.issue.identifier}` : i.schedule ? i.schedule.title : "Ouvre le bureau pour répondre." };
}

export function createNotifier({ enabled = false, file, url = "http://localhost:3050", icon = "dialog-information", run = spawn, now = () => Date.now() }) {
  let on = true, lastAt = -Infinity;
  let waiting = [], timer = null; // points arrivés trop près de la notification précédente

  async function load() {
    try {
      on = JSON.parse(await readFile(file, "utf8")).on !== false;
    } catch {}
  }
  function open(hash = "") {
    run("xdg-open", [`${url.replace(/\/+$/, "")}/${hash}`], { stdio: "ignore", detached: true }).on("error", () => {}).unref?.();
  }
  function send({ title, body }, hash = "") {
    // Les textes passent en arguments séparés, après « -- » : jamais interprétés comme des options.
    const p = run("notify-send", ["--app-name=Multica 3D", `--icon=${icon}`, "--expire-time=20000", "--action=default=Ouvrir le bureau", "--", title, body ?? ""], { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    p.stdout?.on("data", (d) => (out += d));
    p.on("error", (e) => console.error(`notification : ${e.message}`));
    p.on("close", () => out.trim() === "default" && open(hash));
    const t = setTimeout(() => p.kill?.(), 10 * 60_000); // une notification oubliée ne garde pas de programme ouvert
    t.unref?.();
    p.on("close", () => clearTimeout(t));
  }

  return {
    load, send, enabled,
    get on() {
      return enabled && on;
    },
    /** Prévient pour les nouveautés. Au plus une notification toutes les 5 s : les suivantes attendent et partent ensemble. */
    tell(items, nameOf) {
      if (!enabled || !on) return (waiting = []), false;
      waiting.push(...items);
      if (!waiting.length) return false;
      const left = lastAt + GAP - now();
      if (left > 0) {
        timer ??= setTimeout(() => ((timer = null), this.tell([], nameOf)), left);
        timer.unref?.();
        return false;
      }
      lastAt = now();
      send(describe(waiting, nameOf), "#t=1");
      waiting = [];
      return true;
    },
    async handle(req, res, path, _url, { send: reply, readJson }) {
      if (path === "/api/notify" && req.method === "GET") return reply(res, 200, { available: enabled, on: enabled && on }), true;
      if (path === "/api/notify" && req.method === "POST") {
        if (!enabled) return reply(res, 409, { error: "Notifications de l’ordinateur non activées sur ce serveur (DESKTOP_NOTIFY)." }), true;
        const body = await readJson(req);
        on = Boolean(body.on);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, JSON.stringify({ on }));
        if (on && body.test) send({ title: "Les notifications sont activées", body: "Tu seras prévenu quand un agent t’attend." });
        return reply(res, 200, { available: true, on }), true;
      }
      return false;
    },
  };
}
export const notifyIcon = (root) => join(root, "public", "brand", "logo.svg");
