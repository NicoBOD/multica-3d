// Reuniões de agentes: escolher participantes (com sugestão pela pauta),
// criar a reunião e acompanhar/encerrar as que estão abertas.

import { icon } from "./icons.js";
import { ASK } from "./tips.js";
import { firstAgent, noAgent } from "./first-agent.js";
import { face } from "./faces.js";
import { api } from "./agent-panel.js";
import { canSee, guard } from "./readonly.js";
import { statusLabel } from "./statuses.js";
import { markdown } from "./markdown.js";
import { closeOutside } from "./dismiss.js";
import { ask, pickOpen } from "./pick.js";
import { isOff, offNote } from "./work.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { keepFocus } from "./keep-focus.js";
import { dateAt } from "./locale.js";
import { failed, keyed } from "./sender.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const STOP = new Set(
  "pour avec sans une des les aux dans sur sous entre par plus moins comme cette ces cet ses son leur leurs ici tout toute tous toutes faire creer voir que qui quel quelle quels quelles quand comment pourquoi chaque est sont the and for agent agents tache taches reunion conversation multica copy".split(" "),
);
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));
/** SEO, RH, CRM… : écrits en capitales chez l'agent, comme on veut dans l'ordre du jour. */
const sigles = (s) => new Set((String(s ?? "").match(/(?<![\p{L}\d])[\p{Lu}\d]{2,3}(?![\p{L}\d])/gu) ?? []).map(norm));
const shorts = (s) => new Set(norm(s).split(/[^a-z0-9]+/).filter((w) => w.length === 2 || w.length === 3));
const MAX = 10; // participants, comme le serveur

/**
 * Sugestão de participantes: palavras da pauta que aparecem no nome e na descrição
 * de cada agente (nome pesa mais). Quem está desligado fica de fora.
 */
export function suggestAgents(agents, text, limit = 4) {
  const terms = new Set(words(text)), small = shorts(text);
  if (!terms.size && !small.size) return [];
  return agents
    .filter((a) => a.state !== "offline")
    .map((a) => {
      const name = new Set(words(a.name));
      const desc = new Set(words(a.description));
      const inName = sigles(a.name), inDesc = sigles(a.description);
      let score = 0;
      for (const t of small) score += inName.has(t) ? 3 : inDesc.has(t) ? 1 : 0;
      for (const t of terms) {
        if (name.has(t)) score += 3;
        else if ([...name].some((w) => w.startsWith(t.slice(0, 5)))) score += 2;
        if (desc.has(t)) score += 1;
        else if ([...desc].some((w) => w.length > 5 && w.startsWith(t.slice(0, 5)))) score += 0.5;
      }
      return { a, score };
    })
    .filter((x) => x.score >= 1)
    .sort((x, y) => y.score - x.score || x.a.name.localeCompare(y.a.name))
    .slice(0, limit)
    .map((x) => x.a);
}

