// Un Multica tout neuf : sans agent, rien n'avance. Le même message partout, avec le geste qui débloque (voir le clic sur [data-first] dans app.js).
import { icon } from "./icons.js";

/** Vrai quand on sait qu'il n'y a aucun agent ; pas pendant la première lecture. */
export const noAgent = (data) => data?.agents?.length === 0;
/** linked : le nombre de machines reliées à Multica. Un agent ne peut pas vivre sans machine : elle vient d'abord. */
export const firstAgent = (data) => (data?.linked === 0
  ? `<div class="first-agent"><p><b>Relie d’abord une machine.</b> C’est l’ordinateur qui fera travailler tes agents. Installe-y Multica, puis lance <code>multica daemon start</code> dans son terminal.</p><button type="button" class="primary" data-first="machines" title="La machine y apparaît dès qu’elle est reliée">${icon("laptop")}<span>Voir mes machines</span></button></div>`
  : `<div class="first-agent"><p><b>Crée ton premier agent.</b> C’est lui qui fera le travail : sans agent, une demande attend sans que personne ne la prenne.</p><button type="button" class="primary" data-first="agent" data-tip="nouvelagent">${icon("user-plus")}<span>Nouvel agent</span></button></div>`);
