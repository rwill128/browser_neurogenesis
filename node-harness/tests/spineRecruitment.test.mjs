import assert from 'node:assert/strict';
import test from 'node:test';
import { hasIntactSpine, recruitSpine } from '../../sim-server/public/full-sim/js/engine/segmentPlan.mjs';
import { compareTraits } from '../../sim-server/public/observatory/world.mjs';
import { duplicateSegment } from '../../sim-server/public/full-sim/js/engine/segmentMutation.mjs';
import { sproutPairs } from '../../sim-server/public/full-sim/js/engine/segmentLimbs.mjs';
import { validPattern, varyPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';

const site = (segmentSite, segmentGroup) => ({ segmentSite, segmentGroup, organRepeat:true });
const edge = (p1Index,p2Index) => ({ p1Index,p2Index,restLength:6,stiffness:242,girth:.4 });
function path(n) {
  const points = Array.from({length:n}, (_,i) => ({
    relX:6*i, relY:0, radius:1, mass:.51, nodeType:2, policyLocus:'locus/4/'+i,
  }));
  Object.assign(points[1],site(24,4),{flexGene:{strength:.3,pace:.4,coupling:.5,offset:.6,feedback:.1}});
  return {points,springs:points.slice(1).map((_,i)=>edge(i,i+1))};
}

test('recruitment follows the spring path in surviving section order without moving tissue',()=>{
  const {points,springs}=path(5);
  Object.assign(points[3],site(8,1));
  Object.assign(points[4],site(-9,1),{nodeType:6});
  // Storage order, edge directions and the drawing coordinates need not define the axis.
  const shuffled=[points[2],points[0],points[4],points[1],points[3]];
  springs.splice(0,4,edge(3,1),edge(2,4),edge(3,0),edge(0,4));
  const before=structuredClone({shuffled,springs});
  assert.equal(recruitSpine(shuffled,springs,()=>.9),true);
  assert.deepEqual(shuffled.map(p=>p.segmentSite),[24,40,8,32,16]);
  assert.equal(shuffled[3].segmentGroup,4);
  assert.equal(shuffled[4].segmentGroup,1);
  assert.equal(new Set(shuffled.map(p=>p.segmentGroup)).size,5);
  assert.ok(shuffled.every(p=>p.organRepeat) && validPattern(shuffled,189));
  const material=({segmentSite,segmentGroup,organRepeat,...rest})=>rest;
  assert.deepEqual(shuffled.map(material),before.shuffled.map(material));
  assert.deepEqual(springs,before.springs);
});

test('a single remaining center permits either direction up to forty sections',()=>{
  for (const n of [3,40]) {
    const orders=[0,.99].map(u=>{
      const {points,springs}=path(n);
      points[1].segmentGroup=40;
      assert.equal(recruitSpine(points,springs,()=>u),true);
      assert.equal(points[1].segmentGroup,40);
      assert.equal(new Set(points.map(p=>p.segmentGroup)).size,n);
      assert.ok(validPattern(points,189));
      return points.map(p=>p.segmentSite);
    });
    assert.deepEqual(orders[0],orders[1].reverse());
    assert.deepEqual(orders[0].slice().sort((a,b)=>a-b),Array.from({length:n},(_,i)=>8*(i+1)));
  }
});

test('the new axis can gain a full section and paired limbs under the ordinary spacing checks',()=>{
  const {points,springs}=path(3);
  const parent={blueprintPoints:structuredClone(points),blueprintSprings:springs};
  const b={blueprintPoints:points,blueprintSprings:springs};
  assert.ok(recruitSpine(points,springs,()=>.7));
  assert.deepEqual(compareTraits(parent,b),{anatomyChanged:false,description:'Spine formed from 3 existing cells'});
  assert.doesNotMatch(compareTraits(parent,{...b,pollenParentId:1}).description,/Spine/);
  const config={EVOLUTION_RULES:189,GROWTH_MAX_POINTS_PER_CREATURE:48,NEW_SPRING_REST_LENGTH_MAX:14,
    GROWTH_DISTANCE_MIN:3,GROWTH_DISTANCE_MAX:10,OFFSPRING_MIN_BLUEPRINT_POINTS:3};
  assert.ok(duplicateSegment(b,config,2));
  assert.ok(hasIntactSpine(b));
  assert.ok(sproutPairs(b,config,()=>.5));
  assert.ok(hasIntactSpine(b));
  assert.ok(b.blueprintPoints.some(p=>p.segmentSite<0));
  assert.ok(validPattern(b.blueprintPoints,189));
  const tail=b.blueprintPoints.findIndex(p=>p.segmentSite===32);
  b.blueprintSprings=b.blueprintSprings.filter(s=>s.p1Index!==tail && s.p2Index!==tail);
  assert.equal(hasIntactSpine(b),false);
});

test('old centers can keep a shared group without recruiting an unrelated cell into it',()=>{
  const {points,springs}=path(3);
  Object.assign(points[0],site(8,4));
  points[2].nodeType=6;
  assert.equal(recruitSpine(points,springs,()=>0),true);
  assert.equal(points[0].segmentGroup,4);
  assert.equal(points[1].segmentGroup,4);
  assert.notEqual(points[2].segmentGroup,4);
  assert.ok(validPattern(points,189));
});

test('rejected paths preserve the original anatomy including paired or repeated limb rows',()=>{
  function reject(n,prepare=()=>{}) {
    const b=path(n);
    prepare(b.points,b.springs);
    const before=structuredClone(b);
    assert.equal(recruitSpine(b.points,b.springs,()=>.2),false);
    assert.deepEqual(b,before);
  }
  reject(2);
  reject(41);
  reject(3,p=>p[1]={nodeType:2});
  reject(3,p=>p[0].frameSite=0);
  reject(3,p=>{ Object.assign(p[0],site(8,1)); Object.assign(p[2],site(16,2)); });
  reject(3,p=>{ Object.assign(p[0],site(25,4)); Object.assign(p[2],site(-25,4)); });
  reject(4,p=>{ Object.assign(p[0],site(25,4)); Object.assign(p[2],site(32,4)); Object.assign(p[3],site(33,4)); });
  reject(3,(_,s)=>s.push(edge(2,0)));
  reject(4,(_,s)=>s[2]=edge(1,3));
  reject(5,(_,s)=>s[1]=edge(4,2)); // A separate cycle beside a two-point chain.
});

test('only an unsuccessful section edit can recruit, with the old draw stream intact through rules 188',()=>{
  for (const rules of [188,189]) {
    const {points,springs}=path(3);
    const before=structuredClone(points);
    let draws=0;
    varyPattern(points,1,()=>[0,.4,0,0,.8][draws++],rules,springs);
    if (rules===188) {
      assert.equal(draws,4);
      assert.deepEqual(points,before);
    } else assert.ok(points.every(p=>p.segmentSite && !(p.segmentSite&7)));
  }
  const {points,springs}=path(3);
  Object.assign(points[0],site(16,2));
  const draws=[0,.4,0,0];
  varyPattern(points,1,()=>draws.shift(),189,springs);
  assert.equal(points[1].segmentGroup,2);
  assert.equal(points[2].segmentSite,undefined);
});

test('a reduced founder can transmit a newly working axis through birth and a world restore',async t=>{
  const {Founder}=await import('../../sim-server/public/observatory/founders.mjs');
  const {createBasin}=await import('../../sim-server/public/observatory/world.mjs');
  const {checkpointFrames,loadFrames}=await import('../../sim-server/public/observatory/checkpoints.mjs');
  // Keep only the first three centers of each segmented founder. The
  // terminals have lost their positional tags. Ordinary mutations choose
  // whether to reuse them, then ordinary spacing and resource gates apply.
  const method='_instantiatePhenotypeFromBlueprint';
  const instantiate=Founder.prototype[method];
  const hook=t.mock.method(Founder.prototype,method,function(...args){
    const points=this.blueprintPoints;
    if (hasIntactSpine(this)) {
      const keep=[8,16,24].map(site=>points.findIndex(p=>p.segmentSite===site));
      this.blueprintPoints=keep.map(i=>points[i]);
      this.blueprintSprings=this.blueprintSprings.filter(s=>keep.includes(s.p1Index)&&keep.includes(s.p2Index))
        .map(s=>({...s,p1Index:keep.indexOf(s.p1Index),p2Index:keep.indexOf(s.p2Index)}));
      for(const i of [0,2]) {
        const p=this.blueprintPoints[i];
        delete p.segmentSite;
        delete p.segmentGroup;
        delete p.flexGene;
        delete p.organRepeat;
      }
    }
    return instantiate.call(this,...args);
  });
  const w=await createBasin({rules:189,scale:4,habitat:'tidelands',controller:'adaptive',gpu:false,seed:1322});
  hook.mock.restore();
  t.after(()=>w.dispose());
  w.state.lightField.fill(1);
  w.state.nutrientField.fill(1);
  for(const b of w.population) {
    b.creatureEnergy=b.currentMaxEnergy;
    b.ticksSinceBirth=b.effectiveReproductionCooldown+1;
    b.canReproduce=true;
  }
  w.step();
  const child=w.population.find(b=>b.observation.change.includes('Spine formed')&&b.bends?.some(j=>j.flexor));
  assert.ok(child);
  assert.ok(hasIntactSpine(child));
  assert.equal(hasIntactSpine(w.living.get(child.parentBodyId)),false);
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  const restored=copy.living.get(child.id);
  assert.ok(hasIntactSpine(restored));
  assert.deepEqual(restored.bends[0].flexor,child.bends[0].flexor);
  assert.equal(restored.observation.change,child.observation.change);
  copy.step();
});
