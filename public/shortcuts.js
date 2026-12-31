// La fenêtre des raccourcis : toutes les touches de la page, et de quoi couper celles d'une seule lettre. Ouverte par « ? » ou les réglages.
import { closeOutside } from "./dismiss.js";
import { ENTRIES } from "./entries.js";
import { icon } from "./icons.js";
import { letters } from "./keys.js";

export const SHORTCUTS = [
  ["Partout", [["Ctrl K", "Rechercher"], ["F1", "Explique-moi"], ["Échap", "Fermer ce qui est ouvert"]]],
  ["Aller à", [...ENTRIES.filter((e) => !e.aside).map((e, k) => [String(k + 1), e.label]), ["K", "Tableau des tickets"], ["M", "Façade"], ["B", "Intérieur du bureau"]]],
  ["Ouvrir", [["N", "Créer"], ["/", "Chercher dans la liste ou le tableau"], ["T", "À toi de jouer"], ["F", "Le fil en direct"], ["R", "Revoir la journée"], ["C", "Photo"], ["P", "Aménager"], ["Z", "Annuler, tant que le message est là"], ["?", "Cette aide"]]],
  ["Dans le bureau en 3D", [["V", "Visiter à pied"], ["Y", "De dos, ou par ses yeux"], ["Flèches", "Se déplacer"]]],
];

export function createShortcuts() {
  const dlg = document.createElement("dialog");
  dlg.className = "u-dlg keys-dlg";
  dlg.setAttribute("aria-labelledby", "keys-titre");
  document.body.appendChild(dlg);
  closeOutside(dlg);
  dlg.addEventListener("click", (e) => e.target.closest(".close") && dlg.close());
  dlg.addEventListener("change", (e) => (letters.set(e.target.checked), dlg.classList.toggle("off", !e.target.checked)));
  return {
    open() {
      if (dlg.open) return;
      const on = letters.get();
      dlg.classList.toggle("off", !on);
      dlg.innerHTML = `<header><h2 id="keys-titre">Raccourcis du clavier</h2><button type="button" class="close" aria-label="Fermer">${icon("x")}</button></header>
        <label class="set-row switch-row" title="Coupé, une lettre, un chiffre ou un signe tapé seul ne fait plus rien, sur aucun écran"><span>Raccourcis d’une lettre<small>À couper pour la dictée vocale. Ctrl+K, F1, Échap et les flèches restent.</small></span><input type="checkbox" class="switch" role="switch"${on ? " checked" : ""} /></label>
        <div class="keys-cols">${SHORTCUTS.map(([name, list]) => `<section><h3>${name}</h3><dl>${list.map(([k, what]) => `<dt${k.length === 1 ? ' class="one"' : ""}><kbd>${k}</kbd></dt><dd>${what}</dd>`).join("")}</dl></section>`).join("")}</div>
        <p class="muted small">La fiche d’un ticket et « À toi de jouer » ont aussi leurs touches : « ? » dans la fiche les montre.</p>`;
      dlg.showModal();
    },
  };
}
