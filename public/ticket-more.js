// Les gestes de la fiche d'un ticket qui étaient rangés trop loin : les actions rapides, réveiller
// un agent plus tard, et les réglages plus rares. Chacun est une petite liste, avec une explication par ligne.
import { icon } from "./icons.js";
import { wakes } from "./mentions.js";
import { ask, pick } from "./pick.js";
import { choices } from "./choices.js";
import { act } from "./ticket-edit.js";
import { tomorrowAt } from "./when.js";

const KEEP = 5 * 60_000; // la liste change rarement : une lecture toutes les cinq minutes au plus
let quick = null, readAt = 0;
/** Les actions rapides, les plus utilisées d'abord. Une liste illisible laisse simplement la fiche sans boutons, et se relit au prochain besoin. */
export async function quickActions({ fresh = false } = {}) {
  if (!fresh && quick && Date.now() - readAt < KEEP) return quick;
  readAt = Date.now();
  return (quick = await choices("quick", { fresh }).catch(() => quick));
}
export const quickKnown = () => quick;

export function createMore({ get, nameOf, toast, onForm, onFull, onRan, once }) {
  const here = () => get()?.issue;
  /** Qui se mettra au travail : le destinataire de l'action, sinon la même règle que pour un message. */
  const starts = (q) => (q.target ? { ...q.target, name: q.who } : wakes({ owner: here().who }).map((w) => ({ ...w, name: nameOf(w) }))[0] ?? null);

  function run(anchor, q) {
    const who = starts(q), i = here();
    ask(anchor, {
      text: who ? `${who.name} va se mettre au travail` : `Ajouter « ${q.label} » à ${i.identifier} ?`,
      hint: `La discussion reçoit cette demande : « ${q.says} »`,
      choices: [{ label: who ? "Lancer" : "Ajouter", tone: "primary", run: () => once(async () => {
        await act("quick-run", { id: q.value, issue: i.id });
        onRan(i);
      }, who ? `« ${q.label} » : c’est lancé.` : `Action « ${q.label} » ajoutée à la discussion : aucun agent ne se met au travail.`) }],
    });
  }
  const create = () => onForm({ action: "quick-create" }, () => quickActions({ fresh: true }).then(() => onRan(here())));
  async function all(anchor) {
    const list = quick ?? (await quickActions());
    if (!here()) return;
    if (!list) return toast("Les actions rapides n’ont pas pu être lues. Réessaie dans un instant.", false);
    if (!list.length) return create();
    pick(anchor, { title: "Actions rapides", options: [
      ...list.map((q) => ({ value: q.value, label: q.label, hint: starts(q)?.name ?? "", html: icon("zap"), run: () => run(anchor, q) })),
      { value: "+", label: "Nouvelle action rapide…", html: icon("plus"), run: create },
    ], onPick: (o) => o.run() });
  }

  function wake(anchor) {
    const { issue: i, runs } = get(), agent = i.who?.type === "agent" ? i.who.id : runs[0]?.agentId;
    const form = (action, more = {}, label) => () => onForm({ action, ...(label ? { label } : {}), with: { id: i.id, ...(agent ? { agent } : {}), ...more } }, () => {});
    pick(anchor, { title: "Réveiller l’agent", options: [
      { label: "Dans une heure", html: icon("clock"), run: form("wakeup-once", { after: "1 h" }) },
      { label: "Demain à 9 h", html: icon("sunrise"), run: () => form("wakeup-new", { kind: "at", at: tomorrowAt(9) }, "À une date précise")() },
      { label: "À une autre date…", html: icon("calendar-days"), run: form("wakeup-new", { kind: "at" }, "À une date précise") },
      { label: "Régulièrement…", hint: "S’arrête seul", html: icon("repeat-2"), run: form("wakeup-every", { every: "1 jour", expires: "7 jours" }) },
      { label: "Quand les sous-tickets sont finis", html: icon("list"), run: form("wakeup-new", { kind: "until", condition: "children" }, "Quand une condition est remplie") },
      { label: "Quand la pull request avance", html: icon("git-pull-request"), run: form("wakeup-new", { kind: "until", condition: "pr" }, "Quand une condition est remplie") },
      { label: "Voir les réveils prévus", html: icon("eye"), run: () => onFull(i.id, "reveils") },
    ].map((o, k) => ({ value: k, ...o })), search: false, onPick: (o) => o.run() });
  }

  function more(anchor) {
    const i = here(), go = (tab) => () => onFull(i.id, tab), form = (action) => () => onForm({ action, with: { id: i.id } }, () => onRan(i));
    pick(anchor, { title: "Plus d’actions", options: [
      { label: "Marquer comme doublon…", note: "Le relie à un autre ticket qui dit la même chose.", html: icon("copy"), run: form("issue-duplicate") },
      { label: "Attendre un autre ticket…", note: "L’agent ne démarre qu’une fois l’autre terminé.", html: icon("hourglass"), run: form("issue-block") },
      { label: "Abonnés", note: "Qui est prévenu quand ce ticket change.", html: icon("users"), run: go("abonnes") },
      { label: "Questions des agents", note: "Ce qu’ils ont demandé, et les réponses.", html: icon("message-circle"), run: go("questions") },
      { label: "Jetons utilisés", note: "Ce que ce ticket a consommé.", html: icon("chart-column"), run: go("tokens") },
      { label: "Données techniques", note: "Propriétés, et données ajoutées par des scripts.", html: icon("sliders-horizontal"), run: go("proprietes") },
      { label: "Toutes les actions", note: "La page complète, avec la suppression.", html: icon("clipboard-list"), run: go(null) },
    ].map((o, k) => ({ value: k, ...o })), search: false, onPick: (o) => o.run() });
  }
  return { run, all, wake, more };
}
