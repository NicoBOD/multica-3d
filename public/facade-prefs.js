// Façade et enseigne choisies. Comme l'aménagement, chaque navigateur garde ses choix : rien ne part vers le serveur,
// l'image de l'enseigne non plus. Le mode normal et le mode muslim ont chacun leur façade.
const KEY = "painel-facade", IMAGE = "painel-enseigne-image";
// Identifiants connus ; les dessins sont dans facade-styles.js et sign.js (chargés avec le bureau 3D seulement).
const CLASSIC = ["balcons", "haussmann", "artdeco", "brique", "jardin", "verre", "orchidees"];
/** Façades de chaque mode, dans l'ordre où on les propose. Le mode muslim a les siennes, puis toutes les autres. */
export const FACADES = { normal: CLASSIC, muslim: ["medina", "andalou", "kasbah", "etoiles", ...CLASSIC] };
export const LOOKS = { panneau: "Panneau", lettres: "Lettres lumineuses", neon: "Néon", bois: "Bois gravé", mosaique: "Mosaïque" };
export const LOGOS = {
  marque: "Robot", cube: "Cube", orbite: "Orbite", ruche: "Ruche", pousse: "Pousse", fusee: "Fusée", montagne: "Montagne", vague: "Vague",
  boussole: "Boussole", livre: "Livre", chat: "Chat", palmier: "Palmier", theiere: "Théière", etoile: "Étoile", aucun: "Aucun", image: "Mon image",
};
export const COLORS = { auto: "Assortie à la façade", ardoise: "Ardoise", foret: "Forêt", nuit: "Nuit", majorelle: "Bleu Majorelle", terre: "Terre cuite", creme: "Crème", or: "Noir et or", prune: "Prune" };
export const PLACES = { partout: "Toit et entrée", toit: "Toit", entree: "Entrée", nulle: "Aucune" };
export const TEXT_MAX = 32, LINE_MAX = 44;
export const PLAIN_SIGN = { text: "", line: "", logo: "marque", look: "panneau", color: "auto", where: "partout" };

const pick = (known, v, first) => (typeof v === "string" && (Array.isArray(known) ? known.includes(v) : Object.hasOwn(known, v)) ? v : first);
/** Texte simple : sans retour à la ligne, sans caractère invisible qui retournerait la lecture, et pas trop long. */
export function cleanText(v, max) {
  if (typeof v !== "string") return "";
  const s = v.normalize("NFC").replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/[\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "").replace(/\s+/g, " ").trimStart();
  return [...s].slice(0, max).join("");
}
/** Rend des choix toujours utilisables, même si ce qui a été gardé est incomplet ou abîmé. */
export function cleanFacade(v) {
  const s = v?.sign ?? {};
  return {
    normal: pick(FACADES.normal, v?.normal, FACADES.normal[0]), muslim: pick(FACADES.muslim, v?.muslim, FACADES.muslim[0]),
    sign: { text: cleanText(s.text, TEXT_MAX), line: cleanText(s.line, LINE_MAX), logo: pick(LOGOS, s.logo, PLAIN_SIGN.logo), look: pick(LOOKS, s.look, PLAIN_SIGN.look), color: pick(COLORS, s.color, PLAIN_SIGN.color), where: pick(PLACES, s.where, PLAIN_SIGN.where) },
  };
}
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
function saved() {
  try { return JSON.parse(read(KEY)); } catch { return null; }
}
let current = cleanFacade(saved());
export const facade = () => current;
/** Change une partie des choix et les garde. sign se change morceau par morceau. */
export function setFacade(change) {
  current = cleanFacade({ ...current, ...change, sign: { ...current.sign, ...change.sign } });
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Mémoire du navigateur pleine : le choix vaut jusqu'à la fermeture de la page.
  }
  return current;
}

const PICTURE = /^data:image\/(png|webp);base64,[A-Za-z0-9+/]+={0,2}$/, HEAVY = 400_000;
/** Une image n'est acceptée que redessinée par la page (voir shrink), jamais telle qu'elle a été donnée. */
export const isPicture = (v) => typeof v === "string" && v.length < HEAVY && PICTURE.test(v);
let picture = isPicture(read(IMAGE)) ? read(IMAGE) : null;
export const signImage = () => picture;
/** Garde l'image de l'enseigne, ou l'efface (null). Rend faux si le navigateur n'a pas pu la garder. */
export function setSignImage(v) {
  picture = isPicture(v) ? v : null;
  try {
    picture ? localStorage.setItem(IMAGE, picture) : localStorage.removeItem(IMAGE);
    return true;
  } catch {
    return false;
  }
}
export const FILE_MAX = 10 * 1024 * 1024, KINDS = ["image/png", "image/jpeg", "image/webp"];
/** Pourquoi un fichier est refusé, ou null s'il convient. */
export function refuse(file) {
  if (!file) return "Choisis une image.";
  if (!KINDS.includes(file.type)) return "Il faut une image PNG, JPEG ou WebP.";
  return file.size > FILE_MAX ? "Cette image dépasse 10 Mo." : null;
}
/** Redessine l'image en petit (320 points) : les données cachées du fichier d'origine n'y sont plus. */
export async function shrink(file, side = 320) {
  const no = refuse(file);
  if (no) throw new Error(no);
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("Cette image est illisible."); });
  const k = Math.min(1, side / Math.max(bitmap.width, bitmap.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bitmap.width * k)), c.height = Math.max(1, Math.round(bitmap.height * k));
  c.getContext("2d").drawImage(bitmap, 0, 0, c.width, c.height), bitmap.close();
  const small = [c.toDataURL("image/webp", 0.9), c.toDataURL("image/png")].find(isPicture);
  if (!small) throw new Error("Cette image est trop lourde, même réduite.");
  return small;
}
