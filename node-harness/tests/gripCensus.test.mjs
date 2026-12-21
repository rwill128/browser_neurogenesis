import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { digest } from '../../scripts/replay-world.mjs';
import { censusReport,gripCensus } from '../gripCensus.mjs';

const link=(a,b,flow,i=0,scrubB=0)=>({a,b,i,j:i,flow,scrubB,scrubA:0});
function fixture(frames,held=[],kin={}){
  const pass={hits:0,consider(){this.hits++}},living=new Map();
  function body(id){
    return {id,observation:{tick:0,ancestors:[]},creatureEnergy:100,
      massPoints:Array.from({length:4},(_,slot)=>({nodeType:slot?NodeType.SWIMMER:NodeType.PHOTOSYNTHETIC,
        localReserve:25,localPower:1,thorn:true})),...kin[id],
      reproduce(){
        this.creatureEnergy-=40;
        return [{...body(living.size),parentBodyId:this.id,creatureEnergy:30}];
      }};
  }
  for(let i=0;i<12;i++)living.set(i,body(i));
  function links(rows,old=[]){
    return rows.map(r=>{
      const a=living.get(r.a),b=living.get(r.b),p=a.massPoints[r.i],q=b.massPoints[r.j];
      const site=old.find(l=>l.p===p && l.q===q);
      if(site){
        Object.assign(site.row,r,{age:site.row.age+1});
        return site;
      }
      if(old.length || rows!==held)pass.consider(a,p,b,q);
      return {a,b,p,q,row:{...r,age:1}};
    });
  }
  pass.links=links(held);
  return {rules:158,tick:50,seed:103,scale:2,births:0,deaths:0,living,population:[...living.values()],
    state:{claspPass:pass,nextSoftBodyId:living.size},get clasps(){return pass.links.map(l=>l.row)},
    step(){
      const frame=frames[this.tick++-50];
      for(const [a,b] of frame.hits??[])pass.consider(living.get(a),null,living.get(b),null);
      for(const parent of frame.births??[]){
        const [child]=living.get(parent).reproduce();
        child.observation.tick=this.tick;
        living.set(child.id,child);this.population.push(child);
        this.state.nextSoftBodyId++;this.births++;
      }
      pass.links=links(frame.rows??[],pass.links);
    }};
}
const survey=w=>gripCensus(w,{ticks:3,parallel:false});

test('first eligible opposition wins by tick then IDs, preserving held and later encounters',async()=>{
  const prior=[link(8,9,1),link(9,8,.5,1)];
  const w=fixture([
    {hits:[[0,1],[1,0],[10,11]],rows:[...prior,link(4,5,1)]},
    {rows:[link(0,1,.5,0,.25),link(2,3,1)]},
    {rows:[link(2,3,1),link(3,2,1,1),link(0,1,.5),link(1,0,.125,1),link(4,5,1),link(4,5,-1,1)]},
  ],prior,{1:{pollenParentId:0},2:{observation:{tick:1,ancestors:[{id:31}]}},3:{parentBodyId:31}});
  const raw=await survey(w),r=censusReport(raw),s=r.selected;
  assert.deepEqual([s.actor,s.partner,s.firstHit,s.start,s.tick],[0,1,51,52,53]);
  assert.equal(r.kin,'direct');
  assert.equal(r.bins.new.otherRecent.opposing,1);
  assert.equal(r.bins.new.all.disk,4);
  assert.equal(r.bins.new.all.attached,3);
  assert.equal(r.bins.new.all.eligible,3);
  assert.equal(r.bins.new.all.eligibleOpposing,2);
  assert.equal(r.bins.new.all.opposing,2);
  assert.equal(r.bins.new.all.transfer,3);
  assert.equal(r.bins.new.all.clean,1);
  assert.equal(r.bins.new.all.both,1);
  assert.equal(r.bins.held.all.opposing,1);
  assert.equal(r.bins.later.all.opposing,1);
  assert.equal(s.controls.exchange.actor,2);
  assert.equal(s.controls.opposing.actor,2);
  assert.equal(s.controls.cleaning,null);
  assert.equal(s.sites[1].right.kind,'SWIMMER');
  const c=raw.pairs.find(c=>c.a===0);
  assert.equal(c.episodes[0].receivers.PHOTOSYNTHETIC.energy,.5);
  assert.deepEqual(r.receivers.new.SWIMMER,{siteTicks:2,energy:1.125,activitySum:2});
  assert.deepEqual(r.receivers.later.PHOTOSYNTHETIC,{siteTicks:1,energy:1,activitySum:1});
  assert.equal(c.episodes[0].cleanA,.25);
  assert.equal(c.episodes[0].cleanB,0);
  assert.ok(c.episodes[0].openAtEnd);
  assert.equal(c.diskTicks,3);
  assert.equal(w.state.claspPass.hits,10);
});

