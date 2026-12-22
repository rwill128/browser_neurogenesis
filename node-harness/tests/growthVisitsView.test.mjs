import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectSites, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { checkGrowthVisits, inspectGrowthRoute, readGrowthRoute } from '../../sim-server/public/observatory/growthRoute.mjs';
import { RETURN_RULES } from '../../sim-server/public/full-sim/js/engine/growthReturn.mjs';

const id = n => 'site-31-' + n;
const grow = (n, limit, target) => ({
  op: 'GROW', attempts: limit, site: { id: id(n), ...(target && { resumeAt: id(target) }) },
});
const view = { rules: RETURN_RULES };
function inspect(program, state, extra = {}, rules = RETURN_RULES) {
  const b = {
    growthGenome: { growthProgram: program }, growthProgramState: state,
    massPoints: [], absoluteAgeTicks: 106, ...extra,
  };
  const sites = inspectSites(b), route = inspectGrowthRoute(b, sites, rules);
  const data = structuredClone({ sites, route });
  checkGrowthVisits({rules}, b, data);
  return {
    b, data, seq: readGrowthRoute(route, sites),
    panel: sitePanel(data.sites, null, b, data.route, { base: .004 }),
    compare: sitePanel(sites, 'growth-compare', b, route),
  };
}

test('a paid or expired terminal visit returns to the exact site, excluding earlier steps', () => {
  const program = [grow(1, 9), grow(2), grow(3, 8, 2)];
  const { b, seq, data, panel, compare } = inspect(program, { ip: 2, growRemaining: 3 });
  assert.equal(seq.back, 1);
  assert.deepEqual([...seq.past], [1]);
  assert.equal(data.sites[2].limit, 8);
  assert.equal(data.sites[2].left, 3);
  assert.match(panel, /Site 3.*Step 3 of 3.*aria-current="step">3.*↩ 2.*3 of 8 tries left/s);
  assert.match(panel, /Site 3 returns to site 2 after a build or its last try/);
  assert.match(compare, /Grow at site 3 → site 2/);
  assert.doesNotMatch(panel, /Repeats here|inactive|Bypassed/);
  assert.equal(inspectSites(b, false).some(s => 'resumeAt' in s), false);
  const next = inspect(program, { ip: 1, growRemaining: 0 });
  assert.match(next.panel, /Site 2.*One try left/s);
  assert.match(inspect([grow(1), grow(2, undefined, 1)], { ip: 1 }).panel, /One try left/);
});

test('changing only the destination in a run of named sites changes which earlier sites can repeat', () => {
  const run = [grow(4), grow(2, 8, 4), grow(5, 5)];
  for (const [i, target] of [4, 2, 5].entries()) {
    const { seq, data, panel } = inspect([...run, grow(9, 25, target)], { ip: 3 });
    assert.equal(seq.back, i);
    assert.deepEqual([...seq.past], [1, 2].slice(0, i));
    assert.equal(data.sites.at(-1).resumeAt, id(target));
    assert.match(panel, new RegExp('Site 4 returns to site ' + (i + 1)));
    assert.match(panel, /Return preference inactive/); // Internal site 2 carries a latent target.
    assert.match(panel, /25 of 25 tries left/);
  }
});

test('original terminal dwell is unused, including in reviews predating return addresses', () => {
  for (const rules of [46, RETURN_RULES - 1, RETURN_RULES]) {
    const { seq, data, panel, compare, b } = inspect([grow(4, 10), grow(3, 99)], { ip: 1 }, {}, rules);
    assert.equal(seq.back, -1);
    assert.equal(data.sites[1].limit, 0);
    assert.equal(data.sites[1].left, 0);
    assert.deepEqual(data.route, { lines: [['GROW', 1], ['GROW', 2]], next: 1, wait: 0 });
    assert.ok(data.sites.every(row => !('resumeAt' in row)));
    assert.match(panel, /Repeats here.*Earlier sites get no more tries.*No return path/s);
    assert.match(compare, /Grow at site 2 · repeat.*Next/s);
    assert.doesNotMatch(panel, /99|↩|returns to site/);
    const loaded = JSON.parse(JSON.stringify(data));
    checkGrowthVisits({ rules }, b, loaded);
    assert.equal(sitePanel(loaded.sites, 'growth-compare', b, loaded.route), compare);
    assert.doesNotMatch(sitePanel(loaded.sites, null, b), /visit-order|No return path/);
  }
});

