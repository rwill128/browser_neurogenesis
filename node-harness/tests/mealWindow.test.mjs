import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { NODE_EVALUATED, GRIP_EVALUATED } from '../../sim-server/public/full-sim/js/classes/gripLatch.mjs';
import { startFoodHistory, foodDetail } from '../../sim-server/public/observatory/foodHistory.mjs';
import { foodPanel } from '../../sim-server/public/observatory/foodView.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { auditMeals } from '../../scripts/audit-meal-windows.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function setup() {
  const grid = [], body = {id:0};
  const w = {state:{spatialGrid:grid,get simulationStep(){return w.tick;}},tick:10, rules:123,
    width:100,height:50,living:new Map([[0,body]])};
  const eye = {nodeType:N.EYE, eyeIrradiance:.6,eyeTransmission:.4};
  const mouth = {nodeType:N.EATER,radius:2,pos:{x:98,y:0}};
  body.massPoints = [eye,mouth];
  const brain = {softBody:body,brainNode:{neuronData:{restingThrust:true,policyLayout:{
    outputs:['x/SWIMMER/0','','x/JET/0','','x/GRABBER_TOGGLE/0']}}}};
  const receipts = [];
  assert.ok(startFoodHistory(w,{onMeal:(b,p,amount,group,first) => receipts.push([group,amount,!!first])}));
  const ob = grid.observeFood;
  const fresh = (...values) => {
    const done = ob.decision(brain,[]);
    brain.brainNode.neuronData.currentFrameActionDetails = values.map((sampledAction,i)=>({outputIndex:i*2,sampledAction}));
    done?.();
  };
  return { w,body,eye,mouth,fresh,receipts,ob,detail:()=>foodDetail(w,body).window };
}
const grain = () => ({radius:1,pos:{x:5,y:0},walkKey:37});

test('genetic thrust counts fresh motor ticks before contact without a neural decision', () => {
  const {w,body,eye,mouth,ob,detail} = setup();
  const p = grain(), jet = {nodeType:N.JET}, swimmer = {nodeType:N.SWIMMER};
  body.massPoints.push(jet,swimmer,{nodeType:N.EMITTER,__actuationEvaluatedThisTick:NODE_EVALUATED,currentExertionLevel:1});
  function command(motor,flags,effort) {
    motor.__actuationEvaluatedThisTick = flags;
    motor.currentExertionLevel = effort;
  }
  w.tick++;
  ob.sight(body,eye,p);
  command(jet,NODE_EVALUATED,0);
  command(swimmer,NODE_EVALUATED,.4);
  ob.genetic(body); // one fresh stroke, two outlets
  w.tick++;
  command(jet,NODE_EVALUATED,0);
  command(swimmer,GRIP_EVALUATED,.4); // grip evaluated, thrust held
  ob.genetic(body); // fresh rest
  w.tick++;
  command(jet,0,0);
  ob.genetic(body); // only non-thrust commands
  w.tick++;
  command(jet,NODE_EVALUATED | GRIP_EVALUATED,.8);
  ob.genetic(body); // contact tick is excluded
  ob.contact(body,mouth,p);
  w.tick++;
  ob.bite(body,mouth,p,2);
  assert.deepEqual(detail().last,{sight:11,contact:14,bite:15,eye:1,mouth:2,gap:4,views:1,
    choices:2,strokes:1,detritus:false,bearing:false});
});

test('genetic foot requests count before contact, even if the pad gets no traction', () => {
  const {w,body,eye,mouth,ob,detail} = setup();
  const p = grain(), foot = {nodeType:N.FOOT,footActuation:{magnitude:0},currentExertionLevel:.8};
  body.massPoints.push(foot);
  w.tick++;
  ob.sight(body,eye,p);
  foot.__actuationEvaluatedThisTick = NODE_EVALUATED;
  ob.genetic(body);
  w.tick++;
  foot.__actuationEvaluatedThisTick = GRIP_EVALUATED;
  ob.genetic(body);
  w.tick++;
  ob.contact(body,mouth,p);
  ob.bite(body,mouth,p,2);
  assert.equal(detail().last.choices,1);
  assert.equal(detail().last.strokes,1);
});

