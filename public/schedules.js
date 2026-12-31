// Tarefas agendadas (autopilots do Multica): lista lateral, agenda das
// próximas 24 h e painel de cada tarefa com histórico e ações.
import { finder } from "./find.js";
import { firstAgent, noAgent } from "./first-agent.js";
import { icon } from "./icons.js";
import { api } from "./agent-panel.js";
import { choices } from "./choices.js";
import { cronOfPick, cronOk, cronText, occurrences, pickOf, sameCron, splitTz } from "./cron.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { TZ, clockAt, dateAt, dayAt } from "./locale.js";
import { SILENT } from "./reach.js";
import { put } from "./reread.js";
import { canSee, guard, setupHtml } from "./readonly.js";
import { runState, statusLabel } from "./statuses.js";
import { WAITS, busyOn, isOff, offNote } from "./work.js";
import { holdFocus, keepFocus } from "./keep-focus.js";
import { ask, typeIn } from "./pick.js";
import { createUndo } from "./undo.js";
import { shift, todayIs } from "./when.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** L'état d'une exécution, avec son signe. */
const runTag = (status) => (([label, , ic]) => `${icon(ic)} ${label}`)(runState(status));
/** Ce qui a lancé une exécution. */
const SOURCE = { schedule: "à l’heure prévue", manual: "lancée à la main", webhook: "sur un appel extérieur", api: "par un programme" };

function when(iso) {
  if (!iso) return "—";
  const today = todayIs(), day = dayAt(iso), hm = clockAt(iso);
  if (day === today) return `aujourd’hui ${hm}`;
  if (day === shift(today, 1)) return `demain ${hm}`;
  if (day === shift(today, -1)) return `hier ${hm}`;
  return `${dateAt(iso, { day: "2-digit", month: "2-digit" })} ${hm}`;
}

/** Le fuseau où un horaire part vraiment ; vide si Multica ne le dit pas. */
const zoneOf = (t) => splitTz(t.cron).tz ?? t.tz ?? "";
/** Qui s'en charge : un agent, ou une équipe. */
const ownerOf = (s, agents) => agents.get(s.agentId)?.name ?? (s.squadId ? `Équipe${s.squad ? ` ${s.squad}` : ""}` : null);

function cadence(s) {
  const t = s.triggers.filter((x) => x.kind === "schedule" && x.cron);
  if (t.length) return t.map((x) => `${cronText(x.cron)}${zoneOf(x) && zoneOf(x) !== TZ ? ` (${zoneOf(x)})` : ""}`).join(" + ");
  return s.triggers.some((x) => x.kind === "webhook") ? "Sur un appel extérieur" : "À la main";
}

/** Les heures d'une suite de départs, en clair : les douze premières, puis combien d'autres. */
export function hoursOf(occ) {
  const hours = occ.slice(0, 12).map((t) => clockAt(t)).join(", ");
  return !occ.length ? "aucun départ" : occ.length > 12 ? `${hours} et ${occ.length - 12} autres` : hours;
}
const next24 = (s) => (s.status === "active" ? s.triggers.filter((t) => t.cron).flatMap((t) => occurrences(t.cron, t.tz, Date.now(), 24)).sort((a, b) => a - b) : []);

/** Un échec se lit aussi en toutes lettres : un point de couleur ne dirait rien à qui ne la voit pas. */
const failMark = (s) => (s.lastRun?.status === "failed" && !s.lastRun.acked ? `<span class="fail-mark" title="La dernière exécution a échoué">${icon("circle-alert")} Échec</span> · ` : "");

// ---------- lista lateral ----------

const matches = (s, { agents, query, filter }) => (filter === "all" || s.status === filter) && (!query || finder(query)([s.title, ownerOf(s, agents), cadence(s)].join(" ")));

