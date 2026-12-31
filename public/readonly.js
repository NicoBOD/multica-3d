// Lecture seule (OPEN_READ) : les panneaux montrent tout, leurs actions restent visibles mais éteintes.
import { guideButton, guideLink } from "./guide.js";

export const READ_ONLY = "Lecture seule : définis un mot de passe administrateur pour agir (la marche à suivre est dans les réglages, « Guide du bureau »)";
/** Le même en message bref, avec un bouton qui ouvre la bonne page. */
export const sayReadOnly = (toast) => toast("Lecture seule : définis un mot de passe administrateur pour agir.", false, { action: guideButton("actions") });
/** Personne ne peut se connecter ici : aucun mot de passe n'existe, et la lecture n'est pas ouverte. */
export const notReady = (auth) => !auth?.enabled && !auth?.unknown && !canSee(auth);
/** Ce qu'on dit alors, à la place de « Connecte-toi ». */
export const setupHtml = (what) => `<p>${what}</p><p>Pour tout voir sur cet ordinateur, ajoute <code>OPEN_READ=1</code> dans ses réglages. Pour agir aussi, définis un mot de passe administrateur. ${guideLink("actions")}.</p>`;
/** Un réglage du serveur, pour qui n'est pas connecté. */
export const lockedNote = (auth) => (auth?.enabled ? "Connecte-toi pour changer ce réglage" : "Il faut d’abord un mot de passe administrateur");
/** Peut voir les détails : connecté, ou lecture ouverte sur cet ordinateur. */
export const canSee = (auth) => Boolean(auth?.auth || auth?.read);

// Ce qui sert à lire ou à naviguer reste actif.
const READING = [
  "[data-ok]", ".close", "summary", "[data-sched]", "[data-tab]", "[data-f]", "[data-unified]", "[data-agent]", ".chat-turn > button", "[data-wissue]", "[data-unsearch]", "input[type=search]", ".h-search", ".meet-search",
  ...["login", "steps", "reload", "agent", "wear", "follow", "eyes", "usage", "say", "full", "recheck"].map((k) => `[data-act="${k}"]`),
  ...["close", "steps", "agent", "run-reload", "reload"].map((k) => `[data-m="${k}"]`),
  ...["login", "more", "reload", "unfind", "unselect"].map((k) => `[data-h="${k}"]`),
  ...["close", "list", "new", "suggest", "copy", "download"].map((k) => `[data-x="${k}"]`), "[data-watch]", "[data-minutes]", "[data-clothes]",
  ...["close", "login", "agent", "open", "schedule", "more", "later", "now", "toggle-later", "pick", "until", "date", "reload"].map((k) => `[data-td="${k}"]`), ".td-when input",
].join(",");

/** Éteint les actions d'un panneau tant que `getAuth()` n'autorise que la lecture. */
export function guard(root, getAuth, { note = true } = {}) {
  const apply = () => {
    const auth = getAuth();
    const locked = Boolean(auth?.read && !auth.auth);
    if (locked && note) root.dataset.locked = READ_ONLY;
    else delete root.dataset.locked;
    if (!locked) return;
    for (const el of root.querySelectorAll("button, input, select, textarea")) {
      if (el.disabled || el.matches(READING)) continue;
      el.disabled = true;
      el.title = READ_ONLY;
    }
  };
  new MutationObserver(apply).observe(root, { childList: true, subtree: true });
  apply();
}
