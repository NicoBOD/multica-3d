// Envoyer un texte sans jamais le perdre : le brouillon reste tant que Multica n'a pas confirmé,
// un deuxième appui pendant l'envoi ne fait rien, et « Réessayer » reprend la même clé d'envoi
// (Multica rend alors le message déjà posté au lieu d'en créer un second).
import { draftOf, dropDraft, keepDraft } from "./drafts.js";

/** Un identifiant au hasard, aussi sur une adresse sans HTTPS (où crypto.randomUUID n'existe pas). */
export const newKey = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

const unsure = new Map(); // ce qui est parti sans que l'on sache s'il est arrivé → sa clé
/** Un envoi sans brouillon à suivre : send(clé), avec la même clé tant que le même contenu (sig) n'a pas réussi. */
export async function keyed(sig, send) {
  const mark = JSON.stringify(sig), again = unsure.get(mark) ?? newKey();
  unsure.set(mark, again);
  const out = await send(again);
  unsure.delete(mark);
  return out;
}

/** `send(text, { again, ...extra })` fait l'envoi ; `onState({ busy, error })` redessine le bouton et le message. */
export function createSender({ send, onState = () => {} }) {
  let busy = false, last = null; // dernier essai raté : { sig, again }
  return {
    get busy() {
      return busy;
    },
    /** Rend la réponse de Multica, ou null si rien n'est parti. */
    async submit(key, text, extra = {}, sig = "") {
      if (busy) return null;
      const mark = JSON.stringify([key, text, sig]);
      const again = last?.sig === mark ? last.again : newKey();
      busy = true;
      if (key) keepDraft(key, text);
      onState({ busy, error: null });
      try {
        const out = (await send(text, { again, ...extra })) ?? {};
        last = null;
        // Écrit pendant l'envoi : ce n'est pas ce qui vient de partir, on le garde.
        if (key && draftOf(key) === text) dropDraft(key);
        busy = false;
        onState({ busy, error: null });
        return out;
      } catch (e) {
        last = { sig: mark, again };
        busy = false;
        onState({ busy, error: e.message || "le bureau n’a pas répondu" });
        return null;
      }
    },
  };
}

/** Relie un champ déjà affiché à son brouillon : il se remplit tout seul et se garde à chaque frappe. */
export function bindDraft(field, key) {
  if (!field.value) field.value = draftOf(key);
  field.addEventListener("input", () => keepDraft(key, field.value));
  return { sent: (text) => draftOf(key) === text && dropDraft(key) };
}

/** Un échec, avec ce qui n'est pas fait ; sans cette affirmation quand Multica a pu recevoir la demande (`unsure`, voir health.mjs). */
export const notDone = (what, e) => (e?.unsure ? "" : `${what} : `) + String(e?.message ?? e);
/** La phrase d'un échec : la raison, puis ce qui rassure. */
export const failed = (e) => `${String(e?.message ?? e).replace(/[\s.]*$/, "")}. Ton texte est gardé, tu peux réessayer.`;
