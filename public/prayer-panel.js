// Mode muslim : pastille « prochaine prière » au-dessus de la scène, et son panneau (heures du jour,
// date hégirienne, scènes à voir tout de suite, ville, décorations, appel à la prière).
import { api } from "./agent-panel.js";
import { icon } from "./icons.js";
import { LOCALE, TZ, tzOffset } from "./locale.js";
import { METHODS, PLACES, PRAYERS, civil, hijri, hijriText, seasonOf } from "./prayer.js";
import { canSee } from "./readonly.js";
import { MINUTES, IDS, cleanReminder, reminderAt } from "./reminder.js";
import { PHASES, PREVIEWS, settings } from "./rites.js";
import { today as verseToday } from "./verse.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (t, tz) => new Date(t + tzOffset(tz, t)).toLocaleTimeString(LOCALE, { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
const until = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
const SILENT = "Appel muet : clique une fois dans la page";
/** Secondes de retard permises à une annonce : un onglet caché n'est parfois réveillé qu'une fois par minute. */
const LATE = 120;
/** Le navigateur refuse tout son tant que personne n'a cliqué dans la page. */
const mute = () => settings.sound && globalThis.navigator?.userActivation?.hasBeenActive === false;
const CLOCK_ICON = { fajr: "sunrise", dhuhr: "sun", asr: "sun", maghrib: "sunset", isha: "moon", aid: "star" };

/** Prochain ramadan : nombre de jours et date, ou null si c'est maintenant. */
function nextRamadan(now, place, shift) {
  const { y, m, d } = civil(now, place.tz);
  for (let n = 0; n < 390; n++) {
    if (seasonOf(hijri({ y, m, d: d + n }, shift)) !== "ramadan") continue;
    return n ? { days: n, date: new Date(Date.UTC(y, m - 1, d + n)).toLocaleDateString(LOCALE, { timeZone: "UTC", day: "numeric", month: "long" }) } : null;
  }
  return null;
}

