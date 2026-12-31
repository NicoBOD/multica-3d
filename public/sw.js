// Service worker : l'application s'ouvre même sans réseau, et reçoit les notifications.
//
// Prudent exprès : le réseau passe toujours en premier, la copie ne sert que s'il ne répond pas. Une nouvelle
// version du bureau est donc prise dès qu'il est joignable. Seul un fichier dont l'adresse porte l'empreinte
// (/v-1a2b3c4d5e/app.js) vient de la copie d'abord : il ne change jamais. Rien de ce que dit /api n'est gardé, ni la page
// de connexion, ni les modèles 3D. PHONE_APP=0 sur le serveur le remplace par une version qui s'efface.
const CACHE = "bureau-coquille-1";
const LATE = 8000; // réseau très lent : au-delà, la copie si elle existe

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith("bureau-") && k !== CACHE).map((k) => caches.delete(k))))));

/** Ce que l'on ne touche pas : tout ce qui n'est pas un fichier de l'application. */
function ours(req) {
  const u = new URL(req.url);
  return req.method === "GET" && u.origin === location.origin && !req.headers.has("range") && !/^\/(api|models)\//.test(u.pathname) && u.pathname !== "/sw.js";
}
const PINNED = /^\/v-[0-9a-f]{10}\//;
const keyOf = (req) => (req.mode === "navigate" ? "/" : new URL(req.url).pathname);

async function keep(req, res) {
  if (!res.ok || res.type !== "basic" || res.redirected) return;
  const html = (res.headers.get("content-type") ?? "").includes("text/html");
  if (req.mode === "navigate" ? !html : html) return;
  // Ancienne page, bureau déjà mis à jour : l'adresse est celle de l'ancienne version, pas le contenu. Gardé, il reviendrait au prochain retour en arrière.
  if (PINNED.test(keyOf(req)) && !/immutable/.test(res.headers.get("cache-control") ?? "")) return;
  // La page de connexion se sert à la même adresse que le bureau : on ne garde que le bureau.
  const text = html ? await res.clone().text() : "";
  if (html && !/src="[^"]*\/app\.js"/.test(text)) return;
  const cache = await caches.open(CACHE);
  const bare = html && /src="\/app\.js"/.test((await (await cache.match("/"))?.text()) ?? "");
  await cache.put(keyOf(req), res);
  // Une nouvelle page : les fichiers de l'ancienne version ne serviront plus, ni ceux d'avant les empreintes.
  if (html) for (const old of await cache.keys()) {
    const path = new URL(old.url).pathname;
    if (PINNED.test(path) ? !text.includes(path.split("/")[1]) : bare && /\.(js|css)$/.test(path)) await cache.delete(old);
  }
}
async function answer(e) {
  const req = e.request, copy = () => caches.open(CACHE).then((c) => c.match(keyOf(req)));
  if (PINNED.test(new URL(req.url).pathname)) {
    const kept = await copy();
    if (kept) return kept;
  }
  const net = fetch(req).then((res) => (e.waitUntil(keep(req, res.clone()).catch(() => {})), res));
  net.catch(() => {});
  try {
    const slow = new Promise((ok) => setTimeout(ok, LATE)).then(copy).then((c) => c ?? net);
    const res = await Promise.race([net, slow]);
    // Le relais (Caddy, Tailscale) répond, mais pas le bureau : la copie vaut mieux qu'une page d'erreur.
    return res.status >= 502 && res.status <= 504 ? ((await copy()) ?? res) : res;
  } catch (err) {
    const c = await copy();
    if (c) return c;
    throw err;
  }
}
self.addEventListener("fetch", (e) => {
  if (ours(e.request)) e.respondWith(answer(e));
});

// ---------- notifications ----------
self.addEventListener("push", (e) => {
  let m = {};
  try {
    m = e.data.json();
  } catch {}
  const url = typeof m.url === "string" && m.url.startsWith("/") && !m.url.startsWith("//") ? m.url : "/#t=1";
  e.waitUntil(self.registration.showNotification(m.title || "Un agent attend ta réponse", { body: m.body || "Ouvre le bureau pour répondre.", tag: m.tag || "attente", renotify: true, icon: "/brand/icon-192.png", badge: "/brand/badge-96.png", lang: "fr", data: { url } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url ?? "/", location.origin);
  e.waitUntil((async () => {
    const open = (await clients.matchAll({ type: "window", includeUncontrolled: true })).find((c) => new URL(c.url).origin === location.origin);
    if (!open) return clients.openWindow(url.href);
    await open.focus().catch(() => {});
    open.postMessage({ open: url.hash });
  })());
});
// Le navigateur a changé l'adresse de l'abonnement : on la redonne au bureau, qui garde le même réglage.
const MOVED = "/abonnement-deplace"; // l'ancienne adresse, si le bureau n'a pas pu la remplacer : la page le fera (phone.js)
async function moved({ oldSubscription: old, newSubscription: given }) {
  const push = self.registration.pushManager, headers = { "content-type": "application/json", "x-painel": "1" };
  let res = null;
  try {
    // Le navigateur ne donne pas toujours l'ancien abonnement, ni le nouveau.
    const sub = given ?? (old ? await push.subscribe(old.options) : ((await push.getSubscription()) ?? (await push.subscribe({ userVisibleOnly: true, applicationServerKey: (await (await fetch("/api/push")).json()).key }))));
    res = await fetch("/api/push", { method: "POST", headers, body: JSON.stringify({ act: "move", endpoint: old?.endpoint ?? "", sub: sub.toJSON() }) });
  } catch {}
  if (res?.ok || res?.status === 409) return; // 409 : appareil coupé entre-temps, il le reste
  // Session finie, ou bureau injoignable : sans un geste, cet appareil ne serait plus prévenu.
  await (await caches.open(CACHE)).put(MOVED, new Response(old?.endpoint ?? ""));
  await self.registration.showNotification("Tes notifications risquent de s’arrêter", { body: "Ouvre le bureau, puis vérifie « Prévenir cet appareil » dans les réglages.", tag: "abonnement", icon: "/brand/icon-192.png", badge: "/brand/badge-96.png", lang: "fr", data: { url: "/" } });
}
self.addEventListener("pushsubscriptionchange", (e) => e.waitUntil(moved(e)));
