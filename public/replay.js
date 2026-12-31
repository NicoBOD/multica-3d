// Revoir une journée en accéléré : les agents rejouent leurs exécutions dans le bureau.
// La première partie est du calcul pur (testé) ; la seconde, la barre de lecture.
import { icon } from "./icons.js";
import { holdFocus, keepFocus } from "./keep-focus.js";
import { fromField } from "./later.js";
import { LOCALE, clockAt, dateAt, dayAt, hourAt, tzOffset } from "./locale.js";

const MIN = 60_000, DAY = 86_400_000;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const PACES = { lent: ["Lent", 4], normal: ["Normal", 10], rapide: ["Rapide", 30] }; // minutes par seconde

/** Minuit de cette date dans ce fuseau, en ms. */
export function midnightOf(date, tz) {
  const guess = Date.parse(`${date}T00:00:00Z`), first = guess - tzOffset(tz, guess);
  return guess - tzOffset(tz, first); // deuxième passage : juste même la nuit du changement d'heure
}
/** Les heures écrites sous la frise : [heure, place en %]. Un jour de 23 ou 25 heures, elles ne sont pas à égale distance. */
export const hourMarks = (day) => [0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => [h, !day || h === 24 ? (h / 24) * 100 : ((fromField(`${day.date}T${String(h).padStart(2, "0")}:00`, day.tz) - day.from) / (day.to - day.from)) * 100]);

/** Prépare une journée : exécutions bornées à ce jour, début et fin de lecture, activité par quart d'heure. */
export function buildDay({ date, tz, runs, issues = {}, now = Date.now() }) {
  const from = midnightOf(date, tz), to = midnightOf(new Date(Date.parse(`${date}T12:00:00Z`) + DAY).toISOString().slice(0, 10), tz);
  const end = Math.min(to, Math.max(from, now));
  const list = runs
    .filter((r) => r.start && r.status !== "queued")
    .map((r) => ({ id: r.id, agent: r.agent, kind: r.kind, status: r.status, issue: r.issue ? { id: r.issue, identifier: issues[r.issue]?.identifier ?? "Ticket", title: issues[r.issue]?.title ?? "" } : null, a: Math.max(from, Date.parse(r.start)), b: Math.min(end, r.end ? Date.parse(r.end) : end), began: Date.parse(r.start) >= from, ended: Boolean(r.end) && Date.parse(r.end) < to }))
    .filter((r) => r.b >= r.a && r.a < end)
    .sort((x, y) => x.a - y.a);
  const bins = Array.from({ length: 96 }, (_, i) => {
    const t0 = from + ((to - from) * i) / 96, t1 = from + ((to - from) * (i + 1)) / 96;
    return new Set(list.filter((r) => r.a < t1 && r.b >= t0).map((r) => r.agent)).size;
  });
  const events = list.flatMap((r) => [...(r.began ? [{ t: r.a, run: r, start: true }] : []), ...(r.ended ? [{ t: r.b, run: r, start: false }] : [])]).sort((x, y) => x.t - y.t);
  // On commence juste avant la première exécution et on s'arrête après la dernière.
  const start = list.length ? Math.max(from, list[0].a - 6 * MIN) : from, stop = list.length ? Math.min(end, Math.max(...list.map((r) => r.b)) + 10 * MIN) : from;
  return { date, tz, from, to, end, runs: list, bins, events, start, stop };
}

/** Le plus grand nombre d'agents au travail en même temps. */
export function peakOf(day, hold = 0) {
  let peak = 0;
  for (const r of day.runs) peak = Math.max(peak, new Set(day.runs.filter((x) => x.a <= r.a && Math.max(x.b, x.a + hold) > r.a).map((x) => x.agent)).size);
  return peak;
}

/**
 * Le bureau tel qu'il était à l'instant t, sous la forme d'une lecture ordinaire.
 * hold = durée minimale (ms de la journée) pendant laquelle une exécution reste visible.
 */
