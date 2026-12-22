// node scripts/wash-cue.mjs SAMPLE_DIR FRESH_DIR
// A named wash on the very next tick, then one decision. The cue arm
// omits pair washing like unclean, but its cleaner sees the paid body's
// balance during that decision only. Never export a treated checkpoint.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual as same } from 'node:util';
import { startChrome } from './webgpu-world.mjs';

// Serialized by Playwright. Each arm starts in a new private WebGPU world.
async function observe(w,{event:e,mode,cue}){
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  const {tissueActivity}=await import('./full-sim/js/classes/dyeChemistry.mjs');
  const {activeModulation}=await import('./full-sim/js/classes/modulation.mjs');
  const {NodeType}=await import('./full-sim/js/classes/constants.js');
  const {isThorn}=await import('./full-sim/js/classes/weaponGenes.mjs');
  const b=w.living.get(e.actor),c=w.living.get(e.partner),g=w.state.spatialGrid;
  if(!b || !c || !b.motionGene || !activeModulation(b))throw Error('Expected a living pair and an active adaptive cleaner');
  if(g.omitCleaning || g.omitExchange || g.omitClasp || g.observeFood?.genetic)throw Error('Existing intervention or observer');
  const pair=(a,d)=>a===b&&d===c || a===c&&d===b;
  function locate(o,site){
    const matches=o.massPoints.filter(p=>!p.detached && p.policyOrigin===site.locus);
    const p=matches[0];
    if(matches.length!==1 || !site.locus || p.radius!==site.radius ||
       (isThorn(p)?'THORN':Object.keys(NodeType).find(k=>NodeType[k]===p.nodeType))!==site.kind)
      throw Error('Expected one existing expressed cell for '+o.id+' '+site.locus);
    return p;
  }
  const p=locate(b,e.cleaner),q=locate(c,e.target);
  const mesh=o=>o.massPoints.map(cell=>[cell.pos.x,cell.pos.y,cell.prevPos.x,cell.prevPos.y]);
  const measured=()=>({energy:b.creatureEnergy,reserve:p.localReserve,localPower:p.localPower??1,
    targetDye:q.dyeLoad,capacity:b.currentMaxEnergy,age:b.absoluteAgeTicks,
    samples:b.modulation.samples,updates:b.modulation.updates,s:structuredClone(b.modulation.state)});
  const chemistry=()=>({localReserve:q.localReserve,localPower:q.localPower??1,venomLoad:q.venomLoad??0,
    toxinLoad:q.toxinLoad??0,dyeLoad:q.dyeLoad??0,fouling:q.fouling??0,edgeWear:q.edgeWear??0,
    rootStrain:q.rootStrain??0,activity:tissueActivity(q)});
  const frames=[],undo=[],result={mode,gene:b.modulation.gene,frames};
  function hook(obj,key,fn){
    const desc=Object.getOwnPropertyDescriptor(obj,key),original=obj[key];
    undo.push(()=>desc?Object.defineProperty(obj,key,desc):delete obj[key]);
    Object.defineProperty(obj,key,{configurable:true,value:function(...args){return fn.call(this,original,args)}});
  }
  let frame,saved,restored=0;
  try{
    // The solver quotes each physical link once. Bracket just the selected
    // one before either direction is washed, then before pores move energy.
    const focal=(a,d,x,y)=>w.tick===e.tick && pair(a,d) && (a===b?x===p&&y===q:x===q&&y===p);
    hook(g,'omitCleaning',(_,[a,d,x,y])=>{
      if(focal(a,d,x,y)){
        if(result.stroke || b.massPoints[e.cleaner.slot]!==p || c.massPoints[e.target.slot]!==q)
          throw Error('Selected physical sites did not recur');
        result.stroke={pre:chemistry(),energy:b.creatureEnergy,reserve:p.localReserve};
      }
      return mode!=='normal' && pair(a,d);
    });
    hook(g,'omitExchange',(_,[a,d,x,y])=>{
      if(focal(a,d,x,y))Object.assign(result.stroke,{post:chemistry(),
        debit:result.stroke.energy-b.creatureEnergy,localDebit:result.stroke.reserve-p.localReserve});
      return false;
    });
    // SoftBody.updateSelf has only applyGeneticMotion between sensing and
    // billing. Restore the liquid stock before any physical or budget use.
    hook(b,'_updateSensoryInputsAndDefaultActivations',function(original,args){
      const out=original.apply(this,args);
      frame.pre=measured();frame.origin=mesh(b);
      if(mode==='cue' && w.tick===e.tick+1){
        if(!(cue>0 && cue<b.creatureEnergy) || saved!==undefined)throw Error('Invalid cue');
        saved=b.creatureEnergy;
        b.creatureEnergy=cue;
      }
      frame.input=b.creatureEnergy;
      return out;
    });
    hook(b,'_updateEnergyBudget',function(original,args){
      if(frame.input!==b.creatureEnergy)throw Error('Energy changed during command selection');
      if(saved!==undefined){b.creatureEnergy=saved;saved=undefined;restored++}
      frame.commands=measured();
      frame.issued=b.massPoints.map(cell=>({effort:cell.currentExertionLevel,
        jet:cell.jetData?[cell.jetData.currentAngle,cell.jetData.currentMagnitude]:null,
        ...(cell.swimmerActuation && {swim:[cell.swimmerActuation.angle,cell.swimmerActuation.magnitude]}),
        ...(cell.canBeGrabber && {grabbing:!!cell.isGrabbing}),clock:cell.actuationCooldownByChannel?.node}));
      frame.muscles=b.muscles?.map(s=>s.excitation)??[];
      return original.apply(this,args);
    });
    hook(b,'_performPhysicalUpdates',function(original,args){
      frame.charged=measured();
      const out=original.apply(this,args);
      frame.moved=mesh(b);
      return out;
    });
    hook(g,'observeRecoil',function(original,args){
      const [animal,cell,x,y,angular]=args;
      if(animal===b)frame.impulses.push({slot:b.massPoints.indexOf(cell)+1,x,y,angular});
      return original?.apply(this,args);
    });
    const stable=[b,c].map(o=>o.massPoints.slice());
    for(let i=0;i<2;i++){
      frame={tick:w.tick+1,impulses:[]};
      frames.push(frame);
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver || saved!==undefined || w.tick!==frame.tick || !frame.moved)throw Error('Incomplete motion step');
      if([b,c].some((o,j)=>w.living.get(o.id)!==o || o.massPoints.length!==stable[j].length ||
         stable[j].some((x,k)=>x.detached || o.massPoints[k]!==x)))
        throw Error('Pose comparison requires unchanged physical cell identities in both bodies for two ticks');
      if(i && (frame.commands.samples!==frame.pre.samples+1 || frame.commands.s?.last!==frame.pre.age))
        throw Error('Cleaner did not take a fresh modulation sample after payment');
      frame.end=measured();frame.pose=mesh(b);frame.otherPose=mesh(c);
      frame.links=w.clasps.filter(r=>r.a===b.id&&r.b===c.id||r.a===c.id&&r.b===b.id).map(r=>({...r}));
      if(!i){
        if(!result.stroke?.post)throw Error('Selected grip did not recur');
        result.stroke.afterFlow=chemistry();
        result.external=w.clasps.filter(r=>[r.a,r.b].filter(id=>id===b.id||id===c.id).length===1).map(r=>({...r}));
      }
    }
    if(restored!==Number(mode==='cue'))throw Error('Wrong number of cue substitutions');
    return result;
  }finally{
    if(saved!==undefined)b.creatureEnergy=saved;
    for(const f of undo.reverse())f();
  }
}

