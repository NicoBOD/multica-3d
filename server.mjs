// Escritório de Agentes — servidor local.
// Lê o workspace Multica pela CLI (`multica ... --output json`) a cada
// POLL_SECONDS e serve um snapshot sanitizado em /api/office, mais o
// frontend estático de ./public. Sem dependências: só Node 20+.
//
// Sem login, só expõe nome, avatar, descrição, status, máquina e a issue
// atual de cada agente. Histórico e ações ficam em actions.mjs, atrás de
// login. Instruções, env, MCP e skills nunca saem do servidor.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createActions } from "./actions.mjs";
import { createBoard } from "./board.mjs";
import { createCli } from "./cli.mjs";
import { createMeetings } from "./meetings.mjs";
import { createHistory } from "./history.mjs";
import { createFind } from "./find.mjs";
import { createManage } from "./manage.mjs";
import { createFiles } from "./files.mjs";
import { createTicket } from "./ticket.mjs";
import { createDemoCli, demoFeats, demoGarden, demoMeetings } from "./demo.mjs";
import { createToday } from "./today.mjs";
import { advance } from "./context.mjs";
import { MIN_PASSWORD, createLogin, hashPassword } from "./login.mjs";
import { mask } from "./mask.mjs";
import { ALLOWED_HOSTS, IDLE_EXIT_MINUTES, PRAYER, TIMEZONE, guardedHosts, hostAllowed, isLoopback, relayed } from "./config.mjs";
import { createStatuses } from "./statuses.mjs";
import { DOCS, desktopNotify, readOpenRead, readProfile, readRelease, readSeconds, readYes, rhythmOf } from "./config.mjs";
import { createAside } from "./aside.mjs";
import { createTodo, readWaiting } from "./todo.mjs";
import { createNotifier, notifyIcon } from "./notify.mjs";
import { createUsage } from "./usage.mjs";
import { createGarden } from "./garden.mjs";
import { createCatNames } from "./cat-names.mjs";
import { createFeats } from "./feats.mjs";
import { loadPrices } from "./prices.mjs";
import { createWeather } from "./weather.mjs";
import { createReminder } from "./reminder.mjs";
import { GOODBYE, PHONE_APP, manifest } from "./phone.mjs";
import { createPush } from "./push.mjs";
import { createTranslation } from "./verses.mjs";
import { addPlace } from "./public/prayer.js";
import { createPresence, plan, within } from "./rhythm.mjs";
import { readJson, writeJson, written } from "./store.mjs";
import { createHealth, readVersion } from "./health.mjs";
import { GUIDE, guideUrl } from "./public/guide.js";
import { SAFE_HEADERS, TYPES, createStatic, openStream, pageHeaders, rebrand, sendJson } from "./static.mjs";
import { exposed, openLink } from "./multica-api.mjs";
import { createDirect, createRelay } from "./direct.mjs";
import { createAnswers } from "./answers.mjs";
import { createChats } from "./chats.mjs";
import { createDemoChats } from "./demo-chats.mjs";
import { createNotes } from "./store.mjs";

// `node server.mjs --hash-password 'senha'` imprime o valor de ADMIN_PASSWORD_HASH.
if (process.argv[2] === "--hash-password") {
  const password = process.argv[3] ?? "";
  if (password.length < MIN_PASSWORD) {
    console.error(`Il faut un mot de passe d’au moins ${MIN_PASSWORD} caractères, entre apostrophes : npm run hash -- 'ton mot de passe'`);
    process.exit(1);
  }
  console.log(hashPassword(password));
  process.exit(0);
}

const PORT = Number(process.env.PORT || 3050);
if (!(Number.isInteger(PORT) && PORT >= 0 && PORT < 65_536)) {
  console.error(`PORT « ${process.env.PORT} » refusé : écris un nombre entre 1 et 65535, par exemple 3050.`);
  process.exit(1);
}
const HOST = process.env.HOST?.trim() || "127.0.0.1"; // vide, Node écouterait sur tout le réseau
// Ordinateur de quelqu'un ou serveur sans écran : les valeurs par défaut s'adaptent (voir config.mjs).
const PROFILE = readProfile(process.env);
const RELEASE = await readRelease();
// Leitura leve (só `agent list`) para o status mudar em segundos, não em meio minuto.
const { poll: POLL_SECONDS, fast: FAST_SECONDS } = rhythmOf(process.env, PROFILE);
// Sans personne devant l'écran : une seule lecture légère par minute.
const REST_SECONDS = readSeconds(process.env.REST_SECONDS, "REST_SECONDS", 60);
const MULTICA = process.env.MULTICA_BIN ?? "multica";
// DEMO=1: agentes fictícios de uma CLI simulada (para conhecer o painel sem um workspace Multica).
const DEMO = readYes(process.env.DEMO, "DEMO"), DEMO_WRITE = DEMO && readYes(process.env.DEMO_WRITE, "DEMO_WRITE");
if (DEMO) process.env.DEMO = "1"; // relu par catalog.mjs
const demoCli = DEMO ? createDemoCli({ writable: DEMO_WRITE }) : null;
const PUBLIC_DIR = fileURLToPath(new URL("./public/", import.meta.url));
// Marca configurável: cada instalação define nome e logo (BRAND_NAME, BRAND_LOGO).
const BRAND_NAME = process.env.BRAND_NAME ?? "";
const BRAND_LOGO = process.env.BRAND_LOGO ?? "";
function brand(body, file) {
  if (file.endsWith("locale.js")) return Buffer.from(body.toString("utf8").replace('"Europe/Paris"', () => JSON.stringify(TIMEZONE)).replace("PRAYER = null", () => `PRAYER = ${JSON.stringify(PRAYER)}`), "utf8");
  if (!BRAND_NAME && !BRAND_LOGO && DOCS === GUIDE) return body;
  if (file.endsWith(".webmanifest")) return Buffer.from(manifest(body.toString("utf8"), { name: BRAND_NAME, logo: BRAND_LOGO }), "utf8");
  return /\.(html|js)$/.test(file) ? Buffer.from(rebrand(body.toString("utf8"), file, { name: BRAND_NAME, logo: BRAND_LOGO, docs: DOCS }), "utf8") : body;
}
const page = (html) => pageHeaders(html, { logo: BRAND_LOGO });
const LOGIN_PAGE = fileURLToPath(new URL("./login.html", import.meta.url));
const ROBOTS = "noindex, nofollow, noarchive, nosnippet, noimageindex";
// La démonstration a ses propres fichiers : elle ne touche jamais à ceux du vrai bureau.
const dataFile = (name, env, demo = DEMO) => process.env[env] ?? fileURLToPath(new URL(`./data/${demo ? "demo-" : ""}${name}`, import.meta.url));
const LOOK_FILE = dataFile("looks.json", "LOOK_FILE");
// Visual (uniforme, pele, cabelo) por agente, escolhido no painel.
const looks = {
  map: {}, // cada instalação guarda o seu em data/looks.json
  async load() {
    this.map = (await readJson(LOOK_FILE)) ?? {};
  },
  get(id) {
    return this.map[id] ?? null;
  },
  async set(id, look) {
    if (look && !nameOf(id)) throw Object.assign(new Error("Cet agent n’est pas dans le bureau."), { status: 404 });
    if (look) this.map[id] = look;
    else delete this.map[id];
    await writeJson(LOOK_FILE, this.map);
  },
};
const MEETING_FILE = dataFile("meetings.json", "MEETING_FILE");
const ACK_FILE = dataFile("acks.json", "ACK_FILE");

