import assert from 'node:assert/strict';
import {test} from 'node:test';
import {networkReport,treatments,sharedMeals,seedShares} from '../../scripts/grip-network-trial.mjs';

test('shared seeds require the same embryo even among identical siblings',()=>{
  const r=fixture().runs.open;
  const a={id:0,tick:601,site:0,seed:0,opening:null,parent:77,donor:55,release:600,formed:601,coat:.32,
    gain:31,after:5,power:1,match:.92};
  const b={...a,id:1,site:1,gain:5,after:0};
  r.seedMeals=[a,b];
  assert.equal(seedShares(r).shared,1);
  assert.deepEqual(seedShares(r).sums,[31,5,0]);
  b.seed=1;assert.equal(seedShares(r).shared,0);
  b.seed=0;b.donor=9;assert.throws(()=>seedShares(r));
  b.donor=55;b.gain=6;assert.throws(()=>seedShares(r));
});

test('co-feeding requires the same particle, and shrinkage is independent of mouth yield',()=>{
  const r=fixture().runs.open;
  const bite={particle:8,id:0,site:0,opening:17,key:20,age:90,power:.8,tick:601,before:10,after:5,gain:3,remains:true};
  const second={...bite,id:1,site:1,before:5,after:0,gain:5,tick:602};
  r.bites=[bite,second];
  assert.deepEqual(sharedMeals(r).shared[0].portions,[3,5,0]);
  second.particle++;
  assert.equal(sharedMeals(r).shared.length,0);
  second.particle--;second.before=6;assert.throws(()=>sharedMeals(r));
  second.before=5;second.gain=6;assert.throws(()=>sharedMeals(r));
});

function fixture(){
  const trace={from:600,to:1200,flows:[
    [601,1,0,0,0,-.1],[601,0,1,1,1,.2],[601,1,2,2,0,.3],
    [601,0,3,9,0,.4],[601,7,3,5,0,-.38],[601,6,2,8,0,.2],
    [602,1,0,0,0,.4],[602,1,2,2,0,.32],
  ],payments:[[601,1,0,0,0,.2,.1],[601,1,1,0,1,.1,.05],[601,0,1,1,1,.08,.04]]};
  const ids=[0,1,2],runs={};
  const pose=()=>ids.map((id,site)=>({id,x:0,y:5,energy:7,cells:[{site,power:1,reserve:4}]}));
  for(const [name,quiet] of Object.entries(treatments(trace,ids))){
    const stopWash=name==='dry',frames=[];
    for(const tick of [601,602]){
      const links=[];
      for(const [t,a,i,b,j,amount] of trace.flows){
        if(t!==tick||a>2&&b>2)continue;
        const off=quiet.some(([x,y])=>a===x&&b===y||b===x&&a===y);
        const pay=(u,v)=>off&&stopWash?0:trace.payments.find(([t,x,k,y])=>t===tick&&u===x&&v===y&&k===i)?.[6]??0;
        links.push({a,i,b,j,flow:off&&!stopWash?0:amount,scrubA:pay(b,a),scrubB:pay(a,b)});
      }
      frames.push({tick,animals:pose(),links,work:[{site:2,x:3,y:4},{site:1,x:5,y:12}]});
    }
    runs[name]={ids,from:600,to:602,quiet,stopWash,affected:quiet.map(()=>1),frames,start:pose(),
      sites:[{id:0},{id:1},{id:2,slot:0,type:5,first:600}]};
  }
  return {trace,runs};
}

