// Des points de départ : ils remplissent un formulaire, que l'on relit et change avant d'enregistrer.
// Rien n'est créé tout seul. Chargé seulement quand un de ces formulaires s'ouvre.

/** Tâches planifiées. `cron` se lit à l'heure du bureau. */
export const SCHEDULES = [
  {
    id: "presse", label: "Revue de presse", icon: "file-text", cron: "0 9 * * *", ticket: "Revue de presse du {{date}}",
    text: `Prépare la revue de presse du jour.

1. Cherche sur le web les nouvelles publiées aujourd’hui sur ces sujets : [écris tes sujets ici].
2. Garde seulement ce qui nous concerne, cinq nouvelles au plus.
3. Pour chacune : le titre, la source avec son lien, et deux phrases sur ce qu’il faut retenir.
4. S’il n’y a rien d’important, dis-le en une phrase.`,
  },
  {
    id: "bilan", label: "Bilan de la semaine", icon: "chart-column", cron: "0 17 * * 5", ticket: "Bilan de la semaine, {{date}}",
    text: `Écris le bilan des sept derniers jours à partir des tickets de cet espace de travail.

1. Terminé : les tickets finis, une ligne chacun.
2. En cours : qui travaille sur quoi.
3. Bloqué : ce qui attend, et de qui on attend une réponse.
4. En chiffres : tickets ouverts, tickets finis.

Reste court. Ne change aucun ticket.`,
  },
  {
    id: "tri", label: "Tri des bugs", icon: "circle-alert", cron: "0 9 * * 1-5", ticket: "Tri des bugs du {{date}}",
    text: `Trie les tickets « En réserve » (backlog) qui n’ont pas encore de priorité.

1. Lis la description et les fichiers joints de chacun.
2. Estime la gravité : combien de personnes sont gênées, et à quel point.
3. Règle la priorité du ticket et explique ton choix en une phrase, en commentaire.
4. Termine par la liste des tickets triés, le plus urgent en premier.

Ne corrige rien et ne ferme aucun ticket.`,
  },
  {
    id: "relectures", label: "Relectures en attente", icon: "git-pull-request", cron: "0 10 * * 1-5", ticket: "Relectures en attente, {{date}}",
    text: `Cherche les pull requests ouvertes depuis plus de 24 heures que personne n’a relues.

Pour chacune : son lien, son auteur, depuis quand elle attend, et ce qu’elle change en une phrase. Commence par la plus ancienne.

Ne relis, n’approuve et ne fusionne rien.`,
  },
  {
    id: "dependances", label: "Contrôle des dépendances", icon: "wrench", cron: "0 8 * * 1", ticket: "Contrôle des dépendances, {{date}}",
    text: `Contrôle les dépendances du projet.

1. Lance l’outil d’audit qui convient au projet.
2. Liste les failles connues : paquet, gravité, version qui corrige.
3. Signale les paquets en retard de plus de deux versions majeures.
4. Termine par ce qu’il faut mettre à jour en premier.

Ne modifie pas le code.`,
  },
  {
    id: "doc", label: "Documentation à jour", icon: "book-open", cron: "0 14 * * 1", ticket: "Documentation à revoir, {{date}}",
    text: `Vérifie que la documentation suit le code.

1. Regarde les changements fusionnés depuis sept jours.
2. Pour chaque changement important, cherche si la documentation en parle.
3. Liste ce qui manque : le fichier à compléter et le texte que tu proposes.

Ne modifie rien : propose seulement.`,
  },
];

/** Actions rapides. */
export const QUICK = [
  { id: "relire", label: "Relire", icon: "eye", about: "Ce qui manque avant de terminer.", text: "Relis ce ticket et le travail déjà fait. Liste ce qui manque ou ce qui est faux, le plus important d’abord. Ne change rien." },
  { id: "resumer", label: "Résumer", icon: "file-text", about: "Où en est le ticket, en cinq lignes.", text: "Résume ce ticket en cinq lignes, sans jargon : ce qui est demandé, ce qui est fait, ce qui reste, et ce qui attend une réponse." },
  { id: "decouper", label: "Découper", icon: "list", about: "Une grande demande en petites étapes.", text: "Propose un découpage de ce ticket en étapes courtes, dans l’ordre. Pour chacune : un titre et le résultat attendu. Attends mon accord avant de créer des sous-tickets." },
  { id: "traduire", label: "Traduire", icon: "type", about: "Le dernier message, en anglais.", text: "Traduis en anglais le dernier message de ce ticket. Garde le ton, les noms et les liens." },
];

/** Flux de travail : les étapes entre « À faire » et « Terminé ». `key` : un statut de Multica ; `name` : un statut à trouver ou à créer. */
export const FLOWS = [
  { id: "livraison", label: "Livraison", icon: "git-branch", about: "Développer, relire, puis vérifier avant la fin.", steps: [{ key: "in_progress" }, { key: "in_review" }, { name: "QA", category: "started" }] },
  { id: "contenu", label: "Contenu", icon: "pencil", about: "Rédiger, relire et planifier.", steps: [{ name: "Rédaction", category: "started" }, { name: "Relecture", category: "started" }, { name: "Planifié", category: "started" }] },
  { id: "relation", label: "Relation client", icon: "messages-square", about: "Trier, répondre, attendre le retour.", steps: [{ name: "Tri", category: "unstarted" }, { name: "Réponse en cours", category: "started" }, { name: "En attente du retour", category: "started" }] },
];

export const plain = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
/** Les étapes d'un flux avec les statuts de cet espace de travail, et ceux qu'il faudrait d'abord créer. */
export function stepsOf(flow, statuses) {
  const missing = [], keys = [];
  for (const s of flow.steps) {
    const hit = s.key ? statuses.find((x) => x.value === s.key) : statuses.find((x) => plain(x.label) === plain(s.name));
    if (hit) keys.push(hit.value);
    else if (s.name) missing.push(s);
  }
  return { missing, steps: [...new Set(["todo", ...keys, "done"])].map((status_key) => ({ status_key })) };
}

/** Les modèles d'un formulaire, en boutons. */
export const chipsHtml = (list, icon, esc) => `<div class="tpl" role="group" aria-label="Modèles" data-tip="modeles"><span>Partir d’un modèle</span>${list.map((m) => `<button type="button" data-tpl="${m.id}" aria-pressed="false">${icon(m.icon)}<span>${esc(m.label)}</span></button>`).join("")}</div>`;

/**
 * Branche les boutons sur un formulaire. fill(modèle) rend les champs { nom: texte }. Un champ que la
 * personne a écrit elle-même n'est jamais remplacé ; les autres passent d'un modèle à l'autre.
 */
export function bindChips(form, list, fill) {
  const ours = new Map(); // champ → texte posé par un modèle
  form.querySelector(".tpl")?.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tpl]");
    if (!b) return;
    const m = list.find((x) => x.id === b.dataset.tpl);
    for (const x of form.querySelectorAll("[data-tpl]")) x.setAttribute("aria-pressed", String(x === b));
    for (const [name, text] of Object.entries(fill(m) ?? {})) {
      const f = form.elements[name];
      if (!f || (f.value.trim() && f.value !== ours.get(name))) continue;
      ours.set(name, (f.value = text));
      f.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
}