function checkPayment(e,normal,unclean){
  const [a,n]=normal.frames,[b,u]=unclean.frames;
  const close=(v,k)=>assert.ok(Math.abs(v-e.cost)<=1e-10,k+' differs from the selected wash cost');
  const s=normal.stroke,t=unclean.stroke;
  assert.deepEqual(s.pre,e.pre,'Initial target state mismatch');
  assert.deepEqual(s.post,e.post,'Washed target state mismatch');
  assert.deepEqual(s.afterFlow,e.afterFlow,'Target settlement mismatch');
  assert.ok(a.links.some(r=>same(r,e.row)),'Recorded link did not recur');
  const washes=a.links.filter(r=>r.scrubA || r.scrubB);
  assert.ok(washes.length===1 && (e.row.a===e.actor?
    e.row.scrubB===e.removed && !e.row.scrubA:e.row.scrubA===e.removed && !e.row.scrubB),
    'Expected a single directed cleaning payment');
  assert.ok(!a.links.some(r=>r.flow) && !b.links.some(r=>r.flow || r.scrubA || r.scrubB),
    'A pore transfer or additional wash confounds the comparison');
  assert.deepEqual(normal.external,unclean.external,'A third-party grip changed during payment');
  const pose=links=>links.map(({cleanA,cleanB,scrubA,scrubB,...row})=>row);
  assert.deepEqual(pose(a.links),pose(b.links),'Grip geometry differed before payment');
  for(const k of ['pre','origin','commands','issued','muscles','charged','impulses','moved','pose','otherPose'])
    assert.deepEqual(a[k],b[k],'Opening trajectories differ at '+k);
  assert.deepEqual(t,{pre:s.pre,post:s.pre,afterFlow:s.pre,energy:s.energy,reserve:s.reserve,debit:0,localDebit:0},
    'The unclean arm did not isolate the payment');
  close(s.debit,'Body debit');
  close(s.localDebit,'Local debit');
  close(b.end.energy-a.end.energy,'End balance difference');
  close(u.input-n.input,'Controller input difference');
  assert.ok(u.input>n.input && n.input>0,'No measurable energy cue');
  assert.deepEqual(u.pre.s,n.pre.s,'Modulation already differed before the next sample');
}

