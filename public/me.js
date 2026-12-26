// Ton personnage : le corps et la tenue que tu portes quand tu te promènes dans le bureau. Tout reste dans ce
// navigateur (localStorage, « painel-moi ») : rien n'est envoyé au serveur.
import * as THREE from "three";
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js";
import { animate, buildPerson } from "./avatar.js";
import { HAIRS, OUTFITS, SKINS } from "./looks.js";
import { SOLE } from "./poses.js";
import { HATS, OUTFITS as ROBES } from "./wardrobe.js";

const KEY = "painel-moi";
/** Silhouettes : [nom, largeur, hauteur]. */
export const SHAPES = { moyenne: ["Moyenne", 1, 1], fine: ["Fine", 0.9, 1.03], ronde: ["Ronde", 1.15, 0.98], grande: ["Grande", 1.03, 1.1], petite: ["Petite", 0.95, 0.88] };
export const HAIR = { court: "Courts", long: "Longs", boucle: "Bouclés", chignon: "Chignon" };
export const BEARDS = { courte: "Courte", moyenne: "Moyenne", longue: "Longue", sans: "Sans barbe" };
/** Couleurs d'habit : ville, puis mode muslim. */
export const TOPS = [0x3f7f63, 0x2f6fb3, 0xc9543f, 0xd99a2b, 0x7a5aa6, 0x2b3330, 0xf1ede2, 0xd9829a];
export const CLOTHS = [0xf4f1ea, 0xe9dfc8, 0x3f5a48, 0x1f6b52, 0x6a4a2f, 0x7d2438, 0x2f4a6d, 0x3b3b3f];
const DEFAULT = { name: "", shape: "moyenne", skin: SKINS[0], style: "court", hair: HAIRS[1], outfit: "liso", top: TOPS[0], wear: "barbe", robe: "djellaba", hat: "kufi", beard: "courte", cloth: CLOTHS[1], behind: false };

const oneOf = (v, list, or) => (list.includes(v) ? v : or);
const color = (v, or) => (Number.isInteger(v) && v >= 0 && v <= 0xffffff ? v : or);
/** Remet d'aplomb une fiche lue dans le navigateur : chaque valeur connue, sinon celle par défaut. */
export function cleanMe(v) {
  const o = v && typeof v === "object" ? v : {}, wear = oneOf(o.wear, ["barbe", "hijab"], DEFAULT.wear), robes = ROBES[wear].map(([k]) => k);
  return {
    name: String(o.name ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 24),
    shape: oneOf(o.shape, Object.keys(SHAPES), DEFAULT.shape), skin: color(o.skin, DEFAULT.skin),
    style: oneOf(o.style, Object.keys(HAIR), DEFAULT.style), hair: color(o.hair, DEFAULT.hair),
    outfit: oneOf(o.outfit, Object.keys(OUTFITS), DEFAULT.outfit), top: color(o.top, DEFAULT.top),
    wear, robe: oneOf(o.robe, robes, robes[0]), hat: oneOf(o.hat, HATS.map(([k]) => k), DEFAULT.hat), beard: oneOf(o.beard, Object.keys(BEARDS), DEFAULT.beard),
    cloth: color(o.cloth, DEFAULT.cloth), behind: o.behind === true,
  };
}
let known = null; // lue une fois, puis gardée : la scène la demande à chaque image
export function readMe() {
  if (known) return known;
  try {
    known = cleanMe(JSON.parse(localStorage.getItem(KEY)));
  } catch {
    known = cleanMe(null);
  }
  return known;
}
export function saveMe(change) {
  const next = (known = cleanMe({ ...readMe(), ...change }));
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  return next;
}

/** Construit le personnage d'après la fiche ; muslim = tenue du mode muslim. */
export function buildMe(me, muslim) {
  const agent = { id: "moi", name: me.name || "Moi", look: { outfit: me.outfit, skin: me.skin, hair: me.hair, style: me.style, top: me.top, tool: "aucun" } };
  const av = buildPerson(agent, muslim ? { wear: me.wear, outfit: me.robe, hat: me.wear === "barbe" ? me.hat : null, color: me.cloth, hair: me.hair, beard: me.beard } : null), g = new THREE.Group(), [, wide, tall] = SHAPES[me.shape];
  g.add(av.person, av.skin), g.scale.set(wide, tall, wide);
  return Object.assign(av, { g });
}

/** Le personnage dans la scène, fabriqué la première fois qu'on le voit de derrière. */
export function createMe(scene) {
  let av = null, made = "", from = null, clock = 0, greet = 0, answer = 0, words = "";
  const el = document.createElement("div"), tag = new CSS2DObject(el);
  el.className = "tag me", tag.center.set(0.5, 1), (tag.userData.isLabel = true), tag.position.set(0, 2.5, 0);
  function drop() {
    if (!av) return;
    el.remove(), tag.removeFromParent(), av.skin.userData.free(), av.g.removeFromParent();
    av = null, made = "";
  }
  return {
    /** at = pieds { x, y, z } ; face = vers où il est tourné ; show = la caméra est derrière lui. */
    tick(dt, t, { show, muslim, at, face, speed }) {
      if (!show) return void (av && (av.g.visible = tag.visible = false));
      const me = readMe();
      if (me !== from) (from = me), (made = "");
      if (`${muslim}` !== made) drop(), (av = buildMe(me, muslim)), (made = `${muslim}`), scene.add(av.g), av.g.add(tag), (av.g.rotation.y = face);
      const g = av.g, walking = speed > 0.5;
      if (!g.visible) (g.visible = true), (g.rotation.y = face);
      const d = Math.atan2(Math.sin(face - g.rotation.y), Math.cos(face - g.rotation.y));
      g.rotation.y += d * (1 - Math.exp(-dt * 10));
      g.position.set(at.x, at.y + SOLE, at.z);
      clock += dt * (walking ? Math.min(1.9, speed / 5) : 1); // il court : les jambes vont plus vite
      if (answer && t > answer) (answer = 0), (greet = t + 2.4), (el.dataset.greet = words), el.classList.add("greet");
      if (greet && t > greet) (greet = 0), el.classList.remove("greet");
      tag.visible = greet > 0;
      animate(av, walking ? "walk" : "idle", clock, 3.3, { greet: greet ? { turn: 0, heart: muslim } : null });
    },
    /** Quelqu'un t'a salué : ton personnage répond un instant après. */
    reply(text, t) {
      if (av?.g.visible) (words = text), (answer = t + 0.9);
    },
  };
}
