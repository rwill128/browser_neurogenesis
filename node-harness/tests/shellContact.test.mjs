import test from 'node:test';
import assert from 'node:assert/strict';
import { considerSurface, exposed, strike, toothAxis } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { startBiteFlow, snapshotBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { recentBites } from '../../sim-server/public/observatory/exchangePanel.mjs';
import { validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';

const point = (x,y) => ({pos:{x,y},prevPos:{x,y},radius:2});
function encounter({ width=.8, hard=.1, coating=.03, joint=true, side=0, drift=0, slip=0 }={}) {
  const fang=point(0,0), base=point(-4,0), target=point(joint ? 5 : 3.9,side);
  const a={id:1, massPoints:[fang,base], springs:joint ? [{p1:base,p2:fang}] : [],
    creatureEnergy:10,currentMaxEnergy:100,energyGainedFromPredation:0};
  const b={id:2, massPoints:[target],creatureEnergy:20,surfaceGenes:{hardness:hard}};
  const grid={surfaceTick:1};
  const w={state:{spatialGrid:grid},rules:106,tick:0,living:new Map([[1,a],[2,b]])};
  startBiteFlow(w);
  const tooth=toothAxis(a,fang,width);
  considerSurface(tooth,{bodyRef:b, pointRef:target,originalIndex:0},target.pos.x,side,target.pos.x**2+side**2,2);
  assert.ok(exposed(tooth,a,fang));
  target.shell=coating;
  target.prevPos.y-=drift;
  fang.prevPos.y-=drift+slip;
  function bite() {
    grid.surfaceTick=++w.tick;
    strike(tooth,a,fang,grid,2);
    w.biteFlow=snapshotBiteFlow(w);
    assert.ok(validBiteFlow(w.biteFlow,w));
    return w.biteFlow.rows[0];
  }
  return {w,a,b,fang,target,bite,first:bite()};
}

test('the zero-slide reading matches a stationary bite and rejects shared drift as sliding', () => {
  const still=encounter(), drift=encounter({drift:3}), moving=encounter({drift:3,slip:1});
  assert.deepEqual(drift.first,still.first);
  const c=moving.first.contact;
  assert.equal(c.slide,1);
  assert.equal(c.lateral,1);
  assert.equal(c.stationary,still.first.contact.after);
  assert.ok(c.stationary>0 && c.after===0 && c.paid>0);
  assert.equal(still.first.paid,0);
  assert.match(recentBites(moving.w,moving.a),/no sideways motion/);
  assert.match(recentBites(moving.w,moving.a),/would have blocked this bite/);
  assert.match(recentBites(drift.w,drift.a),/Contact alone caused the wear/);
  const thin=encounter({coating:.0001,slip:1});
  assert.equal(thin.first.contact.stationary,0);
  assert.match(recentBites(thin.w,thin.a),/even without sideways motion/);
  assert.match(recentBites(moving.w,moving.b),/#1 bit #2/);
});

test('the recorded angle, width and wear belong to the strike even after movement, loss or a bare hit', () => {
  const {w,a,first,bite,fang,target}=encounter({width:.5,coating:.001,side:1});
  const c=first.contact;
  assert.ok(Math.abs(c.tipRatio-.49)<1e-12);
  assert.ok(Math.abs(c.normal-Math.sqrt(1-(1/2.98)**2))<1e-12);
  assert.equal(c.after,0);
  assert.deepEqual(bite().contact,c);
  target.shell=.88;
  fang.radius=.7;
  a.massPoints.shift();
  w.biteFlow=snapshotBiteFlow(w);
  assert.equal(w.biteFlow.rows[0].fang,-1);
  assert.deepEqual(w.biteFlow.rows[0].contact,c);
  assert.match(recentBites(w,a),/49.0% of fang cell/);
  w.tick=61;
  assert.equal(snapshotBiteFlow(w).rows[0].contact,undefined);
});

test('a core hit has no tip angle, bare and historical hits have no fabricated measurements', () => {
  const {w,a,first}=encounter({joint:false});
  assert.equal(first.contact.tipRatio,0);
  assert.match(recentBites(w,a),/Core contact/);
  const moving=encounter({joint:false,slip:1});
  assert.equal(moving.first.contact.stationary,first.contact.after);
  assert.ok(moving.first.paid>0 && moving.first.contact.lateral===1);
  const html=recentBites(moving.w,moving.a);
  assert.doesNotMatch(html,/angle|head-on|Tip width/i);
  assert.match(html,/With no sideways motion, 1.2% coating would have remained/);
  delete first.contact;
  delete first.coatedLast;
  assert.ok(validBiteFlow(w.biteFlow,w));
  assert.doesNotMatch(recentBites(w,a),/Last bite on coating/);
  assert.equal(encounter({coating:0}).first.contact,undefined);
});

test('a film cannot claim an impossible coating history or inject untrusted readings', () => {
  const {w,a,first}=encounter();
  const original=first.contact;
  for(const bad of [{tick:2},{order:-1},{tipRatio:NaN},{normal:1.1},{before:0},{lateral:'<img>'},
    {paid:2},{after:1},{stationary:0},{slide:-.01},{hardness:Infinity}]) {
    first.contact={...original,...bad};
    assert.equal(validBiteFlow(w.biteFlow,w),false);
    assert.doesNotMatch(recentBites(w,a),/Last bite on coating|<img>/);
  }
});

test('the panel distinguishes added wear from a breach when both bites are blocked', () => {
  const {w,a,first}=encounter({slip:1,coating:.8});
  assert.ok(first.contact.after>0 && first.contact.stationary>first.contact.after);
  assert.equal(first.paid,0);
  const html=recentBites(w,a);
  assert.match(html,/With no sideways motion/);
  assert.doesNotMatch(html,/would have blocked this bite/);
  assert.ok(html.includes((100*first.contact.stationary).toFixed(1)+'% coating would have remained'));
});

test('an older film can show scalar measurements without inventing a pose', () => {
  const {w,a,first}=encounter({slip:1});
  assert.match(recentBites(w,a),/contact-diagram/);
  const {pose}=first.contact;
  for (const patch of [{x:Infinity},{x:-3},{target:-1},{fang:0},{first:33},
    {signed:'<script>'},{signed:2},{y:9},{y:1}]) {
    first.contact.pose={...pose,...patch};
    assert.equal(validBiteFlow(w.biteFlow,w),false);
    assert.doesNotMatch(recentBites(w,a),/contact-diagram|<script>/);
  }
  delete first.contact.pose;
  assert.ok(validBiteFlow(w.biteFlow,w));
  assert.match(recentBites(w,a),/Tip width/);
  assert.doesNotMatch(recentBites(w,a),/contact-diagram/);
});
