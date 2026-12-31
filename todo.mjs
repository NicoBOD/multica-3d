// « À toi de jouer » : une seule liste de ce qui attend une réponse humaine.
// Questions des agents, tickets dans un statut de décision, tickets bloqués ou
// à relire, tâches planifiées en échec, messages non lus. Un ticket n'apparaît qu'une fois.
// Répondre, terminer, reporter : voir aside.mjs pour ce qui est mis de côté.

import { inFrench, questionOf } from "./answers.mjs";
import { ID } from "./catalog-json.mjs";
import { OLD_PAGE } from "./health.mjs";
import { ANSWERED, createAside, readUntil } from "./aside.mjs";
import { within } from "./rhythm.mjs";
import { readJson as readFileJson, writeJson } from "./store.mjs";

const CLOSED = new Set(["done", "cancelled", "completed", "closed"]);
/** Statuts personnalisés qui attendent une personne. WAITING_STATUSES (clés séparées par des virgules) remplace cette règle. */
const HUMAN = /^(decisions?|choi[xs]e?s?|validations?|approvals?|arbitrages?|a[_-]valider|a[_-]decider|waiting[_-]for|needs?[_-](human|decision|approval|input))(?:$|[_-])/i;
export const ORDER = ["question", "decision", "blocked", "failed", "message", "review"];
/** Messages de la boîte de réception, sans les questions : ce qu'ils annoncent. */
const SAYS = {
  mentioned: "te cite", new_comment: "a écrit un commentaire", issue_assigned: "t’a confié un ticket", unassigned: "t’a retiré un ticket", assignee_changed: "a changé le responsable", issue_created: "a créé un ticket", status_changed: "a changé le statut",
  priority_changed: "a changé la priorité", start_date_changed: "a changé la date de début", due_date_changed: "a changé l’échéance", doc_mentioned: "te cite dans un document", doc_comment: "a commenté un document", reaction_added: "a réagi à ton commentaire",
  task_failed: "Une exécution a échoué", question_follow_up: "attend toujours ta réponse", children_done: "Tous les sous-tickets sont terminés", blockers_done: "Plus rien ne bloque ce ticket", issue_snoozed: "Un rappel que tu as demandé", autopilot_paused: "Une tâche planifiée s’est mise en pause",
};
const LOOKUPS = 40, TOGETHER = 4; // tickets sans responsable dont on cherche l'agent : par lecture, et en même temps
const MESSAGES = 40; // au plus, les plus récents : une boîte jamais vidée ne noie pas la liste
/** Ce qui mérite de prévenir ou de se déplacer : on attend une réponse, pas une simple relecture. */
export const URGENT = new Set(["question", "decision", "blocked", "failed"]);

export function readWaiting(value) {
  const keys = String(value ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(s));
  return keys.length ? new Set(keys) : null;
}

