import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { startFoodHistory,stopFoodHistory,encounterOutcome,foodDetail } from '../../sim-server/public/observatory/foodHistory.mjs';
import { drawEncounter,validEncounter,encounterButton,encounterMarkup } from '../../sim-server/public/observatory/encounterView.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const point=(nodeType,x,radius=2)=>({nodeType,radius,pos:{x,y:8}});
const grain=(x=6)=>({radius:1,life:1,pos:{x,y:8}});
function scene(rules=134) {
  const eye=Object.assign(point(N.EYE,97),{eyeIrradiance:1,eyeTransmission:.8});
  const first=point(N.EATER,99), other=point(N.EATER,93), q=grain();
  const b={id:0,massPoints:[first,eye,other],springs:[{p1:first,p2:eye},{p1:eye,p2:other}]};
  const w={width:100,height:70,tick:20,rules,living:new Map([[0,b]]),
    state:{spatialGrid:[],get simulationStep(){return w.tick}}};
  assert.ok(startFoodHistory(w));
  const o=w.state.spatialGrid.observeFood;
  const get=()=>foodDetail(w,b)?.encounter;
  const see=()=>o.sight(b,eye,q);
  const take=(mouth,food,paid)=>{
    o.contact(b,mouth,food);
    if (paid) {food.radius=.5;o.bite(b,mouth,food,paid);}
  };
  return {eye,first,other,q,b,w,o,get,see,take};
}

test('a fringe-only meal across a seam uses the feeding surface in history and replay from R205',()=>{
  for (const rules of [204,205]) {
    const {first,q,b,w,o,get,see,take}=scene(rules);
    b.surfaceGenes={fringe:.5};
    w.tick++;see();o.feeding(b);o.finishEncounters(w);
    w.tick++;
    first.pos.x=rules===205 ? 102.5 : 103.5;
    o.feeding(b);take(first,q,5);o.finishEncounters(w);
    const e=get(), radius=rules===205 ? 3 : 2;
    assert.equal(e.frames[0].gap,6-radius);
    assert.equal(foodDetail(w,b).window.last.gap,6-radius);
    assert.equal(e.frames.at(-1).gap,-.5);
    assert.equal(e.frames[0].cells[2],radius*1000);
    assert.equal(e.frames[0].cells[5],2000);
    assert.equal(first.radius,2);
    assert.ok(validEncounter(e,b.id,w.tick));
    stopFoodHistory(w);
  }
});

test('same physical particle across a seam, changing mesh and a different paying mouth',()=>{
  const {eye,first,other,q,b,w,o,get,see,take}=scene();
  w.tick++;see();see();o.feeding(b);o.finishEncounters(w);
  assert.equal(get(),undefined);
  w.tick++;
  b.massPoints=[eye,other];b.springs.shift();first.detached=true;
  other.pos.x=104;
  const alias=grain();
  o.sight(b,eye,alias);
  o.feeding(b);
  take(other,alias,9);take(other,q,5);o.finishEncounters(w);
  const e=get();
  assert.equal(e.amount,5);
  assert.equal(e.start,21);
  assert.equal(e.end,22);
  assert.equal(e.shapes.length,2);
  assert.equal(e.frames[0].near,0);
  assert.equal(e.frames[0].gap,4);
  assert.deepEqual(e.frames[0].food,[7000,0,1000]);
  assert.equal(e.frames.at(-1).mouth,-1);
  assert.equal(e.frames.at(-1).near,1);
  assert.equal(e.paidTo,1);
  assert.equal(e.frames.at(-1).food[2],1000);
  assert.equal(q.radius,.5);
  assert.deepEqual(e.views,[1]);
  assert.ok(validEncounter(e,b.id,w.tick));
  assert.match(drawEncounter(e,0),/Mouth 1/);
  assert.match(drawEncounter(e,1),/Mouth 2/);
  assert.match(encounterMarkup(e),/Mouth 2 took/);
  assert.equal(encounterOutcome(w,b),'caught');
  assert.match(encounterButton(w,b),/5.00 energy/);
  e.frames[0].cells[1]=42;
  assert.equal(get().frames[0].cells[1],0);
  stopFoodHistory(w);
  assert.equal(get(),undefined);
});

