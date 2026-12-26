import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

test('Resident preview draws from GPU storage, restores a paused world and reuses its census', {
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
  await page.waitForFunction(() => window.gpuPreviewStats?.census || document.querySelector('#status').textContent.includes('stopped'));
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  assert.ok(await page.locator('#archive').isHidden());
  const start = await page.evaluate(() => window.gpuPreviewStats);
  assert.equal(start.ticks,0);
  assert.equal(start.census.tick,0);
  assert.ok(await page.locator('#gpuCensus').isVisible());
  assert.equal(await page.locator('#gpuPopulation').textContent(),'176');
  // Move all organs and strands without ever updating a JS mass point.
  // Returning to precisely the same camera must produce different pixels.
  const area = { x:110,y:140,width:730,height:320 };
  const first = await page.screenshot({ clip:area });
  await page.evaluate(async () => {
    const sim = window.gpuPreview;
    const { scene } = sim;
    const { readScene } = await import('./gpuWorld.mjs');
    const { positions:shift } = await readScene(scene,['positions']);
    for (let k=0;k<shift.length;k+=4) {
      shift[k] = (shift[k]+30)%scene.width;
      shift[k+1] = (shift[k+1]+45)%scene.height;
    }
    scene.device.queue.writeBuffer(scene.positions,0,shift);
    sim.submit(0,window.gpuPreviewStats.camera);
    await sim.done();
  });
  assert.notDeepEqual(await page.screenshot({ clip:area }),first);
  await page.locator('#advance').click();
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===1);
  const savedCensus = await page.evaluate(() => window.gpuPreviewStats.census);
  // Keep the byte comparison in Chrome. The file must include the state
  // used to display new growth and any recycled slots, as well as motion.
  await page.evaluate(async () => {
    const { readScene } = await import('./gpuWorld.mjs');
    const s = window.gpuPreview.scene;
    window.visualSnapshot = () => readScene({
      device:s.device, positions:s.positions, live:s.live, edges:s.edges,
      pigment:s.tracked.get('Cell identity'), tissue:s.tracked.get('Strand tissue'),
      flow:s.world.fluid.solver.state, scratch:s.world.fluid.solver.temp,
    },['positions','live','edges','pigment','tissue','flow','scratch']);
    window.savedVisuals = await window.visualSnapshot();
  });
  const saving = page.waitForEvent('download');
  await page.locator('#gpuSave').click();
  const file = await saving;
  assert.match(file.suggestedFilename(),/\.basin-gpu$/);
  await page.locator('#speed button').last().click();
  await page.locator('#play').click();
  await page.waitForFunction(() => window.gpuPreviewStats.ticks>6);
  assert.ok(await page.locator('#gpuCensus').isHidden());
  await page.locator('#play').click();
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===window.gpuPreview.tick);
  assert.ok(await page.locator('#gpuCensus').isVisible());
  const later = await page.evaluate(() => window.gpuPreviewStats.ticks);
  // Both flow planes are owned by the water solver, outside the scene's
  // storage allocator. Overwrite both so even unused scratch space matters.
  await page.evaluate(() => {
    const s = window.gpuPreview.scene;
    const {state,temp} = s.world.fluid.solver;
    for (const plane of [state,temp])
      s.device.queue.writeBuffer(plane,0,new Uint8Array(plane.size).fill(42));
  });
  await page.locator('#gpuFile').setInputFiles({
    name:'invalid.basin-gpu', mimeType:'application/octet-stream', buffer:Buffer.from('wrong format'),
  });
  await page.waitForFunction(() => document.querySelector('#gpuFileHint').textContent.includes('Could not open'));
  assert.equal(await page.evaluate(() => window.gpuPreview.tick),later);
  await page.locator('#gpuFile').setInputFiles(await file.path());
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===1);
  assert.ok(await page.evaluate(async () => {
    const restored = await window.visualSnapshot();
    return Object.entries(restored).every(([key,values]) => {
      const saved = new Uint8Array(window.savedVisuals[key].buffer);
      return new Uint8Array(values.buffer).every((v,i) => v===saved[i]);
    });
  }));
  await page.evaluate(() => {
    const sim = window.gpuPreview;
    sim.census = () => { throw new Error('Panning should reuse the completed census.'); };
  });
  await page.locator('#plus').click();
  await page.waitForFunction(z => window.gpuPreviewStats.camera.zoom>z,start.camera.zoom);
  await page.mouse.move(510,450);
  await page.mouse.down();
  await page.mouse.move(590,480);
  await page.mouse.up();
  await page.waitForFunction(x => window.gpuPreviewStats.camera.x!==x,start.camera.x);
  await page.keyboard.press('0');
  await page.waitForFunction(z => window.gpuPreviewStats.camera.zoom===z,start.camera.zoom);
  assert.equal(await page.evaluate(() => window.gpuPreviewStats.ticks),1);
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  // Restart with a new WebGPU device. Buffer creation order may differ.
  await page.reload();
  await page.waitForFunction(() => window.gpuPreviewStats?.census?.tick===0);
  await page.locator('#gpuFile').setInputFiles(await file.path());
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===1);
  assert.deepEqual(await page.evaluate(() => window.gpuPreviewStats.census),savedCensus);
  await page.locator('#advance').click();
  await page.waitForFunction(() => window.gpuPreviewStats.census?.tick===2);
  assert.ok(await page.locator('#status').isHidden(),await page.locator('#status').textContent());
  assert.deepEqual(errors,[]);
});
