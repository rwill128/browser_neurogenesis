import test from 'node:test';
import assert from 'node:assert/strict';
import { gripExposure,exposureReport,exposureControls } from '../gripExposure.mjs';
import { summarizeVenom,verifyVenom } from '../../scripts/grip-venom.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { digest } from '../../scripts/replay-world.mjs';

// Only fixture the solver's readout. All power and activity functions are real.
const contact=(a,b,before,after,dose='dyeLoad',fields={})=>({a,b,before,after,dose,...fields});
function fixture(frames,initial=[],family={}) {
  const pass={links:[],count:0,consider(){this.count++}}, grid={paid:0,observePartnerWound(a,b,p,q,removed){this.paid+=removed}};
  const stock=new Map(), animal=id=>{
    if(!stock.has(id))stock.set(id,{id,currentMaxEnergy:100,creatureEnergy:85,massPoints:[],
      observation:{tick:0,ancestors:[]},...family[id]});
    return stock.get(id);
  };
  function link(row){
    const {a,b}=row;
    function tissue(id,slot){
      const body=animal(id);
      return body.massPoints[slot]??={radius:1,localPower:1,localReserve:75,cleaning:1,nodeType:5};
    }
    return {a:animal(a),p:tissue(a,row.i??0),b:animal(b),q:tissue(b,row.j??0)};
  }
  pass.links=initial.map(link);
  return {rules:158,living:stock,state:{nextSoftBodyId:100,claspPass:pass,spatialGrid:grid},tick:50,population:[],step(){
    const frame=frames[this.tick++-50];
    for(const [a,b] of frame.hits??[])pass.consider(animal(a),{},animal(b),{});
    for(const [a,b,amount] of frame.injections??[]){
      const r=link({a,b});
      if(!grid.omitVenom?.(r.a,r.b,r.p,r.q))r.q.venomLoad=(r.q.venomLoad??0)+amount;
      grid.observeVenom?.(r.a,r.b,r.p,r.q,amount,amount);
    }
    for(const [a,b,removed,thorn=false] of frame.harms??[]){
      const r=link({a,b});
      grid.observePartnerWound(r.a,r.b,r.p,r.q,removed,thorn?0:removed*.9,thorn);
    }
    pass.links=[];
    this.clasps=[];
    for(const c of frame.links??[]){
      const l=link(c),{a,p,b,q}=l;pass.links.push(l);
      if(!c.age)pass.consider(a,p,b,q);
      const amount=c.before-c.after;
      const [left,x,right,y]=c.reverse?[b,q,a,p]:[a,p,b,q];
      q[c.dose]=c.before;
      if(c.power!==undefined)q.localPower=c.power;
      assert.equal(grid.omitCleaning(left,right,x,y),undefined);
      q[c.dose]=c.after;
      p.localReserve-=2*amount;
      assert.equal(grid.omitExchange(left,right,x,y),undefined);
      const row={a:left.id,b:right.id,i:left.massPoints.indexOf(x),j:right.massPoints.indexOf(y),
        age:c.age??1,scrubB:c.reverse?0:amount,scrubA:c.reverse?amount:0,flow:c.flow??0};
      this.clasps.push(row);
      grid.observeClasp(row,left,x,right,y);
    }
  }};
}

test('onset, release, overlapping same-pair hits, new and held encounters remain distinct',async()=>{
  const f=fixture([
    {hits:[[0,1],[3,4]],harms:[[4,3,2],[3,4,1],[2,1,1,true]],links:[contact(1,2,.81,.71),contact(8,9,.9,.2,'dyeLoad',{age:2})]},
    {harms:[[2,1,2],[2,1,1],[9,8,1]],links:[contact(1,2,.7,.6,'dyeLoad',{age:2,flow:1})]},
    {harms:[[1,2,3,true],[8,9,1]],links:[]},
    {links:[contact(1,2,1,0)]},
  ],[{a:8,b:9}],{2:{pollenParentId:1},8:{parentBodyId:7},9:{parentBodyId:7}});
  const raw=await gripExposure(f,{ticks:4,parallel:false}),r=exposureReport(raw);
  assert.equal(f.state.spatialGrid.paid,12);
  assert.equal(f.state.claspPass.count,4);
  assert.equal(r.bins.new.all.disk,3);assert.equal(r.bins.new.all.attached,1);
  assert.equal(r.bins.new.all.injuryAny,2);assert.equal(r.bins.new.all.injuryHeld,1);
  assert.equal(r.bins.new.all.injuryRelease,1);assert.equal(r.bins.new.all.injuryOnset,1);
  assert.equal(r.bins.new.parentChild.reattached,1);
  assert.equal(r.bins.held.sharedParent.injuryRelease,1);
  assert.equal(r.bins.new.direct.restored,1);
  assert.equal(r.focal.first.wounds,3);
  assert.equal(r.focal.first.firstReleaseWound.tick,53);
  assert.equal(r.focal.first.openAtEnd,false);
  assert.equal(r.focal.later.openAtEnd,true);
  assert.equal(r.selected.tick,51);
  assert.equal(r.selected.actor,1);
  assert.equal(f.state.spatialGrid.omitCleaning,undefined);
});

