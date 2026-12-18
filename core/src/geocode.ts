import type { Place } from '@jarvos/schema';

/**
 * Sucht eine Adresse über Nominatim von OpenStreetMap, etwa wenn die Person dem Agenten
 * sagt, wo sie wohnt. Gesucht wird nur auf diesen Anlass hin, wie es die Nutzungsregeln
 * verlangen; die Anfrage nennt nur Jarv-OS als Absender.
 */
export async function geocode(query: string, signal?: AbortSignal): Promise<Place | null> {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  url.searchParams.set('q', query);
  const response = await fetch(url, {
    headers: { 'user-agent': 'Jarv-OS' },
    signal: signal ?? AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Adresssuche fehlgeschlagen: ${response.statusText}`);
  const [first] = (await response.json()) as { display_name: string; lat: string; lon: string }[];
  return first
    ? { label: first.display_name, lat: Number(first.lat), lon: Number(first.lon) }
    : null;
}
