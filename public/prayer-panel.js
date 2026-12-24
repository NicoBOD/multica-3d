// Mode muslim : pastille « prochaine prière » au-dessus de la scène, et son panneau (heures du jour,
// date hégirienne, scènes à voir tout de suite, ville, décorations, appel à la prière).
import { icon } from "./icons.js";
import { LOCALE, TZ, tzOffset } from "./locale.js";
import { PLACES, civil, hijri, hijriText, seasonOf } from "./prayer.js";
import { PHASES, PREVIEWS, settings } from "./rites.js";

const DAY = 86_400_000;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clock = (t, tz) => new Date(t + tzOffset(tz, t)).toLocaleTimeString(LOCALE, { timeZone: "UTC", hour: "2-digit", minute: "2-digit" });
const until = (ms) => {
  const m = Math.max(1, Math.ceil(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
};
const CLOCK_ICON = { fajr: "sunrise", dhuhr: "sun", asr: "sun", maghrib: "sunset", isha: "moon", aid: "star" };

/** Prochain ramadan : nombre de jours et date, ou null si c'est maintenant. */
function nextRamadan(now, place, shift) {
  for (let n = 0; n < 390; n++) {
    const d = civil(now + n * DAY, place.tz);
    if (seasonOf(hijri(d, shift)) !== "ramadan") continue;
    return n ? { days: n, date: new Date(Date.UTC(d.y, d.m - 1, d.d)).toLocaleDateString(LOCALE, { timeZone: "UTC", day: "numeric", month: "long" }) } : null;
  }
  return null;
}

export function createPrayerPanel(el, { office, toast, onShow, onPlace = () => {} }) {
  const rites = office.rites, sound = createCall();
  let open = false, own = false, sig = "";
  el.innerHTML = `<button type="button" class="pr-pill" aria-expanded="false" aria-controls="prayer-panel"></button>
    <button type="button" class="pr-see" hidden>${icon("eye")}<span>Voir</span></button>
    <section id="prayer-panel" class="pr-panel" aria-label="Heures de prière" hidden></section>`;
  const pill = el.querySelector(".pr-pill"), see = el.querySelector(".pr-see"), box = el.querySelector(".pr-panel");

  function drawPill(s) {
    const now = Date.now(), n = s.next, name = s.prayer?.label;
    const html = s.phase
      ? `${icon(s.where === "ablutions" ? "droplets" : s.where === "table" ? "sunset" : "mosque")}<b>${esc(name)}</b><span>${esc(PHASES[s.phase])}</span>`
      : `${icon("mosque")}<b>${esc(n.label)} ${clock(n.at, s.place.tz)}</b><span>dans ${until(n.at - now)}</span><span class="pr-hijri">${esc(hijriText(s.hijri))}</span>`;
    if (pill.dataset.html !== html) (pill.innerHTML = html), (pill.dataset.html = html);
    pill.classList.toggle("now", Boolean(s.phase));
    see.hidden = !s.phase;
  }

  const option = (v, label, on) => `<option value="${esc(v)}"${on ? " selected" : ""}>${esc(label)}</option>`;
  function draw(s) {
    const now = Date.now(), { place, shift } = settings, tz = place.tz;
    const greg = new Date(now + tzOffset(tz, now)).toLocaleDateString(LOCALE, { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
    const ramadan = nextRamadan(now, place, shift), feast = { ramadan: "Ramadan moubarak", fitr: "Aïd moubarak", adha: "Aïd moubarak" }[s.season];
    const gap = (tzOffset(tz, now) - tzOffset(TZ, now)) / 3_600_000;
    const row = (p) => {
      const current = !s.preview && s.prayer?.id === p.id, next = !s.phase && s.next.at === p.at, past = p.at < now && !current;
      return `<li class="${current ? "current" : next ? "next" : past ? "past" : ""}">${icon(CLOCK_ICON[p.id] ?? "clock")}<span>${esc(p.label)}</span><time>${clock(p.at, tz)}</time></li>`;
    };
    const groups = [["Maroc", (p) => /Casablanca|El_Aaiun/.test(p.tz)], ["France", (p) => p.tz === "Europe/Paris"], ["Ailleurs", () => true]], left = new Set(PLACES);
    const cities = groups.map(([label, test]) => {
      const list = [...left].filter(test);
      for (const p of list) left.delete(p);
      return `<optgroup label="${label}">${list.map((p) => option(p.name, p.name, p.name === place.name)).join("")}</optgroup>`;
    }).join("");
    const today = civil(now, tz);
    box.innerHTML = `
      <header><div><h2>${esc(hijriText(s.hijri))}</h2><p>${esc(feast ?? greg)}${ramadan ? `<br />Ramadan dans ${ramadan.days} jour${ramadan.days > 1 ? "s" : ""}, vers le ${esc(ramadan.date)}` : ""}</p></div>
        <button type="button" class="icon-btn" data-close aria-label="Fermer">${icon("x")}</button></header>
      <ol class="pr-times">${s.list.filter((p) => p.at).map(row).join("")}</ol>
      <p class="pr-note">Heures de ${esc(place.name)}${gap ? ` (${Math.abs(gap)} h de ${gap < 0 ? "moins" : "plus"} que l’horloge du bureau)` : ""}, calculées sur ton ordinateur. Elles peuvent différer d’une ou deux minutes de celles de ta mosquée.</p>
      <h3>Voir tout de suite</h3>
      <div class="pr-shows">${Object.entries(PREVIEWS).map(([id, p]) => `<button type="button" data-show="${id}" aria-pressed="${s.preview === id}">${icon(p.icon)}<span>${esc(p.label)}</span></button>`).join("")}</div>
      ${s.preview ? `<button type="button" class="wide" data-show="">${icon("undo-2")} Revenir à l’heure réelle</button>` : ""}
      <h3>Réglages</h3>
      <label class="set-row"><span>Ville</span><select data-set="place">${cities}</select></label>
      <label class="set-row"><span>Date hégirienne<small>Selon l’annonce de ton pays</small></span><select data-set="shift">${[-2, -1, 0, 1, 2].map((n) => option(n, hijriText(hijri(today, n)), n === shift)).join("")}</select></label>
      <label class="set-row"><span>Entre les prières</span><select data-set="between">${[["varie", "Coran, invocations et prière"], ["coran", "Lecture du Coran"], ["invocations", "Dhikr et invocations"], ["continu", "Prière en boucle"]].map(([v, l]) => option(v, l, v === settings.between)).join("")}</select></label>
      <label class="set-row"><span>Décorations</span><select data-set="decor">${[["auto", "Selon le calendrier"], ["ramadan", "Ramadan"], ["aid", "Aïd"], ["aucune", "Aucune"]].map(([v, l]) => option(v, l, v === settings.decor)).join("")}</select></label>
      <label class="set-row switch-row"><span>Appel à la prière<small>${own ? "Ton enregistrement" : "Quelques notes de flûte, ou ton enregistrement"}</small></span><input type="checkbox" class="switch" role="switch" data-sound ${settings.sound ? "checked" : ""} /></label>
      <div class="pr-sound"${settings.sound ? "" : " hidden"}><button type="button" data-listen>${icon("volume-2")} Écouter</button><button type="button" data-pick>${icon("folder")} ${own ? "Changer" : "Choisir un fichier"}</button>${own ? `<button type="button" data-drop aria-label="Retirer mon enregistrement" title="Retirer mon enregistrement">${icon("trash-2")}</button>` : ""}<input type="file" accept="audio/*" hidden /></div>`;
  }
  /** Redessine seulement quand quelque chose a changé, pour ne pas fermer un menu ouvert. */
  function sync() {
    if (el.hidden) return;
    const s = rites.state();
    drawPill(s);
    const next = JSON.stringify([s.phase, s.preview, s.next.at, s.hijri, settings.place.name, settings.shift, settings.between, settings.decor, settings.sound, own]);
    if (open && next !== sig) (sig = next), draw(s);
  }
  function toggle(on = !open) {
    open = on;
    box.hidden = !on;
    pill.setAttribute("aria-expanded", String(on));
    sig = "";
    sync();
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

  pill.addEventListener("click", () => toggle());
  see.addEventListener("click", () => (onShow(), office.showRite()));
  box.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if ("close" in b.dataset) toggle(false), pill.focus();
    else if ("show" in b.dataset) show(b.dataset.show);
    else if ("listen" in b.dataset) sound.play();
    else if ("pick" in b.dataset) box.querySelector("input[type=file]").click();
    else if ("drop" in b.dataset) sound.forget().then(() => ((own = false), sync()));
  });
  box.addEventListener("change", (e) => {
    const { set } = e.target.dataset;
    if (e.target.type === "file") {
      const f = e.target.files[0];
      if (f) sound.keep(f).then(() => ((own = true), sync(), sound.play()), () => toast("Ce fichier n’a pas pu être gardé."));
      return;
    }
    if ("sound" in e.target.dataset) {
      settings.sound = e.target.checked;
      if (e.target.checked) sound.play();
      else sound.stop();
    } else if (set) settings[set] = set === "shift" ? Number(e.target.value) : e.target.value;
    office.refreshRites();
    sync();
    if (set === "place") onPlace(); // la météo réelle suit la ville choisie
  });
  addEventListener("keydown", (e) => e.key === "Escape" && open && !document.querySelector("dialog[open]") && toggle(false));
  sound.has().then((yes) => ((own = yes), sync()));
  setInterval(sync, 1000);

  return {
    sync,
    show,
    open: () => (onShow(), toggle(true)),
    setVisible(on) {
      el.hidden = !on;
      if (!on) toggle(false), sound.stop();
      else sync();
    },
    /** Une étape commence : annonce l'heure, une seule fois même avec plusieurs onglets. */
    onRite(s) {
      sync();
      if (el.hidden || s.preview || !s.phase || s.elapsed > 90 || !["wudu", "iftar"].includes(s.phase) || (s.season === "ramadan" && s.prayer.id === "maghrib" && s.phase === "wudu")) return;
      const key = String(s.since);
      if (localStorage.getItem("painel-priere-annonce") === key) return;
      localStorage.setItem("painel-priere-annonce", key);
      toast(`C’est l’heure : ${s.prayer.label}.`);
      if (settings.sound) sound.play();
    },
  };
}

// ---------------- Appel sonore ----------------

/** L'enregistrement choisi reste dans ce navigateur (IndexedDB) ; sinon, une courte phrase de flûte. */
function createCall() {
  let audio = null, ctx = null;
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
  function stop() {
    audio?.pause();
    audio = null;
    ctx?.close().catch(() => {});
    ctx = null;
  }
  function flute() {
    ctx = new AudioContext();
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
    }
  }
  return {
    stop,
    async play() {
      stop();
      const file = await run("readonly", (s) => s.get("appel")).catch(() => null);
      try {
        if (!file) return flute();
        audio = new Audio(URL.createObjectURL(file));
        audio.volume = 0.6;
        await audio.play();
      } catch {
        /* le navigateur attend un premier clic avant tout son */
      }
    },
    has: () => run("readonly", (s) => s.count("appel")).then((n) => n > 0, () => false),
    keep: (file) => run("readwrite", (s) => s.put(file, "appel")),
    forget: () => run("readwrite", (s) => s.delete("appel")),
  };
}