export function createPrayerPanel(el, { office, toast, onShow, onPlace = () => {}, onVerse = () => {}, onCalendar = () => {}, onReminder = () => {}, getAuth = () => null }) {
  const rites = office.rites, sound = createCall({ onChange: () => (sound.playing || endCall(), sync()) }), remind = createReminders({ getAuth, toast, onChange: () => (sync(), onReminder(remind.conf)) });
  let open = false, own = false, sig = "", tried = "", endCall = () => {};
  el.innerHTML = `<button type="button" class="pr-pill" aria-expanded="false" aria-controls="prayer-panel"></button>
    <button type="button" class="pr-see" hidden>${icon("eye")}<span>Voir</span></button>
    <section id="prayer-panel" class="pr-panel" aria-label="Heures de prière" hidden></section>`;
  const pill = el.querySelector(".pr-pill"), see = el.querySelector(".pr-see"), box = el.querySelector(".pr-panel");

  function drawPill(s) {
    const now = Date.now(), n = s.next, soon = s.preview ? "Aperçu" : `${esc(n.label)} dans ${until(n.at - now)}`;
    const own = { couscous: "soup", cercle: "book-open" }[s.phase]; // pas une prière : on dit aussi quand vient la prochaine
    const html = own
      ? `${icon(own)}<b>${esc(PHASES[s.phase])}</b><span>${soon}</span>`
      : s.phase
      ? `${icon(s.where === "ablutions" ? "droplets" : s.where === "table" ? "sunset" : "mosque")}<b>${esc(s.prayer.label)}</b><span>${esc(PHASES[s.phase])}</span>`
      : `${icon("mosque")}<b>${esc(n.label)} ${clock(n.at, s.place.tz)}</b><span>dans ${until(n.at - now)}</span><span class="pr-hijri">${esc(hijriText(s.hijri))}</span>`;
    const full = html + (mute() ? `${icon("volume-x")}<span class="sr-only">${SILENT}</span>` : "");
    if (pill.dataset.html !== full) (pill.innerHTML = full), (pill.dataset.html = full), (pill.title = mute() ? SILENT : "");
    pill.classList.toggle("now", Boolean(s.phase));
    see.hidden = !s.phase;
  }

  const option = (v, label, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(label)}</option>`;
  function draw(s) {
    const now = Date.now(), { place, shift } = settings, tz = place.tz;
    const greg = new Date(now + tzOffset(tz, now)).toLocaleDateString(LOCALE, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
    const ramadan = s.season === "ramadan" ? null : nextRamadan(now, place, shift), feast = { ramadan: "Ramadan moubarak", fitr: "Aïd moubarak", adha: "Aïd moubarak" }[s.season];
    const gap = (tzOffset(tz, now) - tzOffset(TZ, now)) / 3_600_000;
    const row = (p) => {
      const current = !s.preview && s.prayer?.id === p.id, next = (!s.phase || s.phase === "cercle") && s.next.at === p.at, past = p.at < now && !current;
      return `<li class="${current ? "current" : next ? "next" : past ? "past" : ""}"${current ? ' aria-current="true"' : ""}>${icon(CLOCK_ICON[p.id] ?? "clock")}<span>${esc(p.label)}${current || next ? `<small>${current ? "En cours" : "Prochaine"}</small>` : ""}</span><time>${clock(p.at, tz)}</time></li>`;
    };
    const groups = [["Maroc", (p) => /Casablanca|El_Aaiun/.test(p.tz)], ["France", (p) => p.tz === "Europe/Paris"], ["Ailleurs", () => true]], left = new Set(PLACES);
    const cities = groups.map(([label, test]) => {
      const list = [...left].filter(test);
      for (const p of list) left.delete(p);
      return `<optgroup label="${label}">${list.map((p) => option(p.name, p.name, p.name === place.name)).join("")}</optgroup>`;
    }).join("");
    const today = { ...s.day, d: s.day.d + (s.evening ? 1 : 0) }; // le jour hégirien qui a commencé au coucher du soleil
    box.innerHTML = `
      <header><div><h2>${esc(hijriText(s.hijri))}</h2><p>${feast ? `${feast}<br />` : ""}${esc(greg)}${s.evening ? " au soir" : ""}${ramadan ? `<br />Ramadan dans ${ramadan.days} jour${ramadan.days > 1 ? "s" : ""}, vers le ${esc(ramadan.date)}` : ""}</p></div>
        <button type="button" class="icon-btn" data-close aria-label="Fermer">${icon("x")}</button></header>
      <div class="pr-shows pr-more"><button type="button" data-calendar>${icon("calendar-days")}<span>Calendrier hégirien</span></button><button type="button" data-verse title="${esc(verseToday().ref)}">${icon("book-open")}<span>Verset du jour</span></button></div>
      <ol class="pr-times">${s.list.filter((p) => p.at).map(row).join("")}</ol>
      <p class="pr-note">Heures de ${esc(place.name)}${gap ? ` (${Math.abs(gap)} h de ${gap < 0 ? "moins" : "plus"} que l’horloge du bureau)` : ""}, calculées sur ton ordinateur. Méthode : ${esc((METHODS[place.method] ?? METHODS.lmi).label)}. Elles peuvent différer de quelques minutes de celles de ta mosquée.${settings.guessed ? " Aucune ville de la liste n’est dans ton fuseau horaire : choisis la plus proche, ou ajoute la tienne au serveur (PRAYER_CITY)." : ""}</p>
      <h3>Rappel</h3>
      ${remind.html(option)}
      <h3>Voir tout de suite</h3>
      <div class="pr-shows">${Object.entries(PREVIEWS).map(([id, p]) => `<button type="button" data-show="${id}" aria-pressed="${s.preview === id}">${icon(p.icon)}<span>${esc(p.label)}</span></button>`).join("")}</div>
      ${s.preview ? `<button type="button" class="wide" data-show="">${icon("undo-2")} Revenir à l’heure réelle</button>` : ""}
      <h3>Réglages</h3>
      <label class="set-row"><span>Ville</span><select data-set="place">${cities}</select></label>
      <label class="set-row"><span>Date hégirienne<small>Selon l’annonce de ton pays</small></span><select data-set="shift">${[-2, -1, 0, 1, 2].map((n) => option(n, hijriText(hijri(today, n)), n === shift)).join("")}</select></label>
      <label class="set-row"><span>Entre les prières</span><select data-set="between">${[["varie", "Coran, invocations et prière"], ["coran", "Lecture du Coran"], ["invocations", "Dhikr et invocations"], ["continu", "Prière en boucle"]].map(([v, l]) => option(v, l, v === settings.between)).join("")}</select></label>
      <label class="set-row"><span>Décorations</span><select data-set="decor">${[["auto", "Selon le calendrier"], ["ramadan", "Ramadan"], ["aid", "Aïd"], ["aucune", "Aucune"]].map(([v, l]) => option(v, l, v === settings.decor)).join("")}</select></label>
      <label class="set-row switch-row"><span>Appel à la prière<small>${own ? "Ton enregistrement" : "Quelques notes de flûte, ou ton enregistrement"}</small></span><input type="checkbox" class="switch" role="switch" data-sound ${settings.sound ? "checked" : ""} /></label>
      <div class="pr-sound"${settings.sound ? "" : " hidden"}><button type="button" data-listen>${sound.playing ? `${icon("circle-stop")} Arrêter` : `${icon("volume-2")} Écouter`}</button><button type="button" data-pick>${icon("folder")} ${own ? "Changer" : "Choisir un fichier"}</button>${own ? `<button type="button" data-drop aria-label="Retirer mon enregistrement" title="Retirer mon enregistrement">${icon("trash-2")}</button>` : ""}<input type="file" accept="audio/*" hidden /></div>`;
  }
  /** Redessine seulement quand quelque chose a changé, pour ne pas fermer un menu ouvert. */
  function sync() {
    if (el.hidden) return;
    const s = rites.state();
    drawPill(s);
    const next = JSON.stringify([s.phase, s.preview, s.next.at, s.hijri, settings.place.name, settings.shift, settings.between, settings.decor, settings.sound, sound.playing, own, remind.conf, verseToday().ref]);
    if (!open || next === sig) return;
    sig = next;
    // Le panneau est redessiné : le contrôle utilisé garde la main, au clavier aussi.
    const at = box.contains(document.activeElement) ? document.activeElement : null, d = at?.dataset ?? {};
    const key = Object.keys(d).map((k) => `[data-${k}="${d[k]}"]`).join("") + (d.remind === "prayer" ? `[value="${at.value}"]` : "");
    draw(s);
    if (key) box.querySelector(key)?.focus({ preventScroll: true });
  }
  function toggle(on = !open) {
    open = on;
    box.hidden = !on;
    pill.setAttribute("aria-expanded", String(on));
    sig = "";
    sync();
  }
  /** Fermer avec Échap rend la main à la pastille, comme la croix. */
  function shut() {
    const inside = box.contains(document.activeElement);
    toggle(false);
    if (inside) pill.focus({ preventScroll: true });
  }
  function show(id) {
    rites.show(id || null);
    office.refreshRites();
    if (id) {
      onShow();
      toggle(false);
      setTimeout(() => office.showRite(), 60);
      toast(`${PREVIEWS[id].label} : la scène se joue maintenant, puis tout revient à l’heure réelle.`);
    }
    sync();
  }

  async function listen() {
    const r = await sound.play();
    if (r === "flute") toast("Ton enregistrement est illisible : la flûte le remplace.", false);
    if (r === "blocked") toast("Le navigateur bloque le son de cette page.", false);
  }
  /** Annonce, avec de quoi arrêter l'appel s'il joue, ou le lancer si le navigateur l'a gardé muet. */
  function say(text, heard, until) {
    endCall();
    if (heard === "playing" || heard === "flute") endCall = toast(text, true, { action: { label: "Arrêter l’appel", run: () => sound.stop() }, ms: 3_600_000 });
    else if (heard === "blocked") endCall = toast(`${text} Le son attend un clic.`, true, { action: { label: "Écouter l’appel", run: async () => say(text, await sound.play(), until) }, ms: Math.max(8000, until - Date.now()) });
    else toast(text, true, document.hidden ? { ms: until - Date.now() } : {}); // onglet caché : le message attend le retour
  }
  /** Deux onglets se réveillent parfois au même instant : chacun son tour pour voir ce qui est déjà annoncé. */
  const inTurn = (f) => (globalThis.navigator?.locks ? navigator.locks.request("painel-priere", f) : f());
  /** L'heure d'une prière : dite une seule fois même avec plusieurs onglets, que la 3D soit affichée ou non. */
  async function announce(s) {
    if (s.preview || !s.phase || s.since !== s.prayer?.at || s.elapsed > LATE) return;
    if (document.hidden && s.elapsed < 3) return; // l'onglet que l'on regarde passe d'abord : il montre le message et « Arrêter »
    const key = String(s.since), isNew = () => localStorage.getItem("painel-priere-annonce") !== key;
    // Un seul onglet joue l'appel. Celui que le navigateur garde muet laisse la place aux autres.
    const mayRing = () => settings.sound && tried !== key && localStorage.getItem("painel-priere-sonne") !== key;
    if (isNew() || mayRing()) await inTurn(async () => {
      const first = isNew();
      if (first) localStorage.setItem("painel-priere-annonce", key);
      let heard = null;
      if (mayRing()) {
        tried = key;
        localStorage.setItem("painel-priere-sonne", key);
        heard = await sound.play();
        if (heard === "blocked") localStorage.removeItem("painel-priere-sonne");
      }
      if (first || heard === "playing" || heard === "flute") say(`C’est l’heure : ${s.prayer.label}.`, heard, s.until);
    });
  }

  pill.addEventListener("click", () => toggle());
  see.addEventListener("click", () => (onShow(), office.showRite()));
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if ("close" in b.dataset) toggle(false), pill.focus();
    else if ("show" in b.dataset) show(b.dataset.show);
    else if ("calendar" in b.dataset) onCalendar();
    else if ("verse" in b.dataset) onVerse();
    else if ("listen" in b.dataset) e.detail > 1 || (sound.playing ? sound.stop() : listen()); // un double clic ne compte qu'une fois
    else if ("pick" in b.dataset) box.querySelector("input[type=file]").click();
    else if ("drop" in b.dataset) sound.forget().then(() => ((own = false), sync()));
  });
  box.addEventListener("change", (e) => {
    const { set } = e.target.dataset;
    if (remind.change(e.target, box)) return;
    if (e.target.type === "file") {
      const f = e.target.files[0];
      if (f) sound.keep(f).then(() => ((own = true), sync(), listen()), () => toast("Ce fichier n’a pas pu être gardé."));
      return;
    }
    if ("sound" in e.target.dataset) {
      settings.sound = e.target.checked;
      if (e.target.checked) listen();
      else sound.stop();
    } else if (set) settings[set] = set === "shift" ? Number(e.target.value) : e.target.value;
    office.refreshRites();
    sync();
    if (set === "place" || set === "shift") remind.moved();
    if (set === "place") onPlace(); // la météo réelle suit la ville choisie
  });
  addEventListener("keydown", (e) => e.key === "Escape" && open && !document.querySelector("dialog[open]") && shut());
  sound.has().then((yes) => ((own = yes), sync()));
  setInterval(() => el.hidden || (sync(), announce(rites.state())), 1000);
  setInterval(() => el.hidden || remind.check(), 15_000);

  return {
    sync,
    show,
    open: () => (onShow(), toggle(true)),
    /** Relit le réglage du rappel (après une connexion). */
    reload: () => remind.load(),
    get reminder() {
      return remind.conf;
    },
    stopReminder: () => remind.stop(),
    setVisible(on) {
      el.hidden = !on;
      if (!on) toggle(false), sound.stop();
      else sync();
    },
  };
}

// ---------------- Rappel avant la prière ----------------

/** Réglage du rappel : gardé par le serveur s'il peut prévenir l'ordinateur, sinon par ce navigateur. */
function createReminders({ getAuth, toast, onChange }) {
  const KEY = "painel-priere-rappel";
  let server = null, busy = false;
  let conf = cleanReminder(JSON.parse(localStorage.getItem(KEY) ?? "null") ?? {});

  async function load() {
    server = null;
    if (canSee(getAuth())) {
      const r = await api("/api/reminder").catch(() => null);
      // Sans connexion possible, un rappel coupé sur l'ordinateur ne pourrait jamais être activé : la page prévient.
      if (r?.available && (r.on || getAuth()?.auth)) (server = r), (conf = cleanReminder(r));
      else conf = cleanReminder(JSON.parse(localStorage.getItem(KEY) ?? "null") ?? {});
    }
    onChange();
  }
  async function save(next, spoken = null) {
    const before = conf;
    conf = cleanReminder(next);
    onChange();
    if (!server) return localStorage.setItem(KEY, JSON.stringify(conf)), spoken && toast(spoken);
    busy = true;
    try {
      server = await api("/api/reminder", { ...conf, place: settings.place.name, shift: settings.shift });
      if (spoken) toast(spoken);
    } catch (e) {
      conf = before;
      toast(`Réglage impossible : ${e.message}`, false);
    }
    busy = false;
    onChange();
  }
  return {
    load,
    stop: () => save({ ...conf, on: false }, "Rappel de prière coupé."),
    get conf() {
      return { ...conf, server: server && [server.notify], locked: Boolean(server) && !getAuth()?.auth };
    },
    /** La ville ou la date hégirienne a changé : l'ordinateur doit le savoir. */
    moved: () => server && conf.on && getAuth()?.auth && save(conf),
    /** Sans notification de l'ordinateur : un message dans la page, une seule fois même avec plusieurs onglets. */
    check() {
      if (server || busy) return;
      const r = reminderAt(Date.now(), conf, settings.place, settings.shift);
      if (!r || localStorage.getItem(`${KEY}-dit`) === r.key) return;
      localStorage.setItem(`${KEY}-dit`, r.key);
      toast(`${r.title}. ${r.body}`);
      if (document.visibilityState !== "visible" && globalThis.isSecureContext && globalThis.Notification?.permission === "granted") new Notification(r.title, { body: r.body, icon: "/brand/logo.svg", tag: "multica-3d-priere" });
    },
    html(option) {
      const locked = Boolean(server) && !getAuth()?.auth, off = locked ? " disabled" : "";
      const note = locked ? "Connecte-toi pour changer ce réglage" : server && !server.notify ? "Les notifications sont coupées dans Réglages" : server ? "Notification sur ton PC, si le bureau est allumé" : "Message dans cette page, tant qu’elle est ouverte";
      return `<label class="set-row switch-row"><span>Me prévenir avant la prière<small>${note}</small></span><input type="checkbox" class="switch" role="switch" data-remind="on"${conf.on ? " checked" : ""}${off} /></label>
        <div class="pr-remind"${conf.on ? "" : " hidden"}><label class="set-row"><span>Combien de temps avant</span><select data-remind="minutes"${off}>${MINUTES.map((n) => option(n, `${n} minutes`, n === conf.minutes)).join("")}</select></label>
        <fieldset${off}><legend>Pour quelles prières</legend>${PRAYERS.map((p) => `<label><input type="checkbox" data-remind="prayer" value="${p.id}"${conf.prayers.includes(p.id) ? " checked" : ""} /><span>${esc(p.label)}</span></label>`).join("")}</fieldset></div>`;
    },
    /** Un contrôle du rappel a changé. Renvoie true si c'était l'un d'eux. */
    change(input, box) {
      const what = input.dataset.remind;
      if (!what) return false;
      if (what === "on") save({ ...conf, on: input.checked, prayers: conf.prayers.length ? conf.prayers : IDS }, input.checked ? `Rappel activé, ${conf.minutes} minutes avant.` : "Rappel coupé.");
      if (what === "minutes") save({ ...conf, minutes: Number(input.value) });
      if (what === "prayer") save({ ...conf, prayers: [...box.querySelectorAll('[data-remind="prayer"]:checked')].map((c) => c.value) });
      return true;
    },
  };
}

// ---------------- Appel sonore ----------------

/** L'enregistrement choisi reste dans ce navigateur (IndexedDB) ; sinon, une courte phrase de flûte. */
export function createCall({ onChange = () => {} } = {}) {
  let audio = null, ctx = null, url = null, turn = 0, playing = false;
  const db = () => new Promise((ok, no) => {
    const r = indexedDB.open("multica-3d", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("sons");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
  const run = async (mode, f) => {
    const base = await db();
    return new Promise((ok, no) => {
      const r = f(base.transaction("sons", mode).objectStore("sons"));
      r.onsuccess = () => (ok(r.result), base.close());
      r.onerror = () => (no(r.error), base.close());
    });
  };
  // Pendant l'appel, les sons du bureau se taisent (voir sounds.js).
  const tell = (on, seconds) => dispatchEvent(new CustomEvent("bureau:appel", { detail: { on, seconds } }));
  function stop() {
    turn++; // une lecture encore en préparation se saura dépassée
    audio?.pause();
    ctx?.close().catch(() => {});
    if (url) URL.revokeObjectURL(url);
    audio = ctx = url = null;
    if (playing) (playing = false), tell(false), onChange();
  }
  const begin = (seconds) => ((playing = true), tell(true, seconds), onChange());
  async function flute(mine) {
    try {
      ctx = new AudioContext();
    } catch {
      return "blocked"; // aucune sortie audio
    }
    // Avant le premier clic dans la page, la sortie audio reste en attente, sans lever d'erreur.
    await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 800))]).catch(() => {});
    if (mine !== turn) return "stopped";
    if (ctx.state !== "running") return stop(), "blocked";
    begin(10);
    const out = ctx.createGain(), soft = ctx.createBiquadFilter();
    out.gain.value = 0.16;
    soft.type = "lowpass";
    soft.frequency.value = 1500;
    soft.connect(out).connect(ctx.destination);
    // Note de départ, note d'arrivée (Hz), début et durée en secondes.
    for (const [from, to, at, len] of [[293.7, 293.7, 0, 1.5], [293.7, 440, 1.5, 0.35], [440, 440, 1.85, 2.4], [466.2, 440, 4.25, 0.6], [440, 392, 4.85, 0.7], [392, 370, 5.55, 0.5], [370, 293.7, 6.05, 2.6]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(), v = ctx.createOscillator(), d = ctx.createGain(), t = ctx.currentTime + 0.08 + at;
      o.type = "triangle";
      o.frequency.setValueAtTime(from, t);
      o.frequency.linearRampToValueAtTime(to, t + Math.min(0.3, len * 0.6));
      v.frequency.value = 5.2;
      d.gain.setValueAtTime(0, t);
      d.gain.linearRampToValueAtTime(4, t + len * 0.7);
      v.connect(d).connect(o.frequency);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 0.12);
      g.gain.setValueAtTime(1, t + len * 0.75);
      g.gain.linearRampToValueAtTime(0, t + len + 0.12);
      o.connect(g).connect(soft);
      for (const x of [o, v]) x.start(t), x.stop(t + len + 0.2);
      o.onended = () => mine === turn && at + len > 8.6 && stop(); // après la dernière note
    }
    return "playing";
  }
  return {
    stop,
    get playing() {
      return playing;
    },
    /** Joue l'appel. Rend "playing", "flute" (enregistrement illisible, remplacé), "blocked" (son refusé) ou "stopped". */
    async play() {
      stop();
      const mine = turn, file = await run("readonly", (s) => s.get("appel")).catch(() => null);
      if (mine !== turn) return "stopped";
      if (!file) return flute(mine);
      const a = (audio = new Audio((url = URL.createObjectURL(file)))), end = () => mine === turn && stop();
      a.volume = 0.6;
      a.onended = end;
      try {
        await a.play();
      } catch (e) {
        if (mine !== turn) return "stopped";
        stop();
        if (e?.name === "NotAllowedError") return "blocked";
        const r = await flute(turn);
        return r === "playing" ? "flute" : r;
      }
      if (mine !== turn) return "stopped";
      a.onerror = end; // seulement maintenant : un fichier illisible dès le départ passe à la flûte
      begin();
      return "playing";
    },
    has: () => run("readonly", (s) => s.count("appel")).then((n) => n > 0, () => false),
    keep: (file) => run("readwrite", (s) => s.put(file, "appel")),
    forget: () => run("readwrite", (s) => s.delete("appel")),
  };
}
