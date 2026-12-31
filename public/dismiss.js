// Un clic ailleurs ferme aussitôt le menu ouvert, sur la carte comme dans le reste de la page.
// Dès l'appui, sans attendre le relâchement : tourner la vue le ferme aussi. Le clic garde son effet,
// alors un seul appui passe d'un menu à l'autre ou ouvre l'agent visé.

const ABOVE = "dialog, .toast, #tip, #ask-btn, .ask-bar"; // posés par-dessus un menu, ils n'en font pas sortir ; « Explique-moi » doit pouvoir expliquer ce qu'il contient

/**
 * menus : [{ inside, isOpen(), close() }] ; inside = sélecteur de ce qui fait partie du menu, bouton compris
 * (son bouton sait déjà l'ouvrir et le fermer).
 */
export function createDismiss(menus, root = document) {
  root.addEventListener("pointerdown", (e) => {
    for (const m of menus) if (m.isOpen() && !e.target.closest?.(`${m.inside}, ${ABOVE}`)) m.close();
  }, { capture: true, passive: true });
}

/**
 * Un clic sur le fond ferme la fenêtre, si l'appui a commencé et fini dessus : un texte sélectionné à la
 * souris peut déborder du cadre, et le navigateur dit alors que le clic est sur la fenêtre elle-même.
 */
export function closeOutside(dlg, close = () => dlg.close()) {
  let out = false;
  dlg.addEventListener("pointerdown", (e) => (out = e.target === dlg));
  dlg.addEventListener("pointerup", (e) => (out &&= e.target === dlg));
  dlg.addEventListener("click", (e) => out && e.target === dlg && close());
}