// Falhas "arquivadas" pelo painel. O Multica não tem como arquivar uma run,
// então o painel guarda quais falhas já foram vistas/tratadas.
const acks = {
  ids: new Map(), // id da run → { at }
  async load() {
    this.ids = new Map(Object.entries((await readJson(ACK_FILE))?.runs ?? {}));
  },
  has(id) {
    return this.ids.has(id);
  },
  /** Une exécution, ou plusieurs d'un coup. */
  async set(id, on) {
    for (const x of [id].flat()) on ? this.ids.set(x, { at: new Date().toISOString() }) : this.ids.delete(x);
    while (DEMO && this.ids.size > 200) this.ids.delete(this.ids.keys().next().value); // une démonstration en ligne accepte tout le monde
    await writeJson(ACK_FILE, { runs: Object.fromEntries(this.ids) });
  },
};

// Le jeton personnel, en option : lu ici puis retiré, aucun programme lancé par le bureau n'en hérite.
const linkEnv = { MULTICA_URL: process.env.MULTICA_URL, MULTICA_TOKEN: process.env.MULTICA_TOKEN, MULTICA_WORKSPACE_ID: process.env.MULTICA_WORKSPACE_ID };
delete process.env.MULTICA_TOKEN;
/** Roda a CLI. Na demonstração, responde com dados fictícios. */
const multica = DEMO ? (args) => demoCli(args) : createCli({ bin: MULTICA, workspace: process.env.MULTICA_WORKSPACE_ID, token: linkEnv.MULTICA_TOKEN?.trim() });
const quiet = multica.background ?? multica; // les lectures du bureau lui-même : elles laissent passer ce que demande une personne

// Ce que l'on garde de Multica vaut jusqu'à la prochaine écriture. Une lecture partie avant elle ne la montre pas :
// `writes` dit qu'il faut en refaire une, `cleared` qu'une valeur lue avant l'oubli ne doit pas être gardée.
let writes = 0, cleared = 0;
/** L'heure à noter sur une valeur lue depuis `from` : 0, donc à relire, si le cache a été vidé pendant la lecture. */
const stamp = (from) => (from === cleared ? Date.now() : 0);
/** Oublie ce qu'un changement a pu toucher : kind = premier mot de la commande ou de l'événement (« run » : une exécution seulement), id = la tâche planifiée. La valeur reste, en secours. */
function forget(kind = null, id = null) {
  const all = kind === null, stale = (cache) => (id ? [cache.get(id)] : [...cache.values()]).forEach((hit) => hit && (hit.at = 0));
  cleared++;
  if (all || kind === "autopilot") stale(triggerCache), stale(lastRunCache);
  if (kind === "run") for (const [k, hit] of lastRunCache) if (id ? k === id : hit.last && !RUN_OVER.has(hit.last.status)) hit.at = 0; // sans numéro : celles qui étaient en route
  if (all || kind === "squad") squadCache.at = 0;
  if (all || kind === "project") projectCache.at = 0;
  if (all || kind === "issue-status") statuses.forget();
}

// "Claude (Studio-Mac)" → "Studio-Mac"
function machineOf(runtime) {
  const m = /\(([^)]+)\)\s*$/.exec(runtime?.name ?? "");
  return m ? m[1] : runtime?.custom_name || runtime?.name || "Sans machine";
}

function emojiOf(avatarUrl) {
  return avatarUrl?.startsWith("emoji:") ? avatarUrl.slice(6) : "🤖";
}

const issueCache = new Map(); // id → { at, issue }
const keepIssue = (issue) => {
  issueCache.delete(issue.id), issueCache.set(issue.id, { at: Date.now(), issue });
  if (issueCache.size > 2000) issueCache.delete(issueCache.keys().next().value);
  return issue;
};
const workAt = new Map(); // agentId → última leitura das execuções em andamento
async function issueById(id) {
  const hit = issueCache.get(id);
  if (hit && within(hit.at, 5 * 60_000)) return hit.issue;
  const full = await quiet(["issue", "get", id]);
  const project = full.project_id ? (await projectNames().catch(() => new Map())).get(full.project_id) : null;
  return keepIssue({ id: full.id ?? id, identifier: full.identifier, title: mask(full.title), status: full.status, ...(project ? { project } : {}) });
}

let projectCache = { at: 0, names: new Map(), goals: [] };
/** id do projeto → nome (cache de 10 min). */
async function projectNames() {
  if (within(projectCache.at, 10 * 60_000)) return projectCache.names;
  const from = cleared, res = await quiet(["project", "list"]);
  const list = Array.isArray(res) ? res : (res.projects ?? []);
  projectCache = {
    at: stamp(from), names: new Map(list.map((p) => [p.id, mask(p.title ?? p.name ?? "")])),
    // Les objectifs du tableau mural : les projets en cours, et où ils en sont.
    goals: list.filter((p) => p.status === "in_progress" && !p.archived_at)
      .map((p) => ({ id: p.id, title: mask(p.title ?? p.name ?? "").slice(0, 80), done: Number(p.done_count) || 0, total: Number(p.issue_count) || 0, at: p.last_activity_at ?? p.updated_at ?? "" }))
      .filter((p) => p.total).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 8).map(({ at, ...p }) => p),
  };
  if (feats.projects(list.map((p) => ({ id: p.id, title: mask(p.title ?? p.name ?? ""), status: p.status })))) broadcast();
  return projectCache.names;
}

const contextCache = new Map(); // runId → { at, about, now, kept, last }
let sinceKnown = true; // la commande sait ne rendre que la suite (--since)
/** Do que se trata a execução e o que o agente está fazendo agora (mensagens da run, cache de 25 s). Seulement les messages arrivés depuis la dernière lecture. */
async function runContext(runId) {
  const hit = contextCache.get(runId);
  if (hit && within(hit.at, 25_000)) return hit;
  const read = (...more) => quiet(["issue", "run-messages", runId, ...more]);
  const fresh = await (sinceKnown && hit?.last ? read(`--since=${hit.last}`).catch((e) => {
    if (!/unknown flag: --since/.test(String(e.stderr || e.message))) throw e;
    sinceKnown = false;
    return read();
  }) : read());
  const ctx = { at: Date.now(), ...advance(hit, fresh) };
  contextCache.set(runId, ctx);
  if (contextCache.size > 300) contextCache.delete(contextCache.keys().next().value);
  return ctx;
}

const LIVE_RUN = new Set(["running", "dispatched"]);
const QUEUED_RUN = new Set(["queued", "pending", "waiting_local_directory"]);
/** O que o agente está fazendo agora: todas as execuções em andamento (e as na fila, marcadas). */
async function currentWork(agentId) {
  workAt.set(agentId, Date.now());
  const runs = await quiet(["agent", "tasks", agentId, "--limit", "15"]);
  const list = Array.isArray(runs) ? runs : (runs.tasks ?? runs.runs ?? []);
  const active = [...list.filter((r) => LIVE_RUN.has(r.status)), ...list.filter((r) => QUEUED_RUN.has(r.status))];
  return Promise.all(
    active.map(async (r) => {
      const queued = QUEUED_RUN.has(r.status);
      const by = r.attribution?.initiator?.name ?? null;
      const ctx = queued ? null : await runContext(r.id).catch(() => null);
      const base = {
        id: r.id,
        kind: r.kind,
        startedAt: r.started_at ?? r.created_at,
        ...(queued ? { queued: true } : {}),
        ...(by ? { by } : {}),
        ...(ctx?.about ? { about: ctx.about } : {}),
        ...(ctx?.now ? { now: ctx.now } : {}),
      };
      if (r.issue_id) {
        try {
          return { ...base, issue: await issueById(r.issue_id) };
        } catch {
          return base;
        }
      }
      const who = r.attribution?.initiator?.name;
      return { ...base, label: r.kind === "chat" ? `Chat${who ? ` avec ${who}` : ""}` : r.kind };
    }),
  );
}

