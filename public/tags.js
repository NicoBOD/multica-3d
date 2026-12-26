// Place des étiquettes au-dessus des agents et des salles, sans pile ni escalier. De loin, une pastille
// avec le visage ; de près, le nom et le travail ; là où deux agents se touchent, un simple point.
// Rien n'est mesuré dans la page à chaque passage : les tailles ne sont relues que si le texte change.
import { face } from "./faces.js";

export const PIN = 26, DOT = 11, NAME_H = 22; // tailles à l'écran (voir styles.css)
/** Part d'une pastille qui peut passer derrière sa voisine, comme une rangée de portraits. */
const SHARE = 0.3;

const hits = (a, b, dx = 2, dy = 1) => a.left < b.right - dx && a.right > b.left + dx && a.top < b.bottom - dy && a.bottom > b.top + dy;
/** Boîte d'une étiquette posée sur son point d'accroche (x, y = milieu du bas). */
const boxAt = (x, y, [w, h], dy = 0) => ({ left: x - w / 2, right: x + w / 2, top: y - h - dy, bottom: y - dy });

/**
 * Choisit la forme de chaque étiquette. items = [{ x, y, pr, full, mini, say, agent, keep, rise, pinned }] :
 * full et mini = [largeur, hauteur] ; say = taille de la pastille avec sa réplique ; keep = toujours en
 * entier (survol, sélection, visite) ; rise = peut monter pour ne pas en cacher une autre ; pinned =
 * pastille d'office (vue de loin). Renvoie, dans le même ordre, [{ form, dy, hush }] où form vaut
 * full, mini, pin, dot ou none.
 */
export function arrange(items, pin = PIN) {
  const placed = [], discs = [], out = new Array(items.length), near = (pin * (1 - SHARE)) ** 2;
  const free = (box, but) => !placed.some((p) => p !== but && hits(box, p));
  const clear = (box, but) => free(box, but) && !discs.some((d) => hits(box, d.box, 4, 4));
  const order = items.map((_, i) => i).sort((a, b) => items[b].pr - items[a].pr || a - b), grow = [];
  for (const i of order) {
    const it = items[i];
    const put = (form, size, dy = 0) => (placed.push((it.box = boxAt(it.x, it.y, size, dy))), (out[i] = { form, dy }));
    /** Pastille, à condition de ne pas en cacher une autre de plus d'un tiers. */
    const disc = () => {
      const x = it.x, y = it.y - pin / 2, box = boxAt(it.x, it.y, [pin, pin]);
      return free(box) && !discs.some((d) => (d.x - x) ** 2 + (d.y - y) ** 2 < near) && discs.push({ x, y, box }) > 0;
    };
    if (it.keep) {
      const step = it.full[1] + 2;
      // De loin, le texte est au-dessus de la pastille : les voisins gardent la leur.
      if (it.pinned && !it.rise && disc()) {
        placed.push(boxAt(it.x, it.y - pin - 3, [it.full[0], Math.max(NAME_H, it.full[1] - pin - 3)])), (out[i] = { form: "full", dy: 0 });
        continue;
      }
      put("full", it.full, (it.rise ? [0, step, step * 2].find((dy) => free(boxAt(it.x, it.y, it.full, dy))) : 0) ?? 0);
      continue;
    }
    if (!it.agent) {
      const size = it.mini ?? it.full;
      if (!clear(boxAt(it.x, it.y, size))) out[i] = { form: "none", dy: 0 };
      else put(it.mini ? "mini" : "full", size), it.mini && grow.push(i);
      continue;
    }
    // Une réplique, juste au-dessus du visage.
    const talk = it.say && boxAt(it.x, it.y - pin, [it.say[0], it.say[1] - pin]);
    if (talk && clear(talk) && disc()) {
      placed.push(talk), (out[i] = { form: "pin", dy: 0 });
      continue;
    }
    const size = it.mini ?? it.full, dy = it.pinned ? undefined : [0, size[1] + 2].find((dy) => clear(boxAt(it.x, it.y, size, dy)));
    if (dy !== undefined) {
      put(it.mini ? "mini" : "full", size, dy);
      if (it.mini && !dy) grow.push(i);
    } else out[i] = { form: disc() ? "pin" : free(boxAt(it.x, it.y, [DOT, DOT])) ? "dot" : "none", dy: 0 };
    out[i].hush = Boolean(it.say); // pas la place de parler : on garde le visage
  }
  // Tout le monde a son nom : ce qui reste de place sert à dire les travaux et les précisions.
  for (const i of grow) {
    const it = items[i], box = boxAt(it.x, it.y, it.full);
    if (clear(box, it.box)) (placed[placed.indexOf(it.box)] = box), (out[i].form = "full");
  }
  return out;
}

