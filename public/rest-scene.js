// L'écran vide d'« À toi de jouer » : une petite scène au trait, un thé qui fume et rien d'urgent.
const islam = () => document.documentElement.dataset.world === "islam";

const CUP = `<path class="fill" d="M66 74h44v16a18 18 0 0 1-18 18h-8a18 18 0 0 1-18-18z"/><path d="M110 78h6a8 8 0 0 1 0 16h-7"/><path class="gold" d="M58 114h60"/>`;
const GLASS = `<path class="fill" d="M74 66h28l-4 18 4 24H74l4-24z"/><path class="tea" d="M76.5 76h23l-1.6 8 3.4 21H74.7l3.4-21z"/><path class="gold" d="M66 114h44"/><path class="leaf" d="M88 72c-6-2-9-8-8-13 6 1 9 7 8 13zm0 0c5-1 8-6 8-11-5 0-9 5-8 11z"/>`;

/** handled = points réglés depuis l'ouverture ; next = « Prochain rappel demain à 9 h. » */
export function restScene({ handled = 0, next = "" } = {}) {
  const m = islam();
  return `<div class="td-rest"><svg viewBox="0 0 176 132" aria-hidden="true">
      <circle class="sun" cx="128" cy="38" r="17"/>${m ? '<circle class="cut" cx="135" cy="33" r="15"/>' : ""}
      <path class="hill" d="M12 114c18-26 40-30 58-14 16-24 48-30 94 14z"/>
      <path class="steam" d="M80 ${m ? 50 : 62}c-5-6 5-9 0-16"/><path class="steam late" d="M96 ${m ? 48 : 62}c-5-6 5-9 0-16"/>${m ? GLASS : CUP}</svg>
    <p><b>${handled > 1 ? `${handled} points traités, il ne reste rien.` : handled ? "C’est fait, il ne reste rien." : "Rien ne t’attend."}</b></p>
    <p class="muted">${next || (m ? "Prends un thé : les questions, décisions et blocages des agents s’afficheront ici." : "Profites-en : les questions, décisions et blocages des agents s’afficheront ici.")}</p></div>`;
}