export function snapshotAt(day, t, live, hold = 0) {
  const work = new Map(), done = new Map(), seen = new Set(day.runs.map((r) => r.agent));
  for (const r of day.runs) {
    if (r.a > t) break;
    if (t < Math.max(r.b, r.a + hold)) work.set(r.agent, [...(work.get(r.agent) ?? []), r]);
    if (r.b <= t && r.ended) {
      const d = done.get(r.agent) ?? { runs: 0, ok: 0, failed: 0 };
      d.runs++;
      if (r.status === "failed") d.failed++;
      else if (r.status === "completed") d.ok++;
      done.set(r.agent, d);
    }
  }
  return {
    ...live,
    replay: true,
    clock: t, // l'heure qu'il est dans la journée revue
    meetings: [],
    agents: live.agents.map((a) => {
      const w = (work.get(a.id) ?? []).map((r) => ({ id: r.id, kind: r.issue ? "direct" : r.kind, issue: r.issue, startedAt: new Date(r.a).toISOString() }));
      return { ...a, state: w.length ? "working" : a.state === "offline" && !seen.has(a.id) ? "offline" : "idle", work: w, blocked: [], review: 0, today: done.get(a.id) ?? { runs: 0, ok: 0, failed: 0 } };
    }),
  };
}

/** Agents fictifs qui donnent aux salles la bonne taille pour toute la journée (le plan ne bouge plus pendant la lecture). */
export function shapeOf(day, live, { hold = 0, single = true, both = false } = {}) {
  const here = live.agents.filter((a) => a.state !== "offline" || day.runs.some((r) => r.agent === a.id));
  const busy = live.agents.filter((a) => day.runs.some((r) => r.agent === a.id));
  const workers = single ? busy.slice(0, peakOf(day, hold)) : busy;
  const as = (a, state, runs) => ({ ...a, state, blocked: [], work: [], today: { runs, ok: runs, failed: 0 } });
  return [
    ...workers.map((a) => as(a, "working", 1)), ...here.map((a) => as(a, "idle", 0)), ...(both ? here.map((a) => as(a, "idle", 1)) : []),
    ...live.agents.filter((a) => !here.includes(a)).map((a) => as(a, "offline", 0)),
  ];
}

/** Prochain instant intéressant quand plus personne ne travaille (on saute les heures creuses). */
export function skipQuiet(day, t, hold = 0) {
  if (day.runs.some((r) => r.a <= t && Math.max(r.b, r.a + hold) > t)) return t;
  const next = day.runs.find((r) => r.a > t);
  return next && next.a - t > 25 * MIN ? next.a - 6 * MIN : t;
}

// ---------------- Barre de lecture ----------------

