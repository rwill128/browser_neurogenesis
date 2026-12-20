// Record full-world trajectories, retaining the selected bodies in material
// coordinates. Cropping the output has no effect on the simulation.
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { tissueColor, nodeNames } from '../sim-server/public/observatory/tissues.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const round = v => Math.round(v * 1000) / 1000;
const jobs = [
  [189, 1228, 189, 'Five longer arms'],
  [227, 2561, 189, 'The next generation'],
  [855, 10751, 189, 'Six generations later'],
  [186, 1041, 186, 'A mirrored fork'],
  [241, 2915, 241, 'Five forks'],
  [290, 3807, 290, 'A missing link'],
];
const otherJobs = [
  [732, 1129, 732, 'Four forks'],
  [1050, 5651, 1050, 'Four more forks'],
];

const rays = [
  [268, 3555, 268, 'Three arms become four'],
  [371, 5112, 268, 'A shorter first joint'],
  [976, 11526, 976, 'A fifth arm through pollen'],
  [441, 6038, 268, 'A lifetime of tissue loss', 5962, 12],
  [687, 8653, 268, 'Four arms in the next generation', 3347, 8],
  [221, 2456, 221, 'Five arms become six'],
  [277, 3678, 221, 'Six arms inherited'],
  [528, 7086, 528, 'A fourth arm in generation five', 4914, 12],
];

function plan(body, keys) {
  return {
    id: body.id, generation: body.generation,
    points: body.blueprintPoints.map(p => [round(p.relX), round(p.relY), round(p.radius), p.nodeType, keys.get(p.policyLocus) || 0]),
    edges: body.blueprintSprings.map(s => [s.p1Index, s.p2Index]),
  };
}

function capture(r, body, keys) {
  const live = body.massPoints;
  const points = live.map(p => [round(p.radius), p.nodeType, keys.get(p.policyOrigin) || 0]);
  const edges = body.springs.map(s => [live.indexOf(s.p1), live.indexOf(s.p2)]);
  // Keep actual cell indices and links even after growth or tissue loss.
  const mesh = {points, edges};
  const frame = {xy: live.flatMap(p => [round(p.pos.x-live[0].pos.x), round(p.pos.y-live[0].pos.y)])};
  if (JSON.stringify(mesh) !== JSON.stringify(r.last)) frame.mesh = r.last = mesh;
  r.frames.push(frame);
}

async function record(seed, scale, until, list, rules = 140) {
  const world = await createBasin({seed, rules, scale, habitat:'archipelago', gpu:await nativeFlowProvider()});
  const records = list.map(([id, tick, origin, title, duration = 600, step = 4]) =>
    ({seed, scale, rules, id, tick, origin, title, duration, step, frames: []}));
  const plans = new Map();
  const loci = new Map();
  try {
    for (;;) {
      for (const r of records) {
        const age = world.tick-r.tick;
        if (age < 0 || age > r.duration || r.ended) continue;
        const body = world.living.get(r.id);
        if (age === 0) {
          if (!body || (body.pollenParentId ?? null) !== ({1050: 203, 976: 371}[r.id] ?? null)) throw new Error('Unexpected parentage for #' + r.id);
          r.pollen = body.pollenParentId;
          const source = body.alleleSource?.frame ?? body.parentBodyId;
          const parent = world.living.get(source) ?? plans.get(source);
          if (!parent) throw new Error('Missing body plan of #' + source);
          plans.set(r.id, {id:r.id, generation:body.generation, blueprintPoints:body.blueprintPoints,
            blueprintSprings:body.blueprintSprings});
          if (r.id === r.origin) {
            const copies = body.planChange.buds?.copies ?? body.planChange.ray.cells;
            const cells = body.blueprintPoints.slice(-copies);
            if (cells.some(p => !(rules === 141 ? p.frameRay : p.frameBud) || !p.policyLocus)) throw new Error('No new locus');
            const labels = new Map(cells.map(p => [p.policyLocus, 1]));
            r.prior = {1050: 732, 976: 268}[r.id];
            if (r.prior) for (const k of loci.get(r.prior).keys()) labels.set(k, 2);
            loci.set(r.id, labels);
          }
          const keys = loci.get(r.origin);
          r.parent = plan(parent, keys);
          r.child = plan(body, keys);
          r.change = body.planChange;
          if (r.id === 687) {
            assert.deepEqual(r.parent.points, r.child.points);
            assert.deepEqual(r.parent.edges, r.child.edges);
            r.paired = { frames: [] };
          }
          if (r.child.points.filter(p => p[4]).length !== keys.size) throw new Error('Missing daughter');
          console.log(world.tick, parent.id, r.id, r.change);
        }
        if (!body) r.ended = world.tick;
        else if (age % r.step === 0) {
          capture(r, body, loci.get(r.origin));
          if (r.paired) capture(r.paired, world.living.get(r.parent.id), loci.get(r.origin));
        }
      }
      if (world.tick === until) break;
      await advance(world, true);
    }
    for (const r of records) {
      delete r.last;
      if (r.paired) delete r.paired.last;
    }
    return { records, hash: await digest(world) };
  } finally {
    world.dispose();
  }
}

const file = process.argv[2] || 'docs/arm-divisions.html';
const main = await record(1321, 4, 12000, jobs);
const other = await record(9461, 8, 6000, otherJobs);
const radial = await record(1321, 4, 12000, rays, 141);
const data = {
  records: [...radial.records, ...main.records, ...other.records],
  names: nodeNames, colors: nodeNames.map((_, i) => tissueColor(i)),
  hashes: [radial.hash, main.hash, other.hash],
};
console.log('Final states for 1321 (141), 1321 (140), 9461 (140)', data.hashes);
if (file.endsWith('.json')) await writeFile(file, JSON.stringify(data));
else {
  const template = await readFile(new URL('arm-divisions.html', import.meta.url), 'utf8');
  await writeFile(file, template.replace('/*RECORDING*/', JSON.stringify(data)));
}
