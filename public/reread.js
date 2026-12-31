// Relire sans déranger : une lecture à la fois, jamais page cachée, et à l'écran seul ce qui a changé bouge.

/**
 * Relit toutes les `ms`, une fois la réponse d'avant arrivée ; `now` : une première fois tout de suite.
 * Page cachée, rien ne part ; on relit dès le retour. Rend de quoi arrêter.
 */
export function every(ms, read, { now = false, doc = document } = {}) {
  let timer = null, busy = false, over = false;
  const plan = () => (clearTimeout(timer), over || doc.hidden || (timer = setTimeout(go, ms)));
  async function go() {
    clearTimeout(timer);
    if (busy || over) return;
    busy = true;
    try {
      await read();
    } catch {} // une lecture ratée ne coupe pas les suivantes
    busy = false;
    plan();
  }
  const seen = () => (doc.hidden ? clearTimeout(timer) : void go());
  doc.addEventListener("visibilitychange", seen);
  now ? go() : plan();
  return () => ((over = true), clearTimeout(timer), doc.removeEventListener("visibilitychange", seen));
}

const drawn = new WeakMap(); // élément → le texte HTML dont il vient
/** N'écrit que ce qui a changé ; rend vrai s'il l'a fait. */
export const put = (box, html) => drawn.get(box) !== html && ((box.innerHTML = html), drawn.set(box, html), true);
const fromHtml = (html) => {
  const t = document.createElement("template");
  t.innerHTML = html;
  return t.content.firstElementChild;
};
/**
 * Met une liste à jour ligne par ligne : rows = [{ key, html }], un seul élément par ligne. Celles qui n'ont pas
 * changé restent telles quelles, avec leur texte sélectionné et leurs blocs dépliés. Rend vrai si quelque chose a bougé.
 */
export function syncRows(box, rows, make = fromHtml) {
  const old = new Map([...box.children].filter((el) => el.dataset.row !== undefined).map((el) => [el.dataset.row, el]));
  const want = rows.map(({ key, html }) => {
    const row = String(key), was = old.get(row);
    old.delete(row);
    if (was && drawn.get(was) === html) return was;
    const el = make(html);
    (el.dataset.row = row), drawn.set(el, html);
    return el;
  });
  const keep = new Set(want);
  let moved = false;
  drawn.delete(box);
  for (const node of [...box.childNodes]) if (!keep.has(node)) node.remove(), (moved = true);
  want.forEach((el, k) => box.childNodes[k] === el || (box.insertBefore(el, box.childNodes[k] ?? null), (moved = true)));
  return moved;
}
