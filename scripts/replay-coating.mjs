// Turn the material around one living cell, leaving the body and tooth alone.
// Compare one actual solver contact, including its normal and friction work.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { RING_RULES, ARC_RULES, SECTORS, SECTOR_ANGLE, arcMean } from '../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { FangPass } from '../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { TRACE_LABEL } from '../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { layerWork } from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { captureRngSnapshot } from '../sim-server/public/full-sim/js/engine/rngState.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';

const pose = body => body.massPoints.map(p =>
  [p.pos.x, p.pos.y, p.prevPos.x, p.prevPos.y, p.radius, p.mass]);

const distance = (a, b) => Math.abs(a - b - SECTORS * Math.round((a - b) / SECTORS));
function checkPatch(prior, patch, bearing) {
  const { start, count } = patch;
  if (prior.arcs) {
    // start is a boundary in material coordinates. The reference angle
    // goes through the middle of display bin zero, not its leading edge.
    const center = .5 + (patch.angle - bearing) / SECTOR_ANGLE;
    assert.ok(distance(start + count/2, center) < 2e-12, 'Unexpected contact arc');
    assert.equal(arcMean(prior.arcs, start, count), patch.before);
    assert.equal(arcMean(prior.arcs, start + SECTORS/2, count), patch.opposite);
  } else {
    const first = Math.round((patch.angle - bearing) / SECTOR_ANGLE - (count - 1) / 2);
    assert.equal(distance(start, first), 0, 'Unexpected contact section');
    let sum = 0;
    for (let i = 0; i < count; i++) sum += prior.thickness[(start + i) % SECTORS];
    assert.equal(sum / count, patch.before);
  }
}

async function measure(w, { attacker, fang, prey, target, at, gpu, sweep }, steps) {
  const a = w.living.get(attacker), b = w.living.get(prey);
  const tip = a?.massPoints[fang - 1], cell = b?.massPoints[target - 1];
  assert.ok(tip && cell?.ring, 'Choose a living fang and a cell with a nonuniform coating before this tick');
  const grid = w.state.spatialGrid;
  assert.ok(!('observeLoad' in grid) && !('observeStrike' in grid) && !('observeFood' in grid));
  const decisions = [];
  function decision(brain, input) {
    const body = brain.softBody;
    if (body !== a && body !== b) return;
    const nd = brain.brainNode.neuronData;
    const sample = { id: body.id, inputs: input.slice() };
    if (body === b) {
      const i = nd.policyLayout.inputs.indexOf(`organ/${cell.policyOrigin}/${cell.nodeType}/${TRACE_LABEL}`);
      if (i >= 0) sample.targetTrace = input[i];
    }
    decisions.push(sample);
    return () => { sample.draws = structuredClone(nd.currentFrameActionDetails); };
  }
  let hit, potential, frame, prior, orientation;
  function strike(body, victim, f, p, paid, before, after, bare) {
    if (body === a && victim === b && f === tip && p === cell) potential = bare;
  }
  function observe(body, victim, f, p, tooth, load, before, after, paid) {
    if (p !== cell || hit) return;
    assert.ok(body === a && victim === b && f === tip, 'A different fang reached this cell first');
    assert.ok(w.tick === at && a.massPoints[fang - 1] === f && b.massPoints[target - 1] === p,
      'The contact changed tick or cell index');
    assert.ok(load?.patch && potential > 0, 'Expected a closing contact with room to feed');
    const { patch, ...reaction } = load;
    // The turn fit mutates this frame in place. Keep its angle even if
    // the strike leaves a uniform cell and the solver discards the ring.
    const impactOrientation = frame.angle;
    checkPatch(prior, patch, impactOrientation);
    const hardness = victim.surfaceGenes.hardness;
    hit = {
      decisions, prior,
      poses: [pose(a), pose(b)],
      contact: {
        fangLocus: f.policyOrigin, targetLocus: p.policyOrigin, hardness,
        fangCenter: [f.pos.x, f.pos.y], targetCenter: [p.pos.x, p.pos.y],
        location: [p.pos.x - load.nx * p.radius, p.pos.y - load.ny * p.radius],
        bearing: patch.angle, count: patch.count, mean: patch.meanBefore,
        bareGain: potential, ...reaction,
      },
      result: { orientation, impactOrientation, start: patch.start, contacted: before, opposite: patch.opposite,
        ...(sweep && { angleAfter:cell.ring?.angle,
          thicknessAfter:cell.ring?.thickness.slice() ?? Array(SECTORS).fill(patch.meanAfter),
          ...(prior.arcs && { arcsAfter:cell.ring?.arcs.slice() ?? [SECTORS,patch.meanAfter] }) }),
        cost: before * layerWork(load.width, hardness, load.sharpness), gain: paid, remaining: after, meanAfter: patch.meanAfter },
    };
  }
  Object.defineProperties(grid, {
    observeFood: { configurable: true, value: { decision, sight() {}, bite() {} } },
    observeStrike: { configurable: true, value: strike },
    observeLoad: { configurable: true, value: observe },
  });
  // A polarized chemical receptor already reads this coating during the
  // decision. Intervene only after sensing, actuation, repairs and impacts.
  // The synchronous pass still rotates the joint and orders real strikes.
  const finish = FangPass.prototype.finish;
  let pending;
  try {
    FangPass.prototype.finish = function(population, config, g) {
      if (g === grid) {
        assert.ok(!frame && cell.ring, 'The nonuniform coating did not reach the contact pass');
        frame = cell.ring;
        prior = { thickness: frame.thickness.slice() };
        if (w.rules >= ARC_RULES) prior.arcs = frame.arcs.slice();
        const next = frame.angle + steps * SECTOR_ANGLE;
        if (steps) frame.angle = next > Math.PI ? next - 2 * Math.PI : next;
        orientation = frame.angle;
      }
      return finish.apply(this, arguments);
    };
    try { pending = advance(w, gpu); }
    finally { FangPass.prototype.finish = finish; }
    await pending;
  } finally { delete grid.observeFood; delete grid.observeStrike; delete grid.observeLoad; }
  assert.ok(hit, 'No matching strike on the requested tick');
  hit.result.end = await digest(w);
  hit.cursor = captureRngSnapshot(w.checkpoint.rng);
  return hit;
}

