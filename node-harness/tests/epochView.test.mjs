import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { epochAt, EPOCH_RULES } from '../../sim-server/public/observatory/epochs.mjs';
import { localEpoch, REGIONAL_RULES } from '../../sim-server/public/observatory/regionalClimate.mjs';
import { epochView } from '../../sim-server/public/observatory/epochView.mjs';

function fixture(visit, player) {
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
  const paint = epochView(id => nodes[id], tick => 't' + tick, visit, player);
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

function regional(player) {
  const visits = [];
  const setup = fixture((...v) => visits.push(v), player);
  const { nodes, world } = setup;
  const a = { id: 0, name: 'West', x: 10, y: 150, population: 2 };
  const b = { id: 1, name: 'East', x: 300, y: 150, population: 1 };
  const recorded = [];
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(4 * w * h) }),
    putImageData: pixels => recorded.push(pixels.data.slice()),
    drawImage() {}, fillRect() {}, beginPath() {}, stroke() {}, arc() {},
  };
  Object.assign(nodes.epochMap, {
    width: 540, height: 396,
    getBoundingClientRect: () => ({ left: 40, top: 10, width: 270, height: 198 }),
    getContext: () => ctx,
    ownerDocument: { createElement: () => ({ getContext: () => ctx }) },
  });
  nodes.places = { open: true };
  nodes.placeA = { value: '0' };
  nodes.placeB = { value: '1' };
  nodes.epochReturns.open = true;
  Object.assign(nodes.epochSelect, {
    ownerDocument: { createElement: () => ({}) },
    replaceChildren(...items) { this.options = items; },
  });
  Object.assign(world, {
    rules: REGIONAL_RULES, width: 600, height: 440, fluid: { size: 96 },
    textures: { chemistry: new Uint8Array(96 * 96 * 4) },
    population: [{ getAveragePosition: () => b }],
    regions: { areas: [a, b], regionAt: x => x < 200 ? a : b },
    recolonization: { start: 0, occupied: [], recent: [], total: 0 },
  });
  return { ...setup, a, b, visits, recorded };
}

test('camera forecasts allow a full-supply wait, vary by position and do not show a global census', () => {
  const { nodes, paint, world, a, b } = regional();
  world.epochCensus = [[0, 3], [7000, 2]];
  world.tick = 7000;
  const first = localEpoch(world, a.x, a.y);
  assert.ok(first.start > world.tick);
  paint(world, true, a);
  assert.equal(nodes.epochLocation.textContent, 'Camera center · West');
  assert.equal(nodes.epochHistory.hidden, true);
  assert.equal(nodes.epochGuide.hidden, true);
  assert.equal(nodes.epochAtlas.hidden, false);
  assert.equal(nodes.epochReadout.textContent, 'Sun 85%');
  assert.equal(nodes.epochNow.getAttribute('cx'), '0');
  assert.equal(nodes.epochNext.textContent, 'Decline at t' + first.start);
  paint(world, true, b);
  const phase = localEpoch(world, b.x, b.y);
  assert.ok(phase.start < world.tick && phase.trough > world.tick);
  assert.equal(nodes.epochLight.textContent, Math.round(85 * phase.light) + '%');
  assert.equal(nodes.epochNext.textContent, 'Low at t' + phase.trough);
  world.rules = EPOCH_RULES;
  paint(world, true, a);
  assert.equal(nodes.epochHistory.hidden, false);
  assert.equal(nodes.epochGuide.hidden, false);
  assert.equal(nodes.epochAtlas.hidden, true);
  assert.equal(nodes.epochReturns.hidden, true);
});

test('regional copies show the end of synchronized supply during playback in either direction', () => {
  const { nodes, paint, world, a } = regional();
  world.regionalStart = 12000;
  for (const t of [7000, 12000, 7000]) {
    world.tick = t;
    paint(world, true, a);
    const e = localEpoch(world, a.x, a.y);
    assert.equal(nodes.epochSync.hidden, t >= world.regionalStart);
    assert.equal(nodes.epochLight.textContent, Math.round(world.controls.light * e.light) + '%');
    assert.equal(nodes.epochNext.textContent, t === 7000 ? 'Restored at t12000' : 'Decline at t' + e.start);
  }
});

