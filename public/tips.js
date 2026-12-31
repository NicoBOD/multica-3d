// Les explications : au survol, au clavier (Tab), ou au doigt avec « Explique-moi ».
// Une seule bulle pour toute la page et une seule écoute ; les textes (tips-data.js) n'arrivent qu'au premier besoin.
import { icon } from "./icons.js";
import { keep, kept } from "./kept.js";

const KEY = "painel-explications";
export const TIP_MODES = { partout: "Partout", icones: "Sur les icônes", jamais: "Jamais" };
export const tipMode = () => (Object.hasOwn(TIP_MODES, kept(KEY) ?? "") ? kept(KEY) : "partout");
export const setTipMode = (v) => keep(KEY, Object.hasOwn(TIP_MODES, v) ? v : "partout");

const WAIT = 500, WARM = 700; // une bulle vient de se fermer : la suivante s'ouvre aussitôt
const ACTS = "button, a, summary, select, input, textarea, label, [role=tab], [role=button], [role=option], [data-tip]";

const STACKS = ".menu, .settings-pop, .x-pop, .q-opts, ul, ol"; // des lignes l'une sous l'autre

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

/** Au doigt, une fenêtre ouverte cache le bouton « Explique-moi » de la barre : elle a le sien, à côté de sa croix. */
export const ASK = `<button type="button" class="icon-btn ask-here" data-explain data-tip="explique" aria-label="Explique-moi">${icon("circle-question-mark")}</button>`;

