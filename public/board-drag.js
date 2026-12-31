// Prendre une carte et la poser ailleurs : à la souris dès qu'on la tire, au doigt après un appui long.
// Ce module suit le geste et montre la place visée ; il ne décide de rien.

const HOLD = 320, SLACK = 5, EDGE = 56;

/**
 * scroller : la zone qui défile. zones : [data-zone] ; cards : .b-card dans la zone.
 * canDrag(id), begin(id) → { ordered, blocked(zone), label : ce que la carte emporte avec elle }, drop({ id, zone, index }), end().
 */
export function createDrag(root, { canDrag, begin, drop, end }) {
  let g = null, muteClick = 0;
  const line = document.createElement("div");
  line.className = "b-drop";

  function stop(done) {
    if (!g) return;
    clearTimeout(g.timer);
    cancelAnimationFrame(g.frame);
    const was = g;
    g = null;
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    removeEventListener("pointercancel", lost);
    removeEventListener("blur", cancel);
    removeEventListener("keydown", key, true);
    removeEventListener("touchmove", hold);
    if (!was.live) return;
    was.ghost.remove();
    line.remove();
    was.card.classList.remove("lifted");
    document.body.classList.remove("b-dragging");
    root.querySelector(".b-over")?.classList.remove("b-over");
    muteClick = performance.now() + 250;
    const spot = done && was.zone && !was.info.blocked(was.zone) ? { id: was.id, zone: was.zone, index: was.index } : null;
    end(spot);
    if (spot) drop(spot);
  }
  const cancel = () => stop(false);
  // Un second doigt posé puis levé ne doit pas lâcher la carte à la place du premier.
  const up = (e) => e.pointerId === g?.pointer && stop(true), lost = (e) => e.pointerId === g?.pointer && stop(false);
  const key = (e) => e.key === "Escape" && (e.preventDefault(), e.stopPropagation(), stop(false));
  const hold = (e) => g?.live && e.preventDefault(); // la page ne défile pas sous une carte tenue

  function lift() {
    if (!g || g.live) return;
    const r = g.card.getBoundingClientRect();
    g.info = begin(g.id);
    if (!g.info) return stop(false);
    g.live = true;
    g.dx = g.x - r.left;
    g.dy = g.y - r.top;
    g.ghost = g.card.cloneNode(true);
    g.ghost.classList.add("b-ghost");
    g.ghost.removeAttribute("tabindex");
    g.ghost.setAttribute("aria-hidden", "true");
    g.ghost.style.width = `${r.width}px`;
    if (g.info.label) g.ghost.append(Object.assign(document.createElement("b"), { className: "b-load", textContent: g.info.label }));
    document.body.appendChild(g.ghost);
    g.card.classList.add("lifted");
    document.body.classList.add("b-dragging");
    getSelection()?.removeAllRanges();
    step();
  }
  function move(e) {
    if (!g || e.pointerId !== g.pointer) return;
    if (!g.touch && e.buttons === 0) return stop(false); // bouton relâché hors de la fenêtre : on n'a rien vu passer
    g.x = e.clientX;
    g.y = e.clientY;
    const far = Math.hypot(g.x - g.x0, g.y - g.y0);
    if (!g.live && g.touch && far > 10) return stop(false); // le doigt voulait faire défiler
    if (!g.live && !g.touch && far > SLACK) lift();
  }
  function step() {
    if (!g?.live) return;
    g.ghost.style.transform = `translate(${g.x - g.dx}px, ${g.y - g.dy}px) rotate(1.5deg)`;
    aim();
    roll();
    g.frame = requestAnimationFrame(step);
  }
  function aim() {
    const zone = document.elementFromPoint(g.x, g.y)?.closest?.("[data-zone]");
    const over = zone && root.contains(zone) ? zone : null;
    if (over !== g.zone) {
      g.zone?.classList.remove("b-over");
      over?.classList.add("b-over");
      g.zone = over;
      g.index = null;
    }
    if (!over || g.info.blocked(over) || !g.info.ordered) return void line.remove();
    const cards = [...over.querySelectorAll(".b-card:not(.lifted)")];
    let i = cards.findIndex((c) => { const r = c.getBoundingClientRect(); return g.y < r.top + r.height / 2; });
    if (i < 0) i = cards.length;
    if (i === g.index && line.isConnected) return;
    g.index = i;
    const list = over.querySelector(".b-cards");
    list?.insertBefore(line, cards[i] ?? cards.at(-1)?.nextSibling ?? list.firstChild);
  }
  /** Près d'un bord, la zone défile toute seule. */
  function roll() {
    const push = (el, r, axis) => {
      const [a, b, p] = axis === "x" ? [r.left, r.right, g.x] : [r.top, r.bottom, g.y];
      const v = p < a + EDGE ? p - a - EDGE : p > b - EDGE ? p - b + EDGE : 0;
      if (v) el[axis === "x" ? "scrollLeft" : "scrollTop"] += Math.max(-16, Math.min(16, v / 3));
    };
    const main = g.card.closest("[data-pan]") ?? root;
    push(main, main.getBoundingClientRect(), "x");
    const list = g.zone?.querySelector(".b-cards") ?? null;
    if (list && list.scrollHeight > list.clientHeight + 4) push(list, list.getBoundingClientRect(), "y");
    else if (main.scrollHeight > main.clientHeight + 4) push(main, main.getBoundingClientRect(), "y");
  }

  root.addEventListener("pointerdown", (e) => {
    const card = e.target.closest(".b-card");
    if (g || !card || !root.contains(card) || e.button !== 0 || e.target.closest("button, a, input, select")) return;
    if (!canDrag(card.dataset.id)) return;
    const touch = e.pointerType === "touch";
    g = { card, id: card.dataset.id, pointer: e.pointerId, touch, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, live: false, zone: null, index: null };
    if (touch) g.timer = setTimeout(lift, HOLD);
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", lost);
    addEventListener("blur", cancel);
    addEventListener("keydown", key, true);
    addEventListener("touchmove", hold, { passive: false });
  });
  // Le clic qui suit un déplacement n'ouvre pas le ticket.
  root.addEventListener("click", (e) => performance.now() < muteClick && (e.stopPropagation(), e.preventDefault(), (muteClick = 0)), true);
  root.addEventListener("dragstart", (e) => e.target.closest(".b-card") && e.preventDefault());
  root.addEventListener("contextmenu", (e) => g?.live && e.preventDefault());
  return { get active() { return Boolean(g?.live); }, cancel };
}
