// Avant de changer un statut hors du tableau et de la fiche d'un ticket : dire quels agents se mettront au
// travail, avec la règle du tableau Kanban (board-data.js), et laisser le choix de ne pas les lancer.
import { api } from "./agent-panel.js";
import { contextOf, effectOf, nameOf } from "./board-data.js";
import { ended } from "./mentions.js";
import { ask } from "./pick.js";
import { statusLabel } from "./statuses.js";

/**
 * Les départs que ce statut provoque : { to } par ticket, to = « agent:… », ou null quand on ne sait pas qui.
 * Un ticket : { status, owner, by, project } ; project absent (et non null) = projet inconnu, on prévient dans le doute.
 */
export function startersOf(ctx, tickets, status) {
  const relay = [...ctx.workflows.values()].some((w) => w.steps.some((s) => s.key === status && s.to));
  return tickets.map((t) => effectOf(ctx, t, { status }) ?? (t.project === undefined && t.status !== status && relay ? { to: null, run: true } : null)).filter((e) => e?.run);
}

/** La question à poser : { text, hint, starts }. starts = null : les réglages de Multica n'ont pas pu être lus. */
export function questionFor({ tickets, status, starts, name = () => "" }) {
  const many = tickets.length > 1, what = many ? `${tickets.length} tickets` : tickets[0].identifier, move = `Passer ${what} à « ${statusLabel(status)} »`;
  if (!starts) return { text: `${move} ?`, hint: "Un agent peut se mettre au travail : les réglages de Multica n’ont pas pu être lus.", starts: true };
  if (!starts.length) return { text: `${move} ?`, hint: "", starts: false };
  const names = [...new Set(starts.map((s) => s.to && name(s.to)).filter(Boolean))], sure = starts.every((s) => s.to);
  const some = `${names.slice(0, 4).join(", ")}${names.length > 4 ? ` et ${names.length - 4} autres` : ""}`;
  if (!many) return { text: sure ? `${some} va se mettre au travail` : "Un agent peut se mettre au travail", hint: `${move} lance son travail.`, starts: true };
  return { text: `${starts.length > 1 ? `${starts.length} tickets vont` : "1 ticket va"} mettre un agent au travail`, hint: `${move}${some ? ` lance ${some}` : ""}.`, starts: true };
}

let kept = null; // statuts, flux et projets, gardés une minute
function meta() {
  if (kept && Date.now() - kept.at < 60_000) return kept.read;
  const read = api("/api/board/meta").then((r) => r.meta);
  read.catch(() => (kept = null));
  return (kept = { at: Date.now(), read }).read;
}

/** Pose la question près du bouton. Rend { noStart }, ou null si on renonce. */
export async function confirmStatus(anchor, { tickets, status, agents = [] }) {
  let starts = [], ctx = null;
  if (!ended(status)) {
    ctx = await meta().then((m) => contextOf(m, { agents }), () => null);
    starts = ctx && startersOf(ctx, tickets, status);
  }
  const q = questionFor({ tickets, status, starts, name: (to) => nameOf(ctx, to) });
  return new Promise((done) => ask(anchor, {
    ...q, onClose: () => queueMicrotask(() => done(null)), // un choix répond juste après la fermeture : il passe avant
    choices: q.starts
      ? [{ label: "Changer sans lancer", run: () => done({ noStart: true }) }, { label: "Changer et lancer", tone: "primary", run: () => done({ noStart: false }) }]
      : [{ label: "Changer le statut", tone: "primary", run: () => done({ noStart: true }) }], // rien à lancer : on le dit aussi à Multica
  }));
}
