// L'abonnement de cet appareil aux notifications, sans rien de la page : facile à essayer.

const sameKey = (a, b) => a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);

/**
 * pushManager = celui du navigateur ; want = clé publique du bureau ; on(abonnement) le donne au bureau et rend
 * sa réponse. Le service de notification refuse parfois un abonnement, ancien ou tout neuf : le bureau l'oublie,
 * et l'on en demande alors un autre, une seule fois.
 */
export async function subscribeDevice(pushManager, want, on) {
  const fresh = () => pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: want });
  let sub = await pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, want)) await sub.unsubscribe(), (sub = null);
  sub ??= await fresh();
  const said = await on(sub);
  if (said.sent !== false || said.on) return said; // parti, ou seulement retardé : l'abonnement est gardé
  await sub.unsubscribe();
  return on(await fresh());
}
