// Abas extras do painel do agente (com login): Conversa + Chats, Tenue e Configurar.
// Cada render devolve uma função de limpeza (timers, etc.).

import { icon } from "./icons.js";
import { HAIRS, HAIR_NAMES, OUTFITS, SKINS, SKIN_NAMES, hex } from "./looks.js";
import { TOOLS, guessTool, isTool } from "./trade.js";
import { LOCALE, dateAt, plural } from "./locale.js";
import { THINKING, runState, thinkingLabel } from "./statuses.js";
import { draftInfo, draftOf, dropDraft, keepDraft } from "./drafts.js";
import { keepFocus } from "./keep-focus.js";
import { ask, typeIn } from "./pick.js";
import { every, put, syncRows } from "./reread.js";
import { bindDraft, failed, keyed } from "./sender.js";
import { WAITS, cutNote, isOff } from "./work.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const when = (iso) => (iso ? dateAt(iso, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

/** Markdown mínimo e seguro: escapa tudo e só então aplica negrito, código e quebras. */
function md(text) {
  return esc(text)
    .replace(/```([\s\S]*?)```/g, "<pre>$1</pre>")
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/\n/g, "<br>");
}

// ---------- Échanges : le ticket de conversation, puis les discussions sans ticket ----------

export function renderTalks(tb, ctx) {
  tb.innerHTML = `<div class="section-title">Dans son ticket de discussion</div><div></div>
    <details class="talks"><summary title="Celles du bouton « Discuter » et de Multica, à relire ici.">Discussions sans ticket</summary><div></div></details>`;
  const more = tb.querySelector("details"), stop = renderConversation(tb.children[1], ctx);
  let end = null;
  // Lues à l'ouverture seulement : chaque lecture est une commande Multica.
  more.addEventListener("toggle", () => more.open && (end ??= renderChats(more.lastElementChild, ctx)));
  return () => (stop(), end?.());
}

// ---------- Conversa pelo painel ----------

const LONG = 60_000; // comme le serveur

export function renderConversation(tb, { agent, api, toast }) {
  let alive = true;
  tb.innerHTML = `<p class="muted small">Chaque message devient un commentaire dans un ticket réservé à vos échanges : <b>${esc(agent.name)}</b> se réveille et répond. Tout reste enregistré dans Multica.</p>
    <div class="chat-log" role="log" aria-label="Messages" tabindex="0"><p class="muted">Chargement…</p></div>
    <form class="chat-send">
      <textarea rows="3" required aria-label="Ton message" placeholder="Écris à l’agent… (Ctrl+Entrée envoie)"></textarea>
      <p class="error small" role="alert" hidden></p>
      <div class="row"><span class="muted small chat-state"></span><button type="submit" class="primary" title="L’agent se met au travail pour te répondre.">Envoyer</button></div>
    </form>`;
  const log = tb.querySelector(".chat-log");
  const state = tb.querySelector(".chat-state");
  const form = tb.querySelector("form"), error = form.querySelector(".error");
  const ta = form.querySelector("textarea"), key = `agent:${agent.id}:conversation`;
  bindDraft(ta, key);
  /** Trop long : on le dit avant l'envoi, sans rien couper. Rend vrai si le texte peut partir. */
  function fits() {
    const n = ta.value.trim().length, says = n > LONG ? `Ton message est trop long : ${n.toLocaleString(LOCALE)} caractères, pour ${LONG.toLocaleString(LOCALE)} au plus.` : "";
    if (error.textContent !== says) (error.textContent = says), (error.hidden = !says);
    return !says;
  }
  ta.addEventListener("input", fits);
  fits();

  async function load() {
    try {
      const c = await api(`/api/agents/${agent.id}/conversation`);
      if (!alive) return;
      const atBottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 20;
      syncRows(log, c.messages.length
        ? c.messages.map((m, k) => ({ key: m.id ?? `n${k}`, html: `<div class="msg ${m.role}"><div class="who">${m.role === "agent" ? `${esc(agent.name)}` : "Toi"} · ${when(m.at)}</div><div class="txt">${md(m.text)}${m.cut ? "<br><i>(suite dans le ticket)</i>" : ""}</div></div>` }))
        : [{ key: "", html: `<p class="muted">Aucun message pour l’instant. Le premier crée le ticket.</p>` }]);
      put(state, c.issue ? `<button type="button" class="link" data-wrun="" data-wissue="${esc(c.issue.id)}" title="Ouvrir le ticket">${esc(c.issue.identifier)}</button>${c.working ? " · agent au travail…" : ""}` : "");
      if (atBottom || !log.dataset.seen) log.scrollTop = log.scrollHeight;
      log.dataset.seen = "1";
    } catch (e) {
      if (alive && !log.querySelector(".msg")) syncRows(log, [{ key: "", html: `<p class="error">${esc(e.message)}</p>` }]);
    }
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = form.querySelector("[type=submit]"), text = ta.value;
    if (btn.disabled) return; // Ctrl+Entrée pendant un envoi
    if (!fits()) return ta.focus();
    btn.disabled = true;
    try {
      const { issue } = await keyed(["conversation", agent.id, text], (again) => api(`/api/agents/${agent.id}/conversation`, { text, agentName: agent.name, again }));
      if (ta.value === text) ta.value = "";
      if (draftOf(key) === text) dropDraft(key);
      toast(issue?.refused ? "Message envoyé, mais Multica n’a pas voulu réveiller cet agent." : isOff(agent) ? `Message envoyé. ${WAITS}` : "Message envoyé ; l’agent a été réveillé.", !issue?.refused);
      await load();
    } catch (err) {
      toast(failed(err), false);
    } finally {
      btn.disabled = false;
    }
  });
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) form.requestSubmit();
  });
  const stop = every(8000, load, { now: true });
  return () => {
    alive = false;
    stop();
  };
}

