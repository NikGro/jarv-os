import { fromWallClock } from '../time.js';

/** Eine Komponente aus iCalendar (VEVENT, VTODO) mit ihren Eigenschaften. */
export interface IcsComponent {
  type: string;
  props: Map<string, { value: string; params: Record<string, string> }>;
}

/** Liest alle VEVENT- und VTODO-Komponenten aus einem iCalendar-Text. */
export function parseIcs(text: string): IcsComponent[] {
  const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
  const components: IcsComponent[] = [];
  let current: IcsComponent | null = null;
  for (const line of lines) {
    if (line.startsWith('BEGIN:')) {
      const type = line.slice(6).trim();
      if (type === 'VEVENT' || type === 'VTODO') current = { type, props: new Map() };
      continue;
    }
    if (line.startsWith('END:')) {
      if (current?.type === line.slice(4).trim()) {
        components.push(current);
        current = null;
      }
      continue;
    }
    if (!current) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const [name = '', ...params] = line.slice(0, colon).split(';');
    if (current.props.has(name.toUpperCase())) continue;
    current.props.set(name.toUpperCase(), {
      value: unescape(line.slice(colon + 1)),
      params: Object.fromEntries(
        params.map((p) => {
          const [key = '', value = ''] = p.split('=');
          return [key.toUpperCase(), value.replace(/^"|"$/g, '')];
        }),
      ),
    });
  }
  return components;
}

function unescape(value: string): string {
  return value.replace(/\\([nN,;\\])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

function escape(value: string): string {
  return value.replace(/([\\,;])/g, '\\$1').replace(/\n/g, '\\n');
}

/** Der Text einer Eigenschaft oder leer. */
export function prop(component: IcsComponent, name: string): string {
  return component.props.get(name)?.value ?? '';
}

/**
 * Ein Zeitpunkt aus iCalendar als ISO-Zeitpunkt, ein reines Datum als `YYYY-MM-DD`.
 * Ortszeiten mit TZID rechnet er über die Zeitzone um, schwebende Zeiten über `fallbackZone`.
 */
export function icsTime(
  component: IcsComponent,
  name: string,
  fallbackZone: string,
): { value: string; allDay: boolean } | null {
  const entry = component.props.get(name);
  if (!entry) return null;
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(entry.value.trim());
  if (!match) return null;
  const [, y = '', mo = '', d = '', h, mi = '00', , utc] = match;
  if (h === undefined) return { value: `${y}-${mo}-${d}`, allDay: true };
  if (utc)
    return { value: new Date(`${y}-${mo}-${d}T${h}:${mi}:00Z`).toISOString(), allDay: false };
  const zone = entry.params.TZID ?? fallbackZone;
  const date = fromWallClock(Number(y), Number(mo), Number(d), Number(h), Number(mi), zone);
  return { value: date.toISOString(), allDay: false };
}

/** Ein ISO-Zeitpunkt oder Datum im Format von iCalendar. */
export function toIcsTime(value: string, allDay: boolean): string {
  if (allDay) return `;VALUE=DATE:${value.slice(0, 10).replaceAll('-', '')}`;
  return `:${new Date(value)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '')}`;
}

/** Baut einen iCalendar-Text mit einer Komponente. */
export function buildIcs(type: 'VEVENT' | 'VTODO', lines: string[]): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Jarv-OS//DE',
    `BEGIN:${type}`,
    ...lines,
    `END:${type}`,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

/** Eine Textzeile `NAME:wert` mit maskierten Sonderzeichen. */
export function textLine(name: string, value: string): string {
  return `${name}:${escape(value)}`;
}
