// Modo demonstração (DEMO=1): uma CLI `multica` simulada, com agentes fictícios
// que começam e terminam tarefas sozinhos, tarefas agendadas, pendências e uma
// reunião. Permite ver o escritório sem ter um workspace Multica.
// Só leitura: qualquer comando de escrita responde com erro.

import { createDemoTickets } from "./demo-board.mjs";
import { createDemoCatalog } from "./demo-catalog.mjs";
import { DAY, createSlide, cronOf, departures } from "./demo-dates.mjs";
import { createDemoSheet } from "./demo-ticket.mjs";

const NOW = () => Date.now();
const iso = (ms) => new Date(ms).toISOString();
const uid = (n, prefix = "d") => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const MACHINES = [
  { id: uid(1, "b"), daemon_id: "machine-studio", name: "Claude (Studio-Mac)", provider: "claude", status: "online" },
  { id: uid(2, "b"), daemon_id: "machine-serveur", name: "Codex (Serveur-Linux)", provider: "codex", status: "online" },
  { id: uid(3, "b"), daemon_id: "machine-bureau", name: "OpenCode (PC-Bureau)", provider: "opencode", status: "online" },
  { id: uid(4, "b"), daemon_id: "machine-portable", name: "Claude (Ancien-Portable)", provider: "claude", status: "offline" },
];
const ROSTER = [
  ["🦊", "Réseaux sociaux", "Prépare les publications Instagram et LinkedIn."],
  ["🐝", "Analyste publicité", "Suit chaque jour les campagnes Google et Meta."],
  ["🦁", "Rédacteur actus", "Écrit et publie les actualités du site."],
  ["🐳", "Relation adhérents", "Fait le point chaque jour sur les adhérents."],
  ["🦉", "Archiviste SharePoint", "Range les documents et les dossiers partagés."],
  ["🔥", "CRM et campagnes", "Tient à jour les contacts et les campagnes."],
  ["🌈", "Résumé des mails", "Résume la boîte mail chaque matin."],
  ["⚡", "Analyste marché", "Rassemble les chiffres du marché."],
  ["🐯", "Migration de données", "Déplace fichiers et boîtes mail entre plateformes."],
  ["🍀", "Assistant personnel", "Assiste le responsable de l’équipe."],
  ["🚀", "Guides de voyage", "Écrit les guides et les pages destinations."],
  ["🎯", "Prospection", "Trouve et qualifie des prospects chaque semaine."],
  ["🧭", "Auditeur SEO", "Contrôle le référencement du site."],
  ["📊", "Tableaux de bord", "Construit les tableaux de bord de la semaine."],
  ["🛎️", "Accueil clients", "Répond aux questions courantes des clients."],
  ["🧑‍⚖️", "Veille juridique", "Surveille les nouvelles règles et les échéances."],
  ["🎨", "Designer", "Crée les bannières et les visuels."],
  ["📰", "Revue de presse", "Rassemble chaque jour les articles de presse."],
  ["🐙", "Relecteur de code", "Relit les pull requests du dépôt principal."],
  ["🦄", "Prototypage", "Fabrique vite un prototype pour chaque idée."],
  ["🌊", "Bulletin météo", "Publie chaque jour la météo de la région."],
  ["🧪", "Testeur qualité", "Teste le site et les applications."],
  ["🐼", "Traducteur", "Traduit articles et pages en anglais et en espagnol."],
  ["🦜", "Suivi des groupes", "Résume les conversations de groupe."],
  ["🐢", "Sauvegardes", "Sauvegarde et trie les anciens fichiers."],
  ["🦋", "Lettre d’information", "Rédige la lettre de la semaine."],
  ["🐺", "Sentinelle sécurité", "Vérifie connexions, certificats et domaines."],
  ["🦩", "Événements", "Suit le calendrier et les invitations."],
];
const TASKS = [
  "Brouillon de la lettre hebdomadaire", "Carrousel Instagram : campagne d’été", "Revue du budget Google Ads", "Publier l’actu : chiffres du tourisme",
  "Supprimer les doublons du CRM", "Audit SEO de la page d’accueil", "Rapport d’occupation du mois", "Traduire le guide des destinations",
  "Réparer les liens cassés du blog", "Préparer les invitations", "Revue de presse du jour", "Relire la pull request 42",
];

