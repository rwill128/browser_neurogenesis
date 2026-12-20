import test from 'node:test';
import assert from 'node:assert/strict';
import { SECTOR_ANGLE, SECTORS, contactPatch, wearPatch, validRing, diluteShell, breached }
  from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { turnShell } from '../../sim-server/public/full-sim/js/engine/turnShell.mjs';
import { strike, depositShell, layerWork, REPAIR_DELAY } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { startBiteFlow, snapshotBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';
import { recentBites } from '../../sim-server/public/observatory/exchangePanel.mjs';
import { inspectSurface, surfacePanel, recentlyStruck } from '../../sim-server/public/observatory/surfaceView.mjs';
import { rimDiagram } from '../../sim-server/public/observatory/rimDiagram.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-12, a+' vs '+b);
const point = (x=0,y=0) => ({pos:{x,y}, radius:2, linkCount:1, shell:.5});
function patch(p,a=0,n=4) {
  return contactPatch(p,{width:n*SECTOR_ANGLE*p.radius,nx:-Math.cos(a),ny:-Math.sin(a)});
}

test('wear follows the first contact normal, shares only overlapping sectors and has no compass bias',()=>{
  for (const a of [.1,Math.PI,-Math.PI+.01,-2.6,1]) {
    const p=point(), initial=patch(p,a);
    const old=p.shell;
    wearPatch(p,initial,0,18);
    assert.equal(initial.count,4);
    assert.equal(initial.after,0);
    assert.equal(validRing(p,125),true);
    assert.equal(patch(p,a).before,0);
    assert.equal(patch(p,a+Math.PI).before,old);
    assert.equal(patch(p,a+SECTOR_ANGLE).before,.125);
    assert.equal(patch(p,a-SECTOR_ANGLE).before,.125);
    assert.equal(patch(p,a,8).before,.25);
    assert.equal(patch(p,a,.01).count,1);
    assert.equal(patch(p,a,100).count,SECTORS/2);
    assert.equal(p.shell,old*(1-4/SECTORS));
    assert.ok(breached(p) && recentlyStruck({massPoints:[p]},18,true));
    assert.ok(!recentlyStruck({massPoints:[p]},18+REPAIR_DELAY+1,true));
    const shifted=patch(p,a-2*SECTOR_ANGLE);
    assert.equal(shifted.start,30);
    wearPatch(p,shifted,shifted.before/2,20);
    near(shifted.meanBefore-shifted.meanAfter,shifted.before*.5*4/SECTORS);
    assert.equal(patch(p,a).before,0);
    assert.equal(patch(p,a+Math.PI).before,old);
    assert.equal(p.shellHit,20);
  }
});

test('the fitted material turn uses real local links through a seam, ignoring impulses and new or lost supports',()=>{
  const p=point(1010,614), q=point(1011,614), r=point(1009,614), bud=point(994,609), old=point(1010,611);
  const body={springs:[{p1:p,p2:q},{p1:r,p2:p},{p1:p,p2:bud},{p1:p,p2:old,detached:true}]};
  const grid={starts:[0,4],points:[p,q,r,old].map(pointRef=>({pointRef,x0:pointRef.pos.x,y0:pointRef.pos.y}))};
  wearPatch(p,patch(p),0,12);
  p.pos={x:2,y:15};q.pos={x:2,y:16};r.pos={x:2,y:14};
  p.prevPos={x:112,y:-520};
  turnShell(body,p,grid,0);
  assert.equal(patch(p,Math.PI/2).before,0);
  assert.equal(patch(p,-Math.PI/2).before,.5);
  const a=p.ring.angle;
  q.detached=r.detached=true;
  turnShell(body,p,grid,0);
  assert.equal(p.ring.angle,a);
  assert.ok(validRing(p,125));
});

test('growth conserves paid material and repair charges only deposition, independently of simultaneous shedding',()=>{
  const p=point();
  wearPatch(p,patch(p),0,11);
  const before=p.shell*p.radius**2;
  p.radius*=2;
  diluteShell(p,.25);
  near(p.shell*p.radius**2,before);
  assert.equal(patch(p).before,0);
  assert.ok(validRing(p,125));
  const b={massPoints:[p],surfaceGenes:{coat:.125,bias:1,hardness:.5},creatureEnergy:100,energyCostFromBaseNodes:0};
  depositShell(b,1,11+REPAIR_DELAY);
  assert.equal(b.creatureEnergy,100);
  assert.equal(patch(p).before,0);
  b.surfaceGenes.coat=.1;
  depositShell(b,1,12+REPAIR_DELAY);
  near(b.energyCostFromBaseNodes,.1*(4/32)*(7/4)*16);
  near(b.creatureEnergy,100-b.energyCostFromBaseNodes);
  assert.equal(p.ring,undefined);
  assert.equal(p.shell,.1);
});

test('a full attacker still opens a local gap and taking food from it leaves the rest intact',()=>{
  const p=point(), fang=point();
  const a={creatureEnergy:10,currentMaxEnergy:10,energyGainedFromPredation:0};
  const prey={creatureEnergy:80,surfaceGenes:{hardness:.8}};
  const tooth={item:{pointRef:p,bodyRef:prey},radius:2,tip:.5};
  const width=4*SECTOR_ANGLE*p.radius;
  const grid={surfaceTick:42};
  function hit(angle,energy) {
    const load={width,normal:1,signed:0,normalWork:energy,work:energy,patch:patch(p,angle)};
    return strike(tooth,a,fang,grid,1,Infinity,load);
  }
  const cost=.5*layerWork(width,.8);
  hit(0,cost);
  const mean=p.shell;
  assert.ok(mean>0 && breached(p));
  assert.equal(prey.creatureEnergy,80);
  a.creatureEnergy=5;
  assert.equal(hit(Math.PI,cost*.4),0);
  assert.ok(p.shell<mean);
  const intact=p.shell;
  assert.ok(hit(0,cost*.4)>0);
  assert.equal(p.shell,intact);
  near(prey.creatureEnergy+a.creatureEnergy,85);
});

test('the bite ledger exposes a measured side difference until expiry, without giving that credit to a bare cell',async t=>{
  const w=await createBasin({rules:125,habitat:'basin',scale:1,seed:4093,gpu:false});
  t.after(()=>w.dispose());
  startBiteFlow(w);
  while(w.tick<98)w.step();
  const flow=snapshotBiteFlow(w);
  assert.ok(validBiteFlow(flow,w));
  const row=flow.rows.find(r=>r.a===25&&r.b===26);
  assert.equal(row.side.tick,98);
  assert.equal(row.side.before,0);
  assert.equal(row.side.cell,6);
  assert.ok(row.side.opposite>0);
  const b=w.living.get(26);
  w.biteFlow=flow;
  assert.match(recentBites(w,b),/Through a thin spot/);
  const data=inspectSurface(b,125);
  const panel=surfacePanel(data,b.massPoints.length,w.tick,()=>'',125);
  assert.match(panel,/shell-ring/);
  assert.doesNotMatch(panel,/thins the whole/);
  assert.equal(rimDiagram({...data.profile.ring,thickness:[NaN]},6),'');
  for (const change of [{opposite:0},{work:Infinity},{paid:0},{cell:-1},{tick:0}]) {
    const bad={...flow,rows:[{...row,side:{...row.side,...change}}]};
    assert.equal(validBiteFlow(bad,w),false);
  }
  assert.equal(validBiteFlow(flow,{tick:w.tick,rules:124}),false);
  while(w.tick<158)w.step();
  assert.ok(!snapshotBiteFlow(w)?.rows.some(r=>r.side?.tick===98));
});
