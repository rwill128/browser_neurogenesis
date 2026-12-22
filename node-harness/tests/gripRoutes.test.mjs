import assert from 'node:assert/strict';
import test from 'node:test';
import {
  claspIndex,claspMatch,claspPanel,gripRoutes,opposingPartner,washingPartner,showClaspWatch,
} from '../../sim-server/public/observatory/claspView.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { packView,unpackDisplay,unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';

const grip=(a,b,i,j,flow)=>({a,b,i,j,flow,age:1,forward:Math.max(flow,0),backward:Math.max(-flow,0),
  tension:.1,match:.8,conductance:.04,cleanA:0,cleanB:0,scrubA:0,scrubB:0});
const line=(name,value)=>name+' '+value+'\n';

test('current signed flows include all sites of the exact pair, even with reversed initiators',()=>{
  const rows=[grip(0,2,0,3,.5),grip(2,0,0,1,.125),grip(2,0,2,2,-.25),
    grip(0,2,3,1,0),grip(3,2,0,4,8),grip(0,4,4,0,-4)];
  assert.deepEqual(gripRoutes(rows,0,2),{out:.75,back:.125,links:4});
  assert.deepEqual(gripRoutes(rows,2,0),{out:.125,back:.75,links:4});
  assert.deepEqual(gripRoutes(rows,3,0),{out:0,back:0,links:0});
  assert.deepEqual(gripRoutes(undefined,0,2),{out:0,back:0,links:0});
  assert.equal(opposingPartner(rows,2),0);
  assert.equal(opposingPartner(rows,3),undefined);
});

test('rank by the smaller aggregate, breaking ties by partner ID, independent of order',()=>{
  const rows=[grip(7,8,0,0,9),grip(7,8,1,1,-.125),
    grip(4,7,0,2,.5),grip(7,4,3,1,.25),grip(7,4,4,2,.25),
    grip(7,1,5,0,-.5),grip(1,7,1,6,-2)];
  assert.equal(opposingPartner(rows.slice(0,5),7),4);
  assert.equal(opposingPartner(rows,7),1);
  assert.equal(opposingPartner([...rows].reverse(),7),1);
});

test('a reversal, an idle pore and a third partner cannot create simultaneous exchange',()=>{
  const reversal={...grip(0,1,1,2,.5),backward:1,age:2};
  const world={rules:155,clasps:[reversal,grip(1,0,0,0,0),grip(2,0,0,2,.5)]};
  const matches=(id,key)=>claspMatch(world,{id},key,claspIndex(world));
  assert.ok(matches(0,'claspBoth'));
  assert.ok(matches(0,'claspGiving') && matches(0,'claspReceiving'));
  assert.ok(!matches(0,'claspOpposing'));
  world.clasps[1].flow=.25;
  assert.ok(matches(0,'claspOpposing') && matches(1,'claspOpposing'));
  assert.ok(!matches(2,'claspOpposing'));
  world.rules=154;
  assert.ok(!matches(0,'claspOpposing'));
});