export function createMeetings({ getData, getAuth, login, toast, onChanged, onAgent, onWatch }) {
  const dlg = document.createElement("dialog");
  dlg.className = "meet-dlg";
  dlg.setAttribute("aria-labelledby", "meet-titre");
  document.body.appendChild(dlg);
  guard(dlg, getAuth);
  let picked = []; // ids, na ordem (o primeiro coordena)
  let mode = "new";
  let filterText = "";
  let turn = 0; // la dernière demande de compte rendu gagne
  let minutes = null; // compte rendu affiché : { id, file, text }
  let past = null; // réunions finies, lues à l'ouverture de la liste
  let revived = null; // réunion finie dont le champ de message est ouvert
  let creating = false; // une réunion est en route : choisir un agent rallume le bouton, pas l'envoi
  const sending = new Set(); // réunions dont un message ou un rappel est en route

  const agents = () => (getData()?.agents ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const byId = (id) => getData()?.agents.find((a) => a.id === id);
  const names = (ids) => Object.fromEntries(ids.map((id) => [id, byId(id)?.name ?? "agent"]));
  const said = (ids) => ids.map((id) => byId(id)?.name ?? "un agent").join(", ").replace(/, ([^,]*)$/, " et $1");
  const openOnes = () => getData()?.meetings ?? [];
  const toList = () => `<button type="button" class="ghost" data-x="list">${icon("clipboard-list")} Toutes les réunions (${openOnes().length} en cours)</button>`;

  function open(opts = {}) {
    if (!canSee(getAuth())) return login();
    mode = opts.list ? "list" : "new";
    revived = null;
    picked = [...new Set(opts.agents ?? [])];
    filterText = "";
    dlg.innerHTML = "";
    render(opts);
    if (!dlg.open) dlg.showModal();
    if (opts.list) loadPast();
  }
  /** Les réunions finies ne voyagent pas avec le reste du bureau : on les demande quand la liste s'ouvre. */
  async function loadPast() {
    past = await api("/api/meetings").then((r) => r.past ?? [], () => past);
    if (dlg.open && mode === "list") refresh();
  }

  /** Le compte rendu d'une réunion : à lire, copier ou télécharger. */
  async function openMinutes(id) {
    if (!canSee(getAuth())) return login();
    const mine = ++turn;
    let got;
    mode = "minutes";
    minutes = null;
    renderMinutes();
    if (!dlg.open) dlg.showModal();
    try {
      got = { id, ...(await api(`/api/meetings/${id}/minutes`)) };
    } catch (e) {
      got = { id, error: e.message };
    }
    if (mine === turn && mode === "minutes") (minutes = got), renderMinutes(), got.error || toast.say?.("Compte rendu affiché."); // un autre compte rendu a pu être demandé depuis
  }
  function renderMinutes() {
    keepFocus(dlg, () => (dlg.innerHTML = `<div class="meet-form"><header><h2 id="meet-titre">Compte rendu</h2>
        ${toList()}
        ${ASK}<button type="button" class="close" data-x="close" aria-label="Fermer">${icon("x")}</button></header>
      ${!minutes ? `<p class="muted" role="status">Lecture des messages…</p>` : minutes.error ? `<p class="error" role="alert">${esc(minutes.error)}</p>` : `<div class="mn-text">${markdown(minutes.text.replace(/^# (Compte rendu : )?/, "## "))}</div>
        <footer class="mn-foot"><button type="button" class="primary" data-x="download">${icon("download")} Télécharger</button><button type="button" data-x="copy">${icon("copy")} Copier</button>
          ${openOnes().some((m) => m.id === minutes.id) ? `<button type="button" data-ask="${minutes.id}" title="Envoie un message dans le ticket de la réunion">${icon("send")} Demander une synthèse au coordinateur</button>` : ""}</footer>`}</div>`), ".close");
  }

  function render(opts = {}) {
    if (mode === "list") return renderList();
    const title = dlg.querySelector("[name=title]")?.value ?? opts.title ?? draftOf("reunion:titre");
    const prompt = dlg.querySelector("[name=prompt]")?.value ?? opts.prompt ?? draftOf("reunion:ordre");
    keepFocus(dlg, () => (dlg.innerHTML = `
      <form method="dialog" class="meet-form">
        <header><h2 id="meet-titre">${opts.pair ? "Discussion entre agents" : "Nouvelle réunion d’agents"}</h2>
          ${toList()}
          ${ASK}<button type="button" class="close" data-x="close" aria-label="Fermer">${icon("x")}</button></header>
        <label>Sujet<input name="title" maxlength="120" required placeholder="Ex. : Campagne d’été" value="${esc(title)}" /></label>
        <label>Ordre du jour : ce que les agents doivent résoudre ensemble<textarea name="prompt" rows="4" required placeholder="Décris le sujet. Chaque agent apporte sa spécialité et le coordinateur fait la synthèse.">${esc(prompt)}</textarea></label>
        <div class="meet-pick-head">
          <b>Participants <small class="meet-count"></small></b>
          <button type="button" data-x="suggest" title="Propose des agents d’après les mots du sujet et de l’ordre du jour">${icon("user-plus")} Proposer selon l’ordre du jour</button>
        </div>
        <div class="meet-chosen"></div>
        <input class="meet-search" aria-label="Chercher un agent" placeholder="Chercher un agent…" value="${esc(filterText)}" />
        ${noAgent(getData()) ? firstAgent(getData()) : `<ul class="meet-list">${listItems()}</ul>`}
        <footer>
          <small class="muted">${opts.pair ? "Les deux discutent dans le même fil ; le premier coordonne." : "Crée un ticket avec l’ordre du jour pour le coordinateur et appelle les autres par mention, dans le même fil."}</small>
          <button type="submit" class="primary">${icon("users-round")} Lancer ${opts.pair ? "la discussion" : "la réunion"}</button>
        </footer>
      </form>`), "[name=title]");
    drawPicked();
    dlg.querySelector(".meet-search").oninput = (e) => {
      filterText = e.target.value;
      if (dlg.querySelector(".meet-list")) dlg.querySelector(".meet-list").innerHTML = listItems();
      drawPicked();
    };
    dlg.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      check(opts);
    };
  }

  /** Les participants ont changé : seuls leurs noms et les lignes touchées bougent, la liste reste où elle est. */
  function drawPicked(...instead) {
    const full = picked.length >= MAX;
    dlg.querySelector(".meet-count").textContent = `(${picked.length}/${MAX} · ${full ? "c’est le maximum" : "le 1er coordonne"})`;
    keepFocus(dlg, () => (dlg.querySelector(".meet-chosen").innerHTML = picked.length ? picked.map((id, i) => {
      const name = esc(byId(id)?.name ?? id);
      return `<span class="chip-ag ${i === 0 ? "lead" : ""}">${i === 0 ? `${icon("star")} ` : ""}${name}${offNote(byId(id))}
            ${i ? `<button type="button" data-lead="${id}" title="Nommer coordinateur" aria-label="Nommer ${name} coordinateur">${icon("star")}</button>` : ""}<button type="button" data-rm="${id}" title="Retirer" aria-label="Retirer ${name}">${icon("x")}</button></span>`;
    }).join("") : `<small class="muted">Clique sur les agents ci-dessous (ou utilise « Proposer »).</small>`), ...instead, ".meet-chosen [data-rm]", '[data-x="suggest"]');
    for (const li of dlg.querySelectorAll("li[data-pick]")) {
      const on = picked.includes(li.dataset.pick);
      if (on !== li.classList.contains("on")) li.querySelector(".ck").innerHTML = icon(on ? "check" : "plus");
      li.classList.toggle("on", on), li.classList.toggle("off", full && !on);
      li.querySelector("[role=checkbox]").setAttribute("aria-checked", String(on));
    }
    dlg.querySelector("[type=submit]").disabled = picked.length < 2;
  }

  function listItems() {
    const q = norm(filterText);
    return agents()
      .filter((a) => !q || norm(a.name).includes(q) || norm(a.description).includes(q))
      .map((a) => `<li class="${a.state}" data-pick="${a.id}">
        <span class="dot ${a.state}"></span>${face(a)}
        <span class="nm"><button type="button" class="bare" role="checkbox" aria-checked="false" data-pick="${a.id}">${esc(a.name)}</button><small>${esc(a.machine)} · ${esc(a.provider)}${isOff(a) ? " · hors ligne" : a.state === "working" ? " · au travail" : ""}</small></span>
        <span class="ck">${icon("plus")}</span></li>`)
      .join("");
  }

  const form = (m, more = "") => `<form class="meet-msg" data-form="${m.id}"><textarea rows="1" aria-label="Message aux participants de ${esc(m.title)}" placeholder="Message à tous les participants…" data-msg="${m.id}">${esc(draftOf(`reunion:${m.id}`))}</textarea>
              <button type="submit" class="primary" data-send="${m.id}">${icon("send")} Envoyer</button>
              ${more}
              <small class="muted">Entrée envoie : les ${m.agents.length + (m.absent?.length ?? 0)} participants se remettront au travail.</small></form>`;
  const see = (m, more = "") => `<div class="meet-see"><button type="button" data-watch="${m.id}">${icon("video")} Regarder la réunion</button><button type="button" data-minutes="${m.id}">${icon("file-text")} Compte rendu</button>${more}</div>`;
  const people = (m) => `<div class="meet-people">${m.agents.map((id) => {
    const a = byId(id);
    return `<button type="button" class="chip-ag ${id === m.coordinator ? "lead" : ""} ${a?.state ?? ""}" data-agent="${id}">${id === m.coordinator ? `${icon("star")} ` : ""}${esc(a?.name ?? "?")}</button>`;
  }).join("")}</div>`;
  function renderList() {
    const list = openOnes(), done = (past ?? []).filter((m) => !list.some((x) => x.id === m.id));
    keepFocus(dlg, () => (dlg.innerHTML = `
      <div class="meet-form">
        <header><h2 id="meet-titre">Réunions ouvertes</h2>
          <button type="button" class="ghost" data-x="new">${icon("users-round")} Nouvelle réunion</button>
          ${ASK}<button type="button" class="close" data-x="close" aria-label="Fermer">${icon("x")}</button></header>
        ${list.length ? list.map((m) => `
          <div class="meet-card">
            <div><b>${esc(m.identifier ?? "")}</b> ${esc(m.title)} <small class="muted">· ${esc(statusLabel(m.status))}</small></div>
            ${people(m)}
            ${m.absent ? `<p class="meet-absent">${icon("circle-alert")}<span>Multica n’a pas appelé ${esc(said(m.absent))}.</span><button type="button" data-recall="${m.id}" title="Les appelle de nouveau dans le ticket de la réunion : ils se mettent au travail">Rappeler</button></p>` : ""}
            ${see(m)}
            ${form(m, `<button type="button" data-end="${m.id}">${icon("circle-check")} Clore</button>`)}
          </div>`).join("") : `<p class="muted">Aucune réunion ouverte. Crées-en une dans « Nouvelle réunion ».</p>`}
        ${done.length ? `<h3>Réunions passées</h3>${done.map((m) => `
          <div class="meet-card">
            <div><b>${esc(m.identifier ?? "")}</b> ${esc(m.title)} <small class="muted">· ${esc(dateAt(m.createdAt, { day: "numeric", month: "long", year: "numeric" }))} · ${m.status === "expired" ? "sans nouvelles depuis deux jours" : esc(statusLabel(m.status))}</small></div>
            ${see(m, revived === m.id ? "" : `<button type="button" data-revive="${m.id}" title="Écris un message : la réunion rouvre et les participants reprennent">${icon("repeat-2")} Relancer</button>`)}
            ${revived === m.id ? form(m) : ""}
          </div>`).join("")}` : ""}
      </div>`), ".close");
    for (const t of dlg.querySelectorAll("[data-msg]")) if (t.value) fit(t);
  }
  /** Le champ grandit avec le texte. */
  function fit(t) {
    t.style.height = "auto";
    t.style.height = `${Math.min(t.scrollHeight + 2, 160)}px`;
  }

  /** Ce qu'il faut dire quand tout le monde n'a pas été appelé. */
  const notCalled = (ids) => `Multica n’a pas pu appeler ${said(ids)}`;
  async function recall(id) {
    if (sending.has(id)) return;
    sending.add(id);
    try {
      const { missed } = await api(`/api/meetings/${id}/recall`, {});
      toast(missed.length ? `${notCalled(missed)}.` : "Les absents sont appelés, ils arrivent.", !missed.length);
      onChanged();
    } catch (e) {
      toast(`Échec : ${e.message}`, false);
    }
    sending.delete(id);
  }
  async function send(form) {
    const id = form.dataset.form, input = form.querySelector("textarea"), text = input.value, m = [...openOnes(), ...(past ?? [])].find((x) => x.id === id);
    if (!text.trim()) return input.focus();
    if (sending.has(id)) return;
    sending.add(id);
    form.querySelector("[type=submit]").setAttribute("aria-busy", "true");
    try {
      const { missed, warning } = await keyed([id, text], (again) => api(`/api/meetings/${id}/message`, { text, names: names([...(m?.agents ?? []), ...(m?.absent ?? [])]), again }));
      if (draftOf(`reunion:${id}`) === text) dropDraft(`reunion:${id}`); // écrit pendant l'envoi : on le garde
      const field = dlg.querySelector(`[data-msg="${id}"]`);
      if (field?.value === text) (field.value = ""), fit(field);
      const but = [missed.length ? notCalled(missed) : "", warning].filter(Boolean).join(", et ");
      toast(but ? `Message envoyé, mais ${but}.` : "Message envoyé à tous les participants.", !but);
      if (revived === id) (revived = null), field?.blur(); // elle remonte parmi les ouvertes, avec son propre champ
      onChanged();
      if (past?.some((x) => x.id === id)) loadPast();
    } catch (err) {
      toast(`Message non envoyé. ${failed(err)}`, false);
    }
    sending.delete(id);
    form.querySelector("[type=submit]").removeAttribute("aria-busy");
  }

  /** Qui est éteint, avant de lancer : la réunion attendrait sans que rien n'explique pourquoi. */
  function check(opts) {
    const off = picked.filter((id) => isOff(byId(id)));
    if (picked.length < 2 || !off.length) return submit(opts);
    const lead = off.includes(picked[0]);
    ask(dlg.querySelector("[type=submit]"), {
      text: lead ? `${said([picked[0]])} coordonne, mais sa machine est éteinte` : `${said(off)} ${off.length > 1 ? "sont" : "est"} hors ligne`,
      hint: lead ? "La réunion ne se conclura pas tant que sa machine est éteinte. Tu peux nommer un autre coordinateur, avec l’étoile." : "La réunion commence sans attendre. Une machine éteinte répond quand elle se rallume.",
      choices: [{ label: "Lancer quand même", tone: "primary", run: () => submit(opts) }],
    });
  }
  async function submit(opts) {
    const title = dlg.querySelector("[name=title]").value.trim();
    const prompt = dlg.querySelector("[name=prompt]").value.trim();
    if (picked.length < 2 || !title || !prompt) return toast("Indique un sujet, un ordre du jour et au moins 2 agents.", false);
    if (creating) return;
    creating = true;
    const btn = dlg.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Appel des agents…";
    try {
      const { meeting, sent, missed } = await api("/api/meetings", { title, prompt, agents: picked.map((id) => ({ id, name: byId(id)?.name })) });
      dropDraft("reunion:titre"), dropDraft("reunion:ordre");
      const what = `${meeting.identifier ?? "Réunion"} créée`, again = { action: { label: "Rappeler", run: () => recall(meeting.id) }, ms: 12_000 };
      if (!sent) toast(`${what}, mais les participants n’ont pas été appelés.`, false, again);
      else if (missed.length) toast(`${what}, mais ${notCalled(missed)}.`, false, again);
      else toast(`${what} : ${picked.length} agents en route vers la salle de réunion.`);
      dlg.close();
      onChanged();
    } catch (e) {
      toast(`Échec : ${e.message}`, false);
      btn.disabled = false;
      btn.textContent = opts.pair ? "Lancer la discussion" : "Lancer la réunion";
    }
    creating = false;
  }

  // Ce qui est écrit survit à un échec, à une liste redessinée et à la fenêtre refermée.
  dlg.addEventListener("input", ({ target: t }) => {
    const key = t.dataset.msg ?? { title: "titre", prompt: "ordre" }[t.name];
    if (key) keepDraft(`reunion:${key}`, t.value);
    if (t.dataset.msg) fit(t);
  });
  dlg.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing || !e.target.dataset?.msg) return;
    e.preventDefault();
    e.target.form.requestSubmit();
  });
  dlg.addEventListener("submit", (e) => {
    if (!e.target.dataset.form) return;
    e.preventDefault();
    send(e.target);
  });
  closeOutside(dlg);

  dlg.addEventListener("click", async (e) => {
    const t = e.target.closest("button, li");
    if (!t) return;
    const d = t.dataset;
    if (d.x === "close") return dlg.close();
    if (d.x === "list") return (mode = "list"), renderList(), loadPast();
    if (d.x === "new") return (mode = "new"), render({});
    if (d.x === "copy") {
      if (!navigator.clipboard) return toast("Copie indisponible à cette adresse : utilise « Télécharger ».", false);
      return void navigator.clipboard.writeText(minutes.text).then(() => toast("Compte rendu copié."), () => toast("Copie refusée par le navigateur : utilise « Télécharger ».", false));
    }
    if (d.x === "download") {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([minutes.text], { type: "text/markdown;charset=utf-8" }));
      a.download = minutes.file;
      a.click();
      return void setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
    if (d.watch) return dlg.close(), onWatch(d.watch);
    if (d.minutes) return openMinutes(d.minutes);
    if (d.ask) {
      const m = (getData()?.meetings ?? []).find((x) => x.id === d.ask);
      if (!m) return toast("Cette réunion est close.", false);
      return ask(t, { text: "Demander une synthèse ?", hint: "Un message est envoyé à tous les participants, et chacun peut se remettre au travail.", choices: [{ label: "Demander la synthèse", tone: "primary", run: () => synthesis(m) }] });
    }
    if (d.x === "suggest") {
      if (picked.length >= MAX) return toast(`Une réunion compte ${MAX} participants au plus.`, false);
      const text = `${dlg.querySelector("[name=title]").value} ${dlg.querySelector("[name=prompt]").value}`;
      const sug = suggestAgents(agents().filter((a) => !picked.includes(a.id)), text, Math.min(4, MAX - picked.length));
      if (!sug.length) return toast("Aucun agent ne correspond à ces mots. Détaille l’ordre du jour ou choisis toi-même.", false);
      picked.push(...sug.map((a) => a.id));
      toast(`Proposés : ${sug.map((a) => a.name).join(", ")}`);
      return drawPicked();
    }
    if (d.pick) {
      const i = picked.indexOf(d.pick);
      if (i >= 0) picked.splice(i, 1);
      else if (picked.length < MAX) picked.push(d.pick);
      return drawPicked();
    }
    if (d.rm) return picked.splice(picked.indexOf(d.rm), 1), drawPicked();
    if (d.lead) return (picked = [d.lead, ...picked.filter((x) => x !== d.lead)]), drawPicked(`[data-rm="${d.lead}"]`);
    if (d.agent) return dlg.close(), onAgent(d.agent);
    if (d.recall) return recall(d.recall);
    if (d.revive) return (revived = d.revive), renderList(), dlg.querySelector(`[data-msg="${d.revive}"]`)?.focus();
    if (d.end) {
      ask(t, { text: "Clore la réunion ?", hint: "Le ticket passe à terminé et les agents regagnent leur place.", choices: [{ label: "Clore la réunion", tone: "primary", run: () => end(d.end) }] });
    }
  });
  async function synthesis(m) {
    const button = dlg.querySelector("[data-ask]");
    if (button) button.disabled = true;
    try {
      const { missed } = await keyed([m.id, "synthese"], (again) => api(`/api/meetings/${m.id}/message`, { text: `${byId(m.coordinator)?.name ?? "Coordinateur"}, rédige la synthèse de cette réunion : décisions prises, qui fait quoi, et ce qui reste à trancher. Les autres n’ont rien à faire.`, names: names(m.agents), again }));
      if (missed.includes(m.coordinator)) toast(`Message envoyé, mais ${notCalled([m.coordinator])} : la synthèse ne viendra pas toute seule.`, false);
      else toast("Synthèse demandée. Elle arrivera dans le ticket de la réunion.");
      onChanged();
    } catch (err) {
      toast(`Échec : ${err.message}`, false);
      if (button) button.disabled = false;
    }
  }
  async function end(id) {
    try {
      await api(`/api/meetings/${id}/end`, {});
      toast("Réunion close.");
      onChanged();
      loadPast();
    } catch (err) {
      toast(`Échec : ${err.message}`, false);
    }
  }

  /** Mantém a lista aberta em dia com os dados novos, sauf pendant qu'on y écrit. */
  function refresh() {
    const typing = dlg.contains(document.activeElement) && document.activeElement.matches("textarea");
    if (dlg.open && mode === "list" && !typing && !pickOpen()) renderList(); // une question posée reste affichée
  }

  return { open, minutes: openMinutes, refresh };
}
