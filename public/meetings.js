// Reuniões de agentes: escolher participantes (com sugestão pela pauta),
// criar a reunião e acompanhar/encerrar as que estão abertas.

import { icon } from "./icons.js";
import { face } from "./faces.js";
import { api } from "./agent-panel.js";
import { canSee, guard } from "./readonly.js";
import { statusLabel } from "./statuses.js";
import { markdown } from "./markdown.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { failed } from "./sender.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const STOP = new Set(
  "pour avec sans une des les aux dans sur sous entre par plus moins comme cette ces cet ses son leur leurs ici tout toute tous toutes faire creer voir que qui quel quelle quels quelles quand comment pourquoi chaque est sont the and for agent agents tache taches reunion conversation multica copy".split(" "),
);
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const words = (s) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.has(w));

/**
 * Sugestão de participantes: palavras da pauta que aparecem no nome e na descrição
 * de cada agente (nome pesa mais). Quem está desligado fica de fora.
 */
export function suggestAgents(agents, text, limit = 4) {
  const terms = new Set(words(text));
  if (!terms.size) return [];
  return agents
    .filter((a) => a.state !== "offline")
    .map((a) => {
      const name = new Set(words(a.name));
      const desc = new Set(words(a.description));
      let score = 0;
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
  document.body.appendChild(dlg);
  guard(dlg, getAuth);
  let picked = []; // ids, na ordem (o primeiro coordena)
  let mode = "new";
  let filterText = "";
  let minutes = null; // compte rendu affiché : { id, file, text }

  const agents = () => (getData()?.agents ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
  const byId = (id) => getData()?.agents.find((a) => a.id === id);
  const names = (ids) => Object.fromEntries(ids.map((id) => [id, byId(id)?.name ?? "agent"]));

  function open(opts = {}) {
    if (!canSee(getAuth())) return login();
    mode = opts.list ? "list" : "new";
    picked = [...new Set(opts.agents ?? [])];
    filterText = "";
    dlg.innerHTML = "";
    render(opts);
    if (!dlg.open) dlg.showModal();
  }

  /** Le compte rendu d'une réunion : à lire, copier ou télécharger. */
  async function openMinutes(id) {
    if (!canSee(getAuth())) return login();
    mode = "minutes";
    minutes = null;
    renderMinutes();
    if (!dlg.open) dlg.showModal();
    try {
      minutes = { id, ...(await api(`/api/meetings/${id}/minutes`)) };
    } catch (e) {
      minutes = { id, error: e.message };
    }
    if (mode === "minutes") renderMinutes();
  }
  function renderMinutes() {
    dlg.innerHTML = `<div class="meet-form"><header><h2>Compte rendu</h2>
        <button type="button" class="ghost" data-x="list">${icon("clipboard-list")} Réunions ouvertes (${(getData()?.meetings ?? []).length})</button>
        <button type="button" class="close" data-x="close" aria-label="Fermer">${icon("x")}</button></header>
      ${!minutes ? `<p class="muted">Lecture des messages…</p>` : minutes.error ? `<p class="error">${esc(minutes.error)}</p>` : `<div class="mn-text">${markdown(minutes.text.replace(/^# (Compte rendu : )?/, "## "))}</div>
        <footer class="mn-foot"><button type="button" class="primary" data-x="download">${icon("download")} Télécharger</button><button type="button" data-x="copy">${icon("copy")} Copier</button>
          <button type="button" data-ask="${minutes.id}" title="Envoie un message dans le ticket de la réunion">${icon("send")} Demander une synthèse au coordinateur</button></footer>`}</div>`;
  }

  function render(opts = {}) {
    if (mode === "list") return renderList();
    const title = dlg.querySelector("[name=title]")?.value ?? opts.title ?? draftOf("reunion:titre");
    const prompt = dlg.querySelector("[name=prompt]")?.value ?? opts.prompt ?? draftOf("reunion:ordre");
    const pair = picked.length === 2 && opts.pair;
    dlg.innerHTML = `
      <form method="dialog" class="meet-form">
        <header><h2>${opts.pair ? "Conversation entre agents" : "Nouvelle réunion d’agents"}</h2>
          <button type="button" class="ghost" data-x="list">${icon("clipboard-list")} Réunions ouvertes (${(getData()?.meetings ?? []).length})</button>
          <button type="button" class="close" data-x="close" aria-label="Fermer">${icon("x")}</button></header>
        <label>Sujet<input name="title" maxlength="120" required placeholder="Ex. : Campagne d’été" value="${esc(title)}" /></label>
        <label>Ordre du jour / ce que vous devez résoudre ensemble<textarea name="prompt" rows="4" required placeholder="Décris la tâche. Chaque agent apporte sa spécialité et le coordinateur fait la synthèse.">${esc(prompt)}</textarea></label>
        <div class="meet-pick-head">
          <b>Participants <small>(${picked.length}/10 · le 1er coordonne)</small></b>
          <button type="button" data-x="suggest" title="Propose des agents d’après les mots du sujet et de l’ordre du jour">${icon("user-plus")} Proposer selon l’ordre du jour</button>
        </div>
        <div class="meet-chosen">${picked.length ? picked.map((id, i) => {
          const a = byId(id);
          return `<span class="chip-ag ${i === 0 ? "lead" : ""}">${i === 0 ? `${icon("star")} ` : ""}${esc(a?.name ?? id)}
            ${i ? `<button type="button" data-lead="${id}" title="Nommer coordinateur">${icon("star")}</button>` : ""}<button type="button" data-rm="${id}" title="Retirer">${icon("x")}</button></span>`;
        }).join("") : `<small class="muted">Clique sur les agents ci-dessous (ou utilise « Proposer »).</small>`}</div>
        <input class="meet-search" placeholder="Chercher un agent…" value="${esc(filterText)}" />
        <ul class="meet-list">${listItems()}</ul>
        <footer>
          <small class="muted">${pair ? "Les deux discutent dans le même fil ; le premier coordonne." : "Crée un ticket avec l’ordre du jour pour le coordinateur et appelle les autres par mention, dans le même fil."}</small>
          <button type="submit" class="primary" ${picked.length < 2 ? "disabled" : ""}>${icon("users-round")} Lancer ${opts.pair ? "la conversation" : "la réunion"}</button>
        </footer>
      </form>`;
    dlg.querySelector(".meet-search").oninput = (e) => {
      filterText = e.target.value;
      dlg.querySelector(".meet-list").innerHTML = listItems();
    };
    dlg.querySelector("form").onsubmit = (e) => {
      e.preventDefault();
      submit(opts);
    };
    dlg.dataset.pair = opts.pair ? "1" : "";
  }

  function listItems() {
    const q = norm(filterText);
    return agents()
      .filter((a) => !q || norm(a.name).includes(q) || norm(a.description).includes(q))
      .map((a) => `<li class="${picked.includes(a.id) ? "on" : ""} ${a.state}" data-pick="${a.id}">
        <span class="dot ${a.state}"></span>${face(a)}
        <span class="nm">${esc(a.name)}<small>${esc(a.machine)} · ${esc(a.provider)}${a.state === "working" ? " · au travail" : a.state === "offline" ? " · éteint" : ""}</small></span>
        <span class="ck">${picked.includes(a.id) ? icon("check") : icon("plus")}</span></li>`)
      .join("");
  }

  function renderList() {
    const list = getData()?.meetings ?? [];
    dlg.innerHTML = `
      <div class="meet-form">
        <header><h2>Réunions ouvertes</h2>
          <button type="button" class="ghost" data-x="new">${icon("users-round")} Nouvelle réunion</button>
          <button type="button" class="close" data-x="close" aria-label="Fermer">${icon("x")}</button></header>
        ${list.length ? list.map((m) => `
          <div class="meet-card">
            <div><b>${esc(m.identifier ?? "")}</b> ${esc(m.title)} <small class="muted">· ${esc(statusLabel(m.status))}</small></div>
            <div class="meet-people">${m.agents.map((id) => {
              const a = byId(id);
              return `<button type="button" class="chip-ag ${id === m.coordinator ? "lead" : ""} ${a?.state ?? ""}" data-agent="${id}">${id === m.coordinator ? `${icon("star")} ` : ""}${esc(a?.name ?? "?")}</button>`;
            }).join("")}</div>
            <div class="meet-see"><button type="button" data-watch="${m.id}">${icon("video")} Regarder la réunion</button><button type="button" data-minutes="${m.id}">${icon("file-text")} Compte rendu</button></div>
            <div class="meet-msg"><input placeholder="Message à tous les participants…" data-msg="${m.id}" value="${esc(draftOf(`reunion:${m.id}`))}" />
              <button type="button" data-send="${m.id}">${icon("send")} Envoyer</button>
              <button type="button" class="primary" data-end="${m.id}">${icon("circle-check")} Clore</button></div>
          </div>`).join("") : `<p class="muted">Aucune réunion ouverte. Crées-en une dans « Nouvelle réunion ».</p>`}
      </div>`;
  }

  async function submit(opts) {
    const title = dlg.querySelector("[name=title]").value.trim();
    const prompt = dlg.querySelector("[name=prompt]").value.trim();
    if (picked.length < 2 || !title || !prompt) return toast("Indique un sujet, un ordre du jour et au moins 2 agents.", false);
    const btn = dlg.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Appel des agents…";
    try {
      const { meeting } = await api("/api/meetings", { title, prompt, agents: picked.map((id) => ({ id, name: byId(id)?.name })) });
      dropDraft("reunion:titre"), dropDraft("reunion:ordre");
      toast(`${meeting.identifier ?? "Réunion"} créée : ${picked.length} agents en route vers la salle de réunion.`);
      dlg.close();
      onChanged();
    } catch (e) {
      toast(`Échec : ${e.message}`, false);
      btn.disabled = false;
      btn.textContent = opts.pair ? "Lancer la conversation" : "Lancer la réunion";
    }
  }

  // Ce qui est écrit survit à un échec, à une liste redessinée et à la fenêtre refermée.
  dlg.addEventListener("input", ({ target: t }) => {
    const key = t.dataset.msg ?? { title: "titre", prompt: "ordre" }[t.name];
    if (key) keepDraft(`reunion:${key}`, t.value);
  });

  dlg.addEventListener("click", async (e) => {
    const t = e.target.closest("button, li");
    if (!t) {
      if (e.target === dlg) dlg.close(); // clique fora
      return;
    }
    const d = t.dataset;
    if (d.x === "close") return dlg.close();
    if (d.x === "list") return (mode = "list"), renderList();
    if (d.x === "new") return (mode = "new"), render({});
    if (d.x === "copy") {
      return void navigator.clipboard?.writeText(minutes.text).then(() => toast("Compte rendu copié."), () => toast("Copie refusée par le navigateur : utilise « Télécharger ».", false))
        ?? toast("Copie indisponible à cette adresse : utilise « Télécharger ».", false);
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
      if (!confirm("Demander une synthèse ? Un message est envoyé à tous les participants, et chacun peut se remettre au travail.")) return;
      t.disabled = true;
      try {
        await api(`/api/meetings/${d.ask}/message`, { text: `${byId(m.coordinator)?.name ?? "Coordinateur"}, rédige la synthèse de cette réunion : décisions prises, qui fait quoi, et ce qui reste à trancher. Les autres n’ont rien à faire.`, names: names(m.agents) });
        toast("Synthèse demandée. Elle arrivera dans le ticket de la réunion.");
        onChanged();
      } catch (err) {
        toast(`Échec : ${err.message}`, false);
        t.disabled = false;
      }
      return;
    }
    if (d.x === "suggest") {
      const text = `${dlg.querySelector("[name=title]").value} ${dlg.querySelector("[name=prompt]").value}`;
      const sug = suggestAgents(agents().filter((a) => !picked.includes(a.id)), text, Math.max(0, Math.min(4, 10 - picked.length)));
      if (!sug.length) return toast("Aucun agent ne correspond à ces mots. Détaille l’ordre du jour ou choisis toi-même.", false);
      picked.push(...sug.map((a) => a.id));
      toast(`Proposés : ${sug.map((a) => a.name).join(", ")}`);
      return render({ pair: dlg.dataset.pair === "1" });
    }
    if (d.pick) {
      const i = picked.indexOf(d.pick);
      if (i >= 0) picked.splice(i, 1);
      else if (picked.length < 10) picked.push(d.pick);
      return render({ pair: dlg.dataset.pair === "1" });
    }
    if (d.rm) return picked.splice(picked.indexOf(d.rm), 1), render({ pair: dlg.dataset.pair === "1" });
    if (d.lead) return (picked = [d.lead, ...picked.filter((x) => x !== d.lead)]), render({ pair: dlg.dataset.pair === "1" });
    if (d.agent) return dlg.close(), onAgent(d.agent);
    if (d.send) {
      const input = dlg.querySelector(`[data-msg="${d.send}"]`);
      if (!input.value.trim()) return input.focus();
      const m = (getData()?.meetings ?? []).find((x) => x.id === d.send);
      t.disabled = true;
      try {
        await api(`/api/meetings/${d.send}/message`, { text: input.value, names: names(m?.agents ?? []) });
        input.value = "";
        dropDraft(`reunion:${d.send}`);
        toast("Message envoyé à tous les participants.");
        onChanged();
      } catch (err) {
        toast(`Message non envoyé. ${failed(err)}`, false);
      }
      t.disabled = false;
      return;
    }
    if (d.end) {
      if (!confirm("Clore la réunion ? Le ticket passe à terminé et les agents regagnent leur place.")) return;
      try {
        await api(`/api/meetings/${d.end}/end`, {});
        toast("Réunion close.");
        onChanged();
        setTimeout(renderList, 600);
      } catch (err) {
        toast(`Échec : ${err.message}`, false);
      }
    }
  });

  return {
    open,
    minutes: openMinutes,
    /** Mantém a lista aberta em dia com os dados novos. */
    refresh() {
      const typing = dlg.contains(document.activeElement) && document.activeElement.tagName === "INPUT";
      if (dlg.open && mode === "list" && !typing) renderList();
    },
  };
}
