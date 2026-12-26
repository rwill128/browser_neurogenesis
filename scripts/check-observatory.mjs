#!/usr/bin/env node
/** Browser smoke test against the actual Pages bundle at a nested URL.
 * Run node scripts/build-lab-pages.mjs first. Requires Chrome + playwright-core.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkContactSkin } from './check-contact-skin.mjs';
import { reviewSeries } from './review-series.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';

const { chromium } = createRequire(new URL('../sim-server/package.json', import.meta.url))('playwright-core');
const canvas = process.argv.includes('--canvas');
const browser = await chromium.launch({ channel: 'chrome', headless: true,
  args: canvas ? ['--disable-webgl'] : [],
});
const errors = [];
const root = new URL('../dist/labs/', import.meta.url);
const prefix = 'http://localhost/browser_neurogenesis/';
const mime = {
  js: 'text/javascript',
  mjs: 'text/javascript',
  html: 'text/html',
  css: 'text/css',
  svg: 'image/svg+xml',
  json: 'application/json',
  wasm: 'application/wasm',
};
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /pending map|outstanding map|already mapped/i.test(m.text())) errors.push(m.text());
  });
  let stale = true;
  await page.route('**/*', async (route) => {
    const url = route.request().url();
    if (!url.startsWith(prefix)) return route.abort();
    let name = url.slice(prefix.length).split('?')[0];
    if (!name || name.endsWith('/')) name += 'index.html';
    let body = await readFile(new URL(name, root));
    // Reproduce a cached pre-Archipelago dependency paired with a newer stepper.
    if (stale && name.endsWith('/engine/initWorld.mjs')) {
      body = body.toString().replace('export function spawnParticle', 'function spawnParticle');
    }
    return route.fulfill({ body, contentType: mime[name.split('.').at(-1)] });
  });
  await page.goto(prefix + 'observatory/');
  await page.getByText('Could not load the simulator.', { exact: false }).waitFor();
  assert.equal(page.workers().length, 0);
  stale = false;
  await page.goto(prefix);
  await page.waitForSelector('#floorSummary');
  assert.equal(page.url(), prefix + 'observatory/');
  await page.click('#floorSummary');
  assert.equal(await page.innerText('#floorFree'), 'Off');
  await page.click('#choosePlans');
  assert.equal(await page.isChecked('#allowDyes'), false);
  assert.equal(await page.isChecked('#allowFieldOrgans'), false);
  assert.deepEqual(await page.locator('input[name="plan"]:checked').evaluateAll(rows=>rows.map(r=>r.value)),
    ['segmented','radial','bilateral']);
  // Continue the existing map and interaction checks with all features enabled.
  await page.check('#allowDyes');
  await page.check('#allowFieldOrgans');
  await page.check('input[name="plan"][value="free"]');
  await page.click('#newForm .primary');
  await page.waitForURL(/dyes=1/);
  assert.equal(new URL(page.url()).searchParams.get('fieldOrgans'),'1');
  assert.equal(new URL(page.url()).searchParams.get('plans'),'segmented,radial,bilateral,free');
  const click = (selector) => page.locator(selector).first().click({ timeout: 5000 });
  const text = (selector) => page.locator(selector).innerText();
  // Large worlds can make steady progress for longer than the default
  // timeout. Give each *advance* a deadline and identify the stalled tick.
  let tick = -1;
  // Brood timing depends on the inhabited shelves and maturity rules.
  // Exercise an actual birth before inspecting parent and offspring.
  while (tick < 15 || (tick < 3000 && !Number(await text('#births')))) {
    try {
      const next = await page.waitForFunction((last) => {
        const value = Number(document.querySelector('#clock')?.dataset.tick);
        return value > last ? { value } : false;
      }, tick);
      tick = (await next.jsonValue()).value;
      await next.dispose();
    } catch (cause) {
      throw new Error('No clock advance after tick ' + tick + '. Browser errors ' + JSON.stringify(errors), { cause });
    }
  }
  assert.ok(Number(await text('#births')) > 0, 'Expected a birth by tick ' + tick);
  assert.equal(await text('#habitatName'), 'Tidelands');
  assert.equal(await text('#controllerLabel'), 'Genetic rhythms');
  for (const zone of ['water', 'shore', 'land']) {
    assert.match(await text('[data-zone="' + zone + '"] b'), /^[1-9]/);
  }
  assert.equal(await text('#worldScale'), '8×');
  await click('#play');
  await page.waitForFunction(() => document.querySelector('#engine').textContent.includes('Paused'));
  assert.equal(page.workers().length, 1);
  const renderer = await page.evaluate(checkContactSkin);
  if (canvas) assert.equal(renderer, 'Canvas 2D');
  console.log('Contact visibility checked on', renderer);
  const paused = await page.locator('#clock').getAttribute('data-tick');
  assert.match(await text('#mixes'), /^[1-9]\d* cell mix/);
  await click('#chartMode');
  await page.locator('#sources b').first().waitFor({ state: 'visible', timeout: 3000 });
  assert.match(await text('#sources'), /%/);
  await click('#chartMode');
  const match = page.locator('#specimen');
  const initial = await match.getAttribute('data-body');
  await click('#another');
  assert.notEqual(await match.getAttribute('data-body'), initial);
  await click('#nearby');
  assert.match(await text('#matches'), /^[1-9]/);
  assert.ok((await match.innerText()).includes((await text('#nearbyLabel')).replace(/ only$/, '')));
  await click('#nearby');
  await page.locator('#findTrait').selectOption('growing');
  assert.ok(await match.isVisible() || await page.locator('#noMatch').isVisible());
  await page.locator('#findTrait').selectOption('reach');
  assert.ok(await page.isVisible('#branchHint'));
  assert.ok(!await page.isVisible('#branchHint span'));
  await page.locator('#findTrait').selectOption('activeTip');
  assert.ok(await page.isVisible('#branchHint span'));
  await click('#addTrait');
  await page.locator('#andTrait').selectOption('viaSeed');
  assert.ok(await page.isVisible('#bankHint'));
  assert.ok(await page.isVisible('#branchHint span'));
  await click('#clearTrait');
  assert.equal(await page.inputValue('#andTrait'), 'all');
  assert.ok(!await page.isVisible('#bankHint'));
  await click('#nearby');
  await click('#passages summary');
  await click('[data-arrival="localChild"]');
  assert.equal(await page.inputValue('#findTrait'), 'localChild');
  assert.ok(!await page.isChecked('#nearby'));
  assert.ok(await page.isVisible('#bankHint'));
  await click('#passages summary');
  await page.locator('#findTrait').selectOption('all');
  assert.ok(!await page.isVisible('#branchHint'));
  assert.equal(await page.locator('#clock').getAttribute('data-tick'), paused);
  await click('#activity .specimen');
  await page.locator('#follow').waitFor({ state: 'visible', timeout: 3000 });
  assert.match(await text('#details'), /Generation/);
  const motion = page.locator('#details .movement');
  assert.match(await motion.innerText(), /Water coupling/);
  assert.match(await motion.innerText(), /Thrust shared across body/);
  assert.doesNotMatch(await motion.innerText(), /NaN|Infinity/);
  assert.ok(await motion.locator('svg').getAttribute('aria-label'));
  assert.equal(await page.locator('#details .brain-influence').count(), 0);
  assert.match(await text('#details'), /Genetic rhythms/);
  assert.match(await text('#details'), /Inherited rhythm/);
  assert.doesNotMatch(await text('#details'), /a quarter of a parent/);
  assert.equal(await page.locator('#details .anatomy-pair svg').count(), 2);
  assert.match(await text('#details .development'), /Energy spent growing/);
  await click('#follow');
  await click('[data-page=overview]');
  // A quick switch must immediately retire the old actuator controls,
  // even before the new inspector packet or animation frame arrives.
  const swapped = await page.evaluate(() => {
    const next = document.querySelector('#specimen');
    const prior = document.querySelector('#details h2').textContent;
    if (prior === 'Organism #' + next.dataset.body) document.querySelector('#another').click();
    const id = next.dataset.body;
    next.click();
    return { id, prior, current: document.querySelector('#details h2').textContent };
  });
  assert.notEqual(swapped.prior, swapped.current);
  assert.equal(swapped.current, 'Organism #' + swapped.id);
  const compare = page.locator('#details [data-form]');
  await compare.waitFor();
  const first = await compare.getAttribute('data-form');
  await compare.click();
  assert.match(await compare.innerText(), /Cancel comparison/);
  let second = first;
  for (let i = 0; i < 8 && first === second; i++) {
    await click('[data-page=overview]');
    await click('#another');
    await click('#specimen');
    await compare.waitFor();
    second = await compare.getAttribute('data-form');
  }
  assert.notEqual(first, second);
  await compare.click();
  await page.locator('#rangeMap').waitFor();
  assert.equal(await page.inputValue('#rangePair'), first + '/' + second);
  assert.ok(await page.isDisabled('#rangePair'));
  const activity = page.locator('#mixMode').getByRole('button', { name: 'Activity' });
  await activity.click();
  assert.equal(await page.locator('#rangeMix .watchActivity').count(), 20);
  assert.ok(await page.locator('#mixAcross').isHidden());
  assert.match(await text('#mixContext'), /follow an example/);
  const sample = page.locator('#rangeMix .watchActivity:enabled').first();
  if (await sample.isVisible()) {
    const id = await sample.getAttribute('data-example');
    await sample.click();
    await page.locator('#follow').waitFor();
    assert.equal(await page.locator('#details h2').first().innerText(), 'Organism #' + id);
    await click('[data-page=overview]');
    assert.equal(await page.inputValue('#rangePair'), first + '/' + second);
  }
  await page.locator('#mixMode').getByRole('button', { name: 'Cell types' }).click();
  assert.ok(await page.locator('#mixAcross').isVisible());
  await click('#pinRange');
  assert.equal(await page.getAttribute('#clock', 'data-tick'), paused);
  await click('#environment');
  const mutation = page.getByRole('slider', { name: 'Mutation strength' });
  assert.equal(await mutation.inputValue(), '10');
  await mutation.press('End');
  assert.equal(await text('#mutationValue'), '200%');
  const slider = page.getByRole('slider', { name: 'Sunlight' });
  await slider.press('Home');
  assert.equal(await text('#lightValue'), '0%');
  await click('#resetSettings');
  assert.equal(await text('#lightValue'), '100%');
  assert.equal(await text('#mutationValue'), '10%');
  await click('#environment');
  const map = async (name) => {
    await click('#viewMode');
    assert.equal(await page.isVisible('#layerKey'), false);
    await page.locator('#layers').getByRole('button', { name, exact: true }).click();
    assert.equal(await page.getAttribute('#viewMode', 'aria-expanded'), 'false');
    assert.equal(await page.isVisible('#layerKey'), name !== 'Natural');
  };
  await map('Diet');
  assert.deepEqual(await page.locator('.dietKey span').allTextContents(), ['Light','Food + seeds','Prey','None yet']);
  await map('Light & food');
  await page.locator('#sampleFrame').waitFor();
  await page.mouse.move(420, 315);
  const resourceSample = page.locator('.lightFoodKey b');
  await page.waitForFunction(() => document.querySelector('.lightFoodKey b')?.textContent.length > 0);
  const [particles, illumination, ...diets] = await resourceSample.allTextContents();
  assert.match(particles, /^\d+$/);
  assert.match(illumination, /^(?:100|\d{1,2})%$/);
  assert.equal(diets.length, 4);
  for (const n of diets) assert.match(n, /^\d+$/);
  const headcount = parseInt(await text('.lightFoodKey [data-sample]'), 10);
  assert.equal(diets.reduce((n, v) => n + Number(v), 0), headcount);
  assert.equal(await page.getAttribute('#clock', 'data-tick'), paused);
  await map('Abundance');
  const abundanceCounts = () => page.locator('.abundanceGroups b').allTextContents();
  await page.locator('#sampleFrame').waitFor();
  await page.locator('.abundanceGroups button').last().click();
  assert.equal(await page.locator('.abundanceGroups button').last().getAttribute('aria-pressed'), 'true');
  const oceanBox = await page.locator('#water').boundingBox();
  const left = oceanBox.x + (oceanBox.width - Math.min(oceanBox.width, oceanBox.height * 600 / 440)) / 2;
  const middle = oceanBox.y + oceanBox.height / 2;
  await page.mouse.move(left + 8, middle);
  // Fit shows one period. The square should straddle the chart cut
  // here, then reappear intact and centered when the same sample is visited.
  const outline = page.locator('#sampleFrame path');
  const outer = await outline.evaluate(path => {
    const { x, width } = path.getBBox();
    return { x, width };
  });
  const fitWidth = oceanBox.width - 2 * (left - oceanBox.x);
  assert.ok(Math.abs(outer.x + oceanBox.x - left) < 1 && Math.abs(outer.width - fitWidth) < 1);
  const countsAtSeam = await abundanceCounts();
  assert.equal(countsAtSeam.length, 4);
  assert.ok(countsAtSeam.every(value => /^\d+$/.test(value)));
  await page.mouse.click(left + 8, middle);
  // The SVG viewport always fills the canvas. Await the actual outline,
  // which updates with the counts on the next rendered frame.
  await page.waitForFunction(() => {
    const rect = document.querySelector('#sampleFrame path')?.getBoundingClientRect();
    return rect && rect.height >= 240 && Math.abs(rect.width - rect.height) < 1;
  });
  assert.deepEqual(await abundanceCounts(), countsAtSeam);
  const zoomed = await outline.boundingBox();
  assert.ok(Math.abs(zoomed.x + zoomed.width / 2 - oceanBox.x - oceanBox.width / 2) < 1);
  assert.ok(Math.abs(zoomed.y + zoomed.height / 2 - middle) < 1);
  assert.equal(await page.getAttribute('#clock', 'data-tick'), paused);
  await map('Dye');
  assert.ok(await page.isHidden('#sampleFrame'));
  assert.equal(await page.getAttribute('[data-boost]', 'aria-pressed'), 'true');
  await click('[data-measure]');
  const cx = oceanBox.x + oceanBox.width / 2;
  await page.mouse.click(cx - 36, middle);
  await page.mouse.click(cx + 36, middle);
  assert.ok(await page.isVisible('#lightPath'));
  const light = await text('.dyeReadout');
  assert.match(light, /(transmitted|Rock blocks light) · [0-9.]+ units/);
  const dyeSample = await text('.dyeSample');
  await click('[data-boost]');
  assert.equal(await page.getAttribute('[data-boost]', 'aria-pressed'), 'false');
  assert.equal(await text('.dyeReadout'), light);
  assert.equal(await text('.dyeSample'), dyeSample);
  assert.equal(await page.getAttribute('#clock', 'data-tick'), paused);
  await map('Depth');
  assert.ok(await page.isHidden('#lightPath'));
  assert.ok(await page.isHidden('#sampleFrame'));
  assert.deepEqual(await page.locator('#layerKey span').allTextContents(), ['Shallow','Deep']);
  await click('#viewMode');
  await page.keyboard.press('Escape');
  assert.ok(await page.isVisible('#layerKey'));
  await map('Natural');
  await map('Ancestry');
  await page.locator('#censusGrid').waitFor({ state: 'visible' });
  await click('#layerKey [data-pin-census]');
  await page.locator('#censusSummary b').first().waitFor({ state: 'visible' });
  const residents = await page.locator('#censusSummary b').allTextContents();
  assert.equal(residents.length, 4);
  assert.ok(Number(residents[2].replace(/\D/g, '')) > 0);
  assert.deepEqual([residents[0], residents[1], residents[3]], ['0', '0', '0']);
  assert.equal(await page.isVisible('#traceExample'), false);
  await click('#censusRows button');
  await map('Natural');
  await page.locator('#censusGrid').waitFor({ state: 'hidden' });
  await click('#regionalMap');
  await click('#clearCensus');
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#censusResults'), true);
  await click('#clearCensus');
  await click('#confirmCensus');
  await page.locator('#censusStart').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#clock').getAttribute('data-tick'), paused);
  await map('Light');
  for (const tool of ['stir', 'feed', 'shade', 'inspect']) {
    await click('[data-tool=' + tool + ']');
    await page.mouse.move(420, 380);
    await page.mouse.down();
    await page.mouse.move(540, 460, { steps: 10 });
    await page.mouse.up();
  }
  await click('#fit');
  await click('#plus');
  await click('#minus');
  await click('#guide');
  await click('#help .close');
  assert.equal(await page.locator('#clock').getAttribute('data-tick'), paused);
  // Play a real indexed file while the simulation is paused behind it.
  // Open a broken file first. Nothing should replace the original world.
  const dir = await mkdtemp(join(tmpdir(), 'ng-playback-'));
  try {
    const segments = [];
    const source = await createBasin({ seed: 83, scale: 2, gpu: false, rules: 93 });
    const writer = reviewSeries({directory: dir, reviewSamples: 2}, event => {
      if (event.event === 'recording') segments.push(event.file);
    });
    try {
      for (const tick of [0, 4, 12]) {
        while (source.tick < tick) source.step();
        await writer.record(source, tick === 12);
      }
      assert.equal(segments.length, 2);
    } finally {
      source.dispose();
      await writer.abort();
    }
    const seek = async (sample, tick) => {
      await page.locator('#reviewSeek').evaluate((slider, value) => {
        slider.value = value;
        slider.dispatchEvent(new Event('input'));
      }, sample);
      await page.waitForFunction(t => document.querySelector('#clock').dataset.tick === String(t), tick);
    };
    const worker = page.workers()[0];
    await click('#archive');
    await page.waitForFunction(() => !document.querySelector('#openReview').disabled);
    await page.setInputFiles('#reviewFile', { name: 'bad.ngv', mimeType: 'application/octet-stream', buffer: Buffer.from('bad') });
    await page.waitForFunction(() => document.querySelector('#fileStatus').textContent.includes('Invalid'));
    assert.equal(await page.isVisible('#files'), true);
    await page.setInputFiles('#reviewFile', segments.reverse());
    await page.waitForSelector('#reviewControls');
    await page.waitForFunction(() => document.querySelector('#clock').dataset.tick === '0');
    assert.equal(await text('#seedLabel'), 'Seed 83');
    assert.equal(await page.isVisible('#tools'), false);
    assert.equal(await page.isVisible('#environment'), false);
    await click('#feedingScan');
    await page.waitForFunction(() => document.querySelector('#feedingScan').hidden);
    assert.match(await text('#feedingStatus'), /No matching pair/);
    assert.equal(await page.locator('#clock').getAttribute('data-tick'), '0');
    await page.keyboard.press('3');
    await page.fill('#reviewId', '#0');
    await page.press('#reviewId', 'Enter');
    await page.waitForSelector('#follow');
    assert.match(await text('#details'), /Organism #0/);
    await click('#reviewNext');
    await page.waitForFunction(() => document.querySelector('#clock').dataset.tick === '4');
    await seek(2, 12);
    await page.waitForSelector('#follow');
    assert.match(await text('#details'), /Organism #0/);
    await page.locator('#reviewSeek').evaluate(slider => {
      for (const value of [0, 1, 2, 0]) {
        slider.value = value;
        slider.dispatchEvent(new Event('input'));
      }
    });
    await page.waitForFunction(() => document.querySelector('#clock').dataset.tick === '0');
    await click('#speed button:last-child');
    await click('#play');
    await page.waitForFunction(() => document.querySelector('#clock').dataset.tick === '12' && document.body.classList.contains('paused'));
    const young = source.population.find(b => b.parentBodyId != null && b.parentBodyId < source.founders);
    assert.ok(young, 'expected a birth in the recording');
    await seek(0, 0);
    await page.fill('#reviewId', String(young.parentBodyId));
    await page.press('#reviewId', 'Enter');
    await click('[data-descendants="' + young.parentBodyId + '"]');
    await page.waitForSelector('#recordedRoutes');
    await seek(2, 12);
    const linked = Number(await text('#routeCount'));
    assert.ok(linked >= 1);
    await click('#showTissue');
    assert.equal(await text('#routeSubset'), 'Still on body');
    assert.ok(Number(await text('#routeCount')) <= linked);
    assert.ok(Number(await text('#routePollen')) <= Number(await text('#routeCount')));
    await click('#showPedigree');
    assert.equal(Number(await text('#routeCount')), linked);
    await click('#visitDescendant');
    await click('[data-route-id="' + young.parentBodyId + '"]');
    await page.waitForFunction(() => document.querySelector('#clock').dataset.tick === '0');
    await click('[data-route-map]');
    await click('#clearRoute');
    assert.equal(await page.isVisible('#recordedRoutes'), false);
    await click('#archive');
    await page.waitForFunction(t => document.querySelector('#clock').dataset.tick === t, paused);
    assert.equal(await page.isVisible('#reviewControls'), false);
    assert.equal(await page.isVisible('#feedingPairs'), false);
    assert.equal(await page.isVisible('#tools'), true);
    assert.equal(page.workers()[0], worker);
    assert.equal(await page.getAttribute('#speed button:first-child', 'aria-pressed'), 'true');
    console.log('Indexed recording, inspection and return to paused world passed.');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  await click('#advance');
  await page.waitForFunction(previous => Number(document.querySelector('#clock').dataset.tick) === Number(previous) + 1, paused);
  await click('#play');
  await click('#speed button:last-child');
  await page.waitForFunction((previous) => Number(document.querySelector('#clock').dataset.tick) >= Number(previous) + 5, paused, {timeout: 90000});
  console.log('Desktop controls passed.', await text('#engine'));
  const hardwareFlow = (await text('#engine')).includes('WebGPU');
  await click('#habitat');
  assert.equal(await page.inputValue('#worldSize'), '8');
  assert.equal(await page.isChecked('#spawnEyes'), false);
  assert.equal(await page.inputValue('#controller'), 'genetic');
  assert.equal(await page.inputValue('#bodyScale input:checked'), '1');
  assert.equal(await page.isVisible('#bodyScaleLabel'), false);
  assert.deepEqual(await page.locator('#worldSize option').evaluateAll(list => list.map(o => o.value)), ['4', '8', '12', '16', '24', '32']);
  assert.equal(await page.inputValue('#preset'), 'tidelands');
  assert.equal(await page.locator('#preset option').first().getAttribute('value'), 'tidelands');
  assert.match(await text('#worldSize option:checked'), /704 organisms/);
  await page.locator('#worldSize').selectOption('32');
  assert.match(await page.locator('#worldSizeHint').textContent(), /11,264 organisms/);
  await page.locator('#worldSize').selectOption('24');
  assert.doesNotMatch(await page.locator('#worldSizeHint').textContent(), /Experimental/);
  assert.match((await text('#worldSize option:checked')).replace(/[^0-9]/g, ''), /14400105606336$/);
  await page.locator('#preset').selectOption('basin');
  assert.equal(await page.inputValue('#worldSize'), '16');
  assert.equal(await page.locator('#worldSize option[value="24"]').count(), 0);
  await page.locator('#worldSize').selectOption('4');
  await page.locator('#preset').selectOption('twilight');
  await page.locator('#controller').selectOption('neural');
  await page.check('#spawnEyes');
  await page.locator('#seed').fill('77');
  await page.locator('#repeat').check();
  await click('#newForm .primary');
  await page.waitForURL(/seed=77/);
  assert.equal(new URL(page.url()).searchParams.get('eyes'), '1');
  assert.equal(new URL(page.url()).searchParams.get('size'), '4');
  await page.waitForFunction(() => document.querySelector('#engine').textContent.includes('CPU'));
  assert.equal(await text('#habitatName'), 'Twilight Reef');
  assert.equal(await text('#worldScale'), '4×');
  await click('#specimen');
  const retention = page.locator('#details .retention');
  await retention.waitFor();
  assert.equal(await retention.locator('.bar').count(), 4);
  assert.match(await retention.innerText(), /Combined signals/);
  await click('[data-page=overview]');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('aside').waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await map('Diet');
  const keyBox = await page.locator('#layerKey').boundingBox();
  const habitatBox = await page.locator('#habitat').boundingBox();
  assert.ok(keyBox.x >= habitatBox.x + habitatBox.width && keyBox.x + keyBox.width <= 390);
  await map('Light & food');
  const comparison = await page.locator('#layerKey').boundingBox();
  assert.ok(comparison.x > 0 && comparison.x + comparison.width <= 390 && comparison.y + comparison.height <= 844);
  assert.ok(await page.isVisible('.lightFoodKey .residentMix'));
  await map('Abundance');
  const group = page.locator('.abundanceGroups button').nth(2);
  await group.click();
  assert.equal(await group.getAttribute('aria-pressed'), 'true');
  const readout = await page.locator('#layerKey').boundingBox();
  assert.ok(readout.x > 0 && readout.x + readout.width <= 390);
  await map('Dye');
  const life = page.locator('[data-life]');
  await life.waitFor({ state: 'visible' });
  assert.equal(await life.getAttribute('aria-pressed'), 'false');
  const dyeBox = await page.locator('#layerKey').boundingBox();
  assert.ok(dyeBox.x >= 0 && dyeBox.x + dyeBox.width <= 390);
  await life.click();
  assert.equal(await life.getAttribute('aria-pressed'), 'true');
  await life.click();
  const water = await page.locator('#water').boundingBox();
  const tap = () => page.mouse.click(water.x + water.width / 2, water.y + water.height / 2);
  await click('[data-measure]');
  await tap();
  assert.ok(await page.isVisible('#lightPath'));
  assert.ok(await life.isVisible(), 'Starting a measurement must not zoom in');
  await click('[data-measure]');
  await tap();
  await life.waitFor({ state: 'hidden' });
  await click('#fit');
  await life.waitFor({ state: 'visible' });
  await map('Natural');
  assert.equal(await life.count(), 0);
  await click('#panel');
  await click('[data-page=details]');
  await click('#pick');
  await page.locator('#follow').waitFor({ state: 'visible' });
  await click('#panel');
  await click('#habitat');
  await page.locator('#bodyScale input[value="0.5"]').check();
  await page.locator('#controller').selectOption('adaptive');
  await page.locator('#preset').selectOption('tidelands');
  await click('#newForm .primary');
  await page.waitForURL(url => url.searchParams.get('bodyScale') === '0.5');
  await page.locator('#bodyScaleLabel').waitFor({ state:'visible' });
  assert.equal(new URL(page.url()).searchParams.get('controller'), 'adaptive');
  assert.equal(await text('#worldScale'), '4×');
  await click('#habitat');
  assert.equal(await page.inputValue('#bodyScale input:checked'), '0.5');
  assert.equal(await page.inputValue('#controller'), 'adaptive');
  assert.equal(await page.inputValue('#seed'), '77');
  await click('#newWorld .close');
  await page.setViewportSize({ width: 1440, height: 900 });
  await click('#specimen');
  assert.match(await text('#details .brain-influence'), /Retention for offspring/);
  assert.deepEqual(errors, []);
  console.log('Seeded CPU restart and mobile inspection passed.');

  // Rapid preset resets previously let an old animation loop map the new
  // wind tunnel's staging buffers twice. Exercise the real WebGPU iframe.
  if (hardwareFlow) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(prefix + 'interaction-lab.html');
    await page.locator('#windFrame').scrollIntoViewIfNeeded();
    const active = () => {
      const lab = document.getElementById('windFrame').contentWindow.__gpuLabApi;
      const status = lab?.getStatus();
      return status?.running && status.frame > 10;
    };
    await page.waitForFunction(active);
    await page.evaluate(() => {
      for (let i = 0; i < 4; i++) document.getElementById('applyBtn').click();
    });
    await page.waitForFunction(() => {
      const lab = document.getElementById('windFrame').contentWindow.__gpuLabApi;
      const status = lab?.getStatus();
      return status?.running && status.frame > 60;
    });
    assert.deepEqual(errors, []);
    console.log('Interaction Lab continued after overlapping WebGPU resets.');
  }
} finally {
  await browser.close();
}
