// La fiche ticket, morceau par morceau : chaque fonction rend le HTML d'une partie, rien d'autre.
import { filesHtml } from "./attach.js";
import { icon } from "./icons.js";
import { markdown } from "./markdown.js";
import { questionHtml, saidHtml } from "./question-card.js";
import { familyOf, isEnded, statusClass, statusLabel, statusOptions } from "./statuses.js";
import { ago, lasted, plainDay, todayIs, when } from "./when.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const PRIORITY = { urgent: "Urgente", high: "Haute", medium: "Moyenne", low: "Basse", none: "Sans priorité" };
const RUN = { completed: ["circle-check", "Terminée", "ok"], failed: ["circle-x", "Échouée", "bad"], cancelled: ["circle-stop", "Annulée", "muted"], running: ["play", "En cours", "live"], dispatched: ["send", "Démarrage", "live"], queued: ["clock", "En file", "muted"], pending: ["clock", "En file", "muted"], waiting_local_directory: ["clock", "Attend son dossier", "muted"] };
const PR = { open: ["Ouverte", "live"], draft: ["Brouillon", "muted"], merged: ["Fusionnée", "ok"], closed: ["Fermée", "bad"] };
const SAYS = {
  created: "a créé le ticket", status_changed: "a changé le statut", priority_changed: "a changé la priorité", assignee_changed: "a changé le responsable", title_changed: "a changé le titre", description_updated: "a modifié la description", description_changed: "a modifié la description",
  start_date_changed: "a changé la date de début", due_date_changed: "a changé l’échéance", project_changed: "a changé le projet", label_added: "a ajouté une étiquette", label_removed: "a retiré une étiquette", parent_changed: "a changé le ticket parent", stage_changed: "a changé l’étape",
  blocker_added: "attend un autre ticket", blocker_removed: "n’attend plus un ticket", pr_linked: "a relié une pull request", pr_unlinked: "a détaché une pull request", property_changed: "a changé une propriété", task_cancelled: "a annulé une exécution", task_rerun: "a relancé une exécution",
  task_reassigned: "a confié l’exécution à un autre agent", squad_leader_evaluated: "a évalué le travail de l’équipe", squad_handoff: "a passé le relais", duplicate_marked: "a marqué un doublon", duplicate_unmarked: "a retiré la marque de doublon", duplicate_added: "a reçu un doublon", duplicate_removed: "a perdu un doublon",
};
const plural = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const tokens = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} M` : n >= 1e3 ? `${Math.round(n / 1e3)} k` : String(n ?? 0)).replace(".", ",");
export const pill = (key) => `<span class="h-st ${statusClass(key)}">${esc(statusLabel(key))}</span>`;
const tag = ([, label, tone]) => `<span class="h-st ${tone}">${label}</span>`;
export const prio = (p) => `<span class="tk-prio ${esc(p)}" aria-hidden="true"><i></i><i></i><i></i></span>`;

/** Ce qui reste affiché quand Multica n'a pas répondu à une partie de la lecture. */
export const late = (what) => `<p class="muted small">${what} : voici ce que montrait la lecture d’avant.</p>`;

/** Fil de discussion : le premier message, puis toutes ses réponses, dans l'ordre. */
export function threadsOf(comments) {
  const by = new Map(comments.map((c) => [c.id, c]));
  const rootOf = (c) => {
    const seen = new Set();
    while (c.parent && by.has(c.parent) && !seen.has(c.id)) seen.add(c.id), (c = by.get(c.parent));
    return c.id;
  };
  const threads = new Map();
  for (const c of [...comments].sort((a, b) => String(a.at).localeCompare(String(b.at)))) threads.set(rootOf(c), [...(threads.get(rootOf(c)) ?? []), c]);
  return [...threads].map(([id, list]) => ({ id, list: [...list.filter((c) => c.id === id), ...list.filter((c) => c.id !== id)] })).sort((a, b) => String(a.list[0].at).localeCompare(String(b.list[0].at)));
}

/** ctx : { nameOf(qui), portrait(qui, classe), can, open:Set, me } */
export function createView({ nameOf, portrait }) {
  const whoBtn = (w) => (w?.type === "agent" ? `<button type="button" class="tk-who" data-ok data-k="agent" data-id="${esc(w.id)}">${esc(nameOf(w))}</button>` : `<b>${esc(nameOf(w))}</b>`);
  const ticketLink = (i) => `<button type="button" class="tk-ticket" data-ok data-k="open" data-id="${esc(i.identifier ?? i.id)}"><span class="x-key">${esc(i.identifier ?? "Ticket")}</span> <span>${esc(i.title || "")}</span></button>`;

  function bar({ issue, back }) {
    return `${back ? `<button type="button" data-ok data-k="back" title="Revenir à ${esc(back)}">${icon("arrow-left")}<span>${esc(back)}</span></button>` : ""}<span class="tk-id">${esc(issue?.identifier ?? "")}</span><span class="spacer"></span>
      <button type="button" class="icon-btn" data-ok data-k="link" title="Copier le lien de ce ticket" aria-label="Copier le lien de ce ticket">${icon("link")}</button>
      <button type="button" class="icon-btn" data-ok data-k="reload" title="Relire depuis Multica" aria-label="Relire depuis Multica">${icon("refresh-cw")}</button>
      <button type="button" class="icon-btn tk-keys" data-ok data-k="help" title="Raccourcis de la fiche (?)" aria-label="Raccourcis de la fiche">${icon("keyboard")}</button>
      <button type="button" data-ok data-k="plus" aria-haspopup="dialog"><span>Plus</span>${icon("chevron-down")}</button>
      <button type="button" class="icon-btn" data-ok data-k="close" title="Fermer (Échap)" aria-label="Fermer la fiche">${icon("x")}</button>`;
  }

  function head({ issue: i, around, quick = null, live = false }) {
    const p = around?.parent;
    return `${i.parentId ? `<p class="tk-parent">Sous-ticket de ${p ? ticketLink(p) : "…"}</p>` : ""}
      <h2 class="tk-title"><button type="button" data-k="title" title="Modifier le titre">${esc(i.title)}<i>${icon("pencil")}</i></button></h2>
      <div class="tk-acts">
        ${familyOf(i.status) === "done" ? "" : `<button type="button"${live ? "" : ' class="primary"'} data-k="done">${icon("circle-check")}<span>Terminer</span></button>`}
        ${i.who && i.who.type !== "member" ? `<button type="button" data-k="rerun">${icon("repeat-2")}<span>Relancer</span></button>` : ""}
        ${familyOf(i.status) === "cancelled" ? "" : `<button type="button" data-k="cancel">${icon("ban")}<span>Annuler le ticket</span></button>`}
        ${i.who?.type === "agent" ? `<button type="button" data-ok data-k="agent" data-id="${esc(i.who.id)}">${icon("user")}<span>Voir l’agent</span></button>` : ""}
        <button type="button" data-k="wake" aria-haspopup="dialog">${icon("alarm-clock")}<span>Faire revenir</span></button>
      </div>
      ${quick ? `<div class="tk-quick" role="group" aria-label="Actions rapides">${quick.slice(0, 3).map((q) => `<button type="button" data-k="quick" data-id="${esc(q.value)}" title="${esc(`${q.who ? `${q.who} : ` : ""}${q.note}`)}">${icon("zap")}<span>${esc(q.label)}</span></button>`).join("")}<button type="button" class="tk-more" data-k="quickall"${quick.length ? ' aria-label="Autres actions rapides"' : ""}>${quick.length ? `<span>Autres</span>${icon("chevron-down")}` : `${icon("zap")}<span>Créer une action rapide</span>`}</button></div>` : ""}`;
  }
  /** Qui travaille en ce moment. À part : sa dernière étape change toutes les quelques secondes, et les boutons du dessus ne doivent pas bouger sous la main. */
  function now({ runs, latest }) {
    const live = runs.filter((r) => r.live), first = live[0];
    return first ? `<div class="tk-live"><span class="tk-pulse" aria-hidden="true"></span>${portrait({ type: "agent", id: first.agentId })}<div><b>${esc(nameOf({ type: "agent", id: first.agentId }))}</b> ${first.status === "running" ? `travaille depuis <span data-since="${esc(first.startedAt ?? first.createdAt)}">${lasted(first.startedAt ?? first.createdAt)}</span>` : "va commencer"}${live.length > 1 ? `, et ${plural(live.length - 1, "autre")}` : ""}<small>${esc(latest ?? "")}</small></div>
        <button type="button" data-ok data-k="tab" data-id="runs">${icon("eye")}<span>Suivre</span></button>${first.status === "running" && first.canGuide !== false ? `<button type="button" data-k="guide" data-id="${esc(first.id)}">${icon("send")}<span>Glisser une consigne</span></button>` : ""}<button type="button" class="danger" data-k="stop" data-id="${esc(first.id)}">${icon("circle-stop")}<span>Arrêter</span></button></div>` : "";
  }

  /** Les propriétés, sur le côté. Chaque ligne est un bouton qui ouvre son choix. */
  function side({ issue: i, around, project }) {
    const row = (k, label, value, title = "", id = "") => `<li><span>${label}</span><button type="button" data-k="${k}"${id ? ` data-id="${esc(id)}"` : ""}${title ? ` title="${esc(title)}"` : ""}>${value}</button></li>`;
    const none = (t) => `<em>${t}</em>`, late = i.due && i.due < todayIs() && !isEnded(i.status);
    const defs = around?.properties ?? [], set = defs.filter((d) => i.props[d.id] !== undefined && i.props[d.id] !== null && i.props[d.id] !== "");
    const list = (label, items, more = "") => (items || more ? `<section><h3>${label}</h3>${items}${more}</section>` : "");
    const wait = (b) => `<li>${ticketLink(b)}${b.status ? pill(b.status) : ""}</li>`;
    return `<div class="tk-stick"><ul class="tk-props">
        ${row("status", "Statut", pill(i.status), "Changer le statut (S)")}
        ${row("assign", "Responsable", i.who ? `${portrait(i.who)}<span>${esc(nameOf(i.who))}</span>` : none("Personne"), "Changer le responsable (A)")}
        ${row("priority", "Priorité", `${prio(i.priority)}<span>${esc(PRIORITY[i.priority] ?? i.priority)}</span>`, "Changer la priorité (P)")}
        ${row("project", "Projet", i.projectId ? `<span>${esc(project ?? "…")}</span>` : none("Aucun"))}
        ${row("labels", "Étiquettes", i.labels.length ? `<span class="tk-labels">${i.labels.map((l) => `<span class="tk-label">${/^#[0-9a-f]{3,8}$/i.test(l.color ?? "") ? `<i style="background:${l.color}"></i>` : ""}${esc(l.name)}</span>`).join("")}</span>` : none("Aucune"))}
        ${row("due", "Échéance", i.due ? `<span${late ? ' class="late"' : ""}>${esc(plainDay(i.due))}${late ? ", dépassée" : ""}</span>` : none("Aucune"))}
        ${i.start ? row("start", "Début", `<span>${esc(plainDay(i.start))}</span>`) : ""}
        ${set.map((d) => row("prop", esc(d.name), `<span>${esc(propText(d, i.props[d.id], nameOf))}</span>`, "", d.id)).join("")}
      </ul>
      ${defs.length > set.length || !i.start ? `<button type="button" class="tk-more" data-k="addprop">${icon("plus")}<span>Ajouter une propriété</span></button>` : ""}
      ${list("En attente de", i.waits.length ? `<ul class="tk-refs">${i.waits.map(wait).join("")}</ul>` : "")}
      ${list("Attendu par", i.blocks.length ? `<ul class="tk-refs">${i.blocks.map(wait).join("")}</ul>` : "")}
      ${i.duplicateOf ? list("Doublon de", `<ul class="tk-refs">${wait(i.duplicateOf)}</ul>`) : ""}
      ${list("Pull requests", around?.prs?.length ? `<ul class="tk-refs">${around.prs.map((p) => `<li>${icon("git-pull-request")}${p.url ? `<a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer"><span class="x-key">#${esc(p.number)}</span> ${esc(p.title)}</a>` : `<span>${esc(p.title)}</span>`}${tag(["", ...(PR[p.state] ?? [esc(p.state), "muted"])])}</li>`).join("")}</ul>` : "")}
      <p class="tk-facts">Créé ${esc(when(i.createdAt))}${i.creator ? ` par ${esc(nameOf(i.creator))}` : ""}.${i.updatedAt ? ` Dernière activité ${esc(when(i.updatedAt))}.` : ""}${around?.usage?.runs ? `<br />${plural(around.usage.runs, "exécution")} : ${tokens(around.usage.input + around.usage.cacheRead)} jetons lus, ${tokens(around.usage.output)} écrits.` : ""}</p></div>`;
  }

  const desc = ({ issue: i }) => `<div class="tk-desc">${i.description.trim() ? markdown(i.description) : `<p class="muted">Aucune description.</p>`}${filesHtml(i.files, i.description)}</div>
    <div class="tk-under"><button type="button" class="tk-more" data-ok data-k="unfold" hidden>${icon("chevron-down")}<span>Tout afficher</span></button><button type="button" class="tk-more" data-k="desc">${icon("pencil")}<span>${i.description.trim() ? "Modifier la description" : "Écrire une description"}</span></button><button type="button" class="tk-more" data-k="descfile">${icon("paperclip")}<span>Ajouter un fichier</span></button></div>`;

  function kids({ around }) {
    const all = around?.children;
    if (!all) return "";
    const done = all.filter((c) => isEnded(c.status)).length, percent = all.length ? Math.round((100 * done) / all.length) : 0;
    let stage = null;
    return `${all.length ? `<h3>Sous-tickets <span class="muted">${done} sur ${all.length}</span></h3><span class="x-track" role="img" aria-label="${percent} % terminé"><i style="width:${percent}%"></i></span>
      <ul class="tk-kids">${all.map((c) => `${c.stage && c.stage !== stage ? `<li class="tk-stage">Étape ${(stage = c.stage)}</li>` : ""}<li>${pill(c.status)}${ticketLink(c)}${c.who ? portrait(c.who) : ""}</li>`).join("")}</ul>` : ""}
      <form class="tk-kid"><button type="button" class="tk-more" data-k="kid">${icon("plus")}<span>Ajouter un sous-ticket</span></button></form>`;
  }

  /** Les réglages que l'agent propose sous son message : un bouton chacun, ou « c'est fait ». */
  function offers(c, { issue: i, solved }) {
    const one = (o) => {
      if (o.kind === "status") {
        const label = statusOptions().find(([k]) => k === o.to)?.[1];
        return label && { html: `<i class="tk-dot ${statusClass(o.to)}"></i>`, says: `Passer à « ${label} »`, done: i.status === o.to && `Statut : ${label}` };
      }
      if (o.kind === "priority") return { html: prio(o.to), says: o.to === "none" ? "Retirer la priorité" : `Priorité ${PRIORITY[o.to].toLowerCase()}`, done: i.priority === o.to && `Priorité : ${PRIORITY[o.to].toLowerCase()}` };
      if (o.kind === "assign") return o.to ? { html: portrait(o.to), says: `Confier à ${nameOf(o.to)}`, done: i.who?.id === o.to.id && `Confié à ${nameOf(o.to)}` } : { html: icon("user"), says: "Retirer le responsable", done: !i.who && "Sans responsable" };
      if (o.kind === "duplicate") return { html: icon("copy"), says: `Marquer comme doublon${o.name ? ` de ${o.name}` : ""}`, done: i.duplicateOf?.id === o.to && "Marqué comme doublon" };
      return { html: icon("check"), says: "Marquer comme résolue", done: solved && "Discussion résolue" };
    };
    const list = c.offers.map((o, n) => [one(o), n]).filter(([o]) => o);
    return list.length ? `<div class="tk-offers" role="group" aria-label="Proposé par ${esc(nameOf(c.who))}">${list.map(([o, n]) => (o.done ? `<span class="tk-did">${icon("check")}${esc(o.done)}</span>` : `<button type="button" data-k="offer" data-id="${esc(c.id)}" data-n="${n}">${o.html}<span>${esc(o.says)}</span></button>`)).join("")}</div>` : "";
  }
  function message(c, { reply = false, can, issue, linked, solved }) {
    if (c.deleted) return `<article class="tk-msg${reply ? " reply" : ""} gone"><p class="muted">Ce message a été supprimé.</p></article>`;
    const tags = [c.pinned && `${icon("pin")} Épinglé`, c.question && "Attend ta réponse", c.note && "Note", c.edited && "Modifié"].filter(Boolean);
    return `<article class="tk-msg${reply ? " reply" : ""}" data-c="${esc(c.id)}">${portrait(c.who)}<div><header>${whoBtn(c.who)}<small title="${esc(when(c.at))}" data-ago="${esc(c.at)}">${esc(ago(c.at))}</small>${tags.map((t) => `<span class="tk-tag">${t}</span>`).join("")}
      ${can ? `<span class="tk-tools"><button type="button" data-k="reply" data-id="${esc(c.id)}" title="Répondre">${icon("corner-down-left")}<span>Répondre</span></button><button type="button" class="icon-btn" data-k="more" data-id="${esc(c.id)}" aria-label="Autres actions sur ce message">${icon("ellipsis")}</button></span>` : ""}</header>
      ${c.text.trim() ? markdown(c.text) : ""}${filesHtml(c.files, c.text)}${c.ask ? questionHtml(c.ask, { id: c.id, can, linked, name: nameOf(c.who) }) : ""}${c.said ? saidHtml(c.said) : ""}${c.offers && can ? offers(c, { issue, solved: solved || c.resolved }) : ""}</div></article>`;
  }
  /** [{ key, html }] : la page ne remplace que les fils qui ont changé. */
  function talk({ comments, more, full, open, can, commentsError, issue, linked }) {
    const out = threadsOf(comments).map(({ id, list }) => {
      const shut = list[0].resolved && !open.has(id);
      return { key: id, html: shut ? `<button type="button" class="tk-solved" data-ok data-k="thread" data-id="${esc(id)}">${icon("check")}<span>Discussion résolue, commencée par ${esc(nameOf(list[0].who))} (${plural(list.length, "message")})</span>${icon("chevron-down")}</button>`
        : list.map((c, k) => message(c, { reply: k > 0, can, issue, linked, solved: list[0].resolved })).join("") + (list[0].resolved ? `<button type="button" class="tk-solved" data-ok data-k="thread" data-id="${esc(id)}">${icon("chevron-up")}<span>Replier cette discussion résolue</span></button>` : "") };
    });
    if (more) out.unshift({ key: "older", html: `<button type="button" class="wide" data-ok data-k="older">Afficher les messages plus anciens</button>` });
    else if (full) out.unshift({ key: "older", html: `<p class="muted">Seules les 500 dernières discussions sont montrées. Les autres restent dans Multica.</p>` });
    if (out.length && commentsError) out.push({ key: "late", html: late("La discussion n’a pas pu être relue") });
    if (!out.length) out.push({ key: "none", html: `<p class="muted">${commentsError ? "La discussion n’a pas pu être lue. Appuie sur « Relire »." : "Aucun message pour l’instant."}</p>` });
    return out;
  }

  // ---------- exécutions ----------
  const step = (s, next) => {
    if (s.type === "text") return `<div class="tk-step text">${markdown(s.text)}</div>`;
    if (s.type === "thinking") return `<div class="tk-step think">${esc(s.text)}</div>`;
    if (s.type === "error") return `<div class="tk-step err">${icon("circle-alert")}<span>${esc(s.text)}</span></div>`;
    if (s.type === "tool") return `<details class="tk-step tool"><summary>${icon("wrench")}<b>${esc(s.tool)}</b> <span>${esc(s.what || s.text.split("\n")[0])}</span>${next?.type === "result" ? "" : `<i class="tk-dots" aria-label="en cours"></i>`}</summary>${s.text ? `<pre>${esc(s.text)}</pre>` : ""}${next?.type === "result" ? `<pre class="out">${esc(next.text) || "Rien en retour."}</pre>` : ""}</details>`;
    return s.type === "result" && s.text ? `<details class="tk-step tool"><summary>${icon("corner-down-left")}<span>Résultat</span></summary><pre class="out">${esc(s.text)}</pre></details>` : "";
  };
  /** Un outil et son résultat ne font qu'une ligne. */
  function steps(got, live) {
    if (!got || (got.loading && !got.list.length)) return [{ key: "wait", html: `<p class="muted">Lecture des étapes…</p>` }];
    if (got.error && !got.list.length) return [{ key: "err", html: `<p class="error">${esc(got.error)}</p>` }];
    if (!got.list.length) return [{ key: "none", html: `<p class="muted">${live ? "Pas encore d’étape." : "Aucune étape enregistrée."}</p>` }];
    const out = got.cut ? [{ key: "cut", html: `<p class="muted small">Le début n’est pas affiché : seules les dernières étapes le sont.</p>` }] : [];
    got.list.forEach((s, k) => {
      if (s.type === "result" && got.list[k - 1]?.type === "tool") return;
      const html = step(s, got.list[k + 1]);
      if (html) out.push({ key: s.seq, html: live || k < got.list.length - 1 ? html : html.replace(/<i class="tk-dots"[^>]*><\/i>/, "") });
    });
    return out;
  }
  const state = (r) => {
    const [ic, label, tone] = RUN[r.status] ?? ["clock", esc(r.status), "muted"];
    return `<span class="h-st ${tone}">${icon(ic)} ${label}</span>`;
  };
  function run(r, { shown, can }) {
    return `<header>${portrait({ type: "agent", id: r.agentId })}<div><b>${esc(nameOf({ type: "agent", id: r.agentId }))}</b><small>${esc(when(r.createdAt))}${r.completedAt ? `, ${lasted(r.startedAt ?? r.createdAt, r.completedAt)}` : r.live && r.startedAt ? `, depuis <span data-since="${esc(r.startedAt)}">${lasted(r.startedAt)}</span>` : ""}</small></div>${state(r)}</header>
      ${r.trigger ? `<p class="muted small">${esc(r.trigger)}</p>` : ""}${r.error ? `<p class="error small">${esc(r.error)}</p>` : ""}
      <div class="tk-acts"><button type="button" data-ok data-k="steps" data-id="${esc(r.id)}" aria-expanded="${shown}">${icon(shown ? "chevron-up" : "chevron-down")}<span>${shown ? "Masquer les étapes" : "Voir les étapes"}</span></button>${r.live && r.status === "running" && r.canGuide !== false && can ? `<button type="button" data-k="guide" data-id="${esc(r.id)}">${icon("send")}<span>Glisser une consigne</span></button>` : ""}${r.live ? `<button type="button" class="danger" data-k="stop" data-id="${esc(r.id)}">${icon("circle-stop")}<span>Arrêter</span></button>` : ""}</div>`;
  }

  const timeline = (list, cut = false) => (!list ? `<p class="muted">Lecture…</p>` : list.error ? `<p class="error">${esc(list.error)}</p>` : !list.length ? `<p class="muted">Aucun événement.</p>` : `<ol class="tk-time">${[...list].reverse().map((e) => {
    const said = (v) => (!v ? "" : e.action === "status_changed" ? pill(v) : e.action === "priority_changed" ? esc(PRIORITY[v] ?? v) : /_date_changed$/.test(e.action) && /^\d{4}-\d\d-\d\d/.test(v) ? esc(plainDay(v.slice(0, 10))) : /^[0-9a-f-]{36}$/i.test(v) ? "" : esc(v));
    const from = said(e.from), to = said(e.to);
    return `<li>${portrait(e.who)}<span><b>${esc(e.who?.id && nameOf(e.who, null) || e.name || "Multica")}</b> ${esc(SAYS[e.action] ?? String(e.action ?? "").replaceAll("_", " "))}${to ? ` ${from ? `${from} ` : ""}<span aria-label="devient">→</span> ${to}` : ""}<small>${esc(when(e.at))}</small></span></li>`;
  }).join("")}</ol>${cut ? `<p class="muted small">Le début n’est pas affiché : seuls les ${list.length} derniers événements le sont.</p>` : ""}`);

  return { bar, head, now, side, desc, kids, talk, steps, state, run, timeline };
}

/** Une propriété personnalisée en clair. */
export function propText(def, v, nameOf) {
  const one = (x) => (["select", "multi_select"].includes(def.type) ? def.options.find((o) => o.id === x || o.name === x)?.name ?? String(x)
    : def.type === "checkbox" ? (x === true || x === "true" ? "Oui" : "Non")
    : def.type === "date" && /^\d{4}-\d\d-\d\d/.test(x) ? plainDay(String(x).slice(0, 10))
    : ["actor", "multi_actor"].includes(def.type) ? nameOf(typeof x === "object" ? { type: x.type, id: x.id } : { type: String(x).split(":")[0], id: String(x).split(":")[1] })
    : String(x));
  return (Array.isArray(v) ? v : [v]).map(one).join(", ");
}

/** Le HTML sans ses durées (« il y a 12 min ») : la page les met à jour sur place, elles ne comptent pas comme un changement. */
export const still = (html) => html.replace(/( data-(?:ago|since)="[^"]*">)[^<]*/g, "$1");
/**
 * Remplace seulement ce qui a changé : les éléments gardent leur place, leurs détails ouverts et la
 * sélection en cours. items : [{ key, html, cls }] dans l'ordre voulu.
 */
export function patch(box, items, cls = "") {
  const have = new Map([...box.children].map((el) => [el.dataset.key, el])), stay = new Set(items.map((x) => String(x.key)));
  // Les absents d'abord : déplacer un élément lui ferait perdre son défilement et le curseur.
  for (const [k, el] of have) if (!stay.has(k)) el.remove(), have.delete(k);
  let prev = null;
  for (const { key, html, cls: own = cls } of items) {
    const k = String(key), sig = still(html);
    let el = have.get(k);
    have.delete(k);
    if (!el) (el = document.createElement("div")), (el.dataset.key = k), own && (el.className = own);
    if (el.sig !== sig) {
      const wide = el.firstElementChild?.open; // le résultat d'un outil arrive : son détail reste ouvert
      (el.innerHTML = html), (el.sig = sig);
      if (wide && el.firstElementChild) el.firstElementChild.open = true;
    }
    const want = prev ? prev.nextSibling : box.firstChild;
    if (want !== el) box.insertBefore(el, want);
    prev = el;
  }
}
