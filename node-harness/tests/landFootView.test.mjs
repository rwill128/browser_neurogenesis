import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FOOT_RULES } from '../../sim-server/public/full-sim/js/engine/land.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { details } from '../../sim-server/public/observatory/panels.mjs';
import { footArrow } from '../../sim-server/public/observatory/shoreDraw.mjs';
import { footPanel, footingLabel, shoreGroups, showShore, watchShore } from '../../sim-server/public/observatory/shoreLife.mjs';
import { pinnedMotor } from '../../sim-server/public/observatory/motorView.mjs';
import { nodeNames, tissueColor } from '../../sim-server/public/observatory/tissues.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

test('a ground grip, a foot command and a delivered push are different observations', () => {
  const fluid = { size:1, land:[1], scaleX:1, scaleY:1 };
  const p = { nodeType:N.FOOT, pos:{x:.5,y:.5}, radius:2, currentExertionLevel:1,
    footActuation:{ angle:-Math.PI/2, magnitude:0 } };
  const grip = { nodeType:N.EYE, pos:p.pos, isGrabbing:true, canBeGrabber:true };
  const b = { massPoints:[p, grip] };
  const w = { fluid, population:[b], rules:FOOT_RULES };
  const count = {}, watch = { dataset:{zone:'pushing'}, querySelector:()=>count };
  const bar = { querySelectorAll:()=>[watch] };
  assert.equal(nodeNames[N.FOOT], 'Foot');
  assert.notEqual(tissueColor(N.FOOT), tissueColor(N.EATER));
  assert.equal(footingLabel(w,b), 'On land · 1 ground grip');
  assert.equal(footArrow(p,4), undefined);
  showShore(bar,w);
  assert.ok(watch.disabled && !watch.hidden);
  p.footActuation.magnitude = .1;
  assert.equal(footingLabel(w,b), 'On land · 1 foot pushing · 1 ground grip');
  const light = footArrow(p,4);
  assert.equal(light.angle, -Math.PI/2);
  p.footActuation.magnitude = .8;
  assert.ok(footArrow(p,4).length > light.length);
  showShore(bar,w);
  assert.equal(count.textContent,'1');
  assert.ok(!watch.disabled && !watch.hidden);
  showShore(bar,{...w,rules:FOOT_RULES-1});
  assert.ok(watch.hidden && watch.disabled);
  showShore(bar,{...w,fluid:{}});
  assert.equal(bar.hidden,true);
});

test('the finder and watch count organisms once, preserving active feet and pins across reverse seeks', async t => {
  const w = await createBasin({ seed:1321, gpu:false, habitat:'tidelands', scale:4, controller:'adaptive', rules:FOOT_RULES });
  t.after(()=>w.dispose());
  const before = packView(w).packet;
  w.step();
  const carriers = w.population.filter(b => b.massPoints.some(p => p.nodeType===N.FOOT));
  const active = carriers.filter(b => b.massPoints.some(p => p.footActuation?.magnitude>0));
  const b = active.find(b => b.massPoints.some(p => p.footActuation?.magnitude===0 && p.currentExertionLevel>0));
  assert.ok(active.length > 0 && active.length < carriers.length && b);
  const { packet } = packView(w,b.id);
  const live = unpackDisplay(packet), recorded = unpackRecording(packet);
  for (const v of [w,live,recorded]) {
    assert.equal(observeLife(v,'hasFoot').count,carriers.length);
    assert.equal(observeLife(v,'footPush').count,active.length);
    assert.equal(observeLife(v,'hasFoot',null,null,false,'footPush').count,active.length);
    assert.deepEqual(shoreGroups(v).pushing.map(body=>body.id), active.map(body=>body.id));
  }
  assert.ok(recorded.population.every(b=>!b.shape));
  const pin = live.development.feet.find(r=>r.magnitude>0);
  const body = live.living.get(b.id);
  const html = footPanel(body,live.development,pin.key);
  assert.match(html,/aria-pressed="true"/);
  assert.match(html,/Foot energy spent/);
  assert.match(html,/No push/);
  assert.equal(pinnedMotor(live,body,pin.key),body.massPoints[pin.index]);
  const pane = {}, previous = globalThis.document;
  globalThis.document = { getElementById:id => id === 'details' ? pane : null };
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  details(live,body,true,pin.key);
  assert.match(pane.innerHTML,/Gold shows the timing of Foot/);
  assert.match(pane.innerHTML,/Foot \d+ at [\d.]+% depth/);
  assert.equal(footPanel(body,{feet:[{...pin,key:'<script>'}]}),'');
  assert.equal(footPanel(body,{feet:[null]}),'');
  for (const early of [unpackRecording(before),unpackDisplay(before,live)]) {
    assert.equal(observeLife(early,'footPush').count,0);
    assert.equal(shoreGroups(early).pushing.length,0);
    assert.equal(observeLife(early,'hasFoot').count,carriers.length);
  }
});

test('the first camera pick favors aligned ground pushes, then cycles through all pushers',()=>{
  const pad=(magnitude,angle=0)=>({nodeType:N.FOOT,pos:{x:.5,y:.5},footActuation:{magnitude,angle}});
  const fluid={size:1,land:[1],scaleX:1,scaleY:1};
  const population=[[pad(.01)],[pad(1),pad(1,Math.PI)],[pad(.6),pad(.7)]].map((massPoints,id)=>({id,massPoints}));
  const w={fluid,population,rules:FOOT_RULES};
  assert.equal(watchShore(w,'pushing').id,2);
  assert.equal(watchShore(w,'pushing',2).id,0);
  assert.equal(watchShore(w,'pushing',0).id,1);
  assert.equal(watchShore(w,'land').id,0);
  assert.equal(watchShore(w,'planted'),undefined);
});
