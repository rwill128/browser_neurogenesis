import assert from 'node:assert/strict';
import test from 'node:test';
import { drawThroughLink } from '../../sim-server/public/full-sim/js/engine/linkCuts.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { startBiteFlow, snapshotBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { biteChoices, showBiteWatch } from '../../sim-server/public/observatory/biteFinder.mjs';
import { bitePainter, strikeCaption } from '../../sim-server/public/observatory/biteMarks.mjs';
import { biteLights, wideStrikes } from '../../sim-server/public/observatory/biteLight.mjs';
import { packView, unpackDisplay, unpackRecording, validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';

test('a paid withdrawal enters Watch bite once and keeps the correct link through live and recorded geometry',async t=>{
  const w = await createBasin({seed:1321,scale:1,habitat:'basin',rules:219,controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  startBiteFlow(w);
  w.step();
  const a = w.population.find(b=>b.massPoints.some(p=>p.nodeType===0));
  const fang = a.massPoints.find(p=>p.nodeType===0);
  const prior = snapshotBiteFlow(w);
  const b = w.population.find(b=>b!==a && b.springs.length>2 &&
    !prior?.rows.some(r=>r.a===a.id && r.b===b.id));
  const edge = b.springs[1], grid = w.state.spatialGrid;
  const tooth = {item:{bodyRef:b,link:edge,a:edge.p1,b:edge.p2,fraction:.25}};
  a.creatureEnergy *= .5;
  const source = {share:b.creatureEnergy/b.massPoints.length,stock:b.creatureEnergy};
  const receiver = {room:a.currentMaxEnergy-a.creatureEnergy};
  edge.coat = 1;
  assert.equal(drawThroughLink(tooth,a,fang,grid,source,receiver,1,0),0);
  edge.coat = 0;
  const balance = b.creatureEnergy;
  const income = drawThroughLink(tooth,a,fang,grid,source,receiver,1,0);
  assert.ok(income > 0);
  const {packet} = packView(w);
  const row = flow => flow?.rows.find(r=>r.a===a.id && r.b===b.id);
  const hit = row(packet.biteFlow);
  assert.ok(validBiteFlow(packet.biteFlow,w));
  assert.equal(hit.hits,1);
  // Intake can be split between stored provisions and available energy.
  assert.ok(Math.abs(hit.gain-(balance-b.creatureEnergy))<1e-9);
  assert.deepEqual(hit.link,{edge:1,fraction:.25});
  assert.match(strikeCaption(hit),/bit #\d+’s link/);
  for (const decode of [unpackDisplay,unpackRecording]) {
    const view = decode(packet);
    const entry = row(view.biteFlow);
    assert.ok(biteChoices(view).includes(entry));
    const button = {b:{},span:{},small:{},querySelector(key){return this[key];}};
    showBiteWatch(button,view,entry);
    assert.equal(button.small.textContent,'Link bite this tick');
    if (decode===unpackRecording) assert.ok(view.population.every(b=>b.shape===null));
    const bad = structuredClone(packet);
    row(bad.biteFlow).link.edge = b.springs.length;
    assert.throws(()=>decode(bad),/bitten link/);
  }
  assert.ok(!validBiteFlow(packet.biteFlow,{rules:218,tick:w.tick}));
  for (const link of [null,{edge:0,fraction:1.1},{edge:-1},{edge:-1,x:NaN,y:0}]) {
    const altered = structuredClone(packet.biteFlow);
    row(altered).link = link;
    assert.ok(!validBiteFlow(altered,w));
  }
});

test('a bite follows the spring across a seam and reindexing, then stays at the original site after severance',()=>{
  const point = x=>({pos:{x,y:200},radius:2});
  const body = (id,points)=>({id,massPoints:points,springs:[],creatureEnergy:40,currentMaxEnergy:100,
    getBoundingBox:()=>({minX:0,minY:198,width:4,height:4})});
  const fang = point(7), left = point(588), right = point(628);
  const a = body(0,[fang]), b = body(1,[left,right]);
  const edge = {p1:left,p2:right};
  b.springs.push(edge);
  const grid = {}, w = {tick:0,width:600,height:440,rules:219,state:{spatialGrid:grid},living:new Map([[0,a],[1,b]])};
  startBiteFlow(w);
  w.tick++;
  const observe = grid.observeBiteFlow;
  observe.link(a,b,fang,edge,3,.25,left);
  const first = snapshotBiteFlow(w);
  assert.ok(validBiteFlow(first,w));
  const arcs=[], shifts=[];
  const ctx = new Proxy({arc:(x,y)=>arcs.push([x,y])},{get:(o,k)=>o[k]??(()=>{})});
  const v = {x:0,y:200,z:5,w:800,h:500};
  bitePainter({contactsOnly:true})(ctx,w,v,first);
  // x=598, two units left of the camera. The donor cell is twelve units left.
  assert.deepEqual(arcs.slice(0,2),[[390,250],[390,250]]);
  wideStrikes(w,biteLights(w.tick,first),.5,b=>b,(x,y)=>shifts.push([x,y]));
  assert.deepEqual(shifts,[[2.5,200],[2.5,200]]);
  b.springs.unshift({...edge});
  assert.deepEqual(snapshotBiteFlow(w).rows[0].link,{edge:1,fraction:.25});
  b.springs.pop();
  left.pos.x -= 20;
  assert.deepEqual(snapshotBiteFlow(w).rows[0].link,{edge:-1,x:598,y:200});
  assert.deepEqual(first.rows[0].link,{edge:0,fraction:.25});
  observe(a,b,fang,right,0,0);
  const blocked = snapshotBiteFlow(w);
  assert.ok(validBiteFlow(blocked,w));
  assert.equal(blocked.rows[0].link,undefined);
  assert.equal(blocked.rows[0].gain,3);
  assert.equal(blocked.rows[0].blocked,1);
  assert.match(strikeCaption(blocked.rows[0]),/blocked/);
});