let squadCache = { at: 0, byAgent: new Map(), names: new Map() };
/** agente → nome do squad (cache de 5 min; squads mudam pouco). */
async function squadsByAgent() {
  if (within(squadCache.at, 5 * 60_000)) return squadCache.byAgent;
  const from = cleared, squads = await quiet(["squad", "list"]);
  const byAgent = new Map();
  for (const sq of squads.filter((q) => !q.archived_at)) {
    const members = await quiet(["squad", "member", "list", sq.id]);
    for (const m of members) {
      if (m.member_type === "agent" && !byAgent.has(m.member_id)) {
        byAgent.set(m.member_id, { name: sq.name, leader: m.role === "leader" });
      }
    }
  }
  squadCache = { at: stamp(from), byAgent, names: new Map(squads.map((q) => [q.id, q.name])) };
  return byAgent;
}

const triggerCache = new Map(); // autopilot → { at, triggers }
/** Crons das tarefas agendadas (cache de 10 min; mudam pouco, e ninguém os vê sem página aberta). */
async function triggersOf(id) {
  const hit = triggerCache.get(id);
  if (hit && within(hit.at, (presence.watched ? 10 : 60) * 60_000)) return hit.triggers;
  const from = cleared, res = await quiet(["autopilot", "trigger-list", id]);
  const triggers = (res.triggers ?? [])
    .filter((t) => t.enabled)
    .map((t) => ({ kind: t.kind, cron: t.cron_expression ?? null, tz: t.timezone ?? null, nextRunAt: t.next_run_at ?? null }));
  triggerCache.set(id, { at: stamp(from), triggers });
  return triggers;
}

const lastRunCache = new Map(); // autopilot → { at, last }
const failedWhy = new Map(); // autopilot → { run, why } : à part, car l'état des tâches part vers la page sans connexion
const RUN_OVER = new Set(["completed", "failed", "skipped", "cancelled"]);
/**
 * Última execução (para colorir os quiosques); cache de 5 min. Une exécution finie est gardée une
 * demi-heure, tant que Multica n'en annonce pas une plus récente (mark = son heure).
 */
async function lastRunOf(id, mark = null) {
  const hit = lastRunCache.get(id);
  if (hit && hit.mark === mark && within(hit.at, (mark && RUN_OVER.has(hit.last?.status) ? 30 : 5) * 60_000)) return hit.last;
  const from = cleared, res = await quiet(["autopilot", "runs", id]);
  const r = (res.runs ?? [])[0];
  if (r?.status === "failed" && r.failure_reason) failedWhy.set(id, { run: r.id, why: String(r.failure_reason) });
  else failedWhy.delete(id);
  const last = r ? { id: r.id, status: r.status, at: r.triggered_at ?? r.created_at } : null;
  lastRunCache.set(id, { at: stamp(from), last, mark });
  return last;
}

async function buildSchedules() {
  const res = await quiet(["autopilot", "list"]);
  const list = res.autopilots ?? [];
  const out = [];
  // Em lotes de 6 para não abrir 35 processos da CLI de uma vez.
  for (let i = 0; i < list.length; i += 6) {
    const batch = list.slice(i, i + 6);
    const [triggers, lasts] = await Promise.all([
      Promise.all(batch.map((a) => triggersOf(a.id).catch(() => triggerCache.get(a.id)?.triggers ?? []))),
      Promise.all(batch.map((a) => lastRunOf(a.id, a.last_run_at ?? null).catch(() => lastRunCache.get(a.id)?.last ?? null))),
    ]);
    batch.forEach((a, k) =>
      out.push({
        id: a.id,
        title: mask(a.title),
        agentId: a.assignee_type === "agent" ? a.assignee_id : null,
        ...(a.assignee_type === "squad" ? { squadId: a.assignee_id } : {}),
        status: a.status,
        mode: a.execution_mode,
        nextRunAt: a.next_run_at,
        lastRunAt: a.last_run_at,
        triggers: triggers[k],
        lastRun: lasts[k],
      }),
    );
  }
  return out.sort((a, b) => (a.nextRunAt ?? "9").localeCompare(b.nextRunAt ?? "9"));
}

/** Le nom des équipes responsables, une fois les équipes lues. */
const withSquads = (list) => list.map((s) => (s.squadId ? { ...s, squad: squadCache.names.get(s.squadId) ?? null } : s));

/** Todas as issues de um status (até 5 páginas de 100). */
async function issuesIn(status, fields) {
  const issues = [];
  for (let page = 0; page < 5; page++) {
    const res = await quiet(["issue", "list", "--status", status, "--limit", "100", "--offset", String(page * 100), "--fields", fields]);
    issues.push(...(res.issues ?? []));
    if (!res.has_more) break;
  }
  return issues;
}

/** Personne ne regarde : l'état des agents et les tâches planifiées suffisent, le reste attend la prochaine page. */
async function lightSnapshot() {
  const [list, schedules] = await Promise.all([
    quiet(["agent", "list"]),
    buildSchedules().catch(() => snapshot.schedules),
    statuses.refresh().catch(() => {}),
    projectNames().catch(() => {}),
  ]);
  const step = settle(list);
  return step ? { ...snapshot, ...step.next, settled: true, schedules: withSquads(schedules), statuses: statuses.list(), goals: projectCache.goals } : buildSnapshot();
}

async function buildSnapshot() {
  const [agents, runtimesRaw, blockedRaw, squads, , schedules, reviewRaw] = await Promise.all([
    quiet(["agent", "list"]),
    quiet(["runtime", "list"]),
    issuesIn("blocked", "id,identifier,title,assignee_type,assignee_id"),
    // Une lecture secondaire qui échoue garde la dernière valeur connue : vide, elle ferait sauter l'écran.
    squadsByAgent().catch(() => squadCache.byAgent),
    meetings.refresh().catch(() => {}),
    buildSchedules().catch((e) => {
      console.error(`planifiées : ${e.message}`);
      return snapshot?.schedules ?? [];
    }),
    // Issues "Em revisão" por agente: quem já entregou e espera revisão.
    issuesIn("in_review", "assignee_type,assignee_id").catch(() => null),
    // Noms des statuts, y compris personnalisés (sans effet si la CLI ne connaît pas la commande).
    statuses.refresh().catch(() => {}),
    projectNames().catch(() => {}),
  ]);
  const inReview = new Map(reviewRaw ? [] : snapshot?.agents.map((a) => [a.id, a.review]));
  for (const i of reviewRaw ?? []) if (i.assignee_type === "agent") inReview.set(i.assignee_id, (inReview.get(i.assignee_id) ?? 0) + 1);
  const runtimes = Array.isArray(runtimesRaw) ? runtimesRaw : (runtimesRaw.runtimes ?? []);
  const runtimeById = new Map(runtimes.map((r) => [r.id, r]));
  const blocked = blockedRaw.filter((i) => i.assignee_type === "agent");

  const active = agents.filter((a) => !a.archived_at);
  const work = new Map(
    await Promise.all(
      active
        .filter((a) => a.status === "working")
        .map(async (a) => [a.id, await currentWork(a.id).catch(() => [])]),
    ),
  );

  const machines = new Map();
  for (const rt of runtimes) {
    const name = machineOf(rt);
    const m = machines.get(name) ?? { name, online: false, providers: [] };
    m.online ||= rt.status === "online";
    m.providers.push({ provider: rt.provider, online: rt.status === "online" });
    machines.set(name, m);
  }

  const out = active.map((a) => {
    const rt = runtimeById.get(a.runtime_id);
    const myBlocked = blocked
      .filter((i) => i.assignee_id === a.id)
      .map(({ id, identifier, title }) => ({ id, identifier, title: mask(title) }));
    const online = rt?.status === "online";
    let state = "idle";
    if (a.status === "working") state = "working";
    else if (myBlocked.length) state = "blocked";
    else if (!online) state = "offline";
    return {
      id: a.id,
      name: a.name,
      emoji: emojiOf(a.avatar_url),
      description: mask(a.description),
      state,
      provider: rt?.provider ?? "?",
      machine: machineOf(rt),
      ...(online ? {} : { off: true }), // un agent bloqué peut aussi être éteint
      squad: squads.get(a.id)?.name ?? null,
      look: looks.get(a.id),
      leader: squads.get(a.id)?.leader ?? false,
      work: work.get(a.id) ?? [],
      blocked: myBlocked,
      review: inReview.get(a.id) ?? 0,
    };
  });

  return {
    updatedAt: new Date().toISOString(),
    pollSeconds: POLL_SECONDS,
    fastSeconds: FAST_SECONDS,
    machines: [...machines.values()].filter((m) => out.some((a) => a.machine === m.name)),
    linked: machines.size, // avec ou sans agent : sans machine, on ne peut pas en créer
    agents: out,
    schedules: withSquads(schedules),
    statuses: statuses.list(),
    goals: projectCache.goals,
  };
}

