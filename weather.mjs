// Météo réelle, seulement si quelqu'un la demande dans les réglages. Le serveur interroge
// open-meteo.com (gratuit, sans compte) avec des coordonnées arrondies à environ 10 km.

/** Code météo de l'OMM → ce que la scène sait montrer. */
export function skyOf(code, clouds = 0) {
  if (code >= 95) return "orage";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return code === 65 || code === 67 || code === 82 ? "averse" : "pluie";
  if (code >= 71 && code <= 86) return "pluie"; // la scène n'a pas de neige
  if (code === 45 || code === 48) return "brume";
  return code === 3 || clouds > 70 ? "nuages" : clouds > 25 ? "eclaircies" : "soleil";
}

export function createWeather({ get = fetch, now = () => Date.now(), ttlMs = 30 * 60_000, demo = false }) {
  const cache = new Map();
  async function at(lat, lon) {
    const key = `${lat},${lon}`, hit = cache.get(key);
    if (hit && now() - hit.at < ttlMs) return hit.value;
    const res = await get(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,cloud_cover,wind_speed_10m`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`réponse ${res.status} du service météo`);
    const { current: c } = await res.json();
    const value = { sky: skyOf(Number(c.weather_code), Number(c.cloud_cover)), temp: Math.round(Number(c.temperature_2m)), wind: Math.round(Number(c.wind_speed_10m)), at: new Date(now()).toISOString() };
    if (cache.size > 20) cache.clear();
    cache.set(key, { at: now(), value });
    return value;
  }
  return {
    at,
    async handle(req, res, path, url, { send }) {
      if (path !== "/api/weather" || req.method !== "GET") return false;
      const lat = Number(url.searchParams.get("lat") ?? NaN), lon = Number(url.searchParams.get("lon") ?? NaN);
      if (!url.searchParams.get("lat") || !url.searchParams.get("lon") || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return send(res, 400, { error: "Cette ville n’a pas de position connue. Choisis-en une autre." }), true;
      if (demo) return send(res, 200, { sky: "pluie", temp: 17, wind: 12, at: new Date(now()).toISOString(), demo: true }), true;
      try {
        send(res, 200, await at(Math.round(lat * 10) / 10, Math.round(lon * 10) / 10));
      } catch (e) {
        send(res, 502, { error: `Météo indisponible : ${e.message}` });
      }
      return true;
    },
  };
}
