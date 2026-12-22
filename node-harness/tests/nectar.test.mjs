import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { bodyFields, bodyPrefix } from '../../sim-server/public/full-sim/js/classes/bodySlots.mjs';
import { pointFields } from '../../sim-server/public/full-sim/js/classes/MassPoint.js';
import { emptyProvisions } from '../../sim-server/public/full-sim/js/classes/provisions.mjs';
import { lastCellMeal, receiveMeal } from '../../sim-server/public/full-sim/js/classes/uptake.mjs';
import { feedingActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { issueFringe, settleFringe } from '../../sim-server/public/full-sim/js/classes/fringeForecast.mjs';
import { NECTAR_RULES, Grazing, nectarCapacity, retainNectar, gumTip } from '../../sim-server/public/full-sim/js/engine/nectar.mjs';
import { lifetimeSources } from '../../sim-server/public/observatory/feedingWatch.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { enableParallelWater } from '../../scripts/parallel-water.mjs';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
const point=(nodeType,x=99)=>({nodeType,pos:{x,y:10},radius:1,localReserve:40,ageTicks:1});
const animal=(id,...massPoints)=>({id,massPoints,creatureEnergy:40,currentMaxEnergy:100,tunedDepth:.5,
  energyGainedFromEating:0,energyGainedFromPredation:0,energyGainedFromPhotosynthesis:0,
  surfaceGenes:{mucus:.5,packing:.4,affinity:0,breadth:1},springs:[],provisions:emptyProvisions()});
const config={EVOLUTION_RULES:NECTAR_RULES,WORLD_WIDTH:100,WORLD_HEIGHT:100};
function pair() {
  const state={spatialGrid:{surfaceTick:14},fluidField:{scaleX:2,scaleY:2,IX:()=>0,depthField:[.5]}};
  const p=point(N.EATER),q=point(N.PHOTOSYNTHETIC,1);
  const a=animal(1,p),b=animal(2,q);
  q.nectar=2;
  const pass=new Grazing();
  return {state,p,q,a,b,pass,touch(){
    pass.consider(a,p,b,q);
    pass.finish(state,config,DT);
  }};
}

test('only clipped light sticks, in proportion to production at each leaf, with finite area',()=>{
  const a=point(N.PHOTOSYNTHETIC),b=point(N.PHOTOSYNTHETIC),dark=point(N.PHOTOSYNTHETIC);
  const host=animal(1,a,b,dark);
  b.radius=2;
  const store=lost=>retainNectar(host,[a,b,dark],[2,8,0],3,10,lost);
  near(store(0),0);
  near(store(4),2);
  near(a.nectar,.4);near(b.nectar,1.6);
  near(store(99),5);
  for(let i=0;i<30;i++) store(10);
  near(a.nectar,6);near(b.nectar,24);
  near(store(1),0);
  assert.equal(dark.nectar,undefined);
  near(host.creatureEnergy,40);
  const plain=pair();
  plain.b.surfaceGenes.mucus=0;
  near(retainNectar(plain.b,[plain.q],[10],1,10,10),0);
});

test('a mouth can graze across the periodic seam once, leaving the host’s liquid intact',()=>{
  const {state,p,q,a,b,pass,touch}=pair();
  pass.consider(b,q,a,p);
  touch();
  near(a.nectarEaten,.8);near(a.energyGainedFromEating,.8);
  near(a.provisions.held,.08);near(a.creatureEnergy,40.72);near(p.localReserve,40.72);
  near(q.nectar,1.2);near(b.creatureEnergy,40);near(q.localReserve,40);
  near(p.intakeLastTick,.8);near(lastCellMeal(p).nectar,.8);
  assert.ok(p.fedLastTick && p.feedingContact);
  state.spatialGrid.surfaceTick++;
  receiveMeal(p,.25,15,'seeds');
  assert.equal(lastCellMeal(p).nectar,undefined);
  a.currentMaxEnergy=a.creatureEnergy+.125;
  touch();
  near(q.nectar,1.075);
  near(a.creatureEnergy+a.provisions.held+q.nectar,42);
  near(a.energyGainedFromPredation,0);
  const rows=lifetimeSources(a,{intake:0},NECTAR_RULES);
  near(rows.find(row=>row[0]==='Nectar')[1],.925);
  near(rows.find(row=>row[0]==='Loose food')[1],0);
  near(rows.reduce((sum,row)=>sum+row[1],0),.925);
});

test('the mouth receives a real reward without attributing a nectar payment to suspended food',()=>{
  const {a,touch}=pair();
  const forecast={pending:0,room:40,last:0,count:1};
  issueFringe(forecast,a,1);
  touch();
  settleFringe(forecast,.72,a);
  assert.equal(forecast.fringe.recent.paid,0);
  near(forecast.fringe.recent.reward,.72);
});

test('sugar cannot feed the host, a weapon, a separated mouth or a disabled organ',()=>{
  const {state,p,q,a,b,pass,touch}=pair();
  pass.consider(a,p,a,q);
  pass.finish(state,config,DT);
  p.nodeType=N.PREDATOR;touch();
  p.nodeType=N.EATER;
  q.pos.x=35;touch();q.pos.x=1;
  p.dyeLoad=.8;touch();p.dyeLoad=0;
  p.localPower=0;touch();p.localPower=1;
  p.detached=true;touch();p.detached=false;
  b.isUnstable=true;touch();b.isUnstable=false;
  state.spatialGrid.omitGrazing=()=>true;touch();
  near(q.nectar,2);near(a.creatureEnergy,40);
  assert.equal(a.nectarEaten,undefined);
  assert.equal(pass.pairs.length,0);
});

test('the same finite coat can gum a weapon or feed a mouth, never both at full value',()=>{
  const {a,b,q,touch}=pair();
  const pointy=point(N.PREDATOR);
  near(gumTip(a,pointy,b,q,{work:0,width:1}),0);
  near(gumTip(a,pointy,b,q,{work:.001,width:1}),2);
  near(feedingActivity(pointy),2/3);
  touch();
  near(q.nectar,0);near(a.creatureEnergy,40);near(b.creatureEnergy,40);
  q.nectar=1;
  near(gumTip(a,pointy,b,q,{work:.001,width:1},{omitSugarBinding:()=>true}),1);
  near(feedingActivity(pointy),2/3);
  near(q.nectar,0);
});

test('only a living solar cell can carry its coat. Parallel continuation preserves nectar and intake', async t=>{
  const w=await createBasin({habitat:'archipelago',controller:'adaptive',rules:NECTAR_RULES,scale:4,seed:1321,gpu:false});
  t.after(()=>w.dispose());
  w.step();
  const host=w.population.find(b=>b.massPoints.some(p=>p.nodeType===N.PHOTOSYNTHETIC) &&
    b.massPoints.some(p=>p.nodeType===N.EATER));
  const leaf=host.massPoints.find(p=>p.nodeType===N.PHOTOSYNTHETIC);
  const mouth=host.massPoints.find(p=>p.nodeType===N.EATER);
  const layout=Reflect.ownKeys(host), cells=Reflect.ownKeys(leaf);
  assert.ok(!bodyFields(host).includes('nectarEaten'));
  assert.ok(!pointFields(leaf).includes('nectar'));
  const read=(rules=NECTAR_RULES)=>decodeBody(encodeBody(host),w.state,rules);
  mouth.nectar=1;assert.throws(()=>read());delete mouth.nectar;
  leaf.nectar=nectarCapacity(host,leaf)+1;assert.throws(()=>read());
  leaf.nectar=nectarCapacity(host,leaf)/2;
  assert.throws(()=>read(NECTAR_RULES-1));
  host.nectarEaten=host.energyGainedFromEating+1;assert.throws(()=>read());
  host.nectarEaten=.5;
  host.energyGainedFromEating+=.5;
  assert.deepEqual(Reflect.ownKeys(leaf),cells);
  assert.deepEqual(Reflect.ownKeys(host),layout);
  const copy=read();
  assert.ok(bodyPrefix(bodyFields(copy))>0);
  assert.deepEqual(Reflect.ownKeys(copy),layout);
  assert.deepEqual(Reflect.ownKeys(copy.massPoints[host.massPoints.indexOf(leaf)]),cells);
  assert.deepEqual(encodeBody(copy),encodeBody(host));
  const restored=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  await enableParallelWater(restored);
  assert.equal(await digest(w),await digest(restored));
  for(let i=0;i<12;i++){w.step();restored.step();}
  assert.equal(await digest(w),await digest(restored));
});
