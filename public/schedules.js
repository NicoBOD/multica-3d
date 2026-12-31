// Tarefas agendadas (autopilots do Multica): lista lateral, agenda das
// próximas 24 h e painel de cada tarefa com histórico e ações.
import { icon } from "./icons.js";
import { api } from "./agent-panel.js";
import { cronOk, cronText, occurrences } from "./cron.js";
import { LOCALE, TZ } from "./locale.js";
import { canSee, guard } from "./readonly.js";
import { statusLabel } from "./statuses.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const RUN_STATUS = { issue_created: `${icon("file-text")} ticket créé`, completed: `${icon("circle-check")} terminée`, failed: `${icon("circle-x")} échouée`, running: `${icon("play")} en cours`, queued: `${icon("hourglass")} en file`, skipped: `${icon("skip-forward")} ignorée`, cancelled: `${icon("circle-stop")} annulée` };

function when(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  const fmt = (o) => d.toLocaleString(LOCALE, { timeZone: TZ, ...o });
  const day = (x) => x.toLocaleDateString(LOCALE, { timeZone: TZ });
  const today = new Date();
  const tomorrow = new Date(Date.now() + 86400_000);
  const hm = fmt({ hour: "2-digit", minute: "2-digit" });
  if (day(d) === day(today)) return `aujourd’hui ${hm}`;
  if (day(d) === day(tomorrow)) return `demain ${hm}`;
  if (d < today && day(d) === day(new Date(Date.now() - 86400_000))) return `hier ${hm}`;
  return `${fmt({ day: "2-digit", month: "2-digit" })} ${hm}`;
}

/** Ce que dit un horaire en cours de frappe. */
const previewOf = (cron) => (!cron.trim() ? "" : cronOk(cron) ? `→ ${cronText(cron)}` : "Horaire incomplet ou impossible : cinq champs, comme 0 9 * * 1-5.");

function cadence(s) {
  const t = s.triggers.filter((x) => x.kind === "schedule" && x.cron);
  if (t.length) return t.map((x) => cronText(x.cron)).join(" + ");
  return s.triggers.some((x) => x.kind === "webhook") ? "Par webhook" : "Manuel";
}

// ---------- lista lateral ----------

export function renderScheduleList(el, { data, query, filter, selectedId }) {
  const agents = new Map(data.agents.map((a) => [a.id, a]));
  const list = data.schedules.filter((s) => {
    if (filter !== "all" && s.status !== filter) return false;
    if (!query) return true;
    return [s.title, agents.get(s.agentId)?.name, cadence(s)].join(" ").toLowerCase().includes(query);
  });
  el.innerHTML = list.length
    ? list
        .map((s) => {
          const a = agents.get(s.agentId);
          return `<li class="sched ${s.id === selectedId ? "selected" : ""} ${s.status}" data-sched="${s.id}">
            <span class="when">${s.status === "paused" ? `${icon("pause")} en pause` : esc(when(s.nextRunAt))}</span>
            <span class="name">${s.lastRun?.status === "failed" && !s.lastRun.acked ? `<i class="fail-dot" title="La dernière exécution a échoué"></i>` : ""}${esc(s.title)}<small>${a ? `${esc(a.name)} · ` : ""}${esc(cadence(s))}</small></span></li>`;
        })
        .join("")
    : `<li class="empty">Aucune tâche trouvée.</li>`;
}

// ---------- agenda (visão principal) ----------

/**
 * Les départs d'une ligne : un trait chacun, ou une bande continue quand ils sont trop serrés pour se distinguer.
 * Une bande dit la même chose et coûte bien moins à afficher.
 */
export function tracks(times, now, hours) {
  const span = hours * 3600_000, at = (t) => Math.round(((t - now) / span) * 1e4) / 100;
  if (times.length <= 96) return times.map((t) => ({ left: at(t), from: t }));
  const out = [];
  for (const t of times) {
    const last = out.at(-1);
    if (last && t - last.to <= span / 96) last.to = t;
    else out.push({ from: t, to: t });
  }
  return out.map((b) => ({ left: at(b.from), width: Math.max(0.3, Math.round((at(b.to) - at(b.from)) * 100) / 100), from: b.from, to: b.to }));
}