export async function replayCoating(options) {
  const { source, attacker, prey, fang, target, at, gpu = false } = options;
  assert.ok([attacker, prey, fang, target, at].every(Number.isSafeInteger) &&
    attacker >= 0 && prey >= 0 && attacker !== prey && fang >= 1 && target >= 1 && at > 0,
    'Use distinct body IDs, one-based cell numbers and a positive contact tick');
  const settings = { gpu, maxScale: MAX_HEADLESS_SCALE };
  const w = await readWorld(source, undefined, settings);
  const blocks = [], report = { seed: w.seed, habitat: w.habitat, scale: w.scale, rules: w.rules,
    start: w.tick, at, attacker, fang, prey, target };
  try {
    assert.ok(w.rules >= RING_RULES, 'The checkpoint predates directional coating');
    assert.equal(!!w.fluid.solver, !!gpu, 'Match --native-gpu to the save');
    assert.ok(w.tick < at, 'Start from a checkpoint before the contact');
    while (w.tick < at - 1) await advance(w, gpu);
    report.initial = await digest(w, blocks);
    await advance(w, gpu);
    report.reference = await digest(w);
  } finally { w.dispose(); }

  async function fork(rotate) {
    const copy = await loadFrames(ReadableStream.from(blocks), undefined, settings);
    try {
      assert.equal(await digest(copy), report.initial, 'Different pre-contact checkpoint');
      return await measure(copy, options, rotate);
    } finally { copy.dispose(); }
  }
  const normal = await fork(0);
  assert.equal(normal.result.end, report.reference, 'The observed tick diverged from the untouched world');
  const original = normal.result;
  report.decisions = normal.decisions.map(({ inputs, draws, ...sample }) =>
    ({ ...sample, inputs: inputs.length, draws: draws.length }));
  if (normal.prior.arcs) report.priorArcs = normal.prior.arcs;
  async function turn(steps) {
    const turned = await fork(steps);
    assert.deepEqual(turned.decisions, normal.decisions, 'Changed sensory readings or motor draws');
    assert.deepEqual(turned.prior, normal.prior, 'Changed pre-contact coating');
    assert.deepEqual(turned.poses, normal.poses, 'Changed physical pose or mass');
    assert.deepEqual(turned.contact, normal.contact, 'Changed contact geometry, loading, material mean or bare payout');
    assert.deepEqual(turned.cursor, normal.cursor, 'Changed random draws');
    assert.ok(distance((turned.result.impactOrientation - original.impactOrientation) / SECTOR_ANGLE, steps) < 1e-12,
      'Unexpected rotation at impact');
    assert.ok(distance(turned.result.start, original.start - steps) < 2e-12, 'Did not reach the intended patch');
    return turned.result;
  }
  const rotated = await turn(SECTORS/2);
  // Fractional edges are snapped on a 2^-40 bin lattice. Opposite
  // rotations can land one lattice unit apart at a numerical tie.
  const tolerance = normal.prior.arcs ? 4e-12 / normal.contact.count : 0;
  assert.ok(Math.abs(original.contacted - rotated.opposite) <= tolerance);
  assert.ok(Math.abs(rotated.contacted - original.opposite) <= tolerance);
  if (options.sweep) {
    // Each angle is a fresh fork. Recover the true prior directly, since
    // two fractional footprints can both intersect the same display bin.
    const rows = [original];
    for (let i=1;i<SECTORS;i++) rows.push(i===SECTORS/2 ? rotated : await turn(i));
    report.sweep = {prior: normal.prior.thickness, rows,
      ...(normal.prior.arcs && { priorArcs: normal.prior.arcs })};
  }
  return { ...report, contact: normal.contact, original, rotated, gainDifference: original.gain - rotated.gain };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const numbers = ['at', 'attacker', 'fang', 'prey', 'target'];
  const { values: v } = parseArgs({ options: {
    ...Object.fromEntries(['resume', ...numbers].map(key => [key, { type: 'string' }])),
    'native-gpu': { type: 'boolean' }, sweep: {type:'boolean'}, help: { type: 'boolean' },
  } });
  if (v.help || !v.resume || !numbers.every(k => /^\d+$/.test(v[k]))) {
    console.error('node scripts/replay-coating.mjs --resume WORLD.ngz --at TICK --attacker ID --fang CELL --prey ID --target CELL [--native-gpu] [--sweep]');
    console.error('Cells are one-based. This must be the first contact on the wounded cell during that tick.');
    console.error('Orientation is sector zero in radians before joint rotation, after decisions. impactOrientation includes that rotation.');
    console.error('Gain is gross intake at this contact alone. For R133+, start/count are fractional bins and priorArcs holds [end, thickness, ...].');
    if (!v.help) process.exitCode = 1;
  } else {
    const trial = Object.fromEntries(numbers.map(k => [k, Number(v[k])]));
    console.log(JSON.stringify(await replayCoating({ source: v.resume, ...trial, sweep:v.sweep,
      gpu: v['native-gpu'] ? await nativeFlowProvider() : false })));
  }
}
