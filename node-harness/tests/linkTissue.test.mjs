import test from 'node:test';
import assert from 'node:assert/strict';
import { Spring } from '../../sim-server/public/full-sim/js/classes/Spring.js';
import { copyLinkGenes, linkCost } from '../../sim-server/public/full-sim/js/engine/linkGenes.mjs';
import { axialScale, stripAperture, linkRadius, linkUpkeep } from '../../sim-server/public/full-sim/js/engine/linkTissue.mjs';
import { maintainLinks } from '../../sim-server/public/full-sim/js/engine/linkMetabolism.mjs';
import { updateCanopy } from '../../sim-server/public/full-sim/js/engine/canopy.mjs';
import { circulate } from '../../sim-server/public/full-sim/js/engine/circulation.mjs';
import { strikeBarbs } from '../../sim-server/public/full-sim/js/engine/edgeBarbs.mjs';
import { CollisionPass } from '../../sim-server/public/full-sim/js/engine/collisions.mjs';
import { canopyReport, canopyPanel } from '../../sim-server/public/observatory/canopyView.mjs';

const config = { EVOLUTION_RULES:183, WORLD_WIDTH:160, WORLD_HEIGHT:160, GRID_CELL_SIZE:24,
  globalLightMultiplier:1, PHOTOSYNTHESIS_EFFICIENCY:2 };
const close = (a,b) => assert.ok(Math.abs(a-b) < 1e-10, a+' != '+b);
function point(x,y,dy=0) {
  return { mass:1, invMass:1, radius:1, pos:{x,y}, prevPos:{x,y:y-dy}, localReserve:10,
    applyForce(f) { this.fx = f.x; } };
}
function rod(genes = {}, x=40) {
  const a=point(x-5,40), b=point(x+5,40);
  const edge=new Spring(a,b,160,0,10);
  if (genes) Object.assign(copyLinkGenes(edge),genes);
  return { id:1, massPoints:[a,b], springs:[edge], creatureEnergy:20, currentMaxEnergy:60, lightField:[1] };
}

test('mouth tissue costs energy by resting length and displaces pigment on a shared surface',()=>{
  const s=rod({photo:1,mouth:0}).springs[0];
  const cost=linkCost(s), upkeep=linkUpkeep(s), aperture=stripAperture(s);
  s.mouth=.5;
  close(linkCost(s)-cost,.14*.5*10/6);
  close(linkUpkeep(s)-upkeep,.08*.5*10/6);
  close(stripAperture(s),aperture*(1-.65*.5));
  s.p2.pos.x=s.p1.pos.x+1;
  close(linkUpkeep(s)-upkeep,.08*.5*10/6);
  close(stripAperture(s),0);
});

test('link maintenance follows growth, amber resistance and detachments on each turn',()=>{
  const body=rod({mouth:.6}), edge=body.springs[0], dt=1/60;
  const base=linkUpkeep(edge,dt);
  let paid=0;
  function check(cost) {
    close(maintainLinks(body,null,config,dt).cost,cost);
    paid+=cost;
    for (const p of body.massPoints) close(p.localReserve,10-paid/2);
  }
  check(base);
  body.chemistry={Amber:.8};
  edge.restLength=15;
  check(1.5*base + dt*(15/6)*.25*.8**2*.6);
  edge.p2.detached=true;
  check(0);
  edge.p2.detached=false;
  edge.detached=true;
  check(0);
});

test('girth determines both physical clearance and tensile stiffness, flex yields under load',()=>{
  function measure(genes) {
    const s=rod(genes).springs[0];
    s.p2.pos.x++;
    s.applyForce();
    close(s.p1.fx,-s.p2.fx);
    return [linkRadius(s),s.p1.fx];
  }
  assert.deepEqual(measure(null),[.32,160]);
  const thick=measure({girth:1,flex:0}), thin=measure({girth:0,flex:0});
  assert.ok(thick[0]>thin[0] && thick[1]>thin[1]);
  assert.ok(measure({girth:1,flex:1})[1] < thick[1]);
  assert.equal(axialScale({isRigid:true,girth:.2,flex:1}),1);
});

test('current responds to live wound depth and inherited conductivity even on cached graphs',()=>{
  const body=rod({girth:1,conductivity:1}), s=body.springs[0];
  s.p2.pos.x=s.p1.pos.x+2;
  function current() {
    s.p1.localReserve=20;
    s.p2.localReserve=0;
    circulate(body,{},true);
    close(s.p1.localReserve+s.p2.localReserve,20);
    assert.ok(s.p2.localReserve>=0 && s.p1.localReserve>=s.p2.localReserve);
    return s.p2.localReserve;
  }
  const fast=current();
  assert.ok(fast>8);
  s.fray=.8;
  close(current(),.2*fast);
  s.fray=1;
  close(current(),0);
  s.fray=0;
  s.conductivity=0;
  assert.ok(current()<fast*.25);
});