const statuses = createStatuses({ multica: quiet });
const nameOf = (id) => snapshot?.agents.find((a) => a.id === id)?.name ?? null;
const todo = createTodo({ multica, statuses, clean: mask, waiting: readWaiting(process.env.WAITING_STATUSES), tz: TIMEZONE, aside: createAside({ file: DEMO ? null : dataFile("todo.json", "TODO_FILE") }), ack: (id, on) => acks.set(id, on), isAcked: (id) => acks.has(id), linked: () => Boolean(line), onChange: () => (broadcast(), refreshSoon()), onList: () => broadcast(), whyOf: (run) => [...failedWhy.values()].find((x) => x.run === run)?.why, file: DEMO ? null : dataFile("seen.json", "SEEN_FILE") });
await todo.load();
let forceTodo = false;
const wantsDesktop = desktopNotify(process.env, "poste"), DESKTOP = wantsDesktop && PROFILE === "poste";
const notifier = createNotifier({
  enabled: DESKTOP, file: dataFile("notify.json", "NOTIFY_FILE"), icon: notifyIcon(fileURLToPath(new URL(".", import.meta.url))),
  url: process.env.PUBLIC_URL ?? `http://localhost:${PORT}`,
});
await notifier.load();
// Le téléphone, par le service de notification de son navigateur : seulement pour les appareils qui l'ont activé.
const push = createPush({
  file: dataFile("push.json", "PUSH_FILE"), subject: process.env.PUSH_CONTACT || undefined,
  reason: !PHONE_APP ? "Coupées sur ce serveur (PHONE_APP=0)." : DEMO ? "Pas dans la démonstration." : !process.env.ADMIN_PASSWORD_HASH ? "Il faut d’abord un mot de passe administrateur." : null,
  still: (item) => todo.items().some((i) => i.key === item.key),
});
await push.load();
addPlace(PRAYER);
const reminder = createReminder({ file: dataFile("reminder.json", "REMINDER_FILE"), notifier, city: PRAYER?.name, tz: TIMEZONE });
await reminder.load();
reminder.start();
const translation = createTranslation({ file: dataFile("traduction-fr.json", "TRANSLATION_FILE", false) });
const usage = createUsage({ multica: quiet, file: DEMO ? null : dataFile("usage.json", "USAGE_FILE"), tz: TIMEZONE, prices: await loadPrices(process.env.PRICES_FILE), pauseMs: DEMO ? 0 : 60, onChange: () => tend(), calm: () => !presence.watched, endings: (ids) => today.endings(ids) });
await usage.load();
usage.start(() => snapshot?.agents.map((a) => a.id) ?? []);
/** Une journée à revoir : ses exécutions, avec le nom des tickets. */
const day = {
  async handle(_req, res, path, url, { send }) {
    if (path !== "/api/day") return false;
    const date = url.searchParams.get("date") ?? today.dayOf(Date.now());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return send(res, 400, { error: "Ce jour n’existe pas. Choisis-en un autre." }), true;
    const out = today.dayRuns(date);
    const ids = [...new Set(out.runs.map((r) => r.issue).filter(Boolean))].slice(0, 400), names = {};
    // Les tickets du jour en quelques pages, plutôt qu'un appel par ticket. Un titre déjà connu et absent de la liste n'a pas changé : il ressert.
    const old = (id) => !within(issueCache.get(id)?.at ?? 0, 5 * 60_000);
    for (let page = 0, whole = false; page < 6 && !whole && (page || ids.some(old)); page++) {
      const res = await multica(["issue", "list", "--include-closed", "--updated-since", `${date}T00:00:00Z`, "--updated-until", new Date(Date.now() + 60_000).toISOString().replace(/\.\d+Z$/, "Z"), "--limit", "100", "--offset", String(page * 100), "--fields", "id,identifier,title,status"]).catch(() => null);
      for (const i of res?.issues ?? []) keepIssue({ ...issueCache.get(i.id)?.issue, id: i.id, identifier: i.identifier, title: mask(i.title), status: i.status });
      whole = !res?.has_more;
      if (res && whole) for (const id of ids) if (issueCache.has(id)) issueCache.get(id).at = Date.now();
    }
    for (let i = 0; i < ids.length; i += 6) await Promise.all(ids.slice(i, i + 6).map(async (id) => {
      const it = issueCache.get(id)?.issue ?? (await issueById(id).catch(() => null));
      if (it) names[id] = { identifier: it.identifier, title: it.title };
    }));
    return send(res, 200, { ...out, tz: TIMEZONE, issues: names }), true;
  },
};
let snapshot = null;
const health = createHealth({ onChange: () => announce() });
// Qui regarde, et donc à quel rythme lire Multica (voir rhythm.mjs).
const presence = createPresence();
const rhythm = () => plan({ watched: presence.watched, idle: presence.idle, direct: link.state === "on", boosted: Date.now() < boostUntil && boostUntil - Date.now() <= 60_000, failures: health.missed(presence.watched && snapshot ? "fast" : "full") }, { fullMs: POLL_SECONDS * 1000, fastMs: FAST_SECONDS * 1000, restMs: REST_SECONDS * 1000 });
/** Une page s'ouvre alors que le bureau se reposait, ou quelqu'un revient : tout relire, puis reprendre le rythme normal. */
function wake() {
  poll({ full: true }).then(fastPoll);
  if (!warmed && snapshot) warm();
  if (!within(tendedAt, 5 * 60_000)) tendAll();
}
let pollTimer = null;
let polling = null; // { done: promesse, light: vrai pour une lecture légère, from: `writes` à son départ }
let caughtUp = 0; // les écritures que montre la dernière lecture complète
async function poll({ full = false } = {}) {
  clearTimeout(pollTimer);
  // Uma leitura completa por vez; chamadas extras esperam a que já está rodando.
  // Partie avant une écriture, elle ne la montre pas : une seule autre la suit.
  if (polling) return full && (polling.light || polling.from < writes) ? polling.done.then(() => poll({ full })) : polling.done;
  const light = !full && Boolean(snapshot) && rhythm().light, from = writes;
  const done = (async () => {
    const startedAt = Date.now();
    try {
      const next = await (light ? lightSnapshot() : buildSnapshot());
      if (health.ok()) console.log(`[${new Date().toISOString()}] Multica répond de nouveau.`);
      if (!light) caughtUp = from;
      // A leitura rápida pode ter visto uma mudança depois que esta começou: vale a mais nova.
      const { settled } = next, cur = new Map((snapshot?.agents ?? []).map((a) => [a.id, a]));
      delete next.settled;
      if (!settled) next.agents = next.agents.map((a) =>
        (changedAt.get(a.id) ?? 0) > startedAt && cur.has(a.id) ? { ...a, state: cur.get(a.id).state, work: cur.get(a.id).work } : a,
      );
      // Quem o painel acabou de acionar continua "chegando à mesa" até o Multica confirmar.
      applyStarting(next.agents);
      const firstLoad = !snapshot;
      // Une fin de travail vue ici la première, et non par la lecture rapide, se compte et se relit aussi.
      if (!settled) for (const a of next.agents) if (a.state !== "working" && cur.get(a.id)?.state === "working") today.finished(a.id), harvest(a.id);
      snapshot = next;
      // Primeira leitura pronta: aquece o Histórico para abrir sem espera.
      if (firstLoad) {
        tendAll();
        if (presence.watched) warm();
      }
      broadcast();
      // Ce qui attend une réponse : lu à part, pour ne jamais retarder l'affichage des agents.
      // Une première fois au départ, puis seulement si une page ou un appareil peut l'apprendre.
      if (firstLoad || heardBy()) {
        askTodo(forceTodo);
        if (from === writes) forceTodo = false; // sinon une autre lecture suit, et elle seule dira tout
      }
    } catch (e) {
      // Une panne qui dure n'écrit qu'une ligne, puis une autre si sa cause change.
      if (health.fail(e, "full")) console.error(`[${new Date().toISOString()}] échec de lecture de Multica : ${e.message}`);
    }
  })();
  polling = { done, light, from };
  await done;
  polling = null;
  clearTimeout(pollTimer);
  pollTimer = setTimeout(poll, rhythm().full);
}
/** « À toi de jouer » a-t-il un lecteur ? Une page, même cachée, les notifications de l'ordinateur, ou un téléphone. */
const heardBy = () => presence.pages > 0 || presence.watched || notifier.on || push.count > 0;
function askTodo(force = false) {
  if (!snapshot) return;
  todo.refresh({ schedules: snapshot.schedules, isAcked: (id) => acks.has(id), force }).then((fresh) => {
    notifier.tell(fresh, nameOf);
    push.tell(fresh, nameOf);
    broadcast();
  }).catch((e) => console.error(`à toi de jouer : ${e.message}`));
}
let warmed = false;
/** L'Historique est lu d'avance, à la première page ouverte. */
function warm() {
  warmed = true;
  setTimeout(() => history.warm(), 5000);
}

