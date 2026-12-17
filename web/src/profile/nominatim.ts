import type { Place } from '@jarvos/schema';

// Adresssuche über Nominatim von OpenStreetMap. Gesucht wird nur auf Knopfdruck,
// so bleibt es bei wenigen Anfragen, wie es die Nutzungsregeln verlangen.

const BASE = 'https://nominatim.openstreetmap.org';

interface NominatimPlace {
  display_name: string;
  lat: string;
  lon: string;
}

function toPlace({ display_name, lat, lon }: NominatimPlace): Place {
  return { label: display_name, lat: Number(lat), lon: Number(lon) };
}

async function get<T>(path: string, params: Record<string, string>, signal?: AbortSignal) {
  const url = new URL(path, BASE);
  for (const [key, value] of Object.entries({ format: 'jsonv2', ...params })) {
    url.searchParams.set(key, value);
  }
  const response = await fetch(url, { signal: signal ?? null });
  if (!response.ok) throw new Error(response.statusText);
  return (await response.json()) as T;
}

/** Bis zu fünf Orte, die zur Suche passen. */
export async function searchPlaces(
  query: string,
  language: string,
  signal?: AbortSignal,
): Promise<Place[]> {
  const results = await get<NominatimPlace[]>(
    '/search',
    { q: query, limit: '5', addressdetails: '0', 'accept-language': language },
    signal,
  );
  return results.map(toPlace);
}

/** Die Adresse an einem Punkt der Karte, sonst die Koordinaten als Text. */
export async function placeAt(
  lat: number,
  lon: number,
  language: string,
  signal?: AbortSignal,
): Promise<Place> {
  const fallback = { label: `${lat.toFixed(5)}, ${lon.toFixed(5)}`, lat, lon };
  const result = await get<NominatimPlace | { error: string }>(
    '/reverse',
    { lat: String(lat), lon: String(lon), zoom: '18', 'accept-language': language },
    signal,
  );
  return 'error' in result ? fallback : { ...toPlace(result), lat, lon };
}
