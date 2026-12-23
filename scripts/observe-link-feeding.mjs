// Counts paid contacts in unmodified Tidelands worlds. No particle placement,
// forced births or edits to a genome. One private Chrome process per seed.
import { startChrome } from './webgpu-world.mjs';
import { MOUTH_LINK_RULES } from '../sim-server/public/full-sim/js/engine/linkTissue.mjs';

async function observe(w, ticks) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  if (!(await enableParallelFlow(w)) || !(await enableParallelDrift(w,2))) throw Error('Expected three workers');

  const start = new Set();
  for (const b of w.population) {
    for (const s of b.blueprintSprings) start.add(s.mouth);
    for (const s of b.springs) start.add(s.mouth);
  }
  // A changed strength signals new expression. A rearrangement of existing
  // tissue can change the body without changing this number.
  const novel = s => s.mouth > 0 && !start.has(s.mouth);
  function census() {
    const r = { tick:w.tick, living:w.population.length, links:0, mouth:0, armor:0,
      photo:0, barb:0, mixed:0, bare:0, newStrength:0 };
    for (const b of w.population) {
      if (!Number.isFinite(b.creatureEnergy) || b.massPoints.some(p=>!Number.isFinite(p.pos.x+p.pos.y)))
        throw Error('Invalid body at tick ' + w.tick);
      for (const s of b.springs) {
        r.links++;
        let roles = 0;
        for (const k of ['mouth','armor','photo','barb']) if (s[k] > 0) {
          r[k]++;
          roles++;
        }
        if (roles > 1) r.mixed++;
        if (!roles) r.bare++;
        if (novel(s)) r.newStrength++;
      }
    }
    return r;
  }
  const initial = census();
  const grid = w.state.spatialGrid, particles = new WeakSet(), eaters = new Set();
  const young = new Set(), withoutCell = new Set(), newStrength = new Set();
  const events = { particles:0, payments:0, intake:0, barbContacts:0, drained:0, venom:0, blocked:0, coatWorn:0 };
  grid.observeLinkMeal = (b,s,p,amount) => {
    if (!particles.has(p)) { particles.add(p); events.particles++; }
    eaters.add(b.id);
    if (!b.numEaterNodes) withoutCell.add(b.id);
    if (b.generation > 0) {
      young.add(b.id);
      if (novel(s)) {
        newStrength.add(b.id);
        events.firstNew ??= { id:b.id, generation:b.generation, tick:grid.surfaceTick, strength:s.mouth };
      }
    }
    events.payments++;
    events.intake += amount;
  };
  grid.observeBarb = (b,s,v,p,load,lost,dose,blocked) => {
    events.barbContacts++;
    if (lost > 0) events.drained++;
    if (dose > 0) events.venom++;
    if (blocked > 0) events.blocked++;
  };
  grid.observeLinkStrike = (b,p,v,s,tooth,load,before) => {
    if (before > s.coat) events.coatWorn++;
  };
  for (let i=0; i<ticks; i++) {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver?.worker || w.state.drift?.stats?.workers !== 2)
      throw Error('Worker lost at tick ' + w.tick);
  }
  return { seed:w.seed, scale:w.scale, rules:w.rules, initial, final:census(), ...events,
    eaters:eaters.size, withoutMouthCell:withoutCell.size, descendants:young.size,
    descendantsUsingNewStrength:newStrength.size };
}

const [ticks=4800, scale=4, ...seeds] = process.argv.slice(2).map(Number);
if (![ticks, scale, ...seeds].every(Number.isSafeInteger) || ticks < 1 || scale < 1 ||
    seeds.some(seed => seed < 0 || seed > 0xffffffff))
  throw Error('Usage: node scripts/observe-link-feeding.mjs [ticks [scale [seed ...]]]');
for (const seed of seeds.length ? seeds : [1321,1322,1323]) {
  const world = await startChrome({seed, scale, habitat:'tidelands', controller:'adaptive', rules:MOUTH_LINK_RULES},
    {intervene:observe});
  try {
    console.log(JSON.stringify(await world.intervene(ticks)));
  } finally {
    await world.dispose();
  }
}
