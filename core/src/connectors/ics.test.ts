import { describe, expect, it } from 'vitest';
import { buildIcs, icsTime, parseIcs, prop, textLine, toIcsTime } from './ics.js';
import { htmlToText, rfc822 } from './mail.js';

const ICS = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'SUMMARY:Zahnarzt\\, Kontrolle',
  'DESCRIPTION:Erste Zeile\\nzweite',
  '  Zeile',
  'DTSTART;TZID=Europe/Berlin:20260601T090000',
  'DTEND:20260601T080000Z',
  'END:VEVENT',
  'BEGIN:VTODO',
  'SUMMARY:Steuer',
  'DUE;VALUE=DATE:20260715',
  'END:VTODO',
  'END:VCALENDAR',
].join('\r\n');

describe('iCalendar', () => {
  it('liest Termine und Erinnerungen mit Zeitzonen', () => {
    const [event, todo] = parseIcs(ICS);
    if (!event || !todo) throw new Error('fehlt');
    expect(prop(event, 'SUMMARY')).toBe('Zahnarzt, Kontrolle');
    expect(prop(event, 'DESCRIPTION')).toBe('Erste Zeile\nzweite Zeile');
    expect(icsTime(event, 'DTSTART', 'UTC')).toEqual({
      value: '2026-06-01T07:00:00.000Z',
      allDay: false,
    });
    expect(icsTime(event, 'DTEND', 'UTC')?.value).toBe('2026-06-01T08:00:00.000Z');
    expect(icsTime(todo, 'DUE', 'UTC')).toEqual({ value: '2026-07-15', allDay: true });
  });

  it('schreibt, was es liest', () => {
    const text = buildIcs('VEVENT', [
      textLine('SUMMARY', 'A; B, C'),
      `DTSTART${toIcsTime('2026-06-01T07:00:00Z', false)}`,
      `DTEND${toIcsTime('2026-06-02', true)}`,
    ]);
    const [event] = parseIcs(text);
    if (!event) throw new Error('fehlt');
    expect(prop(event, 'SUMMARY')).toBe('A; B, C');
    expect(icsTime(event, 'DTSTART', 'UTC')?.value).toBe('2026-06-01T07:00:00.000Z');
    expect(icsTime(event, 'DTEND', 'UTC')).toEqual({ value: '2026-06-02', allDay: true });
  });
});

describe('Mail', () => {
  it('macht aus HTML Text', () => {
    expect(htmlToText('<style>x</style><p>Hallo &amp;lt;Welt&gt;</p><br>Tschüss')).toBe(
      'Hallo &lt;Welt>\n\nTschüss',
    );
  });

  it('kodiert den Betreff eines Entwurfs', () => {
    const mail = rfc822({ to: 'a@example.org', subject: 'Grüße', body: 'Hi' });
    expect(mail).toContain('Subject: =?UTF-8?B?R3LDvMOfZQ==?=');
    expect(mail.endsWith('\r\n\r\nHi')).toBe(true);
  });
});
