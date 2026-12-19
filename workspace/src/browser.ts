import { join } from 'node:path';
import type { BrowserAction, BrowserView } from '@jarvos/schema';
import { chromium, type BrowserContext, type Page } from 'playwright-core';

/** So lange darf eine einzelne Aktion dauern. */
const ACTION_TIMEOUT_MS = 15_000;
/** Nach so langer Ruhe schließt der Browser von selbst. */
const IDLE_MS = 10 * 60_000;
/** Längster Seitenbaum, der zurückgeht. */
const SNAPSHOT_LIMIT = 20_000;

/** Die erste Zeile einer Fehlermeldung; Playwright hängt darunter lange Protokolle an. */
const firstLine = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).split('\n', 1)[0] ?? '';

/** Fehler einer Browser-Aktion, deren Text der Agent sehen darf. */
export class BrowserError extends Error {}

/**
 * Ein Chromium ohne Fenster im Arbeitsplatz. Er startet bei der ersten Aktion, behält
 * Anmeldungen und Cookies im Zuhause (`~/.jarvos/browser`) und schließt nach zehn
 * Minuten Ruhe.
 */
export class Browser {
  #context: Promise<BrowserContext> | null = null;
  #idle: NodeJS.Timeout | undefined;

  constructor(
    private readonly home: string,
    private readonly executablePath = process.env.JARVOS_CHROMIUM ?? '/usr/bin/chromium',
  ) {}

  /** Führt eine Aktion aus und gibt zurück, was danach zu sehen ist. */
  async run(action: BrowserAction): Promise<BrowserView | null> {
    if (action.type === 'close') {
      await this.close();
      return null;
    }
    clearTimeout(this.#idle);
    this.#idle = setTimeout(() => void this.close(), IDLE_MS).unref();
    const page = await this.#page();
    try {
      await this.#act(page, action);
    } catch (error) {
      throw new BrowserError(firstLine(error));
    }
    return view(page);
  }

  async close(): Promise<void> {
    clearTimeout(this.#idle);
    const context = this.#context;
    this.#context = null;
    await context?.then((c) => c.close()).catch(() => undefined);
  }

  async #page(): Promise<Page> {
    this.#context ??= chromium
      .launchPersistentContext(join(this.home, '.jarvos', 'browser'), {
        executablePath: this.executablePath,
        headless: true,
        viewport: { width: 1280, height: 800 },
        locale: 'de-DE',
      })
      .catch((error: unknown) => {
        this.#context = null;
        throw new BrowserError(`Der Browser startet nicht: ${firstLine(error)}`);
      });
    const context = await this.#context;
    context.setDefaultTimeout(ACTION_TIMEOUT_MS);
    const pages = context.pages();
    return pages.at(-1) ?? context.newPage();
  }

  async #act(page: Page, action: Exclude<BrowserAction, { type: 'close' }>): Promise<void> {
    switch (action.type) {
      case 'open':
        await page.goto(action.url, { waitUntil: 'domcontentloaded' });
        break;
      case 'click':
        await page.locator(action.selector).first().click();
        break;
      case 'type': {
        const field = page.locator(action.selector).first();
        await field.fill(action.text);
        if (action.submit) await field.press('Enter');
        break;
      }
      case 'press':
        await page.keyboard.press(action.key);
        break;
      case 'back':
        await page.goBack();
        break;
      case 'read':
        break;
    }
    await page.waitForLoadState('domcontentloaded').catch(() => undefined);
  }
}

async function view(page: Page): Promise<BrowserView> {
  const snapshot = await page
    .locator('body')
    .ariaSnapshot({ timeout: ACTION_TIMEOUT_MS })
    .catch(() => '');
  const screenshot = await page.screenshot({ type: 'jpeg', quality: 60 });
  return {
    url: page.url(),
    title: await page.title(),
    snapshot:
      snapshot.length > SNAPSHOT_LIMIT ? `${snapshot.slice(0, SNAPSHOT_LIMIT)}\n…` : snapshot,
    screenshot: screenshot.toString('base64'),
    at: new Date().toISOString(),
  };
}
