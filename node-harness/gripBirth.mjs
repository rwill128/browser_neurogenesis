import assert from 'node:assert/strict';
import { RESPONSE_RULES } from '../sim-server/public/full-sim/js/classes/membraneResponse.mjs';
import { isDeepStrictEqual } from 'node:util';

// Serialized by Playwright into an isolated, disposable world. Pay for the
// original brood, then defer just the chosen part of its liquid bill until
// the last grip settles, still before any newborn enters the population.
export async function gripBirth(w,{parent,partner,mode='actual',parallel=true}) {
  const valid=id=>Number.isSafeInteger(id) && id>=0 && w.living.has(id);
  if(!(w.rules>=155) || parent===partner || !valid(parent) || !valid(partner) ||
     !['actual','late','half','lateGrant','lateOverhead','skip'].includes(mode))
    throw Error('Expected a living pair in rules 155+ and a valid payment treatment.');
  const body=w.living.get(parent), other=w.living.get(partner);
  const grid=w.state.spatialGrid, pass=w.state.claspPass;
  const pair=(a,b)=>a===body && b===other || a===other && b===body;
  const routes=()=>pass.links.filter(l=>pair(l.a,l.b));
  const opening=routes();
  if(!opening.length)throw Error('Expected a grip in the tick before delivery.');
  if(grid.omitExchange || grid.omitClasp || grid.omitCleaning)throw Error('Existing grip intervention.');
  if(parallel){
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2))throw Error('Parallel water unavailable');
  }
  const root=parallel?'./full-sim/js/':'../sim-server/public/full-sim/js/';
  const {poreGate,RESPONSE_RULES}=await import(root+'classes/membraneResponse.mjs');
  const {settleLocal}=await import(root+'engine/localEnergy.mjs');
  const snap=b=>({id:b.id,energy:b.creatureEnergy,capacity:b.currentMaxEnergy,
    provisions:b.provisions?.held??0,reserves:b.massPoints.map(p=>p.localReserve??null)});
  const both=()=>[snap(body),snap(other)];
  const tick=w.tick+1;
  const r={seed:w.seed,scale:w.scale,rules:w.rules,tick,parent,partner,mode,opening:both(),
    prior:opening.map(l=>({...l.row})),preExchange:[]};
  const restore=[];
  function hook(o,k,f){
    const prior=Object.getOwnPropertyDescriptor(o,k);
    Object.defineProperty(o,k,{value:f,configurable:true});
    restore.push(()=>prior?Object.defineProperty(o,k,prior):delete o[k]);
  }
  const reproduce=body.reproduce, finish=pass.finish;
  let brood;
  try{
    hook(body,'reproduce',function(opts){
      if(brood || w.tick!==tick)throw Error('Unexpected reproduction attempt.');
      r.preBirth=snap(body);
      brood=mode==='skip'?[]:reproduce.call(this,opts);
      if(!brood.length && mode!=='skip')throw Error('No direct birth on this tick.');
      r.afterBirth=snap(body);
      const total=r.preBirth.energy-body.creatureEnergy;
      const grant=brood.reduce((sum,c)=>sum+c.creatureEnergy,0), overhead=total-grant;
      const deferred=mode==='late'?total:mode==='half'?total/2:
        mode==='lateGrant'?grant:mode==='lateOverhead'?overhead:0;
      if(!Number.isFinite(total) || !(overhead>=0) || mode!=='skip' && !(grant>0))
        throw Error('Invalid birth payment.');
      r.draw={total,grant,overhead,deferred};
      if(deferred)body.creatureEnergy=mode==='late'?r.preBirth.energy:body.creatureEnergy+deferred;
      r.afterControl=snap(body);
      return brood;
    });
    hook(grid,'omitExchange',(a,b,p,q)=>{
      if(pair(a,b)){
        const entry={a:a.id,b:b.id,p:p.localReserve,q:q.localReserve,
          stockA:a.creatureEnergy,stockB:b.creatureEnergy};
        if(w.rules>=RESPONSE_RULES){
          // The solver has computed permeability and tension. Its gate
          // depends on the post-settlement gradient, and may now reverse.
          const l=opening.find(l=>l.a===a&&l.p===p&&l.b===b&&l.q===q);
          if(!l)throw Error('Changed grip endpoints.');
          entry.base=l.row.conductance;
          entry.gate=poreGate(a,p,b,q);
          entry.bias=[p.poreBias??0,q.poreBias??0];
          entry.fill=[p.localReserve/(a.currentMaxEnergy/a.massPoints.length),
            q.localReserve/(b.currentMaxEnergy/b.massPoints.length)];
        }
        r.preExchange.push(entry);
      }
      return false;
    });
    hook(pass,'finish',function(...args){
      if(!brood || r.paid)throw Error('Expected direct reproduction before the grip pass.');
      r.beforeClasp=both();
      const result=finish.apply(this,args);
      r.afterClasp=both();
      const cost=r.draw.deferred;
      if(cost){
        if(!(body.creatureEnergy>cost))throw Error('Insufficient reserve to pay the deferred bill.');
        body.creatureEnergy-=cost;
        settleLocal(body);
      }
      r.paid=both();
      return result;
    });
    w.step();
  }finally{for(const undo of restore.reverse())undo()}
  if(parallel){await w.fluid.settled();if(!w.fluid.solver)throw Error('WebGPU lost')}
  const current=routes();
  if(!r.paid || w.tick!==tick || w.living.get(parent)!==body || w.living.get(partner)!==other ||
     current.length!==opening.length || current.some((l,i)=>l!==opening[i]) || r.preExchange.length!==current.length)
    throw Error('Expected the same physical grips for the entire birth tick.');
  r.child=brood.map(c=>{
    if(w.living.get(c.id)!==c || c.parentBodyId!==parent || c.observation.tick!==tick)
      throw Error('Missing direct admission.');
    const {x,y}=c.getAveragePosition();
    return {...snap(c),x,y};
  });
  r.rows=current.map(l=>({...l.row}));
  const focal=id=>id===parent || id===partner;
  r.external=w.clasps.filter(x=>focal(x.a)!==focal(x.b)).map(x=>({...x}));
  r.totals=[w.births,w.deaths,w.population.length];
  return r;
}