export function createTodo({ multica, clean = (t) => String(t ?? ""), statuses = { list: () => [] }, waiting = null, now = () => Date.now(), everyMs = 20_000, tz = "Europe/Paris", aside = createAside({ now }), ack = null, isAcked: over = () => false, linked = () => false, onChange = () => {}, onList = () => {}, whyOf = () => null, file = null }) {
  let items = [];
  let readAt = -Infinity;
  let known = null; // clés de la lecture précédente, gardées dans file : null tant que rien n'a jamais été lu
  let beyond = { messages: 0, tickets: false }; // ce que Multica a en plus de la liste
  let turns = 0, shown = 0; // numéro de la dernière lecture lancée, et de celle que montre la liste
  let kept = "", filling = null;
  let lastAsked = null; // derniers messages lus, gardés si la boîte de réception ne répond pas ; null tant qu'elle n'a pas répondu
  let asleep = null, asleepAt = -Infinity; // tickets mis en attente dans Multica : ticket → { until, item }
  const said = new Map(); // ticket → { at, last } : dernier commentaire, pour ne pas le relire à chaque clic
  const agentOf = new Map(); // ticket → { at, id } : dernier agent passé sur le ticket
  const issues = new Map(); // ticket → { at, issue }

  const waitingKeys = () => statuses.list().map((s) => s.key).filter((k) => (waiting ? waiting.has(k) : HUMAN.test(k)));
  const nameOf = (key) => statuses.list().find((s) => s.key === key)?.name ?? null;

  async function issueOf(id) {
    const hit = issues.get(id);
    if (hit && within(hit.at, 3 * 60_000, now())) return hit.issue;
    const { identifier, title, status, updated_at } = await multica(["issue", "get", id]), issue = { id, identifier, title, status, updated_at }; // jamais la description
    issues.set(id, { at: now(), issue });
    return issue;
  }
  /** Personne n'est assigné ? On retrouve le dernier agent qui a travaillé sur le ticket. */
  async function lastAgent(issue) {
    const hit = agentOf.get(issue.id);
    if (hit && hit.at === issue.updated_at) return hit.id;
    const res = await multica(["issue", "runs", issue.id]);
    const runs = (Array.isArray(res) ? res : (res.runs ?? res.tasks ?? [])).filter((r) => r.agent_id);
    const id = runs.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0]?.agent_id ?? null;
    agentOf.set(issue.id, { at: issue.updated_at, id });
    return id;
  }
  /** Complète les agents de ces points, quelques-uns à la fois. */
  async function fill(some) {
    let found = 0;
    const next = async () => {
      for (let x; (x = some.shift()); ) if ((x.it.agentId = await lastAgent(x.raw).catch(() => null))) found++;
    };
    await Promise.all(Array.from({ length: TOGETHER }, next));
    return found;
  }
  /** Ce qui a été annoncé, et les agents trouvés : après un redémarrage, ni répétition, ni oubli, ni nouvelle recherche. */
  function remember(here) {
    if (!file) return;
    const data = { known: [...known].sort(), agents: Object.fromEntries([...agentOf].filter(([id]) => here.has(id))) }, text = JSON.stringify(data);
    if (text === kept) return;
    kept = text;
    writeJson(file, data, { mode: 0o600 }).catch((e) => ((kept = ""), console.error(`à toi de jouer : ${e.message}`)));
  }
  async function load() {
    await aside.load();
    const raw = file ? await readFileJson(file) : null;
    if (!Array.isArray(raw?.known)) return;
    known = new Set(raw.known.filter((k) => typeof k === "string"));
    for (const [id, a] of Object.entries(raw.agents ?? {})) if (ID.test(id) && a && (a.id === null || ID.test(a.id))) agentOf.set(id, { at: a.at, id: a.id });
  }

  /** Tickets dans ces statuts, page par page (500 au plus). out.more : il en reste. */
  async function listed(keys) {
    const out = [];
    for (let page = 0; page < 5; page++) {
      const res = await multica(["issue", "list", "--status", keys.join(","), "--limit", "100", "--offset", String(page * 100), "--fields", "id,identifier,title,status,assignee_type,assignee_id,updated_at"]);
      out.push(...(res.issues ?? []));
      out.more = Boolean(res.has_more);
      if (!res.has_more) break;
    }
    return out;
  }

  const rows = (r, ...keys) => (Array.isArray(r) ? r : (keys.map((k) => r?.[k]).find(Array.isArray) ?? []));
  /** Ce que Multica garde en attente : relu toutes les deux minutes, et après chaque report. */
  async function readAsleep() {
    if (within(asleepAt, 120_000, now())) return;
    const at = now(), got = await multica(["inbox", "list", "--snoozed"]).catch(() => null);
    if (!got) return;
    asleepAt = at;
    asleep = new Map(rows(got, "items").filter((x) => x.issue_id && x.snoozed_until).map((x) => [x.issue_id, { until: x.snoozed_until, id: x.id, identifier: x.issue_identifier ?? "", title: clean(x.title).slice(0, 200) }]));
  }
  const active = () => items.filter((i) => !(i.issue && Date.parse(asleep?.get(i.issue.id)?.until ?? 0) > now()) && !(i.runId && over(i.runId)) && !aside.hides(i));

  /** Relit Multica (au plus toutes les 20 s). Renvoie les nouveautés urgentes depuis la dernière lecture. */
  async function refresh({ schedules = [], isAcked = over, force = false } = {}) {
    if (!force && within(readAt, everyMs, now())) return [];
    const from = (readAt = now()), turn = ++turns;
    // Les relectures, souvent nombreuses, sont lues à part : elles ne poussent jamais un blocage hors de la liste.
    const urgentKeys = [...new Set(["blocked", ...waitingKeys()])].filter((k) => k !== "in_review");
    const [inbox, urgent, review] = await Promise.all([
      multica(["inbox", "list", "--unread"]).catch(() => null),
      listed(urgentKeys), listed(["in_review"]), readAsleep(),
    ]);
    const box = inbox ? (Array.isArray(inbox) ? inbox : (inbox.items ?? inbox.notifications ?? [])) : (lastAsked ?? []);
    // Au démarrage, une source muette ne dit pas que ses points ont disparu : ni oubliés, ni annoncés de nouveau.
    const blind = inbox || lastAsked ? null : /^(question|message):/, unseen = (key) => Boolean(blind?.test(key)) || (!statuses.list().length && key.startsWith("decision:"));
    const byIssue = new Map();
    for (const i of [...urgent, ...review]) {
      const kind = i.status === "blocked" ? "blocked" : i.status === "in_review" ? "review" : "decision";
      byIssue.set(i.id, {
        key: `${kind}:${i.id}:${i.status}`, kind, at: i.updated_at, label: nameOf(i.status),
        issue: { id: i.id, identifier: i.identifier, title: clean(i.title).slice(0, 200) },
        agentId: i.assignee_type === "agent" ? i.assignee_id : null, raw: i,
      });
    }
    // Les questions, de la plus récente à la plus ancienne : une seule par ticket, et seulement s'il est encore ouvert.
    const unread = box.filter((n) => !n.read)
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const asked = unread.filter((n) => (n.type ?? "agent_question") === "agent_question");
    for (const n of asked) {
      const hit = byIssue.get(n.issue_id);
      if (hit?.inbox) {
        hit.inbox.push(n.id);
        continue;
      }
      const issue = hit?.raw ?? (n.issue_id ? await issueOf(n.issue_id).catch(() => null) : null);
      if (issue && CLOSED.has(issue.status)) continue;
      const q = {
        // over : le point que cette question recouvre. Il réapparaît une fois la question lue, sans être une nouveauté.
        key: `question:${n.id}`, over: hit?.key ?? null, kind: "question", at: n.created_at, inbox: [n.id], label: issue && !["blocked", "in_review"].includes(issue.status) ? nameOf(issue.status) : null,
        issue: n.issue_id ? { id: n.issue_id, identifier: n.issue_identifier ?? issue?.identifier ?? "", title: clean(n.title ?? issue?.title).slice(0, 200) } : null,
        agentId: n.actor_type === "agent" ? n.actor_id : null, text: inFrench(clean(n.summary)).slice(0, 6000), ...(n.issue_id && ID.test(n.comment_id ?? "") ? { comment: n.comment_id } : {}),
      };
      byIssue.set(n.issue_id ?? n.id, q);
    }
    // Les autres messages non lus : ils complètent le point de leur ticket, ou en font un nouveau.
    let alone = 0;
    for (const n of unread) {
      if (asked.includes(n)) continue;
      const hit = byIssue.get(n.issue_id), text = clean(n.summary).slice(0, 6000), who = n.actor_type === "agent" ? n.actor_id : null;
      const from = who ? null : clean(String(n.actor ?? "").replace(/^(agent|member|system):/, "")).slice(0, 80) || null;
      if (hit) {
        (hit.inbox ??= []).push(n.id);
        if (!hit.text) Object.assign(hit, { text, said: n.created_at, by: who, from });
        continue;
      }
      if (alone++ >= MESSAGES) continue;
      byIssue.set(n.issue_id ?? n.id, {
        key: `message:${n.id}`, kind: "message", at: n.created_at, inbox: [n.id], label: SAYS[n.type] ?? null, said: n.created_at, by: who, from, agentId: who, text,
        issue: n.issue_id ? { id: n.issue_id, identifier: n.issue_identifier ?? "", title: clean(n.title).slice(0, 200) } : null, ...(n.issue_id ? {} : { title: clean(n.title).slice(0, 200) }),
      });
    }
    for (const [id, hit] of issues) if (!within(hit.at, 3 * 60_000, now())) issues.delete(id);
    const next = [...byIssue.values()];
    const missing = [];
    for (const it of next) {
      const { raw } = it, hit = raw && agentOf.get(raw.id);
      delete it.raw;
      if (it.agentId || !raw) continue;
      if (hit?.at === raw.updated_at) it.agentId = hit.id;
      else missing.push({ it, raw });
    }
    for (const s of schedules) {
      if (s.lastRun?.status !== "failed" || isAcked(s.lastRun.id)) continue;
      next.push({ key: `failed:${s.lastRun.id}`, kind: "failed", at: s.lastRun.at, label: null, issue: null, agentId: s.agentId, schedule: { id: s.id, title: s.title }, runId: s.lastRun.id, text: clean(whyOf(s.lastRun.id)).slice(0, 600) });
    }
    next.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || String(b.at).localeCompare(String(a.at)));
    if (turn < shown) return []; // une lecture partie après celle-ci a déjà répondu : elle a raison
    shown = turn, items = next, beyond = { messages: Math.max(0, alone - MESSAGES), tickets: Boolean(urgent.more || review.more) };
    if (inbox) lastAsked = box;
    const present = new Set(next.flatMap((i) => [i.key, i.over]));
    aside.tidy({ has: (key) => present.has(key) || unseen(key) }, asleep, asleepAt, from);
    // Un ticket reparti puis revenu s'annonce de nouveau, un point remis à plus tard aussi, le moment venu.
    const now_ = active(), fresh = known ? now_.filter((i) => !known.has(i.key) && URGENT.has(i.kind)) : [];
    known = new Set([...[...(known ?? [])].filter(unseen), ...now_.flatMap((i) => (i.over ? [i.key, i.over] : [i.key]))]);
    // La liste se montre sans attendre les agents qui manquent : ceux des demandes d'abord, ceux des relectures ensuite.
    const lost = missing.filter((x) => now_.includes(x.it)), first = lost.filter((x) => URGENT.has(x.it.kind)).slice(0, LOOKUPS), rest = lost.filter((x) => !URGENT.has(x.it.kind)).slice(0, LOOKUPS - first.length);
    const here = new Set([...urgent, ...review].map((i) => i.id));
    if (first.length) onList(), await fill(first);
    if (rest.length) filling ??= fill(rest).then((n) => ((filling = null), remember(here), n && onList()));
    remember(here);
    return fresh;
  }

  /** Pour tout le monde : combien, et qui. Les textes restent derrière la connexion. */
  function summary() {
    const items = active();
    return {
      count: items.length,
      urgent: items.filter((i) => URGENT.has(i.kind)).length,
      ...(beyond.messages || beyond.tickets ? { more: true } : {}),
      items: items.map((i) => ({ key: i.key, ...(i.over ? { over: i.over } : {}), kind: i.kind, agentId: i.agentId, ref: i.issue?.identifier ?? null, at: i.at })),
    };
  }

  /** Tout ce qui est remis à plus tard, ici ou dans Multica. */
  function putAside() {
    const mine = aside.waiting(), seen = new Set(mine.map((i) => i.issue?.id));
    const there = [...(asleep ?? [])].filter(([id, x]) => !seen.has(id) && Date.parse(x.until) > now())
      .map(([id, x]) => ({ key: `asleep:${id}`, kind: "message", at: x.until, inbox: [x.id], agentId: null, label: null, issue: { id, identifier: x.identifier, title: x.title }, later: { until: x.until, where: "multica" } }));
    return [...mine, ...there].sort((a, b) => a.later.until.localeCompare(b.later.until));
  }
  const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
  const list = () => ({ items: active(), later: putAside(), tz, ...(beyond.messages || beyond.tickets ? { rest: beyond } : {}) });

  /** Cache un point jusqu'à une date. Dans Multica si le point y est, sinon dans le bureau. */
  async function snooze(item, until) {
    let where = "bureau", refused = false;
    if (item.inbox?.length && item.issue) {
      try {
        await multica(["inbox", "snooze", item.inbox[0], `--until=${until}`]);
        where = "multica";
        (asleep ??= new Map()).delete(item.issue.id);
        asleepAt = -Infinity;
      } catch (e) {
        refused = true; // le report compte quand même, mais seulement ici
        console.error(`report dans Multica : ${clean(e.stderr || e.message).slice(0, 200)}`);
      }
    }
    await aside.put(item, { kind: "later", until, where });
    return { where, until, refused };
  }
  async function finish(item) {
    if (item.runId) await ack?.(item.runId, true);
    // Archiver un message archive tous ceux du même ticket.
    if (item.inbox?.length) await multica(["inbox", "archive", item.inbox[0]]);
    await aside.put(item, { kind: "done", where: item.inbox?.length ? "multica" : "bureau" });
    return { where: item.inbox?.length ? "multica" : "bureau", stays: Boolean(item.issue && item.kind !== "message") };
  }
  /** Répondu : les messages sont lus. Un ticket qui attend toujours revient demain, sauf si un message arrive avant. */
  async function answered(item) {
    let unread = false;
    if (item.inbox?.length) await multica(["inbox", "read", ...item.inbox.slice(0, 50)]).catch(() => (unread = true));
    await aside.put(item, { kind: "answered", where: "bureau", ...(unread || item.over || !["question", "message"].includes(item.kind) ? { until: new Date(now() + ANSWERED).toISOString() } : {}) });
    return { where: "bureau" };
  }
  /** Annule un report ou un archivage : le point revient tel qu'il était. */
  async function back(key) {
    const other = key.startsWith("asleep:") ? asleep?.get(key.slice(7)) : null;
    if (other) {
      await multica(["inbox", "unsnooze", other.id]);
      asleep.delete(key.slice(7));
      return (asleepAt = -Infinity), null;
    }
    const e = aside.get(key);
    if (!e) throw bad("Ce point n’est plus de côté.", 409);
    if (e.point.runId && e.kind === "done") await ack?.(e.point.runId, false);
    if (e.where === "multica") await multica(["inbox", e.kind === "later" ? "unsnooze" : "unarchive", e.inbox[0]]);
    await aside.drop(key);
    if (e.issueId) asleep?.delete(e.issueId);
    asleepAt = -Infinity;
    if (!items.some((i) => i.key === key || i.over === key)) items = [e.point, ...items.filter((i) => i.key !== e.point.over)].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || String(b.at).localeCompare(String(a.at)));
    known?.add(key); // il revient parce que tu l'as demandé : rien à annoncer
    return e.point;
  }

  /** Le dernier commentaire d'un ticket : de quoi répondre sans ouvrir la fiche. */
  async function last(id) {
    const hit = said.get(id);
    if (hit && within(hit.at, 60_000, now())) return hit.last;
    const all = rows(await multica(["issue", "comment", "list", id, "--compact"]), "comments").filter((c) => c.type !== "system" && c.content);
    const c = all.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).at(-1);
    const last = c ? { at: c.created_at, agentId: c.author_type === "agent" ? c.author_id : null, text: clean(c.content).slice(0, 6000) } : null;
    said.set(id, { at: now(), last });
    if (said.size > 200) said.delete(said.keys().next().value);
    return last;
  }

  /** Les choix d'une question d'agent, s'il y en a : de quoi répondre en un clic. null : un simple texte. */
  async function choices(issueId, comment) {
    const hit = said.get(comment);
    if (hit && within(hit.at, 60_000, now())) return hit.last;
    const c = rows(await multica(["issue", "comment", "list", issueId, `--thread=${comment}`]), "comments").find((x) => x.id === comment), ask = questionOf(c, clean);
    const last = ask ? { ...ask, text: clean(c.question.text ?? "").slice(0, 6000) } : null;
    said.set(comment, { at: now(), last });
    return last;
  }

  async function handle(req, res, path, url, { send, readJson }) {
    if (path === "/api/todo" && req.method === "GET") return send(res, 200, list()), true;
    if (path === "/api/todo/last" && req.method === "GET") {
      const item = items.find((i) => i.key === url.searchParams.get("key"));
      if (!item?.issue) throw bad("Ce point n’a pas de ticket.", 404);
      if (item.comment) return send(res, 200, { last: null, ask: await choices(item.issue.id, item.comment), linked: linked() }), true;
      return send(res, 200, { last: await last(item.issue.id) }), true;
    }
    if (path !== "/api/todo/act" || req.method !== "POST") return false;
    const { key, act, until } = await readJson(req);
    if (typeof key !== "string" || key.length > 200) throw bad("Ce point n’est plus dans la liste.");
    if (act === "back") {
      await back(key);
      onChange();
      return send(res, 200, { ...list(), done: { act } }), true;
    }
    const item = items.find((i) => i.key === key);
    if (!item) throw bad("Ce point n’est plus dans la liste.", 409);
    let done;
    if (act === "later") {
      const at = readUntil(until, now());
      if (!at) throw bad("Choisis une date entre maintenant et un an.");
      done = await snooze(item, at);
    } else if (act === "done") done = await finish(item);
    else if (act === "answered") done = await answered(item), said.delete(item.issue?.id), said.delete(item.comment);
    else throw bad(OLD_PAGE);
    onChange();
    return send(res, 200, { ...list(), done: { act, ...done } }), true;
  }

  return { refresh, summary, handle, items: active, load, saved: aside.saved };
}
