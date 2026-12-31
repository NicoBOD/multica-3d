// L'extérieur des bâtiments : façade et enseignes de chacun, posées, changées et rendues sans rebâtir l'étage.
import { dressTower, richOf } from "./facade.js";
import { facade } from "./facade-prefs.js";
import { buildSign } from "./sign.js";

export const BRAND = ["Multica 3D", "Bureau des agents"];
/**
 * Ce qu'écrit une enseigne. name = nom de la machine d'un bâtiment du quartier (il passe avant le texte choisi) ;
 * hide = photo aux noms masqués : ni texte ni image personnels.
 */
export function wording(sign, { name = null, count = 0, hide = false } = {}) {
  if (hide) return { ...sign, text: BRAND[0], line: BRAND[1], logo: sign.logo === "image" ? "marque" : sign.logo };
  if (name) return { ...sign, text: name.length > 30 ? `${name.slice(0, 29)}…` : name, line: `${count} agent${count === 1 ? "" : "s"} · ${sign.text.trim() || BRAND[0]}` };
  return { ...sign, text: sign.text.trim() || BRAND[0], line: sign.line.trim() || (sign.text.trim() ? "" : BRAND[1]) };
}

/** lights = matières qui s'allument le soir ; night() = 0 à 1 ; walls = ce qui se cache vu de l'intérieur ; level() = qualité. */
export function createOutside({ lights, night, walls, level, muslim, hide, roofAt, base, redraw }) {
  const made = new Map(); // bâtiment → { seed, dress, signs, top, turn }
  const style = () => facade()[muslim() ? "muslim" : "normal"];
  function strip(rec) {
    for (const [m] of rec.dress.lights) lights.splice(lights.findIndex((l) => l[0] === m), 1);
    walls.roof = walls.roof.filter((w) => w !== rec.dress.crown), rec.dress.free();
  }
  const lower = (rec) => (rec.signs.splice(0).forEach((s) => s.free()), (walls.roof = walls.roof.filter((w) => w !== rec.top)), (rec.top = null));
  function raise(s, rec) {
    lower(rec);
    const sign = facade().sign, text = wording(sign, { name: s.title, count: s.count, hide: hide() }), rich = richOf(level()), { W, D } = s.p, e = rec.dress.entry;
    const add = (o, x, y, z) => { o.root.position.set(x, y, z), (o.root.userData.live = true), s.tower.add(o.root), rec.signs.push(o); return o; };
    // L'image de l'enseigne arrive après : une seule réfection par bâtiment, même avec deux enseignes.
    const turn = (rec.turn = {}), changed = () => made.get(s) === rec && rec.turn === turn && (raise(s, rec), redraw());
    if (sign.where === "partout" || sign.where === "toit") {
      const h = Math.min(5, W * 0.12), o = add(buildSign(text, rec.dress.style, { h, room: Math.min(25.5, W * 0.62), rich, legs: 0.9, changed }), W / 2, roofAt + 0.9 + h / 2, D - 0.35);
      rec.top = o.root, (o.root.visible = rec.dress.crown.visible), walls.roof.push(o.root);
    }
    if (sign.where === "partout" || sign.where === "entree") add(buildSign(text, rec.dress.style, { h: e.h, room: Math.min(e.w, W * 0.5), rich, changed }), W / 2, e.y + e.h / 2, D + e.z);
  }
  function dress(s) {
    const old = made.get(s), shown = old?.dress.crown.visible ?? false, seed = old?.seed ?? made.size; // la même à chaque réfection
    if (old) strip(old);
    const d = dressTower({ W: s.p.W, D: s.p.D, H: base, roof: roofAt, style: style(), level: level(), seed });
    d.crown.visible = shown, s.tower.add(d.group, d.crown), walls.roof.push(d.crown);
    for (const l of d.lights) lights.push(l), (l[0].emissiveIntensity = night() * l[1]);
    const rec = { seed, dress: d, signs: old?.signs ?? [], top: old?.top ?? null };
    made.set(s, rec), raise(s, rec);
  }
  let rich = null;
  return {
    /** Habille un bâtiment qui vient d'être construit : { p, tower, ox, oz, title, count }. */
    dress(s) { rich = richOf(level()), dress(s); },
    /** Rend tout ce que les bâtiments retirés utilisaient. */
    clear() { for (const rec of made.values()) lower(rec), strip(rec); made.clear(); },
    /** Un choix a changé : seules les parties concernées sont refaites. */
    refresh({ walls: w = true } = {}) { for (const [s, rec] of [...made]) w ? dress(s) : raise(s, rec); redraw(); },
    /** Qualité changée : la façade n'est refaite que si son niveau de détail change. */
    level() { if (made.size && richOf(level()) !== rich) (rich = richOf(level())), this.refresh(); },
    /** À chaque image : de près, les fleurs et les petites moulures apparaissent. */
    look(eye) {
      for (const [s, rec] of made) {
        const x = Math.max(0, Math.abs(eye.x - s.ox) - s.p.W / 2), z = Math.max(0, Math.abs(eye.z - s.oz) - s.p.D / 2), y = Math.max(0, eye.y - base);
        rec.dress.look(Math.hypot(x, y, z));
      }
    },
    get style() { return style(); },
  };
}
