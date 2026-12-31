// Images et fichiers : les choisir, les coller ou les glisser ; les envoyer au bureau ; les regarder.
import { icon } from "./icons.js";
import { reach } from "./reach.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const MAX_FILES = 5, MAX_SIZE = 10 * 1024 * 1024;
export const weight = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1).replace(".", ",")} Mo` : n >= 1024 ? `${Math.round(n / 1024)} Ko` : `${n} octets`);
const SHOWN = /^image\/(png|jpe?g|gif|webp)$/;

/** Trie ce qu'on vient d'ajouter : ce qui passe, et la raison pour le reste. */
export function accept(have, more) {
  const ok = [], why = [];
  for (const f of more) {
    if (!f.size) why.push(`« ${f.name} » est vide`);
    else if (f.size > MAX_SIZE) why.push(`« ${f.name} » dépasse 10 Mo`);
    else if (have.length + ok.length >= MAX_FILES) why.push(`${MAX_FILES} fichiers au maximum par message`);
    else if (!have.some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) ok.push(f);
  }
  return { ok, why: [...new Set(why)] };
}

/** Envoie un fichier au bureau et rend son jeton. Le corps est le fichier lui-même : rien n'est chargé en double. */
export async function upload(file) {
  const res = await reach("/api/files", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/octet-stream", "x-painel": "1", "x-file-name": encodeURIComponent(file.name) }, body: file });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error?.replace(/^Échec : /, "") ?? `« ${file.name} » n’a pas pu être envoyé`);
  return json.id;
}
export async function uploadAll(files) {
  const ids = [];
  for (const f of files) ids.push(await upload(f)); // un par un : la mémoire et l'ordre
  return ids;
}

/**
 * Ce qu'un collage apporte : des fichiers, ou null pour laisser coller le texte. Un tableur met les deux, le
 * texte des cellules et leur image ; une capture d'écran n'a pas de texte, un fichier copié n'a que son nom.
 */
export function pasted(files, text = "") {
  const words = text.trim();
  return files.length && !(words && files.every((f) => /^image\.\w+$/.test(f.name) && f.name !== words)) ? files : null;
}

/**
 * Une petite réserve de fichiers reliée à une zone : bouton trombone, collage, glisser-déposer.
 * `tray` reçoit les vignettes ; `drop` est la surface où l'on peut lâcher un fichier. Si elle dure plus que la
 * réserve (la fiche passe d'un ticket à l'autre), appeler `stop()`.
 */
export function createTray({ tray, field, drop, toast, onChange = () => {} }) {
  let files = [];
  const urls = new Map(), alive = new AbortController();
  const input = Object.assign(document.createElement("input"), { type: "file", multiple: true, hidden: true });
  tray.after(input);
  function draw() {
    for (const [f, u] of urls) if (!files.includes(f)) URL.revokeObjectURL(u), urls.delete(f);
    tray.hidden = !files.length;
    tray.innerHTML = files.map((f, k) => {
      if (SHOWN.test(f.type) && !urls.has(f)) urls.set(f, URL.createObjectURL(f));
      return `<span class="tk-file">${urls.has(f) ? `<img src="${urls.get(f)}" alt="" />` : icon("file-text")}<span>${esc(f.name)}<small>${weight(f.size)}</small></span><button type="button" data-off="${k}" aria-label="Retirer ${esc(f.name)}">${icon("x")}</button></span>`;
    }).join("");
    onChange(files);
  }
  function add(more) {
    const { ok, why } = accept(files, [...more]);
    if (why.length) toast(`${why.join(", ")}.`, false);
    if (ok.length) (files = [...files, ...ok]), draw();
  }
  input.addEventListener("change", () => (add(input.files), (input.value = "")));
  tray.addEventListener("click", (e) => {
    const b = e.target.closest("[data-off]");
    if (b) files = files.filter((_, k) => k !== Number(b.dataset.off)), draw(), field?.focus();
  });
  // Une capture collée n'a pas de nom utile : on lui donne la date.
  field?.addEventListener("paste", (e) => {
    const got = pasted([...(e.clipboardData?.files ?? [])], e.clipboardData?.getData("text/plain"));
    if (!got) return;
    e.preventDefault();
    const day = new Date().toLocaleString("sv-SE").replace(/[: ]/g, "-");
    add(got.map((f, k) => (/^image\.\w+$/.test(f.name) ? new File([f], `capture-${day}${k ? `-${k + 1}` : ""}.${f.name.split(".").at(-1)}`, { type: f.type, lastModified: f.lastModified }) : f)));
  });
  if (drop) {
    let depth = 0;
    const show = (on) => drop.classList.toggle("dropping", on);
    // Une zone peut en contenir une autre (la description, dans la fiche) : le fichier va à la plus proche, seule.
    const on = (type, fn) => drop.addEventListener(type, (e) => {
      if (![...(e.dataTransfer?.types ?? [])].includes("Files")) return;
      e.stopPropagation();
      if (type !== "dragleave") e.preventDefault();
      fn(e);
    }, { signal: alive.signal });
    on("dragenter", () => (depth++, show(true)));
    on("dragover", () => {});
    on("dragleave", () => --depth <= 0 && ((depth = 0), show(false)));
    on("drop", (e) => {
      (depth = 0), show(false);
      add(e.dataTransfer.files);
      field?.focus();
    });
  }
  return {
    choose: () => input.click(),
    get files() {
      return files;
    },
    set(list) {
      files = list;
      draw();
    },
    stop() {
      alive.abort(), drop?.classList.remove("dropping");
      for (const u of urls.values()) URL.revokeObjectURL(u);
      urls.clear();
    },
  };
}

/** Les fichiers d'un message : les images en vignettes, le reste à télécharger. */
export function filesHtml(files, text = "") {
  const left = files.filter((f) => !text.includes(f.id)); // celles que le texte montre déjà
  return left.length ? `<div class="tk-files">${left.map((f) => (SHOWN.test(f.type)
    ? `<button type="button" class="md-img" data-ok data-file="${esc(f.id)}" data-name="${esc(f.name)}" title="${esc(f.name)}"><img src="/api/files/${esc(f.id)}" alt="${esc(f.name)}" loading="lazy" /></button>`
    : `<a class="md-file" href="/api/files/${esc(f.id)}?telecharger" download="${esc(f.name)}">${esc(f.name)}${f.size ? `<small>${weight(f.size)}</small>` : ""}</a>`)).join("")}</div>` : "";
}

// ---------- visionneuse ----------
let viewer = null;
/** Une image en grand, avec les autres images de la même fiche au bout des flèches. */
function view(button) {
  const all = [...(button.closest(".issue-detail, .drawer, .x-detail, dialog") ?? document).querySelectorAll(".md-img[data-file]")];
  let at = Math.max(0, all.indexOf(button));
  if (!viewer) {
    viewer = document.createElement("dialog");
    viewer.className = "tk-view";
    document.body.append(viewer);
    viewer.addEventListener("click", (e) => {
      const b = e.target.closest("[data-go]");
      if (b) viewer.go(Number(b.dataset.go));
      else if (!e.target.closest("a, figcaption") && !e.target.matches("img")) viewer.close();
    });
    viewer.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (step) e.preventDefault(), viewer.go(step);
      e.stopPropagation(); // Échap ferme l'image, pas la fiche
    });
  }
  const draw = () => {
    const { file, name } = all[at].dataset;
    viewer.innerHTML = `<figure><img src="/api/files/${esc(file)}" alt="${esc(name)}" /><figcaption><span>${esc(name)}${all.length > 1 ? ` <small>${at + 1} sur ${all.length}</small>` : ""}</span>
      <a href="/api/files/${esc(file)}?telecharger" download="${esc(name)}">${icon("download")} Télécharger</a><button type="button" data-close>${icon("x")} Fermer</button></figcaption></figure>
      ${all.length > 1 ? `<button type="button" class="prev" data-go="-1" aria-label="Image précédente">${icon("arrow-left")}</button><button type="button" class="next" data-go="1" aria-label="Image suivante">${icon("arrow-right")}</button>` : ""}`;
    viewer.querySelector("[data-close]").addEventListener("click", () => viewer.close());
  };
  viewer.go = (n) => ((at = (at + n + all.length) % all.length), draw(), viewer.querySelector(n > 0 ? ".next" : ".prev")?.focus());
  draw();
  viewer.showModal();
  viewer.querySelector("[data-close]").focus();
}
if (typeof document !== "undefined") {
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".md-img[data-file]");
    if (b) e.preventDefault(), view(b);
  });
  // Une image que Multica ne rend pas (effacée, trop grosse, format inconnu) : un lien, pas un cadre cassé.
  document.addEventListener("error", (e) => {
    const b = e.target.closest?.(".md-img[data-file]");
    if (b) b.outerHTML = `<a class="md-file" href="/api/files/${esc(b.dataset.file)}?telecharger" download="${esc(b.dataset.name)}">${esc(b.dataset.name || "Image")}<small>aperçu impossible</small></a>`;
  }, true);
}
