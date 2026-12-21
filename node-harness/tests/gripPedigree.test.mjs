import assert from 'node:assert/strict';
import test from 'node:test';
import { CLASP_FIELDS as fields } from '../../sim-server/public/full-sim/js/classes/claspGenes.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { observeGrips, gripPedigree } from '../gripPedigree.mjs';

// Fake only the end-of-tick readout. Every scripted link has two
// different cells and an explicit direction, like ClaspPass.links.
function animal(id, parentBodyId, pollenParentId) {
  const blueprintPoints = [1,2,3,4].map((nodeType,i)=>({
    nodeType, policyLocus:'locus/0/'+i, ...Object.fromEntries(fields.map(k=>[k,.5])),
  }));
  const massPoints = blueprintPoints.map(p=>({...p,policyOrigin:p.policyLocus,radius:2}));
  return {id, parentBodyId, pollenParentId, observation:{tick:0}, blueprintPoints, massPoints};
}
function link(a,i,b,j,scrubB,flow,scrubA=0) {
  return {a,p:a.massPoints[i],b,q:b.massPoints[j],row:{i,j,scrubA,scrubB,flow,age:1}};
}
const service=(a,b)=>[link(a,0,b,0,.1,0),link(b,1,a,1,0,.5)];

async function run(population,steps,initial=[]) {
  let forwarded=0;
  const pass={links:initial,consider(){assert.equal(this,pass);forwarded++}};
  const original=pass.consider;
  const w={rules:155,tick:0,births:0,population,living:new Map(population.map(b=>[b.id,b])),
    state:{claspPass:pass,nextSoftBodyId:population.length},
    step(){
      const {links=[],births=[],contacts=links}=steps[this.tick++];
      for(const {a,p,b,q} of contacts)pass.consider(a,p,b,q);
      this.state.claspPass.links=links;
      for(const b of births) {
        b.observation.tick=this.tick;
        this.population.push(b);
        this.living.set(b.id,b);
        this.births++;
        this.state.nextSoftBodyId++;
      }
    }};
  const result=gripPedigree(await observeGrips(w,{ticks:steps.length,fields}));
  assert.equal(pass.consider,original);
  assert.equal(forwarded,steps.reduce((n,s)=>n+(s.contacts??s.links??[]).length,0));
  return result;
}

test('coincidence requires one tick, one partner, and the same recipient across reversed links',async()=>{
  const a=animal(0),b=animal(1),c=animal(2);
  const {summary,simultaneous,sightings}=await run([a,b,c],[
    {links:[link(a,0,c,0,.5,0),link(b,0,a,1,0,3)]},
    {links:[link(c,0,a,1,0,3)]},
    {links:[...service(a,b),link(b,2,a,2,0,.25,.25)]},
  ]);
  assert.equal(summary.anyTime,2);
  assert.equal(summary.simultaneous,1);
  assert.equal(summary.sameSite,1);
  assert.equal(summary.splitSite,1);
  assert.equal(sightings.length,4); // two cleaners times two receivers
  const [row]=simultaneous;
  assert.deepEqual([row.actor,row.partner,row.bothTicks,row.bothEnergy,row.bothCleaning],[0,1,1,.75,.35]);
  assert.equal(row.bothCost,2.8);
  assert.equal(row.firstBoth,3);
});

test('count nonadhesive hits, deduplicate sites, and exclude existing grips from fresh encounters',async()=>{
  const a=animal(0),b=animal(1),c=animal(2,0),d=animal(3,0);
  const {opportunities,simultaneous}=await run([a,b,c,d],[
    {links:service(a,b)}, {contacts:service(a,c)},
    {links:service(c,d)}, {contacts:service(c,d)},
  ],service(a,b));
  assert.deepEqual(opportunities.all,{individuals:4,diskPairs:3,diskPairTicks:4,
    heldAtLoad:1,eligiblePairs:2,eligibleAttached:1,eligibleSimultaneous:1});
  assert.equal(opportunities.parentChild.eligibleAttached,0);
  assert.equal(opportunities.sharedParent.eligibleAttached,1);
  assert.equal(opportunities.noObservedOverlap.eligiblePairs,0);
  assert.equal(simultaneous[0].heldAtLoad,true);
});

test('contact at both inherited sites need not involve the same animal or imply attachment',async()=>{
  const a=animal(0),b=animal(1),c=animal(2,0),d=animal(3,0);
  const {summary}=await run([a,b],[
    {links:service(a,b)}, {births:[c,d]},
    {contacts:[link(c,0,a,0,0,0),link(c,1,b,0,0,0),link(d,0,a,1,0,0)]},
    {contacts:[link(d,1,a,1,0,0)]},
  ]);
  assert.equal(summary.childrenBornMatchingGenes,2);
  assert.equal(summary.inheritedAndExposed,2);
  assert.equal(summary.inheritedAndSameContact,1);
  assert.equal(summary.inheritedAndGripped,0);
});