// ---------- Multica en direct (en option) ----------
// state : off (pas de jeton), on, waiting (coupé, nouvel essai bientôt), refused ; note : pourquoi, en une phrase.
let link = { state: "off", note: "" };
let line = null; // { api } une fois l'adresse, le jeton et l'espace réunis : les discussions s'en servent
const relay = createRelay({ send: (ev) => emit(`event: direct\ndata: ${JSON.stringify(ev)}\n\n`) });
const statusOf = new Map(); // ticket → dernier statut annoncé
const later = new Map(), lastly = new Map();
const GAP = { full: 20_000, todo: 5000, pulse: Math.max(1000, FAST_SECONDS * 1000) }; // jamais plus souvent que sans le direct
/** Une rafale d'événements ne déclenche qu'une lecture, et deux lectures du même genre restent espacées. */
function soon(name, ms, fn) {
  if (later.has(name)) return;
  const last = lastly.get(name) ?? 0, wait = within(last, GAP[name]) ? Math.max(ms, last + GAP[name] - Date.now()) : ms;
  later.set(name, setTimeout(() => (later.delete(name), lastly.set(name, Date.now()), fn()), wait));
}
function setLink(state, note = "") {
  const was = link.state;
  link = { state, note };
  broadcast();
  if (was === state) return;
  console.log(`Multica en direct : ${{ on: "actif", off: "coupé", waiting: "interrompu, nouvel essai bientôt", refused: "refusé" }[state]}${note && state !== "waiting" ? ` (${note})` : ""}`);
  // Le rythme change aussitôt ; au retour, une lecture complète rattrape ce que l'on a manqué.
  if (snapshot && presence.watched) state === "on" ? poll({ full: true }).then(fastPoll) : fastPoll();
}
/** Multica annonce un changement : on relit seulement ce qu'il touche, puis les pages l'apprennent. */
function heard(ev) {
  const watched = presence.watched;
  if (ev.type === "run") {
    workAt.delete(ev.agentId);
    if (contextCache.has(ev.runId)) contextCache.get(ev.runId).at = 0;
    if (watched) soon("pulse", 300, pulseNow);
  } else if (ev.type === "steps") {
    // Ce qu'un agent est en train de faire : au plus toutes les 20 s, comme sans le direct.
    const who = watched && snapshot?.agents.find((a) => a.work.some((w) => w.id === ev.runId));
    if (who && !within(workAt.get(who.id) ?? 0, WORK_FRESH)) soon("pulse", 1500, pulseNow);
  } else if (ev.type === "issue") {
    // Un titre retouché attendra la relecture suivante ; un statut qui change déplace des agents et des compteurs.
    const known = statusOf.get(ev.issueId) ?? issueCache.get(ev.issueId)?.issue.status;
    issueCache.delete(ev.issueId);
    if (ev.status) statusOf.delete(ev.issueId), statusOf.set(ev.issueId, ev.status);
    if (statusOf.size > 2000) statusOf.delete(statusOf.keys().next().value);
    if (watched && ev.status !== known && (ev.status || ev.action === "deleted")) writes++, soon("full", 2500, () => poll({ full: true }));
  } else if (ev.type === "agent" && ev.action === "status") {
    if (watched) soon("pulse", 300, pulseNow);
  } else if (ev.type === "inbox") {
    if (heardBy()) soon("todo", 800, () => askTodo(true)); // même sans page ouverte : la notification de l'ordinateur part tout de suite
  } else if (ev.inner && !watched) {
    // Rien à relire maintenant, mais la prochaine page ne doit pas s'ouvrir sur l'ancienne liste. Les tâches planifiées, elles, bougent trop souvent.
    if (ev.type !== "autopilot") forget(ev.type.replace("_", "-"));
  } else if (ev.inner) {
    // Une exécution ne change pas les horaires. Une plus récente se voit déjà à son heure (last_run_at) : reste à relire celle qui était en route.
    if (ev.type === "autopilot" && /^run/.test(ev.action ?? "")) {
      forget("run", ev.scheduleId);
    } else forget(ev.type.replace("_", "-"), ev.type === "autopilot" ? ev.scheduleId : null);
    writes++;
    soon("full", 2500, () => poll({ full: true }));
  }
  if (!ev.inner) relay(ev);
}
async function connect() {
  const got = await openLink({ env: linkEnv, multica });
  if (!got.on) {
    if (got.why !== "off") setLink("refused", got.why);
    if (got.again) setTimeout(connect, 60_000).unref();
    return;
  }
  if (exposed(got.url)) console.error("MULTICA_URL commence par http:// : le jeton d’accès circule en clair sur le réseau. Préfère une adresse https://.");
  line = got;
  createDirect({ ...got, onEvent: heard, onState: setLink }).start();
  broadcast();
}
const chats = createChats({ link: () => line, why: () => link.note || (linkEnv.MULTICA_TOKEN?.trim() ? "Le bureau se connecte à Multica. Réessaie dans un instant." : ""), clean: mask, onStart: DEMO ? () => {} : (id, label) => onStart(id, label) });
const answers = createAnswers({ link: () => line, onStart: DEMO ? () => {} : (id, label) => onStart(id, label), onChange: () => refreshSoon() });
if (DEMO) {
  const talk = createDemoChats({ agents: await demoCli(["agent", "list"]), tell: (ev) => relay(ev) });
  line = { api: async (method, path, body) => (path.startsWith("/api/comments/") ? demoCli.decide(path, body) : talk(method, path, body)) };
}