// ---------- Chats do Multica (leitura) ----------

export function renderChats(tb, { agent, api }) {
  let alive = true;
  tb.innerHTML = `<p class="muted small">Discussions ouvertes dans Multica avec cet agent. Ses réponses et ses étapes s’affichent ici. Pour y écrire, utilise le bouton <b>Discuter</b>, en haut de sa fiche.</p><div class="chat-sessions"><p class="muted">Chargement…</p></div>`;
  const box = tb.querySelector(".chat-sessions");
  api(`/api/agents/${agent.id}/chats`)
    .then(({ sessions }) => {
      if (!alive) return;
      box.innerHTML = sessions.length
        ? sessions
            .map(
              (s) => `<div class="run"><div class="run-top"><b>${icon("message-circle")} Discussion${s.by ? ` avec ${esc(s.by)}` : ""}</b><small class="muted">${plural(s.runs.length, "échange")} · ${when(s.runs[0]?.at)}</small></div>
                ${s.runs.map((r) => `<div class="chat-turn"><button type="button" data-run="${r.id}" title="Montre les messages de cet échange.">${icon("chevron-down")} ${when(r.at)} · ${runState(r.status)[0]}</button><div class="turn-body" hidden></div></div>`).join("")}</div>`,
            )
            .join("")
        : `<p class="muted">Aucune discussion récente.</p>`;
    })
    .catch((e) => (box.innerHTML = `<p class="error">${esc(e.message)}</p>`));
  box.addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-run]");
    if (!b) return;
    const out = b.nextElementSibling;
    out.hidden = !out.hidden;
    if (out.hidden || out.dataset.loaded) return;
    out.innerHTML = `<p class="muted">Chargement…</p>`;
    try {
      const { messages, cut } = await api(`/api/runs/${b.dataset.run}/messages`);
      out.dataset.loaded = "1";
      // Respostas em destaque; os passos de ferramenta entre elas ficam recolhidos.
      const parts = cut ? [`<p class="muted">${cutNote(cut)}</p>`] : [];
      let tools = [];
      const flush = () => {
        if (tools.length) parts.push(`<details class="tools"><summary>${plural(tools.length, "étape")}</summary>${tools.join("")}</details>`);
        tools = [];
      };
      for (const m of messages) {
        if (m.type === "text") {
          flush();
          parts.push(`<div class="msg agent"><div class="txt">${md(m.text)}</div></div>`);
        } else if (m.type === "tool") tools.push(`<div class="step tool"><b>${esc(m.tool)}</b> <code>${esc(m.text)}</code></div>`);
      }
      flush();
      out.innerHTML = parts.length ? parts.join("") : `<p class="muted">Aucun message enregistré.</p>`;
    } catch (err) {
      out.innerHTML = `<p class="error">${esc(err.message)}</p>`;
    }
  });
  return () => (alive = false);
}

