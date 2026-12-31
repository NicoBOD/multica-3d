// Administração pelo painel (só com login): editar agentes, skills, copiar,
// arquivar; conversa com o agente; chats do Multica; criar, editar e excluir
// tarefas agendadas e seus horários.
//
// Toda escrita passa pela CLI `multica`. Campos aceitos são uma lista
// fechada; segredos (env, MCP) não são lidos nem escritos por aqui.

import { GONE, explain } from "./health.mjs";
import { refusedIn, sendKey, withExtras } from "./cli.mjs";
import { TIMEZONE } from "./config.mjs";
import { createNotes } from "./store.mjs";
import { cronOk, splitTz } from "./public/cron.js";
import { isTool } from "./public/trade.js";

const ID = /^[0-9a-f-]{8,40}$/i;
const THINKING = new Set(["", "none", "off", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"]);
const CHAT_TITLE = "💬 Conversation depuis le panneau";
const TALK_MAX = 60_000, SHOWN = 8000; // Multica accepte 65 536 caractères par commentaire, la mention et la signature comprises
const FOOTER = "\n\n---\n_Envoyé depuis le panneau Bureau des agents._";

export function createAdmin({ multica, clean, readJson, send, withTempFile, issueSummary, onChange, onLocal = () => {}, onStart = () => {}, acks, looks, talks = createNotes() }) {
  /**
   * Multica a changé : le bureau le relit. On ne l'attend pas, la page redemandera l'état une fois la lecture faite ;
   * seule la création d'une tâche planifiée attend, car la page ouvre aussitôt sa fiche.
   */
  const changed = (kind, id) => Promise.resolve(onChange?.(kind, id)).catch(() => {});
  const ok = (res, body = { ok: true }) => send(res, 200, body);
  const bad = (res, msg) => send(res, 400, { error: msg });

  // ---------- agentes ----------

  async function details(id, masked = false) {
    const [a, runtimes, skills] = await Promise.all([
      multica(["agent", "get", id]),
      multica(["runtime", "list"]),
      multica(["skill", "list"]).catch(() => []),
    ]);
    const rts = Array.isArray(runtimes) ? runtimes : (runtimes.runtimes ?? []);
    const sk = Array.isArray(skills) ? skills : (skills.skills ?? []);
    return {
      agent: {
        id: a.id,
        name: a.name,
        description: a.description ?? "",
        instructions: masked ? clean(a.instructions ?? "") : (a.instructions ?? ""), // texto cru: só o administrador logado vê, para poder editar
        model: a.model ?? "",
        thinkingLevel: a.thinking_level ?? "",
        maxConcurrent: a.max_concurrent_tasks,
        permissionMode: a.permission_mode,
        // Ouvert à quelques-uns seulement : combien. Absent quand tout l'espace de travail peut l'appeler.
        guests: a.permission_mode === "public_to" && Array.isArray(a.invocation_targets) && !a.invocation_targets.some((t) => t.target_type === "workspace") ? a.invocation_targets.length : undefined,
        visibility: a.visibility,
        runtimeId: a.runtime_id,
        status: a.status,
        createdAt: a.created_at,
        updatedAt: a.updated_at,
        hasCustomEnv: Boolean(a.has_custom_env),
        envKeys: a.custom_env_key_count ?? 0,
        hasMcp: Boolean(a.mcp_config) || Boolean(a.mcp_config_redacted && a.mcp_config !== null),
        skills: (a.skills ?? []).map((s) => ({ id: s.id, name: s.name, enabled: s.enabled !== false })),
        starters: (a.conversation_starters ?? []).map((c) => ({ label: c.label, prompt: c.prompt })),
      },
      runtimes: rts.map((r) => ({ id: r.id, name: r.name, provider: r.provider, online: r.status === "online" })),
      workspaceSkills: sk.map((s) => ({ id: s.id, name: s.name, description: clean(s.description ?? "").slice(0, 200) })),
    };
  }

  async function updateAgent(id, body) {
    const args = ["agent", "update", id];
    const str = (k, name, flag, max) => {
      if (body[k] === undefined) return;
      const v = String(body[k]);
      if (v.length > max) throw Object.assign(new Error(`${name} : ${max} caractères au plus.`), { status: 400 });
      args.push(flag, v);
    };
    str("name", "Nom", "--name", 120);
    str("description", "Description", "--description", 2000);
    // Par un fichier : une ligne de commande a une limite (128 Kio sous Linux, bien moins sous Windows). Vide, l'option directe suffit.
    const instructions = body.instructions === undefined ? null : whole(body.instructions, "Consignes", 120_000);
    if (instructions === "") args.push("--instructions", "");
    str("model", "Modèle", "--model", 120);
    if (body.thinkingLevel !== undefined) {
      if (!THINKING.has(body.thinkingLevel)) throw Object.assign(new Error("Ce niveau de réflexion n’existe plus. Actualise la fiche et choisis-en un autre."), { status: 400 });
      args.push("--thinking-level", body.thinkingLevel);
    }
    if (body.maxConcurrent !== undefined) {
      const n = Number(body.maxConcurrent);
      if (!Number.isInteger(n) || n < 1 || n > 50) throw Object.assign(new Error("En même temps : écris un nombre de 1 à 50."), { status: 400 });
      args.push("--max-concurrent-tasks", String(n));
    }
    if (body.runtimeId !== undefined) {
      if (!ID.test(body.runtimeId)) throw Object.assign(new Error("Cette machine n’existe plus. Actualise la fiche et choisis-en une autre."), { status: 400 });
      args.push("--runtime-id", body.runtimeId);
    }
    if (body.permission !== undefined) {
      if (body.permission === "workspace") args.push("--permission-mode", "public_to", "--public-to-workspace");
      else if (body.permission === "private") args.push("--permission-mode", "private");
      else throw Object.assign(new Error("Qui peut l’appeler : choisis une valeur de la liste."), { status: 400 });
    }
    if (args.length === 3 && !instructions) throw Object.assign(new Error("Rien n’a changé."), { status: 400 });
    await (instructions ? withTempFile(instructions, (file) => multica([...args, "--instructions-file", file])) : multica(args));
  }

  // ---------- conversa pelo painel (issue com comentários) ----------

  const isTalk = (i) => String(i?.title ?? "").startsWith(CHAT_TITLE) && i.status !== "cancelled";
  const searched = new Set(); // agents sans conversation, même en cherchant : inutile de recommencer à chaque relecture
  /**
   * Le ticket de conversation d'un agent, entier, ou null : celui que le bureau a noté, sinon le dernier parmi ses 50
   * tickets les plus récents, sinon par son titre.
   */
  async function conversationIssue(agentId) {
    const known = await talks.get(agentId), issue = known && (await multica(["issue", "get", known]).catch(() => null));
    if (isTalk(issue)) return issue;
    const res = await multica(["issue", "list", "--assignee-id", agentId, "--limit", "50", "--sort", "created_at", "--direction", "desc",
      "--fields", "id,identifier,title,status"]);
    // Un ticket confié à un autre agent garde la conversation de celui qui l'a commencée.
    const free = async (list, ok = isTalk) => {
      for (const i of list ?? []) if (ok(i) && [null, agentId].includes(await talks.whose(i.id))) return i;
    };
    let found = await free(res.issues);
    if (!found && !searched.has(agentId)) {
      // Une panne ici ne doit pas faire ouvrir une seconde conversation quand on sait qu'il y en a une.
      const got = await multica(["issue", "search", "--limit=50", "--include-closed", "--", "Conversation depuis le panneau"]).catch((e) => (known ? Promise.reject(e) : null));
      found = await free(got?.issues, (i) => isTalk(i) && i.assignee_id === agentId);
      if (got && !found) searched.add(agentId);
    }
    if (!found) return null;
    await talks.set(agentId, found.id);
    return multica(["issue", "get", found.id]);
  }

  async function conversation(agentId) {
    const full = await conversationIssue(agentId);
    if (!full) return { issue: null, messages: [] };
    const [comments, runs] = await Promise.all([
      multica(["issue", "comment", "list", full.id, "--recent", "40"]),
      multica(["issue", "runs", full.id, "--active"]).catch(() => []),
    ]);
    const list = Array.isArray(comments) ? comments : (comments.comments ?? []);
    const strip = (t) => String(t ?? "").replace(/\[@[^[\]]*\]\(mention:\/\/[^)[]+\)\s*/g, "").replace(FOOTER, "").replace(/\n\n---\n_(?:Envoyé depuis le panneau|Enviado pelo painel)[^_]*_\.?/g, "");
    /** Affiché en partie s'il est très long, et la page le dit. */
    const short = (t) => {
      const text = clean(strip(t));
      return { text: text.slice(0, SHOWN), ...(text.length > SHOWN ? { cut: true } : {}) };
    };
    const messages = [
      { id: "debut", role: "user", at: full.created_at, ...short(full.description) },
      ...list
        .filter((c) => c.type !== "system")
        .map((c) => ({ id: c.id, role: c.author_type === "agent" ? "agent" : "user", at: c.created_at, ...short(c.content) })),
    ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return { issue: issueSummary(full), messages, working: (Array.isArray(runs) ? runs : (runs.runs ?? [])).length > 0 };
  }

  const post = withExtras(multica);
  const opening = new Map(); // agent → clé de l'envoi qui a voulu ouvrir sa conversation, tant que Multica n'a pas répondu
  async function sendMessage(agentId, agentName, text, again) {
    const issue = await conversationIssue(agentId);
    // « issue create » n'a pas de clé d'envoi : renvoyé après une coupure, le premier message est peut-être déjà le ticket.
    if (issue && again && opening.get(agentId) === again && String(issue.description ?? "").startsWith(text.trim())) return opening.delete(agentId), issueSummary(issue);
    if (!issue) {
      if (again) opening.set(agentId, again);
      // A primeira mensagem vira a descrição; atribuir ao agente já inicia a run.
      const created = await withTempFile(text + FOOTER, (file) =>
        multica(["issue", "create", "--title", `${CHAT_TITLE} — ${agentName}`.slice(0, 200), "--description-file", file,
          "--allow-external-file", "--assignee-id", agentId, "--status", "todo"]),
      );
      if (created?.id) await talks.set(agentId, created.id), searched.delete(agentId); // il y a maintenant de quoi chercher
      opening.delete(agentId);
      return issueSummary(created);
    }
    if (issue.status === "done" || issue.status === "in_review") await multica(["issue", "status", issue.id, "in_progress"]).catch(() => {});
    const mention = `[@${String(agentName).replace(/[[\]]/g, "")}](mention://agent/${agentId}) `;
    const refused = refusedIn(await withTempFile(mention + text + FOOTER, (file) => post(["issue", "comment", "add", issue.id, "--content-file", file, "--allow-external-file"], sendKey(again)))).includes(agentId);
    return { ...issueSummary(issue), ...(refused ? { refused } : {}) };
  }

  // ---------- chats do Multica (só leitura: as respostas do agente) ----------

  async function chats(agentId) {
    const runs = await multica(["agent", "tasks", agentId, "--limit", "60"]);
    const sessions = new Map();
    for (const r of Array.isArray(runs) ? runs : []) {
      if (r.kind !== "chat") continue;
      const key = r.chat_session_id || r.id;
      const s = sessions.get(key) ?? { id: key, by: r.attribution?.initiator?.name ?? null, runs: [] };
      s.runs.push({ id: r.id, status: r.status, at: r.created_at, completedAt: r.completed_at });
      sessions.set(key, s);
    }
    return { sessions: [...sessions.values()].slice(0, 15) };
  }

  // ---------- tarefas agendadas ----------

  const refuse = (msg) => Object.assign(new Error(msg), { status: 400 });
  const zoneOk = (tz) => {
    try {
      return /^[A-Za-z][\w+/-]*$/.test(tz) && Boolean(new Intl.DateTimeFormat("en", { timeZone: tz }));
    } catch {
      return false;
    }
  };
  /** Les options d'un horaire, contrôlées avant toute commande. Un « TZ=… » en tête devient le fuseau de l'horaire. */
  function timing(cron, tz) {
    const at = cron === undefined ? null : splitTz(cron), zone = at?.tz ?? tz;
    if (at && !cronOk(at.cron)) throw refuse("Horaire invalide : cinq champs, chacun dans ses limites, par exemple 0 9 * * 1-5.");
    if (zone && !zoneOk(zone)) throw refuse("Fuseau horaire inconnu (exemple : Europe/Paris).");
    return [...(at ? ["--cron", at.cron.split(/\s+/).join(" ")] : []), ...(zone ? ["--timezone", zone] : [])];
  }
  /** Un texte trop long est refusé : coupé, il écraserait l'original sans que personne le voie. */
  function whole(v, name, max) {
    const s = String(v ?? "");
    if (s.length > max) throw refuse(`${name} : ${max} caractères au plus, il y en a ${s.length}.`);
    return s;
  }

  async function scheduleTriggers(id) {
    const res = await multica(["autopilot", "trigger-list", id]);
    return (res.triggers ?? []).map((t) => ({ id: t.id, kind: t.kind, cron: t.cron_expression, tz: t.timezone, enabled: t.enabled, nextRunAt: t.next_run_at }));
  }

  async function createSchedule(b) {
    if (!String(b.title ?? "").trim()) throw Object.assign(new Error("Indique le titre."), { status: 400 });
    if (!ID.test(b.agentId ?? "")) throw Object.assign(new Error("Choisis l’agent."), { status: 400 });
    if (!["create_issue", "run_only"].includes(b.mode)) throw Object.assign(new Error("Choisis ce qui se passe à chaque fois : un ticket, ou une exécution sans ticket."), { status: 400 });
    const at = b.cron ? timing(b.cron, b.tz || TIMEZONE) : null;
    const args = ["autopilot", "create", "--title", whole(b.title, "Titre", 200), "--agent", b.agentId, "--mode", b.mode,
      "--description", whole(b.description, "Consignes", 60_000)];
    if (b.mode === "create_issue" && b.titleTemplate) args.push("--issue-title-template", whole(b.titleTemplate, "Titre des tickets", 200));
    const created = await multica(args);
    const ap = created.autopilot ?? created;
    if (at) {
      try {
        await multica(["autopilot", "trigger-add", ap.id, "--kind", "schedule", ...at]);
      } catch (e) {
        // La tâche existe : le dire, plutôt qu'une erreur qui la ferait créer une deuxième fois.
        return { id: ap.id, missing: `La tâche est créée, mais pas son horaire. ${explain(e, { clean }).error.slice(0, 300)}` };
      }
    }
    return { id: ap.id };
  }

  async function updateSchedule(id, b) {
    const args = ["autopilot", "update", id];
    if (b.title !== undefined) args.push("--title", whole(b.title, "Titre", 200));
    if (b.description !== undefined) args.push("--description", whole(b.description, "Consignes", 60_000));
    if (b.agentId !== undefined) {
      if (!ID.test(b.agentId)) throw Object.assign(new Error("Cet agent n’existe plus. Choisis-en un autre dans la liste."), { status: 400 });
      args.push("--agent", b.agentId);
    }
    if (b.mode !== undefined) {
      if (!["create_issue", "run_only"].includes(b.mode)) throw Object.assign(new Error("Choisis ce qui se passe à chaque fois : un ticket, ou une exécution sans ticket."), { status: 400 });
      args.push("--mode", b.mode);
    }
    if (b.titleTemplate !== undefined) args.push("--issue-title-template", whole(b.titleTemplate, "Titre des tickets", 200));
    if (args.length > 3) await multica(args);
  }

  /** Retorna true se tratou a rota (o chamador já validou login e CSRF). */
  return async function handle(req, res, path, { masked = false } = {}) {
    let m;
    const POST = req.method === "POST";

    if ((m = /^\/api\/agents\/([^/]+)\/details$/.exec(path)) && !POST) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      return ok(res, await details(m[1], masked)), true;
    }
    if ((m = /^\/api\/agents\/([^/]+)\/update$/.exec(path)) && POST) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      await updateAgent(m[1], await readJson(req));
      changed("agent");
      return ok(res), true;
    }
    if ((m = /^\/api\/agents\/([^/]+)\/skills$/.exec(path)) && POST) {
      const { skillIds } = await readJson(req);
      if (!ID.test(m[1]) || !Array.isArray(skillIds) || !skillIds.every((s) => ID.test(s))) return bad(res, "Une de ces compétences n’existe plus. Actualise la fiche."), true;
      await multica(["agent", "skills", "set", m[1], "--skill-ids", skillIds.join(",")]);
      return ok(res), true;
    }
    if ((m = /^\/api\/agents\/([^/]+)\/archive$/.exec(path)) && POST) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      await multica(["agent", "archive", m[1]]);
      changed("agent");
      return ok(res), true;
    }
    if ((m = /^\/api\/agents\/([^/]+)\/copy$/.exec(path)) && POST) {
      const { name, runtimeId } = await readJson(req);
      if (!ID.test(m[1]) || (runtimeId && !ID.test(runtimeId))) return bad(res, GONE), true;
      const args = ["agent", "copy", m[1]];
      if (name) args.push("--name", String(name).slice(0, 120));
      if (runtimeId) args.push("--runtime-id", runtimeId, "--model", "");
      const copy = await multica(args);
      changed("agent");
      return ok(res, { id: copy.id, name: copy.name }), true;
    }
    if ((m = /^\/api\/agents\/([^/]+)\/conversation$/.exec(path))) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      if (!POST) return ok(res, await conversation(m[1])), true;
      const { text, agentName, again } = await readJson(req);
      if (!String(text ?? "").trim()) return bad(res, "Écris le message."), true;
      const issue = await sendMessage(m[1], agentName ?? "agent", whole(text, "Message trop long", TALK_MAX), again);
      if (!issue.refused) onStart(m[1], "Discute avec toi");
      return ok(res, { issue }), true;
    }
    if ((m = /^\/api\/agents\/([^/]+)\/chats$/.exec(path)) && !POST) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      return ok(res, await chats(m[1])), true;
    }

    // Visual do agente no escritório (uniforme, pele, cabelo).
    if ((m = /^\/api\/agents\/([^/]+)\/look$/.exec(path)) && POST) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      const b = await readJson(req);
      const OUT = ["liso", "hotel", "social", "terno", "recepcao", "chef", "esporte", "verao", "flamengo"];
      const color = (v) => (Number.isInteger(v) && v >= 0 && v <= 0xffffff ? v : undefined);
      if (b.reset) await looks.set(m[1], null);
      else {
        if (!OUT.includes(b.outfit)) return bad(res, "Cette tenue n’existe plus. Recharge la page."), true;
        if (b.tool != null && !isTool(b.tool)) return bad(res, "Cet objet n’existe plus. Recharge la page."), true;
        await looks.set(m[1], { outfit: b.outfit, skin: color(b.skin), hair: color(b.hair), tool: b.tool ?? undefined });
      }
      onLocal();
      return ok(res), true;
    }

    // Arquivar (ou desarquivar) uma falha: tira a pendência do painel.
    if (path === "/api/acks" && POST) {
      const { id, ids = [id], ack } = await readJson(req);
      if (!Array.isArray(ids) || !ids.length || ids.length > 500 || !ids.every((x) => ID.test(x ?? ""))) return bad(res, GONE), true;
      await acks.set(ids, ack !== false);
      onLocal({ back: ack === false });
      return ok(res), true;
    }

    if (path === "/api/schedules" && POST) {
      const out = await createSchedule(await readJson(req));
      await changed("autopilot", out.id);
      return ok(res, out), true;
    }
    if ((m = /^\/api\/schedules\/([^/]+)\/update$/.exec(path)) && POST) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      await updateSchedule(m[1], await readJson(req));
      changed("autopilot", m[1]);
      return ok(res), true;
    }
    if ((m = /^\/api\/schedules\/([^/]+)\/delete$/.exec(path)) && POST) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      await multica(["autopilot", "delete", m[1]], { json: false });
      changed("autopilot", m[1]);
      return ok(res), true;
    }
    if ((m = /^\/api\/schedules\/([^/]+)\/triggers$/.exec(path))) {
      if (!ID.test(m[1])) return bad(res, GONE), true;
      if (!POST) return ok(res, { triggers: await scheduleTriggers(m[1]) }), true;
      const { cron, tz } = await readJson(req);
      await multica(["autopilot", "trigger-add", m[1], "--kind", "schedule", ...timing(cron ?? "", tz || TIMEZONE)]);
      changed("autopilot", m[1]);
      return ok(res), true;
    }
    if ((m = /^\/api\/schedules\/([^/]+)\/triggers\/([^/]+)(\/delete)?$/.exec(path)) && POST) {
      if (!ID.test(m[1]) || !ID.test(m[2])) return bad(res, GONE), true;
      if (m[3]) await multica(["autopilot", "trigger-delete", m[1], m[2]], { json: false });
      else {
        const { cron, tz, enabled } = await readJson(req);
        // Seulement ce qui a changé : un fuseau envoyé d'office déplacerait l'heure de départ.
        const args = ["autopilot", "trigger-update", m[1], m[2], ...timing(cron, tz)];
        if (enabled !== undefined) args.push(`--enabled=${Boolean(enabled)}`);
        if (args.length === 4) return bad(res, "Rien n’a changé."), true;
        await multica(args);
      }
      changed("autopilot", m[1]);
      return ok(res), true;
    }
    return false;
  };
}
