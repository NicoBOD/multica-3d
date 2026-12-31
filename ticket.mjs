// La fiche ticket complète : tout ce qu'il faut pour travailler sur un ticket sans ouvrir Multica.
// Lectures et réponses seulement ; changer un champ passe par les actions déjà contrôlées de
// catalog.mjs. Une option que la CLI installée ne connaît pas est retirée, puis la commande repart.

import { answerOf, offersOf, questionOf } from "./answers.mjs";
import { ID, bad, block, oneLine } from "./catalog-json.mjs";
import { FILE_ID } from "./files.mjs";

const KEY = /^[A-Z][A-Z0-9]{1,9}-\d{1,7}$/;
const LIVE = new Set(["queued", "dispatched", "running", "waiting_local_directory", "pending"]);
export const FOOTER = "\n\n---\n_Envoyé depuis le panneau Bureau des agents._";
const MAX_TEXT = 60_000, MAX_RUNS = 60, MAX_STEPS = 400, MAX_EVENTS = 200;
const list = (res, ...keys) => (Array.isArray(res) ? res : (keys.map((k) => res?.[k]).find(Array.isArray) ?? []));
const ref = (v) => {
  if (!ID.test(v ?? "") && !KEY.test(v ?? "")) throw bad("Ticket invalide.");
  return v;
};

/**
 * Les adresses des fichiers joints deviennent « /api/attachments/<id>/download », que la page sait
 * afficher : celles de Multica ne s'ouvrent pas sans son propre compte.
 */
export function localLinks(text, files) {
  let s = String(text ?? "");
  for (const f of files ?? []) {
    for (const u of [f.markdown_url, f.url]) if (u && u.length > 8 && FILE_ID.test(f.id ?? "")) s = s.split(u).join(`/api/attachments/${f.id}/download`);
  }
  return s;
}
/** Ce que le bureau ajoute lui-même en bas d'un message : dit par une pastille, pas répété dans le texte. */
export function unsigned(text) {
  const s = String(text ?? ""), at = s.lastIndexOf(FOOTER.trim());
  return at >= 0 && !s.slice(at + FOOTER.trim().length).trim() ? { text: s.slice(0, at).trimEnd(), here: true } : { text: s, here: false };
}
/** Agents et équipes mentionnés dans un texte : ce sont eux que Multica réveille. */
export const mentioned = (text) => [...String(text ?? "").matchAll(/\]\(mention:\/\/(agent|squad|member)\/([0-9a-f-]{8,40})\)/gi)].map(([, type, id]) => ({ type, id }));