export function renderAgenda(el, { data, selectedId }) {
  const agents = new Map(data.agents.map((a) => [a.id, a]));
  const now = Date.now();
  const H = 24;
  const rows = data.schedules.map((s) => {
    const occ = s.status === "active"
      ? s.triggers.filter((t) => t.cron).flatMap((t) => occurrences(t.cron, t.tz, now, H))
      : [];
    return { s, occ: occ.sort((a, b) => a - b) };
  });
  const active = data.schedules.filter((s) => s.status === "active");
  const fails = data.schedules.filter((s) => s.lastRun?.status === "failed" && !s.lastRun.acked).length;
  const in24 = rows.reduce((n, r) => n + r.occ.length, 0);
  const next = rows.filter((r) => r.occ.length).sort((a, b) => a.occ[0] - b.occ[0])[0];
  const startHour = new Date(now).toLocaleString(LOCALE, { timeZone: TZ, hour: "2-digit" });
  const hourMarks = Array.from({ length: H / 3 + 1 }, (_, i) => {
    const t = now + i * 3 * 3600_000;
    return `<span style="left:${(i * 3 * 100) / H}%">${new Date(t).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit" })}</span>`;
  }).join("");

  const row = ({ s, occ }) => {
    const a = agents.get(s.agentId);
    const at = (t) => new Date(t).toLocaleString(LOCALE, { timeZone: TZ });
    const ticks = tracks(occ, now, H)
      .map((x) => (x.width ? `<i class="band" style="left:${x.left}%;width:${x.width}%" title="Du ${at(x.from)} au ${at(x.to)}"></i>` : `<i style="left:${x.left}%" title="${at(x.from)}"></i>`))
      .join("");
    return `<div class="arow ${s.status} ${s.id === selectedId ? "selected" : ""}" data-sched="${s.id}">
      <div class="atitle"><b>${s.lastRun?.status === "failed" && !s.lastRun.acked ? `<i class="fail-dot" title="La dernière exécution a échoué"></i>` : ""}${esc(s.title)}</b><small>${a ? `${esc(a.name)}` : "—"} · ${esc(cadence(s))}</small></div>
      <div class="anext">${s.status === "paused" ? `<span class="badge paused">en pause</span>` : esc(when(s.nextRunAt))}</div>
      <div class="atrack">${ticks}</div>
    </div>`;
  };
  const sorted = rows.sort((a, b) => (a.s.status === b.s.status ? (a.occ[0] ?? 9e15) - (b.occ[0] ?? 9e15) : a.s.status === "active" ? -1 : 1));
  el.innerHTML = `
    <div class="agenda-top"><h2>Agenda des prochaines 24 heures</h2><div class="row">${fails ? `<button type="button" data-ack-all>${icon("archive")} Archiver tous les échecs (${fails})</button>` : ""}<button type="button" class="primary" data-new-sched>${icon("plus")} Nouvelle tâche planifiée</button></div></div>
    <div class="agenda-head">
      <div class="kpi"><b>${active.length}</b><span>tâches actives</span></div>
      <div class="kpi"><b>${data.schedules.length - active.length}</b><span>en pause</span></div>
      <div class="kpi ${fails ? "bad" : ""}"><b>${fails}</b><span>échecs en attente</span></div>
      <div class="kpi"><b>${in24}</b><span>exécutions dans les prochaines 24 h</span></div>
      <div class="kpi wide"><b>${next ? new Date(next.occ[0]).toLocaleTimeString(LOCALE, { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "—"}</b><span>${next ? `prochaine : ${esc(next.s.title)}` : "aucune dans les prochaines 24 h"}</span></div>
    </div>
    <div class="agenda-grid">
      <div class="arow header"><div class="atitle">Tâche · agent · fréquence</div><div class="anext">Prochaine</div><div class="atrack scale">${hourMarks}<em style="left:0" title="maintenant (${startHour})"></em></div></div>
      ${sorted.map(row).join("")}
    </div>
    <p class="muted small">Heures du fuseau ${esc(TZ)}. Chaque trait est une exécution prévue dans les prochaines 24 h ; une bande, des exécutions très rapprochées.</p>`;
}

