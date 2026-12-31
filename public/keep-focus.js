// Redessiner un écran sans perdre la main : le bouton utilisé disparaît avec l'ancien contenu, son remplaçant la reprend.

/** De quoi retrouver un élément après le dessin : ses data-… (sauf data-said, posé après coup par tips.js), sinon son nom, sinon sa classe. */
export function keyOf({ dataset = {}, name = "", className = "" }) {
  const quote = (v) => `"${String(v).replace(/["\\]/g, "\\$&")}"`;
  const data = Object.entries(dataset).filter(([k]) => k !== "said").map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}=${quote(v)}]`).join("");
  if (data || name) return data || `[name=${quote(name)}]`;
  return String(className).split(/\s+/).filter((c) => /^[a-z][\w-]*$/i.test(c)).map((c) => `.${c}`).join("") || null;
}

/** Dessine `root` ; `instead` : où aller, dans l'ordre, si le bouton utilisé n'existe plus ou s'est éteint. */
export function keepFocus(root, draw, ...instead) {
  const at = root.contains(document.activeElement) && document.activeElement !== root ? document.activeElement : null;
  const key = at && keyOf(at), caret = at && typeof at.selectionStart === "number" ? [at.selectionStart, at.selectionEnd] : null;
  draw();
  if (!at || (at.isConnected && !at.disabled)) return;
  const next = [key, ...instead].map((s) => s && root.querySelector(`${s}:not(:disabled)`)).find(Boolean);
  next?.focus({ preventScroll: true });
  if (caret && next?.matches("input, textarea")) next.setSelectionRange(...caret);
}

/** Retient ce qui a la main, avant d'ouvrir une fiche. Rend de quoi la lui redonner, à lui ou à son remplaçant si la liste s'est redessinée. */
export function holdFocus(doc = document) {
  const at = doc.activeElement;
  if (!at || at === doc.body) return () => {};
  const key = at.id ? `#${CSS.escape(at.id)}` : Object.keys(at.dataset ?? {}).length ? keyOf(at) : null;
  return () => (at.isConnected ? at : key && doc.querySelector(key))?.focus({ preventScroll: true });
}
