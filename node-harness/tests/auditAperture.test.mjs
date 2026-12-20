import assert from 'node:assert/strict';
import test from 'node:test';
import { apertureInputs, auditAperture } from '../../scripts/audit-aperture.mjs';
import { apertureReport } from '../../scripts/aperture-report.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType, EyeTargetType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { ORGAN_INPUTS, sampleOrganSenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { writeImage } from '../../sim-server/public/full-sim/js/classes/bodyMap.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { seedMeals } from '../../sim-server/public/observatory/seedFeeding.mjs';
import { compareThrust, previewOutputs } from '../../sim-server/public/observatory/foodBearing.mjs';

const options = { seed: 1321, scale: 1, rules: 115, gpu: false };

test('the audit leaves an ordinary world byte-identical and counts only fresh thrust choices', async () => {
  const plain = await createBasin(options);
  let expected, decisions = 0, motors = 0;
  try {
    const grid = plain.state.spatialGrid;
    Object.defineProperty(grid, 'observeFood', { configurable: true, value: {
      sight() {}, bite() {},
      decision(brain) {
        if (!brain.softBody.massPoints.some(p => p.nodeType === NodeType.EYE)) return;
        return () => {
          const n = brain.brainNode.neuronData.currentFrameActionDetails.filter(
            a => /^(Jet|Swimmer) @P\d+ Magnitude$/.test(a.label)).length;
          decisions += n > 0;
          motors += n;
        };
      },
    } });
    for (let i = 0; i < 12; i++) plain.step();
    delete grid.observeFood;
    expected = await digest(plain);
  } finally { plain.dispose(); }

  const w = await createBasin(options);
  try {
    const { eyes, thrust, end, examples } = await auditAperture(w, 12);
    assert.equal(end, expected);
    assert.equal(await digest(w), expected);
    assert.ok(!('observeFood' in w.state.spatialGrid));
    assert.equal(thrust.decisions, decisions);
    assert.equal(thrust.motors, motors);
    assert.ok(thrust.substantial > 0 && thrust.substantial <= thrust.changed);
    assert.equal(thrust.byInput.unchanged.substantial, 0);
    for (const k of ['decisions', 'substantial'])
      assert.equal(Object.values(thrust.byInput).reduce((n, r) => n + r[k], 0), thrust[k]);
    for (const r of Object.values(eyes)) {
      assert.equal(r.actual, r.omni + r.gained - r.lost);
      assert.equal(r.inputs, r.gained + r.lost + r.switched + r.signalOnly + r.unchanged);
      assert.equal(r.inputs, Object.values(r.transitions).reduce((n, x) => n + x, 0));
      assert.ok(r.switched > 0);
    }
    assert.equal(examples.length, 5);
    assert.equal(new Set(examples.map(e => e.id)).size, examples.length);
    for (const [i, event] of examples.entries()) {
      assert.ok(event.eyes.length && event.cell > 0 && event.tick >= 1 && event.tick <= 12);
      if (i) assert.ok(event.shift <= examples[i-1].shift);
      for (const eye of event.eyes) for (const ray of [eye.actual, eye.omni]) if (ray)
        assert.ok(Math.abs(Math.hypot(ray.x - eye.x, ray.y - eye.y) - ray.distance) < 1e-10);
    }
  } finally { w.dispose(); }
});

