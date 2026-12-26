#!/usr/bin/env node
// Fausse commande « multica » pour les essais : répond avec les données de la démonstration.
// FAUX_DIR/appels.log reçoit une ligne par appel ; FAUX_DIR/panne contient, s'il existe, le message
// d'une panne ; FAUX_DIR/version, la version annoncée.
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
if (args[0] === "version") console.log(JSON.stringify({ version: dir && existsSync(file("version")) ? readFileSync(file("version"), "utf8").trim() : "0.17.1" }));
else if (args[0] === "config") console.log(dir && existsSync(file("config")) ? readFileSync(file("config"), "utf8") : "server_url:   (not set)");
else {
  // Le même départ pour tous les appels : les agents se relaient et finissent, comme dans la démonstration.
  if (dir && !existsSync(file("debut"))) writeFileSync(file("debut"), String(Date.now()));
  const start = dir ? Number(readFileSync(file("debut"), "utf8")) || Date.now() : Date.now();
  console.log(JSON.stringify(await createDemoCli({ start })(args)));
}
