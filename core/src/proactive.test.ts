import { DEFAULT_HEARTBEAT_INTERVAL, type JarvObject, type WatchStart } from '@jarvos/schema';
import { afterEach, describe, expect, it } from 'vitest';
import { Jobs } from './jobs.js';
import { MAX_RUNS, Proactive } from './proactive.js';
import { ensureSettings } from './settings.js';
import { Store } from './store.js';
import type { OpenWatch, WatchHandlers } from './watchers.js';

const HEARTBEAT_MS = DEFAULT_HEARTBEAT_INTERVAL * 60_000;

const stores: Store[] = [];
const runs: Proactive[] = [];
afterEach(() => {
  for (const p of runs.splice(0)) p.stop();
  for (const s of stores.splice(0)) s.close();
});

interface Opened {
  start: WatchStart;
  on: WatchHandlers;
  stopped: boolean;
}

/**
 * Ein Arbeitsplatz für Abläufe. Mit `auto` arbeitet er Abläufe der Form
 * `jarvos-prompt 'Auftrag'` sofort ab; alle anderen steuert der Test über `opened`.
 */
function fakeWorkspace({ auto = true } = {}) {
  const opened: Opened[] = [];
  const open: OpenWatch = (start, on) => {
    const entry: Opened = { start, on, stopped: false };
    opened.push(entry);
    const simple = /^jarvos-prompt '([^']*)'$/.exec(start.command);
    if (auto && simple?.[1] !== undefined) {
      on.prompt?.(simple[1], null);
      on.exit(0, '');
    }
    return () => {
      entry.stopped = true;
    };
  };
  return { opened, open };
}