const CLASS = { mini: "mini", pin: "as-pin", dot: "as-dot", none: "occl" };
const setForm = (e, form) => {
  if (e._form === form) return;
  if (CLASS[e._form]) e.classList.remove(CLASS[e._form]);
  if (CLASS[form]) e.classList.add(CLASS[form]);
  e._form = form;
};
const setLift = (e, dy) => {
  const lift = String(Math.round(dy));
  if (e.dataset.lift !== lift) e.style.setProperty("--lift", (e.dataset.lift = lift));
};
/** Le texte a changé : la taille sera relue au prochain passage. */
export const remeasure = (e) => (e._size = null);

/** Largeur du nom seul, sans la liste des travaux. */
function nameWidth(e) {
  const kids = e.querySelector(".bubble b").children, a = kids[0], b = kids[kids.length - 1];
  return b.offsetLeft + b.offsetWidth - a.offsetLeft + 18;
}
/** Taille de la version courte : le nom sans les travaux, la salle sans sa précision. */
function shortOf(e, far) {
  if (!e.classList.contains("tag")) {
    const more = e.querySelector("small")?.offsetWidth;
    return more && !e.classList.contains("building") ? [e._size[0] - more - 6, e._size[1]] : null;
  }
  return !far && e._size[1] > NAME_H + 8 && e.querySelector(".bubble .wl") ? [nameWidth(e), NAME_H] : null;
}
const URGENCY = { working: 70, blocked: 60 };

/**
 * list = étiquettes affichées (voir labels.js, qui a déjà calculé leur place à l'écran) ; faceOf(id) =
 * portrait d'un agent ; far, tiny = vue de loin, de très loin ; names = noms même de loin (recherche
 * qui ne laisse que quelques agents).
 */
export function placeTags(list, { faceOf, far = false, tiny = false, names = false }) {
  const items = [], stale = [];
  for (const o of list) {
    const e = o.element, c = e.classList, agent = c.contains("tag");
    if (!o._shown || o._x === undefined) continue;
    const visit = c.contains("visit"), keep = agent && (visit || c.contains("selected") || c.contains("hl"));
    // Une réplique s'ajoute au-dessus du visage : la place dépend de la phrase.
    const say = agent && c.contains("greet") ? e.dataset.greet : null, sig = `${far}${keep}${say}`;
    if (!e._size?.[0] || e._sig !== sig) e._sig = sig, stale.push(e), c.remove("hush"), setForm(e, say && !keep ? "pin" : "full");
    const pr = !agent ? (c.contains("building") ? 95 : c.contains("alarm") ? 65 : 90) : c.contains("hl") ? 120 : visit ? 110 : keep ? 100 : say ? 80 : URGENCY[e.dataset.state] ?? 20;
    items.push({ e, o, agent, keep, rise: visit, says: say && !keep, pr, pinned: far && !names });
  }
  for (const e of stale) e._size = [e.offsetWidth, e.offsetHeight], (e._name = e._form === "full" ? shortOf(e, far) : null);
  const shown = items.filter((it) => it.e._size[0]); // le reste est caché par la feuille de style
  for (const it of shown) {
    const { e, o } = it;
    it.x = o._x, it.y = o._y + e._size[1] * (1 - o.center.y);
    if (it.says) it.say = e._size, (it.full = it.mini = [PIN, PIN]), (it.pinned = true);
    else it.full = e._size, (it.mini = e._name);
  }
  arrange(shown, tiny ? 20 : PIN).forEach(({ form, dy, hush }, i) => {
    const { e, agent } = shown[i];
    if (agent && !e._faced && (far || form === "pin")) (e.querySelector(".pin").innerHTML = faceOf(e.dataset.id) ?? ""), (e._faced = true);
    setForm(e, form);
    if (agent) setLift(e, dy), e.classList.contains("hush") !== Boolean(hush) && e.classList.toggle("hush", Boolean(hush));
  });
}
