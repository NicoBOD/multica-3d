// Banc de fluidité : construit la vraie scène, sans navigateur, et compte par vue les triangles et les
// appels de dessin d'une image. Les plafonds sont vérifiés par test/budget.test.mjs.
//
//   npm run banc                                     les vues des deux modes, à côté de leurs plafonds
//   npm run banc -- --mode=muslim --views=souk --who=20   d'où viennent les triangles d'une vue
//   npm run banc -- --quality=maximale --hour=20 --json
import { fileURLToPath } from "node:url";
import "../test/three.mjs";
import { clear, drawn, install, step } from "./faux-navigateur.mjs";

/**
 * Plafonds par image en qualité « Belle », à midi : [milliers de triangles, appels de dessin]. Environ 18 %
 * au-dessus de la mesure du 26 décembre 2026 : de la place pour des nouveautés, pas pour un oubli.
 */
export const BUDGETS = {
  normal: { facade: [1480, 435], tout: [1040, 275], travail: [820, 145] },
  muslim: { facade: [1560, 640], tout: [1190, 390], souk: [1160, 330] },
};

const STATES = "iiibwiiwiiiowiioiwioiiwoiiiw", KINDS = { i: "idle", b: "blocked", w: "working", o: "offline" }, MACHINES = ["Studio-Mac", "Serveur-Linux", "PC-Bureau", "Ancien-Portable"];
const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Une équipe fictive et immuable : 28 agents sur quatre machines, une réunion, des tâches planifiées. */
function office() {
  const at = new Date(Date.now() - 36e5).toISOString(), soon = new Date(Date.now() + 72e5).toISOString();
  const agents = [...STATES].map((k, i) => ({
    id: id(i), name: `Agent ${i + 1}`, emoji: "🙂", description: "", state: KINDS[k], provider: "claude", machine: MACHINES[k === "o" ? 3 : i % 3], squad: `Équipe ${i % 5}`, look: null, leader: i < 4, review: 0,
    work: k === "w" ? [{ kind: "issue", runId: `r${i}`, startedAt: at, status: "running", issue: { id: `t${i}`, identifier: `ESSAI-${i}`, title: "Une tâche" } }] : [],
    blocked: k === "b" ? [{ id: `t${i}`, identifier: `ESSAI-${i}`, title: "Une tâche bloquée" }] : [], today: i % 2 ? { runs: 2, ok: 2, failed: 0, lastAt: at } : null,
  }));
  return {
    updatedAt: at, agents, machines: MACHINES.map((name, i) => ({ name, online: i < 3, providers: [] })), statuses: [], goals: [], todo: { count: 0, urgent: 0, items: [] },
    meetings: [{ id: "m1", identifier: "ESSAI-200", title: "Réunion", agents: [0, 1, 16, 25].map(id), coordinator: id(0), createdAt: at, status: "in_progress" }],
    schedules: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, title: `Tâche ${i + 1}`, agentId: id(i), status: "active", mode: "create_issue", nextRunAt: soon, lastRunAt: at, triggers: [], lastRun: null })),
  };
}

/** Ouvre le bureau comme le fait la page : { scene, data, run(images), settle(), spy }. */
export async function open({ mode = "normal", quality = "belle", hour = 12, origins = false } = {}) {
  const spy = await install({ store: { "painel-qualidade": quality, ...(mode === "muslim" ? { "painel-muslim": "oui" } : {}) }, origins });
  const { createOffice } = await import("../public/office3d.js"), { loading } = await import("../public/models.js");
  const scene = createOffice(document.createElement("div"), { onSelect() {} }), touch = () => dispatchEvent(new Event("wheel"));
  const run = (n) => { for (let i = 0; i < n; i++) touch(), step(); };
  /** Laisse arriver les modèles, lus en parallèle sur le disque. */
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((ok) => setImmediate(ok)), run(1); };
  await loading, await settle();
  const data = office();
  scene.update(data), scene.setSchedules(data.schedules), scene.setHour(hour);
  return { scene, data, run, settle, spy };
}

/** Mesure une liste de vues : { vue: { triangles, calls, who } }, moyennes par image. */
export async function measure({ mode = "normal", quality, hour, views = null, who = 0, frames = 40 } = {}) {
  const { scene, run, settle, spy } = await open({ mode, quality, hour, origins: who > 0 });
  await settle(), run(60);
  const out = {};
  for (const view of views ?? Object.keys(BUDGETS[mode])) {
    scene.goTo(view), run(100);
    clear(), spy.start?.();
    run(frames);
    const from = [...(spy.stop?.() ?? [])].sort((a, b) => b[1].triangles - a[1].triangles).slice(0, who).map(([k, e]) => [k, Math.round(e.triangles / frames), +(e.calls / frames).toFixed(1)]);
    out[view] = { triangles: Math.round(drawn.triangles / frames), calls: Math.round(drawn.calls / frames), ...(who ? { who: from } : {}) };
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const o = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("="))), pad = (s, n) => String(s).padStart(n);
  // Un mode par processus : la scène garde des réglages d'un mode à l'autre.
  if (!o.mode) {
    const { spawnSync } = await import("node:child_process");
    for (const mode of Object.keys(BUDGETS)) spawnSync(process.execPath, [process.argv[1], `--mode=${mode}`, ...process.argv.slice(2)], { stdio: "inherit" });
    process.exit(0);
  }
  const result = await measure({ mode: o.mode, quality: o.quality, hour: o.hour && Number(o.hour), views: o.views?.split(","), who: Number(o.who ?? 0) });
  if ("json" in o) process.stdout.write(JSON.stringify(result) + "\n");
  else {
    console.log(`Mode ${o.mode}, qualité ${o.quality ?? "belle"}, ${o.hour ?? 12} h        milliers de triangles     appels`);
    for (const [view, r] of Object.entries(result)) {
      const top = (o.quality ?? "belle") === "belle" ? BUDGETS[o.mode]?.[view] : null;
      console.log(`  ${view.padEnd(24)}${pad(Math.round(r.triangles / 1000), 12)}${pad(top ? `/ ${top[0]}` : "", 9)}${pad(r.calls, 14)}${pad(top ? `/ ${top[1]}` : "", 7)}`);
      for (const [k, t, c] of r.who ?? []) console.log(`      ${k.padEnd(24)}${pad(Math.round(t / 1000), 8)}${pad(c, 23)}`);
    }
  }
  process.exit(0);
}
