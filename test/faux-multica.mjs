#!/usr/bin/env node
// Fausse commande « multica » pour les essais : répond avec les données de la démonstration.
// FAUX_DIR/appels.log reçoit une ligne par appel ; FAUX_DIR/panne contient, s'il existe, le message
// d'une panne ; FAUX_DIR/version, la version annoncée. FAUX_DIR/regle.json : { lent: { "runtime list": 3000 } } retarde
// la réponse déjà lue, { rate: ["squad list"] } fait échouer, { rend: { "agent tasks": [] } } remplace la réponse.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createDemoCli } from "../demo.mjs";

const dir = process.env.FAUX_DIR ?? "", file = (n) => join(dir, n);
const args = process.argv.slice(2);
if (args[0] === "--workspace-id") args.splice(0, 2);
if (args.at(-2) === "--output") args.splice(-2);
if (dir) appendFileSync(file("appels.log"), `${Date.now()} ${process.env.MULTICA_TOKEN ? "[jeton] " : ""}${args.join(" ")}\n`);
if (dir && existsSync(file("panne"))) {
  console.error(readFileSync(file("panne"), "utf8"));
  process.exit(1);
}
const rule = dir && existsSync(file("regle.json")) ? JSON.parse(readFileSync(file("regle.json"), "utf8")) : {}, line = args.join(" ");
const found = (of) => Object.entries(of ?? {}).find(([start]) => line.startsWith(start))?.[1];
if (rule.rate?.some((start) => line.startsWith(start))) {
  console.error("Error: dial tcp: connection refused");
  process.exit(1);
}
const say = async (value) => {
  await new Promise((r) => setTimeout(r, found(rule.lent) ?? 0));
  console.log(JSON.stringify(value));
};
// Les tâches planifiées se modifient pour de bon (titre, statut) : de quoi voir si le bureau montre ce qu'il vient d'écrire.
const EDITS = file("taches.json"), edits = dir && existsSync(EDITS) ? JSON.parse(readFileSync(EDITS, "utf8")) : {};
if (found(rule.rend) !== undefined) await say(found(rule.rend));
else if (line.startsWith("autopilot update")) {
  const at = (flag) => (args.includes(flag) ? { [flag.slice(2)]: args[args.indexOf(flag) + 1] } : {});
  writeFileSync(EDITS, JSON.stringify({ ...edits, [args[2]]: { ...edits[args[2]], ...at("--title"), ...at("--status") } }));
  await say({});
} else if (args[0] === "version") console.log(JSON.stringify({ version: dir && existsSync(file("version")) ? readFileSync(file("version"), "utf8").trim() : "0.17.4" }));
else if (args[0] === "config") console.log(dir && existsSync(file("config")) ? readFileSync(file("config"), "utf8") : "server_url:   (not set)");
else {
  // Le même départ pour tous les appels : les agents se relaient et finissent, comme dans la démonstration.
  if (dir && !existsSync(file("debut"))) writeFileSync(file("debut"), String(Date.now()));
  const start = dir ? Number(readFileSync(file("debut"), "utf8")) || Date.now() : Date.now();
  const out = await createDemoCli({ start })(args);
  if (line === "autopilot list") out.autopilots = out.autopilots.map((a) => ({ ...a, ...edits[a.id] }));
  await say(out);
}
