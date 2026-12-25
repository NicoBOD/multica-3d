// Télécharge la traduction française des versets du jour, pour cette installation seulement :
//   npm run traduction
// Traduction de Muhammad Hamidullah, prise sur api.alquran.cloud. Elle est protégée par le droit
// d'auteur : elle va dans data/ (jamais publié) et ne doit pas être ajoutée au dépôt.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PASSAGES } from "../public/verses.js";

const URL_FR = "https://api.alquran.cloud/v1/quran/fr.hamidullah";
const file = process.env.TRANSLATION_FILE ?? fileURLToPath(new URL("../data/traduction-fr.json", import.meta.url));
const res = await fetch(URL_FR, { signal: AbortSignal.timeout(60_000) });
if (!res.ok) throw new Error(`réponse ${res.status} de api.alquran.cloud`);
const { data } = await res.json();
const all = new Map(data.surahs.flatMap((s) => s.ayahs.map((a) => [`${s.number}:${a.numberInSurah}`, String(a.text).trim()])));
const verses = {};
for (const key of PASSAGES.flatMap((p) => p.keys)) {
  if (!all.get(key)) throw new Error(`verset ${key} absent de la traduction`);
  verses[key] = all.get(key);
}
await mkdir(dirname(file), { recursive: true });
await writeFile(file, JSON.stringify({ translator: "Muhammad Hamidullah", source: URL_FR, verses }, null, 1));
console.log(`${Object.keys(verses).length} versets enregistrés dans ${file}`);