function setup(
  start = '2026-12-16T09:00:00Z',
  ready = true,
  open: OpenWatch | null = fakeWorkspace().open,
  limited: () => boolean = () => false,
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
  const reported: { owner: string | null; label: string; data: string }[] = [];
  const proactive = new Proactive({
    store,
    jobs: new Jobs({ store, open: null }),
    ready: () => ready,
    limited,
    mainConversation: main,
    open,
    report: (owner, label, data) => reported.push({ owner, label, data }),
    now: () => now,
  });
  runs.push(proactive);
  return {
    store,
    proactive,
    main,
    reported,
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
  it('weckt bei erschöpftem Kontingent erst nach der Freigabe mit einem Sammelauftrag', () => {
    let limited = true;
    const { store, proactive, events } = setup(
      undefined,
      true,
      fakeWorkspace().open,
      () => limited,
    );
    for (const title of ['Erster Auftrag', 'Zweiter Auftrag']) {
      const { id } = store.dispatch(
        {
          type: 'object.create',
          kind: 'schedule',
          data: {
            title,
            repeat: { type: 'interval', minutes: 30 },
            run: `jarvos-prompt '${title}'`,
          },
        },
        'user',
      );
      expect(proactive.runNow(id)).toBe(true);
    }
    proactive.tick();
    expect(events()).toHaveLength(0);
    limited = false;
    proactive.tick();
    proactive.tick();
    expect(events()).toHaveLength(1);
    expect(events()[0]?.data.text).toContain('2 queued trigger requests');
    expect(events()[0]?.data.event?.payload).toContain('Erster Auftrag');
    expect(events()[0]?.data.event?.payload).toContain('Zweiter Auftrag');
  });

  it('bündelt automatische Zeit-Auslöser einer Minute je Gespräch in einem Modellauftrag', async () => {
    const workspace = fakeWorkspace({ auto: false });
    const { store, proactive, advance, events } = setup(undefined, true, workspace.open);
    proactive.start();
    for (const title of ['Erster Auftrag', 'Zweiter Auftrag']) {
      store.dispatch(
        {
          type: 'object.create',
          kind: 'schedule',
          data: { title, repeat: { type: 'once', at: '2026-12-16T09:01:00Z' }, run: 'test' },
        },
        'user',
      );
    }
    await flush();
    advance(60_000);
    proactive.tick();
    expect(workspace.opened).toHaveLength(2);
    workspace.opened[0]?.on.prompt?.('Erster Auftrag', null);
    workspace.opened[0]?.on.exit(0, '');
    advance(59_000);
    workspace.opened[1]?.on.prompt?.('Zweiter Auftrag', 'Zweite Daten');
    workspace.opened[1]?.on.exit(0, '');
    proactive.tick();
    expect(events()).toHaveLength(0);
    advance(1_000);
    proactive.tick();
    proactive.tick();
    expect(events()).toHaveLength(1);
    expect(events()[0]?.data.text).toContain('2 scheduled requests');
    expect(events()[0]?.data.event?.payload).toContain('Erster Auftrag');
    expect(events()[0]?.data.event?.payload).toContain('Zweite Daten');
  });

  it('räumt die geplante Fortsetzung beim Schließen der Aufgabe auf', async () => {
    const { store, proactive } = setup();
    const { id: taskId } = store.dispatch(
      {
        type: 'object.create',
        kind: 'task',
        data: { title: 'Rückblick', status: 'paused' },
      },
      'user',
    );
    const { id } = store.dispatch(
      {
        type: 'object.create',
        kind: 'schedule',
        data: {
          title: 'Fortsetzen',
          taskId,
          repeat: { type: 'once', at: '2026-12-16T12:00:00Z' },
          run: 'true',
        },
      },
      'user',
    );
    proactive.start();
    expect(store.get(id)).toBeDefined();
    store.dispatch({ type: 'object.update', id: taskId, changes: { status: 'closed' } }, 'user');
    await flush();
    expect(store.get(id)).toBeUndefined();
  });

  it('plant Zeitpläne, führt sie im Hauptchat ihrer Person aus und löscht einmalige nach dem Ende', async () => {
    const { store, proactive, advance, events, main } = setup();
    proactive.start();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'schedule',
        data: {
          title: 'Zählerstand',
          run: "jarvos-prompt 'Erinnere an den Zählerstand.'",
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
    advance(60_000);
    proactive.tick();
    const [event] = events();
    expect(event?.data).toMatchObject({
      conversationId: main('ben'),
      text: 'Erinnere an den Zählerstand.',
      event: { source: 'schedule', title: 'Zählerstand', sourceId: id },
    });
    expect(store.get(id)).toBeUndefined();
    proactive.tick();
    expect(events()).toHaveLength(1);
  });

  it('wartet bei einmaligen Zeitplänen bis zur letzten Ausgabe und startet nicht doppelt', async () => {
    const workspace = fakeWorkspace({ auto: false });
    const { store, proactive, advance, events } = setup(undefined, true, workspace.open);
    proactive.start();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'schedule',
        data: {
          title: 'Später',
          run: 'sleep 10',
          repeat: { type: 'once', at: '2026-12-16T09:01:00Z' },
        },
      },
      'user',
    ).id;
    await flush();
    advance(60000);
    proactive.tick();
    await flush();
    proactive.tick();
    expect(workspace.opened).toHaveLength(1);
    const entry = workspace.opened[0];
    expect(entry?.stopped).toBe(false);
    expect(store.get(id)?.data).toMatchObject({ enabled: true, nextRunAt: null });
    entry?.on.prompt?.('Erledigt', null);
    entry?.on.exit(0, '');
    expect(store.get(id)).toBeUndefined();
    advance(60_000);
    proactive.tick();
    expect(events()[0]?.data.text).toBe('Erledigt');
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
          run: "jarvos-prompt 'Morgenbriefing'",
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
    advance(60_000);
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

  it('hält den eingestellten Abstand in beiden Bedienmodi', () => {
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

    // Das Ausblenden der technischen Bedienelemente ändert den Abstand nicht.
    configure(false);
    advance(HEARTBEAT_MS);
    proactive.tick();
    expect(lastRun()).toBe('2026-12-16T09:00:00.000Z');
    expect(settings().data.heartbeat.intervalMinutes).toBe(60);

    configure(true);
    advance(HEARTBEAT_MS);
    proactive.tick();
    expect(lastRun()).toBe('2026-12-16T10:00:00.000Z');
    advance(HEARTBEAT_MS);
    proactive.tick();
    expect(lastRun()).toBe('2026-12-16T10:00:00.000Z');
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

  it('nimmt Webhooks nur mit Schlüssel an und bündelt schnelle Wiederholungen', () => {
    const { store, proactive, advance, events } = setup();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'webhook',
        data: { title: 'Paket', run: "jarvos-prompt 'Sag Bescheid, wenn das Paket da ist.'" },
      },
      'user',
    ).id;
    const { key } = (store.get(id) as JarvObject<'webhook'>).data;
    expect(key.length).toBeGreaterThanOrEqual(16);
    expect(proactive.webhook(id, 'falsch', '')).toBe('not_found');
    expect(proactive.webhook('gibt-es-nicht', key, '')).toBe('not_found');
    expect(proactive.webhook(id, key, '{"status":"zugestellt"}')).toBe('ok');
    expect(proactive.webhook(id, key, 'Zweite Nachricht')).toBe('ok');
    expect(proactive.webhook(id, key, 'Dritte Nachricht')).toBe('ok');
    expect(events()).toHaveLength(1);
    expect(events()[0]?.data).toMatchObject({
      text: 'Sag Bescheid, wenn das Paket da ist.',
      event: { source: 'webhook', payload: '{"status":"zugestellt"}' },
    });
    advance(60_000);
    proactive.tick();
    expect(events()[1]?.data.event?.payload).toBe('Zweite Nachricht\n\nDritte Nachricht');
    proactive.rotateWebhook(id);
    expect(proactive.webhook(id, key, '')).toBe('not_found');
    const replacement = (store.get(id) as JarvObject<'webhook'>).data.key;
    expect(replacement).not.toBe(key);
    store.dispatch({ type: 'object.update', id, changes: { enabled: false } }, 'user');
    expect(proactive.webhook(id, replacement, '')).toBe('disabled');
  });
});

describe('Ablauf eines Auslösers', () => {
  const webhook = (store: Store, run: string) => {
    const { id } = store.dispatch(
      { type: 'object.create', kind: 'webhook', data: { title: 'Paket', run, owner: 'ben' } },
      'agent',
    );
    return { id, key: (store.get(id) as JarvObject<'webhook'>).data.key };
  };

  it('läuft mit dem Inhalt als Umgebungsvariable und weckt nur über jarvos-prompt', () => {
    const workspace = fakeWorkspace({ auto: false });
    const { store, proactive, main, events, reported } = setup(undefined, true, workspace.open);
    const { id, key } = webhook(store, 'mein-ablauf');

    proactive.webhook(id, key, '{"status":"zugestellt"}');
    const [run] = workspace.opened;
    expect(run?.start).toEqual({
      command: 'mein-ablauf',
      env: { JARVOS_PAYLOAD: '{"status":"zugestellt"}' },
      prompts: true,
    });
    run?.on.line('nur im Arbeitsplatz');
    expect(events()).toHaveLength(0);

    run?.on.prompt?.('Sag Bescheid.', null);
    run?.on.prompt?.('Und das hier.', 'eigene Daten');
    expect(events().map((e) => e.data)).toMatchObject([
      {
        conversationId: main('ben'),
        text: 'Sag Bescheid.',
        event: {
          source: 'webhook',
          title: 'Paket',
          sourceId: id,
          payload: '{"status":"zugestellt"}',
        },
      },
      { text: 'Und das hier.', event: { payload: 'eigene Daten' } },
    ]);

    run?.on.event?.('Neue Mail von der Bank');
    expect(events()).toHaveLength(2);
    expect(reported).toEqual([{ owner: 'ben', label: 'Paket', data: 'Neue Mail von der Bank' }]);
  });

  it('zeigt Fehler am Auslöser, bis ein Lauf gelingt', () => {
    const workspace = fakeWorkspace({ auto: false });
    const { store, proactive, advance } = setup(undefined, true, workspace.open);
    const { id, key } = webhook(store, 'x');
    const runError = () => (store.get(id) as JarvObject<'webhook'>).data.runError;

    proactive.webhook(id, key, '');
    workspace.opened[0]?.on.exit(2, 'curl: not found');
    expect(runError()).toBe('curl: not found');
    advance(60_000);
    proactive.webhook(id, key, '');
    workspace.opened[1]?.on.exit(0, '');
    expect(runError()).toBeNull();
  });

  it('meldet einen Ablauf ohne Arbeitsplatz als Fehler', () => {
    const { store, proactive, events } = setup(undefined, true, null);
    const { id, key } = webhook(store, "jarvos-prompt 'x'");
    proactive.webhook(id, key, '');
    expect(events()).toHaveLength(0);
    expect((store.get(id) as JarvObject<'webhook'>).data.runError).toBe(
      'Kein Arbeitsplatz eingerichtet.',
    );
  });

  it('begrenzt gleichzeitige Abläufe und beendet sie mit dem Auslöser', () => {
    const workspace = fakeWorkspace({ auto: false });
    const { store, proactive, advance } = setup(undefined, true, workspace.open);
    proactive.start();
    const { id, key } = webhook(store, 'sleep 1200; jarvos-prompt x');
    for (let i = 0; i <= MAX_RUNS; i += 1) {
      proactive.webhook(id, key, '');
      advance(60_000);
    }
    expect(workspace.opened).toHaveLength(MAX_RUNS);
    expect((store.get(id) as JarvObject<'webhook'>).data.runError).toMatch(/gleichzeitig/);

    // Ausgeschaltet enden alle laufenden Abläufe.
    store.dispatch({ type: 'object.update', id, changes: { enabled: false } }, 'user');
    expect(workspace.opened.every((run) => run.stopped)).toBe(true);
  });
});

describe('Skript-Auslöser', () => {
  it('starten den Ablauf mit den neuen Zeilen als Inhalt', () => {
    const { store, proactive, main, events } = setup();
    const id = store.dispatch(
      {
        type: 'object.create',
        kind: 'watcher',
        data: {
          title: 'Container',
          command: 'docker events',
          run: "jarvos-prompt 'Prüf, was los ist.'",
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
    expect(events()[0]?.data.event?.payload).toBe('web die\ndb die\n… 2 more lines');
    expect((store.get(id) as JarvObject<'watcher'>).data.lastMatchAt).not.toBeNull();
    expect(proactive.runNow(id)).toBe(true);
    expect(events()[1]?.data.event?.payload).toBe('Jarv-OS test event');

    store.dispatch({ type: 'object.update', id, changes: { enabled: false } }, 'user');
    proactive.watched(id, ['noch eins']);
    expect(events()).toHaveLength(2);
  });
});

it.each([59, 60, 61, 120])('Nachholgrenze nach %i Minuten', async (minutes) => {
  const w = fakeWorkspace();
  const { store, advance, proactive } = setup(undefined, true, w.open);
  proactive.start();
  const { id } = store.dispatch(
    {
      type: 'object.create',
      kind: 'schedule',
      data: {
        title: 'Test',
        run: "jarvos-prompt 'Test'",
        repeat: { type: 'once', at: '2026-12-16T09:01:00Z' },
      },
    },
    'user',
  );
  await flush();
  advance((minutes + 1) * 60000);
  proactive.tick();
  proactive.tick();
  expect(w.opened.length).toBe(minutes <= 60 ? 1 : 0);
  expect(store.get(id)).toBeUndefined();
});

it('lehnt neue Einmalauslöser in der Vergangenheit serverseitig ab', () => {
  const { store } = setup();
  expect(() =>
    store.dispatch(
      {
        type: 'object.create',
        kind: 'schedule',
        data: {
          title: 'Vergangen',
          run: 'printf test',
          repeat: { type: 'once', at: '2026-12-16T08:59:00Z' },
        },
      },
      'user',
    ),
  ).toThrow('Zeitpunkt in der Zukunft');
});
it('schließt unterbrochene Einmalläufe ohne Wiederholung ab', async () => {
  const w = fakeWorkspace({ auto: false });
  const { store, advance, proactive } = setup(undefined, true, w.open);
  proactive.start();
  const { id } = store.dispatch(
    {
      type: 'object.create',
      kind: 'schedule',
      data: {
        title: 'Test',
        run: 'sleep 10',
        repeat: { type: 'once', at: '2026-12-16T09:01:00Z' },
      },
    },
    'user',
  );
  await flush();
  advance(60000);
  proactive.tick();
  proactive.stop();
  proactive.start();
  proactive.tick();
  expect(w.opened.length).toBe(1);
  expect(store.get(id)).toBeUndefined();
});
it('behält das Raster bei langem Ausfall bei', async () => {
  const w = fakeWorkspace();
  const { store, advance, proactive } = setup(undefined, true, w.open);
  proactive.start();
  const { id } = store.dispatch(
    {
      type: 'object.create',
      kind: 'schedule',
      data: {
        title: 'Test',
        run: "jarvos-prompt 'Test'",
        repeat: { type: 'interval', minutes: 5 },
      },
    },
    'user',
  );
  await flush();
  advance(300000);
  proactive.tick();
  advance(7200000);
  proactive.tick();
  advance(20000);
  proactive.tick();
  expect(w.opened.length).toBe(1);
  expect(store.get(id)?.data).toMatchObject({ nextRunAt: '2026-12-16T11:10:00.000Z' });
});
