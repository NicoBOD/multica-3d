// Petits fichiers JSON de data/ : écrits d'un seul coup, pour qu'un arrêt en pleine écriture ne laisse
// jamais un fichier à moitié écrit.
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Écrit à côté, puis remplace. */
export async function writeJson(file, data) {
  await mkdir(dirname(file), { recursive: true });
  const next = `${file}.${process.pid}.tmp`;
  await writeFile(next, JSON.stringify(data));
  await rename(next, file);
}

/** Lit le fichier, ou null s'il n'existe pas encore. Illisible : il est mis de côté, jamais écrasé. */
export async function readJson(file) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") console.error(`${file} : ${e.message}`);
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    const aside = `${file}.abime-${Date.now()}`;
    await copyFile(file, aside).catch(() => {});
    console.error(`${file} est abîmé : une copie est gardée dans ${aside}.`);
    return null;
  }
}
