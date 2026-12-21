import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { summarizeTrial } from '../../scripts/trial-newborn-grant.mjs';

// Fix only the supply, random stream and site clearance. The 11-cell parent
// produces a real 12-cell embryo with this draw under the saved world's rules.
async function brood({trial,stock=1100,clear=true,siblings=1}={}){
  const w=await createBasin({rules:150,scale:1,seed:11,habitat:'archipelago',gpu:false});
  try{
    const parent=w.population[0];
    w.state.nutrientField.fill(1);
    Object.assign(parent,{creatureEnergy:stock,numOffspring:siblings,canReproduce:true});
    let draws=0,reserved=0,quotes=0,trials=0;
    const rng=mulberry32(18);
    const birthSpace={
      canPlace(){trials++;return clear},
      reserve(){reserved++},
    };
    const options={birthSpace};
    if(trial) options.newbornGrantTrial=(parent,child,flat)=>{
      quotes++;
      return trial(parent,child,flat);
    };
    const kids=withRandomSource(()=>draws++?rng():0,()=>parent.reproduce(options));
    const grant=kids.reduce((n,c)=>n+c.creatureEnergy,0);
    const stored=kids.flatMap(c=>c.massPoints).reduce((n,p)=>n+p.tissueEnergy,0);
    assert.equal(kids.length,reserved);
    assert.equal(grant,parent.energyTransferredToOffspring??0);
    assert.ok(Math.abs(parent.creatureEnergy+grant+2*stored-stock)<1e-8);
    return {draws,quotes,trials,reserved,grant,stock:parent.creatureEnergy,
      rows:kids.map(c=>[c.massPoints.length,c.creatureEnergy]),
      debits:parent.reproductionResourceDebitApplied};
  }finally{w.dispose()}
}
const byCapacity=(parent,child)=>child.currentMaxEnergy*.39;

test('default direct grant stays parent-priced and an explicit trial debits the complete newborn grant',async()=>{
  const baseline=await brood(), experiment=await brood({trial:byCapacity});
  assert.deepEqual(baseline.rows,[[12,429]]);
  assert.deepEqual(experiment.rows,[[12,468]]);
  assert.equal(baseline.draws,experiment.draws);
  assert.equal(baseline.quotes,0);
  assert.equal(experiment.quotes,1);
  assert.equal(experiment.stock,(1100-468)*.9);
  assert.equal(experiment.debits,1);
});

test('failed geometry and unfunded newborns neither reserve a site nor debit a parent',async()=>{
  const denied=await brood({trial:byCapacity,stock:450});
  const blocked=await brood({trial:byCapacity,stock:450,clear:false});
  assert.equal(denied.quotes,1);
  assert.equal(blocked.quotes,0);
  assert.ok(blocked.trials>1);
  for(const row of [denied,blocked]){
    assert.equal(row.reserved+row.grant+row.debits,0);
    assert.equal(row.stock,450);
  }
  const siblings=await brood({stock:910,siblings:2,trial:(p,c)=>p.creatureEnergy===910?468:500});
  assert.equal(siblings.quotes,2);
  assert.equal(siblings.grant,468);
  assert.equal(siblings.debits,1);
});

test('frame expansion differs from regrowing a damaged parent and survival windows exclude late births',()=>{
  const rows=[
    {tick:10,frame:4,parentFrame:3,cells:4,parentLive:3,outcome:'blocked',sites:7},
    {tick:10,frame:4,parentFrame:3,cells:4,parentLive:3,outcome:'placed',sites:1,
      grant:156,flat:117,kids:2,first:160,died:310,peak:4},
    {tick:20,frame:5,parentFrame:5,cells:5,parentLive:3,outcome:'placed',sites:1,
      grant:195,flat:117,kids:0,died:120,peak:6},
    {tick:300,frame:5,parentFrame:4,cells:5,parentLive:4,outcome:'placed',sites:1,
      grant:195,flat:156,kids:0,died:303,peak:5},
  ];
  const {groups}=summarizeTrial({meta:{start:0},end:{tick:310},rows});
  assert.equal(groups.expanded.embryos,3);
  assert.equal(groups.expanded.placed,2);
  assert.equal(groups.firstExpanded.embryos,2);
  assert.equal(groups.firstExpanded.placed,1);
  assert.equal(groups.restored.embryos,1);
  assert.equal(groups.all.sites,10);
  assert.deepEqual(groups.all.follow[150],{eligible:2,alive:1,parents:1});
  assert.deepEqual(groups.all.follow[300],{eligible:1,alive:0,parents:1});
});
