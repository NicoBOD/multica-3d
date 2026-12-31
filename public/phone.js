// Le bureau comme une application : service worker, icône sur l'écran d'accueil, notifications de l'appareil.
import { api } from "./agent-panel.js";
import { guideLink } from "./guide.js";
import { icon } from "./icons.js";
import { keep, kept } from "./kept.js";
import { lockedNote } from "./readonly.js";
import { subscribeDevice } from "./subscribe.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const NEEDS_HTTPS = `Il faut une adresse HTTPS. ${guideLink("telephone")}`;

const APP = "painel-appli", HIDE = "painel-installer", MOVED = "/abonnement-deplace";
const secure = window.isSecureContext && "serviceWorker" in navigator;
const touch = matchMedia("(pointer: coarse)").matches;
export const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/** Clé publique en base64url → octets, comme l'attend le navigateur. */
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function idOf(endpoint) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint)));
  return btoa(String.fromCharCode(...h)).replace(/\+/g, "-").replace(/\//g, "_").slice(0, 22);
}

/**
 * Le geste « retour » d'Android ferme ce qui est ouvert et n'est pas dans l'adresse (une discussion, un menu…), puis
 * revient à l'accueil, au lieu de quitter l'application. Le reste est l'affaire de l'historique (voir address.js).
 * back() fait un pas en arrière ; depth() dit s'il y a de quoi reculer. Sans CloseWatcher (iPhone…), rien ne change.
 */
export function createBack({ depth, back, watch }) {
  if (!touch || !("CloseWatcher" in window)) return;
  let watcher = null, soon = null, key = -1e4; // soon : un même geste ne recule que d'un pas
  addEventListener("keydown", (e) => e.key === "Escape" && (key = performance.now()), true); // au clavier, Échap a déjà ses propres effets
  const sync = () => {
    if (soon) return;
    if (!depth()) return watcher?.destroy(), void (watcher = null);
    if (watcher) return;
    watcher = new CloseWatcher();
    watcher.onclose = () => ((watcher = null), (soon = setTimeout(() => ((soon = null), sync()), 60)), performance.now() - key > 200 && back());
  };
  const seen = new MutationObserver(sync);
  for (const el of watch) seen.observe(el, { attributes: true, attributeFilter: ["hidden", "open", "data-view"] });
  sync();
  return { sync };
}

/**
 * appRow : « Application sur cet appareil » ; pushRow : « Prévenir cet appareil » ; detailRow : avec le nom et le ticket.
 * Chaque ligne = { row, input, note }.
 */
