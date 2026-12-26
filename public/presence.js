// Quelqu'un est-il là ? La page le dit au serveur, qui lit Multica moins souvent quand personne ne regarde :
//  - « idle » : page affichée, mais aucun geste depuis dix minutes ;
//  - « calm » : page cachée depuis cinq minutes.
// Au premier geste, elle le dit aussitôt, et le serveur relit tout.
const IDLE = 10 * 60_000, HIDDEN = 5 * 60_000;

/** onChange() : l'état a changé. */
export function createPresence({ onChange, now = () => performance.now(), root = globalThis, page = document }) {
  let state = "here", touched = now(), hiddenAt = page.hidden ? now() : null, timer = 0;
  function set(next) {
    if (next === state) return;
    state = next, onChange();
  }
  /** Regarde où l'on en est, puis dort jusqu'à la prochaine échéance : un geste ne coûte qu'une heure notée. */
  function check() {
    clearTimeout(timer);
    const t = now(), idle = touched + IDLE - t, away = hiddenAt === null ? Infinity : hiddenAt + HIDDEN - t;
    set(away <= 0 ? "calm" : idle <= 0 ? "idle" : "here");
    const next = Math.min(...[idle, away].filter((ms) => ms > 0));
    if (next < Infinity) timer = setTimeout(check, next + 50);
  }
  const touch = () => {
    touched = now();
    if (state !== "here") check();
  };
  for (const type of ["pointerdown", "pointermove", "wheel", "keydown", "touchstart", "focus"]) root.addEventListener(type, touch, { capture: true, passive: true });
  page.addEventListener("visibilitychange", () => {
    hiddenAt = page.hidden ? now() : null;
    if (!page.hidden) touched = now(); // on revient sur la page : c'est un geste
    check();
  });
  check();
  return {
    get state() {
      return state;
    },
  };
}
