import test from 'node:test';
import assert from 'node:assert/strict';
import {NodeType} from '../../sim-server/public/full-sim/js/classes/constants.js';
import {meal} from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import {preyContacts} from '../../sim-server/public/observatory/preyContacts.mjs';
import {createBasin} from '../../sim-server/public/observatory/world.mjs';
import {digest} from '../../scripts/replay-world.mjs';
import {summarizeContacts} from '../../scripts/report-prey-contacts.mjs';

function fixture(end=60) {
  const grid={}, reefs={}, a={id:1}, b={id:2}, c={id:3};
  let hits=0,paid=0;
  reefs.recordPair=()=>{hits++;};
  grid.observeExchange=(actor,target,n)=>{paid+=n;};
  const w={tick:1,fluid:{reefs},state:{spatialGrid:grid},living:new Map([[1,a],[2,b],[3,c]])};
  const trace=preyContacts(w,end);
  function open(t) {
    trace.open(a,t,{x:1,y:0,dx:4,dy:0},{x:-.2,y:0},{preyShare:.75,preyId:t.id});
  }
  function through(tick) {
    while (w.tick<=tick) {trace.finishTick();w.tick++;}
  }
  const f={nodeType:NodeType.PREDATOR};
  const contact=(p,item,hold,room=1)=>grid.fangSurvey.contact(a,p,{item:{bodyRef:b,...item}},hold,room);
  open(b);
  return {w,a,b,c,grid,reefs,f,contact,trace,open,through,prior:()=>({hits,paid})};
}

test('a grip, a thorn and a strut can touch prey without a feeding fang reaching a cell',()=>{
  const {a,b,grid,reefs,f,contact,trace,through,prior}=fixture();
  reefs.recordPair(b,a);
  grid.observeClasp({},b,{},a);
  contact({...f,thorn:true},{});
  through(3);
  contact(f,{link:{}});
  through(60);
  const [r]=trace.report({trials:1,immediate:0,later:0});
  assert.equal(prior().hits,1);
  assert.equal(r.contact,0);
  assert.equal(r.grip,0);
  assert.equal(r.thorn,0);
  assert.equal(r.fang,3);
  assert.equal(r.link,3);
  assert.equal(r.cell,undefined);
});

test('a paying link is a meal, even when a cell pays on the same tick or only later',()=>{
  const {a,b,grid,f,contact,trace,open,through,prior}=fixture(420);
  Object.assign(a,{creatureEnergy:5,currentMaxEnergy:100,energyGainedFromPredation:0});
  b.creatureEnergy=100;
  const biteLink=n=>{
    const edge={};
    contact(f,{link:edge});
    const tooth={item:{bodyRef:b,link:edge,fraction:.4},radius:1,d2:1};
    assert.equal(meal(tooth,a,f,grid,n,{}),n);
  };
  biteLink(4);
  through(60);
  open(b);
  through(61);
  biteLink(1);
  contact(f,{});
  grid.observeExchange(a,b,2,f,{});
  through(120);
  open(b);
  through(180);
  biteLink(3);
  through(420);
  const prey={trials:3,immediate:1,later:1};
  const contacts=trace.report(prey);
  const [link,both,late]=contacts;
  assert.equal(link.cell,undefined);
  assert.equal(link.linkPaid,0);
  assert.equal(both.cellPaid,1);
  assert.equal(both.linkPaid,1);
  assert.equal(both.amount,3);
  assert.equal(late.lateSurface,'link');
  assert.equal(late.lateMeal,60);
  assert.equal(prior().paid,10);
  const s=summarizeContacts([{rules:219,seed:1,ticks:420,contacts,feeding:{prey}}]);
  assert.deepEqual(s.outcome,{noContact:1,contactWithoutStrike:0,structureOnly:0,cellWithoutMeal:0,meal:2});
  assert.deepEqual(s.mealsBySurface,{cellOnly:0,linkOnly:1,both:1});
  assert.deepEqual(s.towardMealsBySurface,{cellOnly:0,linkOnly:0,both:1});
  assert.deepEqual(s.energyBySurface,{cell:2,link:5});
});

test('keep the original target and separate a seated meal at +59 from an unrelated bite at +60',()=>{
  const {a,b,c,grid,f,contact,trace,through,open,prior}=fixture(300);
  grid.watchPrey(a,f,c);
  grid.observeExchange(a,c,12);
  through(59);
  contact(f,{},true);
  grid.observeExchange(a,b,2);
  grid.observeExchange(a,b,1);
  through(60);
  open(c);
  grid.observeExchange(a,b,4);
  through(300);
  const [r,second]=trace.report({trials:2,immediate:0,later:1});
  assert.equal(r.retarget,0);
  assert.equal(r.paidElsewhere,0);
  assert.equal(r.lodged,59);
  assert.equal(r.paid,59);
  assert.equal(r.amount,3);
  assert.equal(second.paid,undefined);
  assert.equal(prior().paid,19);
});

