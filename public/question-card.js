// La question à choix d'un agent, dans la fiche d'un ticket et dans « À toi de jouer ». Une seule question :
// un clic suffit, et la réponse attend quatre secondes, le temps de se raviser (elle remet un agent au travail,
// ce qui ne se défait pas). Plusieurs questions : on coche, puis on envoie. Les choix cochés, les textes et
// l'envoi en cours vivent ici : redessiner la carte ne les perd pas.
import { draftOf, dropDraft, keepDraft } from "./drafts.js";
import { icon } from "./icons.js";

export const HOLD_MS = 4000;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const picks = new Map(); // question → Map(partie → Set(choix))
const going = new Map(); // question → { step: "held" | "sending" | "sent" | "error", says, timer, now }
const picksOf = (id) => picks.get(id) ?? picks.set(id, new Map()).get(id);
const key = (id, part) => `question:${id}:${part}`;
/** Un seul choix à faire : le clic répond. */
export const quick = (ask) => ask.items.length === 1 && !ask.items[0].many;

// Fermer la page pendant l'attente n'annule rien : la réponse part tout de suite.
globalThis.addEventListener?.("pagehide", () => [...going.values()].forEach((g) => g.step === "held" && g.now(true)));

const options = (q, id, one, keys) => q.options.map((o, k) => {
  const says = `<span><b>${esc(o.label)}</b>${o.best ? ` <i class="q-best">Conseillé</i>` : ""}${o.note ? `<small>${esc(o.note)}</small>` : ""}</span>`;
  return one ? `<button type="button" class="q-opt" data-qa="go" data-o="${esc(o.id)}">${keys ? `<kbd>${k + 1}</kbd>` : ""}${says}</button>`
    : `<label class="q-opt"><input type="${q.many ? "checkbox" : "radio"}" name="q-${esc(id)}-${esc(q.id)}" value="${esc(o.id)}" />${says}</label>`;
}).join("");
const field = (part, label, rows = 1) => `<textarea rows="${rows}" maxlength="2000" data-qt="${esc(part)}" placeholder="${esc(label)}" aria-label="${esc(label)}"></textarea>`;

