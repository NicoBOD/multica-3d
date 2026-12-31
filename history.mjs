// Histórico: últimas execuções dos agentes, execuções das tarefas agendadas e
// todas as issues em ordem de atividade. Lido sob demanda (só quando alguém
// abre a aba) e guardado em cache por 1–2 minutos para não pesar na CLI.

import { reasonOf } from "./cli.mjs";
import { BAD, LIVE, OK, short } from "./today.mjs";

const DAY = 86400_000;
const PAGE = 100, FIRST = 3, MORE = 2; // tickets : pages lues d'abord, puis à chaque « plus anciens »
const SHOWN = 500, MOST = 2000; // exécutions envoyées à la page : au moins 500, et toutes celles des dernières 24 h jusqu'à 2 000

/** Les plus récentes d'une liste triée, et les chiffres des dernières 24 h, comptés sur tout ce qui est connu. */
export function slice(all, count, now = Date.now()) {
  const since = now - DAY, day = all.filter((r) => Date.parse(r.createdAt ?? r.at) > since), n = (set, list = day) => list.filter((r) => set.has(r.status)).length;
  return { runs: all.slice(0, Math.max(count, Math.min(MOST, day.length))), total: all.length, day: { runs: day.length, ok: n(OK), bad: n(BAD), live: n(LIVE, all) } };
}

