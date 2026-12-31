// La fiche « Mon personnage » : prénom, silhouette, cheveux et tenue, avec un aperçu qui tourne. Chaque choix est
// gardé aussitôt dans ce navigateur (voir me.js).
import * as THREE from "three";
import { animate } from "./avatar.js";
import { closeOutside } from "./dismiss.js";
import { icon } from "./icons.js";
import { ASK } from "./tips.js";
import { HAIRS, OUTFITS, SKINS, hex } from "./looks.js";
import { BEARDS, CLOTHS, HAIR, SHAPES, TOPS, buildMe, readMe, saveMe } from "./me.js";
import { isMuslim } from "./muslim.js";
import { HATS, OUTFITS as ROBES } from "./wardrobe.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const W = 220, H = 340;

/** Petit studio : le personnage tourne sur lui-même et fait signe de temps en temps. Fermé, il rend sa mémoire. */
function createStudio(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, W / H, 0.1, 30), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.setPixelRatio(Math.min(2, devicePixelRatio)), renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping, renderer.toneMappingExposure = 1.1;
  scene.add(new THREE.HemisphereLight(0xfffaf0, 0xcfc2a6, 2.7));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
  key.position.set(2, 4, 4), scene.add(key);
  camera.position.set(0, 1.5, 6.4), camera.lookAt(0, 1.12, 0);
  let av = null, raf = 0, last = 0, angle = Math.PI - 0.45;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 30) return;
    const dt = Math.min(0.1, (now - last) / 1000), t = now / 1000;
    last = now;
    if (!calm) angle += dt * 0.45;
    av.g.rotation.y = angle;
    animate(av, "idle", t, 3.3, { greet: t % 9 < 2 ? { turn: 0, heart: isMuslim() } : null });
    renderer.render(scene, camera);
  }
  const drop = () => av && (av.skin.userData.free(), av.g.removeFromParent());
  return {
    show(me) {
      drop();
      av = buildMe(me, isMuslim()), scene.add(av.g);
      if (!raf) raf = requestAnimationFrame(frame);
    },
    close() {
      cancelAnimationFrame(raf), drop(), renderer.dispose(), renderer.forceContextLoss();
    },
  };
}

export function createMePanel({ onChange = () => {}, onWalk = () => {} } = {}) {
  const dlg = document.createElement("dialog");
  dlg.className = "x-dlg me-dlg";
  dlg.setAttribute("aria-labelledby", "me-title");
  document.body.append(dlg);
  let studio = null;

  const dots = (key, list, label, cur) => `<fieldset><legend>${label}</legend><div class="dots">${list.map((c) => `<button type="button" class="dotpick ${c === cur ? "on" : ""}" data-me="${key}" data-value="${c}" style="background:${hex(c)}" aria-label="${label} ${hex(c)}" aria-pressed="${c === cur}"></button>`).join("")}</div></fieldset>`;
  const pick = (key, label, entries, cur) => `<label><span>${label}</span><select data-me="${key}">${entries.map(([k, l]) => `<option value="${k}" ${k === cur ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  function fields() {
    const me = readMe(), muslim = isMuslim(), woman = me.wear === "hijab";
    return `
      <label><span>Ton prénom <small class="muted">Les agents te saluent par ce prénom</small></span><input type="text" data-me="name" maxlength="24" autocomplete="given-name" autofocus value="${esc(me.name)}" /></label>
      <div class="grid2">${pick("shape", "Silhouette", Object.entries(SHAPES).map(([k, [l]]) => [k, l]), me.shape)}
        ${muslim ? pick("wear", "Style", [["barbe", "Masculin"], ["hijab", "Féminin, hijab"]], me.wear) : pick("style", "Cheveux", Object.entries(HAIR), me.style)}</div>
      ${muslim
        ? `<div class="grid2">${pick("robe", "Tenue", ROBES[me.wear], me.robe)}${woman ? "" : pick("hat", "Coiffe", HATS, me.hat)}</div>${woman ? "" : `<div class="grid2">${pick("beard", "Barbe", Object.entries(BEARDS), me.beard)}</div>`}`
        : pick("outfit", "Tenue", Object.entries(OUTFITS).map(([k, o]) => [k, k === "liso" ? "Chemise unie" : o.label]), me.outfit)}
      ${muslim ? dots("cloth", CLOTHS, "Couleur de l’habit", me.cloth) : me.outfit === "liso" ? dots("top", TOPS, "Couleur de la chemise", me.top) : ""}
      ${dots("skin", SKINS, "Peau", me.skin)}
      ${muslim && woman ? "" : dots("hair", HAIRS, muslim ? "Cheveux et barbe" : "Couleur des cheveux", me.hair)}`;
  }
  function render() {
    dlg.innerHTML = `<form method="dialog"><header><h2 id="me-title">Mon personnage</h2>${ASK}<button type="button" class="close" data-me-act="close" aria-label="Fermer">${icon("x")}</button></header>
      <div class="me-body"><canvas width="${W}" height="${H}" aria-label="Aperçu de ton personnage"></canvas><div class="me-fields">${fields()}</div></div>
      <p class="muted small">Gardé dans ce navigateur, jamais envoyé au serveur.</p>
      <footer><button type="button" data-me-act="close">Fermer</button><button type="button" class="primary" data-me-act="walk">${icon("footprints")} Se promener</button></footer></form>`;
  }
  /** L'aperçu a besoin de la 3D ; sans elle, les choix marchent quand même. */
  function preview() {
    const canvas = dlg.querySelector("canvas");
    try {
      studio = createStudio(canvas);
      studio.show(readMe());
    } catch {
      studio = null;
      canvas.replaceWith(Object.assign(document.createElement("p"), { className: "muted small", textContent: "Ce navigateur n’affiche pas la 3D : pas d’aperçu ici, mais tes choix sont gardés." }));
    }
  }
  function change(key, value, redraw = true) {
    const me = saveMe({ [key]: value });
    onChange(me);
    if (key === "name") return;
    studio?.show(me);
    if (!redraw) return;
    // Les champs dépendent des choix ; on garde la main sur celui qui vient de changer.
    dlg.querySelector(".me-fields").innerHTML = fields();
    dlg.querySelector(`select[data-me="${key}"], button[data-me="${key}"][data-value="${value}"]`)?.focus();
  }
  closeOutside(dlg);
  dlg.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.meAct === "close") dlg.close();
    else if (b?.dataset.meAct === "walk") dlg.close(), onWalk();
    else if (b?.dataset.me) change(b.dataset.me, Number(b.dataset.value));
  });
  dlg.addEventListener("change", (e) => e.target.matches("select[data-me]") && change(e.target.dataset.me, e.target.value));
  dlg.addEventListener("input", (e) => e.target.matches("input[data-me]") && change("name", e.target.value));
  dlg.addEventListener("submit", (e) => e.preventDefault());
  dlg.addEventListener("close", () => (studio?.close(), (studio = null)));
  return {
    open() {
      if (dlg.open) return;
      render(), dlg.showModal(), preview();
    },
  };
}
