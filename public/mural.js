// Le tableau mural de l'espace de travail : objectifs, ce qui bloque, tickets en cours.
// Le même contenu sert à l'écran de la scène (canvas) et à la fenêtre où tout se clique.
import { face } from "./faces.js";
import { drawGlance } from "./glance.js";
import { closeOutside } from "./dismiss.js";
import { icon } from "./icons.js";
import { keepFocus } from "./keep-focus.js";
import { muralOf } from "./mural-data.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Dessine les trois colonnes sur l'écran de la scène ; de loin (board.far), trois gros chiffres. */
export function drawMural(board, m, ink) {
  const sig = JSON.stringify([m, ink.bg, Boolean(board.far)]);
  if (sig === board.sig) return;
  board.sig = sig;
  if (board.far) {
    const many = (n, one, more) => ({ n, label: n > 1 ? more : one });
    return drawGlance(board, { items: [{ ...many(m.doing.length, "en cours", "en cours"), tone: "time" }, { ...many(m.waits.length, "t’attend", "t’attendent"), tone: m.waits.length ? "warn" : "head" }, { ...many(m.goals.length, "objectif", "objectifs"), tone: "head" }] }, ink);
  }
  const x = board.canvas.getContext("2d"), { width: w, height: h } = board.canvas, u = h / 720;
  const font = (size, weight = 400) => (x.font = `${weight} ${size * u}px system-ui, sans-serif`);
  const fit = (s, max) => {
    let str = String(s ?? "");
    if (x.measureText(str).width <= max) return str;
    while (str.length > 1 && x.measureText(`${str}…`).width > max) str = str.slice(0, -1);
    return `${str.trimEnd()}…`;
  };
  x.fillStyle = ink.bg;
  x.fillRect(0, 0, w, h);
  x.textBaseline = "middle";
  const pad = 40 * u, gap = 44 * u, cw = (w - pad * 2 - gap * 2) / 3, top = 118 * u, row = 94 * u, MAX = 6;
  const cols = [
    ["Objectifs", m.goals, "Aucun projet en cours", (g, X, y) => {
      font(33, 600);
      x.fillStyle = ink.text;
      const n = `${g.done}/${g.total}`, nw = x.measureText(n).width;
      x.fillText(fit(g.title, cw - nw - 20 * u), X, y + 20 * u);
      x.textAlign = "right";
      x.fillStyle = ink.time;
      x.fillText(n, X + cw, y + 20 * u);
      x.textAlign = "left";
      x.fillStyle = ink.row;
      x.fillRect(X, y + 52 * u, cw, 12 * u);
      x.fillStyle = ink.time;
      x.fillRect(X, y + 52 * u, cw * g.part, 12 * u);
    }],
    ["Attend une réponse", m.waits, "Rien ne bloque", (i, X, y) => {
      font(33, 600);
      x.fillStyle = ink.time;
      x.fillText(fit(i.label, cw * 0.5), X, y + 20 * u);
      x.textAlign = "right";
      x.fillStyle = ink.text;
      x.fillText(i.ref ?? "", X + cw, y + 20 * u);
      x.textAlign = "left";
      font(28);
      x.fillStyle = ink.dim;
      x.fillText(fit(i.who, cw), X, y + 58 * u);
    }],
    ["En cours", m.doing, "Personne au travail", (d, X, y) => {
      font(33, 600);
      x.fillStyle = ink.text;
      x.fillText(fit(d.title, cw), X, y + 20 * u);
      font(28);
      x.fillStyle = ink.dim;
      x.fillText(fit(`${d.ref}, ${d.who}`, cw), X, y + 58 * u);
    }],
  ];
  cols.forEach(([title, list, none, draw], c) => {
    const X = pad + c * (cw + gap);
    font(42, 700);
    x.fillStyle = ink.head;
    x.fillText(title, X, 56 * u);
    if (list.length) {
      x.textAlign = "right";
      font(36);
      x.fillStyle = ink.dim;
      x.fillText(String(list.length), X + cw, 56 * u);
      x.textAlign = "left";
    }
    x.fillStyle = ink.row;
    x.fillRect(X, 88 * u, cw, 3 * u);
    if (!list.length) {
      font(32);
      x.fillStyle = ink.dim;
      x.fillText(none, X, top + 24 * u);
    }
    const more = list.length > MAX;
    list.slice(0, more ? MAX - 1 : MAX).forEach((it, i) => draw(it, X, top + i * row));
    if (more) {
      font(30);
      x.fillStyle = ink.dim;
      x.fillText(`et ${list.length - MAX + 1} autres`, X, top + (MAX - 1) * row + 24 * u);
    }
  });
  board.tex.needsUpdate = true;
}

/** La fenêtre du tableau : tout s'ouvre d'un clic. */
export function createMural({ getData, onIssue, onAgent, onProject, onTodo }) {
  const dlg = document.createElement("dialog");
  dlg.className = "mural-dlg";
  dlg.setAttribute("aria-label", "Tableau du bureau");
  document.body.appendChild(dlg);
  let sig = "";

  function render() {
    const data = getData(), m = muralOf(data), agents = new Map((data?.agents ?? []).map((a) => [a.id, a]));
    const next = JSON.stringify(m);
    if (next === sig && dlg.firstChild) return;
    sig = next;
    const col = (title, list, none, row) => `<section><h3>${title} <span class="count">${list.length || ""}</span></h3>${list.length ? `<ul>${list.map(row).join("")}</ul>` : `<p class="muted">${none}</p>`}</section>`;
    const who = (id) => (agents.has(id) ? face(agents.get(id)) : `<span class="td-ic">${icon("clipboard-list")}</span>`);
    keepFocus(dlg, () => (dlg.innerHTML = `<header><h2>Tableau du bureau</h2><button type="button" class="close" data-mu="close" aria-label="Fermer">${icon("x")}</button></header><div class="mural-cols">
      ${col("Objectifs", m.goals, "Aucun projet en cours dans Multica.", (g) => `<li><button type="button" data-mu="project" data-id="${esc(g.id)}"><span class="mu-t">${esc(g.title)}</span><span class="mu-n">${g.done} ticket${g.done > 1 ? "s" : ""} sur ${g.total}</span><i class="u-part"><i style="width:${Math.round(g.part * 100)}%"></i></i></button></li>`)}
      ${col("Attend une réponse", m.waits, "Rien ne bloque.", (i) => `<li><button type="button" class="mu-row" data-mu="todo" data-id="${esc(i.key)}">${who(i.agentId)}<span><span class="mu-t">${i.label}${i.ref ? ` · ${esc(i.ref)}` : ""}</span><span class="mu-n">${esc(i.who || "Aucun agent")}</span></span></button></li>`)}
      ${col("En cours", m.doing, "Personne n’est au travail.", (d) => `<li><button type="button" class="mu-row" data-mu="issue" data-id="${esc(d.id)}">${who(d.agentId)}<span><span class="mu-t">${esc(d.title)}</span><span class="mu-n">${esc(d.ref)}, ${esc(d.who)}</span></span></button></li>`)}</div>`), ".close");
  }
  closeOutside(dlg);
  dlg.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mu]");
    if (!b) return;
    dlg.close();
    const { mu, id } = b.dataset;
    if (mu === "project") onProject(id);
    if (mu === "todo") onTodo(id);
    if (mu === "issue") onIssue(id);
    if (mu === "agent") onAgent(id);
  });
  return {
    open() {
      render();
      if (!dlg.open) dlg.showModal();
    },
    refresh: () => dlg.open && render(),
  };
}
