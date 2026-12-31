// Histórico e ações sobre os agentes, só para quem fez login.
//
// Login: uma senha de administrador (ver login.mjs). Sem ela, tudo aqui
// responde 403 e o painel continua só de leitura. Toda escrita exige também
// o cabeçalho X-Painel (barra CSRF de formulários de fora).

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAdmin } from "./admin.mjs";
import { READ_ONLY, createCatalog } from "./catalog.mjs";
import { refusedIn, sendKey, withExtras } from "./cli.mjs";
import { hostAllowed, readHosts, relayed } from "./config.mjs";
import { GONE, OLD_PAGE, explain } from "./health.mjs";
import { createLogin } from "./login.mjs";
import { mask } from "./mask.mjs";
import { BASE_STATUSES } from "./statuses.mjs";
import { sendJson } from "./static.mjs";

const FOOTER = "\n\n---\n_Envoyé depuis le panneau Bureau des agents._";

export { hashPassword } from "./login.mjs";

export function createActions({ multica, redact: clean = mask, onChange, onLocal = () => {}, onTouched = () => {}, onStart = () => {}, onScheduleStart = () => {}, acks, looks, talks, meetings = null, history = null, manage = null, statuses = BASE_STATUSES, demo = false, openRead = false, allowedHosts = null, files = null, link = () => null, more = [], login = createLogin() }) {
  const passwordHash = login.enabled;
  const sessionOk = (req) => Boolean(login.sessionOf(req));
  const send = sendJson;

  async function readJson(req) {
    let size = 0;
    const chunks = [];
    for await (const c of req) {
      size += c.length;
      if (size > 256 * 1024) throw Object.assign(new Error("C’est trop long pour partir en une fois. Raccourcis ton texte, ou joins un fichier."), { status: 413 });
      chunks.push(c);
    }
    if (!chunks.length) return {};
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {}
    if (!body || typeof body !== "object") throw Object.assign(new Error("Cette demande est illisible. Recharge la page, puis réessaie."), { status: 400 });
    req.keyed = sendKey(body.again).length > 0;
    return body;
  }

  /** Roda a CLI com um arquivo temporário (descrição/comentário) e apaga depois. */
  async function withTempFile(content, fn) {
    const dir = await mkdtemp(join(tmpdir(), "painel-"));
    const file = join(dir, "texto.md");
    try {
      await writeFile(file, content, "utf8");
      return await fn(file);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  const issueSummary = (i) => ({ id: i.id, identifier: i.identifier, title: clean(i.title), status: i.status, updatedAt: i.updated_at });

  async function activity(agentId) {
    const [runs, issues] = await Promise.all([
      multica(["agent", "tasks", agentId, "--limit", "15"]),
      multica(["issue", "list", "--assignee-id", agentId, "--limit", "20", "--sort", "created_at", "--direction", "desc",
        "--fields", "id,identifier,title,status,updated_at,project_id,creator_type,creator_id"]),
    ]);
    const list = issues.issues ?? [];
    const byId = new Map(list.map((i) => [i.id, i]));
    const runRows = await Promise.all(
      (Array.isArray(runs) ? runs : []).map(async (r) => {
        let issue = r.issue_id ? byId.get(r.issue_id) : null;
        if (r.issue_id && !issue) {
          issue = await multica(["issue", "get", r.issue_id]).catch(() => null);
        }
        return {
          id: r.id,
          status: r.status,
          kind: r.kind,
          issue: issue ? issueSummary(issue) : null,
          by: r.attribution?.initiator?.name ?? null,
          createdAt: r.created_at,
          startedAt: r.started_at,
          completedAt: r.completed_at,
          error: r.error ? clean(typeof r.error === "string" ? r.error : JSON.stringify(r.error)).slice(0, 400) : null,
          acked: acks?.has(r.id) ?? false,
        };
      }),
    );
    return { runs: runRows, issues: list.map((i) => ({ ...issueSummary(i), project: i.project_id ?? null, by: i.creator_id ? `${i.creator_type}:${i.creator_id}` : null })) };
  }

  const STEPS = 150;
  /** Les dernières étapes d'une exécution ; cut : combien d'étapes plus anciennes ne sont pas rendues. */
  async function messages(runId) {
    const raw = await multica(["issue", "run-messages", runId]);
    const all = Array.isArray(raw) ? raw : [];
    return { cut: Math.max(0, all.length - STEPS), messages: all.slice(-STEPS).map((m) => {
      if (m.type === "text") return { type: "text", seq: m.seq, at: m.created_at, text: clean(m.content).slice(0, 4000) };
      if (m.type === "tool_use") {
        const input = m.input?.command ?? m.input?.description ?? JSON.stringify(m.input ?? {});
        return { type: "tool", seq: m.seq, at: m.created_at, tool: m.tool, text: clean(input).slice(0, 600) };
      }
      if (m.type === "tool_result") return { type: "result", seq: m.seq, at: m.created_at, text: clean(m.output).slice(0, 1200) };
      return { type: m.type, seq: m.seq, at: m.created_at, text: "" };
    }) };
  }

  const RUNS = 12;
  /** `all` : ses cinquante derniers départs. Seuls les douze premiers lisent leur ticket : une commande chacun. */
  async function schedule(id, { canAct }, all = false) {
    const [got, runs] = await Promise.all([multica(["autopilot", "get", id]), multica(["autopilot", "runs", id, "--limit", "50"])]);
    const ap = got.autopilot ?? got, every = runs.runs ?? [];
    const rows = all ? every : every.slice(0, RUNS);
    const issues = await Promise.all(
      rows.slice(0, RUNS).map((r) => (r.issue_id ? multica(["issue", "get", r.issue_id]).catch(() => null) : null)),
    );
    return {
      worker: ap.assignee_id ? `${ap.assignee_type === "squad" ? "squad" : "agent"}:${ap.assignee_id}` : "",
      project: ap.project_id ?? "", subscribers: (ap.subscribers ?? []).map((x) => x.user_id).filter(Boolean),
      pauseReason: clean(ap.pause_reason ?? "").slice(0, 200), more: rows.length < every.length,
      description: clean(ap.description ?? "").slice(0, 40_000),
      titleTemplate: clean(ap.issue_title_template ?? ""),
      // Le texte exact, pour le modifier : masqué ou coupé, il écraserait l'original.
      ...(canAct ? { raw: { title: ap.title ?? "", description: ap.description ?? "", titleTemplate: ap.issue_title_template ?? "" } } : {}),
      runs: rows.map((r, i) => ({
        id: r.id,
        status: r.status,
        source: r.source,
        at: r.triggered_at ?? r.created_at,
        completedAt: r.completed_at,
        failure: r.failure_reason ? clean(r.failure_reason).slice(0, 300) : null,
        acked: acks?.has(r.id) ?? false,
        issue: issues[i] ? issueSummary(issues[i]) : null, issueId: r.issue_id ?? null,
      })),
    };
  }

  const ID = /^[0-9a-f-]{8,40}$/i;
  const catalog = createCatalog({ multica, clean, footer: FOOTER, onChange, files, link });
  /**
   * Lecture sans mot de passe (OPEN_READ) : seulement depuis cet ordinateur. Refusée si la requête
   * est relayée par un proxy, vient d'un autre site ou d'un nom de domaine inconnu.
   */
  const openReader = (req) =>
    openRead && !passwordHash && !relayed(req)
    && !["cross-site", "same-site"].includes(req.headers["sec-fetch-site"])
    && hostAllowed(req.headers.host, allowedHosts ?? readHosts("localhost"));
  const post = withExtras(multica);
  const admin = createAdmin({ multica, clean, readJson, send, withTempFile, issueSummary, onChange, onLocal, onStart, acks, looks, talks });

  /** Retorna true se tratou a requisição. */
  // O servidor usa isto para trancar o site inteiro atrás do login.
  handle.sessionOk = sessionOk;
  handle.enabled = passwordHash;
  return handle;

  async function handle(req, res, url) {
    const path = url.pathname;
    if (!path.startsWith("/api/") || path === "/api/office") return false;
    try {
      // Demonstração: tudo aberto para ver; a CLI simulada recusa qualquer escrita.
      if (path === "/api/me") return send(res, 200, demo ? { enabled: true, auth: true, demo: true } : { enabled: passwordHash, auth: sessionOk(req), read: openReader(req) }), true;

      if (path === "/api/login" && req.method === "POST") {
        if (!passwordHash) return send(res, 403, { error: "Ce bureau n’a pas encore de mot de passe. Sur son ordinateur, lance « node server.mjs --hash-password » et suis le guide." }), true;
        const tried = await login.attempt(req, (await readJson(req))?.password);
        if (!tried.ok) return send(res, tried.status, { error: tried.error }, tried.after ? { "retry-after": tried.after } : {}), true;
        return send(res, 200, { auth: true }, { "set-cookie": login.open(req) }), true;
      }

      if (path === "/api/logout" && req.method === "POST") {
        return send(res, 200, { auth: false }, { "set-cookie": await login.close(req) }), true;
      }

      const session = demo || sessionOk(req);
      const reader = !session && req.method === "GET" && openReader(req);
      const access = { canRead: session || openReader(req), canAct: session, reason: passwordHash ? "Connecte-toi pour agir" : READ_ONLY };
      // Les menus de la vue « Multica » ne contiennent aucune donnée : ils s'affichent toujours.
      if (!session && !reader && !(req.method === "GET" && path === "/api/catalog")) return send(res, 401, { error: openReader(req) ? `${READ_ONLY}.` : "Connecte-toi." }), true;
      if (req.method !== "GET" && req.headers["x-painel"] !== "1") return send(res, 403, { error: OLD_PAGE }), true;

      let m;
      if ((m = /^\/api\/agents\/([^/]+)\/activity$/.exec(path)) && req.method === "GET") {
        if (!ID.test(m[1])) return send(res, 400, { error: GONE }), true;
        return send(res, 200, await activity(m[1])), true;
      }
      if ((m = /^\/api\/runs\/([^/]+)\/messages$/.exec(path)) && req.method === "GET") {
        if (!ID.test(m[1])) return send(res, 400, { error: GONE }), true;
        return send(res, 200, await messages(m[1])), true;
      }
      if ((m = /^\/api\/schedules\/([^/]+)$/.exec(path)) && req.method === "GET") {
        if (!ID.test(m[1])) return send(res, 400, { error: GONE }), true;
        return send(res, 200, await schedule(m[1], access, url.searchParams.has("all"))), true;
      }
      if ((m = /^\/api\/schedules\/([^/]+)\/trigger$/.exec(path)) && req.method === "POST") {
        if (!ID.test(m[1])) return send(res, 400, { error: GONE }), true;
        await multica(["autopilot", "trigger", m[1]]).catch((e) => {
          throw /not active/i.test(`${e.stderr ?? ""} ${e.message}`) ? Object.assign(new Error("Cette tâche est en pause. Reprends-la d’abord."), { status: 409 }) : e;
        });
        onScheduleStart(m[1]);
        onTouched();
        return send(res, 200, { ok: true }), true;
      }
      if ((m = /^\/api\/schedules\/([^/]+)\/status$/.exec(path)) && req.method === "POST") {
        const { status } = await readJson(req);
        if (!ID.test(m[1]) || !["active", "paused"].includes(status)) return send(res, 400, { error: "Ce changement n’est plus possible. Actualise la page." }), true;
        await multica(["autopilot", "update", m[1], "--status", status]);
        onTouched();
        return send(res, 200, { ok: true }), true;
      }
      if ((m = /^\/api\/agents\/([^/]+)\/task$/.exec(path)) && req.method === "POST") {
        const { title, prompt, files: joined = [] } = await readJson(req);
        if (!ID.test(m[1]) || !String(title ?? "").trim() || !String(prompt ?? "").trim()) {
          return send(res, 400, { error: "Indique un titre et des consignes." }), true;
        }
        const create = (paths) => withTempFile(String(prompt) + FOOTER, (file) =>
          multica(["issue", "create", "--title", String(title).slice(0, 200), "--description-file", file, "--allow-external-file",
            "--assignee-id", m[1], "--status", "todo", ...paths.map((p) => `--attachment=${p}`)]),
        );
        const issue = files && joined.length ? await files.use(joined, create) : await create([]);
        onStart(m[1], `${issue.identifier ?? ""} ${String(title).slice(0, 80)}`.trim());
        onTouched();
        return send(res, 200, { issue: issueSummary(issue) }), true;
      }
      if ((m = /^\/api\/issues\/([^/]+)\/comment$/.exec(path)) && req.method === "POST") {
        const { text, agentId, agentName, again } = await readJson(req);
        if (!ID.test(m[1]) || !String(text ?? "").trim()) return send(res, 400, { error: "Écris la consigne." }), true;
        // A menção é o que acorda o agente: comentário sem menção não dispara run.
        const mention = agentId && ID.test(agentId) ? `[@${String(agentName ?? "agent").replace(/[[\]]/g, "")}](mention://agent/${agentId}) ` : "";
        const refused = refusedIn(await withTempFile(mention + String(text) + FOOTER, (file) =>
          post(["issue", "comment", "add", m[1], "--content-file", file, "--allow-external-file"], sendKey(again)),
        )).includes(agentId);
        if (mention && !refused) onStart(agentId, "Répond à un commentaire");
        onTouched();
        return send(res, 200, { ok: true, ...(refused ? { refused } : {}) }), true;
      }
      if ((m = /^\/api\/runs\/([^/]+)\/cancel$/.exec(path)) && req.method === "POST") {
        if (!ID.test(m[1])) return send(res, 400, { error: GONE }), true;
        await multica(["issue", "cancel-task", m[1]]);
        onTouched("run");
        return send(res, 200, { ok: true }), true;
      }
      // Cette exécution-là, par l'agent qui l'a faite ; « rerun » d'un ticket relance son responsable du moment.
      if ((m = /^\/api\/runs\/([^/]+)\/rerun$/.exec(path)) && req.method === "POST") {
        if (!ID.test(m[1])) return send(res, 400, { error: GONE }), true;
        await multica(["issue", "rerun-task", m[1]]);
        onTouched();
        return send(res, 200, { ok: true }), true;
      }
      if ((m = /^\/api\/issues\/([^/]+)\/rerun$/.exec(path)) && req.method === "POST") {
        if (!ID.test(m[1])) return send(res, 400, { error: GONE }), true;
        await multica(["issue", "rerun", m[1]]);
        onTouched();
        return send(res, 200, { ok: true }), true;
      }
      if ((m = /^\/api\/issues\/([^/]+)\/status$/.exec(path)) && req.method === "POST") {
        const { status, noStart } = await readJson(req);
        if (!ID.test(m[1]) || !statuses.has(status)) return send(res, 400, { error: "Ce changement n’est plus possible. Actualise la page." }), true;
        await multica(["issue", "status", m[1], status, ...(noStart === true ? ["--no-start"] : [])]);
        onTouched();
        return send(res, 200, { ok: true }), true;
      }
      if (meetings && (await meetings.handle(req, res, path, { readJson, send, withTempFile, clean }))) return true;
      if (history && (await history.handle(req, res, path, url, { send }))) return true;
      for (const m of more) if (await m.handle(req, res, path, url, { readJson, send, clean, withTempFile, access })) return true;
      if (manage && (await manage.handle(req, res, path, url, { readJson, send }))) return true;
      if (await catalog.handle(req, res, path, url, { readJson, send, withTempFile, access })) return true;
      if (await admin(req, res, path, { masked: reader })) return true;
      return send(res, 404, { error: OLD_PAGE }), true;
    } catch (e) {
      // Jamais la ligne de commande, que Node met dans le message : un réglage secret peut s'y trouver.
      const raw = e.cmd === undefined ? e.message : e.stderr?.trim() || `la commande a échoué (code ${e.code ?? "inconnu"}${e.killed ? ", délai dépassé" : ""})`;
      console.error(`[${new Date().toISOString()}] ${req.method} ${path}: ${clean(raw).slice(0, 500)}`);
      const { status, ...told } = explain(e, { clean, wrote: req.method !== "GET", keyed: req.keyed });
      return send(res, status, told), true;
    }
  };
}
