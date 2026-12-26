import { constants } from 'node:fs';
import { copyFile, readFile } from 'node:fs/promises';
import type { Browser, BrowserContext, BrowserType, Page } from 'playwright';

export const converterURL = 'https://caption-x.com/audio-to-srt';
const captionOrigin = new URL(converterURL).origin;

export type CaptionCredentials = { email: string; password: string };
export class SignInRequired extends Error {}
export class QuotaReached extends Error {}

export async function withCaptionPage(
  chromium: BrowserType,
  options: { profile: string; headless: boolean; cdp?: string; log?: StepLog },
  onPage: (page: Page) => Promise<void>,
  onCloseError: (error: unknown) => void,
) {
  let attached: Browser | undefined;
  let lease: SharedLease | undefined;
  let page: Page | undefined;
  try {
    if (options.cdp) {
      const endpoint = new URL(options.cdp);
      if (!['http:', 'https:', 'ws:', 'wss:'].includes(endpoint.protocol) ||
          !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname) || endpoint.username || endpoint.password) {
        throw new Error('Use a local Chromium debugging endpoint');
      }
      attached = await chromium.connectOverCDP(endpoint.href, { isLocal: true, timeout: 15_000 });
      page = await attached.contexts()[0].newPage();
    } else {
      // One Chromium can own a profile directory at a time, so parallel jobs share it and each gets its own tab.
      lease = await acquireSharedContext(chromium, options);
      page = await lease.context.newPage();
    }
    page.setDefaultTimeout(20_000);
    await onPage(page);
  } finally {
    // A dead or crashed Chromium can leave close() pending forever, which would keep the caller stuck.
    if (page && !page.isClosed()) await withDeadline(page.close(), 'Page close').catch(onCloseError);
    if (attached) await withDeadline(attached.close(), 'Browser close').catch(onCloseError);
    if (lease) await releaseSharedContext(lease, onCloseError);
  }
}

type SharedLease = { context: BrowserContext; entry: SharedEntry };
type SharedEntry = { context: Promise<BrowserContext>; users: number };
let shared: SharedEntry | undefined;
let sharedClosing: Promise<unknown> = Promise.resolve();

// Launches the shared browser and holds it open for the life of the process (headed API service),
// so the window is there before the first job. Closing the window by hand ends it; the next job relaunches.
export async function keepSharedBrowserOpen(chromium: BrowserType, options: { profile: string; headless: boolean; log?: StepLog }) {
  const lease = await acquireSharedContext(chromium, options);
  const page = lease.context.pages()[0] ?? await lease.context.newPage();
  page.setDefaultTimeout(20_000);
  return page;
}

async function acquireSharedContext(
  chromium: BrowserType,
  options: { profile: string; headless: boolean; log?: StepLog },
): Promise<SharedLease> {
  if (!shared) {
    await sharedClosing; // the previous Chromium must release the profile lock first
  }
  if (!shared) {
    const entry: SharedEntry = { users: 0, context: Promise.resolve(undefined as never) };
    const launch = () => chromium.launchPersistentContext(options.profile, {
      channel: options.headless ? undefined : 'chrome',
      headless: options.headless,
      chromiumSandbox: true,
      acceptDownloads: true,
      timeout: 20_000,
    });
    // Chromium sometimes starts but never completes the Playwright handshake; one fresh launch clears it.
    entry.context = launch().catch(error => {
      if (!(error instanceof Error) || error.name !== 'TimeoutError') throw error;
      options.log?.('browser.relaunching', 'Chromium launch timed out; launching once more', { error: error.message.split('\n')[0] });
      return launch();
    }).then(context => {
      context.on('close', () => { if (shared === entry) shared = undefined; });
      return context;
    }, error => {
      if (shared === entry) shared = undefined;
      throw error;
    });
    shared = entry;
  }
  const entry = shared;
  entry.users++;
  try {
    return { context: await entry.context, entry };
  } catch (error) {
    entry.users--;
    throw error;
  }
}

async function releaseSharedContext(lease: SharedLease, onCloseError: (error: unknown) => void) {
  const { entry } = lease;
  entry.users--;
  if (entry.users > 0) return;
  if (shared === entry) shared = undefined;
  const closing = withDeadline(lease.context.close(), 'Browser close').catch(onCloseError);
  sharedClosing = Promise.all([sharedClosing, closing]);
  await closing;
}

// Sign-in runs one job at a time so parallel jobs never submit the login form together.
let signInQueue: Promise<unknown> = Promise.resolve();
let signInWaiting = 0;

