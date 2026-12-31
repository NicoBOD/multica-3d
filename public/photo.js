// Mode photo : on cadre librement, on choisit l'heure et le format, puis on garde une image ou une vidéo de dix
// secondes. Tout se passe dans le navigateur : rien n'est envoyé nulle part.
import { icon } from "./icons.js";
import { holdFocus, keepFocus } from "./keep-focus.js";
import { isMuslim } from "./muslim.js";
import { drawFrame, paintLabels } from "./photo-draw.js";

const KEY = "painel-photo", SECONDS = 10;
export const FORMATS = {
  vertical: { label: "Vertical", icon: "rectangle-vertical", hint: "9:16, pour un Reel ou une story", w: 9, h: 16 },
  carre: { label: "Carré", icon: "square", hint: "1:1", w: 1, h: 1 },
  paysage: { label: "Paysage", icon: "rectangle-horizontal", hint: "16:9", w: 16, h: 9 },
};
/** Petit côté de l'image, en points, selon la qualité choisie dans les réglages. */
const SHORT = { photo: { eco: 1080, legere: 1080, belle: 1440, maximale: 1620 }, video: { eco: 720, legere: 720, belle: 1080, maximale: 1080 } };
/** Taille de l'image pour un format ; des nombres pairs, que toutes les vidéos acceptent. */
export function sizeOf(format, kind, quality) {
  const { w, h } = FORMATS[format], k = (SHORT[kind][quality] ?? 1080) / Math.min(w, h);
  return [w, h].map((v) => Math.round((v * k) / 2) * 2);
}
/** Le plus grand rectangle du format qui tient dans une place de w sur h. */
export function fit(format, w, h) {
  const f = FORMATS[format], k = Math.min(w / f.w, h / f.h);
  return [Math.floor(f.w * k), Math.floor(f.h * k)];
}
/** Nom du fichier : « multica-3d-2026-12-26-14h05.png ». */
export function fileName(date, ext) {
  const p = (n) => String(n).padStart(2, "0");
  return `multica-3d-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}h${p(date.getMinutes())}.${ext}`;
}
const TYPES = ["video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.42E028", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
/** Genres de vidéo que le navigateur dit savoir enregistrer, le MP4 d'abord : Instagram n'accepte que lui. */
export const videoTypes = (Recorder = globalThis.MediaRecorder) => (Recorder?.isTypeSupported ? TYPES.filter((t) => Recorder.isTypeSupported(t)) : []);

const hourText = (h) => `${Math.floor(h) % 24} h ${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

export function createPhoto(el, { office, stage, scene, clock, toast, onOpen, onClose }) {
  let on = false, look = { format: "vertical", hide: true, frame: true, turn: true }, hour = null, take = null, back = () => {}; // back : rend la main à ce qui l'avait
  try {
    Object.assign(look, JSON.parse(localStorage.getItem(KEY)));
  } catch {}
  if (!FORMATS[look.format]) look.format = "vertical";
  let types = videoTypes(); // un genre annoncé, mais qui échoue, est retiré
  const keep = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(look));
    } catch {}
  };
  const frame = document.createElement("canvas"); // aperçu du cadre, posé sur la scène
  frame.id = "photo-frame", (frame.hidden = true);
  stage.append(frame);
  const framed = () => look.frame && isMuslim();

  function render() {
    const type = types.length && HTMLCanvasElement.prototype.captureStream, busy = Boolean(take);
    const box = (key, label, small, on) => `<label class="set-row switch-row"><span>${label}${small ? `<small>${small}</small>` : ""}</span><input type="checkbox" class="switch" role="switch" data-ph-look="${key}" ${on ? "checked" : ""} /></label>`;
    keepFocus(el, () => (el.innerHTML = `
      <header><h2>Photo et vidéo</h2><button type="button" class="icon-btn" data-ph="close" aria-label="Quitter le mode photo" title="Quitter (C)">${icon("x")}</button></header>
      <div class="segmented" role="group" aria-label="Format">${Object.entries(FORMATS).map(([k, f]) => `<button type="button" data-ph-format="${k}" aria-pressed="${look.format === k}" title="${f.hint}">${icon(f.icon)} ${f.label}</button>`).join("")}</div>
      <label class="set-row"><span>Lieu</span><select data-ph-place><option value="">Cadrage libre</option>${office.places().map((p) => `<option value="${p.id}" ${p.id === office.place ? "selected" : ""}>${p.label}</option>`).join("")}</select></label>
      <label class="ph-hour"><span>Heure <b>${hour === null ? "du moment" : hourText(hour)}</b></span><input type="range" min="0" max="23.75" step="0.25" value="${hour ?? office.hour}" aria-valuetext="${hourText(hour ?? office.hour)}" data-ph-hour /></label>
      ${box("hide", "Masquer noms et tickets", "Étiquettes, écrans et tableaux", look.hide)}
      ${isMuslim() ? box("frame", "Cadre en zellige", "", look.frame) : ""}
      ${type ? box("turn", "Tour lent pendant la vidéo", "La caméra tourne autour du bureau", look.turn) : ""}
      <div class="ph-go"><button type="button" class="primary" data-ph="photo" ${busy ? "disabled" : ""}>${icon("camera")} Photo</button>
      <button type="button" data-ph="video" ${type ? "" : "disabled"}>${icon(busy ? "x" : "video")} ${busy ? "Annuler" : `Filmer ${SECONDS} s`}</button></div>
      <p class="set-help ${busy || !type ? "busy" : ""}" role="status">${busy ? "Ça tourne…" : type ? "Glisse et zoome pour cadrer. Espace prend la photo, sauf sur une case ou un bouton." : "Ce navigateur ne sait pas enregistrer de vidéo. Les photos marchent ; pour filmer, ouvre le bureau dans Chrome, Edge ou Safari à jour."}</p>`), '[data-ph="video"]');
  }
  /** Place la scène au format choisi, au milieu de la place libre. */
  function layout() {
    if (!on) return;
    const { clientWidth: W, clientHeight: H } = stage, wide = W > 720, side = wide ? el.offsetWidth + 28 : 0, low = wide ? 0 : el.offsetHeight + 20;
    const [w, h] = fit(look.format, W - side - 28, H - low - 28), left = Math.round((W - side - w) / 2), top = Math.round((H - low - h) / 2);
    for (const node of [scene, frame]) Object.assign(node.style, { inset: "auto", left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
    frame.hidden = !framed();
    if (frame.hidden) return;
    frame.width = Math.round(w * devicePixelRatio), frame.height = Math.round(h * devicePixelRatio);
    drawFrame(frame.getContext("2d"), frame.width, frame.height);
  }
  /** Compose l'image finale : la scène, les étiquettes si on les garde, puis le cadre. */
  function compose(x, canvas, border) {
    const { width: w, height: h } = x.canvas;
    x.drawImage(canvas, 0, 0, w, h);
    if (!look.hide) paintLabels(x, office.labels, w / scene.clientWidth);
    if (border) x.drawImage(border, 0, 0);
  }
  const sheet = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });
  function borderOf(w, h) {
    if (!framed()) return null;
    const c = sheet(w, h);
    drawFrame(c.getContext("2d"), w, h);
    return c;
  }
  function save(blob, ext) {
    const url = URL.createObjectURL(blob), a = Object.assign(document.createElement("a"), { href: url, download: fileName(new Date(), ext) });
    document.body.append(a), a.click(), a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function photo() {
    if (!on || take) return;
    const [w, h] = sizeOf(look.format, "photo", office.quality), c = sheet(w, h);
    // La scène est dessinée exprès à la taille de l'image, et copiée aussitôt : son canevas ne garde rien.
    office.shoot([w, h], (canvas) => compose(c.getContext("2d"), canvas, borderOf(w, h)));
    scene.classList.remove("flash"), void scene.offsetWidth, scene.classList.add("flash");
    setTimeout(() => scene.classList.remove("flash"), 260);
    c.toBlob((blob) => (blob ? (save(blob, "png"), toast("Photo enregistrée dans tes téléchargements.")) : toast("La photo n’a pas pu être enregistrée.", false)), "image/png");
  }

  function video() {
    if (take) return stop(false);
    const type = types[0], [w, h] = sizeOf(look.format, "video", office.quality), c = sheet(w, h), x = c.getContext("2d"), border = borderOf(w, h), chunks = [];
    let recorder, stream;
    try {
      stream = c.captureStream(30);
      recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: h * w * 6 });
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      return toast(`Ce navigateur n’a pas pu filmer : ${e.message}`, false);
    }
    const note = () => el.querySelector("[role=status]");
    take = { recorder, stream, keep: false, start: 0 };
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onerror = () => take?.recorder === recorder && stop(true); // on garde ce qui est déjà filmé
    recorder.onstop = () => {
      const done = take;
      if (done?.recorder !== recorder) return; // déjà rangé
      clearTimeout(done.late), stream.getTracks().forEach((t) => t.stop());
      office.onFrame(null), office.setOutput(null);
      take = null;
      if (on) render();
      if (!done.keep) return;
      if (!chunks.length) {
        // Ce navigateur annonce un format qu'il ne sait pas écrire : on essaie le suivant.
        types = types.slice(1);
        if (on) render(), types.length ? (toast("Ce format de vidéo n’a pas marché, j’en essaie un autre."), video()) : toast("Ce navigateur n’a pas pu enregistrer la vidéo.", false);
        return;
      }
      const mp4 = type.startsWith("video/mp4");
      save(new Blob(chunks, { type: type.split(";")[0] }), mp4 ? "mp4" : "webm");
      toast(mp4 ? "Vidéo enregistrée dans tes téléchargements." : "Vidéo enregistrée au format WebM. Instagram demande du MP4 : filme avec Chrome à jour, ou convertis-la.");
    };
    office.setOutput([w, h]);
    office.onFrame((canvas, dt) => {
      if (!take) return;
      const now = performance.now();
      if (!take.start) (take.start = now), recorder.start(1000);
      const left = SECONDS - (now - take.start) / 1000;
      compose(x, canvas, border);
      if (look.turn) office.turn(0.13 * dt * Math.min(1, (now - take.start) / 1200));
      const s = note(), text = `Ça tourne : encore ${Math.max(0, Math.ceil(left))} s`;
      if (s && s.textContent !== text) s.textContent = text;
      if (left <= 0) stop(true);
    });
    render();
  }
  /** Fin de la prise ; kept = on garde la vidéo. */
  function stop(kept) {
    if (!take) return;
    take.keep = kept;
    office.onFrame(null);
    const { recorder } = take;
    if (recorder.state !== "inactive") recorder.stop();
    else if (!take.start) return recorder.onstop();
    take.late ??= setTimeout(() => recorder.onstop(), 6000); // au cas où le navigateur ne dirait jamais que c'est fini
  }

  function open() {
    if (on) return;
    back = holdFocus();
    onOpen();
    on = true, hour = null;
    document.body.classList.add("photographing");
    el.hidden = false;
    office.setDiscreet(look.hide), scene.classList.toggle("bare", look.hide);
    render(), layout();
    el.querySelector('[data-ph="photo"]')?.focus({ preventScroll: true });
  }
  function close() {
    if (!on) return;
    stop(false);
    on = false;
    const inside = el.contains(document.activeElement);
    document.body.classList.remove("photographing");
    el.hidden = frame.hidden = true;
    for (const node of [scene, frame]) node.removeAttribute("style");
    scene.classList.remove("bare"), office.setDiscreet(false);
    if (hour !== null) clock.dispatchEvent(new Event("change")); // retour à l'heure choisie dans les réglages
    onClose();
    if (inside) back();
  }
  const update = () => {
    keep(), office.setDiscreet(look.hide), scene.classList.toggle("bare", look.hide), layout();
  };

  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (b?.dataset.phFormat && !take) (look.format = b.dataset.phFormat), render(), update();
    else if (b?.dataset.ph === "close") close();
    else if (b?.dataset.ph === "photo") photo();
    else if (b?.dataset.ph === "video") video();
  });
  el.addEventListener("input", (e) => {
    if (!("phHour" in e.target.dataset)) return;
    hour = Number(e.target.value), office.setHour(hour);
    el.querySelector(".ph-hour b").textContent = hourText(hour);
    e.target.setAttribute("aria-valuetext", hourText(hour));
  });
  el.addEventListener("change", (e) => {
    const { phLook, phPlace } = e.target.dataset;
    if (phLook) (look[phLook] = e.target.checked), update();
    if (phPlace !== undefined && e.target.value) office.goTo(e.target.value);
  });
  // Un clic sur la scène cadre : il n'ouvre pas la fiche d'un agent.
  for (const type of ["click", "dblclick"]) scene.addEventListener(type, (e) => on && !office.walking && type === "click" && e.stopPropagation(), true);
  document.addEventListener("visibilitychange", () => document.hidden && take && (stop(false), toast("Vidéo annulée : l’onglet doit rester affiché pendant qu’elle tourne.", false)));
  new ResizeObserver(layout).observe(stage);

  return {
    open, close, photo,
    toggle: () => (on ? close() : open()),
    /** Le lieu a changé, ou la personne a repris le cadrage. */
    sync() {
      const s = on && el.querySelector("[data-ph-place]");
      if (s) s.value = office.place ?? "";
    },
    get active() {
      return on;
    },
  };
}
