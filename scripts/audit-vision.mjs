// Compare the actual controller sample with legacy optics on the same scene.
// The extra rays never enter learning, motor selection or the pigment update.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createBasin, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../sim-server/public/full-sim/js/classes/SoftBody.js';
import { EyeTargetType, NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { seamSight } from '../sim-server/public/full-sim/js/classes/periodicSenses.mjs';
import { RECEPTOR_RULES } from '../sim-server/public/full-sim/js/classes/receptorGenes.mjs';
import { MIN_RESPONSE, receptorGain } from '../sim-server/public/full-sim/js/classes/photoreceptor.mjs';
import { CIRCULATION_RULES } from '../sim-server/public/full-sim/js/engine/circulation.mjs';
import { binRuns, nearestImage } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { depthBand } from './audit-depth.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const supported = rules => Number.isInteger(rules) && rules >= CIRCULATION_RULES && rules <= CURRENT_RULES;
const counter = () => ({
  inputs: 0, available: 0, legacy: 0, detected: 0, seeds: 0, farther: 0, replaced: 0,
  gained: 0, lost: 0, belowThreshold: 0, depletedBlanks: 0, gainedWithChoice: 0,
  gainedIrradianceSum: 0, gainedResponseSum: 0, gainedPigmentSum: 0, transitions: {},
});
const bands = () => Object.fromEntries(['shelf', 'slope', 'offshore'].map(k => [k, { food: counter(), body: counter() }]));

// The geometric denominator excludes seeds. They compete with loose food
// for the actual channel but are recorded separately in both optical passes.
function nearest(body, eye, food, runs) {
  const { x, y } = eye.pos, grid = body.spatialGrid;
  const { EYE_DETECTION_RADIUS: r, WORLD_WIDTH: w, WORLD_HEIGHT: h, GRID_CELL_SIZE: size } = config;
  const n = binRuns(runs, x - r, y - r, x + r, y + r, w, h, size);
  let best = r * r;
  for (let row = 0; row < n; row += 2) for (let k = runs[row]; k <= runs[row + 1]; k++) {
    const bucket = grid[k];
    if (!bucket?.length) continue;
    const split = grid.pointCounts[k];
    for (let j = food ? split : 0, end = food ? bucket.length : split; j < end; j++) {
      const item = bucket[j], p = food ? item.particleRef : item.pointRef;
      if (food ? p.life <= 0 : item.bodyRef === body || item.bodyRef.isUnstable || p.detached) continue;
      const dx = nearestImage(p.pos.x, x, w) - x, dy = nearestImage(p.pos.y, y, h) - y;
      best = Math.min(best, dx * dx + dy * dy);
    }
  }
  return best < r * r ? Math.sqrt(best) / r : Infinity;
}

// The full periodic search also covers interior observers. It uses the
// engine's optical test, occlusion, ordered retries and seed competition.
export function compareEye(body, eye, fluid, light, runs = []) {
  const food = eye.eyeTargetType === EyeTargetType.PARTICLE;
  const sample = gain => {
    const probe = { pos: eye.pos, senescenceScale: eye.senescenceScale, pigmentReady: 1 };
    if (gain !== undefined) {
      probe.eyeAxisX = eye.eyeAxisX;
      probe.eyeAxisY = eye.eyeAxisY;
    }
    seamSight(body, probe, food, config, fluid, light, gain);
    return probe;
  };
  const kind = p => !p.seesTarget ? 'blank' : !food ? 'cell' : p.eyeSeedCoat >= 0 ? 'seed' : 'loose';
  const old = sample(undefined), from = kind(old), to = kind(eye);
  const distance = nearest(body, eye, food, runs);
  const depleted = !eye.seesTarget && eye.pigmentReady < 1 &&
    !!sample(receptorGain(body.surfaceGenes.sensitivity)).seesTarget;
  return { from, to, available: distance < Infinity, depleted,
    farther: to !== 'seed' && to !== 'blank' && eye.nearestTargetMagnitude > distance + 1e-9,
    replaced: from !== 'blank' && to !== 'blank' &&
      (from !== to || eye.nearestTargetMagnitude !== old.nearestTargetMagnitude) };
}

function count(row, eye, pair, choice) {
  const { from, to } = pair, key = from + '-' + to;
  row.inputs++;
  row.transitions[key] = (row.transitions[key] ?? 0) + 1;
  row.available += pair.available;
  row.legacy += from !== 'blank';
  row.detected += to !== 'blank';
  row.seeds += to === 'seed';
  row.farther += pair.farther;
  row.replaced += pair.replaced;
  row.depletedBlanks += pair.depleted;
  row.lost += from !== 'blank' && to === 'blank';
  if (eye.seesTarget && eye.eyeIrradiance < MIN_RESPONSE) row.belowThreshold++;
  if (from === 'blank' && to !== 'blank') {
    row.gained++;
    row.gainedWithChoice += choice;
    row.gainedIrradianceSum += eye.eyeIrradiance;
    row.gainedResponseSum += eye.eyeTransmission;
    row.gainedPigmentSum += eye.pigmentReady;
  }
}

export async function auditVision(w, ticks, split) {
  assert.ok(supported(w.rules), `Expected rules 110–${CURRENT_RULES}`);
  assert.ok(Number.isSafeInteger(ticks) && ticks > 0, 'Expected positive ticks');
  assert.ok(split === undefined || (Number.isSafeInteger(split) && split > 0 && split < ticks), 'Split must be inside the run');
  const start = w.tick, gpu = !!w.fluid.solver, rows = bands(), runs = [], attached = new Set();
  const periods = split && { split: start + split, early: bands(), late: bands() };
  // Brain.process stores the input vector before the body moves or grows.
  // Observe it here so a brainless eye never counts as controller input.
  function processBrain(node, dt, fluid, nutrients, light) {
    SoftBody.prototype._processBrain.call(this, node, dt, fluid, nutrients, light);
    const nd = this.brain.brainNode?.neuronData, input = nd?.pendingState;
    if (!input) return;
    let band;
    for (let i = 0; i < this.massPoints.length; i++) {
      const eye = this.massPoints[i];
      if (eye.nodeType !== NodeType.EYE) continue;
      if (!band) {
        const { x, y } = this.getAveragePosition();
        band = depthBand(w.state.depthField[fluid.IX(Math.floor(x / fluid.scaleX), Math.floor(y / fluid.scaleY))]);
      }
      const slot = input.length - (this.massPoints.length - i) * ORGAN_INPUTS + 13;
      assert.equal(input[slot], eye.seesTarget ? eye.eyeTransmission : 0);
      const type = eye.eyeTargetType === EyeTargetType.PARTICLE ? 'food' : 'body';
      const pair = compareEye(this, eye, fluid, light, runs), choice = nd.currentFrameActionDetails.length > 0;
      count(rows[band][type], eye, pair, choice);
      if (periods) count((w.tick <= periods.split ? periods.early : periods.late)[band][type], eye, pair, choice);
    }
  }
  try {
    for (let i = 0; i < ticks; i++) {
      for (const b of attached) if (w.living.get(b.id) !== b) {
        delete b._processBrain;
        attached.delete(b);
      }
      for (const b of w.population) if (!attached.has(b)) {
        assert.ok(!Object.hasOwn(b, '_processBrain'), 'Use a dedicated world without other brain observers');
        Object.defineProperty(b, '_processBrain', { value: processBrain, configurable: true });
        attached.add(b);
      }
      await advance(w, gpu);
    }
  } finally {
    for (const b of attached) delete b._processBrain;
  }
  return { seed: w.seed, scale: w.scale, rules: w.rules, backend: gpu ? 'native-gpu' : 'cpu',
    start, tick: w.tick, rows, periods, digest: await digest(w) };
}

async function main() {
  const { values: v } = parseArgs({ options: {
    seed: { type: 'string' }, scale: { type: 'string' }, rules: { type: 'string' }, ticks: { type: 'string' },
    split: { type: 'string' }, 'native-gpu': { type: 'boolean' }, expect: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (v.help) {
    console.log('node scripts/audit-vision.mjs [--rules 111 --seed 1321 --scale 8 --ticks 9600 --split 2400] [--native-gpu] [--expect SHA256]');
    console.log('One input per eye per controller step, grouped by body depth. Available excludes seeds. Detected and legacy include seeds.');
    console.log(`Rules 110–${CURRENT_RULES} supported. Gained and lost compare current vs R110 on identical scenes. Depleted blanks would see at full pigment. Use --rules 110 as a control.`);
    return;
  }
  const seed = Number(v.seed ?? 1321), scale = Number(v.scale ?? 8), rules = Number(v.rules ?? RECEPTOR_RULES);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff || !supported(rules)) throw new Error(`Expected a uint32 seed and rules 110–${CURRENT_RULES}`);
  const gpu = v['native-gpu'] ? await nativeFlowProvider() : false;
  const w = await createBasin({ seed, scale, habitat: 'archipelago', rules, gpu, spawnEyes: true, maxScale: MAX_HEADLESS_SCALE });
  try {
    assert.equal(!!w.fluid.solver, !!gpu);
    const result = await auditVision(w, Number(v.ticks ?? 9600), v.split === undefined ? undefined : Number(v.split));
    if (v.expect) assert.equal(result.digest, v.expect);
    console.log(JSON.stringify(result, null, 2));
  } finally { w.dispose(); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
