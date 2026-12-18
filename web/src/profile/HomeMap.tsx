import type { Place } from '@jarvos/schema';
import type { CircleMarker, LeafletMouseEvent, Map as LeafletMap } from 'leaflet';
import { useEffect, useRef } from 'react';
import 'leaflet/dist/leaflet.css';

/** Mitte, solange kein Ort gewählt ist: Deutschland im Ganzen. */
const START = { lat: 51.1, lon: 10.4, zoom: 5 };
const PLACE_ZOOM = 16;

function accent(element: HTMLElement): string {
  return getComputedStyle(element).getPropertyValue('--primary').trim() || '#f97316';
}

/**
 * Kleine Karte von OpenStreetMap. Ein Klick wählt einen Punkt; der gewählte Ort
 * erscheint als Kreis in der Farbe des Wesens.
 */
export function HomeMap({
  place,
  label,
  onPick,
}: {
  place: Place | null;
  label: string;
  onPick: (lat: number, lon: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<{ map: LeafletMap; marker: CircleMarker } | null>(null);
  const pick = useRef(onPick);
  useEffect(() => {
    pick.current = onPick;
  }, [onPick]);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    let disposed = false;
    void import('leaflet').then((L) => {
      if (disposed) return;
      const instance = L.map(element, { zoomControl: true, attributionControl: true }).setView(
        [START.lat, START.lon],
        START.zoom,
      );
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(instance);
      const color = accent(element);
      const marker = L.circleMarker([START.lat, START.lon], {
        radius: 9,
        color: '#ffffff',
        weight: 3,
        fillColor: color,
        fillOpacity: 1,
      });
      instance.on('click', (event: LeafletMouseEvent) => {
        pick.current(event.latlng.lat, event.latlng.lng);
      });
      map.current = { map: instance, marker };
    });
    return () => {
      disposed = true;
      map.current?.map.remove();
      map.current = null;
    };
  }, []);

  useEffect(() => {
    const current = map.current;
    if (!current) return;
    if (place) {
      current.marker.setLatLng([place.lat, place.lon]).addTo(current.map);
      current.map.flyTo([place.lat, place.lon], Math.max(current.map.getZoom(), PLACE_ZOOM), {
        duration: 0.6,
      });
    } else {
      current.marker.remove();
    }
  }, [place]);

  return (
    <div
      ref={container}
      role="application"
      aria-label={label}
      className="z-0 h-56 overflow-hidden rounded-2xl border bg-muted sm:h-64"
    />
  );
}
