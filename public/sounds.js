// Fait entendre les sons du bureau (calculés dans soundscape.js) : volume selon la distance de la caméra, silence
// pendant la prière et l'appel. Coupés par défaut ; rien ne démarre avant un clic ou une touche, et tout s'arrête
// vraiment (contexte audio suspendu) quand l'onglet est caché ou que l'on quitte la vue 3D.
import { RATE, SOUNDS, mix } from "./soundscape.js";

const KEY = "painel-sons", LOUD = "painel-sons-volume";
const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    localStorage.setItem(k, v);
  } catch {}
};
export const soundsOn = () => read(KEY) === "oui";
/** Volume choisi, de 0 à 100. */
export const soundsVolume = () => {
  const n = Number(read(LOUD) ?? 60);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 60;
};
/** Gain général : une courbe, car l'oreille compte en rapports. */
export const loudness = (volume) => 1.8 * (volume / 100) ** 1.7;

/** Chaîne de sortie : gain général, puis un limiteur qui empêche toute saturation. */
export function outlet(ctx, volume) {
  const main = ctx.createGain(), limit = ctx.createDynamicsCompressor();
  main.gain.value = loudness(volume);
  limit.threshold.value = -9, limit.knee.value = 6, limit.ratio.value = 16, limit.attack.value = 0.004, limit.release.value = 0.2;
  main.connect(limit).connect(ctx.destination);
  return main;
}

/** ears() = ce que l'oreille perçoit (office.ears) ; visible() = la vue 3D est affichée. */
export function createSounds({ ears, visible }) {
  let ctx = null, main = null, timer = null, call = 0, worker = null, asked = null;
  const waves = new Map(), layers = new Map(); // nom → son prêt ; nom → { gain, pan } branchés

  const playing = () => soundsOn() && visible() && !document.hidden;
  /** Prépare les sons un par un, dans un autre fil quand le navigateur le permet. */
  function prepare(name) {
    if (waves.has(name) || asked) return;
    asked = name;
    if (worker === null) {
      try {
        worker = new Worker("/soundscape.js", { type: "module" });
        worker.onmessage = ({ data }) => keep(data.name, data.wave);
        worker.onerror = () => ((worker = false), here());
      } catch {
        worker = false;
      }
    }
    if (worker) worker.postMessage(name);
    else here();
  }
  /** Sans worker : le même calcul, dans la page. */
  const here = () => asked && setTimeout(() => keep(asked, SOUNDS[asked].make()), 0);
  function keep(name, wave) {
    asked = null;
    const buffer = ctx.createBuffer(1, wave.length, RATE);
    buffer.copyToChannel(wave, 0);
    waves.set(name, buffer);
  }
  function layer(name) {
    if (layers.has(name)) return layers.get(name);
    if (!waves.has(name)) return void prepare(name);
    const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    source.buffer = waves.get(name), source.loop = true;
    gain.gain.value = 0;
    source.connect(gain).connect(pan).connect(main);
    source.start(0, Math.random() * source.buffer.duration);
    layers.set(name, { source, gain, pan, now: 0 });
    return layers.get(name);
  }
  /** Rapproche chaque son de son volume du moment ; un son éteint depuis un moment est débranché. */
  function tick() {
    if (!ctx || ctx.state !== "running") return;
    const want = mix(ears(), { call: performance.now() < call }), t = ctx.currentTime;
    for (const name in want) {
      const { gain, pan } = want[name], on = gain > 0.002;
      const l = on ? layer(name) : layers.get(name);
      if (!l) continue;
      // Le silence de la prière se fait vite ; les autres changements glissent.
      l.gain.gain.setTargetAtTime(on ? gain : 0, t, on ? 0.6 : 0.35), l.pan.pan.setTargetAtTime(pan, t, 0.5);
      if (on) l.quiet = null;
      else if ((l.quiet ??= t) < t - 4) l.source.stop(), l.pan.disconnect(), layers.delete(name);
    }
  }
  /** Met le son en route ou à l'arrêt, selon le réglage, l'onglet et la vue. */
  function sync() {
    if (!ctx) return;
    clearInterval(timer), (timer = null);
    if (!playing()) return void (ctx.state === "running" && ctx.suspend().catch(() => {}));
    ctx.resume().then(tick, () => {});
    timer = setInterval(tick, 400);
  }
  /** Première action de la personne : le navigateur autorise alors le son. */
  function wake() {
    if (!soundsOn() || !globalThis.AudioContext) return;
    if (ctx) return void (ctx.state === "suspended" && playing() && sync()); // une touche sans effet (Maj…) ne suffit pas à l'autoriser
    ctx = new AudioContext({ latencyHint: "playback" });
    main = outlet(ctx, soundsVolume());
    prepare("ronron");
    sync();
  }
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener("visibilitychange", sync);

  // Un chat caressé ronronne ; l'appel à la prière fait taire le reste.
  let purring = 0;
  addEventListener("bureau:chat", () => {
    if (!ctx || ctx.state !== "running" || ctx.currentTime < purring) return;
    if (!waves.has("ronron")) return prepare("ronron");
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = waves.get("ronron"), g.gain.value = SOUNDS.ronron.top;
    s.connect(g).connect(main), s.start();
    purring = ctx.currentTime + s.buffer.duration;
  });
  addEventListener("bureau:appel", (e) => {
    call = e.detail?.on ? performance.now() + (e.detail.seconds ?? 600) * 1000 : 0;
    tick();
  });

  return {
    sync,
    set(on) {
      write(KEY, on ? "oui" : "non");
      wake(), sync();
    },
    setVolume(v) {
      write(LOUD, String(v));
      if (ctx) main.gain.setTargetAtTime(loudness(v), ctx.currentTime, 0.08);
    },
    /** Pour les essais : ce qui joue en ce moment. */
    get state() {
      return { state: ctx?.state ?? "éteint", layers: [...layers.keys()], ready: [...waves.keys()] };
    },
  };
}
