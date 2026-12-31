// La petite fiche d'un chat : son nom, que l'on peut changer, et de quoi le caresser encore.
import { api } from "./agent-panel.js";
import { icon } from "./icons.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const IDEAS = {
  ville: ["Moka", "Biscuit", "Caramel", "Pépite", "Noisette", "Réglisse", "Praline", "Pixel", "Croûton", "Galet", "Sardine", "Pompon"],
  islam: ["Mishmish", "Zitoun", "Loubia", "Nejma", "Soukkar", "Tmar", "Louz", "Naânaâ", "Qotn", "Bounni", "Zahra", "Noun"],
};
/** Un nom qu'aucun chat ne porte encore. */
export function idea(taken = [], muslim = false, random = Math.random) {
  const all = IDEAS[muslim ? "islam" : "ville"], free = all.filter((n) => !taken.includes(n));
  return (free.length ? free : all)[Math.floor(random() * (free.length || all.length))];
}

/** getName(id), names() = noms donnés, pet(id) = une caresse, mayWrite() = cette personne peut-elle nommer ? */
export function createCatCard({ getName, names, muslim, pet, onChoose, mayWrite, login, toast }) {
  const el = document.createElement("form");
  el.className = "spot-menu cat-card", el.hidden = true;
  el.setAttribute("aria-label", "Fiche du chat");
  document.body.appendChild(el);
  let id = null, back = null; // back : ce qui avait la main, quand la fiche s'ouvre sans la souris

  function render() {
    const name = getName(id), may = mayWrite();
    el.innerHTML = `<button type="button" class="sm-close icon-btn" data-c="close" aria-label="Fermer">${icon("x")}</button>
      <div class="sm-title">${icon("cat")}<b>${esc(name ?? "Un chat sans nom")}</b></div>
      ${may ? `<label class="cat-name-row"><span>Son nom</span><input name="name" maxlength="20" autocomplete="off" value="${esc(name ?? "")}" placeholder="Ex. : ${esc(idea(Object.values(names()), muslim()))}" /></label>` : ""}
      <div class="sm-actions"><button type="button" data-c="pet">${icon("heart")} Caresser</button>
      ${may ? `<button type="button" data-c="idea">${icon("refresh-cw")} Une idée</button><button type="submit" class="primary">${icon("check")} Enregistrer</button>` : `<button type="button" data-c="login">${icon("lock")} Se connecter pour lui donner un nom</button>`}</div>`;
  }
  function close() {
    if (el.hidden) return;
    el.hidden = true, (id = null), onChoose(null);
    if (back?.isConnected) back.focus({ preventScroll: true });
    back = null;
  }
  el.addEventListener("click", (e) => {
    const act = e.target.closest("[data-c]")?.dataset.c;
    if (act === "close") close();
    if (act === "pet") pet(id);
    if (act === "login") close(), login();
    if (act === "idea") (el.elements.name.value = idea([...Object.values(names()), el.elements.name.value], muslim())), el.elements.name.focus();
  });
  el.addEventListener("submit", async (e) => {
    e.preventDefault();
    const field = el.elements.name, cat = id;
    if (!field) return;
    try {
      const { name } = await api("/api/cats", { id: cat, name: field.value });
      names()[cat] = name ?? undefined; // l'affichage n'attend pas la prochaine lecture
      toast(name ? `Il s’appelle ${name}.` : "Ce chat n’a plus de nom.");
      if (id === cat) close(); // un autre chat a pu être ouvert entre-temps
    } catch (err) {
      toast(err.message, false);
    }
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && close());
  document.addEventListener("pointerdown", (e) => !el.hidden && !el.contains(e.target) && e.target.tagName !== "CANVAS" && close());

  return {
    close,
    get open() {
      return !el.hidden;
    },
    /** Ouvre la fiche près du clic, sans jamais cacher le chat. focus : elle prend la main (ouverte au clavier). */
    show(cat, x, y, size = 40, focus = false) {
      if (id !== cat || el.hidden) (id = cat), render();
      el.hidden = false, onChoose(cat);
      const r = el.getBoundingClientRect(), gap = Math.min(innerWidth * 0.3, 24 + size * 1.7);
      el.style.left = `${x + gap + r.width > innerWidth - 10 ? Math.max(10, x - r.width - gap) : x + gap}px`;
      el.style.top = `${Math.max(10, Math.min(y - r.height / 2, innerHeight - r.height - 10))}px`;
      if (focus) (back = document.activeElement), el.querySelector("input, [data-c=pet]").focus();
    },
  };
}
