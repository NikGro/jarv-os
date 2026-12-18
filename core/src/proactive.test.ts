import { DEFAULT_HEARTBEAT_INTERVAL, type CommandResult, type JarvObject } from '@jarvos/schema';
import { afterEach, describe, expect, it } from 'vitest';
import { Jobs } from './jobs.js';
import { Proactive, type ProactiveOptions } from './proactive.js';
import { ensureSettings } from './settings.js';
import { Store } from './store.js';

const HEARTBEAT_MS = DEFAULT_HEARTBEAT_INTERVAL * 60_000;

const stores: Store[] = [];
const runs: Proactive[] = [];
afterEach(() => {
  for (const p of runs.splice(0)) p.stop();
  for (const s of stores.splice(0)) s.close();
});

/** Ein Arbeitsplatz, der für jedes Skript das nächste vorbereitete Ergebnis liefert. */
function scripts(...results: Partial<CommandResult>[]) {
  const ran: string[] = [];
  const payloads: string[] = [];
  const run = (script: string, _timeoutMs: number, env: Record<string, string>) => {
    ran.push(script);
    payloads.push(env.JARVOS_PAYLOAD ?? '');
    return Promise.resolve({
      exitCode: 0,
      stdout: '',
      stderr: '',
      timedOut: false,
      truncated: false,
      durationMs: 5,
      ...results.shift(),
    });
  };
  return { ran, payloads, run };
}

