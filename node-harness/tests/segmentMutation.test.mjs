import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateBranch } from '../../sim-server/public/full-sim/js/engine/branches.mjs';
import { specializeSection, validPattern } from '../../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { duplicateSegment, deleteSegment, varySegments } from '../../sim-server/public/full-sim/js/engine/segmentMutation.mjs';
import { segmentEdit, validSegments, sectionOf } from '../../sim-server/public/full-sim/js/engine/segmentPlan.mjs';
import { clearGeometry } from '../../sim-server/public/full-sim/js/engine/inheritedGeometry.mjs';
import { copyLinkGenes, linksCost, room } from '../../sim-server/public/full-sim/js/engine/linkGenes.mjs';
import { setOrganLoci } from '../../sim-server/public/full-sim/js/classes/neuralInheritance.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { compareTraits, createBasin } from '../../sim-server/public/observatory/world.mjs';

const config = {
  EVOLUTION_RULES:186, GLOBAL_MUTATION_RATE_MODIFIER:.75,
  GROWTH_MAX_POINTS_PER_CREATURE:24, NEW_SPRING_REST_LENGTH_MAX:14,
  OFFSPRING_MIN_BLUEPRINT_POINTS:3,
};

// A vertical spine with unequal pitches, a bent tail and a pair of
// two-cell limbs. Reverse some spring endpoints to exercise both orders.
function animal() {
  const points = [], springs = [];
  function add(site,x,y) {
    points.push({
      segmentSite:site, segmentGroup:Math.abs(site)>>3,
      organRepeat:true, nodeType:1, mass:.5, radius:1, relX:x, relY:y,
      dyeAffinity:12345, neuronDataBlueprint:{ hiddenLayerSize:8 },
      policyLocus:'locus/17/'+points.length,
    });
  }
  function connect(s,t) {
    const i = points.findIndex(p=>p.segmentSite===s), j = points.findIndex(p=>p.segmentSite===t);
    const a = points[i], b = points[j];
    const edge = copyLinkGenes({ p1Index:i,p2Index:j,stiffness:210,damping:24,contractility:.11,
      restLength:Math.hypot(b.relX-a.relX,b.relY-a.relY)*.94 });
    edge.barb = springs.length/20;
    springs.push(edge);
  }
  add(8,0,0); add(16,0,6); add(24,0,12);
  add(32,1,18.5); add(40,2,24.75);
  connect(8,16); connect(24,16); connect(24,32); connect(40,32);
  for (const hand of [1,-1]) {
    add(hand*17,hand*4,6);
    add(hand*18,hand*8,6);
    connect(hand*17,16); connect(hand*17,hand*18); connect(8,hand*17);
    add(hand*25,hand*4,12);
    connect(24,hand*25); connect(hand*25,16);
  }
  return {id:91,blueprintPoints:points,blueprintSprings:springs};
}

const at = (b,site) => b.blueprintPoints.find(p=>p.segmentSite===site);
const edge = (b,s,t) => b.blueprintSprings.find(e=>{
  const a=b.blueprintPoints[e.p1Index].segmentSite, c=b.blueprintPoints[e.p2Index].segmentSite;
  return a===s && c===t || a===t && c===s;
});

