// A matched control for the inherited locomotor response. The body retains
// its other sensory inputs, including the separate depth input to its brain.
// Run in a private process with full CPU physics and the complete terrain.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { SoftBody } from '../sim-server/public/full-sim/js/classes/SoftBody.js';
import { motorDepth, motionPhenotype } from '../sim-server/public/full-sim/js/classes/geneticMotion.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { digest } from './replay-world.mjs';

const {values:v} = parseArgs({options:{
  seed:{type:'string',default:'1323'}, ticks:{type:'string',default:'600'},
  id:{type:'string'}, record:{type:'boolean',default:false},
}});
const seed = Number(v.seed), ticks = Number(v.ticks), id = v.id === undefined ? null : Number(v.id);
assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff);
assert.ok(Number.isSafeInteger(ticks) && ticks > 0);
assert.ok(id === null ? !v.record : v.id.trim() && Number.isSafeInteger(id) && id >= 0);
const settings = {seed, rules:196, habitat:'tidelands', controller:'adaptive', scale:4, gpu:false};

function capture(b, r, w) {
  const c = b.getAveragePosition();
  r.dx += wrapDelta(c.x-r.x, w.width);
  r.dy += wrapDelta(c.y-r.y, w.height);
  r.x = c.x;
  r.y = c.y;
  r.displacement = Math.hypot(r.dx,r.dy);
  r.depth = motorDepth(w.fluid, {pos:c});
  r.reserve = b.creatureEnergy;
  r.thrust = b.energyCostFromJetNodes + b.energyCostFromSwimmerNodes;
  r.muscle = (b.energyCostFromMuscleTension ?? 0) + (b.energyCostFromMuscleWork ?? 0);
  r.light = b.energyGainedFromPhotosynthesis;
  r.food = b.energyGainedFromEating;
  r.prey = b.energyGainedFromPredation;
  if (v.record && (w.tick%3 === 0 || w.tick === ticks)) {
    const round = x => Math.round(x*100)/100;
    const cells = b.massPoints.map(p => [round(p.pos.x-c.x),round(p.pos.y-c.y),round(p.radius),
      p.nodeType,round(p.currentExertionLevel || 0)]);
    const links = b.springs.map(s => [b.massPoints.indexOf(s.p1),b.massPoints.indexOf(s.p2)]);
    r.frames.push({tick:w.tick,dx:round(r.dx),dy:round(r.dy),depth:r.depth,
      reserve:round(r.reserve),motion:round(r.thrust+r.muscle),light:round(r.light),cells,links});
  }
}

async function run(silenced) {
  const w = await createBasin(settings);
  const prepare = SoftBody.prototype._prepareMotion;
  try {
    const opening = await digest(w), rows = [], subjects = new Map();
    for (const b of w.population) {
      if (id === null ? !(b.numSwimmerNodes || b.numJetNodes) : b.id !== id) continue;
      const c = b.getAveragePosition();
      const r = {id:b.id, gain:motionPhenotype(b.motionGene).depthDrive, start:{x:c.x,y:c.y},
        x:c.x, y:c.y, dx:0, dy:0, death:null, ...(v.record && {frames:[]})};
      capture(b,r,w);
      r.start.depth = r.depth;
      r.start.reserve = r.reserve;
      subjects.set(b,r);
      rows.push(r);
    }
    assert.ok(rows.length, 'No matching founder');
    // Restrict the intervention to command evaluation. Never change what
    // pollen carries, what a child inherits or what the depth map says.
    let calls = 0;
    if (silenced) SoftBody.prototype._prepareMotion = function(...args) {
      if (id !== null && this.id !== id) return prepare.apply(this,args);
      const gene = this.motionGene, saved = gene.depthDrive;
      gene.depthDrive = .5;
      calls++;
      try { return prepare.apply(this,args); }
      finally { gene.depthDrive = saved; }
    };
    for (let i=0; i<ticks; i++) {
      w.step();
      for (const [b,r] of subjects) {
        if (w.living.get(b.id)!==b) {
          r.death = w.tick;
          subjects.delete(b);
        } else capture(b,r,w);
      }
    }
    if (silenced) assert.ok(calls);
    return {opening,births:w.births,deaths:w.deaths,rows};
  } finally {
    SoftBody.prototype._prepareMotion = prepare;
    w.dispose();
  }
}

const live = await run(false), control = await run(true);
assert.equal(live.opening, control.opening);
console.log(JSON.stringify({settings,id,ticks,live,control}));