export function createTicket({ multica: cli, clean = (t) => String(t ?? ""), files = null, linked = () => false, onChange = () => {}, onStart = () => {}, ttlMs = 60_000, now = () => Date.now() }) {
  // ---------- options que cette CLI ne connaît pas ----------
  const unknown = new Set();
  /** `extras` : des options utiles mais récentes. Refusée avant tout envoi, la commande repart sans elle. */
  async function multica(args, extras = []) {
    const flagOf = (x) => x.split("=")[0];
    for (;;) {
      const more = extras.filter((x) => !unknown.has(`${args[0]} ${args[1]} ${flagOf(x)}`));
      try {
        return await cli([...args, ...more]);
      } catch (e) {
        const flag = /unknown flag: (--[a-z-]+)/.exec(String(e.stderr || e.message))?.[1];
        if (!flag || !more.some((x) => flagOf(x) === flag)) throw e;
        unknown.add(`${args[0]} ${args[1]} ${flag}`);
      }
    }
  }

  // ---------- noms, propriétés : gardés une minute ----------
  const kept = new Map();
  function lookup(key, args) {
    const hit = kept.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const value = Promise.resolve(cli(args)).catch((e) => (kept.delete(key), Promise.reject(e)));
    kept.set(key, { at: now(), value });
    return value;
  }
  const soft = (p, other) => Promise.resolve(p).catch(() => other);
  const name = (s) => clean(oneLine(s ?? "")).slice(0, 120);

  /** Toutes les personnes que l'on peut nommer : agents, équipes, membres, et qui est connecté. */
  async function people() {
    const [agents, squads, members, me] = await Promise.all([
      soft(lookup("agents", ["agent", "list", "--include-archived"]), []), soft(lookup("squads", ["squad", "list"]), []),
      soft(lookup("members", ["workspace", "member", "list"]), []), soft(lookup("me", ["user", "profile", "get"]), null),
    ]);
    const one = (type, x, id = x.id) => ({ type, id, name: name(x.name), ...(x.archived_at ? { gone: true } : {}) });
    return {
      people: [...list(agents, "agents").map((a) => one("agent", a)), ...list(squads, "squads").map((s) => one("squad", s)), ...list(members, "members").map((m) => one("member", m, m.user_id ?? m.id))].filter((p) => p.id && p.name),
      me: me?.user_id ?? me?.id ?? null,
    };
  }

  // ---------- mise en forme ----------
  const file = (f) => ({ id: f.id, name: name(f.filename) || "fichier", type: String(f.content_type ?? "").slice(0, 80), size: Number(f.size_bytes) || 0 });
  const filesOf = (x) => (x?.attachments ?? []).filter((f) => FILE_ID.test(f?.id ?? "")).slice(0, 50).map(file);
  const who = (type, id) => (type && id ? { type, id } : null);
  const small = (i) => ({
    id: i.id, identifier: i.identifier ?? null, title: clean(i.title ?? "").slice(0, 300), status: i.status ?? null, priority: i.priority ?? "none",
    who: who(i.assignee_type, i.assignee_id), ...(i.via ? { via: i.via } : {}), ...(i.closed ? { closed: true } : {}),
  });
  const run = (r) => ({
    id: r.id, agentId: r.agent_id, kind: r.kind ?? null, status: r.status, live: LIVE.has(r.status), createdAt: r.created_at, startedAt: r.started_at ?? r.dispatched_at ?? null, completedAt: r.completed_at ?? null,
    error: clean(r.failure_reason || (typeof r.error === "string" ? r.error : r.error?.message) || "").slice(0, 600) || null,
    trigger: clean(r.trigger_summary ?? "").slice(0, 300) || null, by: r.attribution?.initiator?.name ? name(r.attribution.initiator.name) : null,
    ...(typeof r.can_supplement === "boolean" ? { canGuide: r.can_supplement } : {}),
  });

  function issueOf(i, { canAct }) {
    return {
      ...small(i), description: clean(localLinks(i.description, i.attachments)), files: filesOf(i), creator: who(i.creator_type, i.creator_id),
      parentId: i.parent_issue_id ?? null, projectId: i.project_id ?? null, stage: i.stage ?? null, start: i.start_date?.slice(0, 10) ?? null, due: i.due_date?.slice(0, 10) ?? null,
      createdAt: i.created_at ?? null, updatedAt: i.last_activity_at ?? i.updated_at ?? null, revision: i.description_revision ?? null,
      labels: (i.labels ?? []).map((l) => ({ id: l.id, name: name(l.name), color: l.color })), props: i.properties ?? {},
      waits: (i.blocked_by ?? []).map((b) => (typeof b === "string" ? { id: b } : small(b))), blocks: (i.blocking ?? []).map(small), duplicateOf: i.duplicate_of ? small(i.duplicate_of) : null,
      // Le texte exact, pour le modifier : masqué, il écraserait l'original.
      ...(canAct ? { raw: { title: i.title ?? "", description: i.description ?? "" } } : {}),
    };
  }
  const comment = (c, { canAct, me, asked }) => {
    // Une question ou des boutons : Multica en ajoute une copie en texte, inutile quand on les dessine.
    const ask = questionOf(c, clean), said = answerOf(c, asked?.get(c.question_answer?.question_comment_id), clean), offers = offersOf(c);
    const { text, here } = unsigned(ask ? c.question.text : said ? "" : offers.length && typeof c.reply_actions_text === "string" ? c.reply_actions_text : c.content);
    return {
      id: c.id, at: c.created_at, who: who(c.author_type, c.author_id), parent: c.parent_id ?? null, text: clean(localLinks(text.replace(/^\s*\/note\s+/i, ""), c.attachments)).slice(0, 80_000), files: filesOf(c),
      revision: c.revision ?? null, ...(here ? { here } : {}), ...(/^\s*\/note\b/i.test(c.content ?? "") ? { note: true } : {}), ...(c.deleted_at ? { deleted: true } : {}), ...(c.pinned_at ? { pinned: true } : {}), ...(c.resolved_at ? { resolved: true } : {}),
      ...(c.question_open || ask?.state === "open" ? { question: true } : {}), ...(ask ? { ask } : {}), ...(said ? { said } : {}), ...(offers.length ? { offers } : {}), ...(!ask && c.updated_at && c.updated_at !== c.created_at ? { edited: true } : {}),
      ...(canAct && me && c.author_type === "member" && c.author_id === me ? { raw: c.content } : {}),
    };
  };

  // ---------- lectures ----------
  const threads = (n) => Math.min(500, Math.max(10, Math.floor(Number(n)) || 25));
  /** Le ticket, sa discussion et ses exécutions : ce qui bouge. */
  async function read(id, { recent, access }) {
    const n = threads(recent);
    const [issue, comments, runs, { me }] = await Promise.all([
      cli(["issue", "get", id]), soft(multica(["issue", "comment", "list", id, `--recent=${n}`], ["--full"]), null), soft(cli(["issue", "runs", id]), null), people(),
    ]);
    if (issue.labels === undefined) issue.labels = list(await soft(cli(["issue", "label", "list", issue.id]), []), "labels");
    const all = list(comments, "comments").filter((c) => c.type !== "system"), asked = new Map(all.map((c) => [c.id, questionOf(c, clean)]).filter(([, q]) => q));
    return {
      issue: issueOf(issue, access), comments: all.map((c) => comment(c, { ...access, me, asked })), linked: linked(), commentsError: comments === null,
      // La limite compte les discussions, pas les messages : autant de discussions que demandé, il y en a sans doute d'autres.
      more: all.filter((c) => !c.parent_id).length >= n && n < 500, full: n >= 500 && all.filter((c) => !c.parent_id).length >= n,
      runs: list(runs, "runs", "tasks").slice(0, MAX_RUNS).map(run), runsMore: Math.max(0, list(runs, "runs", "tasks").length - MAX_RUNS), runsError: runs === null,
    };
  }
  /** Ce qui change peu et se lit après : parent, sous-tickets, pull requests, flux du projet, consommation. */
  async function around(id) {
    const issue = await cli(["issue", "get", id, "--fields=id,parent_issue_id,project_id"]);
    const [parent, children, prs, defs, flow, usage, statuses] = await Promise.all([
      ID.test(issue.parent_issue_id ?? "") ? soft(cli(["issue", "get", issue.parent_issue_id, "--fields=id,identifier,title,status"]), null) : null,
      soft(cli(["issue", "children", id]), null), soft(cli(["issue", "pull-requests", id]), []), soft(lookup("properties", ["property", "list"]), []),
      ID.test(issue.project_id ?? "") ? soft(lookup(`flow:${issue.project_id}`, ["project", "workflow", "get", issue.project_id]), null) : null,
      soft(cli(["issue", "usage", id]), null), soft(lookup("statuses", ["issue-status", "list"]), []),
    ]);
    // Hors projet, c'est le flux par défaut qui dit les statuts possibles, comme dans le tableau.
    const usual = issue.project_id ? null : list(await soft(lookup("workflows", ["workflow", "list"]), []), "workflows").find((w) => w.is_default);
    const stepsOf = (w) => w?.workflow?.steps ?? w?.steps ?? [], allowed = stepsOf(flow ?? usual).map((s) => s.status_key).filter(Boolean);
    const step = (s) => ({ status: s.status_key, handler: s.handler?.id ? { type: s.handler.type, id: s.handler.id } : null });
    return {
      parent: parent ? small(parent) : null,
      children: children && [...list(children, "stages").flatMap((s) => list(s, "issues", "children").map((i) => ({ ...small(i), stage: s.stage ?? null }))), ...list(children, "unstaged", "issues").map(small)],
      prs: list(prs, "pull_requests").map((p) => ({ number: p.number, title: clean(p.title ?? "").slice(0, 200), state: String(p.state ?? "").slice(0, 20), url: /^https?:\/\//.test(p.html_url ?? p.url ?? "") ? String(p.html_url ?? p.url).replace(/^(\w+:\/\/)[^/@]*@/, "$1").slice(0, 500) : null })),
      properties: list(defs, "properties").filter((p) => !p.archived && !p.archived_at).map((p) => ({ id: p.id, name: name(p.name), type: p.type, options: (p.config?.options ?? []).map((o) => ({ id: o.id, name: name(o.name), color: o.color ?? null })) })),
      flow: stepsOf(flow).map(step), allowed: allowed.length ? allowed : null,
      parked: list(statuses, "statuses").filter((s) => s.parks_agent ?? (s.category === "backlog")).map((s) => s.key),
      usage: usage ? { runs: usage.task_count ?? 0, input: usage.total_input_tokens ?? 0, output: usage.total_output_tokens ?? 0, cacheRead: usage.total_cache_read_tokens ?? 0 } : null,
    };
  }
  async function timeline(id) {
    const all = list(await cli(["issue", "timeline", id]), "timeline", "entries").filter((e) => e.type === "activity");
    return { cut: all.length > MAX_EVENTS, timeline: all.slice(-MAX_EVENTS)
      .map((e) => ({ at: e.created_at, action: e.action, who: who(e.actor_type, e.actor_id), name: e.actor_name ? name(e.actor_name) : null, from: e.details?.from ? clean(String(e.details.from)).slice(0, 80) : null, to: e.details?.to ? clean(String(e.details.to)).slice(0, 80) : null })) };
  }
  /** Les étapes d'une exécution, après un numéro donné : la page n'ajoute que les nouvelles. */
  async function steps(id, since) {
    const raw = list(await multica(["issue", "run-messages", id], since > 0 ? [`--since=${since}`] : []), "messages");
    const all = raw.filter((m) => (m.seq ?? 0) > since).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));
    const out = all.slice(-MAX_STEPS).map((m) => {
      const base = { seq: m.seq ?? 0, at: m.created_at ?? null };
      if (m.type === "tool_use") {
        const i = m.input ?? {};
        return { ...base, type: "tool", tool: String(m.tool ?? "outil").slice(0, 60), what: clean(String(i.description ?? i.file_path ?? i.path ?? i.query ?? i.pattern ?? i.url ?? "")).slice(0, 300), text: clean(String(i.command ?? (Object.keys(i).length ? JSON.stringify(i, null, 1) : ""))).slice(0, 3000) };
      }
      if (m.type === "tool_result") return { ...base, type: "result", text: clean(m.output ?? "").slice(0, 6000) };
      return { ...base, type: ["text", "thinking", "error"].includes(m.type) ? m.type : "other", text: clean(m.content ?? "").slice(0, 12_000) };
    });
    return { steps: out, last: all.at(-1)?.seq ?? since, cut: all.length > out.length };
  }

  /** Où en est une exécution sans ticket : elle n'est dite que dans la liste de son agent. null : elle n'y est plus. */
  async function stateOf(id, agent) {
    const r = list(await cli(["agent", "tasks", agent, "--limit", "60"]), "tasks", "runs").find((x) => x.id === id);
    return r ? run(r) : null;
  }

  // ---------- écrire ----------
  async function reply(id, body, withTempFile) {
    const text = block(String(body?.text ?? "")).trim();
    const parent = body?.parent ?? null, tokens = body?.files ?? [];
    if (!text && !tokens.length) throw bad("Écris un message ou joins un fichier.");
    if (text.length > MAX_TEXT) throw bad("Message trop long : joins plutôt un fichier.");
    if (parent !== null && !ID.test(parent)) throw bad("Discussion invalide.");
    const again = /^[0-9a-f]{32}$/.test(body?.again ?? "") ? [`--idempotency-key=${body.again}`] : [];
    const steer = body?.steer === true, note = body?.note === true && !steer;
    const send = (paths) => withTempFile(`${note ? "/note " : ""}${text}${FOOTER}`, (f) => multica([
      "issue", "comment", "add", id, `--content-file=${f}`, "--allow-external-file", ...(parent ? [`--parent=${parent}`] : []), ...(steer ? ["--steer-active"] : []), ...paths.map((p) => `--attachment=${p}`),
    ], again));
    const out = tokens.length ? await files.use(tokens, send) : await send([]);
    const outcomes = (out?.trigger_outcomes ?? []).map((o) => ({ type: o.target_type, id: o.target_id, status: String(o.status ?? "") }));
    const guided = outcomes.filter((o) => o.status === "steered").map((o) => o.id), refused = outcomes.filter((o) => o.status === "blocked").map((o) => o.id);
    if (!note) for (const m of mentioned(text)) if (m.type === "agent" && !guided.includes(m.id) && !refused.includes(m.id)) onStart(m.id, "Répond à un commentaire");
    onChange();
    return { ok: true, id: ID.test(out?.id ?? "") ? out.id : null, guided, refused, told: outcomes.length > 0 };
  }
  /** Des fichiers ajoutés en bas de la description. */
  async function attach(id, tokens) {
    if (!Array.isArray(tokens) || !tokens.length) throw bad("Choisis un fichier.");
    try {
      await files.use(tokens, (paths) => cli(["issue", "update", id, ...paths.map((p) => `--attachment=${p}`), "--allow-external-file"]));
    } catch (e) {
      if (/unknown flag/.test(String(e.stderr || e.message))) throw bad("Cette version de Multica ne sait pas ajouter un fichier à la description : joins-le à un commentaire.");
      throw e;
    }
    onChange();
    return { ok: true };
  }

  /** Routes /api/ticket/*. Rend true si la requête était pour ici. */
  async function handle(req, res, path, url, { readJson, send, withTempFile, access }) {
    if (!path.startsWith("/api/ticket/")) return false;
    const GET = req.method === "GET", say = (b) => (send(res, 200, b), true);
    let m;
    if (path === "/api/ticket/people" && GET) return say(await people());
    if ((m = /^\/api\/ticket\/run\/([^/]+)$/.exec(path)) && GET) {
      if (!ID.test(m[1])) throw bad("Exécution invalide.");
      const agent = url.searchParams.get("agent");
      if (agent !== null && !ID.test(agent)) throw bad("Agent invalide.");
      // L'état d'abord : une exécution dite finie a déjà toutes ses étapes quand on les lit.
      const state = agent === null ? {} : { run: await soft(stateOf(m[1], agent), undefined) };
      return say({ ...(await steps(m[1], Math.max(0, Math.floor(Number(url.searchParams.get("since"))) || 0))), ...state });
    }
    if ((m = /^\/api\/ticket\/([^/]+)(?:\/(around|timeline|comment|files))?$/.exec(path))) {
      const id = ref(m[1]);
      if (GET && !m[2]) return say(await read(id, { recent: url.searchParams.get("recent"), access }));
      if (GET && m[2] === "around") return say(await around(id));
      if (GET && m[2] === "timeline") return say(await timeline(id));
      if (req.method === "POST" && ["comment", "files"].includes(m[2])) {
        if (!access.canAct) throw Object.assign(new Error("Connecte-toi pour agir."), { status: 403 });
        const body = await readJson(req);
        return say(m[2] === "comment" ? await reply(id, body, withTempFile) : await attach(id, body?.files));
      }
    }
    return false;
  }

  return { handle };
}
