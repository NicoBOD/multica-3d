// Le bureau est-il à jour ? Un bandeau discret quand Multica, ou le bureau lui-même, ne répond plus :
// depuis quand, pourquoi, et un bouton pour réessayer. Il s'en va tout seul au retour.
import { icon } from "./icons.js";
import { storage } from "./kept.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const SEEN = "painel-version-vue";

/** « depuis 2 min », « depuis 1 h 05 » ; vide sous une minute : on ne sait pas encore si c'est sérieux. */
export function since(iso, now = Date.now()) {
  const min = Math.floor((now - new Date(iso)) / 60_000);
  if (!iso || !Number.isFinite(min) || min < 1) return "";
  if (min < 60) return `depuis ${min} min`;
  return min < 48 * 60 ? `depuis ${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}` : `depuis ${Math.floor(min / 1440)} jours`;
}

/**
 * Ce que dit le bandeau : rien, ou { title, text, retry, note }. Le bureau injoignable passe avant Multica
 * muet (on n'en sait plus rien), puis la mise à jour du bureau (news) ; la version changée ne se dit qu'une fois, quand tout va bien.
 */
export function message({ lostAt = null, health = null, seen = null, news = false, expired = false }, now = Date.now()) {
  if (lostAt && now - lostAt >= 8000) return { title: `Le bureau ne répond plus${pad(since(lostAt, now))}`, text: "L’écran montre le dernier état connu. Vérifie que l’ordinateur du bureau est allumé et relié au réseau.", retry: true };
  if (expired) return { title: "Ta connexion a expiré", text: "Reconnecte-toi pour continuer. L’écran garde ce que tu faisais.", login: true };
  if (health && !health.ok) return { title: `Multica ne répond plus${pad(since(health.since, now))}`, text: `${health.error ?? ""}${health.since ? " L’écran montre le dernier état connu." : ""}`.trim(), retry: true };
  if (news) return { title: "Nouvelle version du bureau", text: "Recharge la page pour l’avoir. Si tu écris quelque chose, envoie-le d’abord.", note: true, reload: true };
  if (health?.warning && seen !== health.version) return { title: "Multica a changé de version", text: health.warning, note: true };
  return null;
}
/** Une ligne pour les réglages : la version de Multica, comment le bureau suit ce qui s'y passe, et sa propre version. */
export function status({ health = null, link = null, pollSeconds = 30, fastSeconds = null, release = null }) {
  const who = health?.version ? `Multica ${health.version}` : "Multica";
  const how = link?.state === "on" ? "suivi en direct" : `${fastSeconds ? `l’état des agents est relu toutes les ${fastSeconds} secondes, le reste ` : "relu "}toutes les ${pollSeconds} secondes`;
  const why = ["refused", "off"].includes(link?.state) && link.note ? ` En direct : non. ${link.note}` : link?.state === "waiting" ? " Le direct est coupé, nouvel essai bientôt." : "";
  return `${who}, ${how}.${why}${health?.warning ? ` ${health.warning}` : ""}${release ? ` Bureau en version ${release}.` : ""}`;
}
const pad = (s) => (s ? ` ${s}` : "");

export function createHealth(el, { retry, login = () => {}, store = storage }) {
  let lostAt = null, health = null, seen = null, news = false, expired = false, busy = false, html = "", sure = null;
  try {
    seen = store?.getItem(SEEN) ?? null;
  } catch {}
  el.classList.add("health");

  function draw() {
    const m = message({ lostAt, health, seen, news, expired });
    el.hidden = !m;
    if (!m) return void (html = "");
    const next = `${icon(m.note ? "circle-alert" : "cloud-off")}<div><b>${esc(m.title)}</b><p>${esc(m.text)}</p></div>${m.retry ? `<button type="button" data-h="retry"${busy ? " disabled" : ""}>${busy ? "Essai…" : "Réessayer"}</button>` : m.login ? `<button type="button" class="primary" data-h="login">Se reconnecter</button>` : m.reload ? `<button type="button" data-h="later">Plus tard</button> <button type="button" class="primary" data-h="reload">Recharger</button>` : `<button type="button" data-h="seen">Compris</button>`}`;
    if (next === html) return;
    const focused = el.contains(document.activeElement);
    el.classList.toggle("note", Boolean(m.note));
    el.innerHTML = html = next;
    if (focused) el.querySelector("button")?.focus({ preventScroll: true });
  }
  el.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-h]")?.dataset.h;
    if (act === "reload") return location.reload();
    if (act === "login") return login();
    if (act === "later") (news = false), draw();
    if (act === "seen") {
      seen = health.version;
      try {
        store?.setItem(SEEN, seen);
      } catch {}
      draw();
    }
    if (act !== "retry" || busy) return;
    busy = true, draw();
    await Promise.all([retry(), new Promise((r) => setTimeout(r, 600))]).catch(() => {}); // assez long pour voir que le bouton a servi
    busy = false, draw();
  });
  setInterval(draw, 10_000); // « depuis 2 min » avance tout seul

  return {
    /** État de la liaison avec Multica, reçu avec chaque lecture. */
    update(h) {
      if (h) health = h;
      lostAt = null, clearTimeout(sure), (sure = null);
      draw();
    },
    /** La session est finie, ou vient de se rouvrir. Rend vrai si cela change quelque chose. */
    expired(on) {
      if (on === expired) return false;
      expired = on;
      draw();
      return true;
    },
    /** Le bureau sert une autre version que celle de cette page. */
    news() {
      news = true;
      draw();
    },
    /** Le bureau lui-même ne répond pas. Un simple redémarrage (quelques secondes) ne se dit pas. */
    lost() {
      lostAt ??= Date.now();
      sure ??= setTimeout(draw, 8100);
      draw();
    },
    get lostAt() {
      return lostAt;
    },
  };
}
