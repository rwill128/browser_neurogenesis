// node scripts/touch-survey.mjs life-SEED.log life-SEED/tick-*.ngz
// One world, streamed in tick order. Sign is a conditional controller
// input. No pressure, command, movement or fitness is inferred here.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {readSample} from '../node-harness/siteSamples.mjs';
import {completeWashBlocks,washExposure} from '../node-harness/washExposure.mjs';
import {tissueName} from '../sim-server/public/observatory/tissues.mjs';
import {expressedTouch,mutateTouchBias,TOUCH_RULES} from '../sim-server/public/full-sim/js/classes/touchResponse.mjs';
import {organismDraws} from '../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import config from '../sim-server/public/full-sim/js/config.js';

const count=(xs,f)=>xs.filter(f).length;
const motor=p=>p.role==='Swimmer'||p.role==='Jet';
const distinct=xs=>new Set(xs).size;
const clamped=(base,p)=>Math.abs(base+2*p.bias)>1;
const sign=(base,p)=>Math.sign(expressedTouch(base,p.bias));

export function inspectTouch(b,row){
  delete row.sites;
  delete row.ages;
  row.base=2*b.motionGene.touch-1;
  row.plan=b.blueprintPoints.map(p=>({key:p.policyLocus,bias:p.touchBias,role:tissueName(p)}));
  const genes=new Map(row.plan.map(p=>[p.key,p]));
  assert(Math.abs(row.base)<=1&&genes.size===row.plan.length&&row.plan.every(p=>/^locus\/\d+\/\d+$/.test(p.key)&&Math.abs(p.bias)<=1));
  if(!row.view)return; // Frozen gametes establish a predecessor's values only.
  row.imported=b.alleleSource?.loci??[];
  const cells=[];
  for(const [i,p] of b.massPoints.entries()){
    if(p.detached||p===b.maturation?.active?.point)continue;
    const site=genes.get(p.policyOrigin);
    if(site)assert.equal(p.touchBias,site.bias);
    const cell={key:p.policyOrigin,cell:i+1,role:tissueName(p),bias:p.touchBias,
      value:expressedTouch(row.base,p.touchBias),intact:site?.role===tissueName(p)};
    if(motor(cell))cells.push(cell);
  }
  assert.equal(distinct(cells.map(p=>p.key)),cells.length);
  row.view={cells};
}

// Distinct original cells co-present at this snapshot. Grown cells can
// repeat an anchor's bias and are admitted only in the sensitivity count.
export function pairs(cells,all=false){
  const out=[];
  for(const [i,a] of cells.entries())for(let j=0;j<i;j++){
    const b=cells[j];
    if(a.role===b.role&&(all||a.intact&&b.intact))
      out.push({role:a.role,a:b,b:a,opposite:a.value*b.value<0});
  }
  return out;
}

function frequency(rows){
  const eligible=rows.filter(xs=>xs.length),all=eligible.flat();
  return {eligible:eligible.length,opposite:count(eligible,xs=>xs.some(x=>x.opposite)),
    pairs:all.length,oppositePairs:count(all,x=>x.opposite)};
}
function census(bodies){
  const sets=bodies.map(b=>b.pairs),group=role=>frequency(sets.map(xs=>xs.filter(x=>x.role===role)));
  return {living:bodies.length,intact:frequency(sets),jets:group('Jet'),swimmers:group('Swimmer'),
    includingOutgrowths:frequency(bodies.map(b=>pairs(b.view.cells,true)))};
}

function source(b,key){
  if(key.startsWith('locus/'+b.id+'/'))return {route:'new'};
  if(b.donor==null)return {source:b.parent,route:'direct'};
  assert([b.parent,b.donor].includes(b.frame));
  const pollen=(b.frame===b.donor)!==b.imported.includes(key);
  return {source:pollen?b.donor:b.parent,route:pollen?'pollen':'bearer'};
}

// Replay the independent mutation channel for seed conceptions. Keep
// every draw position, but validate only known precursor values. A direct
// sibling shares a sequence with potentially rejected births.
function verify(b,sites,draws,mutation){
  const blueprintPoints=sites.map(p=>({touchBias:p.before??0}));
  mutateTouchBias({blueprintPoints,massPoints:sites.map(()=>({}))},
    config.MUTATION_RATE_PERCENT*(mutation/100),draws.fertilize(b.donor,b.release).touchBias);
  for(const [i,p] of sites.entries())if(p.before!=null)
    assert.equal(blueprintPoints[i].touchBias,p.bias,'Unexpected seed bias in #'+b.id+' '+p.key);
}

