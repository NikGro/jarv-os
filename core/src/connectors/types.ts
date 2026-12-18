/** Ein Termin, wie ihn alle Anbieter liefern; Zeiten als ISO, ganztägige als Datum. */
export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  notes: string;
}

export interface NewCalendarEvent {
  title: string;
  /** ISO-Zeitpunkt, bei ganztägigen Terminen ein Datum (YYYY-MM-DD). */
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  notes: string;
}

export interface MailSummary {
  id: string;
  from: string;
  subject: string;
  date: string;
  snippet: string;
  unread: boolean;
}

export interface Mail extends MailSummary {
  to: string;
  body: string;
}

export interface Draft {
  to: string;
  subject: string;
  body: string;
}

/** Eine Erinnerung (Microsoft To Do, Google Tasks, Apple Erinnerungen). */
export interface Reminder {
  id: string;
  title: string;
  notes: string;
  due: string | null;
  list: string;
}

export interface NewReminder {
  title: string;
  notes: string;
  /** Datum (YYYY-MM-DD) oder `null`. */
  due: string | null;
}

/**
 * Was seit dem letzten Abholen neu ist, als kurze Zeilen für den Ereignis-Wächter, und
 * woran sich das nächste Abholen orientiert. Beim ersten Mal gibt es nur den Stand.
 */
export interface News {
  lines: string[];
  cursor: string;
}

export interface MailService {
  /** Ohne Suche die neuesten Mails im Posteingang. */
  search(query: string, limit: number): Promise<MailSummary[]>;
  read(id: string): Promise<Mail>;
  /** Legt einen Entwurf an und gibt seine Kennung zurück; gesendet wird nichts. */
  draft(draft: Draft): Promise<string>;
  news(cursor: string | null): Promise<News>;
}

export interface CalendarService {
  list(from: Date, to: Date): Promise<CalendarEvent[]>;
  create(event: NewCalendarEvent): Promise<CalendarEvent>;
  news(cursor: string | null): Promise<News>;
}

export interface TasksService {
  list(): Promise<Reminder[]>;
  create(reminder: NewReminder): Promise<Reminder>;
  complete(id: string): Promise<void>;
  news(cursor: string | null): Promise<News>;
}

/** Was ein Konto bei einem Anbieter kann; Dienste, die es nicht hat, fehlen. */
export interface ProviderClient {
  mail?: MailService;
  calendar?: CalendarService;
  tasks?: TasksService;
}

/** Zugangsdaten eines Kontos; sie verlassen den Core nie. */
export type Credentials =
  | { kind: 'oauth'; accessToken: string; refreshToken: string; expiresAt: number }
  | { kind: 'password'; username: string; password: string };