test('exposed pigment competes with itself and across seams, and pays both ends exactly once',()=>{
  const a=rod({photo:1,girth:1},0), b=rod({photo:1,girth:1},160);
  b.id=2;
  const fluid={IX:()=>0,scaleX:1,scaleY:1};
  const s=a.springs[0], r=stripAperture(s);
  assert.ok(r>0);
  s.p1.pos.x-=5;
  close(stripAperture(s),r);
  s.p1.pos.x+=5;
  s.coat=1;
  close(stripAperture(s),r*.25);
  s.coat=0;
  s.fray=1;
  close(stripAperture(s),0);
  s.fray=0;
  updateCanopy(fluid,[a],config);
  close(fluid.canopy.solar.collect(s),r/5);
  for (let i=0;i<3;i++) b.springs.push({...b.springs[0]});
  updateCanopy(fluid,[a,b],config);
  const capture=fluid.canopy.solar.collect(s);
  assert.ok(capture>0 && capture<r/5 && capture*5<=1);
  const {cost,gain}=maintainLinks(a,fluid,config,1,{},1);
  close(gain,2*capture);
  assert.ok(cost>0);
  for (const p of a.massPoints) close(p.localReserve,10+(gain-cost)/2);
  const report=canopyReport({population:[a,b],rules:183,width:160,height:160,tick:5},a);
  assert.equal(report.stripCount,1);
  close(report.budget.available,5*capture/r);
  assert.ok(report.budget.neighbors>0);
  assert.match(canopyPanel(report).html,/1 green link/);
  const own=canopyReport({population:[b],rules:183,width:160,height:160,tick:5},b);
  assert.ok(own.budget.own>0);
  s.p2.pos.x=s.p1.pos.x+1.9;
  updateCanopy(fluid,[a],config);
  assert.equal(maintainLinks(a,fluid,config,1,{},1).gain,0);
});

test('stagnant or depleted tissue cannot keep a free supply of venom',()=>{
  const a=rod({barb:1,venom:1}), s=a.springs[0];
  const baseline=maintainLinks(rod({barb:1}),null,config,1).cost;
  const {cost}=maintainLinks(a,null,config,1);
  close(s.venomStock,.25);
  close(cost-baseline,2*linkRadius(s)**2*.25);
  close(s.p1.localReserve+s.p2.localReserve,20-cost);
  s.p1.localReserve=s.p2.localReserve=0;
  maintainLinks(a,null,config,1);
  assert.ok(s.venomStock<.25);
});

function impact(dy, shell=0, girth=1, rules=183, prepare) {
  const rodBody=rod({barb:1,venom:1,girth}), edge=rodBody.springs[0];
  edge.venomStock=.5;
  const target=Object.assign(point(40,41.2,dy),{shell});
  const victim={id:2,massPoints:[target],springs:[],creatureEnergy:10};
  prepare?.(rodBody,edge);
  const pop=[rodBody,victim], pass=new CollisionPass();
  const points=[edge.p1,edge.p2,target].map((p,i)=>({
    pointRef:p,x0:p.prevPos.x,y0:p.prevPos.y,originalIndex:i%2,
  }));
  pass.begin(pop,{points,starts:[0,2,3]});
  pass.boxes.set([34,46,39,41,39,41,40.2,43]);
  pass.finish(pop,{...config,EVOLUTION_RULES:rules});
  let event;
  strikeBarbs(pass.barbs,{surfaceTick:7,observeBarb:(a,s,b,p,load,lost,dose,blocked)=>{
    assert.equal(a,rodBody);
    assert.equal(b,victim);
    event={lost,dose,blocked};
  }},{...config,EVOLUTION_RULES:rules});
  assert.equal(pass.barbs.length,0);
  return {rodBody,victim,edge,target,event};
}

test('only actual collisions against exposed barbs puncture. No free feeding or repeated projection damage',()=>{
  assert.equal(impact(0).event,undefined);
  assert.equal(impact(.2).event,undefined);
  assert.equal(impact(-.2,0,0).event,undefined);
  assert.equal(impact(-.2,0,1,182).event,undefined);
  const {rodBody,victim,edge,target,event}=impact(-.2);
  assert.ok(event.lost>0 && event.dose>0 && event.blocked===0);
  close(target.localReserve,10-event.lost);
  close(victim.creatureEnergy,target.localReserve);
  close(rodBody.creatureEnergy,20);
  close(target.venomLoad,(.5-edge.venomStock)*linkRadius(edge)**2);
  assert.equal(edge.stingTick,7);
  close(edge.stingAt,.5);
  const armored=impact(-.01,1);
  assert.ok(armored.event.blocked>0 && armored.target.shell<1);
  assert.equal(armored.event.lost,0);
  close(armored.edge.venomStock,.5);
});

test('a stationary barb can spend energy at both ends to prick through a real contact',()=>{
  assert.equal(impact(0,0,1,192).event,undefined);
  const {rodBody,edge,victim,event}=impact(0,0,1,193);
  assert.ok(event.lost>0 && event.dose>0);
  close(rodBody.creatureEnergy,19.97);
  close(rodBody.energyCostFromBaseNodes,.03);
  close(edge.p1.localReserve,9.985);
  close(edge.p2.localReserve,9.985);
  close(victim.creatureEnergy,10-event.lost);
  const protectedHit=impact(0,1,1,193);
  assert.ok(protectedHit.event.blocked>0);
  close(protectedHit.event.lost,0);
  close(protectedHit.edge.venomStock,.5);
  close(protectedHit.rodBody.creatureEnergy,19.97);
  const empty=impact(0,0,1,193,(b,s)=>{s.p1.localReserve=s.p2.localReserve=0});
  assert.equal(empty.event,undefined);
  close(empty.victim.creatureEnergy,10);
  close(empty.edge.venomStock,.5);
  const fast=impact(-.2,0,1,193);
  close(fast.rodBody.creatureEnergy,20);
  close(fast.event.lost,impact(-.2).event.lost);
});