test('search and current site directions agree on live, display and recorded frames',async t=>{
  const w=await createBasin({rules:155,seed:1321,scale:1,controller:'adaptive',habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  w.step();
  const [a,b]=w.population.filter(p=>p.massPoints.length>=2).map(p=>p.id);
  w.clasps.splice(0,w.clasps.length,grip(a,b,0,1,.5),grip(b,a,0,1,.125));
  const packet=packView(w,a).packet;
  for(const world of [w,unpackDisplay(packet),unpackRecording(packet)]){
    assert.equal(observeLife(world,'claspOpposing').count,2);
    assert.equal(observeLife(world,'claspBoth').count,0);
    const panel=id=>claspPanel(world,world.living.get(id),null,line,line).html;
    assert.ok(panel(a).includes('Both ways this tick '+b));
    assert.match(panel(a),/Cell 1 → their cell 2.*?grip-sent.*?−0.500/);
    assert.match(panel(a),/Cell 2 ← their cell 1.*?grip-received.*?\+0.125/);
    assert.match(panel(a),/Net<b>−0.375/);
    assert.match(panel(b),/Net<b>\+0.375/);
  }
  w.clasps[0].flow=0;
  assert.equal(observeLife(w,'claspOpposing').count,0);
  assert.doesNotMatch(claspPanel(w,w.living.get(a),null,line,line).html,/Both ways this tick/);
});

test('Watch grip counts links for this pair and ranks wounds above current flow above a reversal',()=>{
  const names={},label={},button={dataset:{},querySelector:key=>key==='span'?names:label};
  const historic={...grip(0,1,0,0,.5),age:120,backward:.2};
  const world={rules:158,buffers:{},living:new Map(),clasps:[historic,
    grip(0,2,1,1,.25),grip(2,0,0,2,.2),grip(2,0,2,3,0)]};
  showClaspWatch(button,world);
  assert.equal(names.textContent,'#0 & #2');
  assert.equal(label.textContent,'3 grips · Both sending');
  world.clasps.push({...grip(3,4,0,0,0),wounded:true});
  showClaspWatch(button,world);
  assert.equal(names.textContent,'#3 & #4');
  assert.equal(label.textContent,'1 grip · Partner hit');
  world.clasps.pop();
  world.clasps[2].flow=0;
  showClaspWatch(button,world);
  assert.equal(label.textContent,'1 grip · Flow reversed');
});

test('equal tiny transfers remain visible even when the pair net is zero',()=>{
  const body={id:1,massPoints:[]};
  const w={rules:155,living:new Map([[1,body]]),clasps:[grip(1,0,0,1,.0002),grip(1,0,1,0,-.0002)]};
  const html=claspPanel(w,body,null,line,line).html;
  assert.match(html,/Both ways this tick 0/);
  assert.match(html,/−0.00020/);
  assert.match(html,/\+0.00020/);
  assert.match(html,/Net<b>0.00/);
});

test('simultaneous cleaning needs two paid directions on one current grip',()=>{
  const a={...grip(0,1,0,3,0),cleanA:.1,cleanB:.2,scrubA:0,scrubB:.01};
  const b={...grip(1,0,1,5,0),scrubA:0,scrubB:.04};
  const c={...grip(3,0,0,6,0),scrubA:.05,scrubB:0};
  const world={rules:166,clasps:[a,b,c]};
  const matches=id=>claspMatch(world,{id},'claspWashBoth',claspIndex(world));
  for(const id of [0,1,3])assert.equal(matches(id),false);
  c.scrubB=.01;
  assert.equal(matches(1),false);
  assert.equal(washingPartner(world.clasps,3),0);
  assert.equal(washingPartner(world.clasps,0),3);
  b.scrubA=.003;
  for(const id of [0,1,3])assert.equal(matches(id),true);
  assert.equal(washingPartner([...world.clasps].reverse(),0),1);
  assert.equal(washingPartner(world.clasps,0),1);
  assert.equal(washingPartner(undefined,0),undefined);
  assert.equal(washingPartner([grip(0,0,0,1,0)],0),undefined);
});

test('a multi-partner donor has the same selectable links in a live view and a recording', async t=>{
  const w=await createBasin({rules:155,seed:1321,scale:1,controller:'adaptive',habitat:'archipelago',gpu:false});
  t.after(()=>w.dispose());
  w.step();
  const [a,b,c]=w.population.filter(p=>p.massPoints.length>=3).map(p=>p.id);
  w.clasps.splice(0,w.clasps.length,grip(a,b,0,1,.5),grip(c,a,1,2,-.125),grip(b,a,0,1,.01));
  const packet=packView(w,a).packet;
  for(const world of [w,unpackDisplay(packet),unpackRecording(packet)]){
    assert.equal(observeLife(world,'claspSeveral').count,1);
    assert.equal(observeLife(world,'claspDifferent').count,1);
    const before=world.clasps.map(r=>r.b);
    const panel=claspPanel(world,world.living.get(a),null,line,line,null,null,c).html;
    assert.match(panel,/2 partners/);
    assert.ok(panel.includes('data-grip-peer="'+c+'" data-owner="'+a+'" aria-current="true"'));
    assert.deepEqual(world.clasps.map(r=>r.b),before);
  }
});