// Execuções de hoje por agente: relê a cada 5 min e avisa os navegadores.
const today = createToday({ multica: quiet, tz: TIMEZONE });
// Sans personne, une fois par demi-heure suffit : Multica garde les exécutions, le jardin n'en perd aucune.
let tendedAt = 0;
function tendAll() {
  if (!snapshot) return;
  tendedAt = Date.now();
  today.refresh(snapshot.agents.map((a) => a.id)).then(tend).then(broadcast, () => {});
}
setInterval(() => (presence.watched || !within(tendedAt, 30 * 60_000)) && tendAll(), 5 * 60_000).unref();
// Jardin des tâches réussies : il pousse dès qu'un agent réussit une tâche.
const garden = createGarden({ today, usage: DEMO ? null : usage, file: DEMO ? null : dataFile("garden.json", "GARDEN_FILE"), initial: DEMO ? demoGarden(today.dayOf(Date.now())) : {} });
await garden.load();
// Réussites de chaque agent (souvenirs sur son bureau) et grandes étapes de l'équipe.
const feats = createFeats({ sources: DEMO ? [] : [today, usage], file: DEMO ? null : dataFile("feats.json", "FEATS_FILE"), dayOf: today.dayOf, initial: DEMO ? demoFeats() : {} });
await feats.load();
/** Relit le jardin et les réussites, et prévient les navigateurs s'ils ont changé. */
function tend() {
  const grown = garden.gather();
  if (feats.gather({ complete: today.ready && usage.ready }) || grown) broadcast();
}
const ending = new Map(); // agent → relecture prévue
function harvest(id) {
  clearTimeout(ending.get(id));
  ending.set(id, setTimeout(() => (ending.delete(id), today.reread(id).then(tend).then(broadcast, () => {})), 2500)); // un échec se dit aussi, sans attendre la lecture suivante
}
const catNames = createCatNames({ file: dataFile("cats.json", "CAT_FILE"), onChange: () => broadcast() });
await catNames.load();
/** Nommer un chat : les personnes connectées ; sans mot de passe, seulement depuis cet ordinateur (jamais à travers un proxy). */
const mayName = (req) => DEMO || (handleActions.enabled ? handleActions.sessionOk(req)
  : (/^(::1|::ffff:127\.|127\.)/.test(req.socket.remoteAddress ?? "") && !relayed(req) && !["cross-site", "same-site"].includes(req.headers["sec-fetch-site"])) || "Ici, les chats se nomment seulement depuis l’ordinateur du bureau.");
const changedAt = new Map(); // agentId → quando a leitura rápida viu o status mudar

// ---------- tempo real ----------
// Navegadores ficam conectados em /api/events (SSE) e recebem o snapshot assim que muda.
const clients = new Set(); // { write, end, destroy, waiting, session, browser, calm }
// Sans HTTPS, un navigateur n'ouvre que six connexions vers le bureau, tous onglets compris : à six flux, plus rien ne passe.
const TABS = 4;
/** Un cinquième onglet du même navigateur prend la place d'un onglet caché, ou du plus ancien, qui redemandera l'état de temps en temps. */
function makeRoom(browser) {
  const same = browser ? [...clients].filter((c) => c.browser === browser) : [];
  if (same.length < TABS) return;
  const gone = same.find((c) => c.calm) ?? same[0];
  clients.delete(gone), gone.write("event: rest\ndata: {}\n\n"), gone.end();
}
let retriedAt = 0;
/** Envoie un message aux pages. Une page qui ne lit plus rien est coupée : elle se reconnectera. */
function emit(msg) {
  for (const c of clients) {
    if (c.session && !login.live(c.session)) clients.delete(c), c.end(); // déconnexion ou fin de session : plus rien ne part
    else if (c.waiting > 16 * 1024 * 1024) c.destroy();
    else c.write(msg);
  }
}
function officeBody() {
  return snapshot
    ? { ...snapshot, schedules: snapshot.schedules.map((s) => (s.lastRun ? { ...s, lastRun: { ...s.lastRun, acked: acks.has(s.lastRun.id) } } : s)), health: health.of(), build: serve.build(), release: RELEASE, direct: link.state === "on", link, meetings: meetings.active(), todo: todo.summary(), garden: garden.of(), cats: catNames.all(), party: feats.party(), agents: snapshot.agents.map((ag) => ({ ...ag, look: looks.get(ag.id), today: { ...today.of(ag.id), last: today.lastOf(ag.id) }, wins: feats.of(ag.id) })) }
    : { error: health.of().error ?? "chargement", health: health.of() };
}
/** La liaison avec Multica vient de casser ou de revenir : même sans données, les pages le savent. */
function announce() {
  if (snapshot) broadcast();
  else emit(`event: health\ndata: ${JSON.stringify(health.of())}\n\n`);
}
let lastSent = "";
function broadcast() {
  if (!snapshot) return;
  const { updatedAt, ...rest } = officeBody();
  const sig = JSON.stringify(rest);
  if (sig === lastSent) return;
  lastSent = sig;
  emit(`data: ${JSON.stringify({ updatedAt, ...rest })}\n\n`);
}
setInterval(() => emit(": ping\n\n"), 25_000).unref();

// ---------- à la demande ----------
// Avec IDLE_EXIT_MINUTES, le serveur s'éteint quand plus aucun onglet n'est ouvert. Il prévient
// les pages encore ouvertes : sans cela, elles se reconnecteraient et le rallumeraient aussitôt.
let lastVisit = Date.now();
let stopping = false, acting = 0; // actions reçues et pas encore finies
/**
 * Un arrêt demandé laisse finir les actions en cours (dix secondes au plus) : coupées, elles se feraient parfois quand même,
 * et la personne recommencerait. Il attend ensuite que les fichiers de data/ soient écrits (deux secondes au plus).
 */
async function stop(why) {
  if (stopping) return;
  stopping = true;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const end = Date.now() + 10_000; acting && Date.now() < end; ) await wait(50);
  console.log(`Bureau arrêté : ${why}.`);
  if (IDLE_EXIT_MINUTES) emit("event: stopped\ndata: {}\n\n");
  await Promise.all([wait(IDLE_EXIT_MINUTES ? 150 : 0), Promise.race([Promise.all([garden.saved(), feats.saved(), catNames.saved(), todo.saved(), push.saved()]).then(written), wait(2000)])]);
  process.exit(0);
}
for (const sig of ["SIGTERM", "SIGINT"]) process.once(sig, () => stop("à ta demande"));
if (IDLE_EXIT_MINUTES) {
  setInterval(() => {
    if (clients.size || lastVisit > Date.now()) lastVisit = Date.now();
    else if (Date.now() - lastVisit > IDLE_EXIT_MINUTES * 60_000) stop(`aucun onglet ouvert depuis ${IDLE_EXIT_MINUTES} min`);
  }, Math.min(15_000, IDLE_EXIT_MINUTES * 30_000)).unref();
}

// Acionado pelo painel: mostra o agente trabalhando na hora (até 90 s sem confirmação).
const starting = new Map(); // agentId → { at, until, label }
function applyStarting(agents) {
  const now = Date.now();
  for (const a of agents) {
    const s = starting.get(a.id);
    if (!s) continue;
    if (s.until < now || s.at > now || (a.state === "working" && a.work.length && a.work[0].kind !== "starting")) {
      starting.delete(a.id);
      continue;
    }
    if (a.state !== "working" || !a.work.length) {
      a.state = "working";
      a.work = [{ kind: "starting", label: s.label, startedAt: new Date(s.at).toISOString() }];
    }
  }
}
let fastTimer = null;
let boostUntil = 0;
function markStarting(agentId, label = "Démarrage…") {
  // Machine éteinte : le travail attend, l'agent ne commence pas.
  if (!agentId || snapshot?.agents.find((a) => a.id === agentId)?.off) return;
  starting.set(agentId, { at: Date.now(), until: Date.now() + 90_000, label });
  if (snapshot) {
    snapshot = { ...snapshot, agents: snapshot.agents.map((a) => ({ ...a })) };
    applyStarting(snapshot.agents);
    broadcast();
  }
  boostUntil = Date.now() + 60_000;
  clearTimeout(fastTimer);
  fastTimer = setTimeout(fastPoll, 1000);
}

