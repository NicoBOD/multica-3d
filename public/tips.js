// Les explications : au survol, au clavier (Tab), ou au doigt avec « Explique-moi ».
// Une seule bulle pour toute la page et une seule écoute ; les textes (tips-data.js) n'arrivent qu'au premier besoin.
import { keep, kept } from "./kept.js";

const KEY = "painel-explications";
export const TIP_MODES = { partout: "Partout", icones: "Sur les icônes", jamais: "Jamais" };
export const tipMode = () => (Object.hasOwn(TIP_MODES, kept(KEY) ?? "") ? kept(KEY) : "partout");
export const setTipMode = (v) => keep(KEY, Object.hasOwn(TIP_MODES, v) ? v : "partout");

const WAIT = 500, WARM = 700; // une bulle vient de se fermer : la suivante s'ouvre aussitôt
const ACTS = "button, a, summary, select, input, textarea, label, [role=tab], [role=button], [role=option], [data-tip]";

/** Le texte d'un élément : le sien, puis celui de ce qui l'entoure. data = { TIPS, WHERE } de tips-data.js. */
export function tipOf(el, { TIPS, WHERE }, stop = null) {
  for (let at = el; at && at !== stop && at.matches; at = at.parentElement) {
    const key = at.dataset?.tip ?? WHERE.find(([, where]) => at.matches(where))?.[0];
    if (key && Object.hasOwn(TIPS, key)) return { el: at, key, ...TIPS[key] };
    // À défaut, ce que l'élément disait déjà de lui-même.
    const own = at.getAttribute("title") || at.dataset?.said;
    if (own) return { el: at, key: null, name: "", text: own };
    if (at.matches("dialog, main, header.topbar")) break;
  }
  return null;
}
/** Un bouton sans texte visible : c'est là qu'une explication aide le plus. */
export const wordless = (el) => !(el.innerText ?? el.textContent ?? "").trim();

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** here() = la clé de l'écran affiché, pour ce qui n'a pas d'explication à lui. */
export function createTips({ button, here, load = () => import("./tips-data.js") }) {
  let data = null, bubble = null, bar = null, shown = null, over = null, timer = null, closedAt = 0, asking = false;
  const ready = () => (data ? Promise.resolve(data) : load().then((m) => (data = m)));

  function draw(t) {
    if (!bubble) {
      bubble = Object.assign(document.createElement("div"), { id: "tip", className: "tip" });
      bubble.setAttribute("role", "tooltip");
      bubble.popover = "manual"; // au-dessus de tout, même d'une fenêtre ouverte
      document.body.append(bubble);
      // La bulle reste lisible quand la souris passe dessus.
      bubble.addEventListener("pointerenter", () => clearTimeout(timer));
      bubble.addEventListener("pointerleave", () => asking || hide());
    }
    bubble.innerHTML = `${t.name ? `<b>${esc(t.name)}${t.keys ? `<kbd>${esc(t.keys)}</kbd>` : ""}</b>` : ""}<span>${esc(t.text)}</span>${t.note ? `<em>${esc(t.note)}</em>` : ""}`;
  }
  function place(el) {
    const r = el.getBoundingClientRect(), b = bubble.getBoundingClientRect(), W = innerWidth, H = innerHeight, gap = 8;
    // Un grand cadre (la scène) : la bulle se pose en bas, sans chercher un bord.
    if (r.height > H * 0.5) return (bubble.style.left = `${(W - b.width) / 2}px`), void (bubble.style.top = `${H - b.height - 90}px`);
    const under = r.bottom + gap + b.height <= H - 4, y = under ? r.bottom + gap : Math.max(4, r.top - gap - b.height);
    bubble.style.left = `${Math.round(Math.min(Math.max(6, r.left + r.width / 2 - b.width / 2), W - b.width - 6))}px`;
    bubble.style.top = `${Math.round(y)}px`;
  }
  /** Le « title » du navigateur ferait une deuxième bulle : il se tait tant que la nôtre est là. */
  function hush(el) {
    const list = [];
    for (let at = el; at?.getAttribute; at = at.parentElement) if (at.hasAttribute("title")) {
      list.push([at, at.getAttribute("title")]);
      at.dataset.said = at.getAttribute("title");
      if (!at.hasAttribute("aria-label") && wordless(at)) at.setAttribute("aria-label", at.dataset.said);
      at.removeAttribute("title");
    }
    return () => {
      for (const [at, title] of list) {
        if (!at.hasAttribute("title")) at.setAttribute("title", title);
        delete at.dataset.said;
      }
    };
  }
  function show(t, from = t.el) {
    hide();
    draw(t);
    const loud = hush(from);
    bubble.showPopover?.();
    bubble.classList.add("on");
    place(t.el);
    const was = t.el.getAttribute("aria-describedby");
    t.el.setAttribute("aria-describedby", [was, "tip"].filter(Boolean).join(" "));
    if (asking) t.el.classList.add("tip-lit");
    shown = { el: t.el, undo: () => (loud(), was ? t.el.setAttribute("aria-describedby", was) : t.el.removeAttribute("aria-describedby"), t.el.classList.remove("tip-lit")) };
  }
  function hide() {
    clearTimeout(timer);
    if (!shown) return;
    shown.undo();
    shown = null;
    closedAt = Date.now();
    bubble.classList.remove("on");
    bubble.hidePopover?.();
  }
  /** Montre l'explication d'un élément s'il en a une et si le réglage le permet. */
  async function offer(el, still) {
    const t = tipOf(el, await ready());
    if (!t || !still() || asking || shown?.el === t.el) return;
    const mode = tipMode();
    // « title » d'origine : le navigateur s'en charge déjà quand nos bulles sont coupées.
    if (mode === "jamais" || (mode === "icones" && !wordless(t.el))) return;
    show(t, el);
  }

  // ---------- souris et clavier ----------
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch" || asking || tipMode() === "jamais") return;
    const el = e.target.closest?.(ACTS);
    if (el === over || (bubble && bubble.contains(e.target))) return;
    over = el;
    clearTimeout(timer);
    if (shown && !shown.el.contains(e.target)) timer = setTimeout(hide, 120); // le temps d'atteindre la bulle
    if (!el || e.buttons) return;
    timer = setTimeout(() => (shown && !shown.el.contains(el) && hide(), offer(el, () => over === el && el.isConnected)), shown || Date.now() - closedAt < WARM ? 90 : WAIT);
  }, { passive: true });
  document.addEventListener("pointerdown", (e) => asking || bubble?.contains(e.target) || ((over = e.target.closest?.(ACTS)), hide()), { capture: true, passive: true });
  document.addEventListener("focusin", (e) => {
    if (asking || !e.target.matches?.(":focus-visible") || e.target.matches("textarea, select, input:not([type=checkbox], [type=radio], [type=range])")) return;
    hide();
    offer(e.target, () => document.activeElement === e.target);
  });
  document.addEventListener("focusout", () => asking || hide());
  addEventListener("scroll", () => asking || hide(), { capture: true, passive: true });
  addEventListener("blur", hide);

  // ---------- « Explique-moi » : l'élément touché s'explique au lieu d'agir ----------
  const free = (e) => bar?.contains(e.target) || button.contains(e.target) || bubble?.contains(e.target);
  // Un bouton éteint n'envoie pas de clic : c'est pourtant lui qu'on veut comprendre.
  const dimmed = (e) => document.elementsFromPoint?.(e.clientX, e.clientY).find((x) => x.closest?.(":disabled"));
  const block = (e) => free(e) || (e.type !== "pointerdown" && e.preventDefault(), e.stopImmediatePropagation());
  async function explain(e) {
    if (free(e)) return;
    const dim = e.clientX || e.clientY ? dimmed(e) : null, aim = dim ?? e.target;
    if (e.type === "pointerup" && !dim) return block(e);
    block(e);
    const d = await ready();
    if (!asking) return;
    const own = tipOf(aim, d), at = own?.el ?? aim.closest(ACTS);
    const page = d.TIPS[here()];
    if (own) show(own, aim);
    else if (page) show({ el: at ?? aim, ...page }, aim);
  }
  const escape = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault(), e.stopImmediatePropagation();
    ask(false);
  };
  function ask(on = !asking) {
    if (on === asking) return;
    hide();
    asking = on;
    button.setAttribute("aria-pressed", String(on));
    document.documentElement.classList.toggle("asking", on);
    if (!bar) {
      bar = Object.assign(document.createElement("div"), { className: "ask-bar", hidden: true });
      bar.setAttribute("role", "status");
      bar.popover = "manual";
      document.body.append(bar);
      bar.addEventListener("click", (e) => e.target.closest("button") && ask(false));
    }
    bar.hidden = !on;
    bar.innerHTML = on ? `<span><b>Explique-moi est activé.</b> Touche un élément : son rôle s’affiche, rien ne se lance.</span><button type="button">Arrêter</button>` : "";
    on ? bar.showPopover?.() : bar.hidePopover?.();
    // Sur la fenêtre, avant tout le reste de la page.
    const wire = on ? "addEventListener" : "removeEventListener";
    for (const type of ["click", "pointerup"]) window[wire](type, explain, true);
    for (const type of ["pointerdown", "mousedown", "mouseup", "dblclick", "contextmenu", "submit"]) window[wire](type, block, true);
    window[wire]("keydown", escape, true);
    if (on) ready();
  }
  button.addEventListener("click", () => ask());
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && shown) return hide(); // et Échap garde son effet habituel
    if (e.key === "F1") e.preventDefault(), ask();
  });
  return { ask, hide, get asking() { return asking; } };
}