test('duplication carries an entire braced section and moves the tail one local pitch',()=>{
  const b = animal(), original = structuredClone(b);
  const cost = linksCost(b.blueprintSprings);
  assert.ok(duplicateSegment(b,config,2));
  assert.ok(validSegments(b.blueprintPoints,186));
  assert.ok(clearGeometry(b.blueprintPoints,b.blueprintSprings));
  assert.equal(b.blueprintPoints.length,16);
  assert.equal(b.blueprintSprings.length,original.blueprintSprings.length+7);
  assert.ok(linksCost(b.blueprintSprings) > cost);
  assert.equal(at(b,48).policyLocus,at(original,40).policyLocus);
  assert.equal(at(b,48).relX,2);
  assert.equal(at(b,48).relY,30.75);
  for (const s of [16,17,-17,18,-18]) {
    const copy = at(b,s+8*Math.sign(s)), source = at(b,s);
    assert.equal(copy.policyLocus,undefined);
    assert.equal(copy.segmentGroup,source.segmentGroup);
    assert.equal(copy.organRepeat,true);
    assert.equal(copy.dyeAffinity,source.dyeAffinity);
    assert.equal(copy.relY-source.relY,6);
    assert.notEqual(copy.neuronDataBlueprint,source.neuronDataBlueprint);
  }
  assert.ok(!edge(b,16,32));
  for (const h of [1,-1]) {
    assert.equal(edge(b,16,h*25).barb,edge(b,8,h*17).barb);
    assert.equal(edge(b,24,h*33).barb,edge(original,16,h*25).barb);
    assert.equal(edge(b,h*25,h*26).restLength,edge(b,h*17,h*18).restLength);
  }
  setOrganLoci(b);
  assert.equal(at(b,48).policyLocus,at(original,40).policyLocus);
  for (const p of b.blueprintPoints.filter(p=>sectionOf(p)===3)) assert.match(p.policyLocus,/^locus\/91\//);
  assert.ok(deleteSegment(b,config,3));
  assert.deepEqual(b,original);
});

test('a single unaddressed graft follows its section while a bridge prevents a splice',()=>{
  const b = animal();
  const graft = {relX:12,relY:6,mass:.5,radius:1,policyLocus:'locus/17/11'};
  const i = b.blueprintPoints.push(graft)-1;
  const j = b.blueprintPoints.indexOf(at(b,18));
  b.blueprintSprings.push({...edge(b,17,18),p1Index:i,p2Index:j,restLength:4});
  const bridge = structuredClone(b);
  assert.equal(duplicateSegment(b,config,2),true);
  const copy = b.blueprintPoints.at(-1);
  assert.equal(copy.relY,12);
  assert.equal(copy.segmentSite,undefined);
  assert.equal(copy.policyLocus,undefined);
  bridge.blueprintSprings.push({...edge(bridge,8,16),p1Index:i,p2Index:2});
  const before = structuredClone(bridge);
  assert.equal(deleteSegment(bridge,config,2),false);
  assert.deepEqual(bridge,before);
});

test('loss reconnects each surviving root to the preceding center with the original material',()=>{
  const b = animal(), parent = structuredClone(b);
  assert.ok(deleteSegment(b,config,2));
  assert.ok(validSegments(b.blueprintPoints,186));
  assert.equal(at(b,32).policyLocus,at(parent,40).policyLocus);
  assert.equal(at(b,16).policyLocus,at(parent,24).policyLocus);
  for (const h of [1,-1]) {
    assert.equal(edge(b,h*17,8).barb,edge(parent,h*25,16).barb);
    assert.equal(edge(b,h*17,8).restLength,edge(parent,h*25,16).restLength);
  }
  assert.ok(clearGeometry(b.blueprintPoints,b.blueprintSprings));
});

test('an illegal edit leaves the whole plan untouched',()=>{
  function reject(op,site,change=()=>{},settings=config) {
    const b = animal();
    change(b);
    const before = structuredClone(b);
    assert.equal(op(b,settings,site),false);
    assert.deepEqual(b,before);
  }
  for (const op of [duplicateSegment,deleteSegment]) {
    reject(op,1);
    reject(op,5);
    reject(op,2,b=>{ b.blueprintSprings.shift(); });
    reject(op,2,b=>{ at(b,16).segmentSite = 24; });
    reject(op,2,b=>{ at(b,40).segmentSite = 41; }); // Tail limb without its axis.
  }
  reject(duplicateSegment,2,undefined,{...config,GROWTH_MAX_POINTS_PER_CREATURE:15});
  reject(duplicateSegment,2,b=>{ at(b,17).radius = 3.01; });
  reject(deleteSegment,2,b=>{ at(b,8).radius = 6; });
  reject(duplicateSegment,2,b=>{ b.blueprintSprings = b.blueprintSprings.filter(e=>e!==edge(b,17,18)); });
});

test('the shared mutation draw controls topology, with no draw for zero or a radial plan',()=>{
  const noDraw = () => assert.fail('unexpected draw');
  const b = animal();
  assert.equal(varySegments(b,{...config,GLOBAL_MUTATION_RATE_MODIFIER:0},noDraw,0),false);
  assert.equal(varySegments({blueprintPoints:[{frameSite:0},{frameSite:17}]},config,noDraw),false);
  assert.equal(varySegments(b,config,noDraw,.09),false);
  assert.ok(varySegments(b,config,()=>0,0));
  assert.equal(b.blueprintPoints.length,16);
  assert.ok(varySegments(b,config,()=>.25,.03));
  assert.deepEqual(b,animal());
});

test('a wider incoming spinal link cannot displace a neighboring limb',()=>{
  const b = animal(), points = b.blueprintPoints.slice(0,5), springs = b.blueprintSprings.slice(0,4);
  springs[0].girth = 0;
  springs[1].girth = 1;
  points.push({...at(b,17),segmentSite:9,segmentGroup:1,relX:1.17,relY:3});
  springs.push({...springs[0],p1Index:0,p2Index:5,restLength:3.2});
  const body = {blueprintPoints:points,blueprintSprings:springs};
  assert.ok(clearGeometry(points,springs) && springs.every(s=>room(points,s)));
  assert.equal(deleteSegment(body,config,2),false);
  springs[1].girth = 0;
  assert.ok(deleteSegment(body,config,2));
});

test('a real conception can splice either way while both inherited ends and new identities survive reload',async t=>{
  const axis = body => body.blueprintPoints.filter(p=>p.segmentSite && !(p.segmentSite & 7))
    .sort((a,b)=>a.segmentSite-b.segmentSite).map(p=>p.policyLocus);
  const w = await createBasin({seed:1321,rules:186,habitat:'tidelands',scale:4,controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  // Give founders one opportunity. Keep ordinary placement and mutation.
  w.state.nutrientField.fill(1);
  w.state.lightField.fill(1);
  for (const b of w.population) {
    b.creatureEnergy = b.currentMaxEnergy;
    b.canReproduce = true;
    b.ticksSinceBirth = b.effectiveReproductionCooldown + 1;
  }
  w.step();
  const restored = await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>restored.dispose());
  const directions = new Set();
  for (const b of w.population) {
    if (b.generation !== 1 || b.pollenParentId != null) continue;
    const parent = w.living.get(b.parentBodyId);
    if (!parent) continue;
    const initial = axis(parent), final = axis(b);
    if (!initial.length || initial[0] !== final[0] || initial.at(-1) !== final.at(-1)) continue;
    const delta = final.length-initial.length;
    if (!delta) continue;
    const [shorter,longer] = delta>0 ? [initial,final] : [final,initial];
    assert.deepEqual(longer.filter(id=>shorter.includes(id)),shorter);
    if (delta>0) assert.ok(final.find(id=>!initial.includes(id)).startsWith('locus/'+b.id+'/'));
    assert.deepEqual(axis(restored.living.get(b.id)),final);
    directions.add(delta);
  }
  assert.deepEqual(directions,new Set([-1,1]));
});

const enabled={...config,VARY_ANATOMY:true,GROWTH_DISTANCE_MIN:2,GROWTH_DISTANCE_MAX:14,
  GROWTH_MIN_POINT_CLEARANCE_FACTOR:1};
function simpleBranch() {
  const b=animal();
  b.blueprintPoints.length=2;
  b.blueprintSprings.length=1;
  for(const p of b.blueprintPoints) {
    delete p.segmentSite; delete p.segmentGroup; delete p.organRepeat;
    p.fangAngle=.32;
  }
  b.growthGenome={growthPlan:{branchDepthCap:4,bend:0,extension:1,taper:1,continuation:1}};
  return b;
}

test('an ordinary chain can acquire an axis and then grow an entire bilateral row',()=>{
  const b=simpleBranch();
  assert.equal(duplicateBranch(b,enabled,()=>0),4);
  assert.deepEqual(b.blueprintPoints.map(p=>p.segmentGroup),[1,undefined,2,2,2,3]);
  assert.ok(validPattern(b.blueprintPoints,186));
  setOrganLoci(b);
  const original=structuredClone(b);
  const loci=b.blueprintPoints.map(p=>p.policyLocus);
  assert.ok(varySegments(b,enabled,()=>.5,.05));
  assert.equal(b.blueprintPoints.length,12);
  assert.match(compareTraits(original,b).description,/Added 3 pairs of limbs/);
  for(const site of [16,24,32]) {
    const a=at(b,site+1), c=at(b,-site-1);
    assert.equal(a.relX,-c.relX);
    assert.equal(a.relY,c.relY);
    assert.equal(a.fangAngle,-c.fangAngle);
    assert.equal(a.policyLocus,undefined);
    assert.equal(edge(b,site,site+1).restLength,edge(b,site,-site-1).restLength);
  }
  setOrganLoci(b);
  assert.deepEqual(b.blueprintPoints.slice(0,6).map(p=>p.policyLocus),loci);
  assert.equal(new Set(b.blueprintPoints.map(p=>p.policyLocus)).size,12);
  assert.ok(validPattern(b.blueprintPoints,186));
  assert.ok(duplicateSegment(b,enabled,2));
  assert.ok(validPattern(b.blueprintPoints,186));
  assert.equal(b.blueprintPoints.length,15);
});

test('existing arm addresses and earlier rules leave a chain unconverted',()=>{
  for(const variant of ['radial','earlier','frozen']) {
    const b=simpleBranch(), settings={...enabled};
    if(variant==='radial') b.blueprintPoints[0].frameSite=0;
    if(variant==='earlier') settings.EVOLUTION_RULES=185;
    if(variant==='frozen') settings.VARY_ANATOMY=false;
    assert.equal(duplicateBranch(b,settings,()=>0),4);
    assert.ok(!b.blueprintPoints.some(p=>p.segmentSite));
  }
});

test('a blocked limb prevents the whole row without leaving partial changes',()=>{
  const b=simpleBranch();
  duplicateBranch(b,enabled,()=>0);
  const center=at(b,24);
  b.blueprintPoints.push({...center,segmentSite:undefined,segmentGroup:undefined,organRepeat:undefined,
    relX:center.relX+6.36});
  b.blueprintSprings.push({...b.blueprintSprings[0],p1Index:3,p2Index:6,restLength:6.36});
  const original=structuredClone(b);
  assert.ok(clearGeometry(b.blueprintPoints,b.blueprintSprings));
  assert.equal(varySegments(b,enabled,()=>.5,.05),false);
  assert.deepEqual(b,original);
});

test('birth history identifies the section by retained loci and excludes pollen or a simple loss',()=>{
  const b=animal(), parent=structuredClone(b);
  assert.ok(duplicateSegment(b,config,2));
  setOrganLoci(b);
  assert.match(compareTraits(parent,b).description,/Added section 3 · 5 → 6 sections · \+5 inherited cells/);
  assert.match(compareTraits(b,parent).description,/Lost section 3 · 6 → 5 sections/);
  assert.doesNotMatch(compareTraits(parent,{...b,pollenParentId:7}).description,/section/);
  at(b,48).policyLocus='locus/71/21';
  assert.doesNotMatch(compareTraits(parent,b).description,/section/);
});

const large={...enabled,EVOLUTION_RULES:187,GROWTH_MAX_POINTS_PER_CREATURE:48};

test('longer spines keep the original head and tail and obey both generations of address limits',()=>{
  const chain=(length,rules)=>{
    const b=simpleBranch();
    b.growthGenome.growthPlan.branchDepthCap=length-1;
    assert.equal(duplicateBranch(b,{...large,EVOLUTION_RULES:rules},()=>0),length-1);
    setOrganLoci(b);
    return b;
  };
  const legacy=chain(24,186);
  assert.ok(validPattern(legacy.blueprintPoints,186));
  assert.equal(duplicateSegment(legacy,{...large,EVOLUTION_RULES:186},3),false);
  assert.ok(!chain(25,186).blueprintPoints.some(p=>p.segmentSite));
  assert.ok(!chain(41,187).blueprintPoints.some(p=>p.segmentSite));
  const b=chain(39,187), head=at(b,8).policyLocus, tail=at(b,312).policyLocus;
  assert.ok(duplicateSegment(b,large,20));
  assert.equal(at(b,8).policyLocus,head);
  assert.equal(at(b,320).policyLocus,tail);
  assert.equal(duplicateSegment(b,large,20),false);
  assert.ok(validPattern(b.blueprintPoints,187));
  assert.equal(validPattern(b.blueprintPoints,186),false);
  assert.ok(deleteSegment(b,large,21));
  assert.equal(at(b,312).policyLocus,tail);
  for (let n=1; n<=39; n++) at(b,n*8).segmentGroup=Math.min(24,n);
  assert.ok(specializeSection(b.blueprintPoints,25,24,187));
  assert.equal(at(b,200).segmentGroup,25);
  assert.ok(validPattern(b.blueprintPoints,187));
  const p={segmentSite:8,segmentGroup:40};
  assert.ok(validSegments([p],187));
  assert.equal(validSegments([p],186),false);
  assert.equal(validSegments([{...p,segmentGroup:41}],187),false);
});

test('one opportunity can extend an entire limb row, with mirrored joints and fresh organ identities',()=>{
  const b=simpleBranch();
  duplicateBranch(b,large,()=>0);
  assert.ok(varySegments(b,large,()=>.5,.05));
  setOrganLoci(b);
  at(b,8).nodeType=2;
  const parent=structuredClone(b);
  const draws=[.99,0,.67,.5]; // Extend the trunk row, recruit the head tissue, turn both sides.
  assert.ok(varySegments(b,large,()=>draws.shift(),.05));
  assert.equal(draws.length,0);
  assert.deepEqual(segmentEdit(parent.blueprintPoints,b.blueprintPoints),{kind:'tips',pairs:3});
  assert.match(compareTraits(parent,b).description,/Extended 3 pairs of limbs/);
  assert.equal(b.blueprintPoints.length,18);
  assert.deepEqual(b.blueprintPoints.slice(0,12),parent.blueprintPoints);
  assert.deepEqual(b.blueprintSprings.slice(0,parent.blueprintSprings.length),parent.blueprintSprings);
  for (const site of [16,24,32]) {
    const a=at(b,site+2), c=at(b,-site-2);
    assert.equal(a.nodeType,2);
    assert.equal(a.relX,-c.relX);
    assert.equal(a.relY,c.relY);
    assert.notEqual(a.relY,at(b,site).relY);
    assert.equal(a.fangAngle,-c.fangAngle);
    assert.equal(a.policyLocus,undefined);
    assert.equal(edge(b,site+1,site+2).barb,edge(b,site,site+1).barb);
    assert.equal(edge(b,site,site+2),undefined);
  }
  setOrganLoci(b);
  assert.equal(new Set(b.blueprintPoints.map(p=>p.policyLocus)).size,18);
  assert.ok(validPattern(b.blueprintPoints,187));
  assert.ok(duplicateSegment(b,large,3));
  assert.ok(validPattern(b.blueprintPoints,187));
  assert.equal(b.blueprintPoints.length,23);
  assert.ok(edge(b,-33,-34));
  assert.ok(edge(b,33,34));
});

test('blocked, disconnected and over-budget rows never receive a partial extension',()=>{
  for (const obstacle of ['disk','severed','length','cells','old']) {
    const b=animal(), settings={...large};
    if (obstacle==='disk') {
      b.blueprintPoints.push({relX:-8.24,relY:12,mass:.5,radius:1});
      b.blueprintSprings.push({...edge(b,24,-25),p1Index:10,p2Index:11,restLength:4.24});
    }
    if (obstacle==='severed') b.blueprintSprings=b.blueprintSprings.filter(s=>s!==edge(b,24,-25));
    if (obstacle==='length') settings.NEW_SPRING_REST_LENGTH_MAX=4;
    if (obstacle==='cells') settings.GROWTH_MAX_POINTS_PER_CREATURE=12;
    if (obstacle==='old') settings.EVOLUTION_RULES=186;
    const original=structuredClone(b);
    const draws=[.99,0,.5,.5];
    const result=varySegments(b,settings,()=>draws.shift(),.05);
    if (obstacle==='old') {
      assert.ok(result);
      assert.deepEqual(segmentEdit(original.blueprintPoints,b.blueprintPoints),{kind:'row',pairs:1});
    } else {
      assert.equal(result,false,obstacle);
      assert.deepEqual(b,original);
    }
  }
  const noDraw=()=>assert.fail('unexpected draw');
  assert.equal(varySegments({blueprintPoints:[{frameSite:17}]},large,noDraw),false);
  assert.equal(varySegments(animal(),large,noDraw,.105*large.GLOBAL_MUTATION_RATE_MODIFIER),false);
});
