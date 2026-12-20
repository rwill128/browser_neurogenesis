// Read one or more saves without advancing, or follow every birth in a
// fresh Archipelago to distinguish a lineage gain from surviving carriers.
// Measure both addressed limbs and the unlabelled, currently living mesh.
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { advance, digest } from './replay-world.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { matchedRows } from '../sim-server/public/full-sim/js/engine/embryonicStroke.mjs';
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
  const rays = body.blueprintPoints.filter(p => p.frameRay);
  return {
    age: body.absoluteAgeTicks,
    twoArmsAtBirth: (matchedRows(body.blueprintPoints, body.blueprintSprings).get(2)?.length ?? 0) >= 2,
    n: live.length, span: span / meanDiameter, tips: tips.length,
    linked: (inspectArms(body)?.linked ?? 0) >= 2,
    divided: !!body.planChange?.buds, loci: buds.length,
    expressed: buds.filter(p => origins.has(p.policyLocus)).length,
    rayChange: body.planChange?.ray, rayCells: rays.length,
    liveRayCells: rays.filter(p => origins.has(p.policyLocus)).length,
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
    newRay: count(b => b.rayChange), extraRayCarriers: count(b => b.rayCells),
    livingRayCarriers: count(b => b.liveRayCells), extraRayCells: sum('rayCells'), liveRayCells: sum('liveRayCells'),
  };
}

function census(w) {
  const rows = w.population.map(measure);
  return {
    seed: w.seed, rules: w.rules, tick: w.tick, births: w.births, total: stats(rows),
    ageGroups: [0, 3000, 5000].map((min, i, ages) => {
      const group = rows.filter(r => r.age >= min && r.age < (ages[i + 1] ?? Infinity) && r.twoArmsAtBirth);
      return { min, eligible: group.length, linked: group.filter(r => r.linked).length };
    }),
    carriers: stats(rows.filter(r => r.loci)), extraRays: stats(rows.filter(r => r.rayCells)),
  };
}

async function follow(w, ticks, native) {
  const admissions = { observed: 0, rowsDivided: 0, armsDivided: 0, from: {}, withAddedArmCells: 0 };
  let prior = w.births;
  while (w.tick < ticks) {
    await advance(w, native);
    if (prior === w.births) continue;
    for (const b of w.population) {
      if (b.observation.tick !== w.tick) continue;
      admissions.observed++;
      if (b.planChange?.buds) admissions.rowsDivided++;
      if (b.blueprintPoints.some(p => p.frameRay)) admissions.withAddedArmCells++;
      const ray = b.planChange?.ray;
      if (!ray) continue;
      admissions.armsDivided++;
      admissions.from[ray.from] = (admissions.from[ray.from] ?? 0) + 1;
    }
    prior = w.births;
  }
  if (admissions.observed !== w.births) throw new Error('Incomplete birth census at tick ' + w.tick);
  return { ...census(w), admissions, hash: await digest(w) };
}

const args = process.argv.slice(2);
const files = args.filter(f => f !== '--native-gpu');
if (!files.length) throw new Error('Supply checkpoints or --run RULES SEED SCALE TICKS');
const gpu = args.includes('--native-gpu') ? await nativeFlowProvider() : undefined;
if (files[0] === '--run') {
  const [rules, seed, scale, ticks] = files.slice(1).map(Number);
  if (files.length !== 5 || ![rules, seed, scale, ticks].every(Number.isSafeInteger) || ticks < 1)
    throw new Error('Expected --run RULES SEED SCALE TICKS');
  const w = await createBasin({ rules, seed, scale, habitat: 'archipelago', gpu });
  try {
    console.log(JSON.stringify(await follow(w, ticks, !!gpu)));
  } finally {
    w.dispose();
  }
} else for (const file of files) {
  const w = await readWorld(file, undefined, {gpu});
  try {
    console.log(JSON.stringify(census(w)));
  } finally {
    w.dispose();
  }
}