/** Reporte dans l'état connu qui travaille et qui a fini. null : un agent est arrivé ou parti, il faut tout relire. */
function settle(list) {
  const byId = new Map(list.filter((a) => !a.archived_at).map((a) => [a.id, a]));
  if (byId.size !== snapshot.agents.length || snapshot.agents.some((a) => !byId.has(a.id))) return null;
  const needWork = [];
  const agents = snapshot.agents.map((a) => {
    const working = byId.get(a.id).status === "working";
    const confirmed = a.state === "working" && a.work.length > 0 && a.work[0].kind !== "starting";
    if (working !== (a.state === "working")) changedAt.set(a.id, Date.now());
    if (working) {
      if (!confirmed) needWork.push(a.id);
      return a.state === "working" ? a : { ...a, state: "working", work: [] };
    }
    if (a.state !== "working") return a;
    // Parou: volta ao estado de base (pendência > desligado > ocioso) e conta a execução de hoje.
    today.finished(a.id);
    harvest(a.id);
    const offline = snapshot.machines.find((m) => m.name === a.machine)?.online === false;
    return { ...a, state: a.blocked.length ? "blocked" : offline ? "offline" : "idle", work: [] };
  });
  applyStarting(agents);
  return { needWork, next: { agents, updatedAt: new Date().toISOString() } };
}

const WORK_FRESH = 20_000; // âge au-delà duquel on relit ce que fait un agent déjà au travail
let pulsing = null;
// Leitura rápida: `agent list` (~1-2 s). Quando alguém muda de status, busca só a tarefa dele.
async function fastPoll() {
  clearTimeout(fastTimer);
  if (pulsing) return pulsing;
  if (rhythm().fast === null) return; // personne ne regarde : wake() la relancera
  pulsing = pulse();
  await pulsing;
  pulsing = null;
  // Logo depois de uma ação pelo painel lê a cada 1,5 s; no resto do tempo, FAST_SECONDS.
  const wait = rhythm().fast;
  clearTimeout(fastTimer);
  if (wait !== null) fastTimer = setTimeout(fastPoll, wait);
}
/** Une lecture rapide sans attendre son tour ; si une est en cours, une autre la suit. */
function pulseNow() {
  if (pulsing) pulsing.then(() => soon("pulse", 50, pulseNow));
  else fastPoll();
}
async function pulse() {
  try {
    if (!snapshot) return;
    const list = await multica(["agent", "list"]);
    if (health.ok("fast")) console.log(`[${new Date().toISOString()}] La lecture rapide répond de nouveau.`);
    const step = settle(list);
    // Agente novo ou arquivado: a leitura completa resolve.
    if (!step) return void (polling || poll({ full: true }));
    // 1º avisa a mudança de status; 2º completa com a tarefa (mais uma chamada à CLI).
    const { needWork } = step;
    snapshot = { ...snapshot, ...step.next };
    broadcast();
    if (needWork.length) {
      const works = new Map(await Promise.all(needWork.map(async (id) => [id, await currentWork(id).catch(() => [])])));
      snapshot = {
        ...snapshot,
        agents: snapshot.agents.map((a) => (works.get(a.id)?.length && a.state === "working" ? { ...a, work: works.get(a.id) } : a)),
      };
      applyStarting(snapshot.agents);
      broadcast();
    }
    // Quem já está trabalhando pode pegar mais um chat/tarefa em paralelo:
    // relê as execuções de até 6 agentes por ciclo, a cada ~20 s cada.
    const stale = snapshot.agents
      .filter((a) => a.state === "working" && !needWork.includes(a.id) && !within(workAt.get(a.id) ?? 0, WORK_FRESH))
      .slice(0, 6);
    if (stale.length) {
      const fresh = new Map(await Promise.all(stale.map(async (a) => [a.id, await currentWork(a.id).catch(() => null)])));
      snapshot = {
        ...snapshot,
        agents: snapshot.agents.map((a) => (fresh.get(a.id)?.length && a.state === "working" ? { ...a, work: fresh.get(a.id) } : a)),
      };
      broadcast();
    }
  } catch (e) {
    if (health.fail(e, "fast")) console.error(`[${new Date().toISOString()}] lecture rapide : ${e.message}`);
  }
}

// Depois de uma escrita pelo painel: esquece os caches que ela tocou (forget) e relê o Multica já.
function refreshNow(kind, id) {
  forget(kind, id);
  boostUntil = Math.max(boostUntil, Date.now() + 30_000);
  return refreshSoon(0);
}
// Le tableau change une carte à la fois, parfois plusieurs de suite : une seule relecture, après la
// dernière, et sans oublier les tâches planifiées ni les équipes, qui n'ont pas bougé.
let settling = null; // { timer, done, go } : la relecture à venir
function refreshSoon(ms = 1200) {
  writes++;
  forceTodo = true;
  boostUntil = Math.max(boostUntil, Date.now() + 10_000);
  if (!settling) (settling = {}), (settling.done = new Promise((ok) => (settling.go = ok)));
  clearTimeout(settling.timer);
  settling.timer = setTimeout(() => {
    const { go } = settling;
    settling = null;
    go(poll({ full: true }));
  }, ms);
  return settling.done;
}
/** Attend que l'état montre ce qui vient d'être écrit (quinze secondes au plus). */
const upToDate = () => Promise.race([settling?.done ?? (caughtUp < writes ? poll({ full: true }) : null), new Promise((r) => setTimeout(r, 15_000).unref())]);
/** Une tenue, un échec archivé : Multica n'en sait rien, les pages suffisent. back : un échec revient dans la liste « À toi de jouer ». */
function onLocal({ back = false } = {}) {
  broadcast();
  if (back) askTodo(true);
}
function onStart(agentId, label) {
  markStarting(agentId, label);
}
// Disparo de tarefa agendada: o agente vem do snapshot.
function onScheduleStart(scheduleId) {
  const s = snapshot?.schedules.find((x) => x.id === scheduleId);
  if (s?.agentId) markStarting(s.agentId, `⏰ ${s.title}`);
}
const meetings = createMeetings({ multica, file: MEETING_FILE, onStart, onChange: () => (broadcast(), void refreshSoon()), initial: DEMO ? demoMeetings() : [], nameOf, tz: TIMEZONE, categoryOf: (key) => statuses.list().find((s) => s.key === key)?.category ?? key, busy: () => (snapshot?.agents ?? []).flatMap((a) => a.work.map((w) => w.issue?.id)) });
await meetings.load();
const history = createHistory({ multica, redact: mask, getSnapshot: () => snapshot, today, calm: () => !presence.watched });
const board = createBoard({ multica, clean: mask, onChange: refreshSoon });
const files = createFiles({ multica, closed: DEMO && !DEMO_WRITE });
const ticket = createTicket({ multica, files, clean: mask, linked: () => Boolean(line), onChange: refreshSoon, onStart });
if (wantsDesktop && !DESKTOP) console.log("DESKTOP_NOTIFY ignoré : pas d’écran sur cette machine. Les notifications passent par le navigateur et le téléphone.");
const login = createLogin({ port: PORT, file: dataFile("sessions.json", "SESSION_FILE"), onLogout: () => emit(": fin\n\n") });
await login.load();
const handleActions = createActions({ multica, login, onChange: (kind, id) => (board.heard([kind]), refreshNow(kind, id)), onLocal, onTouched: (kind) => (kind && forget(kind), refreshSoon()), onStart, onScheduleStart, acks, looks, talks: createNotes(DEMO ? null : dataFile("talks.json", "TALK_FILE")), meetings, history, manage: createManage({ multica, redact: mask }), statuses, demo: DEMO, openRead: readOpenRead(process.env.OPEN_READ, HOST, process.env.ADMIN_PASSWORD_HASH), allowedHosts: ALLOWED_HOSTS, files, link: () => line, more: [ticket, files, board, chats, answers, createFind({ multica, clean: mask }), todo, notifier, push, reminder, usage, day, createWeather({ demo: DEMO })] });
await looks.load();
await acks.load();

