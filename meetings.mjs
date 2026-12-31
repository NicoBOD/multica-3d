// Reuniões de agentes: uma issue com a pauta, atribuída ao coordenador; os
// demais participantes são chamados por menção num comentário, então todos
// trabalham no mesmo tópico. O painel guarda quem está em cada reunião
// (data/meetings.json) para levar os bonecos à sala de reunião.

import { isFinished } from "./board.mjs";
import { reasonOf, refusedIn, sendKey, withExtras } from "./cli.mjs";
import { readJson as readFileJson, writeJson } from "./store.mjs";

const ID = /^[0-9a-f-]{8,40}$/i;
const FOOTER = "\n\n---\n_Envoyé depuis le panneau Bureau des agents._";
const MAX_AGENTS = 10;
const QUIET = 2 * 86400_000; // sans rien de neuf depuis deux jours, une réunion est rangée
const ALL = 2000; // messages que Multica rend au plus

/** Le ticket n'existe plus dans Multica (à ne pas confondre avec un espace de travail, une commande ou un serveur introuvable). */
export const isGone = (e) => { const why = String(e.stderr || (e.cmd === undefined ? e.message : "")); return /not found|introuvable|\b404\b/i.test(why) && !/workspace|command|page not found/i.test(why); };

const dateFr = (iso, tz) => new Date(iso).toLocaleString("fr-FR", { timeZone: tz, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Retire ce que le panneau ajoute aux messages : pied de page et liens de mention. */
export const plain = (text) => String(text ?? "").replace(/\n---\n_(Envoyé|Enviado)[^\n]*_\s*$/, "").replace(/\[(@[^[\]]+)\]\(mention:\/\/[^)[]*\)/g, "$1").trim();

/** Les titres d'un message passent sous ceux du compte rendu ; un bloc de code reste tel quel, et se referme toujours. */
function nest(text) {
  let fence = null;
  const lines = String(text).split("\n").map((l) => {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(l)?.[1];
    if (mark && !fence) return (fence = mark), l;
    if (mark && mark[0] === fence[0] && mark.length >= fence.length) return (fence = null), l;
    return fence ? l : l.replace(/^#/, "####");
  });
  return [...lines, ...(fence ? [fence] : [])].join("\n");
}

/**
 * Compte rendu en Markdown, sans rien inventer : qui était là, les échanges dans l'ordre, et la
 * conclusion si le coordinateur en a écrit une (son dernier message, après celui d'un autre).
 */
export function minutes({ meeting, messages, missing = [], nameOf, tz = "Europe/Paris" }) {
  const people = meeting.agents.map((id) => nameOf(id) ?? "Agent parti");
  const last = messages.findLastIndex((m) => m.agentId === meeting.coordinator);
  const closing = last > 0 && messages.slice(0, last).some((m) => m.agentId && m.agentId !== meeting.coordinator) ? messages[last] : null;
  const lead = nameOf(meeting.coordinator) ?? "le coordinateur";
  return [
    `# Compte rendu : ${meeting.title}`, "",
    `- **Ticket :** ${meeting.identifier}`, `- **Début :** ${dateFr(meeting.createdAt, tz)}`,
    ...(messages.length ? [`- **Dernier message :** ${dateFr(messages.at(-1).at, tz)}`] : []),
    `- **Participants :** ${people.join(", ")} (coordination : ${lead})`,
    ...missing.map((m) => `- **Attention :** ${m}`), "",
    "## Conclusion", "", closing ? closing.text : `Pas encore de conclusion écrite par ${lead}.`, "",
    "## Échanges", "",
    ...(messages.length ? messages.flatMap((m) => [`### ${m.name}, ${dateFr(m.at, tz)}`, "", nest(m.text), ""]) : ["Aucun message pour l’instant.", ""]),
  ].join("\n");
}

export function createMeetings({ multica, file, onStart = () => {}, onChange = () => {}, initial = [], nameOf = () => null, tz = "Europe/Paris", categoryOf = (status) => status, busy = () => [] }) {
  let list = []; // { id, identifier, title, agents: [ids], coordinator, createdAt, status, absent?: [ids] }
  /** Un statut ajouté dans Multica (« Décision à prendre ») compte d'après sa catégorie ; inconnu, la réunion reste ouverte. */
  const isOpen = (m) => m.status !== "expired" && !isFinished(categoryOf(m.status));

  async function load() {
    const raw = await readFileJson(file);
    list = raw ? (raw.meetings ?? []) : initial.map((m) => ({ ...m })); // sem arquivo ainda (ex.: demonstração)
  }
  const save = () => writeJson(file, { meetings: list });

  const mention = (id, name) => `[@${String(name ?? "agent").replace(/[[\]]/g, "")}](mention://agent/${id})`;

  /** Ce que la page reçoit : agents = ceux qui sont venus, absent = ceux que Multica n'a pas appelés. */
  const view = ({ id, identifier, title, agents, coordinator, createdAt, status, absent = [] }) =>
    ({ id, identifier, title, agents: agents.filter((a) => !absent.includes(a)), coordinator, createdAt, status, ...(absent.length ? { absent } : {}) });
  /** Reuniões abertas (para o snapshot do escritório). */
  const active = () => list.filter(isOpen).map(view);
  /** Les réunions finies, la plus récente d'abord : leur compte rendu reste là. */
  const past = () => list.filter((m) => !isOpen(m)).map(view).reverse();

  /**
   * Atualiza o status das reuniões abertas; fecha as concluídas e as paradas há mais de 2 dias.
   * busy : les tickets où un agent travaille. Une réunion rangée n'est relue que là, et revient si son ticket est ouvert.
   */
  async function refresh() {
    let dirty = false;
    const live = new Set(busy());
    for (const m of list.filter((x) => isOpen(x) || live.has(x.id))) {
      const was = m.status;
      const issue = await multica(["issue", "get", m.id]).catch((e) => (isGone(e) ? {} : null)); // supprimé : rangé au bout de deux jours, sans être relu sans fin
      if (!issue || m.status !== was) continue; // « Clore » ou un message sont passés pendant la lecture : elle est périmée
      m.status = issue.status ?? was;
      const moved = Math.max(...[m.createdAt, issue.updated_at, issue.last_activity_at].map((d) => Date.parse(d) || 0));
      if (isOpen(m) && !live.has(m.id) && Date.now() - moved > QUIET) m.status = "expired";
      if (m.status !== was) dirty = true;
    }
    // Guarda só as 50 mais recentes.
    if (list.length > 50) {
      list = list.slice(-50);
      dirty = true;
    }
    if (dirty) await save();
  }

  /** Appelle des participants par une mention, ce qui les réveille. Note qui manque, et rend la réponse à montrer. */
  async function call(m, people, withTempFile) {
    let missed = people.map((a) => a.id), sent = false;
    // A menção é o que acorda os demais participantes no mesmo tópico.
    const text = `${people.map((a) => mention(a.id, a.name)).join(" ")} vous êtes appelés à cette réunion avec ${mention(m.coordinator, nameOf(m.coordinator))} (coordination). ` +
      `Lisez l’ordre du jour ci-dessus et contribuez ici pour votre partie.${FOOTER}`;
    try {
      const refused = refusedIn(await withTempFile(text, (f) => multica(["issue", "comment", "add", m.id, "--content-file", f, "--allow-external-file"])));
      missed = missed.filter((id) => refused.includes(id));
      sent = true;
    } catch (e) {
      console.error(`réunion ${m.identifier} : participants pas appelés (${reasonOf(e)})`);
    }
    note(m, people.map((a) => a.id), missed);
    return { sent, missed };
  }
  /** Parmi ceux que l'on vient d'appeler, qui n'est pas venu ; les autres se mettent au travail. */
  function note(m, called, missed) {
    const absent = [...new Set([...(m.absent ?? []).filter((id) => !called.includes(id)), ...missed])];
    if (absent.length) m.absent = absent;
    else delete m.absent;
    for (const id of called) if (!missed.includes(id)) onStart(id, `🤝 ${m.title}`);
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
    const m = {
      id: issue.id,
      identifier: issue.identifier,
      title: String(title).trim().slice(0, 120),
      agents: people.map((a) => a.id),
      coordinator: lead.id,
      createdAt: new Date().toISOString(),
      status: "todo",
      absent: rest.map((a) => a.id), // jusqu'à ce que Multica les ait appelés
    };
    list.push(m);
    await save();
    onStart(lead.id, `🤝 ${m.title}`);
    const { sent, missed } = await call(m, rest, withTempFile);
    await save();
    await onChange();
    return { meeting: view(m), sent, missed };
  }

  const found = (id) => {
    const m = list.find((x) => x.id === id);
    if (!m) throw Object.assign(new Error("Réunion introuvable."), { status: 404 });
    return m;
  };
  /** Rappelle ceux que Multica n'a pas appelés. */
  async function recall(id, withTempFile) {
    const m = found(id);
    if (!m.absent?.length) return { sent: true, missed: [] };
    const out = await call(m, m.absent.map((a) => ({ id: a, name: nameOf(a) })), withTempFile);
    await save();
    await onChange();
    return out;
  }

  const post = withExtras(multica);
  async function message(id, { text, names, again }, withTempFile, clean) {
    const m = found(id);
    if (!String(text ?? "").trim()) throw Object.assign(new Error("Écris le message."), { status: 400 });
    const tags = m.agents.map((a) => mention(a, names?.[a] ?? nameOf(a))).join(" ");
    const missed = refusedIn(await withTempFile(`${tags} ${String(text).trim()}${FOOTER}`, (f) =>
      post(["issue", "comment", "add", m.id, "--content-file", f, "--allow-external-file"], sendKey(again)),
    )).filter((a) => m.agents.includes(a));
    note(m, m.agents, missed);
    let warning = null;
    if (!isOpen(m) || m.status === "in_review") {
      // Le message est parti : un statut refusé se dit, sans faire croire que rien n'est passé.
      await multica(["issue", "status", m.id, "in_progress"]).then(() => (m.status = "in_progress"), (e) => (warning = `le ticket n’a pas pu repasser à « En cours » : ${clean(reasonOf(e))}`));
    }
    await save();
    await onChange();
    return { ok: true, missed, ...(warning ? { warning } : {}) };
  }

  async function end(id) {
    const m = found(id);
    try {
      await multica(["issue", "status", m.id, "done"]);
    } catch (e) {
      // Le ticket a été supprimé dans Multica : il n'y a plus rien à clore. Tout autre refus se dit.
      if (!isGone(e)) throw e;
    }
    m.status = "done";
    await save();
    await onChange();
  }

  let folded = false; // cette version de Multica ne sait pas déplier les discussions résolues
  async function comments(id, whole) {
    const args = ["issue", "comment", "list", id];
    if (!whole || folded) return multica(args);
    try {
      return await multica([...args, "--full"]);
    } catch (e) {
      if (!/unknown flag: --full/.test(String(e.stderr || e.message))) throw e;
      folded = true;
      return multica(args);
    }
  }
  /** Le fil de la réunion, dans l'ordre : ce que chacun a écrit. whole : tout, pour le compte rendu ; sinon l'essentiel, pour le film. */
  async function thread(id, clean, whole = false) {
    const m = found(id);
    const res = await comments(id, whole), got = Array.isArray(res) ? res : (res.comments ?? []);
    const messages = got
      .filter((c) => (c.type ?? "comment") === "comment" && c.content)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .slice(whole ? 0 : -200)
      .map((c) => {
        const text = plain(clean(c.content));
        return {
          id: c.id, at: c.created_at, agentId: c.author_type === "agent" ? c.author_id : null,
          name: c.author_type === "agent" ? nameOf(c.author_id) ?? "Agent" : "Toi ou ton équipe", text: whole ? text : text.slice(0, 6000),
        };
      });
    const missing = [
      ...(got.length >= ALL ? [`Multica ne rend que ${ALL.toLocaleString("fr-FR")} messages, il en manque ici.`] : []),
      ...(whole && folded && got.some((c) => c.resolved_at) ? ["cette version de Multica replie les discussions résolues, il en manque ici une partie."] : []),
    ];
    return { meeting: { id: m.id, identifier: m.identifier, title: m.title, agents: m.agents, coordinator: m.coordinator, createdAt: m.createdAt, status: m.status }, messages, ...(missing.length ? { missing } : {}) };
  }

  /** Rotas /api/meetings*. Retorna true se tratou. */
  async function handle(req, res, path, { readJson, send, withTempFile, clean = (t) => String(t ?? "") }) {
    let mm;
    if (path === "/api/meetings" && req.method === "GET") return send(res, 200, { meetings: active(), past: past() }), true;
    if (path === "/api/meetings" && req.method === "POST") {
      return send(res, 200, await create(await readJson(req), withTempFile)), true;
    }
    if ((mm = /^\/api\/meetings\/([^/]+)\/(thread|minutes)$/.exec(path)) && req.method === "GET") {
      if (!ID.test(mm[1])) return send(res, 400, { error: "Cette réunion n’existe plus. Rouvre la liste des réunions." }), true;
      const t = await thread(mm[1], clean, mm[2] === "minutes");
      return send(res, 200, mm[2] === "thread" ? t : { file: `compte-rendu-${t.meeting.identifier}.md`, text: minutes({ ...t, nameOf, tz }) }), true;
    }
    if ((mm = /^\/api\/meetings\/([^/]+)\/(message|end|recall)$/.exec(path)) && req.method === "POST") {
      if (!ID.test(mm[1])) return send(res, 400, { error: "Cette réunion n’existe plus. Rouvre la liste des réunions." }), true;
      if (mm[2] === "recall") return send(res, 200, await recall(mm[1], withTempFile)), true;
      if (mm[2] === "end") return await end(mm[1]), send(res, 200, { ok: true }), true;
      return send(res, 200, await message(mm[1], await readJson(req), withTempFile, clean)), true;
    }
    return false;
  }

  return { load, refresh, active, handle };
}
