import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { traceFamily, plumeTrial } from '../../sim-server/public/observatory/plumeTrial.mjs';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { digest } from '../../scripts/replay-world.mjs';
import config from '../../sim-server/public/full-sim/js/config.js';

test('pollen and direct descent count once through either parent', () => {
  const rows = [{id:0},{id:1},{id:2,p:0},{id:3,p:1,d:0},{id:4,p:3,d:2},{id:5,p:1}];
  assert.deepEqual([...traceFamily(rows,0)], [0,2,3,4]);
  assert.throws(()=>traceFamily(rows,7),/Missing ancestor/);
});

test('a normal plume trial preserves complete world state and removes instrumentation', async t => {
  const w = await createBasin({gpu:false,seed:1321,controller:'adaptive',scale:1});
  t.after(()=>w.dispose());
  const apply = SoftBody.prototype._performPhysicalUpdates, add = w.fluid.addDensity;
  const trial = plumeTrial(w,{mode:'normal',ids:[0]});
  try {
    for(let n=0;n<15;n++) { w.step(); trial.observe(); }
    const a = trial.frame();
    assert.equal(a.focal+a.other,w.population.length);
    assert.equal(a.kin.ticks,15);
    assert.equal(a.kin.ticks+a.others.ticks,15*44);
  } finally { trial.close(); }
  assert.equal(SoftBody.prototype._performPhysicalUpdates,apply);
  assert.equal(w.fluid.addDensity,add);
  const end = await digest(w);
  const reference=await createBasin({gpu:false,seed:1321,controller:'adaptive',scale:1});
  t.after(()=>reference.dispose());
  for(let n=0;n<15;n++) reference.step();
  assert.equal(await digest(reference),end);
});

test('only selected emitters change, and only the free arm removes their work cost', async () => {
  const runs = {};
  const ordinary = config.EMITTER_NODE_ENERGY_COST, budget = SoftBody.prototype._updateEnergyBudget;
  for(const mode of ['normal','blocked','free','blue']) {
    const w=await createBasin({gpu:false,controller:'adaptive',seed:1321,scale:1});
    const emitters=w.population.filter(b=>b.numEmitterNodes>0);
    const id=emitters[0].id;
    const accepted=[], add=w.fluid.addDensity;
    w.fluid.addDensity=function(...args) {
      if (args[5]>0) accepted.push(args);
      return add.apply(this,args);
    };
    const trial=plumeTrial(w,{mode,ids:[id],producers:[id]});
    try {
      w.step();
      trial.observe();
      const a=trial.frame();
      assert.equal(a.kin.attempts+a.others.attempts>0,true);
      assert.ok(a.kin.attempts && a.others.sent>0);
      assert.equal(accepted.length,a.kin.sent+a.others.sent);
      assert.equal(a.producersAlive,1);
      assert.equal(a.sources.cost,a.kin.cost);
      assert.equal(a.kin.sent,mode==='blocked'||mode==='free'?0:a.kin.attempts);
      assert.equal(a.kin.cost>0,mode!=='free');
      runs[mode]={accepted,cost:a.kin.cost};
    } finally { trial.close(); w.dispose(); }
    assert.equal(SoftBody.prototype._updateEnergyBudget,budget);
    assert.equal(config.EMITTER_NODE_ENERGY_COST,ordinary);
  }
  assert.equal(runs.blocked.cost,runs.normal.cost);
  assert.equal(runs.blue.cost,runs.normal.cost);
  assert.deepEqual(runs.blocked.accepted,runs.free.accepted);
  assert.notDeepEqual(runs.normal.accepted,runs.blue.accepted);
  assert.equal(runs.normal.accepted.length,runs.blue.accepted.length);
  for (let i=0;i<runs.normal.accepted.length;i++) {
    const [x,y,r,g,b,u]=runs.normal.accepted[i];
    const actual=runs.blue.accepted[i];
    if (actual[3]===g) assert.deepEqual(actual,[x,y,r,g,b,u]);
    else assert.deepEqual(actual,[x,y,r,b,g,u]);
  }
});

test('a producer-only intervention leaves offspring able to emit and credits both parental routes', () => {
  const animal = (id,p,d) => ({
    id,parentBodyId:p,pollenParentId:d,energyGainedFromEating:0,energyGainedFromPhotosynthesis:0,
    energyCostFromEmitterNodes:0,energyGainedFromPredation:0,motionGene:{tint:0},
    getAveragePosition:()=>({x:1,y:2}),
  });
  const a=animal(0), b=animal(1), c=animal(2,1,0), d=animal(3,2,0);
  const field = {size:6,addDensity:()=>{},densityR:new Float32Array(36),
    densityG:new Float32Array(36),densityB:new Float32Array(36)};
  const w={tick:0,state:{nextSoftBodyId:2},births:0,deaths:0,fluid:field,
    population:[a,b], living:new Map([[0,a],[1,b]]),width:6,height:6,dispersal:{motes:[]}};
  const prior=SoftBody.prototype._performPhysicalUpdates;
  const out=[];
  field.addDensity = (...args)=>out.push(args);
  SoftBody.prototype._performPhysicalUpdates=function(){ field.addDensity(1,2,0,200,0,12); };
  const trial=plumeTrial(w,{mode:'blocked',ids:[0],producers:[0],producersOnly:true});
  try {
    const emit=body=>SoftBody.prototype._performPhysicalUpdates.call(body);
    emit(a);
    assert.equal(out.length,0);
    w.living.delete(0);
    w.population.shift();
    w.deaths++;
    for(const child of [c,d]) {
      w.population.push(child);
      w.living.set(child.id,child);
      w.state.nextSoftBodyId++; w.births++; w.tick++;
      trial.observe();
      emit(child);
    }
    const f=trial.frame();
    assert.equal(out.length,2);
    assert.equal(f.sources.sent,0);
    assert.equal(f.sources.born,2);
    assert.equal(f.kin.sent,2);
    assert.equal(f.focal,2);
    assert.equal(f.original,0);
    assert.equal(f.born,2);
    assert.deepEqual([...trial.recentGreen],[0,2,3]);
  } finally { trial.close(); SoftBody.prototype._performPhysicalUpdates=prior; }
});