function setup(
  start = '2026-12-16T09:00:00Z',
  ready = true,
  runScript: ProactiveOptions['runScript'] = null,
) {
  let now = new Date(start);
  const store = new Store(':memory:', () => now);
  stores.push(store);
  ensureSettings(store);
  const settings = Object.values(store.objects).find((o) => o.kind === 'settings');
  store.dispatch(
    { type: 'object.update', id: settings?.id ?? '', changes: { timezone: 'Europe/Berlin' } },
    'user',
  );
  // Der Hauptchat je Person; was niemandem gehört, landet bei Anna.
  const mains = new Map<string, string>();
  const main = (owner: string | null): string => {
    const person = owner ?? 'anna';
    const existing = mains.get(person);
    if (existing) return existing;
    const id = store.dispatch(
      { type: 'object.create', kind: 'conversation', data: { kind: 'main', owner: person } },
      'system',
    ).id;
    mains.set(person, id);
    return id;
  };
  const proactive = new Proactive({
    store,
    jobs: new Jobs({ store, open: null }),
    ready: () => ready,
    mainConversation: main,
    runScript,
    now: () => now,
  });
  runs.push(proactive);
  return {
    store,
    proactive,
    main,
    advance: (ms: number) => {
      now = new Date(now.getTime() + ms);
    },
    events: () =>
      Object.values(store.objects)
        .filter((o): o is JarvObject<'message'> => o.kind === 'message')
        .filter((m) => m.data.role === 'event'),
    settings: () =>
      Object.values(store.objects).find(
        (o): o is JarvObject<'settings'> => o.kind === 'settings',
      ) as JarvObject<'settings'>,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('Proaktivität', () => {
  it('plant Zeitpläne, führt sie im Hauptchat ihrer Person aus und schaltet einmalige ab', async () => {
    const { store, proactive, advance, events, main } = setup();
    proactive.start();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'schedule',
        data: {
          title: 'Zählerstand',
          instruction: 'Erinnere an den Zählerstand.',
          repeat: { type: 'once', at: '2026-12-16T11:00:00+01:00' },
          owner: 'ben',
        },
      },
      'agent',
    ).id;
    await flush();
    const schedule = () => store.get(id) as JarvObject<'schedule'>;
    expect(schedule().data.nextRunAt).toBe('2026-12-16T10:00:00.000Z');

    advance(30 * 60_000);
    proactive.tick();
    expect(events()).toHaveLength(0);
    advance(31 * 60_000);
    proactive.tick();
    const [event] = events();
    expect(event?.data).toMatchObject({
      conversationId: main('ben'),
      text: 'Erinnere an den Zählerstand.',
      event: { source: 'schedule', title: 'Zählerstand', sourceId: id },
    });
    expect(schedule().data).toMatchObject({ enabled: false, nextRunAt: null });
    proactive.tick();
    expect(events()).toHaveLength(1);
  });

  it('weckt mit Filter-Skript nur, wenn das Skript etwas ausgibt, und merkt sich Fehler', async () => {
    const workspace = scripts(
      { stdout: '' },
      { stdout: 'Paket ist da\n' },
      { exitCode: 2, stderr: 'curl: not found' },
    );
    const { store, proactive, advance, events } = setup(undefined, true, workspace.run);
    proactive.start();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'schedule',
        data: {
          title: 'Sendung',
          instruction: 'Sag Bescheid, wenn das Paket da ist.',
          repeat: { type: 'interval', minutes: 30 },
          script: 'check-paket',
        },
      },
      'agent',
    ).id;
    await flush();
    const schedule = () => store.get(id) as JarvObject<'schedule'>;
    const run = async () => {
      advance(30 * 60_000);
      proactive.tick();
      await flush();
    };

    await run();
    expect(workspace.ran).toEqual(['check-paket']);
    expect(events()).toHaveLength(0);

    await run();
    expect(events()[0]?.data.event).toMatchObject({ source: 'schedule', payload: 'Paket ist da' });

    await run();
    expect(events()).toHaveLength(1);
    expect(schedule().data.scriptError).toBe('Exit-Code 2: curl: not found');
  });

  it('meldet ein Filter-Skript ohne Arbeitsplatz als Fehler', async () => {
    const { store, proactive, advance, events } = setup();
    proactive.start();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'schedule',
        data: {
          title: 'Sendung',
          instruction: 'Prüfen.',
          repeat: { type: 'interval', minutes: 30 },
          script: 'check-paket',
        },
      },
      'agent',
    ).id;
    await flush();
    advance(30 * 60_000);
    proactive.tick();
    await flush();
    expect(events()).toHaveLength(0);
    expect((store.get(id) as JarvObject<'schedule'>).data.scriptError).toBe(
      'Kein Arbeitsplatz eingerichtet.',
    );
  });

  it('wiederholt tägliche Zeitpläne und überspringt lange verpasste Läufe', async () => {
    const { store, proactive, advance, events } = setup('2026-12-16T05:00:00Z');
    proactive.start();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'schedule',
        data: {
          title: 'Briefing',
          instruction: 'Morgenbriefing',
          repeat: { type: 'daily', time: '07:00' },
        },
      },
      'user',
    ).id;
    await flush();
    const next = () => (store.get(id) as JarvObject<'schedule'>).data.nextRunAt;
    expect(next()).toBe('2026-12-16T06:00:00.000Z');
    advance(60 * 60_000);
    proactive.tick();
    expect(events()).toHaveLength(1);
    expect(next()).toBe('2026-12-17T06:00:00.000Z');
    // Der Core war zwei Tage aus: kein Nachholen, sondern der nächste Termin.
    advance(2 * 24 * 60 * 60_000);
    proactive.tick();
    await flush();
    expect(events()).toHaveLength(1);
    expect(next()).toBe('2026-12-19T06:00:00.000Z');
  });

  it('weckt beim Herzschlag nur bei neuer offener Arbeit, auch nachts', () => {
    const { store, proactive, advance, events, settings } = setup('2026-12-16T09:00:00Z');
    proactive.tick();
    expect(events()).toHaveLength(0);
    expect(settings().data.heartbeat.lastRunAt).toBe('2026-12-16T09:00:00.000Z');

    store.dispatch(
      { type: 'object.create', kind: 'task', data: { title: 'Fahrrad finden' } },
      'agent',
    );
    advance(HEARTBEAT_MS - 1000);
    proactive.tick();
    expect(events()).toHaveLength(0);
    advance(1000);
    proactive.tick();
    expect(events()).toHaveLength(1);
    expect(events()[0]?.data.text).toContain('Fahrrad finden');
    // Im Arbeitsplatz steht der Durchgang als Wächter.
    const jobs = Object.values(store.objects).filter((o) => o.kind === 'job');
    expect(jobs.map((job) => job.data)).toMatchObject([
      { type: 'watcher', watcher: 'heartbeat', state: 'done' },
    ]);

    // Unverändert: still.
    advance(HEARTBEAT_MS);
    proactive.tick();
    expect(events()).toHaveLength(1);

    // Neue Aufgabe nachts (00:30 Berlin): Der Herzschlag arbeitet trotzdem.
    store.dispatch({ type: 'object.create', kind: 'task', data: { title: 'Müll' } }, 'user');
    advance(14 * 60 * 60_000);
    proactive.tick();
    expect(events()).toHaveLength(2);
    expect(events()[1]?.data.text).toContain('Müll');
  });

  it('schlägt im erweiterten Modus im eingestellten Abstand', () => {
    const { store, proactive, advance, settings } = setup('2026-12-16T09:00:00Z');
    proactive.tick();
    const configure = (advanced: boolean) => {
      const { id, data } = settings();
      store.dispatch(
        {
          type: 'object.update',
          id,
          changes: { advanced, heartbeat: { ...data.heartbeat, intervalMinutes: 60 } },
        },
        'user',
      );
    };
    const lastRun = () => settings().data.heartbeat.lastRunAt;

    // Im empfohlenen Modus gilt der Standard, auch wenn ein anderer Abstand gespeichert ist.
    configure(false);
    advance(HEARTBEAT_MS);
    proactive.tick();
    expect(lastRun()).toBe('2026-12-16T09:30:00.000Z');
    expect(settings().data.heartbeat.intervalMinutes).toBe(60);

    configure(true);
    advance(HEARTBEAT_MS);
    proactive.tick();
    expect(lastRun()).toBe('2026-12-16T09:30:00.000Z');
    advance(HEARTBEAT_MS);
    proactive.tick();
    expect(lastRun()).toBe('2026-12-16T10:30:00.000Z');
  });

  it('weckt den Agenten je Person in ihrem Hauptchat, nur mit ihrer Arbeit', () => {
    const { store, proactive, events, main } = setup();
    for (const [owner, title] of [
      ['anna', 'Steuer'],
      ['ben', 'Fahrrad'],
    ] as const) {
      store.dispatch({ type: 'object.create', kind: 'task', data: { title, owner } }, 'agent');
    }
    proactive.tick();
    const byChat = Object.fromEntries(events().map((e) => [e.data.conversationId, e.data.text]));
    expect(byChat[main('anna')]).toContain('Steuer');
    expect(byChat[main('anna')]).not.toContain('Fahrrad');
    expect(byChat[main('ben')]).toContain('Fahrrad');
  });

  it('schweigt beim Herzschlag, solange Claude nicht verbunden ist', () => {
    const { store, proactive, events } = setup('2026-12-16T09:00:00Z', false);
    store.dispatch({ type: 'object.create', kind: 'task', data: { title: 'x' } }, 'agent');
    proactive.tick();
    expect(events()).toHaveLength(0);
  });

  it('nimmt Webhooks nur mit Schlüssel an und bremst schnelle Wiederholungen', () => {
    const { store, proactive, advance, events } = setup();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'webhook',
        data: { title: 'Paket', instruction: 'Sag Bescheid, wenn das Paket da ist.' },
      },
      'user',
    ).id;
    const { key } = (store.get(id) as JarvObject<'webhook'>).data;
    expect(key.length).toBeGreaterThanOrEqual(16);
    expect(proactive.webhook(id, 'falsch', '')).toBe('not_found');
    expect(proactive.webhook('gibt-es-nicht', key, '')).toBe('not_found');
    expect(proactive.webhook(id, key, '{"status":"zugestellt"}')).toBe('ok');
    expect(proactive.webhook(id, key, '')).toBe('too_soon');
    expect(events()[0]?.data).toMatchObject({
      text: 'Sag Bescheid, wenn das Paket da ist.',
      event: { source: 'webhook', payload: '{"status":"zugestellt"}' },
    });
    store.dispatch({ type: 'object.update', id, changes: { enabled: false } }, 'user');
    advance(60_000);
    expect(proactive.webhook(id, key, '')).toBe('disabled');
  });
});