/** here() = la clé de l'écran affiché, pour ce qui n'a pas d'explication à lui. */
export function createTips({ button, here, load = () => import("./tips-data.js") }) {
  let data = null, bubble = null, bar = null, shown = null, over = null, timer = null, watch = null, closedAt = 0, asking = false, tabbed = false, byKey = false; // tabbed : la touche Tab vient de servir ; byKey : la bulle vient du clavier
  const ready = () => (data ? Promise.resolve(data) : load().then((m) => (data = m)));

  /** Une fenêtre ouverte éteint tout ce qui est dehors : la bulle et le bandeau y entrent avec elle. */
  const room = () => [...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body;
  function draw(t) {
    if (!bubble) {
      bubble = Object.assign(document.createElement("div"), { id: "tip", className: "tip" });
      bubble.setAttribute("role", "tooltip");
      bubble.popover = "manual"; // au-dessus de tout ; la souris passe au travers (entries.css), sauf pendant « Explique-moi »
    }
    if (bubble.parentElement !== room()) room().append(bubble);
    bubble.innerHTML = `${t.name ? `<b>${esc(t.name)}${t.keys ? `<kbd>${esc(t.keys)}</kbd>` : ""}</b>` : ""}<span>${esc(t.text)}</span>${t.note ? `<em>${esc(t.note)}</em>` : ""}`;
  }
  function place(el) {
    const r = el.getBoundingClientRect(), b = bubble.getBoundingClientRect(), W = innerWidth, H = innerHeight, gap = 8;
    // Un grand cadre (la scène) : la bulle se pose en bas, sans chercher un bord.
    if (r.height > H * 0.5) return (bubble.style.left = `${(W - b.width) / 2}px`), void (bubble.style.top = `${H - b.height - 90}px`);
    // Dans un menu ou une liste, elle se pose à côté : dessous, elle cacherait la ligne suivante.
    const side = asking ? null : el.closest(STACKS)?.getBoundingClientRect();
    if (side) {
      const x = side.right + gap + b.width <= W - 6 ? side.right + gap : side.left - gap - b.width;
      if (x >= 6) return (bubble.style.left = `${Math.round(x)}px`), void (bubble.style.top = `${Math.round(Math.min(Math.max(4, r.top), H - b.height - 4))}px`);
    }
    let under = r.bottom + gap;
    // Elle ne couvre pas « Arrêter ».
    const stop = asking ? bar.getBoundingClientRect() : null;
    if (stop && under < stop.bottom && under + b.height > stop.top) under = r.bottom <= stop.top ? stop.bottom + gap : under;
    const y = under + b.height <= H - 4 ? under : Math.max(4, r.top - gap - b.height);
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
    byKey = false;
    draw(t);
    const loud = hush(from);
    bubble.showPopover?.();
    bubble.classList.add("on");
    place(t.el);
    const was = t.el.getAttribute("aria-describedby");
    t.el.setAttribute("aria-describedby", [was, "tip"].filter(Boolean).join(" "));
    if (asking) t.el.classList.add("tip-lit");
    // L'élément a pu être redessiné : sa bulle ne reste pas seule, posée sur un bouton.
    watch = setInterval(() => t.el.isConnected || hide(), 300);
    shown = { el: t.el, undo: () => (loud(), was ? t.el.setAttribute("aria-describedby", was) : t.el.removeAttribute("aria-describedby"), t.el.classList.remove("tip-lit")) };
  }
  function hide() {
    clearTimeout(timer);
    if (!shown) return;
    clearInterval(watch);
    shown.undo();
    shown = null;
    closedAt = Date.now();
    bubble.classList.remove("on");
    bubble.hidePopover?.();
  }
  /** Montre l'explication d'un élément s'il en a une et si le réglage le permet. */
  async function offer(el, still, key = false) {
    const t = tipOf(el, await ready());
    if (!t || !still() || asking || shown?.el === t.el) return;
    const mode = tipMode();
    // « title » d'origine : le navigateur s'en charge déjà quand nos bulles sont coupées.
    if (mode === "jamais" || (mode === "icones" && !wordless(t.el))) return;
    show(t, el);
    byKey = key;
  }

  // ---------- souris et clavier ----------
  document.addEventListener("pointerover", (e) => {
    if (e.pointerType === "touch" || asking || tipMode() === "jamais") return;
    const el = e.target.closest?.(ACTS);
    if (el === over) return;
    over = el;
    clearTimeout(timer);
    if (!el || e.buttons) return void (shown && !shown.el.contains(e.target) && (timer = setTimeout(hide, 120)));
    timer = setTimeout(() => (shown && !shown.el.contains(el) && hide(), offer(el, () => over === el && el.isConnected)), shown || Date.now() - closedAt < WARM ? 90 : WAIT);
  }, { passive: true });
  document.addEventListener("pointerdown", (e) => ((tabbed = false), asking) || bubble?.contains(e.target) || ((over = e.target.closest?.(ACTS)), hide()), { capture: true, passive: true });
  // Le focus que la page donne elle-même (une fenêtre qui s'ouvre) n'est pas une demande d'explication.
  document.addEventListener("keydown", (e) => (tabbed = e.key === "Tab"), { capture: true, passive: true });
  document.addEventListener("focusin", (e) => {
    const asked = tabbed;
    tabbed = false;
    if (!asked || asking || e.target.matches?.('[tabindex="-1"]') || !e.target.matches?.(":focus-visible") || e.target.matches("textarea, select, input:not([type=checkbox], [type=radio], [type=range])")) return;
    hide();
    offer(e.target, () => document.activeElement === e.target, true);
  });
  document.addEventListener("focusout", () => asking || hide());
  addEventListener("scroll", () => asking || hide(), { capture: true, passive: true });
  addEventListener("blur", hide);

  // ---------- « Explique-moi » : l'élément touché s'explique au lieu d'agir ----------
  const free = (e) => bar?.contains(e.target) || button.contains(e.target) || e.target.closest?.("[data-explain]") || bubble?.contains(e.target);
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
      bar.addEventListener("click", (e) => e.target.closest("button") && ask(false));
    }
    bar.hidden = !on;
    bar.innerHTML = on ? `<span><b>Explique-moi est activé.</b> Touche un élément : son rôle s’affiche, rien ne se lance.</span><button type="button">Arrêter</button>` : "";
    // Il prend sa place sous la barre du haut, sans rien cacher ; dans une fenêtre, il se pose en haut.
    if (on) room() === document.body ? document.querySelector("main").before(bar) : room().append(bar);
    // Sur la fenêtre, avant tout le reste de la page.
    const wire = on ? "addEventListener" : "removeEventListener";
    for (const type of ["click", "pointerup"]) window[wire](type, explain, true);
    for (const type of ["pointerdown", "mousedown", "mouseup", "dblclick", "contextmenu", "submit"]) window[wire](type, block, true);
    window[wire]("keydown", escape, true);
    if (on) ready();
  }
  button.addEventListener("click", () => ask());
  document.addEventListener("click", (e) => e.target.closest?.("[data-explain]") && ask());
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && shown) return hide(); // et Échap garde son effet habituel
    if (e.key === "F1") e.preventDefault(), ask();
  });
  // Ouverte au clavier, la bulle cache ce qu'on veut lire : un premier Échap ne retire qu'elle, le suivant ferme la fenêtre.
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && shown && byKey && !asking) e.preventDefault(), e.stopImmediatePropagation(), hide();
  }, true);
  return { ask, hide, get asking() { return asking; } };
}
