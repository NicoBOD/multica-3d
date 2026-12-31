// Tableau des tickets : le dessin de chaque disposition. Des fonctions qui reçoivent des données
// et renvoient du HTML ; les portraits sont posés après coup (data-who), pour comparer des textes courts.
import { CARD, DUES, TABLE, ZOOMS, addDays, dayGap, isDone, nameOf, projectName } from "./board-data.js";
import { icon } from "./icons.js";
import { LOCALE, localAt } from "./locale.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const PRIORITY = { urgent: "Urgente", high: "Haute", medium: "Moyenne", low: "Basse" };
const color = (c) => (/^#[0-9a-f]{3,8}$/i.test(c ?? "") ? c : "var(--idle)");
export const dot = (c) => `<i class="b-dot" style="background:${color(c)}"></i>`;
export const who = (owner) => `<span class="b-who" data-who="${esc(owner ?? "")}"></span>`;
/** Trois barres, comme un signal : la priorité se lit sans la couleur. */
export function bars(p) {
  if (!PRIORITY[p]) return "";
  if (p === "urgent") return `<span class="b-prio urgent" role="img" aria-label="Priorité urgente" title="Priorité urgente">${icon("octagon-alert")}</span>`;
  const n = { low: 1, medium: 2, high: 3 }[p] ?? 0;
  return `<span class="b-prio" role="img" aria-label="Priorité ${PRIORITY[p].toLowerCase()}" title="Priorité ${PRIORITY[p].toLowerCase()}"><i class="on"></i><i class="${n > 1 ? "on" : ""}"></i><i class="${n > 2 ? "on" : ""}"></i></span>`;
}
export const priorityName = (p) => PRIORITY[p] ?? "Sans priorité";
// Créer un format de date coûte cher, et un tableau en écrit des centaines : un seul de chaque sorte.
const DAY = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", day: "numeric", month: "short" }), DAY_YEAR = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const STAMP = new Intl.DateTimeFormat(LOCALE, { timeZone: "UTC", day: "numeric", month: "short", year: "2-digit" });
/** Une date en toutes lettres, sans « hier » ni « demain ». */
export const plainDay = (day, today) => (day.slice(0, 4) === today.slice(0, 4) ? DAY : DAY_YEAR).format(new Date(`${day}T12:00:00Z`));
export function dayText(day, today) {
  if (!day) return "";
  const n = dayGap(today, day);
  if (n === 0) return "aujourd’hui";
  if (n === 1) return "demain";
  if (n === -1) return "hier";
  return plainDay(day, today);
}
const dateText = (at) => (at ? STAMP.format(localAt(at)) : "");
export function propText(ctx, id, v) {
  const p = ctx.props.get(id);
  if (v === undefined || v === null || !p) return "";
  const one = (x) => p.options.find((o) => o.id === x)?.name ?? (p.type.includes("actor") ? nameOf(ctx, String(x).includes(":") ? x : `member:${x}`) : x === true ? "Oui" : x === false ? "Non" : String(x));
  return Array.isArray(v) ? v.map(one).join(", ") : one(v);
}
const tag = (ctx, l) => { const x = ctx.labels.get(l); return x ? `<span class="b-tag">${dot(x.color)}${esc(x.name)}</span>` : ""; };

// ---------- carte ----------

/** v : { ctx, state, progress, today, picked, pending, canAct }. Les deux boutons sont hors de la touche Tab : X et M font pareil. */
export function cardHtml(v, t, { group = v.state.group, tab = false } = {}) {
  const { ctx, state, today } = v, show = state.card, on = v.picked.has(t.id), runner = ctx.running.get(t.id), done = isDone(ctx, t.status);
  const p = show.childProgress ? v.progress.get(t.id) : null, late = t.due && t.due < today && !done;
  const tags = [
    show.project && t.project && group !== "project" ? `<span class="b-tag plain">${icon("folder")}<span>${esc(projectName(ctx, t.project))}</span></span>` : "",
    ...(show.labels ? (t.labels ?? []).slice(0, 4).map((l) => tag(ctx, l)) : []),
    ...state.cardProps.map((id) => { const s = propText(ctx, id, t.props?.[id]); return s ? `<span class="b-tag plain" title="${esc(ctx.props.get(id)?.name)}">${esc(s)}</span>` : ""; }),
  ].join("");
  const facts = [
    t.blocked ? `<span class="b-fact bad" title="Attend ${t.blocked} ticket${t.blocked > 1 ? "s" : ""}">${icon("ban")}${t.blocked}</span>` : "",
    p ? `<span class="b-fact" title="${p.done} sous-ticket${p.done > 1 ? "s" : ""} terminé${p.done > 1 ? "s" : ""} sur ${p.total}"><span class="b-ring" style="--p:${Math.round((100 * p.done) / p.total)}%"></span>${p.done}/${p.total}</span>` : "",
    show.startDate && t.start ? `<span class="b-fact" title="Début">${icon("play")}${esc(dayText(t.start, today))}</span>` : "",
    show.dueDate && t.due ? `<span class="b-fact${late ? " bad" : ""}" title="${late ? "En retard" : "Échéance"}">${icon("calendar-days")}${esc(dayText(t.due, today))}</span>` : "",
  ].join("");
  const owner = show.assignee && group !== "assignee" ? `<span class="b-owner">${t.owner ? `${who(t.owner)}<span>${esc(nameOf(ctx, t.owner))}</span>` : `<span class="muted">Personne</span>`}</span>` : "";
  return `<article class="b-card${on ? " picked" : ""}${v.pending.has(t.id) ? " pending" : ""}${done ? " done" : ""}" data-id="${t.id}" tabindex="${tab ? 0 : -1}" aria-label="${esc(`${t.key} ${t.title}`)}">
    <header>${show.priority ? bars(t.priority) : ""}<span class="b-key">${esc(t.key)}</span>${runner ? `<span class="b-run" title="${esc(nameOf(ctx, `agent:${runner}`))} y travaille en ce moment"><i></i>Au travail</span>` : ""}
      <span class="b-tools"><button type="button" class="b-check" tabindex="-1" data-pick aria-pressed="${on}" aria-label="Choisir ${esc(t.key)}">${on ? icon("check") : ""}</button><button type="button" class="icon-btn" tabindex="-1" data-more aria-label="Actions sur ${esc(t.key)}" aria-haspopup="menu">${icon("ellipsis")}</button></span></header>
    <p>${esc(t.title)}</p>${tags ? `<div class="b-tags">${tags}</div>` : ""}${owner || facts ? `<footer>${owner}${facts ? `<span class="b-facts">${facts}</span>` : ""}</footer>` : ""}
  </article>`;
}

// ---------- colonnes ----------

export const columnMark = (c) => (c.owner !== undefined ? who(c.owner) : c.color ? dot(c.color) : "");
export function columnHead(v, c, folded) {
  const n = c.tickets.length, to = c.to ? `<small title="Ce statut confie le ticket à ${esc(nameOf(v.ctx, c.to))}">${icon("arrow-right")}${esc(nameOf(v.ctx, c.to))}</small>` : "";
  if (folded) return `<button type="button" class="b-strip" data-unfold aria-label="Déplier ${esc(c.name)}, ${n} ticket${n > 1 ? "s" : ""}">${columnMark(c)}<b>${n}</b><span>${esc(c.name)}</span></button>`;
  return `<h3>${columnMark(c)}<span>${esc(c.name)}</span><b>${n}</b></h3>${to}${c.outside ? `<small>hors du flux de ce projet</small>` : ""}
    <span class="b-htools">${v.canAct && !c.archived ? `<button type="button" class="icon-btn" data-add title="Nouveau ticket ici" aria-label="Nouveau ticket dans ${esc(c.name)}">${icon("plus")}</button>` : ""}<button type="button" class="icon-btn" data-colmenu aria-label="Actions sur la colonne ${esc(c.name)}" aria-haspopup="menu">${icon("ellipsis")}</button></span>`;
}

// ---------- liste ----------

export function rowHtml(v, t) {
  const { ctx, today } = v, on = v.picked.has(t.id), late = t.due && t.due < today && !isDone(ctx, t.status), s = ctx.statuses.get(t.status), p = v.progress.get(t.id);
  return `<li class="b-line${on ? " picked" : ""}${v.pending.has(t.id) ? " pending" : ""}" data-id="${t.id}">
    <button type="button" class="b-check" data-pick aria-pressed="${on}" aria-label="Choisir ${esc(t.key)}">${on ? icon("check") : ""}</button><span class="b-p">${bars(t.priority)}</span>
    <button type="button" class="b-open" data-open><span class="b-key">${esc(t.key)}</span><span class="b-t">${esc(t.title)}</span></button>
    ${v.ctx.running.has(t.id) ? `<span class="b-run"><i></i>Au travail</span>` : ""}${t.blocked ? `<span class="b-fact bad" title="Attend ${t.blocked} ticket${t.blocked > 1 ? "s" : ""}">${icon("ban")}${t.blocked}</span>` : ""}${p ? `<span class="b-fact"><span class="b-ring" style="--p:${Math.round((100 * p.done) / p.total)}%"></span>${p.done}/${p.total}</span>` : ""}
    <span class="b-tags">${(t.labels ?? []).slice(0, 3).map((l) => tag(ctx, l)).join("")}</span>
    ${v.state.group === "status" ? "" : `<span class="b-st">${dot(s?.color)}${esc(s?.name ?? t.status)}</span>`}
    ${t.due ? `<span class="b-fact${late ? " bad" : ""}">${icon("calendar-days")}${esc(dayText(t.due, today))}</span>` : ""}
    <span class="b-owner" title="${esc(nameOf(ctx, t.owner))}">${t.owner ? who(t.owner) : ""}</span>
    <button type="button" class="icon-btn" data-more aria-label="Actions sur ${esc(t.key)}" aria-haspopup="menu">${icon("ellipsis")}</button></li>`;
}

// ---------- grille ----------

export const colName = (ctx, key) => TABLE.find(([k]) => k === key)?.[1] ?? ctx.props.get(key.replace(/^property:/, ""))?.name ?? key;
/** Les colonnes qui se modifient d'un clic, et le menu qu'elles ouvrent. */
const EDIT = { status: "status", priority: "priority", assignee: "owner", project: "project", due_date: "dates", start_date: "dates", labels: "labels" };
/** Le contenu d'une cellule en texte simple : sert aussi au fichier pour tableur. */
export function cellText(v, t, key) {
  const { ctx } = v, p = v.progress.get(t.id);
  if (key.startsWith("property:")) return propText(ctx, key.slice(9), t.props?.[key.slice(9)]);
  return { identifier: t.key, title: t.title, status: ctx.statuses.get(t.status)?.name ?? t.status, priority: t.priority ? priorityName(t.priority) : "", assignee: t.owner ? nameOf(ctx, t.owner) : "", project: t.project ? projectName(ctx, t.project) : "",
    labels: (t.labels ?? []).map((l) => ctx.labels.get(l)?.name).filter(Boolean).join(", "), start_date: t.start ?? "", due_date: t.due ?? "", child_progress: p ? `${p.done}/${p.total}` : "", creator: t.by ? nameOf(ctx, t.by) : "", created_at: dateText(t.created), updated_at: dateText(t.updated) }[key] ?? "";
}
function cellHtml(v, t, key) {
  const { ctx, today } = v, s = cellText(v, t, key);
  if (key === "identifier") return `<span class="b-key">${esc(s)}</span>`;
  if (key === "title") return `<button type="button" class="b-open" data-open><span class="b-t">${esc(s)}</span>${ctx.running.has(t.id) ? `<span class="b-run"><i></i>Au travail</span>` : ""}</button>`;
  const html = key === "status" ? `${dot(ctx.statuses.get(t.status)?.color)}<span>${esc(s)}</span>` : key === "priority" ? `${bars(t.priority)}<span>${esc(s)}</span>` : key === "assignee" ? (t.owner ? `${who(t.owner)}<span>${esc(s)}</span>` : "")
    : key === "labels" ? (t.labels ?? []).map((l) => tag(ctx, l)).join("") : key === "start_date" || key === "due_date" ? `<span class="${key === "due_date" && t.due && t.due < today && !isDone(ctx, t.status) ? "bad" : ""}">${esc(dayText(s, today))}</span>` : `<span>${esc(s)}</span>`;
  const edit = EDIT[key] ?? (key.startsWith("property:") && ctx.props.get(key.slice(9))?.type === "select" ? key : null);
  return edit && v.canAct ? `<button type="button" class="b-cell" data-edit="${edit}" aria-label="${esc(colName(ctx, key))} : ${esc(s || "vide")}. Modifier">${html || '<span class="muted">Ajouter</span>'}</button>` : `<span class="b-cell">${html}</span>`;
}
export const tableRow = (v, t) => `<tr data-id="${t.id}" class="${v.picked.has(t.id) ? "picked" : ""}${v.pending.has(t.id) ? " pending" : ""}"><td class="b-ck"><button type="button" class="b-check" data-pick aria-pressed="${v.picked.has(t.id)}" aria-label="Choisir ${esc(t.key)}">${v.picked.has(t.id) ? icon("check") : ""}</button></td>${v.state.cols.map((k) => `<td data-col="${esc(k)}">${cellHtml(v, t, k)}</td>`).join("")}</tr>`;
export function tableHead(v) {
  const { sort, dir } = v.state;
  return `<tr><th class="b-ck"><span class="sr">Choisir</span></th>${v.state.cols.map((k) => {
    const can = k !== "labels" && k !== "child_progress", on = sort === k;
    return `<th data-col="${esc(k)}"${on ? ` aria-sort="${dir === "desc" ? "descending" : "ascending"}"` : ""}>${can ? `<button type="button" data-sortby="${esc(k)}">${esc(colName(v.ctx, k))}${on ? icon(dir === "desc" ? "arrow-down" : "arrow-up") : ""}</button>` : esc(colName(v.ctx, k))}</th>`;
  }).join("")}</tr>`;
}

// ---------- planning ----------

const month = (d, year) => new Date(`${d}T12:00:00Z`).toLocaleDateString(LOCALE, { timeZone: "UTC", month: "long", ...(year ? { year: "numeric" } : {}) });
export function ganttHtml(v, g, limit) {
  const w = ZOOMS.find(([k]) => k === v.state.zoom)?.[2] ?? 13, x = (d) => dayGap(g.from, d) * w, wide = g.days * w;
  const heads = [], ticks = [];
  for (let d = g.from, i = 0; i < g.days; i++, d = addDays(d, 1)) {
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay(), dom = Number(d.slice(8));
    if (i === 0 || dom === 1) heads.push([d, i * w]);
    if (v.state.zoom === "day" || (v.state.zoom === "week" && dow === 1)) ticks.push(`<span style="left:${i * w}px" class="${v.state.zoom === "day" && (dow === 0 || dow === 6) ? "we" : ""}">${dom}</span>`);
  }
  // Un mois à peine entamé au bord gauche n'a pas la place d'écrire son nom.
  const names = heads.filter(([, l], i) => (heads[i + 1]?.[1] ?? wide) - l > 74).map(([d, l]) => `<b style="left:${l}px">${esc(month(d, d.slice(5, 7) === "01" || l === 0))}</b>`);
  const rows = g.rows.slice(0, limit).map((r) => {
    // Une date hors du calendrier : une flèche au bord, au lieu d'une barre dessinée très loin.
    const { t } = r, off = x(r.from) >= wide ? "right" : x(r.to) + w <= 0 ? "left" : "", a = off === "right" ? wide - 20 : Math.max(0, x(r.from)), b = Math.min(wide, x(r.to) + w), s = v.ctx.statuses.get(t.status), both = t.start && t.due;
    const text = `${t.key} ${t.title}, ${both ? `du ${dayText(r.from, v.today)} au ${dayText(r.to, v.today)}` : t.due ? `échéance ${dayText(t.due, v.today)}` : `début ${dayText(t.start, v.today)}`}${s ? `, ${s.name}` : ""}${r.late ? ", en retard" : ""}`;
    // Le statut et le retard sont écrits à côté de la barre : sa couleur ne les dit pas à tout le monde.
    const end = a + (off ? 20 : both ? Math.max(10, b - a) : 14) + 10, side = end + 150 > wide ? `right:${wide - a + 8}px` : `left:${end}px`;
    const word = `<span class="g-word" style="${side}" aria-hidden="true">${esc(s?.name ?? "")}${r.late ? ` <b>en retard</b>` : ""}</span>`;
    return `<li data-id="${t.id}"><button type="button" class="b-open" data-open>${who(t.owner)}<span class="b-key">${esc(t.key)}</span><span class="b-t">${esc(t.title)}</span></button>
      <span class="g-lane" style="width:${wide}px"><button type="button" class="g-bar${r.late ? " late" : ""}${off ? " off" : both ? "" : " point"}${isDone(v.ctx, t.status) ? " done" : ""}" ${v.canAct ? 'data-edit="dates"' : "data-open"} style="left:${a}px;width:${Math.max(10, b - a)}px;--c:${color(s?.color)}" title="${esc(text)}" aria-label="${esc(text)}">${off ? icon(`arrow-${off}`) : ""}</button>${word}</span></li>`;
  }).join("");
  return `<div class="g-wrap" data-pan style="--day:${w}px"><div class="g-head"><span class="g-corner">${g.rows.length} ticket${g.rows.length > 1 ? "s" : ""} avec une date</span><span class="g-scale" style="width:${wide}px">${names.join("")}${ticks.join("")}</span></div>
    <div class="g-rows"><i class="g-today" style="left:calc(var(--names) + ${x(v.today) + w / 2}px)" title="Aujourd’hui"></i><ul>${rows}</ul></div>${g.rows.length > limit ? `<button type="button" class="b-more" data-end="*">Afficher la suite (${limit} sur ${g.rows.length})</button>` : ""}</div>`;
}

// ---------- filtres en clair ----------

export function chipText(ctx, key, f) {
  const names = {
    status: (v) => ctx.statuses.get(v)?.name ?? v, priority: priorityName, owner: (v) => (v === "none" ? "Personne" : v === ctx.me ? "Moi" : nameOf(ctx, v)), creator: (v) => (v === ctx.me ? "Moi" : nameOf(ctx, v)), project: (v) => projectName(ctx, v === "none" ? null : v),
    projectStatus: (v) => ({ planned: "Prévu", in_progress: "En cours", paused: "En pause", completed: "Terminé", cancelled: "Annulé" })[v] ?? v, label: (v) => (v === "none" ? "Sans étiquette" : ctx.labels.get(v)?.name ?? "Étiquette supprimée"), due: (v) => DUES.find(([k]) => k === v)?.[1] ?? v,
  };
  const list = key.startsWith("property:") ? (f.props[key.slice(9)] ?? []).map((v) => (v === "none" ? "Sans valeur" : propText(ctx, key.slice(9), v))) : f[key].map(names[key]);
  return list.length > 2 ? `${list[0]} et ${list.length - 1} autres` : list.join(" ou ");
}
export { CARD };