describe('Bausteine eines Auslösers', () => {
  it('filtern einen Webhook mit dem Inhalt als Umgebungsvariable', async () => {
    const workspace = scripts({ stdout: '' }, { stdout: 'Status: zugestellt\n' });
    const { store, proactive, advance, events } = setup(undefined, true, workspace.run);
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'webhook',
        data: { title: 'Paket', instruction: 'Sag Bescheid.', script: 'jq .status' },
      },
      'agent',
    ).id;
    const { key } = (store.get(id) as JarvObject<'webhook'>).data;

    expect(proactive.webhook(id, key, '{"status":"unterwegs"}')).toBe('ok');
    await flush();
    expect(events()).toHaveLength(0);

    advance(60_000);
    proactive.webhook(id, key, '{"status":"zugestellt"}');
    await flush();
    expect(workspace.payloads).toEqual(['{"status":"unterwegs"}', '{"status":"zugestellt"}']);
    expect(events()[0]?.data.event?.payload).toBe('Status: zugestellt');
  });

  it('warten die Verzögerung ab, auch über einen Neustart, und verfallen ausgeschaltet', () => {
    const { store, proactive, advance, events } = setup();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'webhook',
        data: { title: 'Nachtmodus aus', instruction: 'Briefing.', delayMinutes: 20 },
      },
      'agent',
    ).id;
    const { key } = (store.get(id) as JarvObject<'webhook'>).data;
    const pending = () => (store.get(id) as JarvObject<'webhook'>).data.pending;

    proactive.webhook(id, key, 'aus');
    expect(events()).toHaveLength(0);
    expect(pending()?.payload).toBe('aus');

    advance(19 * 60_000);
    proactive.tick();
    expect(events()).toHaveLength(0);
    advance(60_000);
    proactive.tick();
    expect(events()[0]?.data.event).toMatchObject({ source: 'webhook', payload: 'aus' });
    expect(pending()).toBeNull();

    advance(60_000);
    proactive.webhook(id, key, '');
    store.dispatch({ type: 'object.update', id, changes: { enabled: false } }, 'user');
    advance(20 * 60_000);
    proactive.tick();
    expect(events()).toHaveLength(1);
    expect(pending()).toBeNull();
  });
});

describe('Beobachter-Treffer', () => {
  it('wecken den Agenten im Hauptchat des Besitzers mit den Zeilen als Daten', () => {
    const { store, proactive, main, events } = setup();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'watcher',
        data: {
          title: 'Container',
          instruction: 'Prüf, was los ist.',
          command: 'docker events',
          pattern: 'die',
          owner: 'ben',
        },
      },
      'user',
    ).id;
    proactive.watched(id, ['web die', 'db die'], 2);
    expect(events()[0]?.data).toMatchObject({
      conversationId: main('ben'),
      text: 'Prüf, was los ist.',
      event: { source: 'watcher', title: 'Container', sourceId: id },
    });
    expect(events()[0]?.data.event?.payload).toBe('web die\ndb die\n… 2 more matching lines');
    expect((store.get(id) as JarvObject<'watcher'>).data.lastMatchAt).not.toBeNull();

    store.dispatch({ type: 'object.update', id, changes: { enabled: false } }, 'user');
    proactive.watched(id, ['noch eins']);
    expect(events()).toHaveLength(1);
  });
});