export function renderScheduleList(el, { data, query, filter, selectedId }) {
  const agents = new Map(data.agents.map((a) => [a.id, a]));
  const list = data.schedules.filter((s) => matches(s, { agents, query, filter }));
  put(el, list.length
    ? list
        .map((s) => {
          const who = ownerOf(s, agents);
          return `<li class="sched ${s.id === selectedId ? "selected" : ""} ${s.status}" data-sched="${s.id}">
            <span class="when">${s.status === "paused" ? `${icon("pause")} en pause` : esc(when(s.nextRunAt))}</span>
            <span class="name"><button type="button" class="bare" data-at="${s.id}">${esc(s.title)}</button><small>${failMark(s)}${who ? `${esc(who)} · ` : ""}${esc(cadence(s))}</small></span></li>`;
        })
        .join("")
    : `<li class="empty">Aucune tâche trouvée.</li>`);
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

export function renderAgenda(el, { data, query = "", filter = "all", selectedId }) {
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
  const startHour = dateAt(now, { hour: "2-digit" });
  const hourMarks = Array.from({ length: H / 3 + 1 }, (_, i) => {
    const t = now + i * 3 * 3600_000;
    return `<span style="left:${(i * 3 * 100) / H}%">${dateAt(t, { hour: "2-digit" })}</span>`;
  }).join("");

  const row = ({ s, occ }) => {
    const at = (t) => dateAt(t);
    const ticks = tracks(occ, now, H)
      .map((x) => (x.width ? `<i class="band" style="left:${x.left}%;width:${x.width}%" title="Du ${at(x.from)} au ${at(x.to)}"></i>` : `<i style="left:${x.left}%" title="${at(x.from)}"></i>`))
      .join("");
    return `<div class="arow ${s.status} ${s.id === selectedId ? "selected" : ""}" role="row" data-sched="${s.id}">
      <div class="atitle" role="cell"><button type="button" class="bare" data-at="${s.id}"><b>${esc(s.title)}</b></button><small>${failMark(s)}${esc(ownerOf(s, agents) ?? "—")} · ${esc(cadence(s))}</small></div>
      <div class="anext" role="cell">${s.status === "paused" ? `<span class="badge paused">en pause</span>` : esc(when(s.nextRunAt))}</div>
      <div class="atrack" role="cell">${ticks}<span class="sr-only">${hoursOf(occ)}</span></div>
    </div>`;
  };
  // Les chiffres du haut restent ceux de tout l'espace ; le tableau suit la recherche, comme la liste.
  const sorted = rows.filter(({ s }) => matches(s, { agents, query, filter })).sort((a, b) => (a.s.status === b.s.status ? (a.occ[0] ?? 9e15) - (b.occ[0] ?? 9e15) : a.s.status === "active" ? -1 : 1));
  put(el, `
    <div class="agenda-top"><h2>Agenda des prochaines 24 heures</h2><div class="row">${fails ? `<button type="button" data-ack-all>${icon("archive")} Archiver tous les échecs (${fails})</button>` : ""}<button type="button" class="primary" data-new-sched>${icon("plus")} Nouvelle tâche planifiée</button></div></div>
    <div class="agenda-head">
      <div class="kpi"><b>${active.length}</b><span>${active.length > 1 ? "tâches actives" : "tâche active"}</span></div>
      <div class="kpi"><b>${data.schedules.length - active.length}</b><span>en pause</span></div>
      <div class="kpi ${fails ? "bad" : ""}"><b>${fails}</b><span>${fails > 1 ? "échecs" : "échec"} en attente</span></div>
      <div class="kpi"><b>${in24}</b><span>${in24 > 1 ? "exécutions" : "exécution"} dans les prochaines 24 h</span></div>
      <div class="kpi wide"><b>${next ? clockAt(next.occ[0]) : "—"}</b><span>${next ? `prochaine : ${esc(next.s.title)}` : "aucune dans les prochaines 24 h"}</span></div>
    </div>
    <div class="agenda-grid" role="table" aria-label="Tâches planifiées">
      <div class="arow header" role="row"><div class="atitle" role="columnheader">Tâche · agent · fréquence</div><div class="anext" role="columnheader">Prochaine</div><div class="atrack scale" role="columnheader" aria-label="Départs des prochaines 24 heures">${hourMarks}<em style="left:0" title="maintenant (${startHour})"></em></div></div>
      ${sorted.map(row).join("")}
    </div>
    ${sorted.length ? "" : data.schedules.length
      ? `<div class="a-none"><p>Aucune tâche planifiée ne correspond.</p><button type="button" data-unsearch>${icon("x")} Tout afficher</button></div>`
      : `<div class="a-none"><p>Aucune tâche planifiée pour l’instant.</p><button type="button" data-new-sched>${icon("plus")} En créer une</button></div>`}
    <p class="muted small">Heures du fuseau ${esc(TZ)}. Chaque trait est une exécution prévue dans les prochaines 24 h ; une bande, des exécutions très rapprochées.</p>`);
}

// ---------- choisir un horaire ----------

const WEEK = [[1, "lun"], [2, "mar"], [3, "mer"], [4, "jeu"], [5, "ven"], [6, "sam"], [0, "dim"]];
const RHYTHMS = [["day", "Chaque jour"], ["work", "Du lundi au vendredi"], ["days", "Certains jours"], ["month", "Chaque mois"], ["cron", "Mode avancé (cron)"]];
/** Le jour et l'heure se choisissent ; le champ « cron », montré en mode avancé, garde ce qui part au serveur. */
const pickHtml = (cron = "", { byHand = false } = {}) => `<div class="when-pick" data-cron="${esc(cron)}">
    <div class="wp-line"><label>Quand<select name="every" required><option value="">Choisir…</option>${RHYTHMS.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}${byHand ? `<option value="none">Pas d’horaire, seulement à la main</option>` : ""}</select></label>
      <label data-for="month">Le<input type="number" name="dom" min="1" max="31" value="1" /></label>
      <label data-for="day work days month">À<input type="time" name="time" value="09:00" /></label></div>
    <div class="wp-days" data-for="days" role="group" aria-label="Jours">${WEEK.map(([n, l]) => `<label><input type="checkbox" name="day" value="${n}" />${l}</label>`).join("")}</div>
    <label data-for="cron">Cron à cinq champs<input name="cron" class="mono" placeholder="0 9 * * 1-5" /><small>Minute, heure, jour du mois, mois, jour de la semaine. Ex. : <code>*/30 7-23 * * *</code> (toutes les 30 min, de 7 h à 23 h 30).</small></label>
    <p class="cron-preview muted small" role="status"></p></div>`;
const part = (box, name) => box.querySelector(`[name="${name}"]`);
const pickedOf = (box) => ({ every: part(box, "every").value, time: part(box, "time").value, dom: part(box, "dom").value, days: [...box.querySelectorAll('[name="day"]:checked')].map((x) => Number(x.value)) });
function showPick(box) {
  const { every, dom } = pickedOf(box), cron = part(box, "cron").value.trim();
  part(box, "dom").disabled = every !== "month"; // caché, un nombre faux bloquerait l'envoi sans rien montrer
  for (const x of box.querySelectorAll("[data-for]")) x.hidden = !x.dataset.for.split(" ").includes(every);
  box.querySelector(".cron-preview").textContent = !every || every === "none" ? "" : cronOk(cron) ? `→ ${cronText(cron)}${every === "month" && dom > 28 ? " (les mois plus courts sont sautés)" : ""}` : every === "cron" ? "Horaire incomplet ou impossible." : "Choisis au moins un jour, et une heure.";
}
function setPick(box, cron) {
  part(box, "cron").value = cron;
  if (cron) {
    const p = pickOf(cron);
    (part(box, "every").value = p.every), (part(box, "time").value = p.time), (part(box, "dom").value = p.dom);
    for (const x of box.querySelectorAll('[name="day"]')) x.checked = p.days.includes(Number(x.value));
  } else part(box, "every").value = "";
  showPick(box);
}
/** Un choix écrit le cron ; un cron posé par un modèle ou un brouillon règle les choix. */
function onPick(target) {
  const box = target.closest?.(".when-pick");
  if (!box) return;
  const field = part(box, "cron"), p = pickedOf(box);
  if (target !== field) {
    if (p.every !== "cron") field.value = cronOfPick(p);
    field.dispatchEvent(new Event("input", { bubbles: true })); // le brouillon suit
  } else if (p.every !== "cron" && field.value !== cronOfPick(p)) setPick(box, field.value);
  else showPick(box);
}

// ---------- painel da tarefa ----------

const DRAFTS = ["title", "worker", "description", "mode", "titleTemplate", "cron", "project", "tz"], FEW = 12; // FEW : les départs montrés d'abord
const DOWN = "Multica ne lance pas une tâche en pause : reprends-la d’abord.";

export function createScheduleDrawer(el, { getData, getAuth, login, onClose, onAgent, onProject = () => {}, onForm = () => {}, toast, onChanged = () => {} }) {
  let id = null; // id da tarefa, ou "new" para criar
  let detail = null;
  let editing = false;
  let triggers = null;
  let start = {}; // ce que le formulaire montrait à l'ouverture : seul ce qui en diffère part
  let starts = null; // ce qui la lance, lu quand on le déplie : { items, calls } ou { error }
  let every = false; // tous ses départs, pas seulement les douze derniers
  const names = {}; // projets et membres, par identifiant, lus seulement si la tâche en a ; false : illisibles
  let back = null; // ce qui avait la main avant l'ouverture
  const undo = createUndo({ toast });
  guard(el, getAuth);
  el.addEventListener("input", (e) => e.target.type !== "checkbox" && onPick(e.target));
  el.addEventListener("change", (e) => e.target.type === "checkbox" && onPick(e.target));
  const dress = (root) => root.querySelectorAll(".when-pick").forEach((box) => setPick(box, box.dataset.cron));

  /** Les agents ; les équipes s'ajoutent dès que leur liste est lue. */
  const agentOptions = (sel) =>
    (getData()?.agents ?? [])
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((a) => `<option value="agent:${a.id}"${`agent:${a.id}` === sel ? " selected" : ""}>${esc(a.name)} · ${esc(a.machine)}${offNote(a)}</option>`)
      .join("");
  /** Le responsable d'aujourd'hui, quand la liste des agents ne le contient pas : sans lui, le premier de la liste serait choisi. */
  const otherOwner = (v, s) => (!s || (getData()?.agents ?? []).some((a) => `agent:${a.id}` === v.worker) ? "" : `<option value="${esc(v.worker)}" selected>${esc((s && ownerOf(s, new Map())) ?? "Responsable actuel, absent de la liste")}</option>`);
  /** Les réglages d'une tâche : le même formulaire pour en créer une et pour la modifier. `v` : ses valeurs ; `s` : la tâche, si elle existe. */
  const fieldsHtml = (v, s = null, more = "") => `
        <label>Titre<input name="title" required maxlength="200" placeholder="Ex. : Rapport hebdomadaire des prospects" value="${esc(v.title)}" /></label>
        <label>Responsable<select name="worker"${s ? "" : " required"}>${s ? "" : `<option value="">Choisir…</option>`}${otherOwner(v, s)}${agentOptions(v.worker)}</select></label>
        <label>Consignes<textarea name="description" rows="8" ${s ? "" : "required "}placeholder="Ce que l’agent doit faire à chaque exécution">
${esc(v.description)}</textarea></label>
        <div class="grid2">
          <label>À chaque fois<select name="mode"><option value="create_issue">Créer un ticket</option><option value="run_only"${v.mode === "run_only" ? " selected" : ""}>Exécuter sans ticket</option></select></label>
          <label>Titre des tickets<input name="titleTemplate" maxlength="200" placeholder="Rapport {{date}}" value="${esc(v.titleTemplate)}" /></label>
        </div>
        ${more}
        <details class="x-extra"${v.project || v.subscribers?.length || (!s && v.tz !== TZ) ? " open" : ""}><summary>${icon("sliders-horizontal")}<span>Plus d’options</span>${icon("chevron-down")}</summary><div>
          <label>Projet<select name="project"><option value="">Aucun</option>${v.project ? `<option value="${esc(v.project)}" selected>Projet actuel</option>` : ""}</select></label><div data-projects hidden></div>
          <div class="sched-who" role="group" aria-label="Membres prévenus"><b>Membres prévenus</b><div data-who><p class="muted small">Chargement…</p></div></div>
          ${s ? "" : `<label>Fuseau horaire<input name="tz" value="${esc(v.tz)}" placeholder="Europe/Paris" autocomplete="off" spellcheck="false" /></label>`}
        </div></details>`;
  /** Les listes lues à Multica arrivent après le formulaire : rien de ce qui y est déjà choisi ne bouge. */
  function fillLists(form, v) {
    choices("squads").then((list) => {
      const f = form.elements.worker, other = list.filter((o) => ![...f.options].some((x) => x.value === `squad:${o.value}`));
      if (other.length) f.insertAdjacentHTML("beforeend", `<optgroup label="Équipes">${other.map((o) => `<option value="squad:${esc(o.value)}">${esc(o.label)}</option>`).join("")}</optgroup>`);
      const was = v.kept?.worker;
      if (was && !f.value && [...f.options].some((x) => x.value === was)) f.value = was;
    }, () => {}); // sans elles, les agents restent
    const more = form.querySelector(".x-extra"), who = form.querySelector("[data-who]"), trouble = form.querySelector("[data-projects]");
    const again = (say) => `<p class="error small">${say}</p><button type="button" data-lists>Réessayer</button>`;
    let asked = null, hired = null; // projets et membres : demandés, sauf échec
    const fill = () => {
      if (!more.open) return;
      asked ??= choices("projects").then((list) => {
        const f = form.elements.project, now = f.value;
        f.innerHTML = `<option value="">Aucun</option>${now && !list.some((o) => o.value === now) ? `<option value="${esc(now)}">Projet actuel, absent de la liste</option>` : ""}${list.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("")}`;
        (f.value = now), (trouble.hidden = true);
      }, () => ((asked = null), (trouble.innerHTML = again("Les projets n’ont pas pu être lus.")), (trouble.hidden = false)));
      hired ??= choices("members").then((list) => {
        const on = new Set(v.subscribers ?? []), gone = [...on].filter((x) => !list.some((o) => o.value === x));
        who.innerHTML = [...list, ...gone.map((x) => ({ value: x, label: "Membre absent de la liste" }))].map((o) => `<label class="check inline"><input type="checkbox" name="subscriber" value="${esc(o.value)}"${on.has(o.value) ? " checked" : ""} /> ${esc(o.label)}</label>`).join("") || `<p class="muted small">Personne d’autre dans cet espace.</p>`;
      }, () => ((hired = null), (who.innerHTML = again("Les membres n’ont pas pu être lus."))));
    };
    more.addEventListener("toggle", fill);
    more.addEventListener("click", (e) => e.target.closest("[data-lists]") && fill());
    fill();
  }
  const peopleOf = (form) => [...form.querySelectorAll('[name="subscriber"]:checked')].map((x) => x.value).sort().join();
  /** Les valeurs du formulaire. Les membres n'y sont qu'une fois leur liste lue : absents, ils ne changent pas. */
  const valuesOf = (form) => ({
    ...Object.fromEntries(DRAFTS.filter((n) => form.elements[n]).map((n) => [n, form.elements[n].value])),
    ...(form.querySelector('[name="subscriber"]') ? { subscribers: peopleOf(form) } : {}),
  });

  function renderCreate() {
    // Ce qui est écrit reste sur ce navigateur tant que la tâche n'est pas créée.
    const kept = (n) => draftOf(`planifiee:${n}`), was = { ...Object.fromEntries(DRAFTS.map((n) => [n, kept(n)])), tz: kept("tz") || TZ, subscribers: kept("subscribers").split(",").filter(Boolean) };
    el.hidden = false;
    el.innerHTML = `<button class="close" type="button" aria-label="Fermer">${icon("x")}</button>
      <h2 id="sched-titre">Nouvelle tâche planifiée</h2>
      ${noAgent(getData()) ? firstAgent(getData()) : ""}
      <form class="sched-form"><div class="tpl-at"></div>${fieldsHtml(was, null, pickHtml(was.cron, { byHand: true }))}
        <button type="submit" class="primary wide">${icon("alarm-clock")} Créer la tâche planifiée</button>
      </form>`;
    el.querySelector(".close").onclick = onClose;
    const form = el.querySelector("form");
    setPick(form.querySelector(".when-pick"), was.cron);
    fillLists(form, { ...was, kept: was });
    form.addEventListener("input", ({ target: { name, value } }) => {
      if (name === "subscriber") keepDraft("planifiee:subscribers", peopleOf(form));
      else if (DRAFTS.includes(name)) keepDraft(`planifiee:${name}`, value === { mode: "create_issue", tz: TZ }[name] ? "" : value);
    });
    Promise.all([import("./templates.js"), import("./packs.js")]).then(([{ bindChips, chipsHtml }, { models }]) => {
      const list = models("schedules");
      form.querySelector(".tpl-at").outerHTML = chipsHtml(list, icon, esc);
      bindChips(form, list, (m) => ({ title: m.label, description: m.text, cron: m.cron, titleTemplate: m.ticket }));
    }, () => {}); // sans modèles, le formulaire marche pareil
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = form.elements;
      // Un modèle a pu laisser un blanc à remplir : sinon l'agent partirait chaque jour avec « [écris tes sujets ici] ».
      if (/\[écris [^\]]*\]/.test(f.description.value)) return f.description.focus(), toast("Complète d’abord la partie entre crochets dans les consignes.", false);
      const cron = f.every.value === "none" ? "" : f.cron.value.trim(), tz = f.tz.value.trim();
      if (!tz) return (form.querySelector(".x-extra").open = true), f.tz.focus(), toast("Indique le fuseau horaire, par exemple Europe/Paris.", false);
      if (f.every.value !== "none" && !timeOk(form)) return;
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      try {
        const out = await api("/api/schedules", {
          title: f.title.value, worker: f.worker.value, description: f.description.value, mode: f.mode.value,
          titleTemplate: f.titleTemplate.value, cron, tz, project: f.project.value,
          subscribers: form.querySelector('[name="subscriber"]') ? peopleOf(form).split(",").filter(Boolean) : was.subscribers,
        });
        for (const n of [...DRAFTS, "subscribers"]) dropDraft(`planifiee:${n}`);
        toast(out.missing ? `${out.missing} Ajoute-le ici.` : "Tâche planifiée créée.", !out.missing);
        onChanged();
        if (id !== "new" || !form.isConnected) return; // une autre fiche a été ouverte pendant l'envoi
        id = out.id;
        detail = null;
        editing = false;
        render();
        await load();
        if (out.missing && id === out.id && detail?.raw) edit();
      } catch (err) {
        toast(err.message, false);
        btn.disabled = false;
      }
    });
  }
  /** L'horaire choisi est-il complet ? Sinon, le dire avant d'envoyer quoi que ce soit. */
  function timeOk(form) {
    if (cronOk(form.elements.cron.value)) return true;
    toast(form.querySelector(".cron-preview").textContent || "Choisis quand la tâche part.", false);
    part(form, "every").focus();
    return false;
  }

  const placeHtml = (zone, label = "") => `<div class="grid2"><label>Fuseau horaire<input name="tz" value="${esc(zone)}" placeholder="Europe/Paris" autocomplete="off" spellcheck="false" /></label><label>Nom (facultatif)<input name="label" maxlength="80" value="${esc(label)}" placeholder="Ex. : Matin" /></label></div>`;
  const hookSays = (t) => `Lancé par une adresse secrète, jamais affichée ici.${t.only ? ` Seulement : ${t.only}.` : ""}${t.lastAt ? ` Dernier appel : ${when(t.lastAt)}.` : ""}`;
  const trigsHtml = () => (triggers
    ? triggers.length
      ? triggers
          .map((t) => `<form class="trig" data-trig="${esc(t.id)}">
              ${t.kind === "schedule" ? `${pickHtml(splitTz(t.cron).cron)}${placeHtml(zoneOf(t), t.label)}`
                : `<span>${icon("link")} <b>${esc(t.label || (t.kind === "webhook" ? "Appel extérieur" : "Autre déclencheur"))}</b></span>${t.kind === "webhook" ? `<small class="muted">${esc(hookSays(t))}</small>` : ""}`}
              <div class="row"><label class="check inline"><input type="checkbox" name="enabled" ${t.enabled ? "checked" : ""}/> actif</label>
              <button type="submit">Enregistrer</button>${t.kind === "webhook" ? `<button type="button" data-act="hook-edit" data-tip="do:schedule-trigger-edit">${icon("pencil")} Nom et événements</button><button type="button" class="danger" data-act="hook-rotate" data-tip="do:schedule-trigger-rotate">Changer l’adresse secrète</button>` : ""}<button type="button" class="danger" data-act="trig-del">Supprimer</button></div></form>`)
          .join("")
      : `<p class="muted">Rien : la tâche ne part qu’à la main.</p>`
    : `<p class="muted">Chargement des horaires…</p>`);
  const trigOf = (f) => ({ enabled: f.elements.enabled.checked, ...(f.elements.cron ? { cron: f.elements.cron.value.trim(), tz: f.elements.tz.value.trim(), label: f.elements.label.value.trim() } : {}) });
  const trigWas = (t) => ({ enabled: Boolean(t.enabled), ...(t.kind === "schedule" ? { cron: splitTz(t.cron).cron, tz: zoneOf(t), label: t.label ?? "" } : {}) });
  /** Seulement ce qui a changé. Un fuseau écrit dans l'horaire lui-même ne va pas sans lui. */
  function trigDiff(f) {
    const t = triggers.find((x) => x.id === f.dataset.trig), was = trigWas(t), now = trigOf(f);
    const diff = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== was[k]));
    return splitTz(t.cron).tz && (diff.cron ?? diff.tz) !== undefined ? { ...diff, cron: now.cron, tz: now.tz } : diff;
  }
  /** Redessine les horaires seuls : le grand formulaire et les autres lignes gardent ce qui y est écrit. */
  function drawTriggers(saved = null) {
    const box = el.querySelector(".trigs");
    if (!box) return;
    const typed = [...box.querySelectorAll("form.trig")].filter((f) => f.dataset.trig !== saved && triggers?.length).map((f) => [f.dataset.trig, trigOf(f), f.dataset.was]).filter(([, now, was]) => JSON.stringify(now) !== was);
    box.innerHTML = trigsHtml();
    dress(box);
    for (const f of box.querySelectorAll("form.trig")) f.dataset.was = JSON.stringify(trigOf(f));
    for (const [trig, now] of typed) {
      const f = box.querySelector(`form.trig[data-trig="${CSS.escape(trig)}"]`);
      if (!f) continue;
      f.elements.enabled.checked = now.enabled;
      if (f.elements.cron) setPick(f.querySelector(".when-pick"), now.cron), (f.elements.tz.value = now.tz), (f.elements.label.value = now.label);
    }
  }

  const renderEdit = (s) => `
      <form class="sched-form sched-edit">${fieldsHtml({ ...detail.raw, worker: detail.worker, mode: s.mode, project: detail.project, subscribers: detail.subscribers }, s)}
        <div class="row"><button type="button" data-act="cancel-edit" title="Referme sans rien changer.">Annuler</button><button type="submit" class="primary" title="Les prochains départs suivront ces réglages.">${icon("save")} Enregistrer</button></div>
      </form>
      <div class="section-title">Ce qui la lance</div>
      <div class="trigs"></div>
      <form class="trig-add">${pickHtml()}${placeHtml(TZ)}<button type="submit" title="Un départ de plus. Les autres horaires restent.">${icon("plus")} Ajouter un horaire</button></form>
      <div class="section-title danger-title">Zone à risque</div>
      <button type="button" class="danger" data-act="delete">${icon("trash-2")} Supprimer la tâche planifiée</button>`;

  /** Le numéro et le titre d'un ticket, qui ouvrent sa fiche (voir le clic sur [data-wrun] dans app.js). */
  const ticketHtml = (i) => `<button type="button" class="link" data-wrun="" data-wissue="${esc(i.id)}" title="Ouvrir le ticket"><b>${esc(i.identifier)}</b> ${esc(i.title)}</button>`;

  function render() {
    if (id === "new") return renderCreate();
    const data = getData();
    const s = data?.schedules.find((x) => x.id === id);
    if (!s) return void (el.hidden = true);
    el.hidden = false;
    const a = data.agents.find((x) => x.id === s.agentId);
    const auth = getAuth();
    const trig = s.triggers.map((t) => (t.cron ? `<code>${esc(t.cron)}</code> ${esc(t.tz ?? "")}` : t.kind === "webhook" ? "Appel extérieur" : "Autre déclencheur")).join("<br>");
    const paused = s.status === "paused", off = paused ? ` disabled title="${DOWN}"` : "";
    let body;
    if (auth.unknown) body = `<p class="muted">${auth.unknown === "silent" ? SILENT : "Chargement…"}</p>`;
    else if (!auth.enabled && !auth.read) body = `<div class="muted small">${setupHtml("Ce bureau ne montre pas encore l’historique de cette tâche.")}</div>`;
    else if (!canSee(auth)) body = `<button type="button" class="primary wide" data-act="login">${icon("lock")} Se connecter pour voir l’historique et les actions</button>`;
    else if (!detail) body = `<p class="muted">Chargement…</p>`;
    else if (detail.error) body = `<p class="error">${esc(detail.error)}</p>`;
    else if (editing) body = renderEdit(s);
    else
      body = `
        <div class="run-actions">
          <button type="button" class="primary" data-act="trigger"${off}>${icon("play")} Lancer maintenant</button>
          ${!paused ? `<button type="button" data-act="pause">${icon("pause")} Mettre en pause</button>` : `<button type="button" data-act="resume">${icon("play")} Reprendre</button>`}
          <button type="button" data-act="edit">${icon("pencil")} Modifier</button>
        </div>
        ${paused ? `<p class="muted small">${DOWN}</p>` : a && isOff(a) ? `<p class="muted small">${WAITS}</p>` : ""}
        ${detail.description ? `<div class="section-title">Consignes</div><div class="desc-box">${esc(detail.description)}</div>` : ""}
        <div class="section-title">Historique des exécutions</div>
        ${detail.runs.length
          ? detail.runs.slice(0, every ? undefined : FEW)
              .map((r) => `<div class="run ${r.status === "failed" ? (r.acked ? "acked" : "failed") : ""}" data-start="${esc(r.id)}"><div class="run-top"><span class="pill">${runTag(r.status)}${r.status === "failed" && r.acked ? ` · ${icon("archive")} archivé` : ""}</span><small class="muted">${esc(when(r.at))} · ${SOURCE[r.source] ?? "autre départ"}</small></div>
                ${r.issue ? `<div class="run-what">${ticketHtml(r.issue)} <span class="muted small">(${esc(statusLabel(r.issue.status))})</span></div>` : r.issueId ? `<div class="run-what"><button type="button" class="link" data-wrun="" data-wissue="${esc(r.issueId)}">Ouvrir le ticket</button></div>` : ""}
                ${r.failure ? `<div class="error small">${esc(r.failure)}</div>` : ""}
                ${r.status === "failed" ? `<div class="run-actions">
                  <button type="button"${r.acked ? "" : ' class="primary"'} data-act="trigger"${off}>${icon("repeat-2")} Relancer</button>
                  ${r.issue && !["done", "cancelled"].includes(r.issue.status) ? `<button type="button" data-act="issue-done" data-was="${esc(r.issue.status)}" data-issue="${r.issue.id}" data-label="${esc(r.issue.identifier)}">${icon("circle-check")} Terminer le ticket</button>
                  <button type="button" class="danger" data-act="issue-cancel" data-was="${esc(r.issue.status)}" data-issue="${r.issue.id}" data-label="${esc(r.issue.identifier)}">${icon("ban")} Annuler le ticket</button>` : ""}
                  <button type="button" data-act="ack" data-run="${r.id}" data-ack="${r.acked ? "0" : "1"}">${r.acked ? `${icon("undo-2")} Désarchiver l’échec` : `${icon("archive")} Archiver l’échec`}</button>
                </div>` : ""}</div>`)
              .join("") + (every || detail.runs.length <= FEW ? "" : `<button type="button" class="wide" data-act="older" title="Jusqu’aux cinquante dernières">Voir les ${detail.runs.length - FEW} exécutions d’avant</button>`)
          : `<p class="muted">Pas encore d’exécution.</p>`}
        <details class="sched-starts"${starts ? " open" : ""}><summary title="Ses horaires et ses appels extérieurs, même arrêtés">Ce qui la lance</summary><div>${startsHtml()}</div></details>`;
    el.innerHTML = `<button class="close" type="button" aria-label="Fermer">${icon("x")}</button>
      <h2 id="sched-titre">${esc(s.title)}</h2>
      <div class="meta"><span class="badge ${s.status}">${s.status === "active" ? "active" : "en pause"}</span> Tâche planifiée · ${s.mode === "create_issue" ? "crée un ticket à chaque fois" : "s’exécute sans ticket"}</div>
      <dl class="facts">
        <dt>Responsable</dt><dd>${a ? `<a href="#" data-act="agent">${esc(a.name)}</a> <small class="muted">${esc(a.machine)}${offNote(a)}</small>` : esc(ownerOf(s, new Map()) ?? "—")}</dd>
        <dt>Fréquence</dt><dd>${esc(cadence(s))}<br><small class="muted">${trig}</small></dd>
        <dt>Prochaine</dt><dd>${s.status === "active" ? esc(when(s.nextRunAt)) : "—"}</dd>
        ${next24(s).length > 1 ? `<dt>Dans les 24 h</dt><dd>${hoursOf(next24(s))}</dd>` : ""}
        <dt>Dernière</dt><dd>${esc(when(s.lastRunAt))}${s.lastRun ? ` · ${runTag(s.lastRun.status)}` : ""}</dd>
        ${paused && detail?.pauseReason ? `<dt>Mise en pause</dt><dd>${esc(detail.pauseReason)}</dd>` : ""}
        ${detail?.project ? `<dt>Projet</dt><dd><a href="#" data-act="project">${esc(nameIn("projects", detail.project))}</a></dd>` : ""}
        ${detail?.titleTemplate && s.mode === "create_issue" ? `<dt>Titre des tickets</dt><dd>${esc(detail.titleTemplate)}</dd>` : ""}
        ${detail?.subscribers?.length ? `<dt>Prévenus</dt><dd>${esc(detail.subscribers.map((x) => nameIn("members", x)).join(", "))}</dd>` : ""}
      </dl>
      ${body}`;
    el.querySelector(".close").onclick = onClose;
    dress(el);
    el.querySelector(".sched-starts")?.addEventListener("toggle", (e) => (e.target.open ? starts ?? loadStarts() : (starts = null)));
    const form = el.querySelector(".sched-edit");
    if (form) (start = { ...valuesOf(form), subscribers: [...detail.subscribers].sort().join() }), drawTriggers(), fillLists(form, detail);
  }

  const nameIn = (kind, id) => (names[kind] ? names[kind].get(id) ?? "absent de la liste" : names[kind] === false ? "nom illisible pour l’instant" : "…");
  /** Le nom du projet et des membres prévenus : deux listes lues seulement si la tâche en a, et déjà gardées une minute. */
  function loadNames() {
    for (const [kind, need] of [["projects", detail.project], ["members", detail.subscribers?.length]]) {
      if (need) choices(kind).then((list) => new Map(list.map((o) => [o.value, o.label])), () => false).then((map) => {
        names[kind] = map;
        if (id && id !== "new" && !editing) keepFocus(el, render);
      });
    }
  }
  const callsHtml = ({ items, error }) => `<div class="section-title">Appels reçus</div>${error ? `<p class="error small">${esc(error)}</p>` : items.length
    ? items.map((c) => `<div class="run"><div class="run-top"><span>${esc(c.title)}</span>${c.badge ? `<span class="pill">${esc(c.badge.tag)}</span>` : ""}<small class="muted">${esc(when(c.at))}</small></div>${c.sub?.length ? `<small class="muted">${esc(c.sub.join(" · "))}</small>` : ""}</div>`).join("")
    : `<p class="muted">Aucun appel reçu.</p>`}`;
  /** Les horaires et les appels extérieurs, arrêtés compris : la liste des tâches, elle, ne connaît que ceux qui marchent. */
  const startsHtml = () => (starts?.error ? `<p class="error small">${esc(starts.error)}</p>` : !starts?.items ? `<p class="muted">Chargement…</p>`
    : (starts.items.length ? starts.items.map((t) => `<div class="run"><div class="run-top"><b>${esc(t.label || (t.kind === "schedule" ? cronText(t.cron) : t.kind === "webhook" ? "Appel extérieur" : "Autre déclencheur"))}</b><span class="pill">${t.enabled ? "Actif" : "Arrêté"}</span></div>
        <small class="muted">${esc([t.kind === "schedule" && t.label && cronText(t.cron), t.kind === "schedule" && zoneOf(t), t.kind === "webhook" && hookSays(t), t.kind === "schedule" && t.lastAt && `Dernier départ : ${when(t.lastAt)}`].filter(Boolean).join(" · "))}</small></div>`).join("") : `<p class="muted">Rien : la tâche ne part qu’à la main.</p>`) + (starts.calls ? callsHtml(starts.calls) : ""));
  async function loadStarts() {
    const want = id, mine = (starts = {}), errorOf = (e) => ({ error: e.message });
    const got = await api(`/api/schedules/${want}/triggers`).then((r) => ({ items: r.triggers }), errorOf);
    if (got.items?.some((t) => t.kind === "webhook")) got.calls = await api(`/api/catalog/read/schedule-deliveries?id=${want}`).then((r) => ({ items: r.blocks[0].items }), errorOf);
    if (starts !== mine) return; // une autre fiche, ou refermé entre-temps
    starts = got;
    if (!editing) keepFocus(el, render);
  }

  async function load() {
    const want = id, d = await api(`/api/schedules/${want}`).catch((e) => ({ error: e.message }));
    if (want !== id || editing) return; // une autre fiche, ou « Modifier » ouvert entre-temps : ce qui est écrit reste
    detail = d;
    render();
    if (!detail.error) loadNames();
  }

  async function loadTriggers(saved = null) {
    const want = id;
    let got = null;
    try {
      got = (await api(`/api/schedules/${want}/triggers`)).triggers;
    } catch (e) {
      toast(e.message, false);
    }
    if (want !== id || !editing) return;
    // Lecture ratée : « aucun horaire » serait faux, et effacerait ce qui est écrit dans les lignes.
    if (got) (triggers = got), drawTriggers(saved);
    else if (!triggers) el.querySelector(".trigs").innerHTML = `<p class="error">Les horaires n’ont pas pu être lus. Rouvre « Modifier » pour réessayer.</p>`;
  }
  /** Relit la fiche après un geste, sauf si une autre s'est ouverte ou si « Modifier » a commencé entre-temps. */
  function edit() {
    editing = true;
    triggers = starts = null; // relu en sortant : il a pu changer
    render();
    return loadTriggers();
  }

  /** `undoing` défait l'action ; il est alors proposé huit secondes. */
  async function run(fn, msg, undoing = null) {
    try {
      await fn();
      if (undoing) undo.offer(msg, async () => (await run(undoing, "Action annulée.")) && reread());
      else toast(msg);
      onChanged();
      return true;
    } catch (err) {
      toast(err.message, false);
      return false;
    }
  }

  function reread() {
    if (!id || id === "new" || editing) return; // la fiche a changé entre-temps
    detail = null;
    render();
    load();
  }

  el.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || id === "new") return;
    e.preventDefault();
    const s = getData()?.schedules.find((x) => x.id === id);
    const act = b.dataset.act, want = id;
    if (act === "login") return login();
    if (act === "agent") return onAgent(s.agentId);
    if (act === "project") return onProject(detail.project);
    if (act === "older") {
      const first = detail.runs[FEW]?.id;
      every = true, render();
      const row = el.querySelector(`[data-start="${CSS.escape(first)}"]`), to = row?.querySelector("button") ?? row;
      if (to === row && row) row.tabIndex = -1;
      return to?.focus({ preventScroll: true });
    }
    if (act === "hook-edit" || act === "hook-rotate") {
      const t = triggers.find((x) => x.id === b.closest("form").dataset.trig);
      return onForm({ action: act === "hook-edit" ? "schedule-trigger-edit" : "schedule-trigger-rotate", with: { id, trigger: t.id }, owner: { name: t.label || "Appel extérieur", values: { label: t.label, filters: t.filters ?? [] } } }, () => want === id && loadTriggers());
    }
    if (act === "edit") return detail?.raw ? edit() : login(); // sans droit d'agir, le serveur ne rend pas le texte exact
    if (act === "cancel-edit") {
      editing = false;
      return render();
    }
    if (act === "ack") {
      const on = b.dataset.ack === "1";
      if (await run(() => api("/api/acks", { id: b.dataset.run, ack: on }), on ? "Échec archivé : il n’est plus en attente." : "Échec désarchivé.")) reread();
      return;
    }
    // Ce qui se défait part tout de suite, avec « Annuler » dans le message ; le reste passe par une question.
    if (act === "issue-done" || act === "issue-cancel") {
      const done = act === "issue-done", to = (status, more) => api(`/api/issues/${b.dataset.issue}/status`, { status, ...more });
      const go = async () => (await run(() => to(done ? "done" : "cancelled"), `${b.dataset.label} ${done ? "terminé" : "annulé"}.`, () => to(b.dataset.was, { noStart: true }))) && reread();
      const busy = busyOn(getData().agents, b.dataset.issue);
      if (!busy) return go();
      return ask(b, { text: `${busy.name} travaille encore sur ${b.dataset.label}`, hint: "Changer le statut n’arrête pas forcément son travail.", choices: [{ label: `${done ? "Terminer" : "Annuler"} le ticket`, run: go }] });
    }
    if (act === "pause" || act === "resume") {
      const pause = act === "pause", sid = id;
      const to = async (status) => (await api(`/api/schedules/${sid}/status`, { status }), (s.status = status));
      b.disabled = true;
      await run(() => to(pause ? "paused" : "active"), pause ? "Tâche mise en pause." : "Tâche reprise.", () => to(pause ? "active" : "paused"));
      return reread();
    }
    if (act === "trig-del") {
      const tid = b.closest("form").dataset.trig, hook = triggers.find((x) => x.id === tid)?.kind === "webhook";
      return ask(b, { text: hook ? "Supprimer cet appel extérieur ?" : "Supprimer cet horaire ?", hint: hook ? "Son adresse secrète est perdue pour de bon : le service qui l’emploie ne lancera plus la tâche." : "La tâche ne partira plus à cette heure-là.", choices: [
        { label: hook ? "Supprimer l’appel extérieur" : "Supprimer l’horaire", tone: "danger", run: async () => (await run(() => api(`/api/schedules/${want}/triggers/${tid}/delete`, {}), hook ? "Appel extérieur supprimé." : "Horaire supprimé.")) && loadTriggers(tid) },
      ] });
    }
    if (act === "delete") {
      return typeIn(b, {
        title: `Supprimer « ${s.title} » ?`, hint: "La tâche et ses horaires sont effacés pour de bon. Pour confirmer, tape SUPPRIMER.", verb: "Supprimer la tâche", tone: "danger",
        read: (typed) => (typed === "SUPPRIMER" ? { value: typed } : { why: "Ce n’est pas le bon mot : rien n’a été supprimé." }),
        onSave: async () => (await run(() => api(`/api/schedules/${want}/delete`, {}), "Tâche planifiée supprimée.")) && want === id && onClose(),
      });
    }
    if (act !== "trigger") return;
    const waits = isOff(getData().agents.find((x) => x.id === s.agentId));
    ask(b, { text: `Lancer « ${s.title} » maintenant ?`, hint: waits ? WAITS : "L’agent se met au travail tout de suite. Cela consomme.", choices: [
      { label: "Lancer maintenant", tone: "primary", run: async () => (await run(() => api(`/api/schedules/${want}/trigger`, {}), waits ? `Exécution demandée. ${WAITS}` : "Exécution lancée ; l’agent va commencer."), reread()) },
    ] });
  });

  el.addEventListener("submit", async (e) => {
    if (id === "new") return;
    e.preventDefault();
    const f = e.target, btn = f.querySelector('button[type="submit"]'), want = id;
    if (btn.disabled) return; // deux appuis sur Entrée n'envoient qu'une demande
    const send = async (path, body, msg) => {
      btn.disabled = true;
      const ok = await run(() => api(`/api/schedules/${id}/${path}`, body), msg);
      btn.disabled = false;
      return ok;
    };
    if (f.classList.contains("sched-edit")) {
      const s = getData()?.schedules.find((x) => x.id === id);
      const body = Object.fromEntries(Object.entries(valuesOf(f)).filter(([k, v]) => v !== start[k]));
      if (!Object.keys(body).length) return toast("Rien n’a changé.");
      if (body.subscribers !== undefined) body.subscribers = body.subscribers.split(",").filter(Boolean);
      if (await send("update", body, "Tâche mise à jour.")) {
        const { title, worker, mode } = body, [kind, who] = (worker ?? "").split(":");
        if (s) Object.assign(s, title ? { title } : {}, kind === "agent" ? { agentId: who, squadId: null, squad: null } : kind ? { agentId: null, squadId: who, squad: f.elements.worker.selectedOptions[0]?.textContent } : {}, mode ? { mode } : {});
        if (f.isConnected) editing = false; // sinon une autre fiche a été ouverte pendant l'envoi
        if (want === id) reread();
      }
    } else if (f.classList.contains("trig")) {
      const body = trigDiff(f);
      if (!Object.keys(body).length) return toast("Rien n’a changé.");
      if (body.tz === "") return f.elements.tz.focus(), toast("Indique le fuseau horaire, par exemple Europe/Paris.", false);
      if (body.cron !== undefined && !timeOk(f)) return;
      const t = triggers.find((x) => x.id === f.dataset.trig);
      if (await send(`triggers/${f.dataset.trig}`, body, t.kind === "webhook" ? "Appel extérieur enregistré." : "Horaire enregistré.")) Object.assign(t, body), loadTriggers(f.dataset.trig);
    } else if (f.classList.contains("trig-add")) {
      if (!timeOk(f)) return;
      const cron = f.elements.cron.value.trim(), tz = f.elements.tz.value.trim(), label = f.elements.label.value.trim();
      if (!tz) return f.elements.tz.focus(), toast("Indique le fuseau horaire, par exemple Europe/Paris.", false);
      if (triggers?.some((t) => t.kind === "schedule" && zoneOf(t) === tz && sameCron(t.cron, cron))) return toast("Cette tâche a déjà cet horaire.", false);
      if (await send("triggers", { cron, tz, label }, "Horaire ajouté.")) setPick(f.querySelector(".when-pick"), ""), (f.elements.tz.value = TZ), (f.elements.label.value = ""), loadTriggers();
    }
  });

  globalThis.addEventListener?.("bureau:retour", () => id && detail?.error && load());

  return {
    show(next) {
      if (next && next === id && editing && !el.hidden) return; // déjà ouverte : ce qui est écrit reste
      if (next !== id) {
        detail = starts = null;
        every = false;
        editing = false;
        triggers = null;
      }
      const inside = el.contains(document.activeElement);
      if (next && !inside) back = holdFocus();
      id = next;
      if (!id) {
        el.hidden = true;
        if (inside) back?.();
        return void (back = null);
      }
      render();
      if (!inside && !el.hidden) el.focus({ preventScroll: true });
      if (id !== "new" && canSee(getAuth()) && !detail) load();
    },
    create() {
      this.show("new");
    },
    refresh() {
      // Une tâche tout juste créée peut n'arriver qu'ici : sa fiche attendait, cachée.
      if (id && id !== "new" && (!editing || el.hidden)) keepFocus(el, render);
    },
    authChanged() {
      if (this.dirty) return; // la session a pu expirer pendant qu'on écrivait : le formulaire reste
      detail = null;
      editing = false;
      if (id && id !== "new") {
        render();
        if (canSee(getAuth())) load();
      }
    },
    get id() {
      return id;
    },
    /** « Modifier » est ouvert, avec des changements pas encore enregistrés. */
    get dirty() {
      const f = editing && el.querySelector(".sched-edit");
      return Boolean(f) && (Object.entries(valuesOf(f)).some(([k, v]) => v !== start[k]) || [...el.querySelectorAll("form.trig")].some((x) => JSON.stringify(trigOf(x)) !== x.dataset.was));
    },
  };
}