export function createReplay(el, { api, office, getLive, single, muslim, onFrame, onOpen, onClose, toast }) {
  let day = null, t = 0, playing = false, pace = "normal", raf = 0, last = 0, sig = "", drawn = 0, shape = null, loading = false, note = "", asked = 0, back = () => {}; // back : rend la main à ce qui l'avait
  const hold = () => PACES[pace][1] * MIN * 2.4; // environ 2,4 s à l'écran
  const hm = (ms) => clockAt(ms, day?.tz);
  const dateOf = (offset, from = null) => new Date(Date.parse(`${from ?? dayAt(Date.now())}T12:00:00Z`) + offset * DAY).toISOString().slice(0, 10);
  const today = () => dateOf(0);

  async function load(date) {
    const mine = ++asked, fresh = el.hidden;
    loading = true;
    playing = false;
    el.hidden = false;
    render();
    try {
      const json = await api(`/api/day?date=${date}`);
      if (mine !== asked) return;
      day = buildDay(json);
      // Agents très actifs : Multica ne garde que leurs dernières exécutions, le début peut manquer.
      const known = json.from && Date.parse(json.from), when = known && dateAt(known, { ...(known >= day.to ? { day: "numeric", month: "long" } : {}), hour: "2-digit", minute: "2-digit" }, json.tz);
      note = known ? `Liste incomplète avant ${when}` : "";
      loading = false;
      t = day.start;
      sig = "";
      if (day.runs.length) (shape = shapeOf(day, getLive(), { hold: hold(), single: single(), both: !muslim() })), play(true);
      else shape = null;
      render();
      frame(true);
      if (fresh) office.goTo("tout"); // le plan vient de changer de taille
    } catch (e) {
      if (mine !== asked) return;
      loading = false;
      toast(`Journée illisible : ${e.message}`, false);
      close();
    }
  }

  function play(on) {
    playing = on && Boolean(day?.runs.length);
    if (playing && t >= day.stop) t = day.start;
    last = performance.now();
    cancelAnimationFrame(raf);
    if (playing) raf = requestAnimationFrame(step);
    office.replay({ on: true, pace: playing ? { lent: 2, normal: 3.2, rapide: 5 }[pace] : 1.5 });
    const b = el.querySelector('[data-rp="play"]');
    if (b) (b.innerHTML = icon(playing ? "pause" : "play")), b.setAttribute("aria-label", playing ? "Pause" : "Lecture"), (b.title = playing ? "Pause (Espace)" : "Lecture (Espace)");
    el.querySelector(".rp-cap")?.setAttribute("aria-live", playing ? "off" : "polite"); // en lecture, les événements se suivent trop vite pour être lus à voix haute
  }
  function step(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    t = skipQuiet(day, t + dt * PACES[pace][1] * MIN, hold());
    if (t >= day.stop) (t = day.stop), play(false);
    frame();
    if (playing) raf = requestAnimationFrame(step);
  }

  /** Met la scène, la liste et la barre à l'heure t (au plus 6 fois par seconde pour la scène). */
  function frame(force = false) {
    if (!day) return;
    const now = performance.now();
    if (force || now - drawn > 160) {
      drawn = now;
      const snap = snapshotAt(day, t, getLive(), hold());
      snap.shape = shape;
      const next = JSON.stringify(snap.agents.map((a) => [a.id, a.state, a.today.runs, a.work.map((w) => w.id)]));
      if (next !== sig) (sig = next), onFrame(snap);
      office.setHour(hourAt(t, day.tz));
    }
    const time = el.querySelector(".rp-time"), head = el.querySelector(".rp-head"), range = el.querySelector("input[type=range]"), cap = el.querySelector(".rp-cap");
    if (!time) return;
    time.textContent = hm(t);
    const part = ((t - day.from) / (day.to - day.from)) * 100;
    head.style.left = `${part}%`;
    if (document.activeElement !== range || playing) range.value = String(Math.round((t - day.from) / MIN));
    range.setAttribute("aria-valuetext", hm(t));
    const text = caption();
    if (cap.textContent !== text) cap.textContent = text;
  }
  function caption() {
    if (!day.runs.length) return "Aucune exécution ce jour-là.";
    const e = day.events.findLast((x) => x.t <= t);
    if (!e) return "La journée commence.";
    const who = getLive().agents.find((a) => a.id === e.run.agent)?.name ?? "Un agent", what = e.run.issue ? `${e.run.issue.identifier}${e.run.issue.title ? `, ${e.run.issue.title}` : ""}` : "une conversation";
    const verb = e.start ? "commence" : e.run.status === "failed" ? "n’a pas réussi" : e.run.status === "cancelled" ? "s’arrête sur" : "termine";
    return `${hm(e.t)} : ${who} ${verb} ${what}`;
  }

  function render() {
    const max = Math.max(1, ...(day?.bins ?? [0])), date = day?.date ?? today(), wait = loading || !day;
    const name = new Date(`${date}T12:00:00Z`).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    const total = day?.runs.length ?? 0, who = new Set(day?.runs.map((r) => r.agent)).size;
    keepFocus(el, () => (el.innerHTML = `<div class="rp-top">
        <button type="button" class="primary rp-play" data-rp="play" ${wait || !total ? "disabled" : ""} aria-label="Lecture">${icon(playing ? "pause" : "play")}</button>
        <b class="rp-time">${wait ? "--:--" : hm(t)}</b>
        <span class="rp-day"><button type="button" class="icon-btn" data-rp="prev" aria-label="Jour précédent" title="Jour précédent">${icon("chevron-left")}</button><span>${esc(name)}</span><button type="button" class="icon-btn" data-rp="next" aria-label="Jour suivant" title="Jour suivant" ${date >= today() ? "disabled" : ""}>${icon("chevron-right")}</button></span>
        <span class="rp-cap" aria-live="polite">${wait ? "Lecture de la journée…" : ""}</span>
        <span class="segmented" role="group" aria-label="Vitesse">${Object.entries(PACES).map(([k, [l]]) => `<button type="button" data-rp="pace" data-k="${k}" aria-pressed="${pace === k}">${l}</button>`).join("")}</span>
        <button type="button" class="icon-btn" data-rp="close" aria-label="Revenir au direct" title="Revenir au direct">${icon("x")}</button></div>
      <div class="rp-line"><div class="rp-bins" aria-hidden="true">${(day?.bins ?? Array(96).fill(0)).map((n) => `<i style="height:${n ? Math.max(8, (n / max) * 100) : 0}%"></i>`).join("")}</div>
        <i class="rp-head"></i><input type="range" min="0" max="${day ? Math.round((day.to - day.from) / MIN) : 1440}" step="1" value="0" aria-label="Heure de la journée" ${wait || !total ? "disabled" : ""} /></div>
      <div class="rp-foot"><span class="rp-hours">${hourMarks(loading ? null : day).map(([h, at]) => `<span style="left:${at}%">${h} h</span>`).join("")}</span></div>
      <p class="rp-note">${wait ? "" : `${total ? `${total} exécution${total > 1 ? "s" : ""} par ${who} agent${who > 1 ? "s" : ""}, jusqu’à ${max} en même temps` : "Rien à revoir"}${note ? `. ${note}` : ""}`}</p>`), '[data-rp="prev"]');
    if (day && !loading) frame();
  }

  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rp]");
    if (!b) return;
    const act = b.dataset.rp;
    if (act === "close") return close();
    if (act === "play") return play(!playing);
    if (act === "prev" || act === "next") return load(dateOf(act === "prev" ? -1 : 1, day?.date ?? today()));
    if (act === "pace") {
      pace = b.dataset.k;
      for (const x of el.querySelectorAll('[data-rp="pace"]')) x.setAttribute("aria-pressed", String(x === b));
      if (day?.runs.length) shape = shapeOf(day, getLive(), { hold: hold(), single: single(), both: !muslim() });
      sig = "";
      play(playing);
      frame(true);
    }
  });
  el.addEventListener("input", (e) => {
    if (!e.target.matches("input[type=range]") || !day) return;
    t = Math.min(day.end, day.from + Number(e.target.value) * MIN);
    play(false);
    frame(true);
  });

  function open(date) {
    if (!getLive()) return;
    if (el.hidden) (back = holdFocus()), onOpen();
    load(date ?? (day ? day.date : today()));
    if (!el.contains(document.activeElement)) el.focus({ preventScroll: true }); // la barre elle-même : Espace y lance et arrête la lecture
  }
  function close() {
    if (el.hidden) return;
    asked++;
    play(false);
    const inside = el.contains(document.activeElement);
    el.hidden = true;
    day = shape = null;
    office.replay({ on: false });
    onClose();
    if (inside) back();
  }
  return {
    open, close,
    toggle: () => (playing ? play(false) : play(true)),
    get active() {
      return !el.hidden;
    },
  };
}