test('tracking preserves the report and records detached poses with fresh commands only', async () => {
  async function run(id) {
    const w = await createBasin(options);
    try {
      const report = await auditAperture(w, 6, id);
      const saved = JSON.stringify(report);
      w.step();
      assert.equal(JSON.stringify(report), saved);
      return report;
    } finally { w.dispose(); }
  }
  const plain = await run(), { track, ...same } = await run(19);
  assert.ok(!('track' in plain));
  assert.equal(JSON.stringify(same), JSON.stringify(plain));
  assert.equal(track.id, 19);
  assert.deepEqual(track.frames.map(f => f.tick), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(track.frames.filter(f => 'command' in f).map(f => f.tick), [1, 4]);
  for (const { points, links, eyes } of track.frames) {
    assert.ok(points.length && links.length && eyes.length);
    for (const [x, y, r] of points) assert.ok(Number.isFinite(x + y) && r > 0);
    for (const [a, b] of links) assert.ok(points[a] && points[b] && a !== b);
    for (const eye of eyes) assert.deepEqual(points[eye.cell - 1].slice(0, 2), [eye.x, eye.y]);
  }
  const { cell, jet, actual, angle, omni, omniAngle, shift } = plain.examples.find(e => e.id === 19);
  assert.deepEqual(track.frames[3].command, { cell, jet, actual, angle, omni, omniAngle, shift });
  const report = apertureReport({ ...same, track }, 4);
  assert.match(report, /What did #19 see/);
  assert.match(report, /max="5" value="3"/);
  assert.throws(() => apertureReport({ ...same, track }, 7), /No eye sample/);
  assert.throws(() => apertureReport(same), /--track/);
  assert.equal((await run(0)).track.frames.length, 6);
});

// A second world takes the real optical, gathering and sampling paths. Only
// this animal's inherited directional strength is zeroed before its first scan.
async function firstDecision(omni) {
  const w = await createBasin(options);
  try {
    const b = w.living.get(22), brain = b.brain, nd = brain.brainNode.neuronData;
    w.fluid.densityR.fill(2);
    if (omni) b.surfaceGenes.directionality = 0;
    let probe;
    Object.defineProperty(w.state.spatialGrid, 'observeFood', { value: {
      sight() {}, bite() {},
      decision(controller, input) {
        if (controller !== brain) return;
        const sample = { input: input.slice() };
        probe = sample;
        if (omni) return;
        const pair = apertureInputs(brain, input, w.fluid);
        assert.deepEqual(pair.eyes.map(e => e.change), ['switched', 'switched']);
        sample.alt = pair.alternate;
        sample.output = previewOutputs(nd, pair.alternate);
        sample.changes = nd.policyLayout.inputs.filter((_, j) => pair.alternate[j] !== input[j]);
        return compareThrust(brain, pair.alternate, e => { sample.event = e; });
      },
    } });
    w.step();
    return { ...probe, actual: nd.rawOutputs.slice(), motors: b.massPoints.map(p => ({
      effort: p.currentExertionLevel,
      angle: p.nodeType === NodeType.JET ? p.jetData.currentAngle : p.swimmerActuation?.angle,
    })) };
  } finally { w.dispose(); }
}

test('two directional eyes project the identical omni input, core, dye, image and sampled commands', async () => {
  const projection = await firstDecision(false), live = await firstDecision(true);
  for (const feature of ['seen/', 'distance/', 'angle/', 'image/', '/Target R', '/Eye proximity', '/Eye lateral'])
    assert.ok(projection.changes.some(k => k.includes(feature)), feature);
  assert.deepEqual(projection.alt, live.input);
  assert.deepEqual(projection.output, live.actual);
  const event = projection.event;
  assert.equal(event.motors, 3);
  assert.equal(event.reversed, live.motors[event.cell - 1].effort);
  assert.equal(event.reversedAngle, live.motors[event.cell - 1].angle);
});

test('the omni eye can switch to a nearer seed across the seam without bleaching the live eye again', t => {
  const settings = { EVOLUTION_RULES: 115, SENSORY_CONTROL: true, EYE_DETECTION_RADIUS: 52,
    GRID_CELL_SIZE: 24, GRID_COLS: 6, GRID_ROWS: 6, WORLD_WIDTH: 144, WORLD_HEIGHT: 144, globalLightMultiplier: 1 };
  const prior = Object.fromEntries(Object.keys(settings).map(k => [k, config[k]]));
  t.after(() => Object.assign(config, prior));
  Object.assign(config, settings);
  const fluid = { scaleX: 1, scaleY: 1, IX: x => (x + 144) % 144 };
  const light = new Float64Array(144).fill(.4);
  const eye = { nodeType: NodeType.EYE, eyeTargetType: EyeTargetType.PARTICLE, policyOrigin: 'test', pos: { x: 141, y: 72 } };
  const anchor = { pos: { x: 143, y: 72 } };
  const grid = Array.from({ length: 36 }, () => []);
  grid.pointCounts = new Uint32Array(grid.length);
  const seed = { kind: 'seed', x: 2, y: 72, coat: .25 };
  const meals = seedMeals([seed], {}, config);
  meals.reset(1 / 60, 1, 1);
  meals.index(0, seed, seed.x, seed.y);
  grid.seedSight = meals.sight;
  grid[23].push({ particleRef: { life: 1, pos: { x: 130, y: 72 } } });
  const body = { massPoints: [eye,anchor], spatialGrid: grid, lightField: light, springs: [{ p1: eye, p2: anchor }],
    getAveragePosition: () => ({ x:142, y:72 }), surfaceGenes: { sensitivity: .3, directionality: 1 } };
  SoftBody.prototype._updateEyeNodes.call(body, fluid, light);
  const saved = structuredClone(eye);
  const id = eye.policyOrigin + '/' + eye.nodeType + '/' + eye.eyeTargetType;
  const inputs = ['seen/'+id,'distance/'+id,'angle/'+id,'image/'+id+'/forward','image/'+id+'/lateral'];
  const brain = { softBody: body, heading: 0, brainNode: { neuronData: { policyLayout: { inputs } } } };
  const s = eye.eyeTransmission, input = new Array(5 + 2 * ORGAN_INPUTS).fill(0);
  assert.equal(eye.nearestTargetDirection, Math.PI);
  input[0] = s;
  input[1] = s * eye.nearestTargetMagnitude;
  input[2] = -s;
  writeImage(input, 3, eye, body.getAveragePosition(), 1, 0, Math.PI, 52);
  sampleOrganSenses(body, eye, fluid, light, input, 5, 0);
  const { alternate, eyes } = apertureInputs(brain, input, fluid);
  assert.deepEqual(eye, saved);
  assert.equal(eyes[0].change, 'switched');
  assert.equal(eyes[0].omni.eyeSeedCoat, seed.coat);
  assert.equal(eyes[0].omni.nearestTargetMagnitude, 5/52);
  assert.ok(input[3] < 0 && alternate[3] > 0);
  assert.ok(alternate.slice(8,11).some(v => v > 0));
});

test('rejects old rules and preserves an existing observer', async () => {
  await assert.rejects(auditAperture({ rules: 114 }, 1), /directional-eye/);
  const w = { rules: 115, tick: 0, state: { spatialGrid: { observeFood: {} } }, fluid: {} };
  await assert.rejects(auditAperture(w, 1, -1), /animal ID/);
  const original = w.state.spatialGrid.observeFood;
  await assert.rejects(auditAperture(w, 1), /dedicated world/);
  assert.equal(w.state.spatialGrid.observeFood, original);
});