// ---------- Configurar ----------

const WHO = [["workspace", "Tout l’espace de travail"], ["private", "Seulement le propriétaire"]];
/** `guests` : le nombre de personnes choisies, quand l'agent n'est pas ouvert à tout le monde. */
export const whoCan = (a) => (a.permissionMode === "private" ? "private" : a.guests == null ? "workspace" : "some");
const someOf = (n) => (n > 1 ? `${n} personnes choisies` : n ? "Une personne choisie" : "Des personnes choisies");

export function renderConfig(tb, { agent, api, toast, onChanged }) {
  let alive = true;
  tb.innerHTML = `<p class="muted">Chargement de la configuration…</p>`;
  api(`/api/agents/${agent.id}/details`)
    .then((d) => alive && draw(d))
    .catch((e) => (tb.innerHTML = `<p class="error">${esc(e.message)}</p>`));

  function draw({ agent: a, runtimes, workspaceSkills }) {
    // Une valeur absente de la liste y est ajoutée : sinon le navigateur montrerait la première, et l'enregistrerait.
    const rtOpts = (sel) =>
      (sel && !runtimes.some((r) => r.id === sel) ? `<option value="${esc(sel)}" selected>Machine actuelle, absente de la liste</option>` : "") + runtimes
        .sort((x, y) => Number(y.online) - Number(x.online) || x.name.localeCompare(y.name))
        .map((r) => `<option value="${r.id}" ${r.id === sel ? "selected" : ""}>${esc(r.name)}${r.online ? "" : " (hors ligne)"}</option>`)
        .join("");
    const assigned = new Set(a.skills.map((s) => s.id));
    tb.innerHTML = `
      <form class="cfg">
        <div class="section-title">Identité</div>
        <label>Nom<input name="name" maxlength="120" value="${esc(a.name)}" required /></label>
        <label>Description<textarea name="description" rows="2" maxlength="2000">
${esc(a.description)}</textarea></label>
        <label>Consignes <small class="muted">(son rôle, relu à chaque travail)</small><textarea name="instructions" rows="12" class="mono">
${esc(a.instructions)}</textarea></label>
        <p class="tk-resumed" role="status" hidden></p>
        <div class="section-title">Exécution</div>
        <div class="grid2">
          <label>Machine<select name="runtimeId">${rtOpts(a.runtimeId)}</select></label>
          <label>Modèle<input name="model" value="${esc(a.model)}" placeholder="Vide : celui de la machine" /></label>
          <label>Réflexion<select name="thinkingLevel">${[["", "Celle de la machine"], ...THINKING, ...(!a.thinkingLevel || THINKING.some(([v]) => v === a.thinkingLevel) ? [] : [[a.thinkingLevel, thinkingLabel(a.thinkingLevel)]])].map(([v, l]) => `<option value="${esc(v)}" ${v === a.thinkingLevel ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
          <label>En même temps<input name="maxConcurrent" type="number" min="1" max="50" value="${a.maxConcurrent ?? 1}" /></label>
          <label>Qui peut l’appeler<select name="permission">
            ${WHO.map(([v, l]) => `<option value="${v}" ${v === whoCan(a) ? "selected" : ""}>${l}</option>`).join("")}${whoCan(a) === "some" ? `<option value="some" selected>${esc(someOf(a.guests))}</option>` : ""}</select></label>
        </div>
        ${whoCan(a) === "some" ? `<p class="muted small guests">Cette liste se choisit dans la page « Agents », bouton « Modifier ». Si tu changes ce réglage ici, elle est perdue.</p>` : ""}
        <button type="submit" class="primary wide">${icon("save")} Enregistrer</button>
      </form>
      <form class="cfg-skills">
        <div class="section-title">Compétences de l’espace de travail (${workspaceSkills.length})</div>
        ${workspaceSkills.length
          ? workspaceSkills.map((s) => `<label class="check"><input type="checkbox" value="${s.id}" ${assigned.has(s.id) ? "checked" : ""}/> <b>${esc(s.name)}</b><small class="muted">${esc(s.description)}</small></label>`).join("")
          : `<p class="muted">Aucune compétence dans l’espace de travail. Crée-en une dans Agents, « Compétences ».</p>`}
        ${workspaceSkills.length ? `<button type="submit" title="L’agent suivra les compétences cochées dès son prochain travail.">Enregistrer les compétences</button>` : ""}
      </form>
      <div class="section-title">Variables secrètes</div>
      <p class="muted small">Variables : ${a.envKeys} · Outils reliés (MCP) : ${a.hasMcp ? "oui" : "aucun"}. Par sécurité, leurs valeurs ne passent pas par le bureau : modifie-les dans Multica.</p>
      <div class="section-title">Copier l’agent</div>
      <form class="cfg-copy grid2">
        <label>Nom de la copie<input name="name" value="${esc(a.name)} (copie)" maxlength="120" /></label>
        <label>Sur quelle machine<select name="runtimeId">${rtOpts(a.runtimeId)}</select></label>
        <button type="submit">${icon("copy")} Créer la copie</button>
      </form>
      <div class="section-title danger-title">Zone à risque</div>
      <button type="button" class="danger" data-act="archive">${icon("archive")} Archiver l’agent</button>
      <p class="muted small">Créé le ${when(a.createdAt)} · mis à jour le ${when(a.updatedAt)}</p>`;

    const form = tb.querySelector("form.cfg");
    const valuesOf = () => {
      const f = form.elements;
      return {
        name: f.name.value, description: f.description.value, instructions: f.instructions.value, model: f.model.value,
        thinkingLevel: f.thinkingLevel.value, maxConcurrent: Number(f.maxConcurrent.value), runtimeId: f.runtimeId.value, permission: f.permission.value,
      };
    };
    let prev = valuesOf(); // ce que le formulaire montrait : seul ce que la personne a touché part
    form.unsaved = () => Object.entries(valuesOf()).some(([k, v]) => k !== "instructions" && v !== prev[k]); // les consignes ont leur brouillon
    // Des consignes longues ne se perdent pas en changeant d'onglet ou de page.
    const field = form.elements.instructions, note = form.querySelector(".tk-resumed"), key = `agent:${a.id}:consignes`, kept = draftInfo(key);
    let from = kept?.from; // les consignes de Multica dont part ce brouillon
    if (kept && kept.text !== prev.instructions) {
      field.value = kept.text;
      note.hidden = false;
      note.innerHTML = `<span>Tes consignes non enregistrées du ${when(kept.at)} sont reprises.${kept.from !== undefined && kept.from !== prev.instructions ? " <b>Elles ont changé dans Multica depuis</b> : compare avant d’enregistrer." : ""}</span><button type="button">Revenir à celles de Multica</button>`;
      note.querySelector("button").addEventListener("click", () => (dropDraft(key), (from = undefined), (field.value = prev.instructions), (note.hidden = true), field.focus()));
    }
    field.addEventListener("input", () => (field.value === prev.instructions ? dropDraft(key) : keepDraft(key, field.value, from ?? prev.instructions)));
    const submit = form.querySelector("[type=submit]");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const next = valuesOf();
      const diff = Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== prev[k]));
      if (!Object.keys(diff).length) return toast("Rien n’a changé.");
      if (!diff.runtimeId) return save(next, diff);
      const to = form.elements.runtimeId.selectedOptions[0].textContent;
      ask(submit, { text: `Faire tourner ${a.name} sur ${to} ?`, hint: "L’agent change de machine : ses fichiers restent sur l’ancienne.", choices: [{ label: "Changer de machine", tone: "primary", run: () => save(next, diff) }] });
    });
    async function save(next, diff) {
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        await api(`/api/agents/${a.id}/update`, diff);
        prev = next, from = undefined;
        if (draftOf(key) === next.instructions) dropDraft(key), (note.hidden = true);
        Object.assign(a, diff);
        if (diff.permission) form.querySelectorAll('.guests, [value="some"]').forEach((x) => x.remove()); // cette liste n'existe plus
        toast("Agent mis à jour.");
        onChanged();
      } catch (err) {
        toast(err.message, false);
      }
      submit.disabled = false;
    }
    tb.querySelector("form.cfg-skills")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ids = [...e.target.querySelectorAll("input:checked")].map((i) => i.value);
      try {
        await api(`/api/agents/${a.id}/skills`, { skillIds: ids });
        toast("Compétences mises à jour.");
      } catch (err) {
        toast(err.message, false);
      }
    });
    tb.querySelector("form.cfg-copy").addEventListener("submit", (e) => {
      e.preventDefault();
      ask(e.target.querySelector("[type=submit]"), { text: `Créer une copie de ${a.name} ?`, hint: "Un nouvel agent rejoint l’espace de travail.", choices: [{ label: "Créer la copie", tone: "primary", run: () => copy(e.target.elements) }] });
    });
    async function copy(f) {
      try {
        const c = await api(`/api/agents/${a.id}/copy`, { name: f.name.value, runtimeId: f.runtimeId.value === a.runtimeId ? "" : f.runtimeId.value });
        toast(`Copie créée : ${c.name}`);
        onChanged();
      } catch (err) {
        toast(err.message, false);
      }
    }
    tb.querySelector('[data-act="archive"]').addEventListener("click", (e) => typeIn(e.currentTarget, {
      title: `Archiver ${a.name} ?`, hint: "Il ne prend plus de travail et quitte le bureau. Pour confirmer, tape son nom.", verb: "Archiver l’agent", tone: "danger",
      read: (typed) => (typed === a.name.trim() ? { value: typed } : { why: "Ce n’est pas son nom : rien n’a été archivé." }), onSave: archive,
    }));
    async function archive() {
      try {
        await api(`/api/agents/${a.id}/archive`, {});
        toast("Agent archivé.");
        onChanged({ archived: true });
      } catch (err) {
        toast(err.message, false);
      }
    }
  }
  return () => (alive = false);
}


// ---------- Visual (uniforme, pele, cabelo) ----------

const SWATCH = {
  liso: "linear-gradient(135deg,#8d9bb5,#c4cee0)", hotel: "#1b5fd1", social: "linear-gradient(90deg,#f4f6fb 45%,#1e3a8a 45% 55%,#f4f6fb 55%)",
  terno: "linear-gradient(90deg,#1f2430 40%,#f4f6fb 40% 60%,#1f2430 60%)", recepcao: "linear-gradient(#0b3d5c 30%,#f6b94a 30% 36%,#0b3d5c 36%)",
  chef: "#fafafa", esporte: "#6b7280", verao: "radial-gradient(circle at 30% 30%,#ef4444 12%,transparent 13%),radial-gradient(circle at 70% 60%,#22c55e 12%,transparent 13%),#fbbf24",
  flamengo: "repeating-linear-gradient(#c8102e 0 8px,#111 8px 16px)",
};

export function renderLook(tb, { agent, api, toast, onChanged }) {
  const cur = agent.look ?? {};
  let sel = { outfit: cur.outfit ?? "liso", skin: cur.skin, hair: cur.hair, tool: isTool(cur.tool) ? cur.tool : undefined };
  // L'objet deviné d'après le métier passe en premier : c'est celui que l'on voit tant que rien n'est choisi.
  const guess = guessTool(agent), toolButton = (id, label, ic, hint = label) => `<button type="button" class="toolpick ${(sel.tool ?? "") === id ? "on" : ""}" data-tool="${id}" title="${esc(hint)}" aria-pressed="${(sel.tool ?? "") === id}">${icon(ic)}<span>${esc(label)}</span></button>`;
  const on = (yes) => `aria-pressed="${Boolean(yes)}"`;
  const dots = (part, names, colors) => `<div class="dots" role="group" aria-label="${part === "skin" ? "Couleur de peau" : "Cheveux"}">${colors.map((c, k) => `<button type="button" class="dotpick ${sel[part] === c ? "on" : ""}" data-${part}="${c}" style="background:${hex(c)}" title="${names[k]}" aria-label="${names[k]}" ${on(sel[part] === c)}></button>`).join("")}<button type="button" class="dotpick auto ${sel[part] == null ? "on" : ""}" data-${part}="" title="Automatique" aria-label="Automatique" ${on(sel[part] == null)}>A</button></div>`;
  const draw = () => {
    tb.innerHTML = `
      <div class="section-title">Tenue</div>
      <div class="looks">${Object.entries(OUTFITS)
        .map(([k, o]) => `<button type="button" class="look ${sel.outfit === k ? "on" : ""}" data-outfit="${k}" title="${esc(o.label)}" ${on(sel.outfit === k)}><i style="background:${SWATCH[k]}"></i><span>${esc(o.label)}</span></button>`)
        .join("")}</div>
      <div class="section-title">Objet de son métier</div>
      <div class="tools">${toolButton("", guess === "aucun" ? "Automatique : aucun" : `Automatique : ${TOOLS[guess].label.toLowerCase()}`, guess === "aucun" ? "circle-question-mark" : TOOLS[guess].icon, "Choisi d’après le nom et la description de l’agent")}${toolButton("aucun", "Aucun", "ban")}${Object.entries(TOOLS).map(([id, o]) => toolButton(id, o.label, o.icon)).join("")}</div>
      <div class="section-title">Couleur de peau</div>
      ${dots("skin", SKIN_NAMES, SKINS)}
      <div class="section-title">Cheveux</div>
      ${dots("hair", HAIR_NAMES, HAIRS)}
      <div class="row" style="margin-top:12px"><button type="button" data-reset title="Oublie tes choix : le bureau l’habille tout seul.">${icon("rotate-ccw")} Revenir à la tenue par défaut</button><button type="button" class="primary" data-save title="Tout le monde verra cette tenue.">${icon("save")} Enregistrer la tenue</button></div>
      <p class="muted small">La tenue est la même pour tous ceux qui ouvrent le bureau. Elle change en quelques secondes.</p>`;
  };
  tb.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.outfit) sel.outfit = b.dataset.outfit;
    else if ("tool" in b.dataset) sel.tool = b.dataset.tool || undefined;
    else if ("skin" in b.dataset) sel.skin = b.dataset.skin ? Number(b.dataset.skin) : undefined;
    else if ("hair" in b.dataset) sel.hair = b.dataset.hair ? Number(b.dataset.hair) : undefined;
    else if ("save" in b.dataset || "reset" in b.dataset) {
      try {
        await api(`/api/agents/${agent.id}/look`, "reset" in b.dataset ? { reset: true } : sel);
        toast("reset" in b.dataset ? "Tenue par défaut rétablie." : "Tenue enregistrée.");
        onChanged();
      } catch (err) {
        toast(err.message, false);
      }
      return;
    } else return;
    keepFocus(tb, draw);
  });
  draw();
  return () => {};
}
