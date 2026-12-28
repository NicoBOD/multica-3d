// Rythme d'affichage : fluide quand on bouge la caméra, plus lent quand on regarde sans toucher, au
// ralenti quand la fenêtre n'est plus utilisée. C'est ce qui économise le plus de processeur et de
// carte graphique : une image qu'on ne dessine pas ne coûte rien.

const TOUCH = 1000, LOOK = 60_000, SLEEP = 600_000; // durées d'effet d'un geste, en millisecondes

/** Mise en veille, en minutes sans geste (0 : jamais). L'image reste affichée, plus rien n'est dessiné. */
export const DOZE_KEY = "painel-veille";
export const DOZES = { 0: "Jamais", 1: "Après 1 minute", 5: "Après 5 minutes", 15: "Après 15 minutes" };
export const dozeOf = (v) => (Object.hasOwn(DOZES, v ?? "") ? Number(v) : 5);
export const dozeMs = (v) => dozeOf(v) * 60_000;

/**
 * États : « active » (geste ou caméra en mouvement), « calm » (on regarde), « away » (autre fenêtre
 * au premier plan), « asleep » (rien depuis dix minutes), « veille » (rien depuis le délai choisi).
 */
export function createPace() {
  let touched = -Infinity, seen = 0, focused = true, refresh = 1000 / 60, known = false, last = -Infinity, previous = null;
  const gaps = [];
  /** Écart entre deux images : un nombre entier de rafraîchissements de l'écran, pour éviter les à-coups. */
  const every = (fps) => Math.max(1, Math.round(1000 / fps / refresh)) * refresh;
  return {
    /** Un geste : clic, molette, clavier, glisser. */
    touch: (now) => (touched = seen = now),
    /** Un signe de présence : la souris passe sur la page. */
    notice: (now) => (seen = now),
    focus: (on, now) => ((focused = on), on && (seen = now)),
    state(now, moving = false, doze = 0) {
      if (moving || now - touched < TOUCH) return "active";
      if (doze && now - seen >= doze) return "veille";
      if (now - seen > SLEEP) return "asleep";
      return focused || now - seen < LOOK ? "calm" : "away";
    },
    /** Durée d'une image de l'écran (6,9 ms à 144 Hz), déduite des rappels successifs. */
    beat(now) {
      if (previous !== null && now - previous > 2 && now - previous < 40) {
        gaps.push(now - previous);
        if (gaps.length >= 24) (refresh = gaps.sort((a, b) => a - b)[6]), (known = true), (gaps.length = 0);
      }
      previous = now;
    },
    /** Après une pause, l'écart avec l'image précédente ne dit plus rien de l'écran. */
    rest: () => (previous = null),
    /** Temps à attendre avant la prochaine image, pour fps images par seconde (0 : tout de suite). */
    wait: (now, fps) => Math.max(0, last + every(fps) - now - refresh * 0.5),
    every,
    /** Image dessinée. early = un peu en avance sur son tour : la suivante garde le rythme prévu. */
    drawn: (now, fps, early = false) => (last = early ? last + every(fps) : now),
    get refresh() {
      return refresh;
    },
    /** Vrai quand l'écran a été mesuré (une trentaine d'images, à l'ouverture). */
    get known() {
      return known;
    },
  };
}

/**
 * Boucle d'affichage. rates() = images par seconde pour chaque état ; moving() = la caméra bouge ;
 * draw(state, every) dessine (every = durée visée d'une image, en millisecondes). Entre deux images lentes, la page dort vraiment (minuterie), au lieu d'être
 * réveillée 144 fois par seconde pour rien. sleepAfter() = délai sans geste avant la veille, en ms (0 : jamais) ;
 * en veille, la boucle s'arrête tout à fait jusqu'au prochain geste. onDoze(oui) le dit à la page.
 */
export function createLoop({ host, rates, moving, draw, sleepAfter = () => 0, onDoze = () => {} }) {
  const pace = createPace();
  let timer = 0, raf = 0, on = true, woken = false, dozing = false;
  const doze = (now) => dozing !== now && ((dozing = now), onDoze(now));
  const next = () => {
    if (on && !raf && !timer) raf = requestAnimationFrame(frame);
  };
  /** Prochaine image dans wait millisecondes (comptées depuis now) : on dort, puis on se réveille juste avant. */
  function sleep(wait, now) {
    if (!pace.known || wait <= pace.refresh * 0.5) return next();
    pace.rest();
    timer = setTimeout(() => ((timer = 0), (woken = true), next()), Math.max(0, now + wait - pace.refresh * 0.3 - performance.now()));
  }
  function frame(now) {
    raf = 0;
    if (!on) return;
    pace.beat(now);
    const state = pace.state(now, moving(), sleepAfter());
    if (state === "veille") return pace.rest(), void doze(true); // la dernière image reste à l'écran
    const fps = rates()[state], wait = pace.wait(now, fps);
    // Au réveil, le navigateur donne parfois l'heure du rafraîchissement d'avant : c'est quand même la bonne image.
    const early = woken && wait > 0 && wait <= pace.refresh;
    woken = false;
    if (wait > 0 && !early) return sleep(wait, now);
    pace.drawn(now, fps, early);
    sleep(pace.wait(now, fps), now); // avant le dessin : une erreur dans une image n'arrête pas la boucle
    draw(state, pace.every(fps));
  }
  function kick() {
    if (dozing) doze(false), pace.rest(), next();
    else if (timer) clearTimeout(timer), (timer = 0), next();
  }
  /** Un geste n'attend pas la fin de la pause. */
  function wake() {
    pace.touch(performance.now());
    kick();
  }
  /** La souris passe : on sort du ralenti sans attendre. */
  function look() {
    const now = performance.now(), slow = pace.state(now);
    pace.notice(now);
    if (dozing || slow === "away" || slow === "asleep") kick();
  }
  for (const type of ["pointerdown", "wheel", "keydown", "touchmove"]) addEventListener(type, wake, { capture: true, passive: true });
  addEventListener("pointermove", (e) => (e.buttons && host.contains(e.target) ? wake() : look()), { capture: true, passive: true });
  addEventListener("focus", () => (pace.focus(true, performance.now()), kick()));
  addEventListener("blur", () => pace.focus(false, performance.now()));
  // On revient sur l'onglet : c'est un signe de présence.
  addEventListener("visibilitychange", () => !document.hidden && look());
  pace.notice(performance.now());
  pace.focus(document.hasFocus(), performance.now());
  next();
  return {
    wake,
    pause(stop) {
      on = !stop;
      if (stop) cancelAnimationFrame(raf), clearTimeout(timer), (raf = timer = 0), doze(false);
      else wake(), next();
    },
  };
}
