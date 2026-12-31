// Un petit menu qui s'ouvre sous son bouton (Créer, Lieux). Flèches, Échap et retour au bouton compris.

/** draw() rend le HTML des lignes, relu à chaque ouverture ; onPick(ligne choisie) agit. */
export function createMenu(button, box, { draw, onPick }) {
  const rows = () => [...box.querySelectorAll("button:not(:disabled)")];
  function toggle(on = box.hidden) {
    if (on === !box.hidden) return;
    const inside = box.contains(document.activeElement);
    if (on) box.innerHTML = draw();
    box.hidden = !on;
    button.setAttribute("aria-expanded", String(on));
    if (on) box.scrollTop = 0;
    else if (inside) button.focus({ preventScroll: true });
  }
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", (e) => {
    toggle();
    if (!box.hidden && e.detail === 0) rows()[0]?.focus(); // ouvert au clavier
  });
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    toggle(false);
    onPick(b);
  });
  for (const el of [button, box]) el.addEventListener("keydown", (e) => {
    if (box.hidden) return;
    if (e.key === "Escape") return e.stopPropagation(), toggle(false), button.focus();
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault(), e.stopPropagation();
    const all = rows(), i = all.indexOf(document.activeElement);
    all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length]?.focus();
  });
  // La touche Tab sort du menu : il ne reste pas ouvert par-dessus la page.
  box.addEventListener("focusout", (e) => e.relatedTarget && e.relatedTarget !== button && !box.contains(e.relatedTarget) && toggle(false));
  return { open: () => toggle(true), close: () => toggle(false), toggle, get isOpen() { return !box.hidden; } };
}
