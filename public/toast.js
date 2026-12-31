import { holdFocus } from "./keep-focus.js";

// Messages brefs en bas de l'écran : la réponse à un geste, un échec, ou l'annonce de ce qui vient de changer.

/** Le temps de le lire : un échec reste plus longtemps, un texte long aussi. Un appui le ferme. */
export const readingTime = (text, ok = true) => Math.max(ok ? 4000 : 8000, String(text).length * 60);

/**
 * Les messages de trop, du plus ancien au plus récent. D'abord les annonces, puis les réussites déjà vues ;
 * jamais un échec, un message avec bouton (« Annuler »), ni la réponse au geste que l'on vient de faire.
 */
export function overflow(shown, max) {
  const plain = shown.filter((x) => !x.action), last = shown.at(-1), soft = plain.filter((x) => x.ok && (x.news || x !== last));
  return [...soft.filter((x) => x.news), ...soft.filter((x) => !x.news)].slice(0, Math.max(0, plain.length - max));
}

export function createToast(page = document) {
  const box = Object.assign(page.createElement("div"), { className: "toasts" });
  box.popover = "manual"; // au-dessus de tout, comme les explications (tips.js)
  box.setAttribute("aria-live", "polite");
  box.addEventListener("click", (e) => e.stopPropagation()); // la fenêtre qui le porte n'y voit pas un clic à elle
  const quiet = Object.assign(page.createElement("p"), { className: "sr-only" });
  box.append(quiet), page.body.append(box);
  let shown = [], front = null; // front : la dernière fenêtre ouverte, qui n'est pas forcément la dernière du document (Ctrl+K par-dessus une autre)

  /** Une fenêtre ouverte cache et éteint tout ce qui est dehors : les messages y entrent, et la quittent avec elle. */
  function settle(needed = shown.length) {
    if (!needed) return watch.disconnect();
    const open = [...page.querySelectorAll("dialog[open]")], room = open.includes(front) ? front : open.at(-1) ?? page.body;
    if (box.parentElement === room) return;
    room.append(box);
    box.showPopover?.();
    watch.disconnect();
    if (room !== page.body) watch.observe(room, { childList: true }); // une fenêtre qui se redessine les effacerait
  }
  const watch = new MutationObserver(() => settle());
  // Sans message non plus, elle ne reste pas dans une fenêtre fermée : rouverte, la fenêtre passerait devant.
  for (const type of ["toggle", "close"]) page.addEventListener(type, (e) => {
    if (e?.target?.tagName === "DIALOG" && e.target.open) front = e.target;
    settle(shown.length || box.parentElement !== page.body);
  }, true);

  /**
   * action = { label, run, key } ajoute un bouton et sa touche ; ms = durée ; news : une annonce, que personne n'a demandée.
   * Le compte s'arrête tant que la souris ou le clavier est dessus. Rend une fonction qui retire le message ; .shown() : y est-il encore ?
   */
  function toast(text, ok = true, { action = null, ms = null, news = false } = {}) {
    const el = page.createElement("div"), one = { el, text, ok, action, news };
    let timer = null, since = 0, left = ms ?? Math.max(action ? 8000 : 0, readingTime(text, ok)), back = null; // back : rend la main à ce qui l'avait
    one.close = () => {
      if (!shown.includes(one)) return;
      const inside = el.contains(page.activeElement);
      clearTimeout(timer), el.remove(), (shown = shown.filter((x) => x !== one)), settle();
      if (inside) back?.();
    };
    one.close.shown = () => shown.includes(one);
    const run = () => (clearTimeout(timer), (since = Date.now()), (timer = setTimeout(one.close, left)));
    const hold = () => (clearTimeout(timer), since && (left = Math.max(2500, left - (Date.now() - since))), (since = 0));
    for (const [on, out] of [["pointerenter", "pointerleave"], ["focusin", "focusout"]]) el.addEventListener(on, hold), el.addEventListener(out, () => setTimeout(() => shown.includes(one) && !since && !el.matches(":hover, :focus-within") && run()));
    el.addEventListener("focusin", (e) => (back ??= holdFocus(page, e.relatedTarget)));
    el.className = `toast ${ok ? "" : "bad"}`;
    if (!ok) el.setAttribute("role", "alert");
    el.textContent = text;
    el.addEventListener("click", one.close);
    if (action) {
      const b = Object.assign(page.createElement("button"), { type: "button", textContent: action.label });
      if (action.key) b.setAttribute("aria-keyshortcuts", action.key), b.append(Object.assign(page.createElement("kbd"), { textContent: action.key }));
      b.addEventListener("click", () => (one.close(), action.run()));
      el.append(b);
    }
    if (!action) for (const x of shown.filter((x) => x.text === text && !x.action)) x.close(); // le même message ne s'empile pas
    shown.push(one);
    settle();
    box.append(el);
    run();
    for (const x of overflow(shown, matchMedia("(max-width: 560px)").matches ? 2 : 4)) x.close();
    return one.close;
  }
  /** Une phrase pour les lecteurs d'écran seulement, dite dans une zone qui existait déjà : posée avec son texte, elle ne serait pas toujours lue. */
  toast.say = (text) => (settle(true), (quiet.textContent = ""), void setTimeout(() => (quiet.textContent = text), 100));
  return toast;
}
