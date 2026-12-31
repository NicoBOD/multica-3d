// Lit les jeux de couleurs des feuilles de style et mesure les contrastes (formule WCAG 2). Sert à style.test.mjs.
import { readFile, readdir } from "node:fs/promises";

const dir = new URL("../public/", import.meta.url);
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
/** { "styles.css": "…" }, sans les commentaires. */
export const sheets = Object.fromEntries(await Promise.all((await readdir(dir)).filter((f) => f.endsWith(".css")).map(async (f) => [f, bare(await readFile(new URL(f, dir), "utf8"))])));
export const loginCss = bare((await readFile(new URL("../login.html", import.meta.url), "utf8")).match(/<style>([\s\S]*?)<\/style>/)[1]);

/** Les variables d'un bloc, donné par son sélecteur exact. */
export function varsOf(css, selector) {
  const at = css.split("\n").findIndex((l) => l.trim() === `${selector} {`);
  if (at < 0) return null;
  const body = css.split("\n").slice(at + 1).join("\n").split("}")[0];
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()]));
}

const css = sheets["styles.css"], plain = varsOf(css, ":root"), islam = varsOf(css, ':root[data-world="islam"]');
/** Les six jeux complets, dans l'ordre où la page les empile, valeurs « var(--x) » suivies. */
export const SETS = Object.fromEntries(["clair", "sepia", "sombre"].flatMap((c) => ["normal", "muslim"].map((w) => {
  const own = c === "clair" ? {} : varsOf(css, `:root[data-theme="${c}"]`), both = c === "clair" || w === "normal" ? {} : varsOf(css, `:root[data-theme="${c}"][data-world="islam"]`);
  const set = { ...plain, ...(w === "muslim" && islam), ...own, ...both }, follow = (v) => (/^var\(--([\w-]+)\)$/.test(v) ? follow(set[v.slice(6, -1)]) : v);
  return [`${c} ${w}`, Object.fromEntries(Object.entries(set).map(([k, v]) => [k, follow(v)]))];
})));

const channel = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const light = (hex) => [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16))).reduce((n, c, i) => n + c * [0.2126, 0.7152, 0.0722][i], 0);
export function contrast(a, b) {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
