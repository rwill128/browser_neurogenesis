import test from 'node:test';
import assert from 'node:assert/strict';
import {returnPlan,returnCensus,inspectReturns} from '../returnSites.mjs';
import {organismDraws} from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';

const a='site-0-0', z='site-0-1';
const grow=(id,resumeAt)=>({op:'GROW',site:{id,resumeAt}});
const loop=[grow(a),grow(z,a)], off=[grow(a),grow(z)];
const live=(id,parent,program=loop,paid=[1,1])=>{
  const plan=returnPlan(program);
  return {id,parent,donor:null,frame:null,gen:id,born:10*id,release:null,conceived:10*id,...plan,
    view:{n:4,offspring:0,work:plan.sites.map((_,i)=>({paid:paid[i]??0,roles:paid[i]?['Eye']:[],growing:0}))}};
};
const sample=(tick,bodies,donors=[])=>({tick,bodies,donors,rules:165,seed:1337,scale:12,births:15});
const one=(...bodies)=>returnCensus([sample(500,bodies)]);

test('active and latent destinations are resolved before filtering out jumps and waits',()=>{
  const waiting=[grow(a),{op:'WAIT',ticks:1},grow(z,a)];
  const lost=[grow(z,a)], shifted=[...loop,{op:'GOTO',line:0}];
  const x=one(live(0,null,loop),live(1,0,waiting),live(2,0,lost),live(3,0,shifted));
  assert.deepEqual([x.genes.total,x.genes.active,x.genes.latent],[4,1,3]);
  assert.equal(x.genes.priors.becameLatent,3);
  assert.equal(x.transmission.sameCycle,0);
  assert.equal(x.evidence.bothPaid,1);
  assert.equal(x.evidence.confirmedRevisit,0);
});

test('a matching full ordered cycle requires all intervening addresses',()=>{
  const extra=[grow(a),grow('site-1-0'),grow(z,a)];
  const x=one(live(0,null),live(1,0,extra,[2,1,1]),live(2,0,loop,[1,2]));
  assert.equal(x.genes.priors.inherited,2);
  assert.equal(x.transmission.sameCycle,1);
  assert.equal(x.transmission.childRepeated,1);
  assert.equal(x.evidence.confirmedRevisit,2);
  assert.equal(x.evidence.targetPaidAfterReturn,1);
  assert.equal(x.transmission.bothGenerationsRepeated,0);
});

test('repeated saves count a carrier once and joint retention requires a single snapshot',()=>{
  const p=live(0,null,loop,[1,1]),later=live(0,null,loop,[2,1]);
  p.view.work[1].roles=[];later.view.work[0].roles=[];
  const x=returnCensus([sample(25,[later,live(1,0,loop,[2,1])]),sample(5,[p])]);
  assert.equal(x.coverage.observed,2);
  assert.equal(x.genes.active,2);
  assert.equal(x.evidence.bothKept,1);
  assert.equal(x.transmission.bothGenerationsPaidBoth,1);
  assert.equal(x.transmission.bothGenerationsRepeated,1);
  assert.equal(x.transmission.parentPaidBothBeforeTransferAndChildPaidBoth,1);
  assert.equal(x.candidates[0].id,1);
  assert.deepEqual(x.candidates[1].sameCycleChildren.map(c=>c.id),[1]);
});

test('new target payment after an earlier terminal receipt certifies a return',()=>{
  const p=live(0,null,loop,[0,1]),later=live(0,null,loop,[1,1]);
  const x=returnCensus([sample(5,[p]),sample(25,[later,live(1,0)])]);
  assert.equal(x.evidence.targetPaidAfterReturn,1);
  assert.equal(x.transmission.bothGenerationsPaidBoth,1);
  assert.equal(x.transmission.parentPaidBothBeforeTransferAndChildPaidBoth,0);
});

test('exceeding one pass proves recurrence only when earlier jumps cannot consume calls',()=>{
  const program=[{...grow(a),attempts:20},{...grow(z,a),attempts:4}];
  const p=live(0,null,program,[0,0]),c=live(1,0,program,[0,0]);
  const branched=live(2,0,[{op:'GOTO',line:0},...program],[0,0]);
  p.view.attempts=24;c.view.attempts=25;branched.view.attempts=500;
  const x=one(p,c,branched);
  assert.equal(x.evidence.confirmedRevisit,1);
  assert.equal(x.evidence.targetPaidAfterReturn,0);
  assert.equal(x.transmission.childRepeated,1);
  assert.equal(x.candidates[0].id,1);
});

