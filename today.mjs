// Execuções de hoje por agente (dia no fuso do Rio): quantas rodou, quantas
// terminaram bem, quantas falharam e quando foi a última. Lê `agent tasks` de
// todos os agentes em segundo plano (a cada REFRESH ms, em lotes) e conta na
// hora quando a leitura rápida vê um agente terminar uma tarefa.

const OK = new Set(["completed", "succeeded", "done"]);
const BAD = new Set(["failed", "error"]);
const LIVE = new Set(["running", "dispatched"]);

export function createToday({ multica, refreshMs = 5 * 60_000, batch = 6, limit = 200, tz = "Europe/Paris", now = () => Date.now() }) {
  const dayOf = (d) => new Date(d).toLocaleDateString("en-CA", { timeZone: tz }); // AAAA-MM-JJ
  let day = dayOf(now());
  let byAgent = new Map(); // agentId → { runs, ok, failed, lastAt }
  let reading = null;
  let runsOf = new Map(); // agentId → exécutions récentes, réduites, pour revoir une journée
  let readAt = null;

  const empty = () => ({ runs: 0, ok: 0, failed: 0, lastAt: null });

  /** Conta as execuções de hoje a partir da lista de runs de um agente. */
  function countRuns(list) {
    const c = empty();
    for (const r of list) {
      const at = r.created_at ?? r.dispatched_at;
      if (!at || dayOf(at) !== day) continue;
      c.runs++;
      if (OK.has(r.status)) c.ok++;
      else if (BAD.has(r.status)) c.failed++;
      const end = r.completed_at ?? at;
      if (!c.lastAt || end > c.lastAt) c.lastAt = end;
    }
    return c;
  }

  const slim = (r) => ({ id: r.id, issue: r.issue_id ?? null, kind: r.kind, status: r.status, start: r.started_at ?? r.dispatched_at, end: r.completed_at ?? null });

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

  /** Relê todos os agentes (uma leitura por vez). */
  function refresh(agentIds) {
    if (reading) return reading;
    reading = (async () => {
      day = dayOf(now());
      const next = new Map(), runs = new Map();
      for (let i = 0; i < agentIds.length; i += batch) {
        await Promise.all(
          agentIds.slice(i, i + batch).map(async (id) => {
            try {
              const res = await multica(["agent", "tasks", id, "--limit", String(limit)]);
              const list = Array.isArray(res) ? res : (res.tasks ?? res.runs ?? []);
              const c = countRuns(list);
              if (c.runs) next.set(id, c);
              runs.set(id, { full: list.length >= limit, rows: list.filter((r) => r.started_at ?? r.dispatched_at).map(slim) });
            } catch {
              if (byAgent.has(id)) next.set(id, byAgent.get(id)); // mantém o que já sabia
              if (runsOf.has(id)) runs.set(id, runsOf.get(id));
            }
          }),
        );
      }
      byAgent = next;
      runsOf = runs;
      readAt = new Date(now()).toISOString();
    })().finally(() => (reading = null));
    return reading;
  }

  /** A leitura rápida viu o agente terminar: conta já, sem esperar a próxima releitura. */
  function finished(agentId) {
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

  /** Começa a reler periodicamente; getIds devolve os agentes atuais. */
  function start(getIds) {
    const tick = () => {
      const ids = getIds();
      if (ids.length) refresh(ids).catch(() => {});
    };
    setTimeout(tick, 3000);
    return setInterval(tick, refreshMs);
  }

  return { refresh, finished, of, start, countRuns, dayRuns, dayOf };
}