test('a blocked bite needs positive unarmored potential and late feeding cannot inflate the 60-tick result',()=>{
  const {a,b,grid,f,contact,trace,through}=fixture(300);
  contact(f,{});
  grid.observeLoad(a,b,f,{},null,null,.9,.9);
  through(9);
  contact(f,{});
  grid.observeStrike(a,b,f,{},0,.9,.7,2.5);
  grid.observeLoad(a,b,f,{},null,{work:1},.9,.7);
  through(60);
  grid.observeExchange(a,b,2);
  through(300);
  const [r]=trace.report({trials:1,immediate:0,later:0});
  assert.equal(r.blocked,9);
  assert.equal(r.wear,9);
  assert.equal(r.cellHits,2);
  assert.equal(r.lateMeal,60);
  assert.equal(r.paid,undefined);
});

test('an upper bound across a seam does not fabricate a hit, and full reserves stay distinct from armor',()=>{
  const {a,b,grid,f,contact,trace,through}=fixture();
  const support={pos:{x:97,y:4}};
  Object.assign(f,{pos:{x:99,y:4},radius:2,fangExtension:1});
  a.massPoints=[support,f];
  a.springs=[{p1:support,p2:f}];
  a._sanitizePredatorRadiusGene=()=>1;
  b.massPoints=[{pos:{x:3,y:4},radius:1}];
  grid.fangSurvey.pose({WORLD_WIDTH:100,WORLD_HEIGHT:100,EVOLUTION_RULES:218,PREDATOR_RADIUS_GENE_MAX:1});
  through(2);
  contact(f,{},undefined,0);
  grid.observeLoad(a,b,f,{},null,{work:1,cutWork:1},0,0);
  through(3);
  contact(f,{},undefined,8);
  grid.observeLoad(a,b,f,{},null,null,0,0);
  through(60);
  const [r]=trace.report({trials:1,immediate:0,later:0});
  assert.equal(r.near,0);
  assert.equal(r.projected,0);
  assert.equal(r.contact,2);
  assert.equal(r.full,2);
  assert.equal(r.room,3);
  assert.equal(r.fullCuts,1);
  assert.equal(r.cuts,1);
  assert.equal(r.breach,2);
  assert.equal(r.blocked,undefined);
});

test('the report separates opening contacts, delayed meals and fresh approaches',()=>{
  const contacts=[
    {id:2,prey:3,tick:1,toward:true,contact:0,fang:0,cell:0,paid:0},
    {id:2,prey:4,tick:61,toward:true,lateMeal:145},
    {id:2,prey:3,tick:121,toward:false,contact:11},
    {id:3,prey:4,tick:61,toward:true,contact:3,fang:3,link:3},
    {id:3,prey:4,tick:121,toward:true,contact:3,fang:4,cell:4,work:4,breach:4,cuts:2,fullCuts:2},
    {id:3,prey:4,tick:181,toward:true,contact:3,fang:4,cell:4,paid:5,distance:12},
  ];
  const w={seed:1,ticks:360,contacts,feeding:{prey:{trials:6,immediate:1,later:1}}};
  const s=summarizeContacts([w]);
  assert.deepEqual(s.outcome,{noContact:1,contactWithoutStrike:1,structureOnly:1,cellWithoutMeal:1,meal:2});
  assert.deepEqual(s.mealsBySurface,{cellOnly:2,linkOnly:0,both:0});
  assert.deepEqual(s.towardWithoutOpeningContact,{windows:4,contact:3,cell:2,meal:1,farthestMealStart:12});
  assert.equal(s.unpaidCell.fullAtEveryBreach,1);
  assert.deepEqual(s.followup,{windows:3,within60:1,firstPaidAt60To299:1});
  w.feeding.prey.trials++;
  assert.throws(()=>summarizeContacts([w]),/inconsistent/);
});

test('overlapping follow-up windows retain one start per pair and payment tick',()=>{
  const pair={id:66,prey:136,toward:true};
  const contacts=[
    {...pair,tick:3065,distance:95,lateMeal:136},
    {...pair,tick:3125,distance:57,lateMeal:76},
    {...pair,tick:3185,distance:16,contact:15,fang:16,cell:16,paid:16},
  ];
  const w={seed:221,ticks:3600,contacts,feeding:{prey:{trials:3,immediate:0,later:1}}};
  const result=summarizeContacts([w]).directedFollowup;
  assert.equal(result.full300,3);
  assert.equal(result.paidWithin300,3);
  assert.equal(result.distinctPaymentTicksByPair,1);
  assert.deepEqual(result.replayCandidates.map(r=>[r.tick,r.paidAt]),[[3065,3201]]);
});

for (const rules of [218,219])
test(`recording live target reach and collisions leaves a 4× world unchanged at rules ${rules}`,async()=>{
  async function run(watch) {
    const w=await createBasin({seed:1321,scale:4,habitat:'tidelands',controller:'adaptive',
      planFloorEnabled:false,rules,gpu:false});
    try {
      if (watch) {
        const grid=w.state.spatialGrid;
        let fang,food,target,opened=0;
        grid.watchPrey=(b,f,t,p,v)=>{target=t;fang=v;};
        grid.watchCourse=(b,m,t,v)=>{food=v;};
        const trace=preyContacts(w,60);
        grid.watchAppetite=(b,r)=>{
          if (w.tick===1 && r) {trace.open(b,target,fang,food,r);opened++;}
        };
        while (w.tick<60) {w.step();trace.finishTick();}
        assert.ok(opened>0);
      } else while (w.tick<60) w.step();
      return await digest(w);
    } finally {w.dispose();}
  }
  assert.equal(await run(true),await run(false));
});