async function withDeadline<T>(work: Promise<T>, label: string, ms = 15_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not finish within ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export async function openConverter(page: Page, log: StepLog, credentials?: CaptionCredentials, interactive = true) {
  if (signInWaiting > 0) log('login.queued', 'Waiting for another job to finish Caption-X sign-in', { ahead: signInWaiting });
  signInWaiting++;
  const turn = signInQueue.then(() => openConverterNow(page, log, credentials, interactive));
  signInQueue = turn.catch(() => undefined).finally(() => { signInWaiting--; });
  return turn;
}

async function openConverterNow(page: Page, log: StepLog, credentials?: CaptionCredentials, interactive = true) {
  log('page.opening', 'Opening Caption-X Audio to SRT');
  page.on('crash', () => log('page.crashed', 'Caption-X tab crashed', { url: page.url() }));
  page.on('close', () => log('page.closed', 'Caption-X tab closed'));
  await page.goto(converterURL, { waitUntil: 'domcontentloaded' });
  log('page.loaded', 'Caption-X page loaded', { url: page.url() });

  const profile = page.getByRole('button', { name: 'Open profile menu' }).filter({ visible: true }).first();
  const login = page.getByRole('link', { name: 'Login', exact: true }).filter({ visible: true });
  const readyLogin = login.filter({ has: page.getByRole('button', { name: 'Login', exact: true })
    .and(page.locator(':enabled')) }).first();
  const session = profile.or(readyLogin).first();
  try {
    await session.waitFor({ state: 'visible' });
  } catch (error) {
    if (!(error instanceof Error) || error.name !== 'TimeoutError') throw error;
    log('page.retrying', 'Sign-in state did not render; reloading Caption-X once', {
      url: page.url(),
      title: await page.title().catch(() => ''),
      login_links: await page.getByRole('link', { name: 'Login', exact: true }).count().catch(() => -1),
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await session.waitFor({ state: 'visible' });
  }

  if (await readyLogin.isVisible()) {
    if (!credentials && !interactive) {
      throw new SignInRequired('Run bun run caption --login or supply ALOCAP_EMAIL and ALOCAP_PASSWORD to the API');
    }
    await readyLogin.click();
    await page.waitForURL(url => url.origin === captionOrigin && url.pathname === '/login');
    if (credentials) {
      log('login.submitting', 'Submitting Caption-X sign-in');
      const form = page.getByRole('main');
      await form.getByRole('textbox', { name: 'Email', exact: true }).fill(credentials.email);
      await form.getByRole('textbox', { name: 'Password', exact: true }).fill(credentials.password);
      await form.getByRole('button', { name: 'Login', exact: true }).click();

      const rejected = page.getByText(/invalid email or password/i);
      await profile.or(rejected).first().waitFor({ state: 'visible', timeout: 30_000 });
      if (await rejected.isVisible()) throw new SignInRequired('Caption-X rejected the email or password');
    } else {
      log('login.waiting', 'Sign in to Caption-X in the browser window');
    }
    await page.waitForURL(converterURL, { timeout: credentials ? 30_000 : 180_000 });
    await profile.waitFor({ state: 'visible' });
  }
  if (credentials) {
    const account = await profile.getByRole('img').getAttribute('alt');
    if (account?.toLowerCase() !== credentials.email.toLowerCase()) {
      throw new SignInRequired('The browser session does not match the configured Caption-X account');
    }
  }
  log('login.ready', 'Caption-X session is signed in');
}

type StepLog = (step: string, message: string, details?: Record<string, unknown>) => void;

export async function convertToSrt(page: Page, input: string, output: string, log: StepLog) {
  log('upload.started', 'Selecting the media file');
  await page.locator('input#transcribe-file').setInputFiles(input);
  log('upload.selected', 'Media file selected');

  log('transcription.started', 'Submitting the audio for transcription');
  await page.getByRole('button', { name: 'Transcribe to Text', exact: true }).click();
  const downloadName = /^(?:Download\s+)?\.?srt$/i;
  const downloadControl = page.getByRole('button', { name: downloadName })
    .or(page.getByRole('link', { name: downloadName }));
  // Caption-X answers 402 and shows this banner once the account's free SRT quota is spent.
  const quotaBanner = page.getByText(/you've used your \d+ free srt files/i).filter({ visible: true }).first();
  try {
    await downloadControl.or(quotaBanner).first().waitFor({ state: 'visible', timeout: 240_000 });
  } catch (error) {
    // Record what Caption-X showed instead of the download (an error toast, quota notice, a stuck spinner).
    const alerts = await page.getByRole('alert').allInnerTexts().catch(() => [] as string[]);
    log('transcription.timed_out', 'Caption-X did not return an SRT download', {
      url: page.isClosed() ? 'closed' : page.url(),
      alerts: alerts.map(text => text.trim().slice(0, 200)).filter(Boolean).slice(0, 5),
    });
    throw error;
  }
  if (await quotaBanner.isVisible()) {
    const notice = (await quotaBanner.innerText().catch(() => '')).trim().slice(0, 200);
    log('transcription.quota_reached', 'Caption-X free SRT quota is used up for this account', { notice });
    throw new QuotaReached('The Caption-X account has used its free SRT quota. Upgrade the Caption-X plan to keep converting.');
  }
  log('transcription.ready', 'Caption-X returned an SRT download');

  log('download.started', 'Downloading the subtitle file');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    downloadControl.click(),
  ]);
  const downloadedFile = await download.path();
  const contents = await readFile(downloadedFile, 'utf8');
  if (!/\d{2}:\d{2}:\d{2},\d{3}\s+-->\s+\d{2}:\d{2}:\d{2},\d{3}/.test(contents)) {
    throw new Error('Caption-X returned a file without SRT timestamps');
  }
  await copyFile(downloadedFile, output, constants.COPYFILE_EXCL);
  log('download.saved', 'Saved the SRT', { bytes: Buffer.byteLength(contents) });
}