// Compare the same physical routes. Orientation in a raw row follows the
// initiating cell, which can differ even between two links of this pair.
export function birthReport({actual:a,repeat,late,half,lateGrant,lateOverhead,skip}){
  assert.deepEqual(repeat,a,'Actual birth measurements failed to repeat.');
  const regulated=a.rules>=RESPONSE_RULES;
  const shape=r=>r.rows.map(({a,b,i,j,age,tension,match,conductance},n)=>[a,b,i,j,age,tension,match,
    ...(regulated ? [r.preExchange[n].base,r.preExchange[n].bias] : [conductance])]);
  const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9*Math.max(1,Math.abs(y)),'Unbalanced birth payment.');
  const signed=row=>row.a===a.parent?row.flow:-row.flow;
  const flows={prior:a.prior.map(signed)},gates={};
  for(const [mode,r] of Object.entries({actual:a,late,half,lateGrant,lateOverhead,skip})){
    assert.equal(r.mode,mode);
    for(const k of ['seed','scale','rules','tick','parent','partner','opening','prior','preBirth'])
      assert.deepEqual(r[k],a[k],mode+' changed '+k);
    assert.deepEqual(shape(r),shape(a),mode+' altered the grip geometry or conductance.');
    const {grant,overhead,total,deferred}=r.draw;
    if(mode==='skip'){
      assert.equal(r.child.length,0);
      assert.equal(total,0);
    }else{
      assert.ok(r.child.length);
      for(const k of ['afterBirth','child','totals'])assert.deepEqual(r[k],a[k],mode+' changed '+k);
      close(r.child.reduce((s,c)=>s+c.energy,0),grant);
    }
    close(total,grant+overhead);
    close(total,r.preBirth.energy-r.afterBirth.energy);
    close(deferred,({actual:0,late:total,half:total/2,lateGrant:grant,lateOverhead:overhead,skip:0})[mode]);
    close(r.afterControl.energy-r.afterBirth.energy,deferred);
    close(r.afterClasp[0].energy-r.paid[0].energy,deferred);
    close(r.paid[0].reserves.reduce((s,v)=>s+v,0),r.paid[0].energy);
    if(regulated)gates[mode]=[];
    for(const [n,row] of r.rows.entries()){
      const site=r.preExchange[n], direct=row.a===a.parent;
      assert.deepEqual([site.a,site.b,row.age],[row.a,row.b,r.prior[n].age+1]);
      if(regulated){
        const left=r.beforeClasp[direct?0:1],right=r.beforeClasp[direct?1:0];
        assert.deepEqual(site.fill,[site.p/(left.capacity/left.reserves.length),
          site.q/(right.capacity/right.reserves.length)]);
        const sign=Math.sign(site.fill[0]-site.fill[1]);
        assert.ok(site.bias.length===2 && site.bias.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
        assert.equal(site.gate,(1+Math.min(0,sign*site.bias[0]))*(1-Math.max(0,sign*site.bias[1])));
        assert.ok(Number.isFinite(site.base)&&site.base>=0);
        assert.equal(row.conductance,site.base*site.gate);
        gates[mode].push({parent:site.fill[direct?0:1],partner:site.fill[direct?1:0],factor:site.gate});
      }
      close(site.p-row.flow,r.afterClasp[direct?0:1].reserves[row.i]);
      close(site.q+row.flow,r.afterClasp[direct?1:0].reserves[row.j]);
    }
    flows[mode]=r.rows.map(signed);
  }
  return {tick:a.tick,parent:a.parent,partner:a.partner,children:a.child.map(c=>c.id),grant:a.draw.grant,
    overhead:a.draw.overhead,positiveFrom:a.parent,sites:a.rows.map(r=>r.a===a.parent?
      {parent:r.i+1,partner:r.j+1}:{parent:r.j+1,partner:r.i+1}),flows,
    ...(regulated && {gates}),
    delayedMatchesSkip:['beforeClasp','afterClasp','preExchange','rows','external']
      .every(key=>isDeepStrictEqual(late[key],skip[key]))};
}