/** `linked` : le bureau a le jeton Multica. Sans lui, le choix part comme un message ordinaire. */
export function questionHtml(ask, { id, can, linked, name = "L’agent", keys = false }) {
  if (ask.state !== "open") return `<ul class="q-shut">${ask.items.map((q) => `<li>${esc(q.title)}</li>`).join("")}</ul><p class="muted small">${ask.state === "answered" ? `${icon("check")} Répondu` : `${icon("x")} Question fermée sans réponse`}</p>`;
  if (!can) return ask.items.map((q) => `<p class="q-title">${esc(q.title)}</p>${q.note ? `<p class="muted small">${esc(q.note)}</p>` : ""}<ul>${q.options.map((o) => `<li>${esc(o.label)}${o.best ? " (conseillé)" : ""}${o.note ? ` : ${esc(o.note)}` : ""}</li>`).join("")}</ul>`).join("");
  const one = quick(ask), foot = linked ? `${esc(name)} reprend le travail dès ta réponse.` : `Ton choix part comme un message. Dans Multica, la question restera affichée.`;
  return `<section class="q-card" data-q="${esc(id)}" aria-label="Question de ${esc(name)}">
    ${ask.items.map((q, k) => `<fieldset data-p="${esc(q.id)}"><legend class="q-title">${ask.items.length > 1 ? `<span class="muted">${k + 1}.</span> ` : ""}${esc(q.title)}</legend>${q.note || q.many ? `<p class="muted small">${esc(q.note)}${q.many ? `${q.note ? " " : ""}Plusieurs choix possibles.` : ""}</p>` : ""}
      <div class="q-opts">${options(q, id, one, keys)}</div>
      ${!q.other ? "" : one ? `<details class="q-other"><summary>Autre réponse…</summary>${field(q.id, "Écris ta réponse", 2)}<button type="button" class="primary" data-qa="send">${icon("send")}<span>Envoyer</span></button></details>` : field(q.id, q.many ? "Autre chose à ajouter ?" : "Ou écris ta propre réponse")}</fieldset>`).join("")}
    ${one ? "" : `${field("note", "Une précision pour l’agent (facultatif)")}<div class="q-send"><button type="button" class="primary" data-qa="send" disabled>${icon("send")}<span>Envoyer mes réponses</span></button><small class="muted q-left"></small></div>`}
    <p class="q-foot"><small class="muted">${foot}</small>${linked ? `<button type="button" class="link" data-qa="close">Fermer sans répondre</button>` : ""}</p>
    <p class="q-state" role="status" hidden></p></section>`;
}
/** La réponse d'une personne, dans les mots de la question. */
export function saidHtml(said) {
  return `<ul class="q-said">${said.items.map((q) => `<li><span class="muted">${esc(q.title)}</span> ${q.picks.length ? `<b>${q.picks.map(esc).join(", ")}</b>` : `<span class="muted">(sans réponse)</span>`}</li>`).join("")}${said.quotes.map((x) => `<li><q>${esc(x.quote)}</q> ${esc(x.note)}</li>`).join("")}</ul>${said.note ? `<p>${esc(said.note)}</p>` : ""}`;
}
/** Tout en texte simple : pour copier, ou pour répondre par un message. */
export const plainOf = (ask) => ask.items.map((q) => `${q.title}\n${q.options.map((o) => `- ${o.label}`).join("\n")}`).join("\n\n");
/** Ce que la carte contient en ce moment → { answers, note } pour le bureau. Un texte seul compte comme une réponse. */
export function collect(ask, chosen, textOf) {
  const answers = ask.items.map((q) => {
    const other = q.other ? textOf(q.id).trim() : "", on = [...(chosen.get(q.id) ?? [])].filter((o) => q.options.some((x) => x.id === o));
    return { id: q.id, picks: other && !q.many ? [] : on, ...(other ? { other } : {}) }; // un seul choix : le texte écrit l'emporte
  }).filter((a) => a.picks.length || a.other);
  const note = quick(ask) ? "" : textOf("note").trim();
  return { answers, ...(note ? { note } : {}) };
}
/** La même réponse en message : « Question : choix ». */
export function asMessage(ask, { answers, note }) {
  const lines = answers.map((a) => {
    const q = ask.items.find((x) => x.id === a.id), says = [...a.picks.map((p) => q.options.find((o) => o.id === p).label), ...(a.other ? [a.other] : [])].join(", ");
    return ask.items.length > 1 ? `- ${q.title} : **${says}**` : says;
  });
  return [lines.join("\n"), note].filter(Boolean).join("\n\n");
}

/**
 * Branche les cartes d'un panneau. of(id) → { ask, linked, name, … } ou null, gardé jusqu'à l'envoi ;
 * send(id, réponse, { it, text, keepalive }) et close(id, bouton) parlent au bureau. Après un redessin du panneau, appeler sync().
 */
