// L'accueil sans 3D : l'écran d'ouverture d'un téléphone. Ce qui t'attend, qui travaille, ce qui vient de finir,
// et la recherche. Le bureau 3D n'est chargé que si on le demande.
import { api } from "./agent-panel.js";
import { face } from "./faces.js";
import { firstAgent, noAgent } from "./first-agent.js";
import { icon } from "./icons.js";
import { layout } from "./layouts.js";
import { dateAt, hourAt } from "./locale.js";
import { canSee, notReady, setupHtml } from "./readonly.js";
import { dropDraft, keepDraft } from "./drafts.js";
import { bindDraft } from "./sender.js";
import { KINDS, ago, saysOf, titleOf } from "./todo.js";
import { FAILED, activeWork, lastDone, workTitle } from "./work.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const some = (n, one, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

export function createHome(el, { getData, getAuth, login, onTodo, onRetry, onAgent, onIssue, onRun, onSearch, onOffice, onHistory, onAsk, onLayout, onPrepare, muslim, install }) {
  let shown = false, wait = { items: [], ready: false, error: "" };
  let day = null, dayError = "", readAt = 0, reading = false, sig = {};
  el.innerHTML = `<div class="hm"><header class="hm-hello"><h2></h2><p></p><div class="hm-layout"></div></header>
    <button type="button" class="hm-search" data-hm="search">${icon("search")}<span>Chercher un ticket, un agent…</span></button>
    <form class="hm-ask"><label for="hm-ask">Que veux-tu faire ?</label><div><textarea id="hm-ask" rows="1" maxlength="60000" placeholder="Écris ta demande avec tes mots…"></textarea><button type="submit" class="primary" disabled>${icon("send")}<span>Confier</span></button></div><div class="hm-ideas"></div></form><section class="hm-start" aria-label="Pour commencer" hidden></section>
    <section class="hm-todo" aria-label="À toi de jouer"></section><section class="hm-work" aria-label="Au travail"></section>
    <section class="hm-done" aria-label="Dernières activités"></section>
    <section class="hm-more"><button type="button" class="wide hm-3d" data-hm="office">${icon("box")}<span><b>Ouvrir le bureau en 3D</b><small>Plus lourd : mieux vaut être en Wi-Fi</small></span>${icon("chevron-right")}</button><div class="hm-install"></div></section></div>`;
  const $ = (s) => el.querySelector(s);
  const agentOf = (id) => getData()?.agents.find((a) => a.id === id);
  /** N'écrit que ce qui a changé : ni saut, ni bouton remplacé sous le doigt. */
  function put(sel, html) {
    if (sig[sel] === html) return;
    sig[sel] = html;
    $(sel).innerHTML = html;
  }

  const failed = (why, again) => `<p class="muted">Lecture impossible : ${esc(why)} <button type="button" class="link" data-hm="${again}">Réessayer</button></p>`;
  function drawTodo() {
    const n = getData()?.todo?.items.length ?? 0, title = (count) => `<h3>${icon("hand")} À toi de jouer${count ? `<span class="count-badge urgent">${count}</span>` : ""}</h3>`;
    const waits = n ? `${some(n, "point")} ${n > 1 ? "attendent" : "attend"} ta réponse.` : "Rien ne t’attend.";
    if (notReady(getAuth())) return put(".hm-todo", `${title(n)}<div class="muted">${setupHtml(`${waits} Ce bureau ne montre pas encore les tickets.`)}</div>`);
    if (!canSee(getAuth())) return put(".hm-todo", `${title(n)}<p class="muted">${waits}</p><button type="button" class="primary wide" data-hm="login">${icon("lock")} Se connecter</button>`);
    if (!wait.ready) return put(".hm-todo", `${title(n)}${wait.error ? failed(wait.error, "retry") : `<p class="muted">Chargement…</p>`}`);
    const [first, ...next] = wait.items;
    if (!first) return put(".hm-todo", `${title(0)}<p class="hm-calm">${icon("circle-check")}<span>Rien ne t’attend.</span></p>`);
    const a = agentOf(first.agentId), who = a?.name ?? first.from ?? "Un ticket";
    put(".hm-todo", `${title(wait.items.length)}
      <article class="hm-first ${first.kind}"><button type="button" class="hm-open" data-hm="todo" data-key="${esc(first.key)}">${a ? face(a) : `<span class="td-ic">${icon(KINDS[first.kind].icon)}</span>`}<span><small><b>${esc(who)}</b> ${esc(first.kind === "message" ? first.label ?? "t’a écrit" : saysOf(first.kind))}, ${ago(first.at)}</small><b class="hm-t">${esc(titleOf(first))}</b>${first.text ? `<span class="hm-text">${esc(first.text.replace(/[*_#`>]+/g, "").replace(/\s+/g, " ").slice(0, 220))}</span>` : ""}</span></button>
        ${first.issue && getAuth()?.auth ? `<button type="button" class="primary wide" data-hm="answer" data-key="${esc(first.key)}">${icon("corner-down-left")} Répondre</button>` : ""}</article>
      ${next.length ? `<ul class="hm-list">${next.slice(0, 2).map((i) => `<li><button type="button" class="hm-row" data-hm="todo" data-key="${esc(i.key)}">${agentOf(i.agentId) ? face(agentOf(i.agentId)) : `<span class="td-ic">${icon(KINDS[i.kind].icon)}</span>`}<span><b>${esc(titleOf(i))}</b><small>${esc([i.issue?.identifier, KINDS[i.kind].title.replace(/s( |$)/g, "$1").replace("Décision à prendre", "Décision")].filter(Boolean).join(" · "))}</small></span>${icon("chevron-right")}</button></li>`).join("")}</ul>` : ""}
      ${next.length > 2 ? `<button type="button" class="wide" data-hm="todo">Voir les ${wait.items.length} points</button>` : ""}`);
  }
  function drawWork() {
    const all = getData()?.agents ?? [], busy = all.filter((a) => a.state === "working");
    put(".hm-work", `<h3>${icon("activity")} Au travail<span class="hm-n">${busy.length} sur ${some(all.length, "agent")}</span></h3>${busy.length ? `<ul class="hm-list">${busy.slice(0, 8).map((a) => {
      const w = activeWork(a)[0];
      return `<li><button type="button" class="hm-row" data-hm="agent" data-id="${esc(a.id)}">${face(a, "working")}<span><b>${esc(a.name)}</b><small>${esc(w ? workTitle(w) : "Démarrage…")}</small></span>${icon("chevron-right")}</button></li>`;
    }).join("")}</ul>${busy.length > 8 ? `<p class="muted small">et ${some(busy.length - 8, "autre")}</p>` : ""}` : `<p class="muted">Tout le monde est au repos.</p>`}`);
  }
  function drawDone() {
    const runs = day ? lastDone(day.runs) : [];
    if (!canSee(getAuth())) return put(".hm-done", "");
    put(".hm-done", `<h3>${icon("history")} Dernières activités</h3>${runs.length ? `<ul class="hm-list">${runs.map((r) => {
      const a = agentOf(r.agent), it = day.issues?.[r.issue], bad = FAILED.has(r.status);
      return `<li><button type="button" class="hm-row" data-hm="${r.issue ? "issue" : "run"}" data-id="${esc(r.issue ?? r.id)}">${a ? face(a) : `<span class="td-ic">${icon("play")}</span>`}<span><b>${esc(it ? it.title : r.kind === "chat" ? "Discussion" : "Exécution")}</b><small class="${bad ? "bad" : ""}">${esc([it?.identifier, a?.name, `${bad ? "échec, " : ""}${ago(r.end)}`].filter(Boolean).join(" · "))}</small></span>${icon("chevron-right")}</button></li>`;
    }).join("")}</ul><button type="button" class="wide" data-hm="history">Tout l’historique</button>` : !day && dayError ? failed(dayError, "reread") : `<p class="muted">${day ? "Rien de terminé aujourd’hui." : "Chargement…"}</p>`}`);
  }
  function drawLayout() {
    const l = layout();
    put(".hm-layout", `<button type="button" data-hm="layout" data-tip="disposition" aria-haspopup="dialog">${icon(l.icon)}<span>${esc(l.label)}</span>${icon("chevron-down")}</button>${l.front ? `<button type="button" data-hm="prepare" data-tip="preparer">${icon("clipboard-list")}<span>Préparer mon Multica</span></button>` : ""}`);
    put(".hm-ideas", l.asks.map((t, k) => `<button type="button" data-hm="idea" data-n="${k}" data-tip="idee">${esc(t.trim().replace(/ :$/, ""))}</button>`).join(""));
  }
  function draw() {
    if (!shown) return;
    const hour = hourAt(), d = getData();
    put(".hm-hello h2", muslim() ? "Salam aleykoum" : hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour");
    put(".hm-hello p", dateAt(Date.now(), { weekday: "long", day: "numeric", month: "long" }).replace(/^./, (c) => c.toUpperCase()));
    drawLayout();
    if (!d) return put(".hm-todo", `<p class="muted">En attente du bureau…</p>`);
    // Sans agent, une demande n'aboutirait pas : la première étape prend sa place.
    const start = noAgent(d);
    $(".hm-ask").hidden = $(".hm-work").hidden = start, $(".hm-start").hidden = !start;
    put(".hm-start", start ? firstAgent(d) : "");
    drawTodo(), drawWork(), drawDone();
    put(".hm-install", install?.() ?? "");
  }
  /** Les exécutions du jour ; la veille complète une matinée encore vide. */
  async function read() {
    if (!shown || reading || document.hidden || !canSee(getAuth()) || Date.now() - readAt < 60_000) return;
    reading = true, readAt = Date.now();
    try {
      let got = await api("/api/day");
      if (lastDone(got.runs, 3).length < 3) {
        const before = await api(`/api/day?date=${new Date(Date.parse(`${got.date}T12:00:00Z`) - 864e5).toISOString().slice(0, 10)}`).catch(() => ({ runs: [], issues: {} }));
        got = { ...got, runs: [...before.runs, ...got.runs], issues: { ...before.issues, ...got.issues } };
      }
      day = got, dayError = "";
    } catch (e) {
      dayError = e.message;
    }
    reading = false;
    draw();
  }

  // La demande : gardée sur ce navigateur tant qu'elle n'est pas devenue un ticket.
  const form = $(".hm-ask"), field = form.querySelector("textarea"), go = form.querySelector("button");
  const fit = () => ((go.disabled = !field.value.trim()), (field.style.height = "auto"), (field.style.height = `${Math.min(field.scrollHeight + 2, 220)}px`));
  bindDraft(field, "accueil:demande");
  field.addEventListener("input", fit);
  field.addEventListener("keydown", (e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && (e.preventDefault(), form.requestSubmit()));
  /** Une demande prête se pose dans le champ, à compléter. Un texte déjà écrit n'est pas perdu : elle vient à la ligne. */
  function idea(text) {
    const was = field.value.trimEnd(), mine = layout().asks.some((t) => t.trim() === was.trim());
    field.value = was && !mine ? `${was}\n${text}` : text;
    keepDraft("accueil:demande", field.value);
    fit();
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = field.value.trim();
    if (text) onAsk(text, () => field.value.trim() === text && ((field.value = ""), dropDraft("accueil:demande"), fit()));
  });

  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-hm]");
    if (!b) return;
    const { hm, key, id } = b.dataset;
    if (hm === "search") return onSearch();
    if (hm === "login") return login();
    if (hm === "layout") return onLayout(b);
    if (hm === "prepare") return onPrepare();
    if (hm === "retry") return onRetry();
    if (hm === "reread") return (readAt = 0), (dayError = ""), draw(), void read();
    if (hm === "idea") return idea(layout().asks[b.dataset.n]);
    if (hm === "todo" || hm === "answer") return onTodo(key ?? null, { answer: hm === "answer" });
    if (hm === "agent") return onAgent(id);
    if (hm === "issue") return onIssue(id);
    if (hm === "run") {
      const r = day?.runs.find((x) => x.id === id);
      return r && onRun({ id: r.id, agentId: r.agent, kind: r.kind, status: r.status, createdAt: r.start });
    }
    if (hm === "office") return onOffice();
    if (hm === "history") return onHistory();
  });
  document.addEventListener("visibilitychange", () => !document.hidden && read());
  addEventListener("bureau:retour", () => dayError && ((readAt = 0), read()));
  addEventListener("multica:direct", (e) => e.detail?.type === "run" && (readAt = Math.min(readAt, Date.now() - 50_000)));
  setInterval(() => (draw(), read()), 60_000);

  return {
    show: () => ((shown = true), draw(), fit(), read()),
    hide: () => (shown = false),
    update: () => (draw(), read()),
    /** La liste d'« À toi de jouer », telle que son panneau la montre. */
    setTodo: (next) => ((wait = next), draw()),
    authChanged: () => ((readAt = 0), (day = null), (dayError = ""), draw(), read()),
    get shown() {
      return shown;
    },
  };
}