// Positive differences point from the second named arm to the first.
// Distances are maxima over corresponding cells in continuous world units.
function compare(a,b){
  const max=(x,y)=>Math.max(...x.map(([px,py],i)=>Math.hypot(px-y[i][0],py-y[i][1])));
  const tension=f=>f.links.map(r=>[r.a,r.i,r.b,r.j,r.tension]);
  const eq=Object.fromEntries(['issued','muscles','impulses','moved','pose','otherPose'].map(k=>[k,same(a[k],b[k])]));
  return {exact:{state:same(a.commands.s,b.commands.s),...eq,tension:same(tension(a),tension(b))},
    drive:a.commands.s.drive-b.commands.s.drive,turn:a.commands.s.turn-b.commands.s.turn,
    maxPosition:{beforeContacts:max(a.moved,b.moved),cleaner:max(a.pose,b.pose),partner:max(a.otherPose,b.otherPose)}};
}

export function cueSummary(event,normal,unclean,cue){
  checkPayment(event,normal,unclean);
  assert.deepEqual(cue.frames[0],unclean.frames[0],'Unclean opening failed to repeat');
  assert.deepEqual(cue.stroke,unclean.stroke);
  assert.deepEqual(cue.external,unclean.external);
  const [n,u,c]=[normal,unclean,cue].map(r=>r.frames[1]);
  assert.deepEqual(c.pre,u.pre,'Cue changed state before sensing completed');
  assert.deepEqual(c.origin,u.origin);
  assert.equal(c.input,n.input);
  for(const k of ['energy','reserve','targetDye'])assert.equal(c.commands[k],u.commands[k],'Cue leaked into '+k);
  const normalVsUnclean=compare(n,u),normalVsCue=compare(n,c),cueVsUnclean=compare(c,u);
  const warnings=['One decision only. The cue can affect both reserve sensing and reward. Later bites and fitness are untested.'];
  if(normalVsUnclean.exact.pose && normalVsUnclean.exact.otherPose)
    warnings.push('There was no measured pose difference to explain.');
  if(!normalVsCue.exact.pose || !normalVsCue.exact.otherPose)
    warnings.push('The cue alone did not reproduce both poses. Local supply and recipient chemistry can still differ.');
  return {actor:event.actor,partner:event.partner,wash:event.tick,decision:n.tick,
    cost:event.cost,paidInput:n.input,unpaidInput:u.input,normalVsUnclean,normalVsCue,cueVsUnclean,warnings};
}

async function main([input,output,...extra]){
  if(!input || !output || extra.length)throw Error('Expected SAMPLE_DIR FRESH_DIR');
  const sample=JSON.parse(await readFile(join(input,'sample.json'),'utf8')),event=sample.selected;
  const id=n=>Number.isSafeInteger(n)&&n>=0;
  if(!event || !id(event.actor)||!id(event.partner)||event.actor===event.partner ||
     event.cleaner?.id!==event.actor || event.target?.id!==event.partner ||
     !id(event.tick)||!event.row||!event.pre||!event.post||!event.afterFlow||
     !(event.cost>0 && event.removed>0 && Number.isFinite(event.cost)))
    throw Error('Expected a measured cleaning event from a wash-at sample');
  const resume=join(input,'before.ngz');
  await mkdir(output);
  const save=(name,data)=>writeFile(join(output,name+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  let rules;
  async function run(mode,cue){
    const host=await startChrome({resume},{intervene:observe});
    try{
      if(![159,160].includes(host.rules)||host.controller!=='adaptive'||host.tick+1!==event.tick)
        throw Error('Expected an R159 or R160 adaptive checkpoint exactly one tick before the selected wash');
      rules ??= host.rules;
      assert.equal(host.rules,rules);
      for(const key of ['seed','scale','rules','tick'])if(sample[key]!==undefined)assert.equal(host[key],sample[key],key);
      const r=await host.intervene({event,mode,cue});
      await save(mode,r);
      return r;
    }finally{await host.dispose()}
  }
  const normal=await run('normal'),unclean=await run('unclean');
  checkPayment(event,normal,unclean);
  const cue=await run('cue',normal.frames[1].input);
  const summary=cueSummary(event,normal,unclean,cue);
  await save('summary',{seed:sample.seed,scale:sample.scale,rules,...summary});
  console.log(summary);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)await main(process.argv.slice(2));