test('lowest cleaner then recipient breaks a tie and subsequent larger gain is ignored',async()=>{
  const f=fixture([
    {links:[contact(4,2,.85,.76),contact(3,7,.8,.74),contact(3,6,.81,.79,'dyeLoad',{i:1})]},
    {links:[contact(1,0,1,0)]},
  ]);
  const raw=await gripExposure(f,{ticks:2,parallel:false});
  const r=exposureReport(raw);
  assert.deepEqual([r.selected.actor,r.selected.partner,r.selected.tick],[3,6,51]);
  assert.equal(raw.largest.actor,1);
  assert.equal(r.bins.new.all.openAtEnd,1);
  assert.equal(r.bins.new.all.restored,4);
});

test('venom at fixed current power may clear only in the supplemental new-power calculation',async()=>{
  const f=fixture([{injections:[[3,5,1]],links:[contact(3,5,1,.9,'venomLoad',{power:0})]},{}]);
  const raw=await gripExposure(f,{ticks:2,parallel:false,traceVenom:true}),r=exposureReport(raw);
  assert.equal(r.bins.new.all.restored,0);
  assert.equal(r.bins.new.all.projectedRestored,1);
  assert.equal(r.primaryFound,false);assert.equal(r.selected,null);
  const [dose]=raw.venom.doses,[injection]=raw.venom.injections;
  assert.equal(injection.victim.serial,dose.target.serial);
  assert.equal(injection.attacker.serial,dose.cleaner.serial);
  assert.equal(injection.pre,0);assert.equal(injection.post,dose.pre.venomLoad);
  assert.equal(dose.nextEnd.tick,52);assert.equal(dose.nextEnd.venomLoad,.9);
  assert.equal(dose.nextEnd.localPower,0);
  assert.equal(f.living.get(5).massPoints[0].localPower,0);
});

test('a scrub on the final tick has no next-tick observation',async()=>{
  const f=fixture([{links:[contact(3,5,1,.9,'venomLoad')]}]);
  const {venom}=await gripExposure(f,{ticks:1,parallel:false,traceVenom:true});
  assert.equal(venom.doses[0].nextEnd,null);
  assert.equal(summarizeVenom(venom)[0].observedNext,0);
});

test('only a positive gain can be the fallback and the first meeting is distinct from later grips',async()=>{
  const f=fixture([
    {links:[contact(4,2,.4,.3),contact(6,7,.4,.2)]},
    {links:[]},
    {links:[contact(4,2,1,0)]},
  ]);
  const raw=await gripExposure(f,{ticks:3,parallel:false}),r=exposureReport(raw);
  assert.equal(r.primaryFound,false);assert.equal(r.selected.actor,6);
  assert.equal(r.selected.tick,51);assert.equal(r.bins.new.all.restored,0);
  assert.equal(r.bins.new.all.gain,2);
  assert.deepEqual(raw.restorations.map(x=>[x.tick,x.start,x.episode,x.actor,x.partner,x.restored,x.projected]),
    [[53,53,2,4,2,true,true]]);
});

test('opportunities exclude wound-only pairs, held pairs and root-only kinship',async()=>{
  const f=fixture([{hits:[[0,1],[1,0],[2,3],[4,5]],harms:[[0,1,1],[6,7,2],[8,9,4]]}],
    [{a:8,b:9}],{
      0:{parentBodyId:12},1:{pollenParentId:12},
      2:{lineageRootId:50},3:{lineageRootId:50},
      4:{observation:{tick:0,ancestors:[{id:31}]}},5:{pollenParentId:31},
      7:{parentBodyId:6},
    });
  const {bins}=exposureReport(await gripExposure(f,{ticks:1,parallel:false}));
  assert.equal(bins.new.all.pairs,4);
  assert.equal(bins.new.all.disk,3);
  assert.equal(bins.new.all.injuryDisk,1);
  assert.equal(bins.new.all.injuryAny,2);
  assert.equal(bins.new.parentChild.woundOnly,1);
  assert.deepEqual(['direct','otherRecent','unknown'].map(k=>bins.new[k].disk),[1,1,1]);
  assert.equal(bins.held.all.woundOnly,0);
  assert.equal(bins.held.all.injuryRelease,1);
});