/** Reuniões abertas no começo da demonstração (uma de 4 agentes e uma conversa a dois). */
export function demoMeetings() {
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString(); // avant les premiers messages de TALK
  const a = (i) => uid(100 + i, "a");
  return [
    { id: uid(900, "f"), identifier: "DEMO-200", title: "Lancement de la campagne d’été", agents: [a(0), a(1), a(16), a(25)], coordinator: a(0), createdAt: ago(36), status: "in_progress" },
    { id: uid(901, "f"), identifier: "DEMO-201", title: "SEO × Rédacteur actus", agents: [a(12), a(2)], coordinator: a(12), createdAt: ago(23), status: "in_progress" },
  ];
}

/** Ce que les participants se sont dit : [qui, il y a combien de minutes, texte]. */
const TALK = {
  [uid(900, "f")]: [
    [0, 34, "Bonjour à tous. On doit choisir le message principal de la campagne d’été et la date de lancement. Qui commence ?"],
    [1, 31, "Les annonces de l’an dernier ont mieux marché avec des prix clairs : 3,1 % de clics, contre 1,8 % pour les annonces d’ambiance."],
    [16, 27, "J’ai deux visuels prêts : une plage au lever du soleil, et une famille à vélo. Le second laisse plus de place pour un prix."],
    [25, 22, "Pour la lettre d’information, il me faut le visuel choisi avant mercredi midi."],
    [1, 17, "Je propose la famille à vélo, avec le prix en bas à droite. Je peux tester les deux titres dès lundi."],
    [0, 9, "Décision : la famille à vélo, avec le prix. Lancement le 3 juin. Designer envoie le visuel mercredi matin, Lettre d’information l’intègre le jour même, Analyste publicité lance le test lundi."],
  ],
  [uid(901, "f")]: [
    [12, 21, "Trois articles visent la même recherche, « séjour en bord de mer ». Google hésite entre les trois."],
    [2, 15, "Je peux fusionner les deux plus courts dans le guide complet et rediriger les anciennes adresses."],
    [12, 6, "Parfait. Garde le titre du guide complet : c’est lui qui reçoit déjà le plus de visites."],
  ],
};
const WORKDAYS = [1, 2, 3, 4, 5];
/** Les tâches planifiées, chacune à une heure qui va avec son nom. */
const PLANS = [
  ["Résumé des mails du matin", { h: 7, m: 30 }], ["Revue de presse du jour", { h: 8, m: 15 }], ["Lettre hebdomadaire", { h: 14, days: [4] }], ["Contrôle du budget publicité", { h: 9, days: WORKDAYS }], ["Bulletin météo", { h: 6, m: 45 }],
  ["Recherche de prospects", { h: 10, days: [2] }], ["Sauvegarde des anciens fichiers", { h: 23, m: 30 }], ["Audit SEO hebdomadaire", { h: 11, days: [1] }], ["Rapport adhérents", { h: 17, m: 30 }], ["Synchronisation du calendrier", { h: 12 }],
];
const MODELS = ["claude-sonnet-5-6", "claude-opus-5-6", "claude-haiku-5-5", "modele-rapide"];

