// Temps qu'il fait autour du bureau : soleil, nuages, brume ou pluie. Choisi à la main,
// variable, ou (seulement si on le demande) celui de la ville des heures de prière.

import { keep, kept } from "./kept.js";

/** sun = force du soleil, grey = ciel gris, clouds = nuages, haze = brume, rain = pluie (0 à 1). */
export const SKIES = {
  soleil: { label: "Soleil", sun: 1, grey: 0, clouds: 0.5, haze: 0, rain: 0 },
  eclaircies: { label: "Éclaircies", sun: 0.85, grey: 0.18, clouds: 1, haze: 0, rain: 0 },
  nuages: { label: "Nuages", sun: 0.42, grey: 0.62, clouds: 1, haze: 0.12, rain: 0 },
  brume: { label: "Brume", sun: 0.4, grey: 0.7, clouds: 0.5, haze: 0.85, rain: 0 },
  pluie: { label: "Pluie", sun: 0.3, grey: 0.8, clouds: 1, haze: 0.35, rain: 0.55 },
  averse: { label: "Averse", sun: 0.2, grey: 0.92, clouds: 1, haze: 0.5, rain: 1 },
};
export const skyName = (k) => (k === "orage" ? "Orage" : SKIES[k]?.label ?? "");
const known = (k) => (k === "orage" ? "averse" : SKIES[k] ? k : "soleil");

/** Temps variable : change toutes les 3 heures, plutôt beau, le même pour tout le monde. */
export function variableSky(ms) {
  const slot = Math.floor(ms / (3 * 3_600_000)), x = Math.sin(slot * 12.9898) * 43758.5453, r = x - Math.floor(x);
  return r < 0.45 ? "soleil" : r < 0.68 ? "eclaircies" : r < 0.82 ? "nuages" : r < 0.88 ? "brume" : r < 0.97 ? "pluie" : "averse";
}

const KEY = "painel-meteo";
export const WEATHER_MODES = [...Object.entries(SKIES).map(([k, s]) => [k, s.label]), ["variable", "Variable"], ["reelle", "Celle de ma ville"]];
export const weatherMode = () => (WEATHER_MODES.some(([k]) => k === kept(KEY)) ? kept(KEY) : "soleil");
export const setWeatherMode = (k) => keep(KEY, k);
const EVERY = 30 * 60_000, SOON = 90_000; // après une réussite, après un raté

/**
 * Suit le mode choisi. place() = { lat, lon } de la ville ; api = lecture du serveur ;
 * onChange({ sky, note }) quand le temps ou l'explication change. retry() : le réseau est revenu.
 */
export function createForecast({ api, place, onChange }) {
  let timer = null, turn = 0, missed = false;
  async function sync() {
    clearTimeout(timer), (missed = false);
    const mine = ++turn, mode = weatherMode();
    if (mode !== "reelle") {
      onChange({ sky: mode === "variable" ? variableSky(Date.now()) : mode, note: "" });
      if (mode === "variable") timer = setTimeout(sync, 10 * 60_000);
      return;
    }
    const p = place();
    // Position arrondie à environ 10 km avant de quitter la page.
    const near = (x) => (Math.round(x * 10) / 10).toFixed(1);
    try {
      const w = await api(`/api/weather?lat=${near(p.lat)}&lon=${near(p.lon)}`);
      if (mine !== turn) return;
      missed = false;
      onChange({ sky: known(w.sky), note: `${skyName(w.sky)}, ${w.temp} °C` });
    } catch (e) {
      if (mine !== turn) return;
      missed = true;
      onChange({ sky: null, note: `Indisponible pour l’instant : ${e.message}` });
    }
    timer = setTimeout(sync, missed ? SOON : EVERY);
  }
  return { sync, retry: () => missed && sync() };
}
