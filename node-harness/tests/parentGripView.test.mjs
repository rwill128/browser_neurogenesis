import test from 'node:test';
import assert from 'node:assert/strict';
import { observeLife, filters } from '../../sim-server/public/observatory/activity.mjs';
import { claspRulesFor, parentGripKeys, parentGripPanel } from '../../sim-server/public/observatory/claspView.mjs';
import { retainReading } from '../../sim-server/public/observatory/panels.mjs';

const data={
  parent:0,donor:19,tick:121,start:1,count:2,peak:3,
  sent:11,received:13,cost:.125,otherCost:.25,cleaned:.01,cleared:.02,
  beforeSent:.625,beforeReceived:.25,afterCount:2,afterSent:.25,afterReceived:.5,
};
function fixture(changes={}) {
  const journey=[];journey[12]=141;
  const body={id:71,observation:{regionId:0,parentGrip:{...data,...changes},journey}};
  const world={rules:157,tick:151,population:[body],living:new Map([[body.id,body]])};
  const row=(label,value)=>label+' '+value+'\n';
  return {
    world, body,
    match:key=>observeLife(world,key).count,
    display:()=>parentGripPanel(world,body,row,row),
  };
}

test('find offspring without either parent or any active grip, keeping parent filters out of legacy worlds',()=>{
  const {world,body,match,display}=fixture();
  for(const key of parentGripKeys) {
    assert.equal(claspRulesFor(key),157);
    assert.ok(filters.some(([k])=>k===key));
    assert.equal(match(key),1);
  }
  assert.equal(match('clasped'),0);
  const {summary,html}=display();
  assert.equal(summary,'Flow reversed');
  assert.match(html,/Seed parent 0/);
  assert.match(html,/Pollen parent 19/);
  assert.match(html,/#0 sent 0.375 net energy to #19/);
  assert.match(html,/#19 sent 0.250 net energy to #0/);
  assert.match(html,/Time attached 120 ticks/);
  assert.match(html,/Seed sprouted 20 ticks later/);
  assert.match(html,/#0 spent 0.125 energy cleaning #19/);
  assert.match(html,/#19 spent 0.250 energy cleaning #0/);
  world.rules=156;
  for(const key of parentGripKeys)assert.equal(match(key),0);
  assert.equal(display(),undefined);
  world.rules=157;delete body.observation.parentGrip;
  assert.equal(display(),undefined);
  for(const key of parentGripKeys)assert.equal(match(key),0);
});

test('net flow must actually switch direction, even with two-way flow during both ticks',()=>{
  for(const [changes,label] of [
    [{afterSent:0,afterReceived:0,afterCount:0},'Detached'],
    [{beforeSent:.25},'Balanced'],
    [{beforeSent:0,beforeReceived:0},'No flow'],
    [{afterSent:.875},'0.375 →'],
  ]){
    const {match,display}=fixture(changes);
    assert.equal(match('parentGrip'),1);
    assert.equal(match('parentReversal'),0);
    assert.ok(display().html.includes(label));
    assert.ok(!display().html.includes('Reversed'));
  }
  const {display}=fixture({sent:0,received:0,beforeSent:0,beforeReceived:0,cost:0,otherCost:0,cleaned:0,cleared:0});
  assert.match(display().html,/No energy passed/);
  assert.doesNotMatch(display().html,/NaN|Infinity|cleaning|grip-bars/);
});

test('a newly active inspector holds the visible birth record steady only for the same offspring',()=>{
  const parentElement={scrollTop:500,getBoundingClientRect:()=>({top:120,bottom:600})};
  const row={dataset:{child:'71'},getBoundingClientRect:()=>({top:130,bottom:530})};
  const pane={parentElement,querySelector:key=>key==='#parentGrip'?row:null};
  const restore=retainReading(pane,null,71);
  row.getBoundingClientRect=()=>({top:1430,bottom:1830});
  restore();
  assert.equal(parentElement.scrollTop,1800);
  assert.equal(retainReading(pane,null,71),undefined);
  row.getBoundingClientRect=()=>({top:130,bottom:530});
  assert.equal(retainReading(pane,null,72),undefined);
  const moved=retainReading(pane,null,71);
  row.dataset.child='72';
  row.getBoundingClientRect=()=>({top:420,bottom:820});
  moved();
  assert.equal(parentElement.scrollTop,1800);
});
