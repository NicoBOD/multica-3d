// Vie du bureau : les agents se saluent quand ils se croisent, et bavardent autour du thé.
// Ce qu'ils disent sur le travail vient des vraies données ; le reste n'est que politesse.

import { keep, kept } from "./kept.js";

const KEY = "painel-discussions";
export const chatterOn = () => kept(KEY) !== "non";
export const setChatter = (on) => keep(KEY, on ? "oui" : "non");

const first = (n) => String(n ?? "").split(/[\s—–-]+/)[0];
const many = (n, one) => `${n} ${one}${n > 1 ? "s" : ""}`;

/** Salut échangé en se croisant : [ce que dit l'un, ce que répond l'autre]. hour = heure du bureau. */
export function hello(muslim, a, b, hour = 10) {
  if (muslim) return [`Salam aleykoum, ${first(b)} !`, "Wa aleykoum salam !"];
  const hi = hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour";
  return [`${hi}, ${first(b)} !`, `${hi}, ${first(a)} !`];
}

/** Ce qu'un agent te dit quand tu passes près de lui, à pied. */
export const helloYou = (muslim, name, hour = 10) => `${muslim ? "Salam aleykoum" : hour >= 18 || hour < 5 ? "Bonsoir" : "Bonjour"}${name ? `, ${name}` : ""} !`;

/**
 * Tout ce que a et b peuvent se dire en ce moment, en suites de répliques (a parle en premier).
 * agents = tous les agents ; sky = temps qu'il fait ; next = { label, minutes } prochaine prière.
 */
export function talks({ a, b, agents = [], meetings = [], muslim = false, tea = true, sky = null, next = null }) {
  const out = [], ok = a.today?.ok ?? 0, failed = a.today?.failed ?? 0;
  if (ok) out.push([`J’ai terminé ${many(ok, "exécution")} aujourd’hui.`, muslim ? "Macha Allah !" : "Beau travail !", "Et toi ?", b.today?.ok ? `${many(b.today.ok, "exécution")} pour moi.` : "Rien de terminé pour l’instant."]);
  if (failed) out.push([`J’ai eu ${many(failed, "échec")} aujourd’hui.`, muslim ? "Ça ira mieux au prochain essai, in cha Allah." : "Ça ira mieux au prochain essai."]);
  const busy = agents.find((x) => x.id !== a.id && x.id !== b.id && x.work?.some((w) => !w.queued && w.issue));
  if (busy) out.push([`${busy.name} travaille sur quoi ?`, `Sur ${busy.work.find((w) => !w.queued && w.issue).issue.identifier}.`]);
  const stuck = agents.find((x) => x.state === "blocked");
  if (stuck) out.push([`${stuck.name} attend toujours ?`, "Oui, il lui faut une réponse."]);
  if (meetings.length) out.push([`La réunion ${meetings[0].identifier} est finie ?`, "Non, elle est encore ouverte."]);
  if (muslim && next && next.minutes > 0 && next.minutes <= 90) out.push([`${next.label}, c’est bientôt ?`, `Dans ${next.minutes < 2 ? "une minute" : `${next.minutes} minutes`}.`, "J’irai faire mes ablutions."]);
  if (["pluie", "averse", "orage"].includes(sky)) out.push(["Tu entends la pluie ?", muslim ? "Oui, alhamdoulillah." : "Oui, on est bien ici."]);
  if (sky === "brume") out.push(["On ne voit plus la mer.", "Ça se lèvera."]);
  out.push(
    ...(tea ? [muslim ? ["Encore un peu de thé à la menthe ?", "Avec plaisir, barak Allahou fik."] : ["Encore un peu de thé ?", "Avec plaisir, merci."]] : []), // pas pendant le jeûne
    ["On est bien, ici.", muslim ? "Alhamdoulillah." : "Oui, ça fait du bien."],
  );
  return out;
}

const TEA = new Set(["chat", "sofa", "eat", "serve"]);
const REACH = 2.4; // on se salue à cette distance
const NEAR_YOU = 4.2; // on te salue d'un peu plus loin
const PAIR = 300, SELF = 25; // secondes avant de resaluer la même personne, ou de reparler

