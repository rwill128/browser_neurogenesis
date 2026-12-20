// Read one or more saves, without advancing or rewarding any shape.
// Measure both addressed limbs and the unlabelled, currently living mesh.
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { inspectArms } from '../sim-server/public/observatory/frameArms.mjs';

function measure(body) {
  const live = body.massPoints;
  const contacts = new Map(live.map(p => [p, []]));
  for (const { p1, p2 } of body.springs) {
    contacts.get(p1).push(p2);
    contacts.get(p2).push(p1);
  }
  // A tip with just one spring and a neighbour with exactly two.
  // No genome labels needed. A triangulated fin won't count as a free tip.
  const tips = live.filter(p => {
    const links = contacts.get(p);
    return links.length === 1 && contacts.get(links[0]).length === 2;
  });
  let span = 0;
  for (const p of live) for (const q of live) {
    span = Math.max(span, Math.hypot(p.pos.x-q.pos.x, p.pos.y-q.pos.y) + p.radius + q.radius);
  }
  const meanDiameter = 2 * live.reduce((s,p) => s + p.radius, 0) / live.length;
  const origins = new Set(live.filter(p => !p.detached).map(p => p.policyOrigin));
  const buds = body.blueprintPoints.filter(p => p.frameBud);
  return {
    n: live.length, span: span / meanDiameter, tips: tips.length,
    linked: (inspectArms(body)?.linked ?? 0) >= 2,
    divided: !!body.planChange?.buds, loci: buds.length,
    expressed: buds.filter(p => origins.has(p.policyLocus)).length,
  };
}

function stats(rows) {
  const count = f => rows.filter(f).length;
  const sum = k => rows.reduce((n,b) => n+b[k], 0);
  const median = k => {
    const v = rows.map(b => b[k]).sort((a,b) => a-b);
    return v.length ? +((v[(v.length-1)>>1]+v[v.length>>1])/2).toFixed(2) : null;
  };
  return {
    n: rows.length, linked: count(b => b.linked), twoFreeTips: count(b => b.tips >= 2),
    medianCells: median('n'), medianSpan: median('span'),
    divided: count(b => b.divided), inheritedOrNew: count(b => b.loci),
    expressing: count(b => b.expressed), positions: sum('loci'), livingPositions: sum('expressed'),
  };
}

const files = process.argv.slice(2);
if (!files.length) throw new Error('Supply at least one .ngz checkpoint');
const gpu = files.includes('--native-gpu') ? await nativeFlowProvider() : undefined;
for (const file of files.filter(f => f !== '--native-gpu')) {
  const w = await readWorld(file, undefined, {gpu});
  try {
    const rows = w.population.map(measure);
    console.log(JSON.stringify({
      seed: w.seed, rules: w.rules, tick: w.tick, births: w.births, total: stats(rows),
      carriers: stats(rows.filter(r => r.loci)),
    }));
  } finally {
    w.dispose();
  }
}
