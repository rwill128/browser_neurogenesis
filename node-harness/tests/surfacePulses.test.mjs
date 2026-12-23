import assert from 'node:assert/strict';
import test from 'node:test';
import { ClaspPass } from '../../sim-server/public/full-sim/js/engine/clasps.mjs';
import { injectVenom } from '../../sim-server/public/full-sim/js/classes/thornVenom.mjs';
import { startSurfacePulses, snapshotPulses, readPulses, PULSE_TICKS } from '../../sim-server/public/observatory/surfacePulses.mjs';
import { drawPulses } from '../../sim-server/public/observatory/surfaceDraw.mjs';
import { claspPanel, claspIndex, claspMatch } from '../../sim-server/public/observatory/claspView.mjs';
import { blockedWashes, dyeMeter } from '../../sim-server/public/observatory/washDye.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { reviewDescription } from '../../scripts/review-writer.mjs';

const cell=x=>({pos:{x,y:10},prevPos:{x,y:10},radius:1,invMass:1,localReserve:6,
  nodeType:2,signature:.4,preference:.4,selectivity:1,adhesion:1,permeability:.1});
function fixture(rules=158){
  const p=cell(99),q=cell(1),thorn={...cell(97),nodeType:0,thorn:true,venom:1,venomStock:1};
  const a={id:0,massPoints:[p,thorn],currentMaxEnergy:20,creatureEnergy:12,energyCostFromBaseNodes:0};
  const b={id:1,massPoints:[q],currentMaxEnergy:10,creatureEnergy:6,energyCostFromBaseNodes:0};
  const grid={},pass=new ClaspPass(),w={rules,width:100,height:100,tick:10,
    living:new Map([[0,a],[1,b]]),state:{spatialGrid:grid}};
  const sting=()=>injectVenom(a,thorn,b,q,.5,grid);
  const grip=()=>{
    pass.consider(a,p,b,q);
    pass.finish(w.state,{WORLD_WIDTH:100,WORLD_HEIGHT:100,EVOLUTION_RULES:rules},1/60);
  };
  startSurfacePulses(w);
  return {a,b,p,q,thorn,grid,pass,w,sting,grip};
}

test('pulses show bound venom and the exact removed fraction of mixed loads on the correct cell',()=>{
  const {p,q,w,sting,grip,pass,grid}=fixture();
  p.cleaning=1;
  q.toxinLoad=.25;
  let stings=0;
  grid.observeVenom=()=>stings++;
  assert.equal(sting(),.25);
  grip();
  const rows=snapshotPulses(w);
  assert.equal(stings,1);
  assert.deepEqual(rows[0],{tick:10,a:0,i:1,b:1,j:0,sting:.25,clean:0,venomRemoved:0});
  assert.deepEqual(rows[1],{tick:10,a:0,i:0,b:1,j:0,sting:0,clean:pass.rows[0].scrubB,venomRemoved:.25-q.venomLoad,
    series:{start:10,first:.75,before:.75,after:1-q.toxinLoad,paid:2*pass.rows[0].scrubB},
    wash:{toxin:.25-q.toxinLoad,mucus:0,dyeBefore:0,dyeAfter:0,cost:2*pass.rows[0].scrubB}});
  assert.ok(Math.abs(rows[1].venomRemoved-rows[1].clean/2)<1e-12);
  assert.deepEqual(readPulses(rows,w,3),rows);
  w.tick++;sting();
  assert.deepEqual(snapshotPulses(w).map(x=>x.tick),[10,11]);
  w.tick+=PULSE_TICKS-1;
  assert.deepEqual(snapshotPulses(w).map(x=>x.tick),[11]);
  w.tick++;
  assert.equal(snapshotPulses(w),undefined);
});

test('one link puncture can spread venom to two distinct cells of the same body',()=>{
  const {b,w,sting}=fixture(183);
  b.massPoints.push(cell(2),cell(3));
  sting();
  const [first]=snapshotPulses(w), second={...first,j:1};
  const rows=[first,second];
  assert.equal(readPulses(rows,w,5),rows);
  assert.throws(()=>readPulses(rows,{...w,rules:182},5),/Duplicate/);
  assert.throws(()=>readPulses([first,first],w,5),/Duplicate/);
  assert.throws(()=>readPulses([first,{...first,b:0}],w,5),/Duplicate/);
  assert.throws(()=>readPulses([...rows,{...first,j:2}],w,5),/Duplicate/);
});