export function createDemoCli({ start = NOW(), writable = false } = {}) {
  const agents = ROSTER.map(([emoji, name, description], i) => ({
    id: uid(100 + i, "a"),
    name,
    description,
    avatar_url: `emoji:${emoji}`,
    runtime_id: MACHINES[i % MACHINES.length].id,
    archived_at: null,
  }));
  // Quem está trabalhando muda a cada ~60 s (determinístico pelo relógio).
  const workingAt = (t) => {
    const slot = Math.floor((t - start) / 60_000);
    const set = new Set();
    for (let k = 0; k < 6; k++) {
      const ag = agents[(slot * 7 + k * 5) % agents.length];
      if (MACHINES.find((m) => m.id === ag.runtime_id)?.status === "online") set.add(ag.id); // machine éteinte : personne n'y travaille
    }
    return set;
  };
  const issues = TASKS.map((title, i) => ({
    id: uid(200 + i, "c"),
    identifier: `DEMO-${101 + i}`,
    title,
    description: `Ticket de démonstration : ${title}.`,
    status: ["done", "in_progress", "in_review", "todo", "done", "blocked", "done", "relecture", "done", "decision", "done", "done"][i],
    priority: ["none", "high", "medium", "low"][i % 4],
    assignee_type: "agent",
    assignee_id: agents[(i * 3) % agents.length].id,
    created_at: iso(start - (i + 1) * 3_600_000),
    updated_at: iso(start - i * 1_200_000),
    last_activity_at: iso(start - i * 1_200_000),
  }));
  const autopilots = PLANS.map(([title], i) => ({
    id: uid(300 + i, "e"),
    title,
    assignee_type: "agent",
    assignee_id: agents[(i * 4 + 6) % agents.length].id,
    status: i === 9 ? "paused" : "active",
    execution_mode: "create_issue",
  }));
  const nextRun = (i) => iso(departures(PLANS[i][1], NOW())[0]);
  const runId = (agentId, four) => `e${agentId.slice(1, 24)}${four}${agentId.slice(-8)}`;
  /** Minuit à Paris, le jour où l'on est. */
  const midnight = () => {
    const [h, m, s] = new Date(NOW()).toLocaleTimeString("en-GB", { timeZone: "Europe/Paris" }).split(":").map(Number);
    return NOW() - ((h * 60 + m) * 60 + s) * 1000;
  };
  /** Les 4 dernières exécutions, puis celles de la veille, réparties de 7 h à 21 h. */
  const runsOf = (agentId, n = 10) =>
    Array.from({ length: n }, (_, k) => {
      const nth = parseInt(agentId.slice(-3), 10) % 100, day = k > 3;
      const t = day ? midnight() - 86_400_000 + (7 * 60 + (((9 - k) * 137 + nth * 53) % 840)) * 60_000 : NOW() - (k + 1) * 2_700_000 - (parseInt(agentId.slice(-3), 10) % 7) * 600_000;
      const issue = issues[(parseInt(agentId.slice(-3), 10) + k) % issues.length];
      return {
        id: runId(agentId, String(k).padStart(4, "0")),
        agent_id: agentId,
        kind: k === 2 ? "chat" : "direct",
        status: k === 1 && agentId.endsWith("5") ? "failed" : "completed",
        error: k === 1 && agentId.endsWith("5") ? "Démo : l’outil n’a pas répondu à temps." : null,
        created_at: iso(t),
        dispatched_at: iso(t + 2_000),
        started_at: iso(t + 2_000),
        completed_at: iso(t + (day ? 12 + ((nth * 7 + k * 11) % 45) : 4 + k) * 60_000),
        issue_id: k === 2 ? null : issue.id,
        attribution: { initiator: { name: "Camille" } },
      };
    });

  /** Exécutions d'un ticket, avec leur consommation : aujourd'hui et les jours d'avant. */
  const usageRuns = (id) => {
    const i = Math.max(0, issues.findIndex((x) => x.id === id));
    return agents.filter((_, k) => (k + i) % 4 === 0).flatMap((ag, k) => [0, 1, 3 + k, 9].map((days, n) => {
      const t = NOW() - days * 86_400_000 - (n * 37 + k * 11 + i) * 60_000, size = 1 + ((i * 7 + k * 5 + n * 3) % 9);
      return {
        id: uid(5000 + i * 100 + k * 10 + n, "9"), agent_id: ag.id, issue_id: id, kind: "direct", status: "completed", created_at: iso(t - 240_000), started_at: iso(t - 230_000), completed_at: iso(t),
        usage: k === 6 && n === 1 ? [] : [{ model: MODELS[(k + i) % 4], provider: "demo", input_tokens: size * 2100, output_tokens: size * 1900, cache_read_tokens: size * 96_000, cache_write_tokens: size * 9000 }],
      };
    }));
  };

  const catalog = createDemoCatalog({ agents, issues }); // les données de la vue « Multica »
  const HOOKED = 1; // cette tâche part aussi sur un appel extérieur, et porte un projet et un membre prévenu
  Object.assign(autopilots[8], { assignee_type: "squad", assignee_id: catalog(["squad", "list"])[0].id }); // Multica le permet
  const tickets = createDemoTickets({ agents, base: issues, catalog, start }); // ceux du tableau Kanban
  const clock = createSlide(start, () => [issues, tickets.all, sheet.threads, catalog.data]);
  // Un agent au travail l'est sur un ticket en cours, jamais sur un ticket terminé. « Refaire la page d'accueil » a déjà le sien (demo-ticket.mjs).
  const underway = tickets.all.filter((i) => i.status === "in_progress" && !tickets.all.some((x) => x.parent_issue_id === i.id)), workOf = (agentId, more = 0) => underway[(parseInt(agentId.slice(-3), 10) + more) % underway.length];
  const sheet = createDemoSheet({ agents, tickets, catalog, base: issues, workingAt, workOf, runId, clock, writable }); // leur fiche : discussions, images, étapes
  const meetings = demoMeetings().map(({ agents: _, coordinator, createdAt, ...m }) => ({ ...m, description: "Réunion de démonstration.", priority: "none", assignee_type: "agent", assignee_id: coordinator, created_at: createdAt, updated_at: createdAt }));

  return Object.assign(async function multica(args) {
    const [a, b, c] = args;
    clock.roll();
    if (a === "version") return { version: "0.17.4" };
    if (a === "issue" && b === "comment" && c === "list" && TALK[args[3]]) {
      return TALK[args[3]].map(([who, min, content], k) => ({ id: `t${k}`, type: "comment", author_type: "agent", author_id: agents[who].id, content, created_at: iso(NOW() - min * 60_000) }));
    }
    if (a === "issue" && b === "search" && args.includes("--")) {
      // Les tickets du tableau aussi, après ceux que le reste de la démonstration connaît.
      const { issues: first } = catalog(args), known = new Set(first.map((i) => i.id));
      return { issues: [...first, ...tickets.named(String(args.at(-1)).toLowerCase()).filter((i) => !known.has(i.id))] };
    }
    const answer = tickets.answer(args) ?? (await sheet(args)) ?? catalog(args);
    if (answer !== undefined) return answer;
    const working = workingAt(NOW());
    if (a === "agent" && b === "list") {
      return agents.map((ag) => ({ ...ag, status: working.has(ag.id) ? "working" : "idle" }));
    }
    if (a === "runtime" && b === "list") return MACHINES;
    if (a === "agent" && b === "tasks") {
      const list = runsOf(c);
      if (working.has(c)) {
        const issue = workOf(c);
        list.unshift({ id: runId(c, "aaaa"), agent_id: c, kind: "direct", status: "running", created_at: iso(NOW() - 90_000), dispatched_at: iso(NOW() - 88_000), issue_id: issue.id });
        // Alguns agentes atendem vários chats e tarefas ao mesmo tempo (e um fica na fila).
        if (parseInt(c.slice(-3), 10) % 3 === 0) {
          list.unshift(
            { id: runId(c, "bbbb"), agent_id: c, kind: "chat", status: "running", created_at: iso(NOW() - 60_000), attribution: { initiator: { name: "Alice" } } },
            { id: runId(c, "cccc"), agent_id: c, kind: "chat", status: "running", created_at: iso(NOW() - 30_000), attribution: { initiator: { name: "Hugo" } } },
            { id: runId(c, "dddd"), agent_id: c, kind: "direct", status: "queued", created_at: iso(NOW() - 10_000), issue_id: workOf(c, 3).id },
          );
        }
      }
      return list;
    }
    if (a === "issue" && b === "list") {
      const wanted = args.includes("--status") ? args[args.indexOf("--status") + 1].split(",") : null;
      return { issues: wanted ? tickets.all.filter((i) => wanted.includes(i.status)) : issues, has_more: false };
    }
    if (a === "issue" && b === "get") {
      const met = meetings.find((m) => m.id === c || m.identifier === c);
      if (met) return met;
      throw Object.assign(new Error("Introuvable dans la démonstration."), { status: 404, stderr: "" });
    }
    if (a === "issue" && b === "comment" && c === "list") return [{ id: "c1", type: "comment", author_type: "member", content: "Commentaire de démonstration : commence par le résumé.", created_at: iso(clock.start - 600_000) }];
    if (a === "issue" && b === "runs") return usageRuns(c);
    if (a === "issue" && b === "timeline") return [{ type: "activity", action: "created", actor_name: "Camille", created_at: iso(clock.start - 3_600_000) }];
    if (a === "issue" && b === "usage") return { task_count: 2, total_input_tokens: 12000, total_output_tokens: 900, total_cache_read_tokens: 40000 };
    if (a === "issue" && b === "search") return { issues: issues.filter((i) => i.title.toLowerCase().includes(String(c).toLowerCase())) };
    if (a === "issue" && b === "run-messages") {
      return [
        { type: "text", seq: 1, created_at: iso(NOW() - 60_000), content: "Je lis le ticket et je prépare le travail." },
        { type: "tool_use", seq: 2, created_at: iso(NOW() - 50_000), tool: "Bash", input: { command: "ls reports/" } },
        { type: "tool_result", seq: 3, created_at: iso(NOW() - 49_000), output: "weekly.csv  monthly.csv" },
        { type: "text", seq: 4, created_at: iso(NOW() - 30_000), content: "Terminé : rapport mis à jour et résumé publié." },
      ];
    }
    if (a === "autopilot" && b === "list") {
      return { autopilots: autopilots.map((p, i) => ({ ...p, next_run_at: p.status === "active" ? nextRun(i) : null, last_run_at: iso(departures(PLANS[i][1], NOW(), 1, -1)[0]) })) };
    }
    if (a === "autopilot" && b === "get") {
      const p = autopilots.find((x) => x.id === c);
      return { autopilot: { ...p, description: `Prépare « ${p?.title} » et publie le résultat dans le ticket.`, issue_title_template: p?.title, ...(p === autopilots[HOOKED] ? { project_id: catalog(["project", "list"])[1].id, subscribers: [{ user_id: catalog(["workspace", "member", "list"])[1].user_id }] } : {}) } };
    }
    if (a === "autopilot" && b === "trigger-list") {
      const i = autopilots.findIndex((p) => p.id === c);
      return { triggers: [{ id: "00000000-0000-4000-8000-00000000d001", kind: "schedule", enabled: true, cron_expression: cronOf(PLANS[i][1]), timezone: "Europe/Paris", next_run_at: nextRun(i) }, ...(i === HOOKED ? [{ id: "00000000-0000-4000-8000-00000000d002", kind: "webhook", label: "Nouvel article", enabled: true, event_filters: [{ event: "article", actions: ["publié"] }], last_fired_at: iso(NOW() - 95 * 60_000) }] : [])] };
    }
    if (a === "autopilot" && b === "deliveries") {
      const list = c === autopilots[HOOKED].id ? [[95, "dispatched"], [1500, "ignored"]] : [];
      return { deliveries: list.map(([min, status], k) => ({ id: uid(900 + k, "d"), event: "article", status, received_at: iso(NOW() - min * 60_000) })), total: list.length };
    }
    if (a === "autopilot" && b === "runs") {
      const i = autopilots.findIndex((p) => p.id === c);
      return {
        runs: departures(PLANS[i][1], NOW(), 4, -1).map((at, k) => ({
          id: `${c.slice(0, 24)}${String(Math.floor(at / DAY)).padStart(6, "0")}${c.slice(-6)}`,
          status: k === 0 && i === 2 ? "failed" : "completed",
          failure_reason: k === 0 && i === 2 ? "Démo : boîte mail pleine." : null,
          source: k === 3 ? "manual" : "schedule",
          triggered_at: iso(at),
          completed_at: iso(Math.min(NOW(), at + 300_000)),
          issue_id: issues[(i + k) % issues.length].id,
        })),
      };
    }
    throw Object.assign(new Error("Mode démonstration : les actions qui modifient des données sont désactivées."), { status: 403, stderr: "" });
  }, { decide: sheet.decide });
}

/** Réussites de démonstration, agent par agent : de quoi voir chaque souvenir sur les bureaux. */
export const demoFeats = () => Object.fromEntries(ROSTER.map((_, i) => [uid(100 + i, "a"), [312, 64, 7, 148, 28, 260, 11, 3, 91, 52, 407, 18][i % 12]]));

/** Jardin de démonstration : ce mois-ci jusqu'à aujourd'hui (AAAA-MM-JJ), et les deux mois d'avant. */
export function demoGarden(today) {
  const months = {};
  for (let back = 0; back < 3; back++) {
    const first = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 1)), m = first.toISOString().slice(0, 7), days = (months[m] = {});
    const end = back ? new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate() : Number(today.slice(8)) - 1;
    for (let d = 1; d <= end; d++) {
      const dow = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), d)).getUTCDay(), wave = (Math.sin(d * 12.9898 + back * 7.3) * 43758.5453) % 1;
      const n = Math.round((dow === 0 ? 6 : dow === 6 ? 24 : 70) * (0.45 + Math.abs(wave) * 1.5) * (back ? 0.7 : 1)) + (d % 11 === 7 ? 260 : 0);
      if (n) days[d] = n;
    }
  }
  return months;
}
