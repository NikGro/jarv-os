/* global getComputedStyle, document, location, innerWidth, innerHeight, MutationObserver, HTMLTextAreaElement */
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { MessageData, SettingsData } from '@jarvos/schema';

/** Ein Bildpunkt als Bildschirmfoto. */
const PIXEL = 'R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** Verlauf des Terminals: genug, um zu scrollen, dazu eine lange Ausgabe. */
const commands = Array.from({ length: 8 }, (_, index) => ({
  id: `k${index}`,
  command: index === 7 ? 'python3 auswerten.py' : `ls projekte/teil-${index}`,
  cwd: null,
  startedAt: `2026-01-01T10:0${index}:00Z`,
  result: {
    exitCode: 0,
    stdout: Array.from({ length: index === 7 ? 40 : 6 }, (_, line) => `Zeile ${line + 1}`).join(
      '\n',
    ),
    stderr: '',
    timedOut: false,
    truncated: false,
    durationMs: 10,
  },
}));
// Budget: Was der Browser vor der ersten Ansicht lädt, ohne das 3D-Wesen, komprimiert.
const FIRST_LOAD_KB = 370;
const index = fs.readFileSync('../web/dist/index.html', 'utf8');
const firstLoad = [...index.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].reduce(
  (sum, [, path]) => sum + gzipSync(fs.readFileSync('../web/dist' + path)).length / 1024,
  0,
);
console.log(`Erstes Laden: ${firstLoad.toFixed(0)} von ${FIRST_LOAD_KB} KB`);
assert.ok(firstLoad > 100 && firstLoad < FIRST_LOAD_KB, `Erstes Laden: ${firstLoad.toFixed(0)} KB`);
const srv = http
  .createServer((req, res) => {
    const path = req.url === '/' ? '/index.html' : req.url;
    res.setHeader(
      'content-type',
      path.endsWith('.js')
        ? 'text/javascript'
        : path.endsWith('.css')
          ? 'text/css'
          : path.endsWith('html')
            ? 'text/html'
            : 'application/octet-stream',
    );
    if (path.includes('..') || !fs.existsSync('../web/dist' + path))
      return res.writeHead(404).end();
    res.end(fs.readFileSync('../web/dist' + path));
  })
  .listen(8080, '127.0.0.1');
/** Nachrichten m<from> bis vor m<to>, im Minutenabstand. */
const testImage = {
  name: 'Bild.gif',
  path: 'Upload-12345678-1234-1234-1234-123456789012/Bild.gif',
  size: 34,
};
const chatMessages = (from, to) =>
  Object.fromEntries(
    Array.from({ length: to - from }, (_, n) => {
      const i = from + n;
      const createdAt = new Date(Date.UTC(2026, 0, 1, 10, i)).toISOString();
      const text = i === 23 ? 'Letzte Testnachricht' : `Testnachricht ${i + 1}`;
      const data = MessageData.parse({
        conversationId: 'q',
        role: i === 21 ? 'user' : 'agent',
        context: i === 21 ? { files: [testImage] } : undefined,
        attachments: i === 20 ? [{ id: 'image', at: text.length }] : [],
        fileRequest: i === 22 ? 'Bitte PDF' : undefined,
        text,
      });
      return [`m${i}`, { id: `m${i}`, kind: 'message', createdAt, updatedAt: createdAt, data }];
    }),
  );