test('separate unknown predecessors, new site names, reactivation, loss and edits',()=>{
  const k='site-2-0',latent=[...loop,{op:'HALT'}];
  const x=one(live(0,null,off),live(1,0),live(2,1,[grow(a),grow(k,a)]),
    live(3,1,[grow(a),grow(k),grow(z,k)]),live(4,1,off),live(5,1,latent),live(6,5),live(8,7));
  assert.equal(x.coverage.knownProgramParent,6);
  assert.equal(x.genes.allOrigins.unknownParent,1);
  assert.equal(x.genes.allOrigins.newSite,1);
  assert.equal(x.genes.allOrigins.added,1);
  assert.equal(x.genes.allOrigins.retargeted,1);
  assert.deepEqual(x.genes.priors,{opportunities:5,ambiguous:0,siteLost:1,cleared:1,retargeted:1,inherited:2,
    becameLatent:1,reactivated:1});
});

test('the program supplier can be a donor known only by frozen pollen',()=>{
  const parent=1,donor=0,draws=organismDraws(1337);
  let release=12;
  while(draws.fertilize(donor,release)()>=.5)release++;
  const child={...live(10,parent),donor,frame:parent,release,conceived:release+2};
  const s=sample(100,[live(parent,null,off),child],[{id:donor,...returnPlan(loop)}]);
  const x=returnCensus([s]);
  assert.equal(x.coverage.frozenOnly,1);
  assert.equal(x.candidates[0].route,'pollen');
  assert.equal(x.candidates[0].transfer,release);
  assert.equal(x.genes.activeOrigins.inherited,1);
  assert.equal(x.transmission.sameCycle,1);
  assert.equal(x.transmission.bothGenerationsPaidBoth,0);
  child.frame=donor;
  assert.throws(()=>returnCensus([s]),/frame/);
});

test('ambiguous targets stay latent and inconsistent archives fail closed',()=>{
  const x=one(live(0,null,[grow(a),grow(a),grow(z,a)]),live(1,0));
  assert.equal(x.genes.latent,1);
  assert.equal(x.transmission.sameCycle,0);
  const s=sample(5,[live(0,null)]);
  assert.throws(()=>returnCensus([s,{...s,tick:10,seed:1321}]));
  assert.throws(()=>returnCensus([s,s]));
  assert.throws(()=>returnCensus([s,sample(10,[live(0,null,off)])]));
  assert.throws(()=>returnCensus([s,sample(10,[live(0,null,loop,[0,0])])]));
  assert.equal(returnCensus([s],{limit:0}).candidates.length,0);
});

test('a real R165 CPU checkpoint preserves the terminal address and executed calls',async()=>{
  const {createBasin}=await import('../../sim-server/public/observatory/world.mjs');
  const {saveStream}=await import('../../sim-server/public/observatory/checkpoints.mjs');
  const {sampleStream}=await import('../siteSamples.mjs');
  const w=await createBasin({rules:165,seed:1321,scale:1,habitat:'archipelago',controller:'adaptive',gpu:false});
  try {
    const b=w.living.get(0),g=b.growthGenome;
    const early=g.growthProgram[0],terminal=structuredClone(early);
    assert.equal(early.site.id,a);
    Object.assign(terminal.site,{id:z,resumeAt:a});
    g.growthProgram=[early,terminal];
    g.growthStages=[];g.growthChancePerTick=0;
    for(let i=0;i<3;i++)w.step();
    const s=await sampleStream(saveStream(w),inspectReturns,inspectReturns);
    const x=returnCensus([s]);
    assert.equal(x.genes.active,1);
    assert.equal(x.evidence.confirmedRevisit,1);
    assert.equal(x.evidence.bothPaid,0);
    assert.deepEqual(x.candidates[0].cycle,[a,z]);
    assert.equal(x.candidates[0].latest.calls,3);
  } finally {w.dispose()}
});