// Confirm both unchanged alleles came from the same parent, and that
// the same two sites also had opposite signs there. A change in the
// body-wide coefficient can shift a pair across zero without a mutation.
function samePair(endpoints,people,r){
  const [a,b]=endpoints,source=people.get(a.source);
  if(!source?.view||a.source!==b.source||a.changed!==false||b.changed!==false)return;
  const match=source.pairs.find(q=>q.opposite&&q.role===a.role&&
    [q.a,q.b].every(p=>p.key===a.key||p.key===b.key));
  if(!match)return;
  const transmitted=a.route==='pollen'?r.release:r.fertilized??r.born;
  return {id:a.source,tick:source.tick,transmitted,before:source.tick<transmitted};
}

const lag=3000;
export async function touchSurvey(samples,blocks){
  const people=new Map(),snapshots=[],alive=new Map();
  let end;
  for await(const s of samples){
    assert(s.rules===TOUCH_RULES&&s.tick>(end?.tick??0));
    if(end)for(const k of ['seed','scale','mutation','habitat'])assert.equal(s[k],end[k]);
    end={seed:s.seed,scale:s.scale,mutation:s.mutation,habitat:s.habitat,tick:s.tick,births:s.births};
    assert(distinct(s.bodies.map(b=>b.id))===s.bodies.length,'Duplicate sampled body');
    const bodies=s.bodies.map(b=>({...b,pairs:pairs(b.view.cells)}));
    for(const b of [...s.donors,...bodies]){
      const prev=people.get(b.id);
      if(prev){assert.deepEqual(b.plan,prev.plan);assert.equal(b.base,prev.base)}
      if(!prev||!prev.view&&b.view)people.set(b.id,{...b,tick:s.tick});
    }
    snapshots.push({tick:s.tick,births:s.births,...census(bodies)});
    alive.set(s.tick,new Set(s.bodies.map(b=>b.id)));
  }
  assert(end,'Expected R168 archives');
  const history=washExposure(blocks.filter(b=>b.tick<=end.tick)),{roster}=history;
  for(const k of ['seed','scale','tick'])assert.equal(history[k],end[k]);
  assert(history.rules===TOUCH_RULES&&count(roster,r=>r.born>0)===end.births);
  const draws=organismDraws(end.seed),sites=[],children=[],examples=[];
  for(const snap of snapshots){
    const block=blocks.find(b=>b.tick===snap.tick);
    assert(snap.living===block.n&&snap.births===block.births,'Archive and roster disagree');
  }
  // Parent IDs precede children. Count a germline position only once
  // per admitted child ever seen alive, regardless of later sightings.
  for(const r of roster){
    const b=people.get(r.id);
    if(!b?.view)continue;
    assert(b.id===r.id&&b.born<=b.tick);
    if(b.donor!=null)assert(r.release===b.release&&r.fertilized===b.conceived);
    assert.equal(r.born,b.born);
    assert.deepEqual(r.parents,[b.parent,b.donor].filter(id=>id!=null));
    if(!b.born){assert(b.plan.every(p=>!p.bias));continue}
    b.reproduced=r.children.length>0;
    children.push(b);
    b.sites=b.plan.map(p=>{
      const via=source(b,p.key),supplier=people.get(via.source);
      const old=supplier?.plan.find(q=>q.key===p.key);
      const row={id:b.id,...p,...via,before:old?.bias,clamp:clamped(b.base,p),reproduced:b.reproduced};
      row.intactMotor=b.view.cells.some(q=>q.intact&&q.key===p.key);
      if(!old)return row;
      row.checked=b.donor!=null;
      row.changed=p.bias!==old.bias;
      if(row.changed){
        row.origin=b.id;
        row.depth=0;
        row.flipped=sign(b.base,p)*sign(b.base,old)<0;
        row.masked=expressedTouch(b.base,p.bias)===expressedTouch(b.base,old.bias);
      }else if(p.bias){
        row.retained=true;
        row.sameMotor=row.intactMotor&&supplier.view?.cells.some(q=>q.intact&&q.key===p.key&&q.role===p.role);
        const previous=supplier.sites?.find(q=>q.key===p.key);
        if(previous?.origin!=null){row.origin=previous.origin;row.depth=previous.depth+1}
      }
      return row;
    });
    if(b.donor!=null)verify(b,b.sites,draws,end.mutation);
    sites.push(...b.sites);
    for(const q of b.pairs)if(q.opposite){
      const endpoints=[q.a,q.b].map(p=>({...p,...b.sites.find(s=>s.key===p.key)}));
      examples.push({id:b.id,born:b.born,tick:b.tick,base:b.base,reproduced:b.reproduced,
        fromPair:samePair(endpoints,people,r),endpoints});
    }
  }
  // End-of-run counts have unequal time to reproduce. Also give each
  // observed carrier a complete interval from admission, even if absent
  // at its end. The roster includes offspring missed by every archive.
  const birthFollow=xs=>{
    const eligible=[...new Set(xs.map(p=>p.id))].map(id=>roster[id]).filter(b=>b.born+lag<=end.tick);
    return {lag,eligible:eligible.length,reproduced:count(eligible,b=>b.children.some(id=>roster[id].born<=b.born+lag))};
  };
  const changes=sites.filter(p=>p.changed),inherited=sites.filter(p=>p.depth>0);
  const transmissions=sites.filter(p=>p.depth===1);
  const counts=xs=>({sites:xs.length,bodies:distinct(xs.map(p=>p.id)),reproducing:distinct(xs.filter(p=>p.reproduced).map(p=>p.id))});
  const cohort=xs=>{
    const eligible=xs.filter(b=>alive.has(b.tick+lag));
    // Newly initiated offspring only. A pollen gamete released before
    // first sight cannot be credited to later anatomy, even if it sprouts.
    const future=eligible.map(b=>roster[b.id].children.filter(id=>{
      const c=roster[id],at=c.parents[1]===b.id?c.release:c.fertilized??c.born;
      return at>b.tick&&c.born<=b.tick+lag;
    }));
    return {firstSeen:xs.length,everReproduced:count(xs,b=>b.reproduced),eligible:eligible.length,
      aliveLater:count(eligible,b=>alive.get(b.tick+lag).has(b.id)),withNewChild:count(future,f=>f.length)};
  };
  const opposite=b=>b.pairs.some(q=>q.opposite);
  assert([...people.keys()].every(id=>roster[id]),'Unknown archive identity');
  const missing=roster.filter(b=>b.born&&!people.get(b.id)?.view);
  const passed=examples.filter(x=>x.fromPair);
  return {...end,snapshots,observedAdmissions:children.length,missed:missing.length,
    missedReproducing:count(missing,b=>b.children.length),
    oppositeFromSamePair:{pairs:passed.length,bodies:distinct(passed.map(q=>q.id)),afterBirth:birthFollow(passed),
      reproducing:distinct(passed.filter(q=>q.reproduced).map(q=>q.id)),seenBeforeTransfer:distinct(passed.filter(x=>x.fromPair.before).map(x=>x.id))},
    firstLive:census(children),followUp:{lag,opposite:cohort(children.filter(opposite)),
      othersWithPair:cohort(children.filter(b=>b.pairs.length&&!opposite(b)))},
    intactMotorSites:count(sites,p=>p.intactMotor),clampedIntactMotors:count(sites,p=>p.intactMotor&&p.clamp),
    sites:sites.length,biased:count(sites,p=>p.bias),clamped:count(sites,p=>p.clamp),
    alleleBoundary:count(sites,p=>Math.abs(p.bias)===1),newSlots:count(sites,p=>p.route==='new'),
    comparable:count(sites,p=>p.before!=null),unresolved:count(sites,p=>p.route!=='new'&&p.before==null),
    seedChecks:count(sites,p=>p.checked),
    changes:{...counts(changes),intactMotor:count(changes,p=>p.intactMotor),masked:count(changes,p=>p.masked),localFlip:count(changes,p=>p.flipped),
      passedUnchanged:distinct(transmissions.map(p=>p.origin+'/'+p.key)),
      passedToReproducer:distinct(transmissions.filter(p=>p.reproduced).map(p=>p.origin+'/'+p.key))},
    retainedNonzero:counts(sites.filter(p=>p.retained)),fromKnownChange:counts(inherited),
    firstTransmission:{...counts(transmissions),afterBirth:birthFollow(transmissions),sameMotor:counts(transmissions.filter(p=>p.sameMotor)),
      routes:Object.fromEntries(['direct','pollen','bearer'].map(route=>[route,count(transmissions,p=>p.route===route)]))},
    furtherTransmissions:counts(inherited.filter(p=>p.depth>1)),
    transmissionExamples:transmissions.filter(p=>p.reproduced&&p.sameMotor).slice(0,5),oppositeExamples:examples};
}

async function* read(files){
  const byTick=f=>Number(/tick-(\d+)\.ngz$/.exec(f)?.[1]);
  for(const file of files.sort((a,b)=>byTick(a)-byTick(b)))yield await readSample(file,inspectTouch,inspectTouch);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [log,...files]=process.argv.slice(2);
  assert(files.length,'Usage: LIFE.log tick-*.ngz');
  console.log(JSON.stringify(await touchSurvey(read(files),completeWashBlocks(await readFile(log,'utf8'))),null,2));
}
