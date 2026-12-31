// La zone d'écriture de la fiche ticket : brouillon gardé, @mentions, fichiers, et une phrase claire
// qui dit qui va se mettre au travail avant d'envoyer. Créée une fois par fiche, jamais redessinée :
// une relecture du ticket ne touche ni au texte ni au curseur.
import { api } from "./agent-panel.js";
import { createTray, uploadAll } from "./attach.js";
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { icon } from "./icons.js";
import { insertName, namesIn, queryAt, suggest, toMarkdown, wakes } from "./mentions.js";
import { createSender } from "./sender.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(", ")} et ${list.at(-1)}` : list[0] ?? "");

/**
 * `context()` → { id, owner, people, comments, runs } ; `nameOf`, `portrait` : pour les personnes.
 * `onSent(réponse, mode)` après un envoi réussi.
 */
export function createComposer(host, { drop, context, nameOf, portrait, toast, onSent, onMode = () => {} }) {
  host.innerHTML = `<div class="tk-to" hidden></div>
    <div class="tk-write"><textarea rows="1" aria-label="Ton message" aria-autocomplete="list" aria-controls="tk-names"></textarea>
      <ul class="tk-names" id="tk-names" role="listbox" aria-label="Personnes à mentionner" hidden></ul><p class="sr" role="status"></p>
      <div class="tk-tray" hidden></div>
      <div class="tk-tools"><button type="button" class="icon-btn" data-w="file" title="Joindre une image ou un fichier (ou colle-la ici)" aria-label="Joindre un fichier">${icon("paperclip")}</button><button type="button" class="icon-btn" data-w="at" title="Mentionner quelqu’un" aria-label="Mentionner quelqu’un">${icon("at-sign")}</button>
        <p class="tk-wakes" aria-live="polite"></p>
        <button type="button" class="primary" data-w="send">${icon("send")}<span>Envoyer</span></button></div></div>
    <p class="error" role="alert" hidden></p>`;
  const [to, box, error] = host.children, field = box.querySelector("textarea"), names = box.querySelector(".tk-names"), count = box.querySelector("[role=status]"), wakesEl = box.querySelector(".tk-wakes"), button = box.querySelector("[data-w=send]");
  let mode = { kind: "new" }; // { kind: "new" } | { kind: "reply", to, thread } | { kind: "guide", run }
  let found = [], at = 0, asked = null; // suggestions affichées
  let quiet = false, steer = false; // « sans réveiller » et « sans l'arrêter », pour ce message seulement
  const picked = new Map(), stock = new Map(); // noms choisis ; fichiers en attente, brouillon par brouillon

  const keyOf = (m = mode) => ["ticket", context().id, m.kind === "reply" ? m.to.id : m.kind === "guide" ? "consigne" : null].filter(Boolean).join(":");
  const tray = createTray({ tray: box.querySelector(".tk-tray"), field, drop, toast, onChange: (f) => (stock.set(keyOf(), f), sync()) });

  const sender = createSender({
    send: async (text, { again, payload, files }) => api(`/api/ticket/${encodeURIComponent(payload.id)}/comment`, { ...payload.body, files: await uploadAll(files), again }),
    onState: ({ busy, error: why }) => {
      button.disabled = busy;
      host.classList.toggle("busy", busy);
      button.innerHTML = busy ? `${icon("hourglass")}<span>Envoi…</span>` : why ? `${icon("refresh-cw")}<span>Réessayer</span>` : `${icon("send")}<span>Envoyer</span>`;
      error.hidden = !why;
      error.textContent = why ? `Pas envoyé : ${why.replace(/^Échec : /, "").replace(/[\s.]*$/, "")}. Ton texte est gardé.` : "";
    },
  });

  // ---------- qui sera prévenu ----------
  const liveOf = (id) => context().runs.find((r) => r.live && r.agentId === id && r.canGuide !== false);
  const targets = () => {
    const c = context();
    if (mode.kind === "guide") return [{ type: "agent", id: mode.run.agentId }];
    return wakes({ named: namesIn(field.value, c.people, picked), to: mode.to, thread: mode.thread ?? null, owner: c.owner });
  };
  function sync() {
    field.style.height = "auto";
    field.style.height = `${Math.min(field.scrollHeight + 2, innerHeight * 0.4)}px`;
    const list = targets(), busy = list.some((t) => liveOf(t.id)), told = namesIn(field.value, context().people, picked).filter((p) => p.type === "member").map((p) => p.name);
    if (!busy) steer = false;
    const toggle = (what, on, label, title) => `<button type="button" class="tk-toggle" data-w="${what}" aria-pressed="${on}" title="${esc(title)}">${label}</button>`;
    const html = mode.kind === "guide" ? `<span>${portrait(list[0])}<b>${esc(nameOf(list[0]))}</b> lira la consigne à la fin de l’étape en cours, sans s’arrêter.</span>`
      : `<span>${quiet ? "Une note : personne ne se met au travail." : list.length ? `${steer ? "Transmis tout de suite à" : "Au travail dès l’envoi :"} ${list.map((t) => `${portrait(t)}<b>${esc(nameOf(t))}</b>`).join(", ")}${steer ? ", sans l’arrêter" : ""}.` : "Aucun agent ne se met au travail."}${told.length && !quiet ? ` ${esc(and(told))} ${told.length > 1 ? "seront prévenus" : "recevra une notification"}.` : ""}</span>
        ${busy && !quiet ? toggle("steer", steer, "Sans l’arrêter", "Glisser le message dans son travail en cours, au lieu d’attendre la fin") : ""}${list.length || quiet ? toggle("quiet", quiet, "Sans réveiller", "Publier le message sans mettre un agent au travail") : ""}`;
    if (wakesEl.dataset.html !== html) (wakesEl.innerHTML = html), (wakesEl.dataset.html = html);
  }

  // ---------- suggestions ----------
  const near = () => {
    const c = context(), ids = [...c.comments].reverse().map((x) => x.who?.id);
    return [...new Set([mode.to?.who?.id, ...ids, c.owner?.id].filter(Boolean))];
  };
  function look() {
    asked = queryAt(field.value, field.selectionStart);
    found = asked ? suggest(context().people, asked.q, { near: near() }) : [];
    // « @Nom » déjà complet : la liste se ferme d'elle-même.
    if (found.length && asked.q.trim() && /\s$/.test(asked.q) && found.some((p) => p.name === asked.q.trim())) found = [];
    at = 0;
    drawNames();
  }
  function drawNames() {
    names.hidden = !found.length;
    names.innerHTML = found.map((p, k) => `<li role="option" id="tk-name-${k}" data-n="${k}" class="${k === at ? "at" : ""}" aria-selected="${k === at}">${portrait(p)}<span>${esc(p.name)}<small>${{ agent: "Agent : il se met au travail", squad: "Équipe : son chef se met au travail", member: "Membre : reçoit une notification" }[p.type]}</small></span></li>`).join("");
    names.querySelector(".at")?.scrollIntoView({ block: "nearest" });
    // Le curseur reste dans le texte : le champ dit au lecteur d'écran quel nom est visé, et combien il y en a.
    found.length ? field.setAttribute("aria-activedescendant", `tk-name-${at}`) : field.removeAttribute("aria-activedescendant");
    const says = found.length ? `${found.length} ${found.length > 1 ? "noms proposés" : "nom proposé"}. Flèches pour choisir, Entrée pour prendre.` : "";
    if (count.textContent !== says) count.textContent = says;
  }
  function put(p) {
    if (!p) return;
    const out = insertName(field.value, asked, field.selectionStart, p);
    picked.set(p.name, p);
    field.value = out.text;
    field.focus();
    field.setSelectionRange(out.caret, out.caret);
    found = [];
    drawNames();
    keepDraft(keyOf(), field.value);
    sync();
  }

  // ---------- modes ----------
  function setMode(next, { focus = true } = {}) {
    mode = next;
    quiet = steer = false;
    picked.clear();
    field.value = draftOf(keyOf());
    tray.set(stock.get(keyOf()) ?? []);
    field.placeholder = { new: "Écris un message, @ pour appeler quelqu’un…", reply: `Réponds à ${mode.to ? nameOf(mode.to.who) : ""}…`, guide: "Ce que l’agent doit savoir maintenant…" }[mode.kind];
    to.hidden = mode.kind === "new";
    to.innerHTML = mode.kind === "new" ? "" : `${icon(mode.kind === "guide" ? "send" : "corner-down-left")}<span>${mode.kind === "guide" ? `Consigne glissée à <b>${esc(nameOf({ type: "agent", id: mode.run.agentId }))}</b>, sans l’arrêter` : `Réponse à <b>${esc(nameOf(mode.to.who))}</b> <q>${esc(mode.to.text.replace(/[#*_`>[\]]|\(mention:[^)]*\)/g, "").replace(/\s+/g, " ").slice(0, 90))}</q>`}</span><button type="button" class="icon-btn" data-w="new" aria-label="Revenir à un nouveau message" title="Revenir à un nouveau message">${icon("x")}</button>`;
    error.hidden = true;
    button.innerHTML = `${icon("send")}<span>Envoyer</span>`;
    found = [];
    drawNames();
    sync();
    onMode(mode);
    if (focus) field.focus({ preventScroll: true }), field.setSelectionRange(field.value.length, field.value.length);
  }

  async function submit() {
    const c = context(), text = field.value, files = tray.files, was = mode, key = keyOf();
    if ((!text.trim() && !files.length) || sender.busy) return void field.focus();
    const body = { text: toMarkdown(text, c.people, picked).trim(), parent: was.kind === "reply" ? was.to.id : null, steer: was.kind === "guide" || steer, note: quiet };
    const out = await sender.submit(key, text, { payload: { id: c.id, body }, files }, files.map((f) => `${f.name}:${f.size}`).join("|") + quiet + steer);
    const here = host.isConnected && keyOf() === key; // on a pu changer de fil, de ticket, ou fermer la fiche
    if (!out) {
      // Échec après un changement de ticket ou de fil : on le dit, et le texte attend là où il a été écrit.
      if (!here) (error.hidden = true), (button.innerHTML = `${icon("send")}<span>Envoyer</span>`), toast(`Le message pour ${c.identifier} n’est pas parti. Il t’attend dans la fiche.`, false, { ms: 8000 });
      return;
    }
    stock.delete(key);
    const names = (ids) => and(ids.map((id) => nameOf({ type: "agent", id })));
    toast(out.guided?.length ? `Consigne transmise à ${names(out.guided)} : elle sera lue à la fin de l’étape en cours.`
      : body.steer ? "L’agent ne pouvait pas la lire en cours de route : elle sera lue à l’exécution suivante."
      : out.refused?.length ? `Message envoyé, mais ${names(out.refused)} n’a pas pu être appelé.` : "Message envoyé.", !out.refused?.length, { ms: body.steer ? 6000 : 4000 });
    // On a pu continuer à écrire pendant l'envoi.
    if (here) (field.value = draftOf(key)), tray.set([]), was.kind === "reply" && !field.value ? setMode({ kind: "new" }, { focus: false }) : ((quiet = steer = false), sync());
    onSent(out, was);
  }

  field.addEventListener("input", () => (keepDraft(keyOf(), field.value), look(), sync()));
  field.addEventListener("click", look);
  field.addEventListener("blur", () => setTimeout(() => document.activeElement !== field && ((found = []), drawNames()), 150));
  field.addEventListener("keydown", (e) => {
    const sends = e.key === "Enter" && (e.ctrlKey || e.metaKey);
    if (sends && found.length) (found = []), drawNames();
    if (found.length) {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (step) at = (at + step + found.length) % found.length;
      else if (e.key === "Escape") found = [];
      else if (e.key === "Enter" || e.key === "Tab") return e.preventDefault(), put(found[at]);
      else return;
      e.preventDefault();
      e.stopPropagation();
      return drawNames();
    }
    if (sends) e.preventDefault(), submit();
    if (e.key === "Escape") e.preventDefault(), e.stopPropagation(), mode.kind !== "new" && !field.value ? setMode({ kind: "new" }) : field.blur();
  });
  names.addEventListener("pointerdown", (e) => e.preventDefault()); // le curseur reste dans le texte
  names.addEventListener("click", (e) => put(found[e.target.closest("[data-n]")?.dataset.n]));
  host.addEventListener("click", (e) => {
    const w = e.target.closest("[data-w]")?.dataset.w;
    if (w === "send") submit();
    if (w === "file") tray.choose();
    if (w === "new") setMode({ kind: "new" });
    if (w === "steer") (steer = !steer), sync();
    if (w === "quiet") (quiet = !quiet), sync();
    if (w === "at") {
      const { selectionStart: s, value: v } = field, gap = s && !/\s/.test(v[s - 1]) ? " @" : "@";
      field.setRangeText(gap, s, field.selectionEnd, "end");
      field.focus();
      field.dispatchEvent(new Event("input"));
    }
  });

  return {
    /** Nouvelle fiche : on reprend le brouillon laissé sur ce ticket. */
    start: () => setMode({ kind: "new" }, { focus: false }),
    /** La fiche passe à autre chose : plus rien ne tombe dans cette zone. */
    stop: () => tray.stop(),
    write: () => setMode({ kind: "new" }),
    reply: (comment, thread) => setMode({ kind: "reply", to: comment, thread }),
    guide: (run) => setMode({ kind: "guide", run }),
    get mode() {
      return mode;
    },
    get busy() {
      return sender.busy;
    },
    /** Les noms ou les exécutions ont changé : seule la phrase « qui travaille » se met à jour. */
    refresh() {
      // Une consigne en route garde sa place : déplacée maintenant, elle resterait dans le champ une fois envoyée.
      if (sender.busy || mode.kind !== "guide" || context().runs.some((r) => r.live && r.id === mode.run.id)) return sync();
      // L'exécution vient de finir : la consigne en cours devient un message ordinaire, sans rien perdre.
      const text = field.value, files = tray.files, focus = document.activeElement === field;
      dropDraft(keyOf()), stock.delete(keyOf()); // elle change de place : la prochaine consigne part d'un champ vide
      setMode({ kind: "new" }, { focus: false });
      if (text.trim() || files.length) {
        field.value = [field.value, text].filter(Boolean).join("\n\n");
        keepDraft(keyOf(), field.value), tray.set([...tray.files, ...files].slice(0, 5)), sync();
        toast("L’exécution vient de finir : ta consigne devient un message ordinaire.");
      }
      if (focus) field.focus({ preventScroll: true });
    },
  };
}
