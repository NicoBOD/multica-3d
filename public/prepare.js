// « Préparer mon Multica » : la liste de ce qui irait avec la disposition, à cocher. Rien n'est coché d'avance,
// et rien n'est créé avant « Créer ». Ce qui existe déjà est reconnu à son nom et ne se crée pas deux fois.
import { api } from "./agent-panel.js";
import { notDone } from "./sender.js";
import { closeOutside } from "./dismiss.js";
import { firstAgent, noAgent } from "./first-agent.js";
import { icon } from "./icons.js";
import { ASK } from "./tips.js";
import { PACKS, offerOf, orderOf } from "./packs.js";
import { stepsOf } from "./templates.js";
import { choices } from "./choices.js";
import { act } from "./ticket-edit.js";
import { quickActions } from "./ticket-more.js";
import { offNote } from "./work.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function createPrepare({ getData, getAuth, login, toast, onDone, onOpen }) {
  const dlg = document.body.appendChild(Object.assign(document.createElement("dialog"), { className: "x-dlg prep" }));
  let rows = [], busy = false, turn = 0;
  const GROUPS = { quick: "Actions rapides", schedules: "Tâches planifiées", flows: "Flux de travail" };
  const HINT = { quick: "Des boutons dans la fiche de chaque ticket.", schedules: "Elles partent seules, et chaque départ consomme.", flows: "Les étapes d’un ticket. Il se choisit ensuite dans un projet." };

  const line = (r) => `<li data-row="${r.key}"><label class="x-check"><input type="checkbox" value="${r.key}"${r.done || r.unread ? " disabled" : ""} /><span><b>${esc(r.m.label)}</b><small>${esc(r.note)}</small></span></label>
      ${r.done ? `<span class="h-st ok">Déjà là</span>` : ""}<p class="prep-said" role="status" hidden></p>
      ${r.blank ? `<label class="prep-blank" hidden><span>${esc(r.blank[0].toUpperCase() + r.blank.slice(1))}</span><input type="text" maxlength="300" /></label>` : ""}
      ${r.m.text ? `<details><summary>Lire la consigne</summary><p>${esc(r.m.text)}</p></details>` : ""}</li>`;
  const head = (l) => `<header><h2>Préparer Multica : ${esc(l.label)}</h2>${ASK}<button type="button" class="close" data-close aria-label="Fermer">${icon("x")}</button></header>`;
  /** Sans savoir ce qui existe, rien ne se crée : ce serait peut-être un doublon. */
  const lost = `<p class="prep-need" role="alert">${icon("circle-alert")}<span>Multica n’a pas dit ce qui existe déjà ici. Pour ne rien créer en double, ces lignes attendent.</span><button type="button" class="x-small" data-retry>Réessayer</button></p>`;
  function draw(l, pack) {
    const agents = [...(getData()?.agents ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    dlg.innerHTML = `<form method="dialog">${head(l)}
      <p class="muted">Coche ce que tu veux créer dans Multica. Tout se modifie ensuite, dans Automatismes et dans Réglages pour les statuts.</p>
      ${noAgent(getData()) ? firstAgent(getData()) : ""}
      ${pack.need ? `<p class="prep-need">${icon("circle-alert")}<span>${esc(pack.need)}</span></p>` : ""}
      ${Object.keys(GROUPS).map((k) => [k, rows.filter((r) => r.kind === k)]).filter(([, list]) => list.length).map(([k, list]) => `<fieldset><legend>${GROUPS[k]}<small class="muted">${HINT[k]}</small></legend>${list.some((r) => r.unread) ? lost : ""}<ul>${list.map(line).join("")}</ul></fieldset>`).join("")}
      <label><span>Agent qui s’en charge</span><select name="agent"><option value="">Choisir…</option>${agents.map((a) => `<option value="${esc(a.id)}">${esc(a.name)}${offNote(a)}</option>`).join("")}</select><small class="muted">Obligatoire pour une tâche planifiée. Sans choix, une action rapide s’adresse au responsable du ticket.</small></label>
      <footer><p class="error" role="alert" hidden></p><button type="button" data-close>Fermer</button><button type="submit" class="primary" disabled>${icon("plus")} <span>Créer</span></button></footer></form>`;
  }
  const $ = (s) => dlg.querySelector(s), li = (r) => $(`[data-row="${r.key}"]`);
  const picked = () => rows.filter((r) => li(r).querySelector("input").checked && !r.done);
  function count() {
    const n = picked().length;
    $("[type=submit]").disabled = busy || !n;
    $("[type=submit] span").textContent = n ? `Créer (${n})` : "Créer";
    for (const r of rows) if (r.blank) li(r).querySelector(".prep-blank").hidden = r.done || !li(r).querySelector("input").checked;
    $("select").required = picked().some((r) => r.kind === "schedules");
  }
  function say(r, text, bad = false) {
    const p = li(r).querySelector(".prep-said");
    (p.hidden = !text), (p.textContent = text), p.classList.toggle("error", bad);
  }
  /** Le flux demande parfois des statuts : ils se créent d'abord, sauf ceux déjà là. */
  async function makeFlow(flow) {
    for (const s of stepsOf(flow, await choices("statuses", { fresh: true })).missing) await act("status-create", { name: s.name, category: s.category, color: s.category === "started" ? "#2f7d50" : "#8b948f" });
    const { steps, missing } = stepsOf(flow, await choices("statuses", { fresh: true }));
    if (missing.length) throw new Error("Les nouveaux statuts ne sont pas encore lisibles. Réessaie dans un instant.");
    await act("workflow-create", { name: flow.label, description: flow.about, steps });
  }
  async function submit() {
    const list = picked(), agent = $("select").value, err = $("footer > .error"), empty = list.find((r) => r.blank && !li(r).querySelector(".prep-blank input").value.trim());
    err.hidden = true;
    if (busy || !list.length) return;
    if (empty) return void ((err.hidden = false), (err.textContent = `« ${empty.m.label} » : écris ${empty.blank}.`), li(empty).querySelector(".prep-blank input").focus());
    busy = true, count();
    let made = 0, kept = 0; // kept : créé, mais avec quelque chose à lire avant de fermer
    for (const r of list) {
      say(r, "Création…");
      const o = orderOf(r, { agent, value: li(r).querySelector(".prep-blank input")?.value });
      try {
        let got = null;
        if (o.schedule) got = await api("/api/schedules", o.schedule);
        else if (o.flow) await makeFlow(o.flow);
        else await act(o.action, o.params);
        (r.done = true), made++;
        li(r).querySelector("input").disabled = true;
        if (got?.missing) say(r, `${got.missing} Ajoute-le dans Automatismes.`, true), kept++;
        else say(r, "Créé.");
      } catch (e) {
        say(r, notDone("Pas créé", e), true);
      }
    }
    busy = false, count();
    if (!made) return;
    quickActions({ fresh: true });
    onDone();
    if (made === list.length && !kept) dlg.close(), toast(made > 1 ? `${made} éléments créés dans Multica.` : "Créé dans Multica.");
  }
  /** Rien n'est gardé d'une fois sur l'autre : des cases cochées ou un texte écrit ne se perdent pas sans question. */
  const mayLeave = () => !busy && (!rows.some((r) => !r.done && (li(r).querySelector("input").checked || li(r).querySelector(".prep-blank input")?.value.trim())) || confirm("Fermer sans rien créer ? Tes choix seront perdus."));
  /** Relit ce qui existe, puis dessine ; ce qui était déjà coché ou écrit le reste. */
  async function fill(l, pack) {
    const mine = ++turn, read = (kind) => choices(kind, { fresh: true }).catch(() => null);
    const [quick, flows, statuses] = await Promise.all([read("quick"), pack.flow ? read("workflows") : null, pack.flow ? read("statuses") : null]);
    if (mine !== turn || !dlg.open || busy) return;
    const was = new Map(rows.map((r) => [r.key, { ...r, on: li(r).querySelector("input").checked, value: li(r).querySelector(".prep-blank input")?.value ?? "" }])), agent = rows.length ? $("select").value : "";
    rows = offerOf(pack, { quick: quick && quick.map((q) => q.label), schedules: getData()?.schedules?.map((s) => s.title) ?? null, flows: flows && flows.map((f) => f.label), statuses });
    for (const r of rows) r.done ||= Boolean(was.get(r.key)?.done);
    draw(l, pack);
    for (const r of rows) {
      const old = was.get(r.key), blank = li(r).querySelector(".prep-blank input");
      if (old && !r.done && !r.unread) li(r).querySelector("input").checked = old.on;
      if (old && blank) blank.value = old.value;
    }
    $("select").value = agent;
    count();
    $("[data-retry]")?.addEventListener("click", (e) => busy || ((e.currentTarget.disabled = true), fill(l, pack)));
  }
  dlg.addEventListener("click", (e) => e.target.closest("[data-close]") && mayLeave() && dlg.close());
  closeOutside(dlg, () => mayLeave() && dlg.close());
  dlg.addEventListener("cancel", (e) => mayLeave() || e.preventDefault());
  dlg.addEventListener("change", count);
  dlg.addEventListener("submit", (e) => (e.preventDefault(), submit()));

  return {
    async open(l) {
      const pack = PACKS[l.id], auth = getAuth();
      if (!pack) return;
      if (!auth?.auth) return auth?.enabled ? login() : toast("Lecture seule : il faut un mot de passe administrateur pour créer dans Multica.", false);
      onOpen?.();
      rows = [];
      dlg.setAttribute("aria-label", `Préparer Multica : ${l.label}`);
      dlg.innerHTML = `<form method="dialog">${head(l)}<div class="x-wait" role="status"><span class="sr">Lecture de ce qui existe déjà…</span>${"<i></i>".repeat(5)}</div></form>`;
      if (!dlg.open) dlg.showModal();
      await fill(l, pack);
    },
    get isOpen() {
      return dlg.open;
    },
  };
}