const serve = createStatic({ dir: PUBLIC_DIR, shape: brand, page, longCache: (name) => /^models[\\/]/.test(name) && "private, max-age=3600, stale-while-revalidate=604800" }); // un modèle changé arrive à l'ouverture d'après

const HOSTS = guardedHosts({ allowed: ALLOWED_HOSTS, host: HOST, open: !DEMO && !login.enabled, publicUrl: process.env.PUBLIC_URL });
/** Répond à une demande. Ce qu'elle lève est rattrapé par createServer : personne ne doit pouvoir éteindre le bureau. */
async function answer(req, res) {
  for (const [k, v] of Object.entries(SAFE_HEADERS)) res.setHeader(k, v);
  if (!hostAllowed(req.headers.host, HOSTS)) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    return res.end(`Adresse non autorisée. Si c’est bien celle de ton bureau, ajoute ce nom à ALLOWED_HOSTS dans ses réglages, puis redémarre-le. Voir ${new URL(guideUrl("reglages", DOCS)).href}`);
  }
  lastVisit = Date.now();
  if (!URL.canParse(req.url, "http://x")) return res.writeHead(400, { "content-type": "text/plain; charset=utf-8" }).end("Adresse illisible.");
  const url = new URL(req.url, "http://x");
  // Nada deste site deve aparecer em buscadores.
  res.setHeader("X-Robots-Tag", ROBOTS);
  if (url.pathname === "/robots.txt") {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    return res.end("User-agent: *\nDisallow: /\n");
  }
  // Site inteiro atrás de senha: sem sessão, só a tela de login e as rotas de login.
  if (handleActions.enabled && !handleActions.sessionOk(req)) {
    if (["/api/login", "/api/me", "/api/logout"].includes(url.pathname)) {
      if (await handleActions(req, res, url)) return;
    }
    // Ni données ni code : l'icône et le nom, pour l'écran d'accueil d'un téléphone pas encore connecté.
    if ((url.pathname.startsWith("/brand/") && /\.(png|jpg|svg)$/.test(url.pathname)) || url.pathname === "/manifest.webmanifest") {
      if (await serve(req, res, url.pathname.slice(1))) return;
      return res.writeHead(404).end();
    }
    if (url.pathname.startsWith("/api/")) {
      res.writeHead(401, { "content-type": "application/json", "cache-control": "no-store" });
      return res.end(JSON.stringify({ error: "Connecte-toi." }));
    }
    if (/\.(js|css|png|jpg|svg|json|map|glb)$/.test(url.pathname)) return res.writeHead(401).end();
    const body = brand(await readFile(LOGIN_PAGE), "login.html");
    res.writeHead(200, { ...page(body), "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    return res.end(body);
  }
  if (url.pathname === "/login") {
    res.writeHead(302, { location: "/" });
    return res.end();
  }
  if (url.pathname === "/api/office") {
    // watch=1 : une page sans flux en direct, qui compte comme quelqu'un qui regarde.
    if (url.searchParams.get("watch") === "1" && presence.seen()) wake();
    // now=1 : le bouton « Réessayer » du bandeau. Une lecture au plus toutes les 3 secondes.
    if (url.searchParams.get("now") === "1" && !within(retriedAt, 3000)) {
      retriedAt = Date.now();
      await poll({ full: true });
    }
    // after=1 : juste après une action. L'état d'avant l'écriture effacerait ce que la page vient d'afficher.
    if (url.searchParams.get("after") === "1") await upToDate();
    // O visual vem do arquivo na hora (não espera a próxima leitura do Multica).
    return sendJson(res, snapshot ? 200 : 503, officeBody());
  }
  if (url.pathname === "/api/events") {
    const calm = url.searchParams.get("calm") === "1", browser = /^[a-z0-9]{8,32}$/.exec(url.searchParams.get("nav") ?? "")?.[0] ?? null;
    makeRoom(browser);
    const client = Object.assign(openStream(req, res), { session: login.sessionOf(req), browser, calm });
    client.write("retry: 3000\n\n");
    client.write(snapshot ? `data: ${JSON.stringify(officeBody())}\n\n` : `event: health\ndata: ${JSON.stringify(health.of())}\n\n`);
    clients.add(client);
    // calm=1 : la page est cachée depuis longtemps, elle reste prévenue mais n'accélère pas les lectures.
    // idle=1 : elle est affichée, mais personne n'y touche depuis dix minutes.
    if (presence.join(res, { calm, idle: url.searchParams.get("idle") === "1" })) wake();
    res.on("close", () => (clients.delete(client), presence.leave(res)));
    return;
  }
  if (url.pathname === "/api/verses" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    return res.end(JSON.stringify(await translation.read()));
  }
  // Des nombres déjà présents dans /api/office pour le mois en cours : même accès.
  if (url.pathname === "/api/garden" && req.method === "GET") {
    const [status, body] = garden.answer(url.searchParams.get("month"));
    res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
    return res.end(JSON.stringify(body));
  }
  if (!PHONE_APP && url.pathname === "/sw.js") {
    res.writeHead(200, { "content-type": TYPES[".js"], "cache-control": "no-store" });
    return res.end(GOODBYE);
  }
  if (await catNames.handle(req, res, url.pathname, mayName)) return;
  if (await handleActions(req, res, url)) return;
  try {
    if (await serve(req, res, url.pathname === "/" ? "index.html" : url.pathname.slice(1))) return;
    res.writeHead(404).end("introuvable");
  } catch (e) {
    console.error(`[${new Date().toISOString()}] ${url.pathname} : ${e.message}`);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
}

createServer((req, res) => {
  const act = req.method !== "GET" && req.method !== "HEAD";
  if (act && stopping) return sendJson(res, 503, { error: "Le bureau redémarre. Réessaie dans un instant." });
  if (act) acting++;
  return answer(req, res).catch((e) => {
    console.error(`[${new Date().toISOString()}] demande abandonnée : ${e.message}`);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }).finally(() => act && acting--);
}).on("error", (e) => {
  const at = `http://${isLoopback(HOST) ? "localhost" : HOST}`;
  console.error({
    EADDRINUSE: `Le port ${PORT} est déjà utilisé. Le bureau tourne peut-être déjà : ouvre ${at}:${PORT}, ou choisis un autre port avec PORT=${PORT + 1}.`,
    EACCES: `Le port ${PORT} est réservé au système. Choisis un nombre au-dessus de 1023, par exemple PORT=3050.`,
    EADDRNOTAVAIL: `L’adresse HOST=${HOST} n’est pas celle de cette machine. Écris 127.0.0.1 pour cet ordinateur seul, ou 0.0.0.0 pour tout le réseau.`,
  }[e.code] ?? `Le bureau n’a pas pu démarrer sur ${HOST}:${PORT} : ${e.message}`);
  process.exit(1);
}).listen(PORT, HOST, function () {
  console.log(`Bureau des agents sur http://${HOST}:${this.address().port} (version ${RELEASE.replace(/[()]/g, "")}, profil ${PROFILE}, statuts toutes les ${FAST_SECONDS}s, lecture complète toutes les ${POLL_SECONDS}s)${DEMO ? " · MODE DÉMONSTRATION" : ""}`);
  if (!DEMO && !login.enabled && !isLoopback(HOST)) console.error("Attention : le bureau est ouvert au réseau sans mot de passe. Toute personne qui atteint cette adresse voit les agents et les titres des tickets. Ajoute ADMIN_PASSWORD_HASH, ou écoute sur HOST=127.0.0.1.");
  poll().then(() => fastPoll());
  serve.survey().then(broadcast, (e) => console.error(`fichiers de l’interface : ${e.message}`));
  const look = () => readVersion(multica).then((v) => health.knows(v));
  look();
  setInterval(look, 6 * 60 * 60_000).unref();
  if (!DEMO) connect();
});