test('track working sites through pollen, reordered slots and further births without credit for a sibling',async()=>{
  const a=animal(0),b=animal(1),c=animal(2,1,0),d=animal(3,0),e=animal(4,2);
  c.alleleSource={frame:1,loci:['locus/0/0','locus/0/1']};
  c.massPoints.reverse();
  const {summary,receipts,actors}=await run([a,b],[
    {links:service(a,b)}, {births:[c,d]},
    {links:[link(c,3,b,0,.1,0),link(b,1,c,2,0,.5),link(d,0,b,2,0,0)]},
    {births:[e]}, {links:service(e,b)},
  ]);
  assert.equal(summary.subsequentChildren,3);
  assert.equal(summary.childrenBornMatchingGenes,3);
  assert.equal(summary.inheritedAndGripped,2);
  assert.equal(summary.inheritedAndReproduced,1);
  assert.equal(summary.childrenRepeating,2);
  assert.equal(summary.childrenMatchingGenes,2);
  assert.deepEqual(summary.longest,[0,2,4]);
  assert.deepEqual(actors[0].kidsWithKids,[2]);
  assert.deepEqual(receipts.map(r=>r.route),['pollen','direct']);
});

test('shape, duplicate or invented labels and a different supplier cannot establish an inherited pair',async()=>{
  const a=animal(0),b=animal(1),c=animal(2,0,1),d=animal(3,0),e=animal(4,0),f=animal(5,0);
  c.alleleSource={frame:0,loci:['locus/0/1']}; // one site from each parent
  d.blueprintPoints.push({...d.blueprintPoints[1]});
  e.massPoints[0].policyOrigin=e.blueprintPoints[0].policyLocus='dev/0/1';
  f.massPoints[1].hardening=f.blueprintPoints[1].hardening=.75;
  const {summary,receipts}=await run([a,b],[
    {links:service(a,b)}, {births:[c,d,e,f]}, ...[c,d,e,f].map(child=>({links:service(child,b)})),
  ]);
  assert.equal(summary.childrenBornMatchingLoci,1);
  assert.equal(summary.childrenMatchingLoci,1);
  assert.equal(summary.childrenMatchingGenes,0);
  assert.equal(summary.childrenRepeating,4);
  assert.deepEqual(receipts.map(r=>r.agreement),['roles','roles','roles','loci']);
});

test('a later service cannot explain an earlier admission',async()=>{
  const a=animal(0),b=animal(1),c=animal(2,0),d=animal(3,2),e=animal(4,0);
  const {summary,receipts}=await run([a,b],[
    {births:[c]}, {links:service(a,b)}, {links:service(c,b)}, {births:[d,e]},
    {links:service(e,b)}, {links:[link(c,2,b,0,.1,-.5)]}, {links:[link(d,2,b,0,.1,-.5)]},
  ]);
  assert.equal(summary.subsequentChildren,2);
  assert.equal(summary.childrenMatchingGenes,1);
  assert.equal(summary.longest.length,2);
  assert.deepEqual(receipts.map(r=>r.agreement),['behavior','genes']);
});

test('two consecutive parent-child matches on different working sites do not make a continuous chain',async()=>{
  const a=animal(0),b=animal(1),c=animal(2,0),d=animal(3,2);
  const {summary,receipts}=await run([a,b],[
    {links:service(a,b)}, {births:[c]}, {links:service(c,b)},
    {links:[link(c,2,b,0,.1,-.5)]}, {births:[d]}, {links:[link(d,2,b,0,.1,-.5)]},
  ]);
  assert.deepEqual(receipts.map(r=>r.agreement),['genes','genes']);
  assert.equal(summary.childrenMatchingGenes,2);
  assert.equal(summary.longest.length,2);
});

test('a live grip replay remains byte-identical with or without pedigree observation',async t=>{
  const w=await createBasin({seed:1321,habitat:'archipelago',scale:2,rules:156,gpu:false,controller:'adaptive'});
  t.after(()=>w.dispose());
  while(!w.clasps.length && w.tick<600)w.step();
  assert.ok(w.clasps.length);
  const other=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>other.dispose());
  const raw=await observeGrips(w,{ticks:24,fields});
  assert.ok(raw.partners.length);
  assert.ok(!Object.hasOwn(w.state.claspPass,'consider'));
  for(let i=0;i<24;i++)other.step();
  assert.equal(await digest(w),await digest(other));
});