/** Der Agent arbeitet, während ein Tresor-Formular offen ist und zwei Nachrichten warten. */
const workingChat = () => {
  const object = (id, minute, kind, data) => [
    id,
    { id, kind, createdAt: new Date(Date.UTC(2026, 0, 2, 10, minute)).toISOString(), data },
  ];
  const message = (id, minute, data) =>
    object(id, minute, 'message', MessageData.parse({ conversationId: 'q', text: '', ...data }));
  return Object.fromEntries([
    message('u1', 0, { role: 'user', text: 'Verbinde GitHub' }),
    message('a1', 1, {
      role: 'agent',
      text: 'Ich sehe im Tresor nach.\n\nTrag den Token ins Formular ein.',
      tools: ['list_vault', 'request_secret'],
      attachments: [{ id: 'f1', at: 24 }],
    }),
    object('f1', 1, 'secret_request', {
      conversationId: 'q',
      name: 'GitHub',
      fields: [{ label: 'Token', secret: true, value: '' }],
      reason: 'Damit ich deine Projekte lesen kann',
      state: 'pending',
    }),
    message('u2', 2, { role: 'user', text: 'Wo finde ich den Token?' }),
    message('a2', 3, {
      role: 'agent',
      status: 'streaming',
      phase: 'working',
      text: 'Ich schaue in der Anleitung nach.',
      tools: ['browser_open'],
    }),
    ...['Und wie lange gilt er?', 'Danke dir!'].map((text, n) =>
      object(`w${n + 1}`, 4 + n, 'waiting_message', {
        conversationId: 'q',
        text,
        inserted: false,
      }),
    ),
  ]);
};
const review = {
  state: 'review',
  online: false,
  files: ['a.md'],
  bytes: 4,
  open: '- Kalender neu verbinden',
  left: ['lang.md'],
  gaps: ['skills/tee/run.sh'],
  applied: 0,
  review: {
    id: 'r',
    changed: false,
    changes: [
      { kind: 'user', content: 'Mag Tee.', previous: 'Mag Kaffee.' },
      {
        kind: 'skill',
        name: 'tee-kochen',
        description: 'Wenn Tee gewünscht ist',
        instructions: 'Ziehen lassen',
        files: [{ from: 'a.md', path: 'scripts/run.sh' }],
        previous: '',
      },
      {
        kind: 'trigger',
        trigger: {
          type: 'schedule',
          title: 'Morgenbriefing',
          repeat: { type: 'daily', time: '07:00', days: [1, 2] },
          run: 'jarvos-prompt "Briefing"',
        },
      },
      { kind: 'note', path: 'projekte/garten.md', content: 'Beete' },
      { kind: 'journal', topic: 'Teesorten', summary: 'Im Mai', details: '' },
    ],
  },
};
// Nach einem mehrzeiligen Entwurf passt React die Höhe erst nach dem Eingabeereignis an.
// Beide Elemente im selben Frame messen, auch während die Tastatur verschwindet.
async function checkComposer(page, label) {
  const button = page.getByRole('button', { name: label, exact: true });
  await button.waitFor();
  await page.waitForFunction(
    (node) => {
      const input = node.form?.querySelector('textarea');
      if (!input || input.scrollHeight > 40) return false;
      const field = input.getBoundingClientRect();
      const control = node.getBoundingClientRect();
      return (
        field.height > 0 &&
        Math.abs(field.y + field.height / 2 - (control.y + control.height / 2)) < 1
      );
    },
    await button.elementHandle(),
  );
}
const b = await chromium.launch({
  executablePath: process.env.JARVOS_CHROMIUM || '/usr/bin/chromium',
  args: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--disable-webgl',
    '--host-resolver-rules=MAP jarv.test 127.0.0.1',
  ],
});
try {
  for (const width of [320, 390, 1280]) {
    const p = await b.newPage({
      viewport: { width, height: 844 },
      hasTouch: width < 500,
      isMobile: width < 500,
      locale: 'de-DE',
      colorScheme: width === 390 ? 'dark' : 'light',
      reducedMotion: width === 320 ? 'reduce' : 'no-preference',
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(() => localStorage.setItem('jarvos.creature-place', 'composer'));
    if (width === 390)
      await p.addInitScript(() => {
        let pending = 'demo';
        globalThis.webkit = {
          messageHandlers: {
            jarv: {
              postMessage: async ({ type }) => {
                if (type === 'sharePending') return pending;
                if (type === 'shareRead') return { text: 'Geteilt', files: [] };
                if (type === 'shareDone') pending = null;
              },
            },
          },
        };
      });
    let stored = 'Start',
      wire,
      limited = false,
      deviceChecks = 0,
      systemRequest,
      report,
      accepted,
      summaryCalls = 0,
      onboarded = true,
      migration = review,
      provider = 'missing',
      busy = false,
      inserted = false,
      releaseHistory;
    let sent;
    const recognition = Promise.withResolvers();
    let delayRecognition = false,
      speechCalls = 0,
      voiceSends = 0,
      voiceTest = false;
    await p.route('**/speech/transcribe*', async (route) => {
      speechCalls++;
      assert.ok(route.request().postDataBuffer().length > 8000);
      if (delayRecognition) {
        await recognition.promise;
      }
      await route.fulfill({ json: { text: 'Hallo Jarv' } });
    });
    if (width === 1280)
      await p.addInitScript(() => {
        globalThis.SpeechRecognition = class {
          start() {
            this.onresult({ results: [[{ transcript: 'Hallo' }]] });
          }
          stop() {
            this.onresult({ results: [[{ transcript: 'Hallo Jarv' }]] });
            this.onend();
          }
          abort() {
            this.onend();
          }
        };
      });
    await p.route('**/files/download*', (route) =>
      route.fulfill({
        status: 200,
        headers: {
          'content-type': 'application/octet-stream',
          'content-disposition': 'attachment; filename="Bild.gif"',
          'x-content-type-options': 'nosniff',
        },
        body: Buffer.from(PIXEL, 'base64'),
      }),
    );
    await p.route('**/files/upload*', (route) =>
      route.fulfill({
        status: 201,
        json: route.request().url().endsWith('Bild.gif')
          ? testImage
          : {
              name: 'Beleg.pdf',
              size: 4,
              path: 'Upload-12345678-1234-1234-1234-123456789012/Beleg.pdf',
            },
      }),
    );
    await p.routeWebSocket(/.*/, (ws) => {
      wire = ws;
      ws.onMessage((m) => {
        const { type, method, requestId, params } = JSON.parse(m);
        if (type === 'action') {
          sent = JSON.parse(m).action;
          if (voiceTest && sent.kind === 'message') voiceSends++;
          if (busy || (voiceTest && width !== 390))
            return ws.send(JSON.stringify({ type: 'result', requestId, ok: true, id: 'w1' }));
          return ws.send(
            JSON.stringify({ type: 'result', requestId, ok: false, error: 'Testfehler' }),
          );
        }
        if (method === 'memory.write') {
          stored = params.content;
          setTimeout(() => {
            ws.send(JSON.stringify({ type: 'notify', topic: 'memory' }));
            ws.send(JSON.stringify({ type: 'response', requestId, ok: true, result: null }));
          }, 650);
          return;
        }
        if (method === 'chat.insert') inserted = true;
        if (method === 'system.update') systemRequest = params.request;
        if (method === 'report.send') report = params;
        if (method === 'migration.review') accepted = params;
        if (method === 'history.summarize') {
          assert.deepEqual(params, { query: 'Testnachricht 5', language: 'de' });
          summaryCalls++;
        }
        // Die ersten älteren Nachrichten kommen sofort, die nächsten erst auf Zuruf.
        if (method === 'chat.history') {
          const first = params.before === 'm10';
          const page = first ? chatMessages(0, 10) : chatMessages(-20, 0);
          const respond = () =>
            ws.send(
              JSON.stringify({
                type: 'response',
                requestId,
                ok: true,
                result: { objects: page, older: first },
              }),
            );
          if (first) respond();
          else releaseHistory = respond;
          return;
        }
        const result =
          {
            'access.current': { onboarded, resetRequired: false },
            'system.status': {
              version: '1.0',
              available: '1.1',
              notes: 'Neuigkeiten der Testversion',
              state: 'loading',
              ready: false,
              progress: 0.42,
              remainingSeconds: 130,
              checkedAt: null,
            },
            'report.send': { url: 'https://github.com/NikGro/jarv-os/issues/1' },
            'remote.status': { state: 'online', link: 'jarvos://pair?k=test&d=test' },
            'account.provider.start':
              params?.provider === 'chatgpt'
                ? { id: 'test', code: 'TEST-ONLY', url: 'https://auth.openai.com/codex/device' }
                : { id: 'test', url: 'https://accounts.google.com/' },
            'account.provider.finish':
              method === 'account.provider.finish' && !params.cancel && ++deviceChecks === 2,
            'account.status': {
              state: provider,
              connected: [],
              limit: limited ? { until: null } : null,
            },
            'history.search': params?.query
              ? [
                  {
                    id: 'm4',
                    conversationId: 'q',
                    kind: 'message',
                    title: 'Chat',
                    excerpt: 'Testnachricht 5',
                  },
                  {
                    id: 'archive-1',
                    conversationId: 'q',
                    kind: 'archive',
                    title: 'Aus dem August',
                    excerpt: 'Ein älterer Eintrag',
                  },
                ]
              : [],
            'history.summarize': 'Zusammenfassung der Testnachricht',
            'mcp.list': [],
            'mcp.catalog': [
              { name: 'Demo MCP', description: 'Test', endpoint: 'https://demo.example/mcp' },
            ],
            'connectors.available': { google: true, microsoft: true, icloud: true },
            'memory.read': { content: stored, limit: 5000 },
            'workspace.status': { state: 'online' },
            'workspace.list': [
              ['projekte', 'folder', 0],
              ['notiz.md', 'file', 320],
              ['strand.jpg', 'file', 2_400_000],
            ].map(([name, type, size]) => ({
              name,
              path: name,
              type,
              size,
              modifiedAt: '2026-01-01T10:00:00Z',
            })),
            'workspace.read': {
              path: 'notiz.md',
              size: 320,
              content: '# Garten\n\n- Beete **umgraben**\n- Tomaten vorziehen',
              binary: false,
              tooLarge: false,
            },
            'workspace.history': commands,
            'workspace.browser': {
              url: 'https://beispiel.example/garten',
              title: 'Garten im Frühjahr',
              screenshot: PIXEL,
              at: '2026-01-01T10:00:00Z',
            },
            'vault.list': [
              {
                id: 'test',
                name: 'Beispiel'.repeat(30),
                note: 'Notiz'.repeat(80),
                fields: [{ label: 'Feld'.repeat(70), secret: false, value: 'Wert'.repeat(80) }],
                uses: [],
              },
            ],
            'tools.list': ['browser_open', 'run_command', 'ssh', 'read_image_text'].map((name) => ({
              name,
              source: 'jarvos',
            })),
            'programs.list': {
              system: ['chromium', 'git', 'python3'].map((name) => ({ name, version: '1' })),
              installed: [
                {
                  source: 'apt',
                  name: 'ffmpeg',
                  version: '7.1',
                  summary: 'Tools for transcoding multimedia files',
                  purpose: 'Wandelt Videos und Musik um',
                },
              ],
            },
            'programs.search': [
              { name: 'ffmpeg', summary: 'Tools for transcoding', installed: true },
              { name: 'ffmpegthumbs', summary: 'Video thumbnails', installed: false },
            ],
            'migration.status': migration,
          }[method] ?? [];
        ws.send(JSON.stringify({ type: 'response', requestId, ok: true, result }));
      });
      const objects = {
        q: { id: 'q', kind: 'conversation', data: { kind: 'main', owner: 'p', title: 'Chat' } },
        c: {
          id: 'c',
          kind: 'creature',
          data: {
            name: 'Jarv',
            color: '#003399',
            shape: 'round',
            eyes: 'bean',
            glasses: 'round',
            texture: 'fluffy',
            accessories: [],
          },
        },
        s: {
          id: 's',
          kind: 'settings',
          data: { ...SettingsData.parse({}), advanced: width === 390 },
        },
      };
      if (width === 1280) objects.s.data.speech.engine = 'device';
      if (width === 390) {
        Object.assign(objects, chatMessages(10, 24), {
          image: { id: 'image', kind: 'file', data: { conversationId: 'q', ...testImage } },
        });
      }
      if (busy) Object.assign(objects, workingChat());
      for (const o of Object.values(objects)) {
        o.createdAt ??= '2026-01-01T10:00:00Z';
        o.updatedAt = o.createdAt;
      }
      setTimeout(
        () =>
          ws.send(
            JSON.stringify({
              type: 'snapshot',
              seq: 1,
              objects,
              older: width === 390 ? ['q'] : [],
            }),
          ),
        100,
      );
    });
    await p.goto('http://127.0.0.1:8080/#chat');
    p.setDefaultTimeout(10000);
    await p.waitForTimeout(900);
    for (const route of [
      'chat',
      'triggers',
      'workspace/files',
      'workspace/file%2Fnotiz.md',
      'workspace/terminal',
      'workspace/desktop',
      'workspace/watchers',
      'workspace/skills',
      'workspace/skills%2Fconnectors%2Fcatalog',
      'workspace/skills%2Fconnectors%2Fcustom',
      'workspace/skills%2Ftools',
      'workspace/skills%2Ftools%2Fcatalog',
      'memory/user',
      'memory/decisions',
      'settings',
      'settings/claude',
      'settings/advanced',
      'settings/migration',
      'settings/app',
      'settings/updates',
      'settings/report',
      'settings/creature',
    ]) {
      console.log(width, route);
      const editor = route === 'settings/creature' && width < 768;
      if (editor) {
        // The spinner appears for as little as a single frame.
        await p.evaluate(() => {
          const observer = new MutationObserver(() => {
            const rect = document
              .querySelector('[role=status] svg.lucide-loader-circle')
              ?.getBoundingClientRect();
            if (!rect?.width) return;
            document.body.dataset.loaderCentered = String(
              Math.abs(rect.x + rect.width / 2 - innerWidth / 2) <= 2 &&
                Math.abs(rect.y + rect.height / 2 - innerHeight / 2) <= 2,
            );
            observer.disconnect();
          });
          observer.observe(document.body, { childList: true, subtree: true });
        });
      }
      await p.evaluate((r) => {
        location.hash = r;
      }, route);
      if (editor) {
        await p.locator('[data-slot=card]:visible').nth(3).waitFor();
        await p.evaluate(async () => {
          await document.fonts.ready;
        });
      } else await p.waitForTimeout(450);
      assert.deepEqual(errors, []);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      if (editor) {
        assert.equal(await p.getAttribute('body', 'data-loader-centered'), 'true');
        const cards = p.locator('[data-slot=card]:visible');
        assert.ok((await cards.count()) >= 4);
        assert.ok(
          await cards.evaluateAll((nodes) =>
            nodes.every((node) => {
              const { left, right } = node.getBoundingClientRect();
              return left >= 0 && right <= innerWidth && node.scrollWidth <= node.clientWidth + 1;
            }),
          ),
        );
      }
      if (route === 'settings/app') {
        await p.getByRole('img', { name: 'QR-Code zum Koppeln der App' }).waitFor();
        await p.getByText('Auch unterwegs erreichbar').waitFor();
      }
      if (route === 'settings/migration' && width === 390) {
        await p.getByText('Vom bisherigen Assistenten geschwärzt').click();
        await p.getByText('skills/tee/run.sh').waitFor();
        await p.getByText('Noch offen').click();
        await p.getByText('Kalender neu verbinden').waitFor();
        await p.getByText('Automationen, erst einmal pausiert').click();
        await p.getByText('Morgenbriefing').click();
        await p.getByText(/Mo, Di um 07:00/).waitFor();
        await p.getByRole('main').getByText('Skills', { exact: true }).click();
        await p.getByRole('checkbox', { name: 'tee-kochen' }).click();
        await p.getByRole('button', { name: '4 übernehmen' }).click();
        await p.waitForTimeout(100);
        assert.deepEqual(accepted, { id: 'r', accept: [0, 2, 3, 4] });
        // Jede Phase wechselt von selbst; nach der Anmeldung verschwindet der Auftrag.
        const handover = { online: true, files: [], bytes: 0, chats: true };
        migration = { ...handover, state: 'waiting', url: 'https://x/moves/a', password: 'geheim' };
        await p.reload();
        await p.getByRole('button', { name: 'Auftrag kopieren' }).click();
        await p.getByText('Warte auf deinen bisherigen Assistenten').waitFor();
        migration = { ...handover, state: 'receiving', files: ['a.md', 'b.md'], bytes: 2_400_000 };
        await p.getByText(/2 Dateien/).waitFor();
        assert.equal(await p.getByText('Auftrag ansehen').count(), 0);
        await p.getByRole('button', { name: 'Import abbrechen' }).waitFor();
        migration = { ...handover, state: 'sorting', progress: 0.4, minutes: 15 };
        await p.getByText('Das kann bis zu 15 Minuten dauern.').waitFor();
        migration = review;
        await p.getByText('Noch offen').waitFor();
      }
      if (route === 'settings/report') {
        await p.getByLabel('Was ist passiert?').fill('Chat lädt nicht');
        await p.getByLabel('Kontakt (optional)').fill('a@example.org');
        await p.getByRole('button', { name: 'Bericht senden' }).click();
        await p.getByText('Dein Bericht ist angekommen').waitFor();
        const { text, contact, debug } = report;
        assert.deepEqual([text, contact], ['Chat lädt nicht', 'a@example.org']);
        assert.match(debug, /^Jarv-OS: [^]*Verbindung: online/);
      }
      if (route === 'settings/updates') {
        await p.getByText('Neuigkeiten der Testversion').waitFor();
        await p.getByRole('progressbar', { name: 'Wird im Hintergrund geladen' }).waitFor();
        await p.getByText('Noch etwa 2 Min.').waitFor();
        await p.getByRole('button', { name: 'Aktualisieren' }).click();
        await p.waitForTimeout(100);
        assert.equal(systemRequest, 'install');
        // Ein Punkt in der Navigation weist den Weg.
        assert.ok((await p.getByRole('img', { name: 'Update verfügbar' }).count()) > 0);
      }
      if (route === 'settings/claude') {
        const panel = p
          .getByRole('main')
          .getByRole('listitem')
          .filter({ has: p.locator('[aria-expanded=true]:visible') });
        await p.getByRole('button', { name: /^ChatGPT/ }).click();
        await panel.getByRole('checkbox').check();
        await panel.getByRole('button', { name: 'Mit ChatGPT anmelden' }).click();
        await panel.getByText('TEST-ONLY').waitFor();
        await panel.getByRole('status').waitFor();
        if (width === 390) {
          await panel.getByText('TEST-ONLY').waitFor({ state: 'hidden' });
          assert.equal(deviceChecks, 2);
        } else {
          await panel.getByRole('button', { name: 'Abbrechen' }).click();
        }
        await p.getByRole('button', { name: /^Gemini/ }).click();
        await panel.getByLabel('API-Schlüssel', { exact: true }).waitFor();
        await panel.getByRole('button', { name: 'Mit Konto anmelden' }).click();
        await panel.getByLabel('Google Cloud-Projekt-ID').fill('jarv-test');
        await panel.getByLabel('OAuth Client ID').fill('test.apps.googleusercontent.com');
        await panel.getByLabel('OAuth Client Secret').fill('demo');
        await panel.getByRole('checkbox').check();
        await panel.getByRole('button', { name: 'Mit Google anmelden' }).click();
        await panel.getByRole('link', { name: 'Google öffnen' }).waitFor();
        assert.ok(await panel.evaluate((node) => node.getBoundingClientRect().right <= innerWidth));
        await panel.getByRole('button', { name: 'Abbrechen' }).click();
        await panel.getByRole('button', { name: 'API-Schlüssel verwenden' }).click();
        await panel.getByLabel('API-Schlüssel', { exact: true }).waitFor();
      }
      if (route === 'settings' && width < 768) {
        const nav = p.getByRole('navigation', { name: 'Hauptnavigation' });
        const more = nav.getByRole('link', { name: 'Mehr' });
        const overview = p.getByRole('navigation', { name: 'Mehr', exact: true });
        await overview.getByRole('link', { name: 'Gedächtnis' }).click();
        await p.waitForURL('**/#memory');
        await more.click();
        await overview.getByRole('link', { name: 'Tresor', exact: true }).click();
        await p.getByRole('heading', { name: 'Tresor', exact: true }).first().waitFor();
        const note = p.getByText('Notiz'.repeat(80));
        await note.waitFor();
        assert.ok(
          await note.evaluate(
            (el) =>
              el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth,
          ),
        );
        assert.ok(
          await p
            .getByText('Wert'.repeat(80))
            .evaluate(
              (el) =>
                el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth,
            ),
        );
        await p.getByRole('link', { name: 'Zurück', exact: true }).click();
        await overview.getByRole('link', { name: 'Tresor', exact: true }).waitFor();
      }
      if (route === 'chat') {
        const t = p.locator('textarea:visible').first();
        if (width === 390) {
          const history = p.locator('.edge-content:visible');
          await history.evaluate((el) => {
            el.scrollTop = 100;
          });
          assert.ok(
            await history.evaluate((el) => {
              const frame = el.parentElement;
              const edges = frame.querySelectorAll('.edge');
              return (
                getComputedStyle(el).maskImage === 'none' &&
                edges.length === 2 &&
                Array.from(edges).every((edge) =>
                  ['::before', null, '::after'].every((pseudo) => {
                    const style = pseudo
                      ? getComputedStyle(edge, pseudo)
                      : getComputedStyle(edge.firstElementChild);
                    return (
                      style.maskImage.includes('linear-gradient') &&
                      style.backdropFilter.startsWith('blur(') &&
                      style.backgroundColor === 'rgba(0, 0, 0, 0)'
                    );
                  }),
                ) &&
                Math.abs(
                  el.getBoundingClientRect().top -
                    frame.previousElementSibling.getBoundingClientRect().top,
                ) < 1 &&
                Math.abs(
                  el.getBoundingClientRect().bottom -
                    frame.nextElementSibling.getBoundingClientRect().bottom,
                ) < 1
              );
            }),
          );
          // Erscheinen oben ältere Nachrichten, bleibt die gelesene Stelle stehen.
          const topOf = (id) =>
            p.evaluate((name) => document.getElementById(name).getBoundingClientRect().top, id);
          await p.waitForTimeout(100);
          for (let i = 0; i < 100 && !releaseHistory; i++) await p.waitForTimeout(50);
          assert.equal(typeof releaseHistory, 'function');
          const readingAt = await topOf('message-m8');
          releaseHistory();
          await p.locator('#message-m-20').waitFor({ state: 'attached' });
          await p.waitForTimeout(100);
          assert.ok(Math.abs((await topOf('message-m8')) - readingAt) <= 1);
          // Das Eingabefeld wächst, bevor das Scrollen ans Ende gemeldet ist: Der Verlauf muss folgen.
          await history.evaluate((el, text) => {
            const input = document.querySelector('textarea');
            el.scrollTop = el.scrollHeight;
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(
              input,
              text,
            );
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }, 'Mehrzeiliger Entwurf\n'.repeat(10));
          limited = true;
          wire.send(JSON.stringify({ type: 'notify', topic: 'account' }));
          await p.getByText(/Kontingent.*aufgebraucht/).waitFor();
          await p.waitForFunction(() => {
            const last = [...document.querySelectorAll('p')].find(
              (line) => line.textContent === 'Letzte Testnachricht',
            );
            const history = last?.closest('.edge-content');
            if (!last || !history) return false;
            const composer = document.querySelector('textarea');
            return (
              composer &&
              last.getBoundingClientRect().bottom <= composer.getBoundingClientRect().top &&
              last.getBoundingClientRect().bottom <=
                history.getBoundingClientRect().bottom -
                  parseFloat(getComputedStyle(history).paddingBottom) +
                  1
            );
          });
        }
        // Die Tastatur der iPhone-App liegt über der Seite; das Feld steht direkt darüber.
        const keyboard = (height) =>
          p.evaluate((detail) => {
            globalThis.dispatchEvent(new CustomEvent('jarv:keyboard', { detail }));
          }, height);
        const top = await p.locator('header').first().boundingBox();
        await t.focus();
        const writes = await p.evaluate(async () => {
          const root = document.documentElement;
          let count = 0;
          const observer = new MutationObserver((records) => {
            count += records.length;
          });
          observer.observe(root, { attributes: true, attributeFilter: ['style'] });
          for (let detail = 1; detail <= 300; detail++)
            globalThis.dispatchEvent(new CustomEvent('jarv:keyboard', { detail }));
          await new Promise((resolve) =>
            globalThis.requestAnimationFrame(() =>
              globalThis.requestAnimationFrame(() => resolve()),
            ),
          );
          observer.disconnect();
          return count;
        });
        assert.ok(writes <= 1, 'Tastaturhöhe höchstens einmal pro Frame anwenden');
        await keyboard(300);
        let gap;
        for (let i = 0; i < 40 && !(gap >= 0 && gap < 60); i++) {
          await p.waitForTimeout(100);
          const field = await t.boundingBox();
          gap = (await p.evaluate(() => globalThis.innerHeight)) - 300 - field.y - field.height;
        }
        assert.ok(gap >= 0 && gap < 60, `Abstand zur Tastatur: ${String(gap)}`);
        assert.deepEqual(await p.locator('header').first().boundingBox(), top);
        await keyboard(0);
        await p.waitForTimeout(400);
        voiceTest = true;
        const button = (name) => p.getByRole('button', { name, exact: true });
        const startRecording = async () => {
          await button('Diktieren').click();
          const wave = p.locator('form canvas');
          await wave.waitFor();
          await p.waitForTimeout(650);
          assert.ok(
            await wave.evaluate(
              (node) =>
                node.clientWidth > 40 &&
                node.closest('form').scrollWidth <= node.closest('form').clientWidth + 1,
            ),
          );
        };
        await t.fill('Entwurf');
        await startRecording();
        await button('Aufnahme verwerfen').click();
        assert.equal(await t.inputValue(), 'Entwurf');
        assert.equal(speechCalls, 0);
        await startRecording();
        await button('Stoppen und Text behalten').click();
        await t.waitFor();
        assert.equal(await t.inputValue(), 'Entwurf Hallo Jarv');
        assert.equal(voiceSends, 0);
        await t.fill('Direkt');
        await startRecording();
        await button('Erkennen und senden').click();
        await t.waitFor();
        await p.waitForTimeout(250);
        assert.equal(voiceSends, 1);
        assert.equal(sent.data.text, 'Direkt Hallo Jarv');
        assert.equal(await t.inputValue(), width === 390 ? 'Direkt Hallo Jarv' : '');
        assert.ok(width === 1280 ? speechCalls === 0 : speechCalls >= 2);
        if (width === 390) {
          delayRecognition = true;
          const pending = p.waitForRequest('**/speech/transcribe*');
          await startRecording();
          await button('Erkennen und senden').click();
          await pending;
          await button('Aufnahme verwerfen').click();
          recognition.resolve();
          await t.waitFor();
          await p.waitForTimeout(250);
          assert.equal(await t.inputValue(), 'Direkt Hallo Jarv');
          assert.equal(voiceSends, 1);
          delayRecognition = false;
          await startRecording();
          await p.locator('form').getByText('Hallo Jarv', { exact: true }).waitFor();
          assert.equal(voiceSends, 1);
          await button('Aufnahme verwerfen').click();
          assert.equal(await t.inputValue(), 'Direkt Hallo Jarv');
        }
        voiceTest = false;
        await t.fill('Testentwurf');
        await checkComposer(p, 'Senden');
        if (width === 390) {
          await p.getByRole('button', { name: 'Geteilten Inhalt übernehmen' }).click();
          await p.waitForFunction(
            () => document.querySelector('form textarea')?.value === 'Testentwurf\nGeteilt',
          );
          await t.fill('Testentwurf');
          for (const id of ['m20', 'm21']) {
            const image = p.locator('#message-' + id + ' img[alt="Bild.gif"]');
            await image.scrollIntoViewIfNeeded();
            await image.evaluate((el) => el.decode());
            assert.ok(
              await image.evaluate(
                (el) => el.naturalWidth === 1 && el.getBoundingClientRect().right <= innerWidth,
              ),
            );
          }
          await p
            .locator('#message-m21')
            .getByRole('button', { name: 'Antworten', exact: true })
            .click();
          await p.getByRole('button', { name: 'Anhang oder Zitat entfernen' }).first().waitFor();
          await p
            .locator('#message-m23')
            .getByRole('button', { name: 'Antworten', exact: true })
            .click();
          await p.locator('form').getByText('Antwort an Jarv', { exact: true }).waitFor();
          await p.locator('#message-m22').getByRole('button', { name: 'Ignorieren' }).click();
          await p.locator('#message-m22').getByText('Testfehler').waitFor();
          assert.deepEqual(sent.changes, { fileRequestIgnored: true });
          const chooser = p.waitForEvent('filechooser');
          await p.locator('#message-m22').getByRole('button', { name: 'Datei hinzufügen' }).click();
          await (
            await chooser
          ).setFiles({
            name: 'Beleg.pdf',
            mimeType: 'application/pdf',
            buffer: Buffer.from('test'),
          });
          await p.getByRole('link', { name: 'Beleg.pdf' }).waitFor();
          await p.locator('form input[type=file]').setInputFiles({
            name: 'Bild.gif',
            mimeType: 'image/gif',
            buffer: Buffer.from(PIXEL, 'base64'),
          });
          const preview = p.locator('form img[alt="Bild.gif"]');
          await preview.evaluate((el) => el.decode());
          assert.equal(await preview.evaluate((el) => el.naturalWidth), 1);
        }
        await t.press('Enter');
        await p.waitForTimeout(300);
        assert.equal(await t.inputValue(), 'Testentwurf');
        if (width === 390) {
          assert.equal(sent.data.context.quote.id, 'm22');
          assert.equal(sent.data.context.files[0].name, 'Beleg.pdf');
          assert.equal(await p.getByRole('link', { name: 'Beleg.pdf' }).count(), 1);
        }
        const status = p.getByRole('status').filter({ hasText: 'Verbinde …' }).first();
        await wire.close({ code: 1012, reason: 'Neustart' });
        await status.waitFor({ state: 'visible' });
        await status.waitFor({ state: 'hidden' });
        assert.equal(await t.inputValue(), 'Testentwurf');
        if (width === 390) {
          await p.getByRole('button', { name: 'Gespräche' }).click();
          const search = p.getByRole('searchbox', { name: 'Gespräche durchsuchen' });
          await search.waitFor();
          await p.waitForTimeout(400);
          // Sonst klappt auf dem Handy gleich die Tastatur auf.
          assert.equal(await search.evaluate((el) => el === document.activeElement), false);
          await search.fill('Testnachricht 5');
          await search.press('Enter');
          await p.getByRole('link', { name: /Archiv.*Aus dem August/ }).waitFor();
          assert.equal(summaryCalls, 0);
          await p.getByRole('button', { name: 'Treffer zusammenfassen' }).click();
          await p
            .getByRole('status')
            .filter({ hasText: 'Zusammenfassung der Testnachricht' })
            .waitFor();
          assert.equal(summaryCalls, 1);
          await p.getByRole('link', { name: /Testnachricht 5/ }).click();
          await p.waitForFunction(() => {
            const hit = document.getElementById('message-m4');
            const history = hit?.closest('.edge-content');
            return (
              hit &&
              history &&
              hit.getBoundingClientRect().top >= history.getBoundingClientRect().top &&
              hit.getBoundingClientRect().bottom < history.getBoundingClientRect().bottom &&
              history.scrollTop + history.clientHeight + 100 < history.scrollHeight
            );
          });
        }
      }
      if (route === 'triggers' && width === 390) {
        await p.getByRole('button', { name: 'Neuer Zeit-Auslöser' }).click();
        await p.getByText('Cron', { exact: true }).click();
        const expression = p.getByRole('textbox', { name: 'Cron-Ausdruck' });
        await expression.waitFor();
        assert.equal(await expression.inputValue(), '0 7 * * 1-5');
        await expression.fill('0 7 *');
        assert.equal(
          await p.getByRole('button', { name: 'Anlegen', exact: true }).isEnabled(),
          false,
        );
        assert.equal(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          true,
        );
      }
      if (route === 'workspace/file%2Fnotiz.md') {
        await p.getByRole('heading', { name: 'Garten' }).waitFor();
      }
      if (route === 'workspace/terminal') {
        const main = p.getByRole('main');
        const end = p.getByRole('button', { name: 'Zum Ende' });
        await main.getByText('Zeile 40', { exact: false }).first().waitFor();
        assert.equal(await main.getByText('Zeile 28').count(), 0);
        assert.equal(await end.count(), 0);
        await p.locator('div[aria-live=polite]:visible').evaluate((element) => {
          element.scrollTop = 0;
        });
        await end.click();
        await end.waitFor({ state: 'hidden' });
        await p.getByRole('button', { name: /^Leeren/ }).click();
        await p.getByText('Alles ausgeblendet').waitFor();
        await p.getByRole('button', { name: 'Alles wieder zeigen' }).click();
        await main.getByText('Zeile 40', { exact: false }).first().waitFor();
      }
      if (route === 'workspace/desktop') {
        await p.getByRole('button', { name: 'Bild vergrößern' }).click();
        await p.getByRole('dialog', { name: 'Garten im Frühjahr' }).waitFor();
        await p.keyboard.press('Escape');
      }
      if (route === 'workspace/skills') {
        // Der fünfte Reiter ist auch auf dem Handy zu sehen, und alte Links führen hierher.
        const tab = p.getByRole('navigation', { name: 'Arbeitsplatz' }).getByText('Skills & Tools');
        const box = await tab.boundingBox();
        assert.ok(box && box.x >= 0 && box.x + box.width <= width);
        await p.goto('http://127.0.0.1:8080/#skills/tools');
        await p
          .getByRole('link', { name: 'Konnektoren' })
          .and(p.locator('[aria-current]'))
          .waitFor();
      }
      if (route === 'workspace/skills%2Ftools') {
        await p.getByRole('button', { name: /^Systemwerkzeuge/ }).click();
        await p.getByText('Arbeitet auf anderen Rechnern').waitFor();
        await p.getByRole('button', { name: /^Selbst installiert/ }).click();
        await p.getByText('Wandelt Videos und Musik um').waitFor();
      }
      if (route === 'workspace/skills%2Ftools%2Fcatalog') {
        await p.getByRole('searchbox', { name: 'Pakete suchen' }).fill('ffmpeg');
        await p.getByRole('button', { name: 'ffmpegthumbs installieren' }).waitFor();
        assert.equal(await p.getByRole('button', { name: 'ffmpeg installieren' }).count(), 0);
      }
      if (route === 'workspace/skills%2Fconnectors%2Fcatalog') {
        await p.getByRole('heading', { name: 'Demo MCP' }).waitFor();
        assert.equal(
          await p.getByRole('button', { name: 'Eigener MCP-Server' }).count(),
          width === 390 ? 1 : 0,
        );
        const search = p.getByRole('searchbox', { name: 'Werkzeuge suchen' });
        await search.fill('Microsoft');
        await p.getByRole('heading', { name: /Microsoft/ }).waitFor();
        await p.getByRole('heading', { name: 'Google' }).waitFor({ state: 'hidden' });
      }
      if (route === 'workspace/skills%2Fconnectors%2Fcustom') {
        await p.getByRole('textbox', { name: 'Name', exact: true }).fill('Eigener');
        await p.getByRole('switch', { name: 'Befehl im Arbeitsplatz' }).click();
        await p.getByRole('textbox', { name: 'Befehl', exact: true }).fill('npx eigener-server');
      }
      if (route === 'memory/user') {
        const t = p.locator('textarea:visible').first();
        await t.fill('Gesendet');
        await t.press('Control+s');
        await t.fill('Weitere Eingabe');
        await p.waitForTimeout(1000);
        assert.equal(await t.inputValue(), 'Weitere Eingabe');
        assert.equal(stored, 'Gesendet');
      }
      if (route === 'settings') {
        await p.keyboard.press('Tab');
        assert.ok(await p.evaluate(() => document.activeElement !== document.body));
        await p.addStyleTag({ content: 'html {font-size:200% !important}' });
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        await p.reload();
        await p.waitForTimeout(800);
      }
    }
    if (width === 390) {
      console.log(width, 'Schreiben während der Arbeit');
      busy = true;
      await p.evaluate(() => {
        localStorage.clear();
        location.hash = 'chat';
      });
      await p.reload();
      const form = p.getByLabel('Token', { exact: true });
      await form.waitFor();
      const topOf = async (locator) => (await locator.boundingBox()).y;
      await checkComposer(p, 'Antwort stoppen');
      const latest = p.getByText('Ich schaue in der Anleitung nach.');
      // Das Formular steht unter allem, was seit seiner Frage kam, und nimmt die Tastatur nicht an sich.
      assert.ok((await topOf(form)) > (await topOf(latest)));
      assert.equal(await form.count(), 1);
      assert.equal(await form.evaluate((el) => el === document.activeElement), false);
      await p.getByText('Ich sehe im Tresor nach.').waitFor();
      await p.getByRole('button', { name: '1 Schritt' }).click();
      const waiting = p.getByRole('list', { name: 'Wartet auf die laufende Antwort' });
      assert.equal(await waiting.getByRole('listitem').count(), 2);
      await waiting.getByRole('button', { name: 'Bearbeiten' }).first().click();
      await p.waitForFunction(
        () => document.querySelector('textarea').value === 'Und wie lange gilt er?',
      );
      await p.getByRole('button', { name: 'Sofort einschieben' }).click();
      await p.waitForTimeout(100);
      assert.ok(inserted);
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      busy = false;
      // Auf der Navigation ziehen: Die Fläche folgt, der Name steht darüber, Loslassen rastet ein.
      const bar = await p.getByRole('navigation', { name: 'Hauptnavigation' }).boundingBox();
      const middle = bar.y + 20;
      await p.mouse.move(width / 2 - 114, middle);
      await p.mouse.down();
      await p.mouse.move(width / 2 - 40, middle, { steps: 5 });
      await p.getByText('Auslöser', { exact: true }).last().waitFor();
      await p.mouse.move(width / 2 + 38, middle, { steps: 5 });
      await p.mouse.up();
      await p.waitForURL('**/#workspace');
      // Der Import bei der Einrichtung: ohne Menüleiste, und ohne KI-Anbieter nicht erreichbar.
      onboarded = false;
      provider = 'working';
      await p.evaluate(() => localStorage.setItem('jarvos.onboarding.step', 'migration'));
      await p.reload();
      await p.getByRole('heading', { name: 'Bringst du jemanden mit?' }).waitFor();
      await p.getByRole('button', { name: 'Alles übernehmen' }).waitFor();
      assert.equal(await p.getByRole('navigation').count(), 0);
      provider = 'missing';
      await p.reload();
      await p.getByRole('heading', { name: 'KI-Anbieter' }).waitFor();
      await p.getByRole('button', { name: 'Später' }).click();
      await p.getByRole('heading', { name: 'Zeit', exact: true }).first().waitFor();
      assert.equal(await p.getByRole('button', { name: 'Zurück' }).count(), 0);
    }
    await p.close();
  }
  // Der erste Start: am Rechner mit QR-Code fürs Handy, am Handy gleich das Konto.
  for (const width of [390, 1280]) {
    console.log(width, 'setup');
    const p = await b.newPage({
      viewport: { width, height: 844 },
      isMobile: width < 500,
      hasTouch: width < 500,
      locale: 'de-DE',
    });
    let configured = false;
    await p.routeWebSocket(/.*/, (ws) => ws.close({ code: 4401 }));
    await p.route('**/auth/status', (route) =>
      route.fulfill({ json: { configured, authenticated: false } }),
    );
    await p.goto('http://jarv.test:8080/');
    const qr = p.getByRole('img', { name: 'Auf dem Handy fortsetzen' });
    if (width === 1280) {
      await qr.waitFor();
      await p.getByRole('button', { name: 'Hier fortfahren' }).click();
    }
    await p.getByLabel('Passwort wiederholen').waitFor();
    assert.equal(await qr.count(), 0);
    if (width === 1280) {
      // Legt das Handy das Konto an, wartet hier die Anmeldung.
      await p.reload();
      await qr.waitFor();
      configured = true;
      await qr.waitFor({ state: 'hidden' });
      await p.getByLabel('Passwort', { exact: true }).waitFor();
    }
    await p.close();
  }
} finally {
  await b.close();
  srv.close();
}