test('a direct birth reverses one persistent site and the pair net, matching only nonbirth ticks',async()=>{
  const row=v=>[link(0,1,v),link(1,0,.125,1)];
  const w=fixture([{rows:row(.5)},{rows:row(-.25),births:[0]},{rows:row(-.4)}],row(.51));
  const original=w.living.get(0).reproduce;
  const raw=await survey(w),r=censusReport(raw);
  assert.equal(w.living.get(0).reproduce,original);
  assert.equal(r.selected,null);
  assert.equal(r.directBirths,1);
  assert.deepEqual(raw.payments,[{tick:52,id:0,total:40,grant:30,overhead:10,before:100,after:60,children:[12]}]);
  assert.deepEqual(r.matches.net,{birth:1,close:1,unmatched:0,reversed:1,controlReversed:0});
  assert.equal(r.matches.site.birth,2);
  assert.equal(r.matches.site.reversed,1);
  assert.deepEqual(r.reversals.site,{payments:1,paymentsWithFlip:1,pairsWithFlip:1,towardPayer:1,bothPaid:0});
  const [change]=raw.changes.net;
  assert.equal(change.prior,.375);assert.equal(change.flow,-.375);
  assert.equal(change.control.tick,51);
  assert.equal(raw.pairs[0].episodes[0].opposingTicks,1);
});

test('replacement sites cannot invent physical reversals, stops count separately, and same-step newborns cannot qualify',async()=>{
  const w=fixture([
    {rows:[link(0,1,-1,1)],births:[1]},
    {rows:[link(0,1,0,1)]},
    {rows:[link(0,13,.25),link(13,0,.125,1)],births:[0]},
  ],[link(0,1,.5)]);
  const r=censusReport(await survey(w));
  assert.equal(r.selected,null);
  assert.equal(r.transitions.site.birth.reversed,0);
  assert.equal(r.transitions.site.other.stopped,1);
  assert.equal(r.transitions.net.birth.reversed,1);
  assert.equal(r.matches.net.unmatched,1);
  assert.equal(r.bins.new.all.opposing,1);
  assert.equal(r.bins.new.all.eligibleOpposing,0);
});

test('prior signed magnitude determines the control, never the resulting reversal',async()=>{
  const rows=f=>[link(0,1,f)];
  const w=fixture([{rows:rows(1)},{rows:rows(-1),births:[1]},{rows:rows(.99)},{rows:rows(-1)}],rows(.9));
  const raw=await gripCensus(w,{ticks:4,parallel:false}),r=censusReport(raw);
  const {control}=raw.changes.site[0];
  assert.equal(control.tick,54);
  assert.equal(control.prior,.99);
  assert.equal(r.matches.site.controlReversed,1);
});

test('recent documented kinship and exploratory shared roots remain independent',async()=>{
  const w=fixture([{rows:[link(0,1,1),link(1,0,1,1),link(2,3,.1)]},{},{}],[],{
    0:{lineageRootId:0},1:{lineageRootId:0},
    2:{lineageRootId:7,pollenParentId:9},3:{lineageRootId:8,parentBodyId:9}
  });
  const r=censusReport(await survey(w));
  assert.equal(r.kin,'unknown');
  assert.equal(r.bins.new.direct.transfer,1);
  assert.deepEqual(r.newByRoot.same,{disk:1,attached:1,transfer:1,opposing:1});
  assert.deepEqual(r.newByRoot.different,{disk:1,attached:1,transfer:1,opposing:0});
});

test('a failed step restores the original contact and reproduction methods',async()=>{
  const w=fixture([]),pass=w.state.claspPass;
  const orig=w.population[0].reproduce,hit=pass.consider;
  w.step=()=>{throw Error('stop')};
  await assert.rejects(survey(w),/stop/);
  assert.equal(w.population[0].reproduce,orig);
  assert.equal(pass.consider,hit);
});

test('real census including physics contacts leaves exact checkpoint bytes unchanged',async t=>{
  const config={seed:1321,scale:2,rules:158,controller:'adaptive',habitat:'archipelago',gpu:false};
  const w=await createBasin(config),other=await createBasin(config);
  t.after(()=>{w.dispose();other.dispose()});
  const r=censusReport(await gripCensus(w,{ticks:180,parallel:false}));
  for(let i=0;i<180;i++)other.step();
  assert.ok(r.bins.new.all.attached);
  assert.equal(await digest(w),await digest(other));
});

test('shared living children at opening define the cohort even when no one meets',async()=>{
  const w=fixture([
    {hits:[[0,1],[1,0],[0,5]],rows:[link(0,1,.2,0,.01)],births:[0]},
    {hits:[[0,12],[3,1]]},
    {rows:[link(1,0,.3,0,.02)]}
  ],[link(2,3,.1)],{
    6:{parentBodyId:0,pollenParentId:1},7:{parentBodyId:1,pollenParentId:0},
    8:{parentBodyId:2,pollenParentId:3},9:{parentBodyId:4,pollenParentId:5},
    10:{parentBodyId:0},11:{parentBodyId:1,pollenParentId:400}
  });
  const raw=await survey(w);
  assert.deepEqual(censusReport(raw).coParents,{
    pairs:3,held:['2/3'],adults:2,
    joint:{contacts:1,attached:1,flow:1,wash:1},
    other:{contacts:2,attached:0,flow:0,wash:0}
  });
  delete raw.opening;
  assert.equal(censusReport(raw).coParents,undefined);
});
