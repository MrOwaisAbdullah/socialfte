// One browser shared by all renders. The container has 1 GB, so two pages at a
// time, and the browser is closed after a quiet minute.
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import puppeteer, { type Browser, type Page } from 'puppeteer';

const MAX_PAGES = 2;
const IDLE_MS = 60_000;

let starting: Promise<{ browser: Browser; profile: string }> | null = null;
let busy = 0;
let idle: NodeJS.Timeout | undefined;
const waiting: (() => void)[] = [];

async function start() {
  // A profile of its own: the container user has no writable home directory, and
  // without --disable-crash-reporter Chrome fails to start there.
  const profile = await mkdtemp(join(tmpdir(), 'render-'));
  const browser = await puppeteer.launch({
    headless: 'shell',
    userDataDir: profile,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-web-security',
      '--font-render-hinting=none',
      '--disable-gpu',
      '--disable-crash-reporter',
    ],
    protocolTimeout: 180_000,
  });
  browser.on('disconnected', () => {
    starting = null;
  });
  return { browser, profile };
}

async function stop() {
  const running = starting;
  starting = null;
  if (!running) return;
  const { browser, profile } = await running.catch(() => ({ browser: null, profile: '' }));
  await browser?.close().catch(() => {});
  if (profile) await rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}

export async function withPage<T>(work: (page: Page) => Promise<T>): Promise<T> {
  if (busy >= MAX_PAGES) await new Promise<void>((resolve) => waiting.push(resolve));
  else busy++;
  clearTimeout(idle);
  let page: Page | undefined;
  try {
    starting ??= start().catch((error) => {
      starting = null;
      throw error;
    });
    page = await (await starting).browser.newPage();
    return await work(page);
  } finally {
    await page?.close().catch(() => {});
    const next = waiting.shift();
    if (next) next(); // the slot passes straight to the next in line
    else if (--busy === 0) {
      idle = setTimeout(stop, IDLE_MS);
      idle.unref();
    }
  }
}
