#!/usr/bin/env node
// Run with Chrome and the project's playwright-core dependency.
// node scripts/check-recovery.mjs [dist/Neurogenesis.html]
// Only newly created browser profiles inside the temporary directory below
// are opened. Keep the HTTP origin and profile fixed across each restart.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const root = new URL('../sim-server/public/', import.meta.url);
const mime = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  svg: 'image/svg+xml',
  wasm: 'application/wasm',
};
const server = createServer(async (req, res) => {
  let path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/observatory/') path += 'index.html';
  if (path === '/favicon.ico') return res.writeHead(204).end();
  const match = /^\/(?:observatory|full-sim\/js)\/[\w/-]+\.(\w+)$/.exec(path);
  if (!match || !Object.hasOwn(mime, match[1])) return res.writeHead(404).end();
  try {
    const data = await readFile(new URL(path.slice(1), root));
    res.writeHead(200, { 'Content-Type': mime[match[1]], 'Cache-Control': 'no-store' }).end(data);
  } catch {
    res.writeHead(404).end();
  }
});

const artifacts = fileURLToPath(new URL('../artifacts/', import.meta.url));
await mkdir(artifacts, { recursive: true });
const scratch = await mkdtemp(join(artifacts, 'check-recovery-'));

async function check(source, label) {
  const profile = join(scratch, label);
  let context, page;
  const errors = [];
  async function launch(seed) {
    context = await chromium.launchPersistentContext(profile, {
      channel: 'chrome',
      headless: true,
      downloadsPath: scratch,
      serviceWorkers: 'block',
      viewport: { width: 1440, height: 900 },
    });
    page = context.pages()[0] ?? (await context.newPage());
    page.setDefaultTimeout(30000);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('crash', () => errors.push('Renderer crashed'));
    const url = new URL(source);
    url.search = new URLSearchParams({ size: '4', seed, paused: '1', flow: 'cpu' });
    await page.goto(url.href);
    await pausedAt(0, seed);
    assert.equal(page.workers().length, 1);
  }

  async function pausedAt(tick, seed) {
    await page.locator('#clock[data-tick="' + tick + '"]').waitFor();
    await page
      .locator('#engine[data-state="paused"]')
      .filter({ hasText: /CPU.*Paused/ })
      .waitFor({ state: 'attached' });
    assert.equal(await page.locator('#seedLabel').textContent(), 'Seed ' + seed);
    assert.equal(await page.locator('#play').getAttribute('aria-label'), 'Play');
  }

  async function openFiles() {
    await page.locator('#archive').click();
    await page.locator('#files[open] #writeWorld:enabled').waitFor();
    assert.match(await page.locator('#fileSummary').innerText(), /2400 × 1760.*CPU/);
    if (!(await page.locator('#recovery').evaluate((el) => el.open)))
      await page.locator('#recovery > summary').click();
  }

  async function saved(tick) {
    await page
      .locator('#recoveryState')
      .filter({ hasText: new RegExp('tick\\s+' + tick + '\\b', 'i') })
      .waitFor();
    await page.locator('#refreshRecovery:enabled').waitFor();
    await page.locator('#disableRecovery:enabled').waitFor();
    await page
      .locator('#recoveryList article')
      .filter({ hasText: 'Current · Saved tick ' + tick })
      .waitFor();
    assert.equal(await page.locator('#recoveryList [data-forget]').count(), 0);
  }

  async function confirmDelete(accept) {
    const [type] = await Promise.all([
      page.waitForEvent('dialog').then(async (dialog) => {
        if (accept && dialog.type() === 'confirm') await dialog.accept();
        else await dialog.dismiss();
        return dialog.type();
      }),
      page.locator('#recoveryList [data-forget]:enabled').click(),
    ]);
    assert.equal(type, 'confirm');
  }

  const restore = '#recoveryList [data-recover]';
  try {
    await launch(1321);
    await openFiles();
    await page.locator('#enableRecovery:enabled').waitFor();
    assert.equal(await page.locator('#recoveryState').innerText(), 'Off');
    assert.equal(await page.locator(restore).count(), 0);
    const privacy = await page.locator('#recoveryPrivacy').innerText();
    assert.match(
      privacy,
      new URL(source).protocol === 'file:'
        ? /local HTML files may share/i
        : /same browser profile and address/i,
    );
    await page.locator('#enableRecovery:enabled').click();
    await saved(0);
    const id = await page.locator(restore).getAttribute('data-recover');
    assert.ok(id);
    await page.locator('#files .close').click();

    // A changed setting distinguishes an actual recovered world from a
    // replay of the first tick of the same seed.
    await page.locator('#environment').click();
    await page.getByRole('slider', { name: 'Sunlight' }).press('Home');
    assert.equal(await page.locator('#lightValue').textContent(), '0%');
    await page.locator('#environment').click();
    await page.locator('#advance').click();
    await pausedAt(1, 1321);
    await openFiles();
    await page.locator('#refreshRecovery:enabled').click();
    await saved(1);
    await context.close();

    await launch(7744);
    assert.equal(await page.locator('#lightValue').textContent(), '100%');
    await page.setViewportSize({ width: 390, height: 844 });
    await openFiles();
    await page.locator(restore + ':enabled').waitFor();
    assert.equal(await page.locator(restore).count(), 1);
    assert.equal(await page.locator(restore).getAttribute('data-recover'), id);
    const listing = await page.locator('#recoveryList').innerText();
    assert.match(listing, /4× · Seed 1321/);
    assert.match(listing, /Saved tick 1 · Backup tick 0/);
    const fits = await page.locator('#files').evaluate((dialog) => {
      const bounds = dialog.getBoundingClientRect();
      return (
        bounds.left >= 0 &&
        bounds.right <= innerWidth &&
        bounds.top >= 0 &&
        bounds.bottom <= innerHeight &&
        document.documentElement.scrollWidth <= innerWidth &&
        dialog.scrollWidth <= dialog.clientWidth + 1
      );
    });
    assert.ok(fits, 'The recovery dialog must fit a 390 px viewport without horizontal scrolling.');
    await page.locator(restore).click();
    await page.locator('#files').waitFor({ state: 'hidden' });
    await pausedAt(1, 1321);
    assert.equal(await page.locator('#lightValue').textContent(), '0%');

    await openFiles();
    await saved(1);
    await page.locator('#disableRecovery').click();
    await page.locator('#enableRecovery:enabled').waitFor();
    await confirmDelete(false);
    assert.equal(await page.locator(restore).count(), 1);
    await confirmDelete(true);
    await page.locator(restore).waitFor({ state: 'detached' });
    await page.locator('#files .close').click();
    await pausedAt(1, 1321);
    assert.deepEqual(errors, []);
    console.log(label, 'passed opt-in, refresh, restart, paused restore, mobile fit and confirmed deletion');
  } catch (error) {
    if (page && !page.isClosed())
      console.error(
        label,
        await page
          .locator('#files')
          .textContent({ timeout: 1500 })
          .catch(() => ''),
        errors,
      );
    throw error;
  } finally {
    await context?.close();
  }
}

try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  await check('http://127.0.0.1:' + server.address().port + '/observatory/', 'localhost');
  if (process.argv[2]) await check(pathToFileURL(resolve(process.argv[2])).href, 'standalone');
} finally {
  server.close();
  await rm(scratch, { force: true, recursive: true, maxRetries: 3 });
}
