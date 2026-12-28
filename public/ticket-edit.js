// Changer un ticket sur place : chaque champ ouvre un choix filtrable, l'effet se voit tout de suite,
// et « Annuler » reste proposé huit secondes. Un agent ne se lance jamais sans qu'on l'ait dit.
import { api } from "./agent-panel.js";
import { ended, starterOf } from "./mentions.js";
import { ask, pick } from "./pick.js";
import { statusClass, statusLabel, statusOptions } from "./statuses.js";
import { PRIORITY, prio, propText } from "./ticket-view.js";
import { plainDay, quickDays, readDay, todayIs } from "./when.js";

const kept = new Map(); // listes de choix, gardées une minute
export function choices(kind, { fresh = false } = {}) {
  const hit = kept.get(kind);
  if (!fresh && hit && Date.now() - hit.at < 60_000) return hit.list;
  const list = api(`/api/catalog/options/${kind}`).then((r) => r.options).catch((e) => (kept.delete(kind), Promise.reject(e)));
  kept.set(kind, { at: Date.now(), list });
  return list;
}
/** Une action de la liste autorisée du serveur (catalog-actions.mjs). */
export const act = (name, params) => api(`/api/catalog/do/${name}`, { params, confirmed: true });

export function createEditor({ get, render, nameOf, portrait, people, toast, undo, onChanged, reload }) {
  /** Montre l'effet, envoie, et revient en arrière si Multica refuse. */
  async function change(of, patch, send, { say = null, back = null } = {}) {
    const issue = get()?.issue?.id === of.id ? get().issue : of; // la fiche a pu se relire entre-temps
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, issue[k]]));
    Object.assign(issue, patch);
    render();
    try {
      await reload.during(send());
    } catch (e) {
      Object.assign(issue, before);
      render();
      toast(`Rien n’a changé : ${e.message.replace(/^Échec : /, "")}`, false, { ms: 6000 });
      return false;
    }
    if (say && back) undo.offer(say, () => change(issue, before, back, { say: "Action annulée." }));
    else if (say) toast(say);
    onChanged();
    reload.soon();
    return true;
  }
  const here = () => get().issue, id = () => here().id, label = () => here().identifier;

  // ---------- statut ----------
  async function setStatus(to, anchor) {
    const i = here(), from = i.status, { runs } = get();
    if (to === from) return;
    const live = runs.filter((r) => r.live), around = await get().aroundReady;
    const go = (noStart) => change(i, { status: to }, () => act("issue-status", { id: i.id, status: to, noStart }), {
      say: `${i.identifier} : ${statusLabel(to)}.`, ...(noStart ? { back: () => act("issue-status", { id: i.id, status: from, noStart: true }) } : {}),
    });
    const starter = starterOf({ from, to, owner: i.who, parked: around?.parked, flow: around?.flow, live: live.map((r) => r.agentId) });
    if (starter) {
      return ask(anchor, { text: `${nameOf(starter)} va se mettre au travail`, hint: `Passer ${i.identifier} à « ${statusLabel(to)} » lance ${starter.type === "squad" ? "le chef de cette équipe" : "cet agent"}.`, choices: [
        { label: "Changer sans lancer", run: () => go(true) }, { label: "Changer et lancer", tone: "primary", run: () => go(false) },
      ] });
    }
    if (to === "cancelled" && live.length) {
      const stop = async () => {
        if (await go(true)) await Promise.all(live.map((r) => api(`/api/runs/${encodeURIComponent(r.id)}/cancel`, {}))).then(() => reload.soon(), (e) => toast(`Ticket annulé, mais l’agent n’a pas pu être arrêté : ${e.message}`, false));
      };
      return ask(anchor, { text: live.length > 1 ? "Des agents travaillent encore sur ce ticket" : `${nameOf({ type: "agent", id: live[0].agentId })} travaille encore sur ce ticket`, choices: [
        { label: "Annuler et laisser finir", run: () => go(true) }, { label: "Annuler et arrêter", tone: "danger", run: stop },
      ] });
    }
    go(true); // rien à lancer : on le dit aussi à Multica, pour ne jamais surprendre
  }
  const status = (anchor) => pick(anchor, { title: "Statut", value: here().status, placeholder: "Filtrer les statuts…", options: statusOptions().map(([value, l]) => ({ value, label: l, html: `<i class="tk-dot ${statusClass(value)}"></i>` })), onPick: (o) => setStatus(o.value, anchor) });

  // ---------- responsable ----------
  function setOwner(to, anchor) {
    const i = here(), was = i.who;
    if ((to?.id ?? null) === (was?.id ?? null)) return;
    const send = (w, noStart) => (w ? act("issue-assign", { id: i.id, to: w.id, ...(w.type === "member" ? {} : { noStart }) }) : act("issue-unassign", { id: i.id }));
    const go = (noStart) => change(i, { who: to }, () => send(to, noStart), { say: to ? `${i.identifier} est à ${nameOf(to)}.` : `${i.identifier} n’a plus de responsable.`, ...(noStart ? { back: () => send(was, true) } : {}) });
    const parked = get().around?.parked ?? ["backlog"];
    if (!to || to.type === "member" || parked.includes(i.status) || ended(i.status)) return go(true);
    ask(anchor, { text: `${nameOf(to)} va se mettre au travail`, hint: to.type === "squad" ? "Le chef de l’équipe commence dès l’attribution." : "L’agent commence dès l’attribution.", choices: [
      { label: "Attribuer sans lancer", run: () => go(true) }, { label: "Attribuer et lancer", tone: "primary", run: () => go(false) },
    ] });
  }
  const GROUP = { agent: "Agents", squad: "Équipes", member: "Membres" };
  const owner = (anchor) => pick(anchor, {
    title: "Responsable", value: here().who?.id ?? "", placeholder: "Chercher un agent, une équipe, une personne…",
    options: [{ value: "", label: "Personne" }, ...["agent", "squad", "member"].flatMap((t) => people().filter((p) => p.type === t && !p.gone).sort((a, b) => a.name.localeCompare(b.name, "fr")).map((p) => ({ value: p.id, label: p.name, html: portrait(p), group: GROUP[t], who: { type: t, id: p.id } })))],
    onPick: (o) => setOwner(o.who ?? null, anchor),
  });

  // ---------- champs simples ----------
  function setPlain(key, param, to, say) {
    const i = here(), was = i[key];
    if ((to ?? "") === (was ?? "")) return;
    const send = (v) => () => act("issue-edit", { id: i.id, [param]: v ?? "" });
    // Multica ne sait pas vider le début autrement qu'avec un texte vide, comme le projet et l'échéance.
    return change(i, { [key]: to }, send(to), { say, back: send(was) });
  }
  const setPriority = (to) => setPlain("priority", "priority", to, to === "none" ? `${label()} n’a plus de priorité.` : `${label()} : priorité ${PRIORITY[to].toLowerCase()}.`);
  const priority = (anchor) => pick(anchor, { title: "Priorité", value: here().priority, options: Object.entries(PRIORITY).map(([value, l]) => ({ value, label: l, html: prio(value) })), onPick: (o) => setPriority(o.value) });
  const loading = async (kind) => {
    try {
      return await choices(kind);
    } catch (e) {
      toast(`Liste illisible : ${e.message}`, false);
      return null;
    }
  };
  async function project(anchor) {
    const list = await loading("projects");
    if (list) pick(anchor, { title: "Projet", value: here().projectId ?? "", placeholder: "Chercher un projet…", options: [{ value: "", label: "Aucun projet" }, ...list.map((o) => ({ value: o.value, label: o.label }))], onPick: (o) => setPlain("projectId", "project", o.value || null, o.value ? `${label()} rejoint « ${o.label} ».` : `${label()} n’a plus de projet.`) });
  }
  async function labels(anchor) {
    const list = await loading("labels"), i = here();
    if (!list) return;
    pick(anchor, { title: "Étiquettes", multi: true, value: new Set(i.labels.map((l) => l.id)), placeholder: "Chercher une étiquette…", options: list.map((o) => ({ value: o.value, label: o.label })), onPick: (o, on) => {
      const now = (get()?.issue?.id === i.id ? get().issue : i).labels, send = (add) => () => act(`issue-label-${add ? "add" : "remove"}`, { id: i.id, label: o.value });
      change(i, { labels: on ? [...now, { id: o.value, name: o.label }] : now.filter((l) => l.id !== o.value) }, send(on), { say: `Étiquette « ${o.label} » ${on ? "ajoutée" : "retirée"}.`, back: send(!on) });
    } });
  }
  /** Une date : les plus demandées, une date tapée, ou le calendrier du navigateur. */
  function day(anchor, { title, value, clear, onPick }) {
    const today = todayIs();
    pick(anchor, {
      title, value: value ?? "", placeholder: "Choisir, ou taper 13/07…",
      options: [...quickDays(today).map(([d, l]) => ({ value: d, label: l, hint: plainDay(d) })), { value: "cal", label: "Ouvrir le calendrier…" }, ...(value ? [{ value: "", label: clear }] : [])],
      free: (q) => (readDay(q, today) ? { value: readDay(q, today), label: plainDay(readDay(q, today)) } : null),
      onPick(o) {
        if (o.value !== "cal") return onPick(o.value || null);
        const input = Object.assign(document.createElement("input"), { type: "date", value: value ?? today, className: "tk-cal" });
        const r = anchor.getBoundingClientRect();
        input.style.left = `${r.left}px`, (input.style.top = `${r.bottom}px`);
        document.body.append(input);
        input.addEventListener("change", () => input.value && onPick(input.value));
        input.addEventListener("blur", () => input.remove());
        input.focus();
        try {
          input.showPicker();
        } catch {} // le champ reste là, à remplir au clavier
      },
    });
  }
  const due = (anchor) => day(anchor, { title: "Échéance", value: here().due, clear: "Retirer l’échéance", onPick: (d) => setPlain("due", "due", d, d ? `${label()} : échéance le ${plainDay(d)}.` : `${label()} n’a plus d’échéance.`) });
  const start = (anchor) => day(anchor, { title: "Début", value: here().start, clear: "Retirer la date de début", onPick: (d) => setPlain("start", "start", d, d ? `${label()} : début le ${plainDay(d)}.` : `${label()} n’a plus de date de début.`) });
  const title = (text) => {
    const i = here(), was = i.raw?.title ?? i.title;
    if (!text || text === was) return;
    return change(i, { title: text, raw: { ...i.raw, title: text } }, () => act("issue-edit", { id: i.id, title: text }), { say: "Titre changé.", back: () => act("issue-edit", { id: i.id, title: was }) });
  };

  // ---------- propriétés personnalisées ----------
  /** La valeur telle que la commande l'attend, à partir de celle que Multica garde. */
  const wire = (def, v) => {
    const one = (x) => (["select", "multi_select"].includes(def.type) ? def.options.find((o) => o.id === x || o.name === x)?.name ?? String(x) : String(x));
    return Array.isArray(v) ? (/^multi_(text|url)$/.test(def.type) ? JSON.stringify(v) : v.map(one).join(",")) : one(v);
  };
  function setProp(def, v) {
    const i = here(), was = i.props[def.id], empty = v === null || v === "" || (Array.isArray(v) && !v.length);
    const send = (x) => () => (x === undefined || x === null || x === "" || (Array.isArray(x) && !x.length) ? act("issue-property-unset", { id: i.id, property: def.id }) : act("issue-property-set", { id: i.id, property: def.id, value: wire(def, x) }));
    return change(i, { props: { ...i.props, [def.id]: empty ? undefined : v } }, send(v), { say: empty ? `« ${def.name} » est vidée.` : `${def.name} : ${propText(def, v, nameOf)}.`, back: send(was) });
  }
  function prop(anchor, defId) {
    const def = get().around?.properties.find((d) => d.id === defId), v = here().props[defId];
    if (!def) return;
    const none = v === undefined || v === null ? [] : [{ value: "", label: "Vider", clear: true }], common = { title: def.name };
    if (def.type === "select") return pick(anchor, { ...common, value: v, options: [...def.options.map((o) => ({ value: o.id ?? o.name, label: o.name, html: /^#[0-9a-f]{3,8}$/i.test(o.color ?? "") ? `<i class="tk-dot" style="background:${o.color}"></i>` : "" })), ...none], onPick: (o) => setProp(def, o.clear ? null : o.value) });
    if (def.type === "checkbox") return pick(anchor, { ...common, value: String(v), options: [{ value: "true", label: "Oui" }, { value: "false", label: "Non" }, ...none], onPick: (o) => setProp(def, o.clear ? null : o.value === "true") });
    if (def.type === "date") return day(anchor, { title: def.name, value: v ? String(v).slice(0, 10) : null, clear: "Vider", onPick: (d) => setProp(def, d) });
    if (def.type === "multi_select") {
      const on = new Set(v ?? []);
      return pick(anchor, { ...common, multi: true, value: on, options: def.options.map((o) => ({ value: o.id ?? o.name, label: o.name })), onPick: () => {}, onClose: () => JSON.stringify([...on]) !== JSON.stringify(v ?? []) && setProp(def, [...on]) });
    }
    if (def.type === "actor") return pick(anchor, { ...common, value: v, options: [...people().filter((p) => p.type === "member").map((p) => ({ value: `member:${p.id}`, label: p.name, html: portrait(p) })), ...none], onPick: (o) => setProp(def, o.clear ? null : o.value) });
    // Texte, nombre, lien : on tape la valeur, Entrée l'enregistre.
    const now = Array.isArray(v) ? v.join(", ") : v ?? "", many = def.type.startsWith("multi");
    pick(anchor, { ...common, value: now, placeholder: now ? String(now).slice(0, 60) : { number: "Un nombre…", url: "https://…" }[def.type] ?? "Écris la valeur…", options: none, free: (q) => {
      if (!q || (def.type === "number" && !/^-?\d+([.,]\d+)?$/.test(q)) || (/url$/.test(def.type) && !/^https?:\/\/\S+$/.test(q))) return null;
      const value = def.type === "number" ? Number(q.replace(",", ".")) : many ? q.split(",").map((x) => x.trim()).filter(Boolean) : q;
      return { value, label: `Enregistrer « ${q} »` };
    }, onPick: (o) => setProp(def, o.clear ? null : o.value) });
  }
  function addProp(anchor) {
    const i = here(), defs = (get().around?.properties ?? []).filter((d) => i.props[d.id] === undefined || i.props[d.id] === null || i.props[d.id] === "");
    pick(anchor, { title: "Ajouter une propriété", options: [...(i.start ? [] : [{ value: "start", label: "Date de début" }]), ...defs.map((d) => ({ value: d.id, label: d.name }))], onPick: (o) => (o.value === "start" ? start(anchor) : prop(anchor, o.value)) });
  }

  // ---------- ce qui ne se défait pas ----------
  const once = async (send, say) => {
    try {
      await reload.during(send());
      toast(say);
      onChanged();
      reload.soon();
    } catch (e) {
      toast(`Rien n’a changé : ${e.message.replace(/^Échec : /, "")}`, false, { ms: 6000 });
    }
  };
  const rerun = (anchor) => ask(anchor, { text: `Relancer ${nameOf(here().who)} sur ${label()} ?`, hint: "Une nouvelle exécution commence tout de suite.", choices: [{ label: "Relancer", tone: "primary", run: () => once(() => api(`/api/issues/${id()}/rerun`, {}), "Remis en file.") }] });
  const stop = (anchor, run) => ask(anchor, { text: `Arrêter ${nameOf({ type: "agent", id: run.agentId })} ?`, hint: "Son travail en cours s’interrompt. Ce qui est déjà fait reste.", choices: [{ label: "Arrêter l’exécution", tone: "danger", run: () => once(() => api(`/api/runs/${encodeURIComponent(run.id)}/cancel`, {}), "Exécution arrêtée.") }] });

  return { status, setStatus, owner, setOwner, priority, setPriority, project, labels, due, start, title, prop, addProp, rerun, stop, change, once };
}