test('first contact ends the window before a delayed meal, even across a seam', () => {
  const {w,body,eye,mouth,fresh,ob,detail,receipts} = setup();
  const p = grain();
  w.tick++;
  ob.sight(body,eye,p);
  ob.sight(body,{...eye},p);
  fresh(1,1); // two actuators but just one tick
  w.tick++;
  fresh(-1,0,1); // grabber is not a jet
  w.tick++;
  ob.sight(body,eye,p);
  fresh(); // held
  w.tick++;
  ob.sight(body,eye,p);
  fresh(1,1); // command at contact is outside the window
  ob.contact(body,mouth,p);
  w.tick++;
  fresh(1);
  ob.sight(body,eye,p);
  ob.contact(body,mouth,p);
  ob.bite(body,mouth,p,3);
  w.tick++;
  ob.bite(body,mouth,p,4);
  assert.deepEqual(receipts,[[0,3,true],[0,4,false]]);
  const event = {sight:11,contact:14,bite:15,eye:1,mouth:2,gap:4,views:2,choices:2,strokes:1,
    detritus:false,bearing:false};
  assert.deepEqual(detail(),{advance:1,arrival:0,late:0,blind:0,energy:[7,0,0,0],last:event});
  detail().last.strokes = 9;
  detail().energy.fill(0);
  assert.deepEqual(detail().last,event);
  assert.equal(detail().energy[0],7);
  assert.match(foodPanel(w,body,(a,b)=>a+' '+b),/4.00 apart/);
});

test('a close look after first contact and a blind first payment keep distinct identities',()=>{
  const {w,body,eye,mouth,fresh,ob,detail,receipts} = setup();
  const a=grain(), b=grain(), c=grain();
  w.tick++;
  for (const p of [a,b]) ob.contact(body,mouth,p);
  ob.bite(body,mouth,b,2);
  w.tick++;
  for (const p of [a,b,c]) ob.sight(body,eye,p);
  fresh(1);
  ob.contact(body,mouth,c);
  ob.bite(body,mouth,c,3);
  ob.bite(body,mouth,b,5);
  w.tick++;
  ob.contact(body,mouth,a);
  ob.bite(body,mouth,a,7);
  assert.deepEqual(receipts,[[3,2,true],[1,3,true],[3,5,false],[2,7,true]]);
  assert.deepEqual(detail().energy,[0,3,7,7]);
  assert.deepEqual(detail().last,{sight:12,contact:11,bite:13,eye:1,mouth:2,gap:4,
    views:0,choices:0,strokes:0,detritus:false,bearing:false});
});

async function observedMeals(settings) {
  const open=()=>createBasin({...settings,seed:1321,scale:1,gpu:false});
  const a=await open();
  let end;
  try {for(let i=0;i<120;i++) a.step();end=await digest(a);}
  finally {a.dispose();}
  const b=await open();
  try {
    const rows=await auditMeals(b,120,end);
    assert.ok(!('observeFood' in b.state.spatialGrid));
    const receipts=rows.animals.flatMap(b=>b.meals);
    assert.ok(receipts.length);
    for(const m of receipts) {
      const lead=m.sight===null ? 0 : Math.max(0,m.contact-m.sight);
      assert.ok(m.contact<=m.bite && m.choices<=lead && m.strokes<=m.choices && m.views<=lead);
    }
    return receipts;
  } finally {b.dispose();}
}

test('full sensor, contact and motor observation preserves every byte of a live world',async()=>{
  await observedMeals({rules:123});
});

test('genetic meal observations capture real strokes without changing the saved world',async()=>{
  const receipts=await observedMeals({rules:147,controller:'genetic'});
  assert.ok(receipts.some(m=>m.strokes>0));
  assert.ok(receipts.some(m=>m.choices>0 && !m.strokes));
});
