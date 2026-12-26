import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

test('Resident preview draws from live GPU storage and pans while paused', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
}, async t => {
  const { chromium } = createRequire(new URL('../../sim-server/package.json',import.meta.url))('playwright-core');
  const browser = await chromium.launch({ channel:'chrome', headless:true, args:['--enable-gpu'] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport:{ width:960,height:660 } });
  const errors = [];
  page.on('pageerror',e => errors.push(e.message));
  const root = new URL('../../sim-server/public/',import.meta.url);
  await page.route('http://localhost/**',async route => {
    let path = new URL(route.request().url()).pathname.slice(1);
    if (path==='observatory/') path += 'index.html';
    const type = { html:'text/html', css:'text/css', mjs:'text/javascript', js:'text/javascript', svg:'image/svg+xml' };
    const contentType = type[path.split('.').at(-1)];
    if (!contentType || !/^(observatory|full-sim)\//.test(path)) return route.abort();
    const body = await readFile(new URL(path,root));
    return route.fulfill({ contentType,body });
  });
  await page.goto('http://localhost/observatory/?gpu=resident&bench=1&paused=1&size=4&seed=1467904446&habitat=archipelago');
  await page.waitForFunction(() => window.gpuPreviewStats?.frames || document.querySelector('#status').textContent.includes('stopped'));
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  assert.ok(await page.locator('#archive').isHidden());
  const start = await page.evaluate(() => window.gpuPreviewStats);
  assert.equal(start.ticks,0);
  // Move all organs and strands without ever updating a JS mass point.
  // Returning to precisely the same camera must produce different pixels.
  const area = { x:110,y:140,width:730,height:320 };
  const first = await page.screenshot({ clip:area });
  await page.evaluate(async () => {
    const sim = window.gpuPreview;
    const { scene } = sim;
    const shift = new Float32Array(scene.points.length*4);
    scene.points.forEach((p,i) => shift.set([p.pos.x+30,p.pos.y+45,0,0],4*i));
    scene.device.queue.writeBuffer(scene.positions,0,shift);
    sim.submit(0,window.gpuPreviewStats.camera);
    await sim.done();
  });
  assert.notDeepEqual(await page.screenshot({ clip:area }),first);
  await page.locator('#advance').click();
  await page.waitForFunction(() => window.gpuPreviewStats.ticks===1);
  await page.locator('#speed button').last().click();
  await page.locator('#play').click();
  await page.waitForFunction(() => window.gpuPreviewStats.ticks>6);
  await page.locator('#play').click();
  await page.waitForFunction(() => !window.gpuPreviewStats.pending);
  const tick = await page.evaluate(() => window.gpuPreviewStats.ticks);
  await page.locator('#plus').click();
  await page.waitForFunction(z => window.gpuPreviewStats.camera.zoom>z,start.camera.zoom);
  await page.mouse.move(510,450);
  await page.mouse.down();
  await page.mouse.move(590,480);
  await page.mouse.up();
  await page.waitForFunction(x => window.gpuPreviewStats.camera.x!==x,start.camera.x);
  await page.keyboard.press('0');
  await page.waitForFunction(z => window.gpuPreviewStats.camera.zoom===z,start.camera.zoom);
  assert.equal(await page.evaluate(() => window.gpuPreviewStats.ticks),tick);
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  assert.deepEqual(errors,[]);
});
