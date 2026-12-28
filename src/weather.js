const searchUrl = "https://geocoding-api.open-meteo.com/v1/search";
const forecastUrl = "https://api.open-meteo.com/v1/forecast";

const conditions = {
  0: "clear",
  1: "mostly clear",
  2: "partly cloudy",
  3: "overcast",
  45: "fog",
  48: "freezing fog",
  51: "light drizzle",
  53: "drizzle",
  55: "heavy drizzle",
  56: "freezing drizzle",
  57: "freezing drizzle",
  61: "light rain",
  63: "rain",
  65: "heavy rain",
  66: "freezing rain",
  67: "freezing rain",
  71: "light snow",
  73: "snow",
  75: "heavy snow",
  77: "snow grains",
  80: "rain showers",
  81: "rain showers",
  82: "heavy rain showers",
  85: "snow showers",
  86: "heavy snow showers",
  95: "thunderstorms",
  96: "thunderstorms with hail",
  99: "thunderstorms with hail",
};

export async function forecastFor(event, now = new Date(), fetcher = fetch) {
  if (!event.weatherCity) return null;
  const instant = Date.parse(event.startAt);
  if (instant < now.getTime() || instant - now.getTime() > 7 * 86_400_000) return null;
  const [city, qualifier] = event.weatherCity.split(",").map((part) => part.trim().toLowerCase());
  const search = new URL(searchUrl);
  search.search = new URLSearchParams({ name: city, count: "8", language: "en" });
  const signal = AbortSignal.timeout(5000);
  try {
    const places = await fetcher(search, { signal, redirect: "error" });
    if (!places.ok) return null;
    const candidates = (await places.json()).results ?? [];
    const exact = candidates.filter(
      (place) =>
        place.name?.toLowerCase() === city &&
        (!qualifier ||
          [place.admin1, place.country, place.country_code].some(
            (item) => item?.toLowerCase() === qualifier,
          )),
    );
    const [place] = exact;
    if (exact.length !== 1 || !Number.isFinite(place?.latitude) || !Number.isFinite(place?.longitude))
      return null;
    const url = new URL(forecastUrl);
    url.search = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      hourly: "weather_code,temperature_2m,precipitation_probability",
      forecast_days: "9",
      timezone: "GMT",
      timeformat: "unixtime",
    });
    const response = await fetcher(url, { signal, redirect: "error" });
    if (!response.ok) return null;
    const { hourly } = await response.json();
    const hour = Math.floor(instant / 3_600_000) * 3600;
    const index = hourly?.time?.indexOf(hour) ?? -1;
    const code = hourly?.weather_code?.[index];
    const temp = hourly?.temperature_2m?.[index];
    const precipitation = hourly?.precipitation_probability?.[index];
    if (!conditions[code] || !Number.isFinite(temp)) return null;
    const advice =
      /snow|freez|hail/.test(conditions[code]) || temp < 4
        ? "bring a warm layer and check travel conditions."
        : /rain|drizzle|thunder/.test(conditions[code]) || precipitation >= 55
          ? "bring an umbrella or rain jacket."
          : "";
    return {
      city: [place.name, place.admin1].filter(Boolean).join(", "),
      condition: conditions[code],
      temp: Math.round(temp),
      precipitation: Number.isFinite(precipitation) ? precipitation : null,
      advice,
      source: "https://open-meteo.com/",
      checkedAt: now.toISOString(),
    };
  } catch {
    return null;
  }
}
