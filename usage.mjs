// Consommation par agent, aujourd'hui et ce mois-ci. Multica mesure les tokens par exécution d'un
// ticket : on relit les exécutions des tickets actifs du mois, doucement et en arrière-plan, et on
// garde le résultat dans data/usage.json pour ne relire ensuite que ce qui a changé. Les exécutions
// sans ticket (discussions, tâches planifiées seules) viennent de la liste de chaque agent (today.mjs).

import { readFile } from "node:fs/promises";
import { estimate } from "./prices.mjs";
import { writeJson } from "./store.mjs";
import { OK, dayIn } from "./today.mjs";

const TICKS = 1e10; // unité de cost_usd_ticks : dix milliards pour un dollar
const DONE = new Set(["completed", "failed", "cancelled", "succeeded", "done", "error"]);
const VERSION = 2; // 2 : chaque ligne dit si l'exécution a réussi (k)
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const zero = () => ({ runs: 0, unmetered: 0, tokens: 0, in: 0, out: 0, cache: 0, cost: 0, priced: 0 });

export function createUsage({ multica, file, tz = "Europe/Paris", prices = {}, now = () => Date.now(), lanes = 2, everyMs = 10 * 60_000, pauseMs = 60, onChange = () => {}, calm = () => false, endings = null }) {
  const dayOf = dayIn(tz);
  const monthOf = (d) => dayOf(d).slice(0, 7);
  let month = monthOf(now());
  let seen = {}; // ticket → { at: marque de la dernière lecture, rows: [...] }
  let alone = {}; // exécution sans ticket → sa ligne : gardée, car Multica n'en rend que les plus récentes
  let reading = null, readAt = null, left = 0, started = false;

  async function load() {
    try {
      const raw = JSON.parse(await readFile(file, "utf8"));
      if (raw.month === month) (seen = raw.issues ?? {}), (alone = raw.alone ?? {}), (readAt = raw.readAt ?? null);
      // Ancien fichier : on garde les coûts à l'écran, et tout est relu à la prochaine lecture.
      if (raw.v !== VERSION) for (const it of Object.values(seen)) it.at = "";
    } catch {}
  }
  async function save() {
    if (file) await writeJson(file, { v: VERSION, month, readAt, issues: seen, alone });
  }

  /** Une ligne par exécution terminée ce mois-ci : [agent, jour, modèles…]. */
  function rowsOf(runs) {
    return runs.filter((r) => r.agent_id && DONE.has(r.status)).map((r) => ({ r, day: dayOf(r.completed_at ?? r.created_at) })).filter(({ day }) => day.startsWith(month)).map(({ r, day }) => ({
      a: r.agent_id, d: day, ...(OK.has(r.status) ? { k: 1 } : {}),
      u: (Array.isArray(r.usage) ? r.usage : []).map((x) => ({
        model: String(x.model ?? "").slice(0, 80), in: num(x.input_tokens), out: num(x.output_tokens), read: num(x.cache_read_tokens), write: num(x.cache_write_tokens),
        ...(num(x.cost_usd_ticks) > 0 ? { cost: num(x.cost_usd_ticks) / TICKS } : {}),
      })),
    }));
  }

  /** Tickets touchés ce mois-ci, le plus récent d'abord, avec leur marque de fraîcheur. */
  async function touched() {
    const from = `${month}-01T00:00:00Z`, to = new Date(now() + 60_000).toISOString().replace(/\.\d+Z$/, "Z");
    const out = [];
    for (let page = 0; page < 60; page++) {
      const res = await multica(["issue", "list", "--include-closed", "--updated-since", from, "--updated-until", to, "--limit", "100", "--offset", String(page * 100), "--fields", "id,updated_at,last_activity_at"]);
      out.push(...(res.issues ?? []));
      if (!res.has_more) break;
    }
    return out.map((i) => ({ id: i.id, at: [i.updated_at, i.last_activity_at].filter(Boolean).sort().at(-1) ?? "" })).sort((a, b) => b.at.localeCompare(a.at));
  }

  /** Sans today.mjs, on lit soi-même la liste de chaque agent. */
  async function ownEndings(agentIds) {
    const out = [];
    for (let i = 0; i < agentIds.length; i += 4) await Promise.all(agentIds.slice(i, i + 4).map(async (id) => {
      const res = await multica(["agent", "tasks", id, "--limit", "60"]).catch(() => []);
      for (const r of Array.isArray(res) ? res : (res.tasks ?? res.runs ?? [])) out.push({ ...r, agent_id: r.agent_id ?? id });
    }));
    return out;
  }
  /** Toutes les lignes connues du mois. */
  const allRows = () => [...Object.values(seen).flatMap((it) => it.rows), ...Object.values(alone)];

  function refresh(agentIds = []) {
    if (reading) return reading;
    reading = (async () => {
      started = true;
      if (monthOf(now()) !== month) (month = monthOf(now())), (seen = {}), (alone = {}), (readAt = null);
      const want = new Map((await touched()).map((i) => [i.id, i.at]));
      // Une exécution peut finir sans toucher le ticket : on ajoute ce que montrent les dernières exécutions.
      for (const r of await (endings ?? ownEndings)(agentIds)) {
        const at = r.completed_at;
        if (!at || monthOf(at) !== month) continue;
        if (!r.issue_id) r.id && rowsOf([r]).forEach((row) => (alone[r.id] = row));
        else if (!want.has(r.issue_id) || want.get(r.issue_id) < at) want.set(r.issue_id, at);
      }
      const queue = [...want].filter(([id, at]) => !seen[id] || seen[id].at < at);
      left = queue.length;
      let n = 0;
      await Promise.all(Array.from({ length: lanes }, async () => {
        for (let job; (job = queue.shift()); ) {
          const [id, at] = job;
          try {
            const res = await multica(["issue", "runs", id]);
            seen[id] = { at, rows: rowsOf(Array.isArray(res) ? res : (res.runs ?? res.tasks ?? [])) };
          } catch {} // supprimé ou illisible : retenté à la prochaine lecture
          left = queue.length;
          if (++n % 150 === 0) await save(), onChange();
          if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
        }
      }));
      left = 0;
      readAt = new Date(now()).toISOString();
      await save();
      onChange();
    })().catch((e) => console.error(`consommation : ${e.message}`)).finally(() => (reading = null));
    return reading;
  }

  const add = (t, row) => {
    t.runs++;
    if (!row.u.length) return void t.unmetered++;
    for (const u of row.u) {
      const cost = u.cost ?? estimate(prices, u), n = u.in + u.out + u.read + u.write;
      t.tokens += n;
      t.in += u.in + u.write;
      t.out += u.out;
      t.cache += u.read;
      if (cost != null) (t.cost += cost), (t.priced += n);
    }
  };
  /** Totaux par agent, et par jour pour l'ensemble. */
  function report() {
    const today = dayOf(now()), agents = {}, days = {}, models = {};
    const all = { day: zero(), month: zero() };
    if (today.startsWith(month)) {
      for (const row of allRows()) {
        const a = (agents[row.a] ??= { day: zero(), month: zero() });
        add(a.month, row), add(all.month, row), add((days[row.d] ??= zero()), row);
        if (row.d === today) add(a.day, row), add(all.day, row);
        for (const u of row.u) add((models[u.model] ??= zero()), { u: [u] });
      }
    }
    return { month, today, readAt, reading: Boolean(reading), left, agents, days, models, all };
  }

  /** Exécutions réussies par jour (AAAA-MM-JJ → nombre), pour le jardin. */
  function successes() {
    const out = {};
    for (const r of allRows()) if (r.k) out[r.d] = (out[r.d] ?? 0) + 1;
    return out;
  }

  /** La même chose agent par agent : agent → { AAAA-MM-JJ: nombre } (voir feats.mjs). */
  function successesBy() {
    const out = {};
    for (const r of allRows()) if (r.k) (out[r.a] ??= {})[r.d] = (out[r.a][r.d] ?? 0) + 1;
    return out;
  }

  let idsOf = () => []; // les agents du bureau
  return {
    load, refresh, report, rowsOf, successes, successesBy, get ready() { return readAt !== null; },
    start: (ids) => {
      idsOf = ids;
      let last = -Infinity;
      // calm : personne ne regarde, une lecture par heure suffit au jardin et aux souvenirs.
      const tick = () => calm() && now() - last < 6 * everyMs ? null : ((last = now()), refresh(ids()));
      setTimeout(tick, 20_000).unref?.();
      setInterval(tick, everyMs).unref?.();
    },
    async handle(_req, res, path, _url, { send }) {
      if (path !== "/api/usage") return false;
      if (!started) refresh(idsOf());
      send(res, 200, report());
      return true;
    },
  };
}