test('verification includes both directions of a focal grip and disjoint same-tick services',async()=>{
  const frames=[{links:[
    contact(2,3,1,.7,'dyeLoad',{reverse:true,flow:.5}),contact(3,2,.02,.01,'dyeLoad',{i:1,j:1}),
    contact(1,2,.1,.01,'dyeLoad',{flow:-1,j:2}),contact(4,5,.2,.1),contact(5,4,0,0,'dyeLoad',{i:1,j:1,flow:.4}),
    contact(7,6,.2,.1,'dyeLoad',{flow:-.2}),
  ]}];
  const options={ticks:1,parallel:false};
  const {primary}=await gripExposure(fixture(frames),options);
  assert.equal(primary.received,.5);
  const {replay,replayLinks}=await gripExposure(fixture(frames),{...options,inspect:primary});
  assert.deepEqual(replay,primary);
  const {links,controls}=exposureControls(primary,replayLinks);
  assert.equal(links.length,2);
  assert.deepEqual(controls.joint,{actor:4,partner:5,clean:.1,received:.4});
  assert.deepEqual(controls.cleaning,controls.joint);
  assert.deepEqual(controls.exchange,controls.joint);
  assert.equal(exposureControls(primary,links).controls.joint,null);
});

test('venom replay identifies expressed thorns and accounts for reinjection and a new cleaner',async()=>{
  const cell=nodeType=>({radius:1,localPower:1,localReserve:75,cleaning:1,nodeType,thorn:true});
  const make=()=>fixture([
    {injections:[[0,2,.5]],links:[contact(1,2,.5,.25,'venomLoad')]},
    {injections:[[0,2,.25]],links:[contact(3,2,.5,.25,'venomLoad',{reverse:true})]},
    {},
  ],[],{
    0:{massPoints:[cell(NodeType.PREDATOR)]},1:{massPoints:[cell(NodeType.PHOTOSYNTHETIC)]},
    2:{massPoints:[cell(NodeType.SWIMMER)]},
  });
  const raw=await gripExposure(make(),{ticks:3,parallel:false});
  const replay=await gripExposure(make(),{ticks:3,parallel:false,traceVenom:true});
  const report=verifyVenom(raw,replay);
  assert.equal(report.injections[0].attacker.kind,'THORN');
  assert.equal(report.doses[0].cleaner.kind,'PHOTOSYNTHETIC');
  assert.equal(report.doses[1].target.kind,'SWIMMER');
  const [t]=summarizeVenom(report);
  assert.equal(t.cleaners.length,2);
  assert.equal(t.withdrawal,.5);
  assert.equal(t.venomRemoved,.5);
  assert.equal(t.share,1);
  assert.equal(t.observedNext,2);
  assert.throws(()=>verifyVenom(raw,{...replay,pairs:[]}));
});

test('real-world audit restores original functions and leaves full checkpoint bytes intact',async t=>{
  const config={seed:1321,scale:2,habitat:'archipelago',rules:158,gpu:false,controller:'adaptive'};
  const a=await createBasin(config),b=await createBasin(config);
  t.after(()=>{a.dispose();b.dispose()});
  const prev=a.state.spatialGrid.observePartnerWound;
  const raw=await gripExposure(a,{ticks:180,parallel:false,traceVenom:true});
  for(let i=0;i<180;i++)b.step();
  assert.ok(exposureReport(raw).bins.new.all.attached>0);
  assert.equal(a.state.spatialGrid.observePartnerWound,prev);
  assert.equal(await digest(a),await digest(b));
});

test('a named ongoing wash can be replayed without becoming a first-encounter candidate',async()=>{
  const start=()=>fixture([{links:[contact(8,9,.9,.85,'dyeLoad',{age:4})]}],[{a:8,b:9}]);
  const inspect={actor:8,partner:9,cleaner:{slot:0},target:{slot:0},tick:51};
  const options={ticks:1,parallel:false};
  const detail=await gripExposure(start(),{...options,inspect});
  assert.equal(detail.replay.gain,0);
  assert.equal(detail.replay.row.age,4);
  assert.equal(detail.primary,null);
  assert.equal(detail.largest,null);
  assert.deepEqual(detail.pairs,(await gripExposure(start(),options)).pairs);
  const wrong=await gripExposure(start(),{...options,inspect:{...inspect,cleaner:{slot:1}}});
  assert.equal(wrong.replay,null);
});

test('a named wash for a replay requires both physical cells at the opening boundary',async()=>{
  const inspect={actor:8,partner:9,cleaner:{slot:0},target:{slot:0},tick:51,checkExisting:true};
  const frame={links:[contact(8,9,.5,.25)]};
  await assert.rejects(gripExposure(fixture([frame]),{ticks:1,parallel:false,inspect}),/did not exist/);
  const held=fixture([{links:[contact(8,9,.5,.25,'dyeLoad',{age:3})]}],[{a:8,b:9}]);
  assert.equal((await gripExposure(held,{ticks:1,parallel:false,inspect})).replay.tick,51);
});
