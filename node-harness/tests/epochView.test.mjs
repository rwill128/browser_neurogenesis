import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { epochAt, EPOCH_RULES } from '../../sim-server/public/observatory/epochs.mjs';
import { epochView } from '../../sim-server/public/observatory/epochView.mjs';

function fixture() {
  const html = readFileSync(new URL('../../sim-server/public/observatory/index.html', import.meta.url), 'utf8');
  const nodes = {};
  let writes = 0;
  for (const [, id, attrs] of html.matchAll(/id="(epoch\w*)"([^>]*)>/g)) {
    const svg = {};
    let value = '';
    nodes[id] = {
      hidden: attrs.includes('hidden'), dataset: {},
      set textContent(text) { writes++; value = text; },
      get textContent() { return value; },
      setAttribute(key, val) { writes++; svg[key] = val; },
      getAttribute(key) { return svg[key]; },
    };
  }
  const paint = epochView(id => nodes[id], tick => 't' + tick);
  const world = { seed: 1321, rules: EPOCH_RULES, tick: 0, controls: { light: 85, food: 165 } };
  return { nodes, paint, world, writes: () => writes };
}

test('the clock follows the recorded tick in either direction and hides epochs in older worlds', () => {
  const { nodes, paint, world } = fixture();
  const { trough } = epochAt(world.seed, 0);
  world.recorded = true;
  world.tick = trough + 1;
  paint(world, false);
  assert.match(nodes.epochReadout.textContent, /↗/);
  world.tick = trough - 1;
  paint(world, false);
  assert.match(nodes.epochReadout.textContent, /↘/);
  assert.equal(nodes.epochCurve.getAttribute('d'), undefined);
  for (const rules of [EPOCH_RULES - 1, undefined, EPOCH_RULES]) {
    paint({ ...world, rules }, false);
    for (const id of ['epochReadout', 'epochGuide', 'epoch'])
      assert.equal(nodes[id].hidden, rules !== EPOCH_RULES);
  }
});

test('Environment shows effective rates and switches its forecast at the low point', () => {
  const { nodes, paint, world, writes } = fixture();
  const { start, trough, end, source } = epochAt(world.seed, 0);
  world.tick = Math.floor((start + trough) / 2);
  paint(world, true);
  assert.equal(nodes.epochNext.textContent, 'Low at t' + trough);
  assert.match(nodes.epochCurve.getAttribute('d'), /^M0 [\d.]+L4 /);
  const x = Number(nodes.epochNow.getAttribute('cx'));
  world.tick = trough;
  paint(world, true);
  assert.ok(Number(nodes.epochNow.getAttribute('cx')) > x);
  assert.equal(nodes.epochNext.textContent, 'Restored at t' + end);
  assert.equal(nodes.epochTick.textContent, 'Tick ' + end.toLocaleString());
  assert.equal(nodes.epochBaseLight.textContent, '85%');
  assert.equal(nodes.epochBaseFood.textContent, '165%');
  const phase = epochAt(world.seed, world.tick);
  assert.equal(nodes.epochLight.textContent, Math.round(85 * phase.light) + '%');
  assert.equal(nodes.epochFood.textContent, Math.round(165 * phase.food) + '%');
  const before = writes();
  paint(world, true);
  assert.equal(writes(), before);
  world.controls[source] = 0;
  paint(world, true);
  assert.match(nodes.epochReadout.textContent, /off/);
  assert.equal(nodes.epochForecast.hidden, true);
  world.controls[source] = 100;
  paint(world, true);
  assert.equal(nodes.epochForecast.hidden, false);
});

test('a plankton shortage affects incoming food while sunlight returns to the setting', () => {
  const { nodes, paint, world } = fixture();
  paint(world, true);
  const earlier = nodes.epochCurve.getAttribute('d');
  const { end } = epochAt(world.seed, 0);
  world.tick = epochAt(world.seed, end).trough;
  paint(world, true);
  assert.notEqual(nodes.epochCurve.getAttribute('d'), earlier);
  const food = Math.round(165 * epochAt(world.seed, world.tick).food) + '%';
  assert.equal(nodes.epochLight.textContent, '85%');
  assert.equal(nodes.epochFood.textContent, food);
  assert.equal(nodes.epochReadout.textContent, 'Food ' + food + ' ↗');
});

test('a copy upgraded mid-run starts its own solar decline on the existing clock', () => {
  const { nodes, paint, world } = fixture();
  const first = epochAt(world.seed, 0);
  world.tick = first.end;
  paint(world, true);
  assert.equal(nodes.epochReadout.dataset.source, 'food');
  world.epochOrigin = world.tick;
  paint(world, true);
  assert.equal(nodes.epochReadout.dataset.source, 'light');
  assert.equal(nodes.epochNow.getAttribute('cx'), '0');
  assert.equal(nodes.epochNext.textContent, 'Low at t' + (world.epochOrigin + first.trough));
  const quarter = epochAt(world.seed, world.tick + first.end / 4, world.epochOrigin);
  assert.ok(nodes.epochCurve.getAttribute('d').includes('L56 ' + (36 - 32 * quarter.light).toFixed(2)));
});

test('past counts use the world clock and distinguish extinction from an unknown future count', () => {
  const { nodes, paint, world } = fixture();
  world.epochOrigin = 500;
  world.tick = 19500;
  world.epochCensus = [[500, 176], [7500, 27], [12500, 65], [19500, 0]];
  paint(world, true);
  assert.equal(nodes.epochHistory.hidden, false);
  assert.match(nodes.epochRows.innerHTML, /Sun · t500.*<td>176<\/td><td>27<\/td><td>65<\/td>/);
  assert.match(nodes.epochRows.innerHTML, /Food · t12500.*<td>65<\/td><td>0<\/td><td>—<\/td>/);
  assert.equal(nodes.epochMinimum.textContent, 'Low ' + nodes.epochFood.textContent);
  world.epochCensus = [[500, 176]];
  paint(world, true);
  assert.equal(nodes.epochHistory.hidden, true);
});
