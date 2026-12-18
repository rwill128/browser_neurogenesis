import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { inspectDevelopment } from '../../sim-server/public/observatory/development.mjs';
import { inspectResponses } from '../../sim-server/public/observatory/responses.mjs';
import { selectSite, sitePanel } from '../../sim-server/public/observatory/growthSites.mjs';
import { responseMarks } from '../../sim-server/public/observatory/responseView.mjs';
import { visibleBuildCommand } from '../../sim-server/public/observatory/commandView.mjs';

// One complete specimen at tick 3000 in a native WebGPU 8× run, seed
// 7319 under rules 47. A motor decision is recorded at age 1270, before
// the body ages and the new field is published.
const specimen = () =>
  decodeBody(
    gunzipSync(readFileSync(new URL('../fixtures/whorl47-8997-t3000.body.gz', import.meta.url))),
    {},
  );
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + ' vs ' + b);
const key = 'growth-site-430-0';

test('two builds on #8997 made opposing learned contributions to the same swimmer command', () => {
  const b = specimen(),
    raw = encodeBody(b);
  const d = inspectDevelopment(b);
  assert.equal(b.absoluteAgeTicks, 1271);
  assert.equal(b.id, 8997);
  assert.equal(d.responses.retained, 15);
  assert.equal(d.responses.links, 120);
  const n = b.brain.brainNode.neuronData,
    s = n.temporal;
  const [effort, turn] = n.currentFrameActionDetails;
  assert.deepEqual(
    n.currentFrameActionDetails.map((a) => a.outputIndex),
    [0, 2],
  );
  for (const [build, cells, restored, rotation] of [
    [1, [6, 7], 0.7400315139143099, 0.2701109062914069],
    [2, [8, 9, 10, 11], 0.8794438607220538, -0.23926502203959576],
  ]) {
    const pin = key + '/' + build;
    const site = selectSite(d.sites, pin);
    assert.deepEqual(site.cells, cells);
    const c = visibleBuildCommand(site);
    assert.equal(c.signal, 'Local light');
    assert.equal(c.label, 'Swimmer 2');
    assert.equal(c.receptors, cells.length);
    assert.deepEqual(c.cells, [1]);
    close(c.actual, 0.9337553448666276);
    close(c.actual, b.massPoints[1].currentExertionLevel);
    close(c.angle, b.massPoints[1].swimmerActuation.angle);
    close(c.angle, -1.4311039223271675);
    close(c.restored, restored);
    close(c.angle - c.restoredAngle, rotation);
    // Compute the difference independently from exact named inputs. No
    // assumptions about the order of cells in the sensor or motor layout.
    const cols = cells.map((index) => {
      const p = b.massPoints[index];
      const slot = n.policyLayout.inputs.indexOf(
        'organ/' + p.policyOrigin + '/' + p.nodeType + '/Local light',
      );
      const j = s.slots.indexOf(slot);
      assert.ok(j >= 0);
      for (let i = j; i < s.weights.length; i += s.slots.length) {
        assert.equal(s.received[i], 0);
        assert.notEqual(s.weights[i], 0);
      }
      return j;
    });
    const width = s.slots.length;
    const delta = (i) =>
      cols.reduce(
        (z, j) => z + s.senses[2 * width + j] * (s.weights[i * width + j] - s.received[i * width + j]),
        0,
      );
    close(c.restored, 1 / (1 + Math.exp(delta(0) - effort.sampledAction)));
    close(c.restoredAngle, b.brain.heading + turn.sampledAction - delta(1));
    close(
      c.shift,
      Math.sqrt((c.actual - restored) ** 2 + 4 * c.actual * restored * Math.sin(rotation / 2) ** 2),
    );
    const display = { buffers: [], selectedId: b.id, development: structuredClone(d) };
    const arrows = [],
      rings = [];
    responseMarks(
      display,
      b,
      pin,
      3,
      (...args) => rings.push(args),
      (...args) => arrows.push(args),
    );
    assert.equal(rings.length, 1);
    assert.equal(rings[0][0], b.massPoints[1].pos);
    assert.deepEqual(
      arrows.map((a) => a.at(-1)),
      ['received', 'actual'],
    );
    close(Math.atan2(arrows[0][3], arrows[0][2]), c.restoredAngle);
    close(Math.atan2(arrows[1][3], arrows[1][2]), c.angle);
    const html = sitePanel(d.sites, pin, b);
    assert.match(html, /Local light → Swimmer 2/);
    assert.match(html, /93.4%/);
    assert.ok(html.includes((100 * restored).toFixed(1) + '%'));
  }
  assert.deepEqual(encodeBody(b), raw);
});

test('unrecorded, idle and unchanged links cannot claim a learned contribution', () => {
  const b = specimen(),
    n = b.brain.brainNode.neuronData;
  const data = inspectDevelopment(b),
    site = data.sites[0];
  assert.ok(site.commands.length > 0);
  n.temporal.received = n.temporal.weights.slice();
  assert.equal(inspectDevelopment(b).sites[0].commands, undefined);
  n.temporal.received = null;
  assert.ok(inspectDevelopment(b).sites[0].commands.length > 0);
  delete n.temporal.received;
  assert.equal(inspectDevelopment(b).sites[0].commands, undefined);
  n.temporal.received = null;
  n.currentFrameActionDetails.length = 0;
  assert.equal(inspectDevelopment(b).sites[0].commands, undefined);
  const prior = site.commands;
  delete site.commands;
  assert.equal(visibleBuildCommand(selectSite([site], key + '/1')), null);
  site.commands = prior;
  assert.equal(visibleBuildCommand(selectSite([site], key)), null);
});

test('restoring direct links leaves mixed terms, other builds and recurrent state in place', () => {
  const b = specimen(),
    n = b.brain.brainNode.neuronData,
    s = n.temporal;
  const sites = inspectDevelopment(b).sites,
    ref = sites[0].commands[1];
  delete sites[0].commands;
  const mixed = new Float64Array(10);
  mixed[0] = 0.3;
  mixed[1] = -0.5;
  s.products = [[-1, 9, 11]];
  s.weights = Float64Array.from([...s.weights, ...mixed]);
  s.received = Float64Array.from([...s.received, ...new Float64Array(10)]);
  const product = s.senses[2 * s.slots.length + 8] * s.senses[2 * s.slots.length + 10];
  assert.ok(Math.abs(product) > 1e-6);
  s.senses = Float64Array.from([...s.senses, product]);
  for (const a of n.currentFrameActionDetails) {
    a.mean += product * mixed[a.outputIndex / 2];
    a.sampledAction += product * mixed[a.outputIndex / 2];
  }
  inspectResponses(b, sites);
  const result = sites[0].commands.find((c) => c.build === 2);
  close(result.restoredAngle, ref.restoredAngle - 0.5 * product);
  close(result.restored, 1 / (1 + Math.exp(-0.3 * product) * (1 / ref.restored - 1)));
});
