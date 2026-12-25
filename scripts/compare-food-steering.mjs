// Short CPU comparison of whole populations. Changing every animal's
// steering can also change currents and competition. For a single animal
// and one specific grain use food-course.mjs on a saved world instead.
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';

const waterCost = b => b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes;
const footCost = b => b.energyCostFromFootNodes ?? 0;

async function run(seed, rules, on) {
  const w = await createBasin({seed, rules, controller:'adaptive', habitat:'tidelands', scale:4, gpu:false});
  const rows = new Map();
  w.state.spatialGrid.observeFood = {
    sight(){}, tissue(){},
    course(b,m,p,v) {
      if (!on) v.off = true;
      if (w.tick >= 60 || rows.has(b) || b.motionGene.foodApproach <= .5) return;
      const dx = wrapDelta(p.pos.x-m.pos.x, w.width);
      const dy = wrapDelta(p.pos.y-m.pos.y, w.height);
      rows.set(b, {p, key:p.walkKey, age:p.walkAge, far:Math.hypot(dx,dy)>=24,
        caught:false, firstFood:0, intake:0, water:waterCost(b), feet:footCost(b)});
    },
    bite(b,m,p,value) {
      const r = rows.get(b);
      if (!r || !(value > 0)) return;
      r.intake += value;
      if (r.p===p && r.key===p.walkKey && r.age<=p.walkAge) {
        r.caught = true;
        r.firstFood += value;
      }
    },
  };
  try {
    for (let i=0; i<360; i++) w.step();
    const result={seed,rules,on,animals:rows.size, caught:0, far:0, farCaught:0, firstFood:0, intake:0,
      waterMotors:0, footMotors:0};
    for (const [b,r] of rows) {
      result.caught += +r.caught;
      result.far += +r.far;
      result.farCaught += +(r.far && r.caught);
      result.firstFood += r.firstFood;
      result.intake += r.intake;
      result.waterMotors += waterCost(b) - r.water;
      result.footMotors += footCost(b) - r.feet;
    }
    return result;
  } finally {
    w.dispose();
  }
}

const [version='207', ...inputs] = process.argv.slice(2);
const seeds = inputs.length ? inputs.map(Number) : [17,1321,502223776,1322,4093,6101];
if (!Number.isSafeInteger(+version) || +version < 207 || !seeds.every(s=>Number.isSafeInteger(s)&&s>=0&&s<=0xffffffff))
  throw Error('Usage: node scripts/compare-food-steering.mjs RULES [SEED ...]');
for (const seed of seeds) for (const on of [false,true])
  console.log(JSON.stringify(await run(seed,+version,on)));
