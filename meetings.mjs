// Reuniões de agentes: uma issue com a pauta, atribuída ao coordenador; os
// demais participantes são chamados por menção num comentário, então todos
// trabalham no mesmo tópico. O painel guarda quem está em cada reunião
// (data/meetings.json) para levar os bonecos à sala de reunião.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const ID = /^[0-9a-f-]{8,40}$/i;
const FOOTER = "\n\n---\n_Envoyé depuis le panneau Bureau des agents._";
const MAX_AGENTS = 10;
const OPEN = new Set(["backlog", "todo", "in_progress", "in_review", "blocked"]);

const dateFr = (iso, tz) => new Date(iso).toLocaleString("fr-FR", { timeZone: tz, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Retire ce que le panneau ajoute aux messages : pied de page et liens de mention. */
export const plain = (text) => String(text ?? "").replace(/\n---\n_(Envoyé|Enviado)[^\n]*_\s*$/, "").replace(/\[(@[^[\]]+)\]\(mention:\/\/[^)[]*\)/g, "$1").trim();

/**
 * Compte rendu en Markdown, sans rien inventer : qui était là, les échanges dans l'ordre, et la
 * conclusion si le coordinateur en a écrit une (son dernier message, après celui d'un autre).
 */
export function minutes({ meeting, messages, nameOf, tz = "Europe/Paris" }) {
  const people = meeting.agents.map((id) => nameOf(id) ?? "Agent parti");
  const last = messages.findLastIndex((m) => m.agentId === meeting.coordinator);
  const closing = last > 0 && messages.slice(0, last).some((m) => m.agentId && m.agentId !== meeting.coordinator) ? messages[last] : null;
  const lead = nameOf(meeting.coordinator) ?? "le coordinateur";
  return [
    `# Compte rendu : ${meeting.title}`, "",
    `- **Ticket :** ${meeting.identifier}`, `- **Début :** ${dateFr(meeting.createdAt, tz)}`,
    ...(messages.length ? [`- **Dernier message :** ${dateFr(messages.at(-1).at, tz)}`] : []),
    `- **Participants :** ${people.join(", ")} (coordination : ${lead})`, "",
    "## Conclusion", "", closing ? closing.text : `Pas encore de conclusion écrite par ${lead}.`, "",
    "## Échanges", "",
    ...(messages.length ? messages.flatMap((m) => [`### ${m.name}, ${dateFr(m.at, tz)}`, "", m.text.replace(/^#/gm, "####"), ""]) : ["Aucun message pour l’instant.", ""]),
  ].join("\n");
}

export function createMeetings({ multica, file, onStart = () => {}, onChange = () => {}, initial = [], nameOf = () => null, tz = "Europe/Paris" }) {
  let list = []; // { id, identifier, title, agents: [ids], coordinator, createdAt, status }

  async function load() {
    try {
      list = JSON.parse(await readFile(file, "utf8")).meetings ?? [];
    } catch {
      list = initial.map((m) => ({ ...m })); // sem arquivo ainda (ex.: demonstração)
    }
  }
  async function save() {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ meetings: list }, null, 1));
  }

  const mention = (id, name) => `[@${String(name ?? "agent").replace(/[[\]]/g, "")}](mention://agent/${id})`;

  /** Reuniões abertas (para o snapshot do escritório). */
  function active() {
    return list
      .filter((m) => OPEN.has(m.status))
      .map(({ id, identifier, title, agents, coordinator, createdAt, status }) => ({ id, identifier, title, agents, coordinator, createdAt, status }));
  }

  /** Atualiza o status das reuniões abertas; fecha as concluídas e as com mais de 2 dias. */
  async function refresh() {
    let dirty = false;
    for (const m of list.filter((x) => OPEN.has(x.status))) {
      try {
        const issue = await multica(["issue", "get", m.id]);
        if (issue.status !== m.status) {
          m.status = issue.status;
          dirty = true;
        }
      } catch {}
      if (OPEN.has(m.status) && Date.now() - new Date(m.createdAt) > 2 * 86400_000) {
        m.status = "expired";
        dirty = true;
      }
    }
    // Guarda só as 50 mais recentes.
    if (list.length > 50) {
      list = list.slice(-50);
      dirty = true;
    }
    if (dirty) await save();
  }

  async function create({ title, prompt, agents }, withTempFile) {
    const people = (agents ?? []).filter((a) => ID.test(a?.id ?? "")).slice(0, MAX_AGENTS);
    if (people.length < 2) throw Object.assign(new Error("Choisis au moins 2 agents."), { status: 400 });
    if (!String(title ?? "").trim() || !String(prompt ?? "").trim()) throw Object.assign(new Error("Indique le sujet et l’ordre du jour."), { status: 400 });
    const [lead, ...rest] = people;
    // Na descrição, só os nomes: quem acorda os participantes é a menção no comentário (uma run por agente).
    const roster = people.map((a, i) => `- **${String(a.name ?? "agent")}**${i === 0 ? " — coordonne et rédige la synthèse finale" : ""}`).join("\n");
    const body =
      `${String(prompt).trim()}\n\n## Réunion d’agents\n${roster}\n\n` +
      `**Fonctionnement :** chaque participant contribue dans ce même fil selon sa spécialité (commentaires courts et factuels, ` +
      `en citant ce que les autres ont déjà dit). Le coordinateur organise la discussion, tranche les désaccords et publie la conclusion.` +
      FOOTER;
    const issue = await withTempFile(body, (f) =>
      multica(["issue", "create", "--title", `🤝 Réunion : ${String(title).trim()}`.slice(0, 200), "--description-file", f, "--allow-external-file",
        "--assignee-id", lead.id, "--status", "todo"]),
    );
    // A menção é o que acorda os demais participantes no mesmo tópico.
    const call = `${rest.map((a) => mention(a.id, a.name)).join(" ")} vous êtes appelés à cette réunion avec ${mention(lead.id, lead.name)} (coordination). ` +
      `Lisez l’ordre du jour ci-dessus et contribuez ici pour votre partie.${FOOTER}`;
    await withTempFile(call, (f) => multica(["issue", "comment", "add", issue.id, "--content-file", f, "--allow-external-file"])).catch(() => {});
    const m = {
      id: issue.id,
      identifier: issue.identifier,
      title: String(title).trim().slice(0, 120),
      agents: people.map((a) => a.id),
      coordinator: lead.id,
      createdAt: new Date().toISOString(),
      status: "todo",
    };
    list.push(m);
    await save();
    for (const a of people) onStart(a.id, `🤝 ${m.title}`);
    await onChange();
    return m;
  }

  async function message(id, text, names, withTempFile) {
    const m = list.find((x) => x.id === id);
    if (!m) throw Object.assign(new Error("Réunion introuvable."), { status: 404 });
    if (!String(text ?? "").trim()) throw Object.assign(new Error("Écris le message."), { status: 400 });
    const tags = m.agents.map((a) => mention(a, names?.[a])).join(" ");
    await withTempFile(`${tags} ${String(text).trim()}${FOOTER}`, (f) =>
      multica(["issue", "comment", "add", m.id, "--content-file", f, "--allow-external-file"]),
    );
    if (!OPEN.has(m.status) || m.status === "in_review") {
      await multica(["issue", "status", m.id, "in_progress"]).catch(() => {});
      m.status = "in_progress";
      await save();
    }
    for (const a of m.agents) onStart(a, `🤝 ${m.title}`);
    await onChange();
  }

  async function end(id) {
    const m = list.find((x) => x.id === id);
    if (!m) throw Object.assign(new Error("Réunion introuvable."), { status: 404 });
    await multica(["issue", "status", m.id, "done"]).catch(() => {});
    m.status = "done";
    await save();
    await onChange();
  }

  /** Le fil de la réunion, dans l'ordre : ce que chacun a écrit. */
  async function thread(id, clean) {
    const m = list.find((x) => x.id === id);
    if (!m) throw Object.assign(new Error("Réunion introuvable."), { status: 404 });
    const res = await multica(["issue", "comment", "list", id]);
    const messages = (Array.isArray(res) ? res : (res.comments ?? []))
      .filter((c) => (c.type ?? "comment") === "comment" && c.content)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .slice(-200)
      .map((c) => ({
        id: c.id, at: c.created_at, agentId: c.author_type === "agent" ? c.author_id : null,
        name: c.author_type === "agent" ? nameOf(c.author_id) ?? "Agent" : "Toi ou ton équipe", text: plain(clean(c.content)).slice(0, 6000),
      }));
    return { meeting: { id: m.id, identifier: m.identifier, title: m.title, agents: m.agents, coordinator: m.coordinator, createdAt: m.createdAt, status: m.status }, messages };
  }

  /** Rotas /api/meetings*. Retorna true se tratou. */
  async function handle(req, res, path, { readJson, send, withTempFile, clean = (t) => String(t ?? "") }) {
    let mm;
    if (path === "/api/meetings" && req.method === "GET") return send(res, 200, { meetings: active() }), true;
    if (path === "/api/meetings" && req.method === "POST") {
      const m = await create(await readJson(req), withTempFile);
      return send(res, 200, { meeting: m }), true;
    }
    if ((mm = /^\/api\/meetings\/([^/]+)\/(thread|minutes)$/.exec(path)) && req.method === "GET") {
      if (!ID.test(mm[1])) return send(res, 400, { error: "identifiant invalide" }), true;
      const t = await thread(mm[1], clean);
      return send(res, 200, mm[2] === "thread" ? t : { file: `compte-rendu-${t.meeting.identifier}.md`, text: minutes({ ...t, nameOf, tz }) }), true;
    }
    if ((mm = /^\/api\/meetings\/([^/]+)\/(message|end)$/.exec(path)) && req.method === "POST") {
      if (!ID.test(mm[1])) return send(res, 400, { error: "identifiant invalide" }), true;
      if (mm[2] === "end") await end(mm[1]);
      else {
        const { text, names } = await readJson(req);
        await message(mm[1], text, names, withTempFile);
      }
      return send(res, 200, { ok: true }), true;
    }
    return false;
  }

  return { load, refresh, active, handle };
}
