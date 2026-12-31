// Notifications du bureau (l'ordinateur, pas la page) : `notify-send` sous Linux.
// Utile quand l'onglet est caché, ou quand l'adresse n'est pas « sécurisée » pour le navigateur.
// DESKTOP_NOTIFY=1 les autorise ; l'interrupteur des réglages les coupe et les remet.

import { spawn } from "node:child_process";
import { join } from "node:path";
import { within } from "./rhythm.mjs";
import { readJson as readFileJson, writeJson } from "./store.mjs";

const GAP = 5000;
const SOON = 1500; // un envoi raté se sait tout de suite ; au-delà, la notification est à l'écran et attend un clic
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
  let able = true, buttons = true, failed = false; // able : notify-send existe ; buttons : il connaît --action (0.7.10) ; failed : le dernier envoi a raté
  let waiting = [], timer = null; // points arrivés trop près de la notification précédente

  async function load() {
    on = (await readFileJson(file))?.on !== false;
    if (enabled) await probe();
  }
  /** notify-send est-il là, et connaît-il « --action » ? Il manque sur un Mac et sous Windows, et l'option manque aux versions anciennes. */
  async function probe() {
    const help = await new Promise((ok) => {
      const p = run("notify-send", ["--help"], { stdio: ["ignore", "pipe", "ignore"] }), t = setTimeout(() => (p.kill?.(), ok(null)), 3000);
      let out = "";
      p.stdout?.on("data", (d) => (out += d));
      p.on("error", () => (clearTimeout(t), ok(null)));
      p.on("close", (code) => (clearTimeout(t), ok(code === 0 ? out : null)));
    });
    able = help !== null, buttons = Boolean(help?.includes("--action"));
    if (!able) console.error("DESKTOP_NOTIFY : le programme notify-send ne répond pas sur cette machine. Les notifications passent par le navigateur et le téléphone.");
  }
  function open(hash = "") {
    run("xdg-open", [`${url.replace(/\/+$/, "")}/${hash}`], { stdio: "ignore", detached: true }).on("error", () => {}).unref?.();
  }
  /** Affiche une notification. Rend la raison d'un échec, ou "" si elle est partie. */
  async function send(message, hash = "") {
    let why = await show(message, hash);
    if (why && buttons) (why = await show(message, hash, false)), why || (buttons = false);
    failed = Boolean(why);
    if (why) console.error(`notification : ${why}`);
    return why;
  }
  function show({ title, body }, hash, action = buttons) {
    // Les textes passent en arguments séparés, après « -- » : jamais interprétés comme des options.
    const p = run("notify-send", ["--app-name=Multica 3D", `--icon=${icon}`, "--expire-time=20000", ...(action ? ["--action=default=Ouvrir le bureau"] : []), "--", title, body ?? ""], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout?.on("data", (d) => (out += d));
    p.stderr?.on("data", (d) => (err = (err + d).slice(-300)));
    p.on("close", () => out.trim() === "default" && open(hash));
    const t = setTimeout(() => p.kill?.(), 10 * 60_000); // une notification oubliée ne garde pas de programme ouvert
    t.unref?.();
    p.on("close", () => clearTimeout(t));
    return new Promise((ok) => {
      setTimeout(() => ok(""), SOON).unref?.();
      p.on("error", (e) => ok(e.message));
      p.on("close", (code) => ok(code ? err.trim().split("\n").at(-1) || `notify-send a rendu le code ${code}` : ""));
    });
  }

  return {
    load, send,
    /** L'ordinateur peut-il prévenir ? Après un échec, non : le navigateur prend le relais, jusqu'à ce qu'un envoi passe. */
    get enabled() {
      return enabled && able && !failed;
    },
    get on() {
      return enabled && able && on;
    },
    /** Prévient pour les nouveautés. Au plus une notification toutes les 5 s : les suivantes attendent et partent ensemble. */
    tell(items, nameOf) {
      if (!this.on) return (waiting = []), false;
      waiting.push(...items);
      if (!waiting.length) return false;
      const left = within(lastAt, GAP, now()) ? lastAt + GAP - now() : 0;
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
      if (path !== "/api/notify" || !["GET", "POST"].includes(req.method)) return false;
      if (req.method === "POST") {
        if (enabled && !this.enabled) (failed = false), await probe(); // réparé depuis ?
        if (!this.enabled) return reply(res, 409, { error: enabled ? "Cet ordinateur n’affiche pas de notification : notify-send ne répond pas. Installe ce programme, ou choisis « Prévenir cet appareil »." : "Les notifications de l’ordinateur ne sont pas activées sur ce serveur (réglage DESKTOP_NOTIFY)." }), true;
        const body = await readJson(req), was = on;
        on = Boolean(body.on);
        const why = on && body.test ? await send({ title: "Les notifications sont activées", body: "Tu seras prévenu quand un agent t’attend." }) : "";
        if (why) return (on = was), reply(res, 502, { error: `la notification d’essai n’est pas partie (${why})` }), true;
        await writeJson(file, { on });
      }
      return reply(res, 200, { available: this.enabled, on: this.enabled && on }), true;
    },
  };
}
export const notifyIcon = (root) => join(root, "public", "brand", "logo.svg");