export function createHistory({ multica, redact, getSnapshot, today, calm = () => false }) {
  const cache = new Map(); // chave → { at, value, pending }

  let lastAccess = 0;
  /**
   * Cache por ttl ms; chamadas simultâneas esperam a mesma leitura. Vencido, devolve o
   * valor guardado na hora e relê em segundo plano (só espera quem ainda não tem nada).
   */
  async function memo(key, ttl, fn, fresh = false) {
    const hit = cache.get(key);
    if (fresh || !hit || !("value" in hit)) return refresh(key, fn);
    // Une relecture d'arrière-plan qui échoue laisse la valeur gardée ; sans ce catch, elle arrêterait le serveur.
    if (!hit.pending && Date.now() - hit.at >= ttl) refresh(key, fn).catch((e) => console.error(`historique (${key}) : ${redact(reasonOf(e))}`));
    return hit.value;
  }
  function refresh(key, fn) {
    const hit = cache.get(key);
    if (hit?.pending) return hit.pending;
    const pending = fn()
      .then((value) => (cache.set(key, { at: Date.now(), value }), value))
      .catch((e) => {
        const cur = cache.get(key);
        if (cur && "value" in cur) cache.set(key, { at: cur.at, value: cur.value });
        else cache.delete(key);
        throw e;
      });
    cache.set(key, { ...hit, pending });
    return pending;
  }

  const FIELDS = "id,identifier,title,status,priority,assignee_type,assignee_id,creator_type,creator_id,project_id,created_at,updated_at,last_activity_at";
  const who = (type, id) => (type && id ? `${type}:${id}` : null);
  const page = async (offset, ...more) => {
    const res = await multica(["issue", "list", "--include-closed", "--limit", String(PAGE), "--offset", String(offset), "--sort", "created_at", ...more, "--fields", FIELDS]);
    return { list: res.issues ?? [], more: Boolean(res.has_more) };
  };
  /** Les tickets du plus récemment créé au plus ancien, à partir d'un rang. */
  async function created(offset, pages) {
    const all = [];
    let more = true, at = offset;
    for (let n = 0; n < pages && more; n++, at += PAGE) {
      const got = await page(at, "--direction", "desc");
      all.push(...got.list), (more = got.more);
    }
    return { all, more, next: at };
  }
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
  /** Les vieux tickets, créés avant `last`, qui ont bougé depuis `since` : du plus ancien au plus récent, on s'arrête à ceux déjà lus. */
  async function revived(last, since) {
    const old = [];
    for (let n = 0; n < FIRST; n++) {
      const got = await page(n * PAGE, "--direction", "asc", "--updated-since", iso(since), "--updated-until", iso(Date.now() + 60_000));
      old.push(...got.list.filter((i) => Date.parse(i.created_at) <= last));
      if (!got.more || Date.parse(got.list.at(-1)?.created_at) >= last) return { old, whole: true };
    }
    return { old, whole: false };
  }
  const shape = (list) => [...new Map(list.map((i) => [i.id, i])).values()]
    .map((i) => ({
      id: i.id,
      identifier: i.identifier,
      title: redact(i.title),
      status: i.status,
      priority: i.priority,
      assignee: i.assignee_type === "agent" ? i.assignee_id : null,
      assigneeType: i.assignee_type ?? null,
      owner: who(i.assignee_type, i.assignee_id),
      by: who(i.creator_type, i.creator_id),
      project: i.project_id ?? null,
      createdAt: i.created_at,
      activityAt: i.last_activity_at ?? i.updated_at ?? i.created_at,
    }))
    .sort((a, b) => String(b.activityAt).localeCompare(String(a.activityAt)));

  /** { issues, more, next, since, from } ; since : tout ce qui a bougé depuis cette date est là (null si on ne peut pas le promettre) ; from : tout ce qui a été créé depuis aussi (null : tout est là). */
  async function issues(fresh) {
    return memo("issues", 60_000, async () => {
      const at = Date.now(), { all, more, next } = await created(0, FIRST);
      if (!more || !all.length) return { issues: shape(all), more: false, next, since: null, from: null, at };
      const since = at - 7 * DAY;
      const { old, whole } = await revived(Date.parse(all.at(-1).created_at), since).catch(() => ({ old: [], whole: false }));
      return { issues: shape([...all, ...old]), more, next, since: whole ? iso(since) : null, from: all.at(-1).created_at, at };
    }, fresh);
  }

  const notReady = () => Object.assign(new Error("Le panneau charge encore les données de Multica. Réessaie dans quelques secondes."), { status: 503 });

  /**
   * Les exécutions de tous les agents. Ce sont celles du compteur du jour (today.mjs, 200 par agent) :
   * une seule lecture pour les deux, et des chiffres qui disent la même chose que la fiche d'un agent.
   */
  async function runs(fresh) {
    const agents = getSnapshot()?.agents;
    if (!agents) throw notReady();
    const read = () => today.refresh(agents.map((a) => a.id)), start = Date.now();
    if (fresh || !today.readAt) await read();
    else if (Date.now() - Date.parse(today.readAt) >= 120_000) read().catch(() => {});
    if (!today.readAt || (fresh && Date.parse(today.readAt) < start)) throw Object.assign(new Error("Multica ne répond pas."), { status: 503 });
    const named = new Map(((await issues().catch(() => null))?.issues ?? []).map((i) => [i.id, i]));
    const since = Date.now() - DAY;
    // Un travail parti depuis cette lecture : l'écran du bureau le connaît déjà, sans rien redemander à Multica.
    const doing = new Map(agents.flatMap((a) => (a.work ?? []).filter((w) => w.id && !w.queued).map((w) => [w.id, { id: w.id, agent: a.id, kind: w.kind, status: "running", issue: w.issue?.id ?? null, at: w.startedAt, start: w.startedAt, end: null, error: null, by: w.by ?? null }])));
    let cut = 0;
    const all = [];
    for (const { agent, list, full } of today.known()) {
      if (full && list.every((r) => Date.parse(r.at) > since)) cut++;
      for (const r of list) all.push({ ...r, agent, ...(r.status === "queued" && doing.has(r.id) ? { status: "running" } : {}) }), doing.delete(r.id);
    }
    all.push(...doing.values());
    all.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return {
      at: Date.parse(today.readAt), cut,
      all: all.map((r) => {
        const i = r.issue && named.get(r.issue);
        return {
          id: r.id, agentId: r.agent, kind: r.kind, status: r.status, createdAt: r.at, startedAt: r.start ?? null, completedAt: r.end, error: r.error && redact(r.error), issueId: r.issue, by: r.by,
          ...(i ? { issue: { identifier: i.identifier, title: i.title, status: i.status } } : {}),
        };
      }),
    };
  }

  let most = 200; // exécutions demandées par tâche planifiée : une commande par tâche, quel que soit le nombre
  async function runsOf(id) {
    const asked = most; // les autres tâches du lot partent en même temps
    try {
      return await multica(["autopilot", "runs", id, "--limit", String(asked)]);
    } catch (e) {
      // reasonOf : le message de Node répète la commande, donc « --limit », même pour un simple délai dépassé.
      if (asked === 50 || !/(?<!rate )limit/i.test(reasonOf(e))) throw e;
      most = 50; // cette version de Multica en rend moins à la fois
      return multica(["autopilot", "runs", id, "--limit", "50"]);
    }
  }
  async function scheduleRuns(fresh) {
    return memo("schedules", 120_000, async () => {
      if (!getSnapshot()) throw notReady();
      const at = Date.now(), scheds = getSnapshot().schedules ?? [], all = [];
      let cut = 0, missed = 0, why = null;
      // Par lots : la CLI est un processus par appel.
      for (let i = 0; i < scheds.length; i += 8) await Promise.all(scheds.slice(i, i + 8).map(async (s) => {
        try {
          const list = (await runsOf(s.id)).runs ?? [];
          if (list.length >= most && list.every((r) => Date.parse(r.triggered_at ?? r.created_at) > at - DAY)) cut++;
          for (const r of list) all.push({
            id: r.id,
            scheduleId: s.id,
            title: s.title,
            agentId: s.agentId,
            status: r.status,
            source: r.source,
            at: r.triggered_at ?? r.created_at,
            completedAt: r.completed_at ?? null,
            failure: redact(short(r.failure_reason)),
            issueId: r.issue_id ?? null,
          });
        } catch (e) {
          missed++, (why = e);
        }
      }));
      if (missed && missed === scheds.length) throw why; // rien n'est passé : la lecture d'avant vaut mieux qu'une liste vide
      return { at, cut, missed, all: all.sort((a, b) => String(b.at).localeCompare(String(a.at))) };
    }, fresh);
  }

  /** Rotas /api/history/*. Retorna true se tratou. */
  async function handle(req, res, path, url, { send }) {
    if (req.method !== "GET" || !path.startsWith("/api/history/")) return false;
    const fresh = url.searchParams.get("refresh") === "1";
    lastAccess = Date.now();
    const kind = path.slice("/api/history/".length);
    const number = (name, min, max) => Math.min(max, Math.max(min, Math.floor(Number(url.searchParams.get(name))) || min));
    if (kind === "issues") {
      const offset = number("offset", 0, 100_000);
      if (!offset) return send(res, 200, await issues(fresh)), true;
      const { all, more, next } = await created(offset, MORE);
      return send(res, 200, { issues: shape(all), more, next }), true;
    }
    if (kind === "runs" || kind === "schedules") {
      const { all, ...about } = await (kind === "runs" ? runs(fresh) : scheduleRuns(fresh));
      const list = kind === "runs" && url.searchParams.get("kind") === "chat" ? all.filter((r) => r.kind === "chat") : all;
      return send(res, 200, { ...slice(list, number("count", SHOWN, 100_000)), ...about }), true;
    }
    return false;
  }

  // Enquanto alguém usa o Histórico (últimos 20 min), mantém as agendadas aquecidas (as execuções já são relidas por today.mjs).
  setInterval(() => {
    if (calm() || Date.now() - lastAccess > 20 * 60_000) return; // calm : plus personne devant l'écran
    scheduleRuns().catch(() => {});
  }, 150_000).unref();

  /** Lê tudo uma vez em segundo plano (chamado quando o painel termina de carregar). */
  function warm() {
    issues()
      .then(() => scheduleRuns())
      .then(() => runs())
      .catch(() => {});
  }

  return { handle, warm };
}
