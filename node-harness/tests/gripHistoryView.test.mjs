import assert from 'node:assert/strict';
import test from 'node:test';
import { claspMatch,claspPanel,gripHistoryKeys } from '../../sim-server/public/observatory/claspView.mjs';
import { GRIP_HISTORY_RULES,recordGrips } from '../../sim-server/public/observatory/gripHistory.mjs';

const line=(label,value)=>label+' '+value+'\n';
function fixture() {
  const a={id:0,observation:{},massPoints:[{radius:2}]};
  const b={id:1,observation:{},massPoints:[{radius:2}]};
  const world={rules:GRIP_HISTORY_RULES,tick:0,living:new Map([[0,a],[1,b]])};
  function note(tick,flow,scrubB=0) {
    world.tick=tick;
    recordGrips([{a,b,p:a.massPoints[0],q:b.massPoints[0],row:{flow,scrubB,scrubA:0}}],tick);
  }
  const panel=previous=>claspPanel(world,a,null,line,line,previous);
  const match=(key,body=a)=>claspMatch(world,body,key,new Map());
  return {a,b,world,note,panel,match};
}

test('lifetime grip filters distinguish transfers, cleaning costs and separate encounters with the same partner',()=>{
  const {b,world,note,panel,match}=fixture();
  note(10,1,.5);
  note(12,-1);
  for(const key of gripHistoryKeys) assert.equal(match(key),false,key);
  note(13,-.5);
  assert.ok(match('gripNetReceived'));
  assert.ok(match('gripNetSent',b));
  assert.ok(!match('gripCleanReturn'));
  note(14,0,.25);
  for(let tick=16;tick<=24;tick+=2) note(tick,0);
  assert.ok(match('gripCleanReturn'));
  assert.ok(!match('gripCleanReturn',b));
  assert.ok(!match('claspReturn'));
  assert.match(panel().html,/Cleaned an energy sender in 1 encounter\./);
  assert.match(panel().html,/Recent encounters · 4/);
  assert.doesNotMatch(panel().html,/Ticks 12–14/);
  assert.match(panel().html,/grip-cost.*?100%.*?6.00/);
  world.rules=155;
  for(const key of gripHistoryKeys) assert.equal(match(key),false,key);
  assert.equal(panel(),undefined);
});

test('previously observed encounters retain dates and amounts without implying a current grip or an exact time of death',()=>{
  const {world,note,panel}=fixture();
  assert.equal(panel(),undefined);
  note(10,-.001);
  note(11,-.5,.25);
  world.living.delete(1);
  assert.match(panel().html,/Ticks 10–11/);
  assert.match(panel().html,/2 ticks attached/);
  assert.match(panel().html,/Load removed from others 0.250/);
  assert.doesNotMatch(panel().html,/Since tick|Active grips/);
  world.tick=20;
  world.living.delete(0);
  assert.match(panel().html,/last sighting/);
  assert.doesNotMatch(panel().html,/Lifetime energy|Ticks 10–20/);
  world.tick=9;
  assert.equal(panel(),undefined);
});

test('open state follows the selected organism across snapshots, with an honest zero for inert grips',()=>{
  const {world,note,panel}=fixture();
  note(5,0);
  world.tick++;
  assert.match(panel().html,/No energy transferred/);
  assert.doesNotMatch(panel().html,/NaN|Infinity/);
  assert.match(panel({dataset:{id:'1'},open:false}).html,/data-id="0" open/);
  assert.doesNotMatch(panel({dataset:{id:'0'},open:false}).html,/data-id="0" open/);
  note(7,.5,.2);
  const row=panel().html;
  assert.match(row,/Load removed from partner 0.200/);
  assert.match(row,/1 tick · no transfer/);
  assert.doesNotMatch(row,/NaN|Infinity/);
});
