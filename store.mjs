// Petits fichiers JSON de data/ : écrits d'un seul coup, pour qu'un arrêt en pleine écriture ne laisse
// jamais un fichier à moitié écrit.
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Écrit à côté, puis remplace. mode : 0o600 pour ce que toi seul dois lire. */
export async function writeJson(file, data, { mode = 0o644 } = {}) {
  await mkdir(dirname(file), { recursive: true });
  const next = `${file}.${process.pid}.tmp`;
  await writeFile(next, JSON.stringify(data), { mode });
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

/** Un petit dictionnaire « identifiant → valeur » gardé dans un fichier ; sans fichier, en mémoire seulement. */
export function createNotes(file = null) {
  let notes = null, saving = Promise.resolve();
  const read = async () => (notes ??= new Map(Object.entries((file && (await readJson(file))) || {})));
  return {
    get: async (id) => (await read()).get(id) ?? null,
    /** L'identifiant qui porte cette valeur, ou null. */
    whose: async (value) => [...(await read())].find(([, v]) => v === value)?.[0] ?? null,
    async set(id, value) {
      const map = await read();
      if (map.get(id) === value) return;
      map.set(id, value);
      if (file) saving = saving.then(() => writeJson(file, Object.fromEntries(map))).catch((e) => console.error(`${file} : ${e.message}`));
      await saving;
    },
  };
}
