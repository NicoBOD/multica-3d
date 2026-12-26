// Le bureau sur un téléphone : manifeste (icône sur l'écran d'accueil) et service worker (voir public/sw.js).
// PHONE_APP=0 coupe tout, y compris sur les appareils qui l'ont déjà installé.

export const PHONE_APP = !["0", "non", "false"].includes(String(process.env.PHONE_APP ?? "").trim().toLowerCase());

/** Remplace le service worker : il efface ses copies, se retire, et ne revient pas. */
export const GOODBYE = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith("bureau-")).map((k) => caches.delete(k)))).then(() => self.registration.unregister())));
`;

/** Manifeste au nom de l'installation. Avec un logo à soi (BRAND_LOGO), nos icônes toutes faites ne vont plus. */
export function manifest(text, { name = "", logo = "" } = {}) {
  const m = JSON.parse(text);
  if (name) (m.name = m.name.replace("Multica 3D", () => name)), (m.short_name = name);
  if (logo) m.icons = [{ src: logo, sizes: "any", purpose: "any" }];
  return JSON.stringify(m);
}
