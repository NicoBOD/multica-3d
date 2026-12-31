// Onglet « Façade et enseigne » de l'aménagement : chaque choix se voit aussitôt sur le bâtiment.
import * as THREE from "three";
import { dressTower } from "./facade.js";
import { COLORS, FACADES, LINE_MAX, LOGOS, LOOKS, PLACES, PLAIN_SIGN, TEXT_MAX, cleanText, facade, setSignImage, shrink, signImage } from "./facade-prefs.js";
import { STYLES, stylesOf } from "./facade-styles.js";
import { icon } from "./icons.js";
import { ownBrand, svgOf } from "./logos.js";
import { isMuslim } from "./muslim.js";
import { BRAND } from "./outside.js";
import { INKS, inksOf } from "./sign.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const EMPTY = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";

// ---------- vignettes : un coin de rue dans chaque style, dessinées une fois ----------
const shots = new Map(), SIZE = [320, 200];
let drawing = false;
async function takeShots(ids, done) {
  if (drawing || ids.every((id) => shots.has(id))) return;
  drawing = true;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }), gl = renderer.getContext();
  try {
    renderer.setSize(...SIZE, false), (renderer.toneMapping = THREE.ACESFilmicToneMapping), (renderer.shadowMap.enabled = true);
    const world = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff0d8, 2.6), camera = new THREE.PerspectiveCamera(30, SIZE[0] / SIZE[1], 0.5, 200);
    world.background = new THREE.Color(0xa9cfea), sun.position.set(34, 44, 52), sun.target.position.set(12, 8, 0), (sun.castShadow = true), sun.shadow.mapSize.set(1024, 1024), (sun.shadow.normalBias = 0.05);
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 });
    world.add(new THREE.HemisphereLight(0xe8f1fa, 0x9a9478, 1.5), sun, sun.target), camera.position.set(37, 9, 24), camera.lookAt(15.5, 10.6, 0);
    for (const id of ids) {
      if (shots.has(id)) continue;
      const d = dressTower({ W: 24, D: 14, style: id, level: "maximale" });
      d.look(0), d.group.position.set(0, 0, -14), world.add(d.group), renderer.render(world, camera);
      // Les grilles ajourées laissent l'image à demi transparente : on la rend pleine avant de la lire.
      gl.colorMask(false, false, false, true), gl.clearColor(0, 0, 0, 1), gl.clear(gl.COLOR_BUFFER_BIT), gl.colorMask(true, true, true, true), renderer.resetState();
      shots.set(id, renderer.domElement.toDataURL("image/jpeg", 0.86)), world.remove(d.group), d.free(), done(id);
      await new Promise((next) => setTimeout(next, 0)); // la page reste fluide
    }
  } finally {
    drawing = false, renderer.dispose(), renderer.forceContextLoss();
  }
}