test('an observed wash reports the paying cell, mixed material and a transient dye crossing on both sides',()=>{
  const {a,b,p,q,w,grip}=fixture();
  p.cleaning=1;p.permeability=0;q.nodeType=1;q.dyeLoad=.81;q.fouling=.1;
  grip();
  const [r]=snapshotPulses(w);
  assert.equal(r.lift,10);
  assert.equal(r.wash.cost,a.energyCostFromBaseNodes);
  assert.equal(b.creatureEnergy,6);
  assert.equal(r.wash.dyeBefore,.81);
  assert.equal(r.wash.dyeAfter,q.dyeLoad);
  assert.equal(r.wash.mucus,.1-q.fouling);
  w.tick++;grip();
  w.surfacePulses=readPulses(snapshotPulses(w),w,3);
  const line=(a,b)=>a+' '+b+'\n';
  for(const body of [a,b]){
    const html=claspPanel(w,body,null,line,line).html;
    assert.match(html,/Removed dye, mucus This tick/);
    assert.match(html,/Paid 0.040 energy #0 · Chloroplast 1/);
    assert.match(html,/Washed cell #1 · Mouth 1/);
    assert.match(html,/At tick 10 the dye fell/);
  }
  assert.equal(r.wash.dyeAfter,w.surfacePulses[0].wash.dyeBefore);
  w.tick=10+PULSE_TICKS;
  assert.equal(snapshotPulses(w)[0].lift,undefined);
  for(const changes of [{lift:11},{lift:0},{lift:undefined},{wash:null},{wash:{...r.wash,cost:-1}},
    {wash:{...r.wash,mucus:1}},{wash:{...r.wash,dyeBefore:NaN}}])
    assert.throws(()=>readPulses([{...r,...changes}],{...w,tick:10},3),/surface pulse/);
});

test('no pulse from unbound stock, simulated omission, unexpressed allele, or old rules',()=>{
  const {q,thorn,w,grid,sting,grip,p}=fixture();
  q.venomLoad=1;sting();
  q.venomLoad=0;
  grid.omitVenom=()=>true;
  sting();
  delete grid.omitVenom;
  thorn.nodeType=2;
  sting();
  q.fouling=.8;p.cleaning=.9;
  grid.omitCleaning=()=>true;
  grip();
  assert.equal(snapshotPulses(w),undefined);
  const old=fixture(157);
  old.sting();
  assert.equal(snapshotPulses(old.w),undefined);
  assert.equal(old.grid.observeSurfacePulse,undefined);
});

test('the gold ring follows the crossing even as another wash arrives, with a static reduced-motion shape',()=>{
  const {w,p,q,grip}=fixture();
  p.cleaning=1;q.dyeLoad=.81;
  const radii=[];
  const ctx=new Proxy({}, {get:(_,k)=>(...args)=>{if(k==='arc')radii.push(args[2])}});
  function frame(reduced=false){
    radii.length=0;
    drawPulses(ctx,w,{w:400,h:200,z:10,x:99,y:10},snapshotPulses(w),null,0,reduced);
    return radii.filter(r=>r>14);
  }
  grip();
  const first=frame(),fixed=frame(true);
  assert.equal(first.length,4);
  w.tick++;
  grip();
  assert.ok(frame()[0]>first[0]);
  assert.deepEqual(frame(true),fixed);
  w.tick=10+PULSE_TICKS;
  grip();
  assert.deepEqual(frame(),[]);
});

test('follow physical sites through reindexing and never move a trace onto replacement tissue',()=>{
  const {a,b,w,sting}=fixture();
  sting();
  startSurfacePulses(w);
  const earlier=snapshotPulses(w);
  a.massPoints.shift(); b.massPoints.unshift(cell(22));
  const [r]=snapshotPulses(w);
  assert.deepEqual([r.a,r.i,r.b,r.j],[0,0,1,1]);
  assert.deepEqual([earlier[0].i,earlier[0].j],[1,0]);
  b.massPoints[1]=cell(1);
  assert.equal(snapshotPulses(w),undefined);
});

test('malformed chemistry cannot link the wrong site, duplicate a pulse, or mix cleaning and binding',()=>{
  const {w,sting}=fixture();
  sting();
  const [r]=snapshotPulses(w);
  for(const changes of [{tick:0},{tick:11},{j:-1},{i:2},{a:3},{sting:0},{clean:1},{sting:NaN},
      {sting:0,clean:.1,venomRemoved:.11},{venomRemoved:.05},{sting:-1}])
    assert.throws(()=>readPulses([{...r,...changes}],w,3),/surface pulse/);
  assert.throws(()=>readPulses([r,r],w,3),/Duplicate/);
  const self={...r,b:0,j:0};
  assert.deepEqual(readPulses([self],w,3),[self]);
  assert.throws(()=>readPulses([r,self],w,3),/Duplicate/);
  assert.throws(()=>readPulses([{...r,i:0}],w,3),/Invalid/);
  w.living.get(r.a).massPoints[r.i].venom=0;
  assert.throws(()=>readPulses([r],w,3),/Invalid/);
  assert.throws(()=>readPulses([r],{...w,rules:157},3),/surface pulses/);
});

test('recording size fallback drops the optional marks before older observations',()=>{
  const prior={meta:{rules:158},biteFlow:{captured:true}};
  const next={...prior,surfacePulses:[{sting:.25}]};
  const limit=Buffer.byteLength(JSON.stringify(prior));
  assert.deepEqual(reviewDescription(next,limit),{
    ...reviewDescription(prior,limit),surfacePulsesSkipped:'description size limit',
  });
  const reduced=reviewDescription(next,limit-1);
  assert.equal(reduced.biteFlowSkipped,'description size limit');
  assert.equal(reduced.surfacePulsesSkipped,'description size limit');
  assert.deepEqual(JSON.parse(reduced.description),{meta:prior.meta});
  assert.deepEqual(JSON.parse(reviewDescription(next).description),next);
});

test('a paused wrapped recording paints without constructing either mesh, and never shows third-party marks',()=>{
  const {w,sting}=fixture();
  sting();
  const rows=snapshotPulses(w),v={w:400,h:200,z:10,x:99,y:10};
  const calls=[],ctx=new Proxy({}, {get:(_,k)=>(...args)=>calls.push([k,...args])});
  for(const b of w.living.values()){
    b.pointOffset=0;
    b.source={points:b.massPoints.flatMap(p=>[p.pos.x,p.pos.y,p.radius,0,0,0])};
    Object.defineProperty(b,'massPoints',{get(){throw Error('unpacked the mesh')}});
  }
  assert.equal(drawPulses(ctx,w,v,rows,{a:1,b:2}),false);
  assert.equal(drawPulses(ctx,w,v,rows,null,2),false);
  assert.equal(drawPulses(ctx,w,v,rows,{a:1,b:0}),true);
  assert.deepEqual(calls.find(c=>c[0]==='translate'),['translate',220,100]);
  const earlier=calls.splice(0);
  drawPulses(ctx,w,v,rows,{a:1,b:0});
  assert.deepEqual(earlier,calls);
});

test('the worker, recording and reused display agree on transient contacts without altering a checkpoint',async t=>{
  const config={seed:1327,scale:2,habitat:'archipelago',controller:'adaptive',gpu:false,rules:158};
  const w=await createBasin(config),reference=await createBasin(config);
  t.after(()=>{w.dispose();reference.dispose()});
  const empty=packView(w).packet;
  for(let i=0;i<20;i++){w.step();reference.step()}
  const [a,b]=w.population;
  w.state.spatialGrid.observeSurfacePulse(a,a.massPoints[0],b,b.massPoints[0],0,.4,.1);
  const {packet}=packView(w,null,null,{exactGeometry:true});
  const live=unpackDisplay(packet);
  assert.deepEqual(unpackRecording(packet).surfacePulses,live.surfacePulses);
  assert.equal(live.surfacePulses.at(-1).clean,.4);
  assert.equal(unpackDisplay(empty,live).surfacePulses,undefined);
  assert.equal(await digest(w),await digest(reference));
});

test('the washed fang must bite the paying cell and a later stroke cannot reset the wound clock',()=>{
  const {a,b,p,q,thorn,grid,w,grip}=fixture();
  p.cleaning=1;
  q.nodeType=0;
  q.dyeLoad=.5;
  grip();
  w.tick++;
  const bite=(site,target,amount=5)=>grid.observeWashedBite(b,site,a,target,amount);
  bite(q,thorn);
  bite({...q},p);
  bite(q,p,0);
  assert.equal(snapshotPulses(w)[0].bite,undefined);
  bite(q,p);
  grip();
  const [r]=snapshotPulses(w);
  assert.equal(r.tick,11);
  assert.deepEqual(r.bite,{tick:11,washed:10,removed:5});
  assert.deepEqual(readPulses([r],w,3),[r]);
  q.thorn=true;
  assert.throws(()=>readPulses([r],w,3),/surface pulse/);
  q.thorn=false;
  for(const changes of [{tick:12},{washed:11},{washed:12},{removed:0},{removed:NaN},{washed:-1}]){
    assert.throws(()=>readPulses([{...r,bite:{...r.bite,...changes}}],w,3),/surface pulse/);
  }
  w.tick+=PULSE_TICKS-1;
  grip();
  assert.deepEqual(snapshotPulses(w)[0].bite,r.bite);
  w.tick++;
  assert.equal(snapshotPulses(w)[0].bite,undefined);
  a.massPoints[0]={...p};
  assert.equal(snapshotPulses(w),undefined);
});

test('two washes must match both physical cells on one tick before the finder calls them mutual',async()=>{
  const {p,q,w,grip}=fixture();
  const {chemistryLabels}=await import('../../sim-server/public/observatory/chemistryView.mjs');
  const {mutualWashes}=await import('../../sim-server/public/observatory/surfacePulses.mjs');
  p.cleaning=q.cleaning=1;
  q.dyeLoad=p.dyeLoad=.3;
  grip();
  w.surfacePulses=snapshotPulses(w);
  const [x,y]=w.surfacePulses;
  assert.equal(mutualWashes(w.surfacePulses).size,2);
  for(const change of [{mutual:9},{i:1},{j:1},{a:2},{clean:0}]){
    assert.equal(mutualWashes([x,{...y,...change}]).size,0);
  }
  const pair={a:x.b,b:x.a};
  assert.deepEqual(chemistryLabels(w,pair).tags,['Washed each other','Washed each other']);
  x.bite={tick:w.tick,washed:9,removed:1};
  assert.deepEqual(chemistryLabels(w,pair).tags,['Bit its cleaner','Cleaner bitten']);
});

test('a one-sided stroke preserves an earlier two-way wash for exactly its own display window',async()=>{
  const {p,q,w,grip}=fixture();
  const {mutualWashes}=await import('../../sim-server/public/observatory/surfacePulses.mjs');
  p.cleaning=q.cleaning=1;
  q.dyeLoad=p.dyeLoad=.3;
  grip();
  w.tick++;
  q.cleaning=0;
  grip();
  let rows=readPulses(snapshotPulses(w),w,3);
  assert.deepEqual(rows.map(r=>r.tick),[10,11]);
  assert.deepEqual([...mutualWashes(rows).values()],[10,10]);
  w.tick=10+PULSE_TICKS;
  rows=readPulses(snapshotPulses(w),w,3);
  assert.equal(rows.length,1);
  assert.equal(mutualWashes(rows).size,0);
});

test('a bite at the end of the wash window has its own full lifetime',()=>{
  const {w,p,q,a,b,grid,grip}=fixture();
  p.cleaning=1;
  q.dyeLoad=.5;
  q.nodeType=0;
  grip();
  grid.observeWashedBite(b,q,a,p,2);
  assert.equal(snapshotPulses(w)[0].bite,undefined);
  w.tick+=PULSE_TICKS-1;
  grid.observeWashedBite(b,q,a,p,3);
  w.tick+=PULSE_TICKS-1;
  const [r]=readPulses(snapshotPulses(w),w,3);
  assert.equal(r.bite.removed,3);
  assert.throws(()=>readPulses([{...r,bite:undefined}],w,3),/surface pulse/);
  w.tick++;
  assert.equal(snapshotPulses(w),undefined);
});

test('a wash series measures immediate tissue change separately from power changes between ticks',()=>{
  const {p,q,w,grip}=fixture();
  p.cleaning=1;
  q.dyeLoad=.4;
  grip();
  const [r]=snapshotPulses(w);
  assert.equal(r.series.first,.5);
  assert.equal(r.series.before,.5);
  assert.equal(r.series.after,1-q.dyeLoad/.8);
  q.localPower=.25;
  w.tick++;grip();
  const [next]=readPulses(snapshotPulses(w),w,3);
  assert.equal(next.series.start,10);
  assert.equal(next.series.first,.5);
  assert.equal(next.series.before,r.series.after*.25);
  assert.ok(next.series.after>next.series.before && next.series.after<next.series.first);
  assert.equal(next.series.paid,r.wash.cost+next.wash.cost);
  assert.equal(r.series.paid,r.wash.cost);
  const html=claspPanel({...w,surfacePulses:[next]},w.living.get(0),null,(a,b)=>a+' '+b,()=>{}).html;
  assert.match(html,/2 washes/);
  assert.match(html,/At start.*50.0%.*Before wash.*After wash/);
  w.tick+=2;grip();
  const [reset]=snapshotPulses(w);
  assert.equal(reset.series.start,w.tick);
  assert.equal(reset.series.paid,reset.wash.cost);
  const old={...next};delete old.series;
  assert.deepEqual(readPulses([old],w,3),[old]);
  for(const change of [{start:0},{start:12},{first:-1},{before:2},{before:NaN},{after:0},{paid:.00001},{paid:Infinity}]){
    assert.throws(()=>readPulses([{...next,series:{...next.series,...change}}],w,3),/surface pulse/);
  }
  assert.throws(()=>readPulses([{...r,series:{...r.series,paid:2}}],w,3),/surface pulse/);
});

test('dye readings preserve threshold crossings and sign changes in percentage points',()=>{
  const {w}=fixture();
  const show=(dyeBefore,dyeAfter,previousDye)=>dyeMeter(w,{
    b:1,j:0,tick:w.tick,wash:{dyeBefore,dyeAfter},series:{previousDye},
  });
  assert.match(show(.8,.799999,.783),/Dye block lifted.*&lt;80% after wash.*Rose between washes.*\+1\.70.*Washed off.*&lt;0\.01/);
  assert.match(show(.86,.8,.88),/Still blocked.*80\.00% after wash.*Fell between washes.*−2\.00.*Washed off.*−6\.00/);
  assert.match(show(.0029815331311313278,0,0),/0% after wash.*Rose between washes.*\+0\.30.*Washed off.*−0\.30/);
  assert.match(show(.00002,.00001,.00002),/&lt;0\.01% after wash.*No change.*<b>0<\/b>.*Washed off.*&lt;0\.01/);
});

test('fresh dye between payments can replace more than a wash removed from this exact cell',()=>{
  const {w,p,q,grip,pass,a,b}=fixture();
  p.cleaning=.5;
  q.dyeLoad=.88;
  grip();
  w.clasps=pass.rows;
  const [first]=readPulses(snapshotPulses(w),w,3);
  assert.equal(first.series.previousDye,undefined);
  assert.doesNotMatch(dyeMeter(w,first),/between washes/);
  q.dyeLoad+=.017;
  w.tick++;
  grip();
  w.surfacePulses=readPulses(snapshotPulses(w),w,3);
  const [next]=w.surfacePulses;
  assert.equal(next.series.previousDye,first.wash.dyeAfter);
  assert.match(dyeMeter(w,next),/Red dye · Chloroplast 1.*Still blocked.*Change in percentage points.*Rose between washes.*\+1\.70.*Washed off.*−1\.00/);
  assert.match(dyeMeter({...w,tick:w.tick+2},next),/Blocked at wash/);
  const index=claspIndex(w);
  assert.equal(claspMatch(w,a,'claspWashDye',index),true);
  assert.equal(claspMatch(w,b,'claspWashDye',index),false);
  assert.equal(blockedWashes(w).get(a.id).b,b.id);
  assert.equal(blockedWashes({...w,tick:w.tick+1}).size,0);
  assert.equal(blockedWashes({...w,clasps:[{...pass.rows[0],j:1}]}).size,0);
  assert.equal(blockedWashes({...w,clasps:[{a:b.id,i:0,b:a.id,j:0,scrubA:.01}]}).get(a.id).b,b.id);
  for(const previousDye of [NaN,-1,1.01,null]){
    assert.throws(()=>readPulses([{...next,series:{...next.series,previousDye}}],w,3),/surface pulse/);
  }
  assert.throws(()=>readPulses([{...first,series:{...first.series,previousDye:0}}],w,3),/surface pulse/);
  w.tick++;
  q.dyeLoad=.805;
  grip();
  const [lift]=readPulses(snapshotPulses(w),w,3);
  assert.match(dyeMeter(w,lift),/Dye block lifted.*Fell between washes/);
  assert.equal(blockedWashes({...w,surfacePulses:[lift]}).size,1);
  w.tick+=2;
  grip();
  const [fresh]=readPulses(snapshotPulses(w),w,3);
  assert.equal(fresh.series.previousDye,undefined);
  assert.equal(blockedWashes({...w,surfacePulses:[fresh]}).size,0);
});

test('only focused washes show the tissue arc and old observations remain legible',()=>{
  const {w,p,q,grip}=fixture();
  p.cleaning=1;q.dyeLoad=.4;grip();
  const rows=snapshotPulses(w),view={w:400,h:200,z:15,x:99,y:10};
  const seen=[],ctx=new Proxy({}, {get:(_,k)=>(...args)=>{if(k==='arc')seen.push(args)}});
  function draw(pair){
    seen.length=0;
    assert.ok(drawPulses(ctx,w,view,rows,pair,null,true));
    return seen.some(a=>a[4]===2*Math.PI*rows[0].series?.after);
  }
  const pair={a:0,b:1};
  assert.ok(draw(pair));
  assert.ok(!draw(null));
  delete rows[0].series;
  assert.ok(!draw(pair));
});

test('a washed thorn can puncture its own cleaner and stays distinct from a fang on replay',()=>{
  const {a,b,p,q,thorn,grid,w,grip}=fixture(161);
  p.cleaning=1;
  Object.assign(q,{nodeType:0,thorn:true,dyeLoad:.5});
  grip();
  grid.observeWashedBite(b,q,a,p,2,true);
  assert.equal(snapshotPulses(w)[0].bite,undefined);
  w.tick++;
  grid.observeWashedBite(b,q,a,thorn,2,true);
  assert.equal(snapshotPulses(w)[0].bite,undefined);
  grid.observeWashedBite(b,q,a,p,2,true);
  grip();
  a.massPoints.reverse();
  const [row]=readPulses(snapshotPulses(w),w,3);
  assert.equal(row.i,1);
  assert.deepEqual(row.bite,{tick:11,washed:10,removed:2,thorn:true});
  for(const flag of [false,undefined,1,'true',null]){
    assert.throws(()=>readPulses([{...row,bite:{...row.bite,thorn:flag}}],w,3),/surface pulse/);
  }
  q.thorn=false;
  assert.throws(()=>readPulses([row],w,3),/surface pulse/);
  b.massPoints[0]={...q,thorn:true};
  assert.equal(snapshotPulses(w),undefined);
});

test('the wash moves through successive age-zero strokes, seeks exactly and stops shedding on release',()=>{
  const {w,p,q,grip}=fixture(168);
  p.cleaning=1;q.nodeType=1;q.dyeLoad=.44;
  grip();
  const first=snapshotPulses(w)[0];
  w.tick++;grip();
  const second=snapshotPulses(w)[0];
  function draw(tick,row,{reduced=false,z=16,selected=0}={}){
    const marks=[],tips=[];
    const ctx=new Proxy({globalAlpha:1,moveTo:(x,y)=>tips.push([x,y]),
      stroke(){marks.push([this.strokeStyle,...tips.slice(-1)])}
    },{get:(o,k)=>o[k]??(()=>{})});
    drawPulses(ctx,{...w,tick},{w:400,h:200,z,x:99,y:10},[row],null,selected,reduced);
    return marks;
  }
  const flecks=(...args)=>draw(...args).filter(([color])=>color==='#ffd877');
  assert.equal(first.series.start,second.series.start);
  assert.equal(flecks(10,first).length,1);
  assert.notDeepEqual(flecks(11,second),flecks(10,first));
  assert.notDeepEqual(flecks(12,second),flecks(11,second));
  const saved=flecks(11,second);
  assert.equal(flecks(28,second).length,0);
  assert.deepEqual(flecks(11,second),saved);
  for(const options of [{reduced:true},{z:4},{selected:null}])assert.equal(flecks(11,second,options).length,0);
  assert.equal(flecks(11,{...second,series:undefined}).length,0);
  const mix={...second,venomRemoved:.1,tick:21};
  assert.ok(draw(21,mix).some(([color])=>color==='#ff76bb'));
  assert.ok(flecks(21,mix).length);
  assert.equal(flecks(21,{...mix,wash:{...mix.wash,dyeBefore:0,dyeAfter:0}}).length,0);
  const target=w.living.get(1);
  target.source={points:new Float32Array([1,10,1,4,0,0])};target.pointOffset=0;
  Object.defineProperty(target,'massPoints',{get(){throw Error('expanded packed geometry')}});
  assert.deepEqual(flecks(11,second),saved);
  for(const [type,color] of [[0,'#78ecff'],[2,'#ff8582'],[5,'#c6a0ff'],[7,'#c6a0ff']]){
    target.source.points[3]=type<<2;
    assert.ok(draw(11,second).some(([k])=>k===color));
  }
});