// ---------- painel da tarefa ----------

export function createScheduleDrawer(el, { getData, getAuth, login, onClose, onAgent, toast, onChanged = () => {} }) {
  let id = null; // id da tarefa, ou "new" para criar
  let detail = null;
  let editing = false;
  let triggers = null;
  guard(el, getAuth);

  const agentOptions = (sel) =>
    (getData()?.agents ?? [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => `<option value="${a.id}" ${a.id === sel ? "selected" : ""}>${esc(a.name)} · ${esc(a.machine)}</option>`)
      .join("");
  const CRON_HELP = `<small class="muted">Cron à 5 champs, à l’heure du fuseau ${esc(TZ)}. Ex. : <code>0 9 * * 1-5</code> (du lundi au vendredi à 9 h), <code>*/30 7-23 * * *</code> (toutes les 30 min), <code>0 8 1 * *</code> (le 1er à 8 h).</small>`;

  function renderCreate() {
    el.hidden = false;
    el.innerHTML = `<button class="close" type="button" aria-label="Fermer">${icon("x")}</button>
      <h2>Nouvelle tâche planifiée</h2>
      <form class="sched-form"><div class="tpl-at"></div>
        <label>Titre<input name="title" required maxlength="200" placeholder="Ex. : Rapport hebdomadaire des prospects" /></label>
        <label>Agent responsable<select name="agentId" required><option value="">Choisir…</option>${agentOptions()}</select></label>
        <label>Consignes pour l’agent<textarea name="description" rows="7" required placeholder="Ce que l’agent doit faire à chaque exécution"></textarea></label>
        <div class="grid2">
          <label>Mode<select name="mode"><option value="create_issue">Créer un ticket par exécution</option><option value="run_only">Exécuter seulement (sans ticket)</option></select></label>
          <label>Titre des tickets<input name="titleTemplate" placeholder="Rapport {{date}}" /></label>
        </div>
        <label>Quand (cron)<input name="cron" class="mono" placeholder="0 9 * * 1-5" /></label>
        <div class="cron-preview muted small"></div>
        ${CRON_HELP}
        <button type="submit" class="primary wide">${icon("alarm-clock")} Créer la tâche planifiée</button>
      </form>`;
    el.querySelector(".close").onclick = onClose;
    const form = el.querySelector("form");
    const preview = el.querySelector(".cron-preview");
    Promise.all([import("./templates.js"), import("./packs.js")]).then(([{ bindChips, chipsHtml }, { models }]) => {
      const list = models("schedules");
      form.querySelector(".tpl-at").outerHTML = chipsHtml(list, icon, esc);
      bindChips(form, list, (m) => ({ title: m.label, description: m.text, cron: m.cron, titleTemplate: m.ticket }));
    }, () => {}); // sans modèles, le formulaire marche pareil
    form.elements.cron.addEventListener("input", (e) => (preview.textContent = previewOf(e.target.value)));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = form.elements;
      // Un modèle a pu laisser un blanc à remplir : sinon l'agent partirait chaque jour avec « [écris tes sujets ici] ».
      if (/\[écris [^\]]*\]/.test(f.description.value)) return f.description.focus(), toast("Complète d’abord la partie entre crochets dans les consignes.", false);
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const out = await api("/api/schedules", {
          title: f.title.value, agentId: f.agentId.value, description: f.description.value, mode: f.mode.value,
          titleTemplate: f.titleTemplate.value, cron: f.cron.value.trim(), tz: TZ,
        });
        toast("Tâche planifiée créée.");
        onChanged();
        id = out.id;
        detail = null;
        editing = false;
        render();
        load();
      } catch (err) {
        toast(err.message, false);
        btn.disabled = false;
      }
    });
  }

  function renderEdit(s) {
    const trig = triggers
      ? triggers.length
        ? triggers
            .map((t) => `<form class="trig" data-trig="${t.id}">
              ${t.kind === "schedule"
                ? `<input name="cron" class="mono" value="${esc(t.cron ?? "")}" /><span class="muted small">${esc(cronText(t.cron))}</span>`
                : `<span>${esc(t.kind)}</span>`}
              <label class="check inline"><input type="checkbox" name="enabled" ${t.enabled ? "checked" : ""}/> actif</label>
              <button type="submit">Enregistrer</button><button type="button" class="danger" data-act="trig-del">Supprimer</button></form>`)
            .join("")
        : `<p class="muted">Aucun horaire : la tâche ne tourne qu’à la main.</p>`
      : `<p class="muted">Chargement des horaires…</p>`;
    return `
      <form class="sched-form sched-edit">
        <label>Titre<input name="title" required maxlength="200" value="${esc(s.title)}" /></label>
        <label>Agent responsable<select name="agentId">${agentOptions(s.agentId)}</select></label>
        <label>Consignes pour l’agent<textarea name="description" rows="8">${esc(detail?.description ?? "")}</textarea></label>
        <div class="grid2">
          <label>Mode<select name="mode"><option value="create_issue" ${s.mode === "create_issue" ? "selected" : ""}>Créer un ticket par exécution</option><option value="run_only" ${s.mode === "run_only" ? "selected" : ""}>Exécuter seulement (sans ticket)</option></select></label>
          <label>Titre des tickets<input name="titleTemplate" value="${esc(detail?.titleTemplate ?? "")}" /></label>
        </div>
        <div class="row"><button type="button" data-act="cancel-edit">Annuler</button><button type="submit" class="primary">${icon("save")} Enregistrer</button></div>
      </form>
      <div class="section-title">Horaires</div>
      ${trig}
      <form class="trig-add"><input name="cron" class="mono" placeholder="nouveau cron, ex. : 0 9 * * 1-5" required /><button type="submit">${icon("plus")} Ajouter un horaire</button></form>
      ${CRON_HELP}
      <div class="section-title danger-title">Zone à risque</div>
      <button type="button" class="danger" data-act="delete">${icon("trash-2")} Supprimer la tâche planifiée</button>`;
  }

  function render() {
    if (id === "new") return renderCreate();
    const data = getData();
    const s = data?.schedules.find((x) => x.id === id);
    if (!s) return void (el.hidden = true);
    el.hidden = false;
    const a = data.agents.find((x) => x.id === s.agentId);
    const auth = getAuth();
    const trig = s.triggers.map((t) => (t.cron ? `<code>${esc(t.cron)}</code> ${esc(t.tz ?? "")}` : esc(t.kind))).join("<br>");
    let body;
    if (!auth.enabled && !auth.read) body = `<p class="muted">L’historique et les actions sont désactivés sur ce serveur.</p>`;
    else if (!canSee(auth)) body = `<button type="button" class="primary wide" data-act="login">${icon("lock")} Se connecter pour voir l’historique et les actions</button>`;
    else if (!detail) body = `<p class="muted">Chargement…</p>`;
    else if (detail.error) body = `<p class="error">${esc(detail.error)}</p>`;
    else if (editing) body = renderEdit(s);
    else
      body = `
        <div class="run-actions">
          <button type="button" class="primary" data-act="trigger">${icon("play")} Lancer maintenant</button>
          ${s.status === "active" ? `<button type="button" data-act="pause">${icon("pause")} Mettre en pause</button>` : `<button type="button" data-act="resume">${icon("play")} Reprendre</button>`}
          <button type="button" data-act="edit">${icon("pencil")} Modifier</button>
        </div>
        ${detail.description ? `<div class="section-title">Consignes</div><div class="desc-box">${esc(detail.description)}</div>` : ""}
        <div class="section-title">Historique des exécutions</div>
        ${detail.runs.length
          ? detail.runs
              .map((r) => `<div class="run ${r.status === "failed" ? (r.acked ? "acked" : "failed") : ""}"><div class="run-top"><span class="pill">${RUN_STATUS[r.status] ?? esc(r.status)}${r.status === "failed" && r.acked ? ` · ${icon("archive")} archivé` : ""}</span><small class="muted">${esc(when(r.at))} · ${esc({ schedule: "planifiée", manual: "manuelle", webhook: "webhook", api: "API" }[r.source] ?? r.source)}</small></div>
                ${r.issue ? `<div class="run-what"><b>${esc(r.issue.identifier)}</b> ${esc(r.issue.title)} <span class="muted small">(${esc(statusLabel(r.issue.status))})</span></div>` : ""}
                ${r.failure ? `<div class="error small">${esc(r.failure)}</div>` : ""}
                ${r.status === "failed" ? `<div class="run-actions">
                  <button type="button" data-act="trigger">${icon("repeat-2")} Relancer</button>
                  ${r.issue && !["done", "cancelled"].includes(r.issue.status) ? `<button type="button" class="primary" data-act="issue-done" data-issue="${r.issue.id}" data-label="${esc(r.issue.identifier)}">${icon("circle-check")} Terminer le ticket</button>
                  <button type="button" class="danger" data-act="issue-cancel" data-issue="${r.issue.id}" data-label="${esc(r.issue.identifier)}">${icon("ban")} Annuler le ticket</button>` : ""}
                  <button type="button" data-act="ack" data-run="${r.id}" data-ack="${r.acked ? "0" : "1"}">${r.acked ? `${icon("undo-2")} Désarchiver l’échec` : `${icon("archive")} Archiver l’échec`}</button>
                </div>` : ""}</div>`)
              .join("")
          : `<p class="muted">N’a pas encore tourné.</p>`}`;
    el.innerHTML = `<button class="close" type="button" aria-label="Fermer">${icon("x")}</button>
      <h2>${esc(s.title)}</h2>
      <div class="meta"><span class="badge ${s.status}">${s.status === "active" ? "active" : "en pause"}</span> Tâche planifiée · ${s.mode === "create_issue" ? "crée un ticket à chaque exécution" : "exécute seulement (sans ticket)"}</div>
      <dl class="facts">
        <dt>Responsable</dt><dd>${a ? `<a href="#" data-act="agent">${esc(a.name)}</a> <small class="muted">${esc(a.machine)}</small>` : "—"}</dd>
        <dt>Fréquence</dt><dd>${esc(cadence(s))}<br><small class="muted">${trig}</small></dd>
        <dt>Prochaine</dt><dd>${s.status === "active" ? esc(when(s.nextRunAt)) : "—"}</dd>
        <dt>Dernière</dt><dd>${esc(when(s.lastRunAt))}${s.lastRun ? ` · ${RUN_STATUS[s.lastRun.status] ?? esc(s.lastRun.status)}` : ""}</dd>
      </dl>
      ${body}`;
    el.querySelector(".close").onclick = onClose;
  }

  async function load() {
    const want = id;
    try {
      const d = await api(`/api/schedules/${want}`);
      if (want === id) detail = d;
    } catch (e) {
      if (want === id) detail = { error: e.message };
    }
    render();
  }

  async function loadTriggers() {
    try {
      triggers = (await api(`/api/schedules/${id}/triggers`)).triggers;
    } catch (e) {
      triggers = [];
      toast(e.message, false);
    }
    render();
  }

  async function run(fn, msg) {
    try {
      await fn();
      toast(msg);
      onChanged();
      return true;
    } catch (err) {
      toast(err.message, false);
      return false;
    }
  }

  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || id === "new") return;
    e.preventDefault();
    const s = getData()?.schedules.find((x) => x.id === id);
    const act = b.dataset.act;
    if (act === "login") return login();
    if (act === "agent") return onAgent(s.agentId);
    if (act === "edit") {
      editing = true;
      triggers = null;
      render();
      return loadTriggers();
    }
    if (act === "cancel-edit") {
      editing = false;
      return render();
    }
    if (act === "ack") {
      const on = b.dataset.ack === "1";
      if (await run(() => api("/api/acks", { id: b.dataset.run, ack: on }), on ? "Échec archivé : il ne figure plus en attente." : "Échec désarchivé.")) {
        detail = null;
        render();
        load();
      }
      return;
    }
    if (act === "issue-done" || act === "issue-cancel") {
      const status = act === "issue-done" ? "done" : "cancelled";
      if (!confirm(`${status === "done" ? "Terminer" : "Annuler"} ${b.dataset.label}?`)) return;
      if (await run(() => api(`/api/issues/${b.dataset.issue}/status`, { status }), `${b.dataset.label} ${status === "done" ? "terminé" : "annulé"}.`)) {
        detail = null;
        render();
        load();
      }
      return;
    }
    if (act === "trig-del") {
      const tid = b.closest("form").dataset.trig;
      if (!confirm("Supprimer cet horaire ?")) return;
      if (await run(() => api(`/api/schedules/${id}/triggers/${tid}/delete`, {}), "Horaire supprimé.")) loadTriggers();
      return;
    }
    if (act === "delete") {
      const typed = prompt(`Supprimer efface la tâche "${s.title}" et ses horaires. Pour confirmer, tape SUPPRIMER :`);
      if (typed !== "SUPPRIMER") return typed !== null && toast("La confirmation ne correspond pas ; rien n’a été supprimé.", false);
      if (await run(() => api(`/api/schedules/${id}/delete`, {}), "Tâche planifiée supprimée.")) onClose();
      return;
    }
    const ask = { trigger: `Lancer "${s.title}" maintenant?`, pause: `Mettre en pause "${s.title}"? Elle s’arrête jusqu’à ce que tu la reprennes.`, resume: `Reprendre "${s.title}"?` }[act];
    if (!ask || !confirm(ask)) return;
    b.disabled = true;
    const okRun = await run(
      () => (act === "trigger" ? api(`/api/schedules/${id}/trigger`, {}) : api(`/api/schedules/${id}/status`, { status: act === "pause" ? "paused" : "active" })),
      act === "trigger" ? "Exécution lancée ; l’agent va commencer." : act === "pause" ? "Tâche mise en pause." : "Tâche reprise.",
    );
    if (okRun && act !== "trigger") s.status = act === "pause" ? "paused" : "active";
    detail = null;
    render();
    load();
  });

  el.addEventListener("submit", async (e) => {
    if (id === "new") return;
    e.preventDefault();
    const f = e.target;
    if (f.classList.contains("sched-edit")) {
      const s = getData()?.schedules.find((x) => x.id === id);
      const v = f.elements;
      const body = {};
      if (v.title.value !== s.title) body.title = v.title.value;
      if (v.agentId.value !== s.agentId) body.agentId = v.agentId.value;
      if (v.mode.value !== s.mode) body.mode = v.mode.value;
      if (v.description.value !== (detail?.description ?? "")) body.description = v.description.value;
      if (v.titleTemplate.value !== (detail?.titleTemplate ?? "")) body.titleTemplate = v.titleTemplate.value;
      if (!Object.keys(body).length) return toast("Rien n’a changé.");
      if (await run(() => api(`/api/schedules/${id}/update`, body), "Tâche mise à jour.")) {
        Object.assign(s, body.title ? { title: body.title } : {}, body.agentId ? { agentId: body.agentId } : {}, body.mode ? { mode: body.mode } : {});
        editing = false;
        detail = null;
        render();
        load();
      }
    } else if (f.classList.contains("trig")) {
      const body = { enabled: f.elements.enabled.checked };
      if (f.elements.cron) body.cron = f.elements.cron.value.trim();
      if (await run(() => api(`/api/schedules/${id}/triggers/${f.dataset.trig}`, { ...body, tz: TZ }), "Horaire enregistré.")) loadTriggers();
    } else if (f.classList.contains("trig-add")) {
      if (await run(() => api(`/api/schedules/${id}/triggers`, { cron: f.elements.cron.value.trim(), tz: TZ }), "Horaire ajouté.")) loadTriggers();
    }
  });

  return {
    show(next) {
      if (next !== id) {
        detail = null;
        editing = false;
        triggers = null;
      }
      id = next;
      if (!id) return void (el.hidden = true);
      render();
      if (id !== "new" && canSee(getAuth()) && !detail) load();
    },
    create() {
      this.show("new");
    },
    refresh() {
      if (id && id !== "new" && !editing) render();
    },
    authChanged() {
      detail = null;
      if (id && id !== "new") {
        render();
        if (canSee(getAuth())) load();
      }
    },
    get id() {
      return id;
    },
  };
}