export function createQuestionCards(root, { of, send, close, toast }) {
  const cardOf = (id) => root.querySelector(`[data-q="${CSS.escape(id)}"]`);
  const bodyOf = (id) => collect(of(id).ask, picksOf(id), (part) => draftOf(key(id, part)));

  function paint(card) {
    const id = card.dataset.q, g = going.get(id), box = card.querySelector(".q-state"), busy = Boolean(g && g.step !== "error"), had = box.contains(document.activeElement);
    for (const x of card.querySelectorAll("button, input, textarea")) if (!box.contains(x)) x.disabled = busy;
    card.classList.toggle("busy", busy);
    card.querySelector(`.q-opt.on`)?.classList.remove("on");
    if (g?.pick) card.querySelector(`[data-o="${CSS.escape(g.pick)}"]`)?.classList.add("on");
    box.hidden = !g;
    box.className = `q-state ${g?.step ?? ""}`;
    box.innerHTML = !g ? "" : g.step === "held" ? `<span>« ${esc(g.says)} » part dans un instant.</span><button type="button" data-qa="undo">Annuler</button>`
      : g.step === "sending" ? `${icon("hourglass")}<span>Envoi…</span>` : g.step === "sent" ? `${icon("check")}<span>Réponse envoyée.</span>` : `${icon("circle-alert")}<span>${esc(g.why)}</span>`;
    if (g?.step === "held") box.querySelector("button").focus({ preventScroll: true });
    else if (had) card.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    const button = card.querySelector(".q-send button"), it = of(id);
    if (button && it && !busy) {
      const { answers, note } = bodyOf(id), left = it.ask.items.length - answers.length;
      button.disabled = !answers.length && !note;
      card.querySelector(".q-left").textContent = button.disabled ? "" : left ? `${left} sans réponse : l’agent choisira, et te dira quoi.` : "";
    }
  }
  /** Remet ce qui était coché, écrit ou en route. */
  function sync() {
    for (const card of root.querySelectorAll("[data-q]")) {
      const id = card.dataset.q;
      for (const x of card.querySelectorAll("input")) x.checked = Boolean(picksOf(id).get(x.closest("[data-p]").dataset.p)?.has(x.value));
      for (const t of card.querySelectorAll("textarea")) {
        const was = draftOf(key(id, t.dataset.qt));
        if (t !== document.activeElement && t.value !== was) t.value = was;
        if (was && t.closest("details")) t.closest("details").open = true;
      }
      paint(card);
    }
  }
  const refresh = (id) => cardOf(id) && paint(cardOf(id));

  async function go(id, body, { it, keepalive = false }) {
    const g = going.get(id);
    clearTimeout(g?.timer);
    going.set(id, { ...g, step: "sending" }), refresh(id);
    try {
      await send(id, body, { it, text: asMessage(it.ask, body), keepalive });
      for (const part of [...it.ask.items.map((q) => q.id), "note"]) dropDraft(key(id, part));
      picks.delete(id), going.set(id, { step: "sent" });
    } catch (e) {
      const why = e.message.replace(/^Échec : /, "");
      e.gone ? going.delete(id) : going.set(id, { step: "error", why });
      if (e.gone || !cardOf(id)) toast(why, false, { ms: 8000 });
    }
    refresh(id);
  }
  /** Un clic : la réponse attend un instant, puis part. */
  function hold(id, body, says, pick) {
    const it = of(id), now = (keepalive = false) => go(id, body, { it, keepalive });
    going.set(id, { step: "held", says: says.length > 60 ? `${says.slice(0, 59)}…` : says, pick, now, timer: setTimeout(now, HOLD_MS) });
    refresh(id);
  }

  root.addEventListener("click", (e) => {
    const b = e.target.closest("[data-qa]"), id = b?.closest("[data-q]")?.dataset.q, it = id && of(id);
    if (!it || b.disabled) return;
    const what = b.dataset.qa, first = it.ask.items[0];
    if (what === "undo") return clearTimeout(going.get(id)?.timer), going.delete(id), refresh(id), cardOf(id)?.querySelector("[data-qa]")?.focus({ preventScroll: true });
    if (what === "go") return hold(id, { answers: [{ id: first.id, picks: [b.dataset.o] }] }, first.options.find((o) => o.id === b.dataset.o).label, b.dataset.o);
    if (what === "close") return close(id, b);
    if (what !== "send") return;
    const body = bodyOf(id);
    if (!body.answers.length && !body.note) return b.closest("[data-q]").querySelector("textarea")?.focus();
    quick(it.ask) ? hold(id, body, body.answers[0].other) : go(id, body, { it });
  });
  root.addEventListener("change", (e) => {
    const id = e.target.matches("input") && e.target.closest("[data-q]")?.dataset.q;
    if (!id) return;
    const part = e.target.closest("[data-p]");
    picksOf(id).set(part.dataset.p, new Set([...part.querySelectorAll("input:checked")].map((x) => x.value)));
    going.delete(id), refresh(id);
  });
  root.addEventListener("input", (e) => {
    const id = e.target.matches("[data-qt]") && e.target.closest("[data-q]")?.dataset.q;
    if (!id) return;
    keepDraft(key(id, e.target.dataset.qt), e.target.value);
    if (going.get(id)?.step === "error") going.delete(id);
    refresh(id);
  });
  root.addEventListener("keydown", (e) => {
    const t = e.target.matches("[data-qt]") && e.target;
    if (t && e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.preventDefault(), e.stopPropagation(), (t.closest("details") ?? t.closest("[data-q]")).querySelector("[data-qa=send]").click();
    if (t && e.key === "Escape") e.preventDefault(), e.stopPropagation(), t.blur();
  });
  return { sync };
}
