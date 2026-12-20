// Record full-world trajectories, retaining the selected bodies in material
// coordinates. Cropping the output has no effect on the simulation.
import { readFile, writeFile } from 'node:fs/promises';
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

async function record(seed, scale, until, list) {
  const world = await createBasin({seed, rules:140, scale, habitat:'archipelago', gpu:await nativeFlowProvider()});
  const records = list.map(([id, tick, origin, title]) => ({seed, scale, id, tick, origin, title, frames: []}));
  const loci = new Map();
  try {
    for (;;) {
      for (const r of records) {
        const age = world.tick-r.tick;
        if (age < 0 || age > 600 || age % 4 || r.ended) continue;
        const body = world.living.get(r.id);
        if (age === 0) {
          if (!body || (body.pollenParentId ?? null) !== (r.id === 1050 ? 203 : null)) throw new Error('Unexpected parentage for #' + r.id);
          r.pollen = body.pollenParentId;
          const parent = world.living.get(body.parentBodyId);
          if (r.id === r.origin) {
            const {copies} = body.planChange.buds;
            const cells = body.blueprintPoints.slice(-copies);
            if (cells.some(p => !p.frameBud || !p.policyLocus)) throw new Error('No new locus');
            const labels = new Map(cells.map(p => [p.policyLocus, 1]));
            if (r.id === 1050) for (const k of loci.get(732).keys()) labels.set(k, 2);
            loci.set(r.id, labels);
          }
          const keys = loci.get(r.origin);
          r.parent = plan(parent, keys);
          r.child = plan(body, keys);
          r.change = body.planChange;
          if (r.child.points.filter(p => p[4]).length !== keys.size) throw new Error('Missing daughter');
          console.log(world.tick, parent.id, r.id, r.change);
        }
        if (body) capture(r, body, loci.get(r.origin));
        else r.ended = world.tick;
      }
      if (world.tick === until) break;
      await advance(world, true);
    }
    for (const r of records) delete r.last;
    return { records, hash: await digest(world) };
  } finally {
    world.dispose();
  }
}

const main = await record(1321, 4, 12000, jobs);
console.log('1321, tick 12000', main.hash);
const other = await record(9461, 8, 6000, otherJobs);
console.log('9461, tick 6000', other.hash);
const data = {
  records: [...main.records, ...other.records],
  names: nodeNames, colors: nodeNames.map((_, i) => tissueColor(i)),
  hashes: [main.hash, other.hash],
};
const file = process.argv[2] || 'docs/arm-divisions.html';
if (file.endsWith('.json')) await writeFile(file, JSON.stringify(data));
else {
  const template = await readFile(new URL('arm-divisions.html', import.meta.url), 'utf8');
  await writeFile(file, template.replace('/*RECORDING*/', JSON.stringify(data)));
}