test('a mouth can keep seeing a grain after unpaid touch and get a later meal',()=>{
  const {q,b,w,o,first,get,see,take}=scene();
  w.tick++;see();o.feeding(b);o.finishEncounters(w);
  for(let i=0;i<3;i++){
    w.tick++;
    see();see();
    first.pos.x=104;
    o.feeding(b);
    take(first,q,i===2 ? 4:0);
    o.finishEncounters(w);
  }
  const e=get();
  assert.deepEqual(e.views,[1,2,3,4]);
  assert.equal(e.contact,2);
  assert.equal(e.frames.at(-1).at,4);
  assert.equal(foodDetail(w,b).window.last.views,1);
  assert.ok(validEncounter(e,b.id,w.tick));
  assert.match(encounterMarkup(e),/without an immediate payment/);
});

test('a neighbor must finish the same grain, simultaneous partial shares are not a loss',()=>{
  const {q,b,w,o,get,see}=scene();
  const neighbor={id:11,massPoints:[point(N.EATER,5)]};
  w.tick++;see();o.feeding(b);
  o.bite(neighbor,neighbor.massPoints[0],q,3);
  o.finishEncounters(w);
  assert.equal(get(),undefined);
  w.tick++;
  const alias=grain();
  alias.isEaten=true;
  o.bite(neighbor,neighbor.massPoints[0],alias,4);
  o.feeding(b);
  o.finishEncounters(w);
  assert.equal(get(),undefined);
  w.tick++;
  q.isEaten=true;q.life=0;
  o.bite(neighbor,neighbor.massPoints[0],q,1);
  o.feeding(b);o.finishEncounters(w);
  const e=get();
  // The animal never had a third feeding pass with this grain. The viewer
  // cannot invent a later joint pose at the neighbor's mouth.
  assert.equal(e?.reason,'taken');
  assert.equal(e.other,11);
  assert.ok(e.frames.at(-1).at<3);
  assert.ok(validEncounter(e,0,w.tick));
  assert.match(encounterButton(w,b),/Taken by #11/);
});

test('no sighting replay for prior contacts, overlap, missed passes or a lost mouth',()=>{
  for (const mode of ['contact','overlap','skip','loss']) {
    const {q,w,b,o,get,first,see}=scene();
    w.tick++;
    if (mode==='contact') o.contact(b,first,q);
    if (mode==='overlap') first.pos.x=105;
    see();o.feeding(b);o.finishEncounters(w);
    w.tick++;
    if(mode==='loss') b.massPoints=[];
    if(mode!=='skip') o.feeding(b);
    o.finishEncounters(w);
    w.tick++;q.life=0;o.finishEncounters(w);
    assert.equal(get(),undefined);
  }
});

test('recorded replays are bounded and reject mismatched anatomy, timing or outcome',()=>{
  const {q,b,w,o,get,first,take,see}=scene();
  w.tick++;see();first.pos.x=104;
  o.feeding(b);take(first,q,7);o.finishEncounters(w);
  const e=get();
  assert.ok(validEncounter(e,0,w.tick));
  assert.equal(e.start,e.end);
  const render=(e,settings={})=>encounterButton({...w,buffers:[],selectedId:b.id,foodHistory:{encounter:e},...settings},b);
  assert.ok(render(e));
  for(const bad of [undefined,{id:1},{views:['1']},{pushes:[{toString:null}]},{views:[1,1]},
    {reason:'gone'},{other:5},{shapes:[{roles:[N.EATER],links:[]}]},{frames:[e.frames[0],null]},
    {frames:new Array(1800)},{reason:'<script>'},{contact:0},{paidTo:1},{amount:Infinity},{closest:0}]) {
    assert.equal(render({...e,...bad,...(bad?{}:{frames:undefined})}),'');
  }
  for(const bad of [{selectedId:1},{living:new Map()},{rules:133},{tick:20},{tick:381}])assert.equal(render(e,bad),'');
  e.frames[1].food[0]+=1000;
  assert.equal(render(e),'');
});

test('recording encounters leaves the complete world unchanged through 180 steps',async t=>{
  const simulate=async watch=>{
    const w=await createBasin({seed:15,rules:134,scale:1,habitat:'basin',gpu:false});
    t.after(()=>w.dispose());
    if(watch) assert.ok(startFoodHistory(w));
    const reasons=new Set();
    while(w.tick<180) {
      w.step();
      if(watch) for(const b of w.population) if(encounterOutcome(w,b)) {
        const e=foodDetail(w,b).encounter;
        if(e.end!==w.tick)continue;
        assert.ok(validEncounter(e,b.id,w.tick));
        reasons.add(e.reason);
      }
    }
    if(watch) assert.ok(reasons.has('elapsed') && reasons.has('ate'));
    return digest(w);
  };
  assert.equal(await simulate(true),await simulate(false));
});