/**
 * say(av, texte, position, t) montre une bulle. ctx() donne { agents, meetings, muslim, sky, next, hour }.
 * quiet(av) = true pour qui ne doit pas être dérangé (prière, sommeil, visite…).
 */
export function createChatter({ say, ctx, quiet, random = Math.random }) {
  const pairs = new Map(), spoke = new Map(), said = new Map();
  let queue = [], nextLook = 0, nextTalk = 6, nextYou = 0;

  const free = (av, t) => av.agent && !av.greetUntil && !quiet(av) && (spoke.get(av.agent.id) ?? -SELF) + SELF <= t;
  /** Fait dire les répliques à tour de rôle ; tout s'arrête si l'un des deux s'en va. */
  function exchange(a, b, lines, t, gap, seated) {
    lines.forEach((text, i) => queue.push({ at: t + i * gap, who: i % 2 ? b : a, to: i % 2 ? a : b, text, seated }));
    spoke.set(a.agent.id, t + lines.length * gap), spoke.set(b.agent.id, t + lines.length * gap);
  }

  return {
    get busy() {
      return queue.length > 0;
    },
    clear: () => (queue = []),
    /** Tu passes à pied, à la position pos : le plus proche te salue. Renvoie son personnage, ou null. */
    greetYou(t, avatars, pos, name) {
      if (t < nextYou) return null;
      nextYou = t + 0.4;
      let best = null, near = NEAR_YOU;
      for (const av of avatars) {
        const d = Math.hypot(av.pos.x - pos.x, av.pos.z - pos.z);
        if (d < near && Math.abs(av.pos.y - pos.y) < 3 && free(av, t) && (pairs.get(`toi|${av.agent.id}`) ?? -PAIR) + PAIR <= t) (best = av), (near = d);
      }
      if (!best) return null;
      const c = ctx();
      pairs.set(`toi|${best.agent.id}`, t), spoke.set(best.agent.id, t);
      say(best, helloYou(c.muslim, name, c.hour), pos, t);
      nextYou = t + 4.5; // un à la fois : pas de concert de bonjours
      return best;
    },
    tick(t, avatars) {
      while (queue.length && queue[0].at <= t) {
        const { who, to, text, seated } = queue.shift();
        if (quiet(who) || quiet(to) || (seated && (who.path.length || to.path.length))) queue = queue.filter((q) => q.who !== who && q.who !== to);
        else say(who, text, to.pos, t);
      }
      if (t < nextLook) return;
      nextLook = t + 0.25;
      const all = [...avatars];
      // On se croise : au moins l'un des deux marche.
      for (const a of all) {
        if (!a.path.length || !free(a, t)) continue;
        for (const b of all) {
          if (a === b || !free(b, t) || a.pos.distanceTo(b.pos) > REACH) continue;
          const key = [a.agent.id, b.agent.id].sort().join("|");
          if ((pairs.get(key) ?? -PAIR) + PAIR > t) continue;
          pairs.set(key, t);
          const c = ctx();
          exchange(a, b, hello(c.muslim, a.agent.name, b.agent.name, c.hour), t, 0.9, false);
          queue.sort((x, y) => x.at - y.at);
          break;
        }
      }
      // Autour du thé : une seule conversation à la fois.
      if (t < nextTalk || queue.length) return;
      nextTalk = t + 5 + random() * 6;
      const seated = all.filter((av) => !av.path.length && TEA.has(av.spot?.kind) && free(av, t));
      const duos = seated.flatMap((a) => seated.filter((b) => b !== a && b.pos.distanceTo(a.pos) < 3.4).map((b) => [a, b]));
      if (!duos.length) return;
      const [a, b] = duos[Math.floor(random() * duos.length)], c = ctx();
      // On évite de répéter ce qui vient d'être dit.
      const list = talks({ a: a.agent, b: b.agent, ...c }).filter((l) => (said.get(l[0]) ?? -120) + 120 <= t);
      if (!list.length) return;
      const lines = list[Math.floor(random() * list.length)];
      said.set(lines[0], t);
      exchange(a, b, lines, t, 3.4, true);
    },
  };
}
