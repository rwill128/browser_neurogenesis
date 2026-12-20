#!/usr/bin/env node
// Real launcher, clean browser profile and a disposable checkpoint folder.
// The normal browser can stay closed for an entire sampling interval.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createGunzip } from 'node:zlib';
import { openBackgroundEngine } from './background-engine.mjs';

const [file, tick, seconds='10'] = process.argv.slice(2);
assert(file && Number.isSafeInteger(+tick) && +tick > 0 && Number(seconds) >= 3,
  'Use node scripts/check-background.mjs WORLD.ngz START_TICK [seconds]');
const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const dir = await mkdtemp(join(tmpdir(), 'observatory-handoff-'));
const launcher = spawn('python3', [fileURLToPath(new URL('../Start Neurogenesis.command',import.meta.url)),
  '--port','0','--no-browser'], { env:{...process.env, NEUROGENESIS_BACKGROUND_DIR:dir}, stdio:['ignore','pipe','inherit'] });
const closed = once(launcher, 'close');
const errors = [];
let browser;
async function digest(stream) {
  const hash = createHash('sha256');
  for await(const block of Readable.from(stream).pipe(createGunzip())) hash.update(block);
  return hash.digest('hex');
}
try {
  const [line] = await once(createInterface({input:launcher.stdout}),'line');
  const [url] = line.match(/http:\/\/127\.0\.0\.1:\d+\/observatory\//);
  const { origin } = new URL(url);
  assert((await (await fetch(origin+'/__background')).json()).available);
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu']});
  const context = await browser.newContext({viewport:{width:1440,height:900}});
  context.setDefaultTimeout(90000);
  await context.addInitScript(()=>{ window.showSaveFilePicker = undefined; });
  async function visit(query='') {
    const p = await context.newPage();
    p.on('pageerror', e=>errors.push(e.message));
    await p.goto(url+query);
    return p;
  }
  let page = await visit('?size=4&paused=1');
  const paused = () => page.waitForFunction(()=>document.querySelector('#engine').dataset.state==='paused' &&
    !document.querySelector('#runningWorld').open);
  const running = () => page.waitForFunction(()=>document.querySelector('#runningWorld').open &&
    Number(document.getElementById('runningRate').textContent)>0);
  await paused();
  await page.locator('#loadFile').setInputFiles(resolve(file));
  await page.waitForFunction(t=>+document.querySelector('#clock').dataset.tick===t,+tick);
  await page.locator('#speed button').last().click();
  await page.locator('#play').click();
  await page.waitForFunction(t=>+document.querySelector('#clock').dataset.tick>=t+5,+tick);
  await page.locator('#renderOff').click();
  await running();
  const key = await page.evaluate(()=>sessionStorage.getItem('neurogenesis.background.recent'));
  assert(key);
  await page.close();
  // Check the real process externally, without a renderer, live connection
  // or an application tab. The only requests are the two counter samples.
  async function sample() {
    const response = await fetch(origin+'/__background/status',{method:'POST',headers:{
      Origin:origin, 'X-World-Key':key,
    }});
    const {state,tick,rate,population,helpers} = await response.json();
    assert.equal(state,'running');
    return {tick,rate,population,helpers};
  }
  await delay(2500);
  const before = await sample();
  const start = performance.now();
  await delay(+seconds * 1000);
  const after = await sample();
  const elapsed = performance.now()-start;
  assert(after.tick > before.tick);
  console.log(JSON.stringify({before,after,elapsed,ticksPerSecond:1000*(after.tick-before.tick)/elapsed}));
  page = await visit();
  await running();
  await page.locator('#pauseReturn').click();
  await paused();
  await page.waitForFunction(t=>+document.querySelector('#clock').dataset.tick>=t,after.tick);
  const final = Number(await page.locator('#clock').getAttribute('data-tick'));
  assert.equal(await page.locator('#speed button').last().getAttribute('aria-pressed'),'true');
  await page.locator('#archive').click();
  const download = page.waitForEvent('download');
  await page.locator('#writeWorld').click();
  const saved = await download;
  const returned = await digest(createReadStream(await saved.path()));
  assert.equal(returned,await digest(createReadStream(join(dir,'last-returned.ngz'))));
  assert.deepEqual(errors,[]);
  await browser.close();
  browser = null;
  const reference = await openBackgroundEngine(resolve(file));
  try {
    async function advance(t) {
      while (reference.tick < t && reference.viable) await reference.step(t-reference.tick);
      assert.equal(reference.tick,t);
    }
    await advance(before.tick);
    const referenceStart = performance.now();
    await advance(after.tick);
    const directRate = (after.tick-before.tick)*1000/(performance.now()-referenceStart);
    await advance(final);
    assert.equal(reference.tick,final);
    assert.equal(returned,await digest(reference.stream()));
    console.log(JSON.stringify({tick:final,population:reference.population,directRate,matchingSHA256:returned}));
  } finally { await reference.dispose(); }
} finally {
  await browser?.close();
  launcher.kill('SIGTERM');
  await closed;
  await rm(dir,{recursive:true,force:true,maxRetries:3});
}