test('the climate map previews a different sky without advancing time and visits the requested position', () => {
  const { nodes, paint, world, a, recorded, visits } = regional();
  paint(world, false, a, true);
  assert.equal(recorded.length, 0);
  paint(world, true, a);
  nodes.epochFuture.onclick();
  paint(world, true, a);
  assert.notDeepEqual(recorded[0], recorded[1]);
  assert.equal(nodes.epochFuture.getAttribute('aria-pressed'), 'true');
  nodes.epochLive.onclick();
  paint(world, true, a);
  assert.deepEqual(recorded[2], recorded[0]);
  assert.equal(world.tick, 0);
  nodes.epochMap.onclick({ clientX: 175, clientY: 109 });
  nodes.epochMap.onkeydown({ key: 'ArrowRight', preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(visits, [[300, 220], [a.x + 30, a.y]]);
});

test('compare supply at area markers, visit live residents and inspect confirmed return sites independently', () => {
  const { nodes, paint, world, a, b, visits } = regional();
  world.tick = 9000;
  const survey = world.recolonization;
  survey.occupied = [
    { region: 0, since: 0, births: 0, x: 3, y: 40, id: 0 },
    { region: 1, since: 7000, births: 3, x: 329, y: 122, id: 3 },
  ];
  paint(world, false, a, true);
  assert.equal(nodes.epochNoReturns.hidden, false);
  assert.equal(nodes.epochTimeB.textContent, (2000).toLocaleString());
  assert.equal(nodes.epochBornA.textContent, '0');
  assert.equal(nodes.epochSunA.textContent, '85%');
  assert.equal(nodes.epochSunB.textContent, Math.round(localEpoch(world, b.x, b.y).light * 85) + '%');
  nodes.epochOldest.onclick();
  const seed = { region: 1, from: 0, id: 9, via: 'seed', x: 250, y: 10, empty: 4800,
    landed: 3000, returned: 7000, births: 1, localAt: 7199, confirmed: 7600 };
  survey.total = 1;
  survey.recent = [seed];
  paint(world, false, b, true);
  assert.equal(nodes.epochNoReturns.hidden, true);
  assert.match(nodes.epochRoute.textContent, /seed from West sprouted.+before the vacancy/);
  assert.equal(nodes.epochReturnLight.textContent, Math.round(100 * localEpoch(world, 250, 10, 7000).light) + '%');
  const birthRate = Math.round(100 * localEpoch(world, 250, 10, seed.localAt).light) + '%';
  assert.equal(nodes.epochBirthLight.textContent, birthRate);
  const other = { ...seed, via: 'migrant', from: 1, region: 0, x: 88, y: 99, returned: 8200,
    landed: null, localAt: 8300, confirmed: 8800 };
  survey.total++;
  survey.recent.unshift(other);
  world.controls.light = 0;
  paint(world, false, b, true);
  assert.equal(nodes.epochSelect.value, '1/7000');
  assert.equal(nodes.epochBirthLight.textContent, birthRate);
  nodes.epochVisit.onclick();
  nodes.epochSelect.value = '0/8200';
  paint(world, false, b, true);
  nodes.epochVisit.onclick();
  assert.match(nodes.epochRoute.textContent, /crossed in from East/);
  assert.deepEqual(visits, [[329, 122, true], [250, 10, true], [88, 99, true]]);
});

test('bank and region returns have separate counts, locations and origin labels', () => {
  const { nodes, paint, world, a, visits } = regional();
  world.tick = 13000;
  world.habitat = 'archipelago';
  world.passages = { banks: 5 };
  const entry = { region: 1, from: 0, id: 11, via: 'seed', x: 238, y: 85, empty: 4500,
    landed: 7000, returned: 7300, births: 1, localAt: 7500, confirmed: 7900 };
  world.recolonization.total = 1;
  world.recolonization.recent = [entry];
  world.recolonization.occupied = [{ region: 1, since: 7300, births: 3, id: 14, x: 240, y: 85 }];
  world.bankRecolonization = {
    start: 0, total: 2, recent: [
      { ...entry, region: 4, x: 442, y: 80, returned: 9300, localAt: 9600, confirmed: 9900 },
      { ...entry, from: null, landed: null },
    ],
    occupied: [{ region: 4, since: 9300, births: 4, id: 31, x: 445, y: 82, population: 7 }],
  };
  paint(world, false, a, true);
  assert.equal(nodes.epochScopeGroup.hidden, false);
  assert.equal(nodes.epochScope.value, 'banks');
  assert.equal(nodes.epochTotal.textContent, 'Banks 2 · Regions 1');
  assert.equal(nodes.epochBornB.textContent, '3');
  assert.match(nodes.epochOngoing.textContent, /1 of 5 banks occupied/);
  assert.equal(nodes.epochSelect.options[0].textContent, 'Bank 4 · t9300');
  assert.match(nodes.epochRoute.textContent, /seed from outside the major banks/);
  assert.match(nodes.epochEstablished.textContent, /7 living on this bank now/);
  nodes.epochVisit.onclick();
  nodes.epochOldest.onclick();
  nodes.epochSelect.value = '1/7300';
  paint(world, false, a, true);
  assert.match(nodes.epochRoute.textContent, /a seed sprouted/);
  assert.match(nodes.epochEstablished.textContent, /0 living on this bank now/);
  nodes.epochScope.value = 'regions';
  paint(world, false, a, true);
  assert.match(nodes.epochRoute.textContent, /seed from West/);
  assert.match(nodes.epochEstablished.textContent, /1 living in the region now/);
  nodes.epochVisit.onclick();
  assert.deepEqual(visits, [[442, 80, true], [445, 82, true], [238, 85, true]]);
  // A new scope can have the same rank and arrival tick as the previous event.
  nodes.epochScope.value = 'banks';
  paint(world, false, a, true);
  assert.equal(nodes.epochSelect.value, '4/9300');
});

test('world reset and replay seek do not carry over another survey’s controls or returns', () => {
  const { nodes, paint, world, a } = regional();
  world.tick = 9000;
  world.habitat = 'archipelago';
  world.passages = { banks: 3 };
  const entry = { region: 1, from: 2, id: 22, via: 'migrant', x: 240, y: 140, empty: 2000,
    landed: null, returned: 5500, births: 1, localAt: 5800, confirmed: 6100 };
  world.bankRecolonization = { start: 0, total: 1, recent: [entry], occupied: [] };
  paint(world, false, a, true);
  assert.match(nodes.epochRoute.textContent, /crossed in from Bank 2/);
  nodes.epochScope.value = 'regions';
  paint(world, false, a, true);
  assert.equal(nodes.epochEvent.hidden, true);
  assert.match(nodes.epochNoReturns.textContent, /See Habitat banks/);
  paint.reset();
  world.recorded = true;
  paint(world, false, a, true);
  assert.equal(nodes.epochScope.value, 'banks');
  assert.equal(nodes.epochReturns.open, false);
  nodes.epochReturns.open = true;
  paint(world, false, a, true);
  assert.equal(nodes.epochEvent.hidden, false);
  world.tick = 3000;
  world.bankRecolonization = { start: 0, total: 0, recent: [], occupied: [] };
  paint(world, false, a, true);
  assert.equal(nodes.epochScope.value, 'banks');
  assert.equal(nodes.epochEvent.hidden, true);
  assert.equal(nodes.epochSelect.options.length, 0);
  paint.reset();
  delete world.bankRecolonization;
  paint(world, false, a, true);
  assert.equal(nodes.epochScopeGroup.hidden, true);
  assert.equal(nodes.epochScope.value, 'regions');
  assert.equal(nodes.epochTotal.textContent, '0 confirmed');
});

test('the last local low during a vacancy distinguishes recovery from an unrelated return', () => {
  const { nodes, paint, world, a } = regional();
  Object.assign(world, { width: 2400, height: 1760, fluid: { size: 384 }, tick: 18000 });
  const arrival = { region: 1, id: 859, x: 237.44966, y: 1385.0737, empty: 8240, returned: 12146,
    via: 'migrant', from: 0, landed: null, localAt: 14004, births: 1, confirmed: 14004 };
  world.recolonization = { start: 6000, total: 1, recent: [arrival], occupied: [] };
  paint(world, false, a, true);
  assert.equal(nodes.epochLowRow.hidden, false);
  assert.equal(nodes.epochLowAt.textContent, 'Last low · ' + (10564).toLocaleString());
  assert.equal(nodes.epochLowLight.textContent, '25%');
  assert.equal(nodes.epochReturnLight.textContent, '43%');
  assert.equal(nodes.epochBirthLight.textContent, '83%');
  Object.assign(arrival, { returned: 16000, localAt: 16600, confirmed: 16600 });
  paint(world, false, a, true);
  assert.equal(nodes.epochLowLight.textContent, '25%');
  arrival.empty = 12500;
  paint(world, false, a, true);
  assert.equal(nodes.epochLowRow.hidden, true);
  Object.assign(world, { regionalStart: 12000 });
  paint(world, false, a, true);
  assert.equal(nodes.epochLowRow.hidden, true);
});

test('watch return requires recorded frames during the vacancy and settlement and respects an intervening seek', async () => {
  let played = 0;
  const replay = {
    source: { ticks: [11000, 14200, 18000] }, index: 2, settledRevision: 1,
    async seek(index) { this.index = index; }, play() { played++; },
  };
  const { nodes, paint, world, a, visits } = regional(() => replay);
  world.tick = 18000;
  world.recolonization = { start: 6000, total: 1, occupied: [], recent: [
    { region: 1, id: 859, x: 237, y: 185, empty: 8240, returned: 12146,
      via: 'migrant', from: 0, landed: null, localAt: 14004, births: 1, confirmed: 14004 },
  ] };
  paint(world, false, a, true);
  assert.equal(nodes.epochWatch.hidden, true);
  replay.source.ticks = [6000, 8000, 13000, 18000];
  paint(world, false, a, true);
  assert.equal(nodes.epochWatch.hidden, true);
  replay.source.ticks = [6000, 9500, 12000, 12500, 18000];
  paint(world, false, a, true);
  assert.equal(nodes.epochWatch.hidden, false);
  await nodes.epochWatch.onclick();
  assert.equal(replay.index, 1);
  assert.equal(played, 1);
  assert.deepEqual(visits, [[237, 185, true]]);
  replay.settledRevision = null;
  await nodes.epochWatch.onclick();
  assert.equal(played, 1);
});