test('oriented totals, two washes on one tick, external comparison and a renumbered motor',()=>{
  const {runs,trace}=fixture();
  runs.open.sites.push({id:2,first:602,type:2});
  runs.open.frames[1].animals[2].cells.unshift({site:3,power:0,reserve:0});
  runs.open.frames[1].work.push({site:3,x:10,y:1});
  runs.dry.frames[1].animals[2]=null;
  runs.up.frames[1].work[0].x=0;
  const r=networkReport(runs,trace,1);
  assert.deepEqual(r.arms.other.quiet,[[5,7]]);
  const t=r.arms.open.totals[2];
  assert.equal(t.up,.1+.2);
  assert.equal(t.upBack,.4);
  assert.equal(t.down,.3+.32);
  assert.deepEqual([t.strokes,t.impulse,t.present],[2,10,2]);
  assert.deepEqual(r.arms.open.changes[2].appeared,[{tick:602,site:3,kind:2}]);
  assert.equal(r.arms.up.first.impulse,602);
  assert.equal(r.arms.up.first.reserve,null);
  assert.equal(r.arms.dry.first.alive,602);
  assert.equal(r.arms.dry.totals[2].alive,1);
  assert.deepEqual(r.washBack,{ticks:1,cost:.2+.1});
});

test('missing controls, stale sites, treatment leaks and altered open transfers fail',()=>{
  for(const change of [
    r=>r.up.frames[0].links[0].flow=1,r=>r.dry.frames[0].links[0].scrubB=.5,
    r=>r.open.frames[0].links[0].flow=.1,r=>r.open.frames[0].links[1].scrubA=.7,
    r=>r.down.frames[1].tick++,r=>r.other.affected[0]=0,r=>r.both.quiet.pop(),
    r=>r.both.sites[2].first++,r=>r.open.sites[2].type=1,r=>r.up.start[0].energy++,
    r=>r.open.frames[1].work[0].x=NaN,
  ]){
    const {runs,trace}=fixture();change(runs);assert.throws(()=>networkReport(runs,trace,1));
  }
  assert.throws(()=>treatments({from:0,flows:[]},[0,1,2]));
});

test('both filmed meals agree with the corresponding seed traces and the cost of washing',
  {skip:!process.env.GRIP_MEAL},async()=>{
  const {readFile}=await import('node:fs/promises');
  const {gunzipSync}=await import('node:zlib');
  const {join}=await import('node:path');
  const dir=process.env.GRIP_MEAL;
  const runs={};
  for(const n of ['open','up','down','dry','other','both'])
    runs[n]=JSON.parse(gunzipSync(await readFile(join(dir,'seeds',n+'.json.gz'))));
  const trace=JSON.parse(gunzipSync(await readFile(join(dir,'../grips419/big/world/transfers-6600.json.gz'))));
  const {arms,washBack}=networkReport(runs,trace,1);
  assert.equal(washBack.ticks,250);
  assert.equal(washBack.cost,4.672464463699954);
  for(const [n,file] of [['open','normal'],['dry','unclean']]){
    const r=runs[n],result=arms[n],seed=result.seeds.meals[1];
    assert.equal(result.seeds.shared,1);
    assert.deepEqual([seed.origin.parent,seed.origin.donor,seed.origin.formed],[7981,8864,6163]);
    assert.equal(seed.end,0);
    const clip=JSON.parse(await readFile(join(dir,'marked',file+'.json'),'utf8'));
    assert.equal(clip.samples.length,72);
    const bites=r.seedMeals.filter(b=>b.seed===1);
    for(const [i,f] of clip.samples.entries()){
      assert.equal(f.tick,6284+i);
      const parts=bites.filter(b=>b.tick<=f.tick),last=parts.at(-1);
      const mouth=f.exchange.mouth,s=mouth.seed;
      assert.equal(mouth.cells,r.frames[f.tick-r.from-1].animals[0].cells.length);
      if(!last){assert.equal(s,undefined);continue}
      assert.equal(s.initial,seed.start);
      assert.equal(s.remaining,last.after);
      assert.equal(s.last.tick,last.tick);
      assert.equal(s.last.id,last.id);
      assert.equal(s.last.gain,last.gain);
      const totals=new Map();
      for(const p of parts)totals.set(p.id,(totals.get(p.id)??0)+p.gain);
      assert.deepEqual(s.portions,[...totals]);
    }
  }
  assert.deepEqual(arms.open.changes[0].appeared.map(p=>[p.tick,p.kind]),[[6344,4]]);
  assert.deepEqual(arms.dry.changes[0].appeared,[]);
  assert.equal(arms.open.totals[513].strokes,261);
  assert.equal(arms.dry.totals[513].strokes,247);
});