/** office = le bureau 3D ; say = phrase lue à voix haute ; toast = message court. */
export function createFacadePanel({ office, say, toast = say }) {
  let el = null, wait = 0;
  const mode = () => (isMuslim() ? "muslim" : "normal"), style = () => facade()[mode()];
  const colors = () => { const k = inksOf(facade().sign.color, style()); return { ink: k.ink, accent: k.accent, cut: k.bg }; };
  const radio = (name, id, on, inner, label, cls = "") => `<label class="${cls}" title="${esc(label)}"><input type="radio" name="fa-${name}" value="${id}"${on ? " checked" : ""} aria-label="${esc(label)}" />${inner}</label>`;

  function logos() {
    const { logo } = facade().sign, k = colors(), mine = signImage();
    return Object.entries(LOGOS).map(([id, label]) => radio("logo", id, logo === id, `<span class="fa-logo" style="background:${id === "aucun" || id === "image" ? "" : k.cut}">${id === "aucun" ? icon("x") : id === "image" ? (mine ? `<img src="${mine}" alt="" />` : icon("image")) : id === "marque" && ownBrand ? `<img src="${esc(ownBrand)}" alt="" />` : svgOf(id, k)}</span>`, label, "fa-tile")).join("");
  }
  const swatches = () => Object.entries(COLORS).map(([id, label]) => { const k = inksOf(id, style()); return radio("color", id, facade().sign.color === id, `<span class="fa-ink" style="background:${k.bg};color:${k.ink}"><i style="background:${k.accent}"></i>${INKS[id] ? "Aa" : "Auto"}</span>`, label, "fa-tile"); }).join("");
  const chips = (name, list, value) => Object.entries(list).map(([id, label]) => radio(name, id, value === id, `<span>${label}</span>`, label, "fa-chip")).join("");
  /** En mode muslim, ses façades viennent d'abord, puis celles du mode classique, chacune sous son titre. */
  const heading = (list, i) => { const own = (s) => !FACADES.normal.includes(s.id); return isMuslim() && (i === 0 || own(list[i]) !== own(list[i - 1])) ? `<h3>${own(list[i]) ? "Orientales" : "Classiques"}</h3>` : ""; };
  const MAX = { text: TEXT_MAX, line: LINE_MAX };
  const left = (id, value) => { const n = Math.max(0, MAX[id] - value.length); return `${n} restant${n > 1 ? "s" : ""}`; };
  const field = (id, label, hint) => { const v = facade().sign[id]; return `<label class="fa-field"><span>${label}<small id="fa-left-${id}">${left(id, v)}</small></span><input type="text" data-text="${id}" dir="auto" maxlength="${MAX[id]}" aria-describedby="fa-left-${id}" value="${esc(v)}" placeholder="${esc(hint)}" autocomplete="off" spellcheck="false" /></label>`; };
  function draw(into) {
    el = into;
    const { sign } = facade(), list = stylesOf(isMuslim()), views = [["facade", "Ensemble"], ["enseigne", "Enseigne"], ["entree", "Entrée"]];
    el.innerHTML = `
      <div class="fa-views" role="group" aria-label="Point de vue">${views.map(([id, label]) => `<button type="button" data-front="${id}">${label}</button>`).join("")}</div>
      <fieldset data-set="style"><legend>Façade<small>${esc(STYLES[style()].note)}</small></legend><div class="fn-styles fa-styles">${list.map((s, i) => `${heading(list, i)}
        <label><input type="radio" name="fa-style" value="${s.id}"${style() === s.id ? " checked" : ""} /><img data-shot="${s.id}" src="${shots.get(s.id) ?? EMPTY}" alt="" width="160" height="100" /><b>${esc(s.label)}</b><span class="sr-only">, ${esc(s.note)}</span></label>`).join("")}</div></fieldset>
      <h3>Enseigne</h3>
      ${field("text", "Texte", BRAND[0])}
      ${field("line", "Petite ligne", BRAND[1])}
      <fieldset><legend>Logo<small data-logo-name>${LOGOS[sign.logo]}</small></legend><div class="fa-grid" data-logos>${logos()}</div>
        <div class="fa-mine"><button type="button" data-file>${icon("image")} ${signImage() ? "Changer mon image" : "Mettre mon image"}</button><button type="button" data-drop${signImage() ? "" : " hidden"}>${icon("trash-2")} Retirer</button><input type="file" accept="image/png,image/jpeg,image/webp" hidden /></div></fieldset>
      <fieldset><legend>Matière</legend><div class="fa-chips">${chips("look", LOOKS, sign.look)}</div></fieldset>
      <fieldset><legend>Couleurs<small data-color-name>${COLORS[sign.color]}</small></legend><div class="fa-grid" data-colors>${swatches()}</div></fieldset>
      <fieldset><legend>Où la poser</legend><div class="fa-chips">${chips("where", PLACES, sign.where)}</div></fieldset>
      <button type="button" class="wide" data-plain>${icon("undo-2")} Enseigne d’origine</button>
      <p class="fn-note fa-note">Ces choix restent dans ce navigateur, et chaque mode garde sa façade. En qualité « Légère » et « Très légère », la façade est simplifiée pour ménager l’ordinateur.</p>`;
    takeShots(list.map((s) => s.id), (id) => { const img = el?.querySelector(`[data-shot="${id}"]`); if (img) img.src = shots.get(id); }).catch(() => {}); // sans vignettes, les noms suffisent
  }
  /** Les vignettes des logos et des couleurs suivent la palette. */
  function tint() {
    const at = document.activeElement?.name, value = document.activeElement?.value;
    el.querySelector("[data-logos]").innerHTML = logos(), (el.querySelector("[data-colors]").innerHTML = swatches());
    el.querySelector("[data-logo-name]").textContent = LOGOS[facade().sign.logo], (el.querySelector("[data-color-name]").textContent = COLORS[facade().sign.color]);
    el.querySelector("[data-drop]").hidden = !signImage(), (el.querySelector("[data-file]").lastChild.textContent = signImage() ? " Changer mon image" : " Mettre mon image");
    if (at?.startsWith("fa-")) el.querySelector(`[name="${at}"][value="${value}"]`)?.focus({ preventScroll: true });
  }
  const change = (sign) => (clearTimeout(wait), flush(), office.setFacade({ sign }));
  /** Le texte tapé, posé après une courte pause : chaque lettre ne redessine pas l'enseigne. */
  function flush() {
    clearTimeout(wait);
    if (!el) return;
    const sign = {};
    for (const i of el.querySelectorAll("[data-text]")) { const id = i.dataset.text, text = cleanText(i.value, MAX[id]); if (text !== facade().sign[id]) sign[id] = text; }
    if (Object.keys(sign).length) office.setFacade({ sign });
  }
  async function take(file) {
    try {
      if (!setSignImage(await shrink(file))) toast("Ton navigateur n’a plus de place : l’image restera jusqu’à la fermeture de la page.");
      change({ logo: "image" }), office.refreshSign(), tint(), say("Ton image est sur l’enseigne");
    } catch (e) {
      toast(e.message);
    }
  }
  return {
    draw, flush,
    onInput(e) {
      const id = e.target.dataset.text;
      if (!id) return;
      el.querySelector(`#fa-left-${id}`).textContent = left(id, e.target.value);
      clearTimeout(wait), (wait = setTimeout(flush, 220));
    },
    onChange(e) {
      const t = e.target, set = t.name?.replace("fa-", "");
      if (t.type === "file") return void (t.files[0] && take(t.files[0]), (t.value = ""));
      if (t.dataset.text) return flush();
      if (set === "style") {
        office.setFacade({ [mode()]: t.value }), (el.querySelector('[data-set="style"] small').textContent = STYLES[t.value].note), tint(), say(`Façade : ${STYLES[t.value].label}`);
      } else if (["logo", "look", "color", "where"].includes(set)) {
        if (set === "logo" && t.value === "image" && !signImage()) return tint(), el.querySelector('input[type="file"]').click();
        change({ [set]: t.value });
        if (set === "logo" || set === "color") tint();
      }
    },
    onClick(e) {
      const front = e.target.closest("[data-front]")?.dataset.front;
      if (front) return office.showFront(front);
      if (e.target.closest("[data-file]")) return el.querySelector('input[type="file"]').click();
      if (e.target.closest("[data-drop]")) return setSignImage(null), change({ logo: facade().sign.logo === "image" ? PLAIN_SIGN.logo : facade().sign.logo }), office.refreshSign(), tint(), say("Image retirée");
      if (e.target.closest("[data-plain]")) return clearTimeout(wait), office.setFacade({ sign: PLAIN_SIGN }), draw(el), say("Enseigne d’origine");
    },
  };
}
