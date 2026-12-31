// Consommation : ce que chaque agent a lu et écrit (jetons), et l'équivalent au tarif public.
// Les nombres viennent de /api/usage. Un montant est toujours une estimation, jamais une facture.
import { api } from "./agent-panel.js";
import { closeOutside } from "./dismiss.js";
import { face } from "./faces.js";
import { icon } from "./icons.js";
import { keepFocus } from "./keep-focus.js";
import { LOCALE, clockAt } from "./locale.js";
import { canSee } from "./readonly.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const num = (n, digits = 0) => n.toLocaleString(LOCALE, { maximumFractionDigits: digits });

/** 5559000 → « 5,6 M ». */
export function short(n) {
  if (n < 1000) return num(n);
  if (n < 1e6) return `${num(n / 1000, n < 10_000 ? 1 : 0)} k`;
  if (n < 1e9) return `${num(n / 1e6, n < 1e7 ? 1 : 0)} M`;
  return `${num(n / 1e9, 1)} Md`;
}
/** Un montant estimé : jamais plus précis qu'il ne l'est vraiment. */
export function money(v) {
  if (v < 0.01) return "moins de 0,01 $";
  if (v < 10) return `${v.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
  return `${num(v)} $`;
}
/** Équivalent au tarif public d'un total, ou null quand aucun modèle n'a de tarif connu. */
export const costOf = (t) => (t?.priced ? money(t.cost) : null);

export function createUsage({ getData, getAuth, login, onAgent, onChange, say = () => {} }) {
  const dlg = document.createElement("dialog");
  dlg.className = "u-dlg";
  dlg.setAttribute("aria-label", "Consommation des agents");
  document.body.appendChild(dlg);
  let data = null, error = "", at = 0, timer = null, sort = "month";

  async function load(force = false) {
    if (!canSee(getAuth()) || (!force && Date.now() - at < 5 * 60_000)) return;
    at = Date.now();
    const first = !data;
    try {
      data = await api("/api/usage");
      error = "";
    } catch (e) {
      error = e.message;
    }
    clearTimeout(timer);
    // Première lecture du mois : elle dure quelques minutes, on suit son avancée.
    if (data?.reading) timer = setTimeout(() => load(true), 12_000);
    if (dlg.open) render(), first && data && say("Lecture terminée.");
    onChange();
  }

  const monthName = () => new Date(`${data.month}-15T12:00:00Z`).toLocaleDateString(LOCALE, { month: "long", timeZone: "UTC" });
  const plural = (n, one, many = `${one}s`) => `${num(n)} ${n > 1 ? many : one}`;

  /** Une barre par jour du mois, jusqu'à aujourd'hui. */
  function chart() {
    const last = Number(data.today.slice(8)), days = Array.from({ length: last }, (_, i) => {
      const d = `${data.month}-${String(i + 1).padStart(2, "0")}`;
      return { d, n: i + 1, t: data.days[d] };
    });
    const max = Math.max(1, ...days.map((x) => x.t?.tokens ?? 0));
    const some = days.some((x) => x.t?.tokens);
    const top = days.reduce((m, x) => ((x.t?.tokens ?? 0) > (m.t?.tokens ?? 0) ? x : m), days[0]);
    return `<figure class="u-chart"><figcaption>Jetons par jour <span class="muted">${some ? `maximum : ${short(max)} le ${top.n}` : "aucun jeton mesuré ce mois-ci"}</span></figcaption>
      <div class="u-bars">${days.map((x) => {
        const tip = `${new Date(`${x.d}T12:00:00Z`).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })} : ${x.t ? `${short(x.t.tokens)} jetons, ${plural(x.t.runs, "exécution")}${costOf(x.t) ? `, environ ${costOf(x.t)}` : ""}` : "rien de mesuré"}`;
        return `<button type="button" data-tip="${esc(tip)}" aria-label="${esc(tip)}"><i style="height:${x.t ? Math.max(2, (x.t.tokens / max) * 100) : 0}%"></i><span>${x.n === 1 || x.n === last || (x.n % 5 === 0 && last - x.n > 1) ? x.n : ""}</span></button>`;
      }).join("")}</div><div class="u-day"><button type="button" class="icon-btn" data-u="step" data-n="-1" aria-label="Jour précédent" title="Jour précédent">${icon("chevron-left")}</button><p class="u-tip" aria-live="polite">Choisis un jour pour voir le détail.</p><button type="button" class="icon-btn" data-u="step" data-n="1" aria-label="Jour suivant" title="Jour suivant">${icon("chevron-right")}</button></div></figure>`;
  }

  /** Les nombres arrivent après l'ouverture : le bouton utilisé garde la main. */
  const render = () => keepFocus(dlg, draw, ".close");
  function draw() {
    const head = `<header><h2>Consommation${data ? ` : ${monthName()}` : ""}</h2><button type="button" class="close" data-u="close" aria-label="Fermer">${icon("x")}</button></header>`;
    if (!data) {
      dlg.innerHTML = `${head}<p class="${error ? "error" : "muted"}" role="${error ? "alert" : "status"}">${error ? esc(error) : "Lecture en cours…"}</p>`;
      return;
    }
    const { all } = data, m = all.month, agents = new Map((getData()?.agents ?? []).map((a) => [a.id, a]));
    const rows = Object.entries(data.agents).filter(([, t]) => t.month.runs).sort((a, b) => b[1][sort].tokens - a[1][sort].tokens || b[1].month.tokens - a[1].month.tokens);
    const most = Math.max(1, ...rows.map(([, t]) => t[sort].tokens));
    const unknown = Object.entries(data.models).filter(([, t]) => !t.priced && t.tokens);
    const notes = [
      m.unmetered ? `${plural(m.unmetered, "exécution")} sans mesure, non comptée${m.unmetered > 1 ? "s" : ""}.` : "",
      unknown.length ? `Tarif inconnu, absent du montant : ${unknown.map(([k, t]) => `${esc(k)} (${short(t.tokens)})`).join(", ")}.` : "",
      "Les discussions et les tâches planifiées sans ticket comptent aussi. Multica n’en donne que les plus récentes : le début du mois peut manquer.",
    ].filter(Boolean);
    dlg.innerHTML = `${head}
      <p class="u-lead"><b>${short(m.tokens)} jetons</b> pour ${plural(m.runs, "exécution")}${costOf(m) ? `, soit environ <b>${costOf(m)}</b> au tarif public` : ""}.${all.day.runs ? ` Aujourd’hui : ${short(all.day.tokens)} jetons${costOf(all.day) ? `, environ ${costOf(all.day)}` : ""}.` : ""}</p>
      <p class="muted small">C’est une estimation, pas une facture : avec un abonnement, tu ne paies pas ce montant.</p>
      ${data.reading ? `<p class="u-reading">${icon("hourglass")} Lecture du mois en cours, encore ${plural(data.left, "ticket")} à lire. Les nombres vont augmenter.</p>` : ""}
      ${m.runs ? chart() : `<p class="empty">Aucune exécution mesurée ce mois-ci.</p>`}
      ${rows.length ? `<div class="u-table"><table><thead><tr><th>Agent</th><th class="num"><button type="button" data-u="sort" data-k="day" aria-pressed="${sort === "day"}">Aujourd’hui</button></th><th class="num"><button type="button" data-u="sort" data-k="month" aria-pressed="${sort === "month"}">Ce mois-ci</button></th><th class="num">Tarif public</th></tr></thead><tbody>${rows.map(([id, t]) => {
        const a = agents.get(id);
        return `<tr><td>${a ? `<button type="button" class="u-who" data-u="agent" data-id="${id}">${face(a)}<span>${esc(a.name)}</span></button>` : `<span class="u-who">Agent archivé</span>`}<i class="u-part"><i style="width:${(t[sort].tokens / most) * 100}%"></i></i></td>
          <td class="num">${t.day.tokens ? short(t.day.tokens) : "0"}</td><td class="num">${short(t.month.tokens)}</td><td class="num">${costOf(t.month) ?? "inconnu"}</td></tr>`;
      }).join("")}</tbody></table></div>
      <h3>Par modèle</h3><ul class="u-models">${Object.entries(data.models).sort((a, b) => b[1].tokens - a[1].tokens).map(([k, t]) => `<li><span>${esc(k)}</span><span class="num">${short(t.tokens)}</span><span class="num">${costOf(t) ?? "tarif inconnu"}</span></li>`).join("")}</ul>` : ""}
      <ul class="u-notes">${notes.map((n) => `<li>${n}</li>`).join("")}</ul>
      ${data.readAt ? `<p class="muted small">Lu à ${clockAt(data.readAt)}, puis toutes les 10 minutes.</p>` : ""}`;
  }

  const days = () => [...dlg.querySelectorAll(".u-bars button")];
  const tell = (e) => show(e.target.closest?.("[data-tip]"));
  function show(b) {
    const tip = dlg.querySelector(".u-tip");
    if (!b || !tip) return;
    tip.textContent = b.dataset.tip;
    for (const x of days()) x.classList.toggle("on", x === b);
  }
  /** Le jour d'avant ou d'après : une barre fine se vise mal au doigt. On part du dernier jour. */
  function step(n) {
    const all = days(), i = all.findIndex((x) => x.classList.contains("on"));
    show(all[i < 0 ? all.length - 1 : Math.max(0, Math.min(all.length - 1, i + n))]);
  }
  dlg.addEventListener("pointerover", tell);
  dlg.addEventListener("focusin", tell);
  closeOutside(dlg);
  dlg.addEventListener("click", (e) => {
    const b = e.target.closest("[data-u]");
    if (!b) return;
    if (b.dataset.u === "close") dlg.close();
    if (b.dataset.u === "step") step(Number(b.dataset.n));
    if (b.dataset.u === "sort") (sort = b.dataset.k), render();
    if (b.dataset.u === "agent") dlg.close(), onAgent(b.dataset.id);
  });

  return {
    load,
    open() {
      if (!canSee(getAuth())) return login();
      render();
      dlg.showModal();
      load(true);
    },
    /** La ligne de la fiche d'un agent. */
    line(id) {
      const t = data?.agents[id];
      if (!canSee(getAuth()) || !data) return "";
      if (!t?.month.runs) return data.reading ? "" : `<button type="button" class="u-line" data-act="usage">${icon("chart-column")}<span>Rien de mesuré ce mois-ci</span></button>`;
      return `<button type="button" class="u-line" data-act="usage" title="Voir la consommation de tous les agents">${icon("chart-column")}<span>${t.day.tokens ? `<b>${short(t.day.tokens)}</b> jetons aujourd’hui, ` : ""}<b>${short(t.month.tokens)}</b>${t.day.tokens ? "" : " jetons"} ce mois-ci${costOf(t.month) ? `<small>Environ ${costOf(t.month)} au tarif public</small>` : ""}</span></button>`;
    },
    of: (id) => data?.agents[id] ?? null,
    get ready() {
      return Boolean(data);
    },
  };
}
