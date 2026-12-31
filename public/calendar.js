// Fenêtre du calendrier hégirien : un mois à la fois, ses temps forts, et ceux qui arrivent.
import { addDays, monthOf, step, upcoming } from "./hijri-calendar.js";
import { closeOutside } from "./dismiss.js";
import { icon } from "./icons.js";
import { LOCALE } from "./locale.js";
import { HIJRI_MONTHS, civil, hijriText } from "./prayer.js";
import { settings } from "./rites.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const same = (a, b) => a.y === b.y && a.m === b.m && a.d === b.d;
const write = ({ y, m, d }, opt) => new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(LOCALE, { timeZone: "UTC", ...opt });
const LEGEND = [["fete", "Fête, sans jeûne"], ["ramadan", "Ramadan"], ["jeune", "Jeûne recommandé"], ["blanc", "Jours blancs"], ["repere", "Nouvel an hégirien"]];
/** Un signe par type de jour : la couleur seule ne se distingue pas toujours. */
const SIGNS = { fete: "star", ramadan: "moon", jeune: "sunset", blanc: "circle-dot", repere: "bookmark" };
const sign = (kind) => icon(SIGNS[kind], "cal-sign");

export function createCalendar() {
  const dlg = document.createElement("dialog");
  dlg.className = "cal-dlg";
  dlg.setAttribute("aria-label", "Calendrier hégirien");
  document.body.appendChild(dlg);
  let picked = null, month = null;

  function render() {
    const now = civil(Date.now(), settings.place.tz), { shift } = settings;
    month = monthOf(picked, shift);
    const { days } = month, lead = (days[0].day.dow + 6) % 7, sel = days.find((x) => same(x.day, picked));
    const span = `${write(days[0].day, { day: "numeric", month: "long" })} au ${write(days.at(-1).day, { day: "numeric", month: "long", year: "numeric" })}`;
    const cell = (x) => {
      const what = `${hijriText(x.h)}, ${write(x.day, { weekday: "long", day: "numeric", month: "long" })}${x.event ? `, ${x.event.label}` : ""}`;
      return `<button type="button" data-day="${x.day.y}-${x.day.m}-${x.day.d}" class="${x.event?.kind ?? ""}${same(x.day, now) ? " today" : ""}" aria-pressed="${x === sel}" aria-label="${esc(what)}" title="${esc(x.event?.label ?? "")}">${x.event ? sign(x.event.kind) : ""}<b>${x.h.d}</b><small>${x.day.d === 1 || x === days[0] ? esc(write(x.day, { day: "numeric", month: "short" })) : x.day.d}</small></button>`;
    };
    dlg.innerHTML = `<header><div><h2>${esc(HIJRI_MONTHS[month.m - 1])} ${month.y}</h2><p>Du ${esc(span)}</p></div><button type="button" class="close" data-c="close" aria-label="Fermer">${icon("x")}</button></header>
      <div class="cal-nav"><button type="button" data-c="prev" aria-label="Mois précédent">${icon("chevron-left")}</button><button type="button" data-c="today">Aujourd’hui</button><button type="button" data-c="next" aria-label="Mois suivant">${icon("chevron-right")}</button></div>
      <div class="cal-grid"><i>lun.</i><i>mar.</i><i>mer.</i><i>jeu.</i><i>ven.</i><i>sam.</i><i>dim.</i>${"<span></span>".repeat(lead)}${days.map(cell).join("")}</div>
      <ul class="cal-legend">${LEGEND.map(([k, l]) => `<li><span class="${k}">${sign(k)}</span>${l}</li>`).join("")}</ul>
      <p class="cal-day" aria-live="polite"><b>${esc(hijriText(sel.h))}</b>, ${esc(write(sel.day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}${sel.event ? `<br />${esc(sel.event.label)}${sel.event.note ? `. ${esc(sel.event.note)}` : ""}` : ""}</p>
      <h3>À venir</h3>
      <ul class="cal-next">${upcoming(now, shift).map((e) => `<li><button type="button" data-day="${e.day.y}-${e.day.m}-${e.day.d}"><span class="${e.kind}">${sign(e.kind)}</span><b>${esc(e.label)}</b><small>${esc(write(e.day, { weekday: "short", day: "numeric", month: "long", ...(e.day.y !== now.y ? { year: "numeric" } : {}) }))}</small><em>${e.days ? `dans ${e.days} jour${e.days > 1 ? "s" : ""}` : "aujourd’hui"}</em></button></li>`).join("")}</ul>
      <p class="v-note">Un jour hégirien commence la veille, au coucher du soleil. Dates calculées, à un jour près : l’observation du croissant décide. Si ton pays annonce un autre jour, corrige « Date hégirienne » dans les réglages des heures de prière.</p>`;
  }
  closeOutside(dlg);
  dlg.addEventListener("click", (e) => {
    const b = e.target.closest("[data-c],[data-day]");
    if (!b) return;
    const { c, day } = b.dataset;
    if (c === "close") return dlg.close();
    if (day) {
      const [y, m, d] = day.split("-").map(Number);
      picked = addDays({ y, m, d }, 0);
    } else picked = c === "today" ? civil(Date.now(), settings.place.tz) : c === "prev" ? monthOf(step(month, -1), settings.shift).days[0].day : step(month, 1);
    render();
    (day ? dlg.querySelector(`.cal-grid [data-day="${day}"]`) : dlg.querySelector(`[data-c="${c}"]`))?.focus();
  });
  return {
    open() {
      picked = civil(Date.now(), settings.place.tz);
      render();
      if (!dlg.open) dlg.showModal();
    },
  };
}
