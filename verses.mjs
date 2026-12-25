// Traduction française du verset du jour, lue dans data/ (voir scripts/traduction.mjs). Absente : le
// verset s'affiche en arabe avec sa référence.
import { readFile } from "node:fs/promises";

export function createTranslation({ file }) {
  return {
    async read() {
      try {
        const { translator, verses } = JSON.parse(await readFile(file, "utf8"));
        return { translator: String(translator ?? ""), verses: Object.fromEntries(Object.entries(verses ?? {}).filter(([k, v]) => /^\d+:\d+$/.test(k) && typeof v === "string")) };
      } catch {
        return { translator: null, verses: null };
      }
    },
  };
}
