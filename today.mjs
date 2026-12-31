// Execuções de hoje por agente (dia no fuso do Rio): quantas rodou, quantas
// terminaram bem, quantas falharam e quando foi a última. Lê `agent tasks` de
// todos os agentes em segundo plano (a cada REFRESH ms, em lotes) e conta na
// hora quando a leitura rápida vê um agente terminar uma tarefa.

export const OK = new Set(["completed", "succeeded", "done"]);
export const BAD = new Set(["failed", "error"]);
export const LIVE = new Set(["running", "dispatched"]);

/** Une erreur de Multica (texte ou objet) en une ligne courte ; null s'il n'y en a pas. */
export const short = (v, n = 280) => {
  if (v == null) return null;
  const s = typeof v === "string" ? v : (v.message ?? v.error ?? JSON.stringify(v));
  return String(s).replace(/\s+/g, " ").trim().slice(0, n) || null;
};

/** Le jour (AAAA-MM-JJ) d'une date dans un fuseau. Un seul formateur : en créer un par date bloque le serveur. */
export function dayIn(tz) {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  return (d) => {
    const at = new Date(d);
    return Number.isNaN(at.getTime()) ? "" : format.format(at);
  };
}

export function createToday({ multica, refreshMs = 5 * 60_000, batch = 6, limit = 200, tz = "Europe/Paris", now = () => Date.now() }) {
  const dayOf = dayIn(tz);
  let day = dayOf(now());
  let byAgent = new Map(); // agentId → { runs, ok, failed, lastAt }
  let reading = null;
  let runsOf = new Map(); // agentId → exécutions récentes, réduites : rows pour revoir une journée, list pour l'Historique
  let readAt = null;
  const unread = new Set(); // agents qui viennent de finir, pas encore relus

  const empty = () => ({ runs: 0, ok: 0, failed: 0, lastAt: null });

  /** Le jour d'une exécution : celui de sa fin, sinon de son départ, sinon de sa demande. La même règle que le jardin et la consommation. */
  const dateOf = (r) => r.completed_at ?? r.started_at ?? r.dispatched_at ?? r.created_at;
  /** Conta as execuções de hoje a partir da lista de runs de um agente. */
  function countRuns(list) {
    const c = empty();
    for (const r of list) {
      const at = dateOf(r);
      if (!at || dayOf(at) !== day) continue;
      c.runs++;
      if (OK.has(r.status)) c.ok++;
      else if (BAD.has(r.status)) c.failed++;
      if (!c.lastAt || at > c.lastAt) c.lastAt = at;
    }
    return c;
  }

  const slim = (r) => ({ id: r.id, issue: r.issue_id ?? null, kind: r.kind, status: r.status, start: r.started_at ?? r.dispatched_at, end: r.completed_at ?? null });
  const line = (r) => ({ ...slim(r), at: r.created_at ?? r.dispatched_at ?? r.started_at ?? null, error: short(r.error), by: r.attribution?.initiator?.name ?? null });
  // Pour la consommation (usage.mjs), qui n'a pas à relire la même liste : la fin de chaque exécution, et la mesure de celles sans ticket.
  const ended = (r) => ({ id: r.id, agent_id: r.agent_id, issue_id: r.issue_id ?? null, status: r.status, created_at: r.created_at, completed_at: r.completed_at, ...(r.issue_id ? {} : { usage: r.usage }) });
  const keep = (list) => ({ ended: list.filter((r) => r.completed_at).map(ended), full: list.length >= limit, rows: list.filter((r) => r.started_at ?? r.dispatched_at).map(slim), list: list.filter((r) => r.id).map(line) });

  /**
   * Les exécutions d'une journée (AAAA-MM-JJ), dans l'ordre. from = heure du plus ancien souvenir
   * complet : avant elle, il peut manquer des exécutions (Multica n'en rend que `limit` par agent).
   */
  function dayRuns(date = dayOf(now())) {
    const out = [];
    let from = null;
    for (const [agent, { rows, full }] of runsOf) {
      for (const r of rows) if (dayOf(r.start) === date || (r.end && dayOf(r.end) === date) || (!r.end && LIVE.has(r.status) && dayOf(now()) === date)) out.push({ ...r, agent });
      const oldest = full ? rows.reduce((m, r) => (!m || r.start < m ? r.start : m), null) : null;
      if (oldest && (!from || oldest > from)) from = oldest;
    }
    return { date, readAt, from: from && dayOf(from) >= date ? from : null, runs: out.sort((a, b) => a.start.localeCompare(b.start)) };
  }

  /** Exécutions réussies par jour (AAAA-MM-JJ → nombre), pour tous les jours dont on a un souvenir. */
  function successes() {
    const out = {};
    for (const { rows } of runsOf.values()) for (const r of rows) {
      if (!r.end || !OK.has(r.status)) continue;
      const d = dayOf(r.end);
      out[d] = (out[d] ?? 0) + 1;
    }
    return out;
  }

  /** La même chose agent par agent : agent → { AAAA-MM-JJ: nombre } (voir feats.mjs). */
  function successesBy() {
    const out = {};
    for (const [id, { rows }] of runsOf) for (const r of rows) {
      const d = r.end && OK.has(r.status) ? dayOf(r.end) : "";
      if (d) (out[id] ??= {})[d] = (out[id][d] ?? 0) + 1;
    }
    return out;
  }

  /** Relê todos os agentes (uma leitura por vez). */
  function refresh(agentIds) {
    if (reading) return reading;
    reading = (async () => {
      day = dayOf(now());
      const next = new Map(), runs = new Map();
      let read = 0;
      for (let i = 0; i < agentIds.length; i += batch) {
        await Promise.all(
          agentIds.slice(i, i + batch).map(async (id) => {
            try {
              const res = await multica(["agent", "tasks", id, "--limit", String(limit)]);
              const list = Array.isArray(res) ? res : (res.tasks ?? res.runs ?? []);
              const c = countRuns(list);
              if (c.runs) next.set(id, c);
              runs.set(id, keep(list)), unread.delete(id);
              read++;
            } catch {
              if (byAgent.has(id)) next.set(id, byAgent.get(id)); // mantém o que já sabia
              if (runsOf.has(id)) runs.set(id, runsOf.get(id));
            }
          }),
        );
      }
      byAgent = next;
      runsOf = runs;
      if (read || !agentIds.length) readAt = new Date(now()).toISOString(); // Multica muet : ce qu'on sait garde son heure
    })().finally(() => (reading = null));
    return reading;
  }

  /** Tout ce que Multica a rendu, agent par agent, non masqué ; full : il peut avoir des exécutions plus anciennes. */
  const known = () => [...runsOf].map(([agent, { list, full }]) => ({ agent, list, full }));

  /** Les exécutions finies de tous les agents. Lues il y a moins de maxMs, elles resservent telles quelles. */
  async function endings(agentIds, maxMs = 6 * 60_000) {
    if (!readAt || now() - Date.parse(readAt) > maxMs) await refresh(agentIds);
    return [...runsOf].flatMap(([agent, { ended }]) => ended.map((r) => ({ ...r, agent_id: r.agent_id ?? agent })));
  }

  /** Relit un seul agent : il vient de finir, on veut savoir si c'est réussi. */
  async function reread(id) {
    if (reading) await reading.catch(() => {});
    const res = await multica(["agent", "tasks", id, "--limit", String(limit)]);
    const list = Array.isArray(res) ? res : (res.tasks ?? res.runs ?? []), c = countRuns(list);
    if (dayOf(now()) === day && c.runs) byAgent.set(id, c);
    runsOf.set(id, keep(list)), unread.delete(id);
  }

  /** A leitura rápida viu o agente terminar: conta já, sem esperar a próxima releitura. */
  function finished(agentId) {
    unread.add(agentId);
    if (dayOf(now()) !== day) {
      day = dayOf(now());
      byAgent = new Map();
    }
    const c = byAgent.get(agentId) ?? empty();
    byAgent.set(agentId, { ...c, runs: c.runs + 1, lastAt: new Date(now()).toISOString() });
  }

  /** Contagem de hoje do agente (zeros se não trabalhou). */
  function of(agentId) {
    if (dayOf(now()) !== day) return empty(); // virou o dia e ainda não releu
    return byAgent.get(agentId) ?? empty();
  }

  /** Comment s'est finie sa dernière exécution : « ok », « failed » ou « stopped » (annulée) ; null tant que Multica ne l'a pas dit. */
  function lastOf(agentId) {
    if (unread.has(agentId)) return null;
    const over = (runsOf.get(agentId)?.rows ?? []).filter((r) => !LIVE.has(r.status) && r.status !== "queued"), at = (r) => r.end ?? r.start; // une annulation peut n'avoir pas d'heure de fin
    const last = over.reduce((m, r) => (!m || at(r) > at(m) ? r : m), null);
    return !last ? null : OK.has(last.status) ? "ok" : BAD.has(last.status) ? "failed" : "stopped";
  }

  /** Começa a reler periodicamente; getIds devolve os agentes atuais. */
  function start(getIds) {
    const tick = () => {
      const ids = getIds();
      if (ids.length) refresh(ids).catch(() => {});
    };
    setTimeout(tick, 3000);
    return setInterval(tick, refreshMs);
  }

  return { refresh, reread, endings, finished, of, lastOf, start, countRuns, dayRuns, known, successes, successesBy, dayOf, get readAt() { return readAt; }, get ready() { return readAt !== null; } };
}