export function createPhone({ app, push, detail, getAuth, toast, onOpen, onChange = () => {} }) {
  let server = null, prompt = null, busy = false;

  // ---------- application ----------
  // D'office sur un téléphone ou une fois installée ; ailleurs, seulement si on le demande.
  const wanted = () => (kept(APP) ? kept(APP) === "oui" : touch || installed());
  const worker = () => (secure ? navigator.serviceWorker.getRegistration("/") : Promise.resolve(null));
  async function register() {
    if (!secure) return null;
    await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
    return navigator.serviceWorker.ready;
  }
  async function remove() {
    for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();
    for (const k of await caches.keys()) if (k.startsWith("bureau-")) await caches.delete(k);
  }
  async function start() {
    if (!secure) return;
    navigator.serviceWorker.addEventListener("message", (e) => typeof e.data?.open === "string" && onOpen(e.data.open));
    try {
      // Après la première image : l'installation ne prend rien à l'ouverture.
      if (wanted()) await register();
      else if (await worker()) await remove();
    } catch (e) {
      console.warn(`application : ${e.message}`);
    }
  }

  // ---------- notifications ----------
  const able = secure && "PushManager" in window && "Notification" in window;
  const current = async () => (able ? ((await (await worker())?.pushManager.getSubscription()) ?? null) : null);

  /** Le service worker n'a pas pu donner la nouvelle adresse de l'abonnement (session finie, voir sw.js) : la page s'en charge. Vrai si c'est réglé. */
  async function moved(sub) {
    const left = await (await caches.match(MOVED))?.text();
    if (left === undefined) return true;
    try {
      server = await api("/api/push", { act: "move", endpoint: left, sub: sub.toJSON() });
    } catch (e) {
      if (e.status !== 409) return false; // on réessaiera
    }
    for (const k of await caches.keys()) await (await caches.open(k)).delete(MOVED);
    return true;
  }
  async function sync() {
    if (getAuth()?.auth) {
      const sub = await current().catch(() => null);
      server = await api(`/api/push${sub ? `?id=${await idOf(sub.endpoint)}` : ""}`).catch(() => server);
      // Le bureau a oublié cet appareil (coupé d'ailleurs, clé changée) : le navigateur aussi.
      if (sub && server?.available && !server.on && (await moved(sub).catch(() => true)) && !server.on) await sub.unsubscribe().catch(() => {}), (server = { ...server, on: false });
    } else server = null;
    show();
  }
  function show() {
    app.input.checked = secure && wanted();
    app.input.disabled = !secure;
    app.note.innerHTML = secure ? (ios || touch ? "S’ouvre sans réseau ; sert aux notifications" : "S’ouvre dans sa fenêtre, même sans réseau") : NEEDS_HTTPS;
    const why = !getAuth()?.auth ? `${lockedNote(getAuth())}${getAuth()?.enabled ? "" : `. ${guideLink("actions")}`}`
      : !secure ? NEEDS_HTTPS
      : !able ? (ios && !installed() ? "Ajoute d’abord le bureau à l’écran d’accueil" : "Ce navigateur ne sait pas le faire")
      : server && !server.available ? esc(server.reason)
      : Notification.permission === "denied" ? "Bloquées par le navigateur : autorise-les dans ses réglages" : "";
    const others = (server?.count ?? 0) - (server?.on ? 1 : 0);
    push.input.checked = Boolean(server?.on);
    push.input.disabled = busy || (Boolean(why) && !server?.on) || !server;
    push.note.innerHTML = why || `Même page fermée, par le service de ton navigateur${others > 0 ? `. ${others} autre${others > 1 ? "s" : ""} appareil${others > 1 ? "s" : ""}` : ""}`;
    detail.row.hidden = !server?.on;
    detail.input.checked = Boolean(server?.detail);
    onChange(Boolean(server?.on));
  }
  async function turnOn(withDetail) {
    // La demande du navigateur vient en premier : elle doit suivre le geste.
    if ((await Notification.requestPermission()) !== "granted") throw new Error("le navigateur a refusé");
    const reg = await register(), { key } = await api("/api/push", { act: "key" }), want = bytes(key);
    keep(APP, "oui");
    server = await subscribeDevice(reg.pushManager, want, (sub) => api("/api/push", { act: "on", sub: sub.toJSON(), detail: withDetail }));
    if (server.sent !== false) return "Cet appareil sera prévenu quand un agent t’attend.";
    if (!server.on) throw new Error("le service de notification de ce navigateur a refusé l’appareil. Ferme le navigateur, rouvre-le, puis réessaie");
    return "Activé, mais le premier message n’est pas parti : le bureau a-t-il accès à Internet ?";
  }
  async function turnOff() {
    const sub = await current();
    if (sub) server = await api("/api/push", { act: "off", endpoint: sub.endpoint }), await sub.unsubscribe();
    return "Cet appareil ne sera plus prévenu.";
  }
  const change = (work) => async (e) => {
    if (busy) return;
    busy = true;
    try {
      const said = await work(e.target.checked);
      if (said) toast(said);
    } catch (err) {
      toast(`Réglage impossible : ${err.message}`, false);
    }
    busy = false;
    await sync();
  };
  push.input.addEventListener("change", change((on) => (on ? turnOn(false) : turnOff())));
  detail.input.addEventListener("change", change(async (on) => (await turnOn(on), on ? "Les notifications diront qui t’attend et sur quel ticket, même écran verrouillé." : "Les notifications ne donnent plus aucun détail.")));
  app.input.addEventListener("change", change(async (on) => {
    keep(APP, on ? "oui" : "non");
    if (on) return void (await register());
    if (server?.on) await turnOff();
    await remove();
    return "La copie gardée sur cet appareil est effacée.";
  }));

  // ---------- icône sur l'écran d'accueil ----------
  addEventListener("beforeinstallprompt", (e) => (e.preventDefault(), (prompt = e), onChange()));
  addEventListener("appinstalled", () => ((prompt = null), onChange()));
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-install]");
    if (!b) return;
    if (b.dataset.install === "non") return keep(HIDE, "non"), onChange();
    const p = prompt;
    prompt = null;
    await p?.prompt();
    onChange();
  });
  /** Carte de l'accueil : comment poser l'icône. Vide si c'est fait, impossible, ou refusé. */
  function installCard() {
    if (installed() || !secure || kept(HIDE) === "non" || !(prompt || ios)) return "";
    return `<div class="hm-card">${icon("download")}<span><b>Une icône sur ton écran d’accueil</b><small>${prompt ? "Le bureau s’ouvre alors comme une application." : "Dans Safari, touche « Partager », puis « Sur l’écran d’accueil ». C’est aussi ce qui permet les notifications."}</small></span></div>
      <div class="hm-duo">${prompt ? `<button type="button" class="primary" data-install="oui">Installer</button>` : ""}<button type="button" data-install="non">${prompt ? "Pas maintenant" : "Compris"}</button></div>`;
  }
  return { start, sync, installCard, badge: (n) => (n ? navigator.setAppBadge?.(n) : navigator.clearAppBadge?.())?.catch?.(() => {}) };
}