test('a jumped-over site can become reachable on the return, unlike an interrupting command', () => {
  const jump = { op: 'GOTO', line: 2 };
  const resumed = inspect([jump, grow(1, 3), grow(2, 3, 1)], { ip: 2 });
  assert.equal(resumed.seq.back, 1);
  assert.equal(resumed.seq.bypassed.size, 0);
  assert.doesNotMatch(resumed.panel, /No return|Bypassed|visit-sites/);
  const dormant = inspect([grow(1), { op: 'WAIT', ticks: 4 }, grow(2, 8, 1)], { ip: 2 });
  assert.equal(dormant.seq.back, -1);
  assert.equal(dormant.data.sites[1].limit, 0);
  assert.match(dormant.panel, /Repeats here.*No return path.*Return preference inactive/s);
  assert.match(inspect([grow(1), grow(2, 8, 9)], { ip: 1 }).panel, /inactive/);
  assert.match(inspect([grow(1, 2, 2), grow(2)], { ip: 1 }).panel, /inactive/);
});

test('a reachable conditional arm is never forecast as skipped, spent or guaranteed', () => {
  const program = [grow(1), { op:'IF_ENERGY_GOTO', minRatio: .6, line: 0 }, grow(2)];
  const { seq, panel, compare } = inspect(program, { ip: 1 });
  assert.equal(seq.past.size, 0);
  assert.equal(seq.bypassed.size, 0);
  assert.doesNotMatch(panel, /visit-sites|No return path|Bypassed/);
  assert.match(panel, /Energy ≥ 60% → step 1/);
  assert.match(compare, /condition can change/);
  assert.match(inspect(program, { ip: 2 }).panel, /Earlier sites get no more tries/);
  assert.match(inspect([grow(1), { op: 'GOTO', line: 0 }, grow(2)], { ip: 0 }).panel, /Bypassed/);
});

test('pending maturation, waits, cooldown, onset and stopped programs retain the real cursor', () => {
  const timed = grow(2, 5);
  timed.site.stroke = {
    enabled:true, onset:130, duration:50, reflect:true, order:1, segments:2, angle:0,
    spread:.7, turn:.2, pitch:6, width:.5, taper:.8, variant:0, offset:.2,
  };
  const program = [grow(1), { op:'WAIT', ticks:9 }, timed, grow(3)];
  const state = { ip: 2, waitRemaining: 4 };
  assert.match(inspect(program, state, { maturation: {}, growthCooldownRemaining: 7 }).panel, /New tissue is maturing/);
  assert.match(inspect(program, state, { growthCooldownRemaining: 7 }).panel, /Cooldown · 7 ticks/);
  assert.match(inspect(program, state).panel, /Waiting · 4 steps · 5 of 5 tries left/);
  assert.match(inspect(program, {ip: 2}).panel, /Waiting for age 130/);
  const halted = inspect(program, { ip: 1, halted: true });
  assert.match(halted.panel, /Growth program stopped/);
  assert.doesNotMatch(halted.panel, /Current|visit-sites|of 5 tries left/);
});

test('old samples remain sparse and invalid return counters and stale addresses are rejected', () => {
  const old = inspect([grow(1)], { ip: 0 }, {}, RETURN_RULES - 1);
  assert.equal(old.data.route, undefined);
  assert.doesNotMatch(old.panel, /visit-order/);
  assert.match(inspect([grow(1)], { ip: 0 }).panel, /Step 1 of 1.*Repeats here/s);
  const { b, data } = inspect([grow(1), grow(2, 4, 1)], { ip: 1, growRemaining: 2 });
  assert.throws(() => checkGrowthVisits({rules:RETURN_RULES-1}, b, data), /growth visit/);
  for (const change of [
    d => { delete d.sites[1].resumeAt; },
    d => { d.sites[0].left = 1; },
    d => { d.route.wait = 2; },
    d => { d.sites[1].resumeAt = 'bad'; },
    d => { d.sites[1].resumeAt = id(9); },
    d => { d.sites[1].limit = 0; },
    d => { d.sites[1].left = 4; },
    d => { d.route.next = 0; },
    d => { d.route.next = 2; },
    d => { d.route.hold = '<img>'; },
    d => { d.route.lines[1][1] = 1; },
  ]) {
    const altered = structuredClone(data);
    change(altered);
    assert.throws(() => checkGrowthVisits(view,b,altered), /growth visit/);
  }
});

test('the active site shows when a try would be spent below threshold, with holds taking precedence', () => {
  const { b, data: { sites, route } } = inspect([grow(1), grow(2, 4, 1)], { ip: 1 });
  Object.assign(b, { creatureEnergy: 31, currentMaxEnergy: 100 });
  const panel = () => sitePanel(sites, null, b, route, undefined, .6);
  assert.match(panel(), /Below the energy threshold. A try still counts/);
  route.hold = 'maturing';
  assert.doesNotMatch(panel(), /Below the energy threshold/);
  delete route.hold;
  b.creatureEnergy = 60;
  assert.doesNotMatch(panel(), /Below the energy threshold/);
});
