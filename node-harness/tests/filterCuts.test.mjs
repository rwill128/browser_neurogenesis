import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { tissueActivity } from '../../sim-server/public/full-sim/js/classes/dyeChemistry.mjs';
import { depositShell } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { FilterPass } from '../../sim-server/public/full-sim/js/engine/filterPass.mjs';

const rules = {
  WORLD_WIDTH: 600, WORLD_HEIGHT: 440, GRID_CELL_SIZE: 24, PREDATOR_RADIUS_GENE_MAX: 10,
  ENERGY_SAPPED_PER_PREDATION_BASE: 2, ENERGY_SAPPED_PER_PREDATION_MAX_BONUS: 0, EVOLUTION_RULES: 152,
};
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-10, a+' vs '+b);
const cell = (x,y,nodeType=N.EATER,radius=1) => ({
  pos:{x,y}, prevPos:{x,y}, invMass:1, radius, nodeType, linkCount:1, predatorRadiusGene:5,
  localReserve:20,
});
function body(id,...massPoints) {
  return { id, massPoints, springs:[], creatureEnergy:20*massPoints.length,
    currentMaxEnergy:100*massPoints.length, surfaceGenes:{mucus:.8,hardness:1,coat:0,bias:0},
    energyCostFromBaseNodes:0, energyGainedFromPredation:0,
    _resolveDyeEffectScale:()=>1, _sanitizePredatorRadiusGene:n=>n };
}
function cutter(id,x,y,speed) {
  const p1=cell(x,y,N.PREDATOR,2), p2=cell(x-5,y), a=body(id,p1,p2);
  p1.prevPos.x-=speed;
  a.springs.push({p1,p2});
  return a;
}
function setup({bow=0, seam=false, speed=.08, offset=0, reach=4}={}) {
  const x=seam?599:80, bx=x+reach+bow-(seam?600:0);
  const attacker=cutter(1,x,40+offset,speed), [fang]=attacker.massPoints;
  const victim=body(2,cell(bx,32),cell(bx,48));
  const web=victim.filterWeb={a:0,b:1,integrity:1,bow,load:12};
  const cuts=[], tears=[];
  function tick(extras=[], reefs, setting=rules) {
    new FangPass().finish([victim,...extras,attacker],setting,
      {surfaceTick:12,observeFilterCut:(...args)=>cuts.push(args[6])},reefs,null,
      (...args)=>tears.push(args));
  }
  return {attacker,victim,fang,web,cuts,tears,tick};
}

test('only a projecting, working, approaching tooth damages a strand', () => {
  const stroke = (speed, foul=0, power=1, dye=0, reach=4) => {
    const a=setup({speed,reach});
    Object.assign(a.fang,{fouling:foul,localPower:power,dyeLoad:dye});
    a.tick();
    return 1-a.web.integrity;
  };
  const damage=stroke(.08);
  close(damage, (.5 * .08**2 / 1.5) / (1.96 * (.0015+.003*.8)));
  close(stroke(.04),damage/4);
  close(stroke(.08,.5),damage*.5);
  close(stroke(.08,0,.25),damage*.25);
  close(stroke(.08,0,1,.4),damage*.5);
  assert.equal(stroke(0)+stroke(-.08)+stroke(.08,1)+stroke(.08,0,0)+stroke(.08,0,1,.8),0);
  assert.equal(stroke(.08,0,1,0,4.41),0);
  const retracted=setup();
  retracted.attacker.springs.length=0;
  retracted.tick();
  assert.equal(retracted.cuts.length,0);
});

test('the bowed midpoint enters the broad phase across a seam and passes force to both anchors', () => {
  for(const seam of [false,true]){
    const a=setup({seam,bow:5,speed:.4});
    a.tick();
    assert.equal(a.tears.length,1);
    assert.deepEqual(a.tears[0],[a.victim,a.web,a.attacker,a.fang]);
    assert.equal(a.web.load,12);
    assert.equal(a.victim.creatureEnergy,40);
    assert.equal(a.attacker.energyGainedFromPredation,0);
    close(a.fang.fouling,.8);
    for(const p of a.victim.massPoints){
      assert.ok(p.prevPos.x<p.pos.x);
      assert.ok(p.pressureX<0 && p.impactLoad>0);
    }
    assert.ok(a.fang.pressureX>0);
  }
});

test('a torn filter spills its stored food at the bend once and credits neither animal', () => {
  const {attacker,victim,fang,web}=setup({seam:true,bow:5,speed:.4});
  Object.assign(web,{rest:16,tears:0,spilled:0,tornAt:-1});
  const cargo=[], tears=[];
  const grid={observeFilterTear:(...args)=>tears.push(args)};
  const pass=new FilterPass({simulationStep:33,spatialGrid:grid},rules,1/60,
    (point,amount)=>cargo.push([point.pos,amount]));
  const fangs=new FangPass();
  for(let i=0;i<2;i++) fangs.finish([victim,attacker],rules,grid,null,null,pass.onTear);
  assert.deepEqual(tears,[[victim,web,attacker,fang]]);
  assert.deepEqual(cargo,[[{x:3,y:40},12]]);
  assert.deepEqual([web.load,web.integrity,web.bow,web.tears,web.spilled,web.tornAt],[0,0,0,1,12,33]);
  close(attacker.creatureEnergy+victim.creatureEnergy,80);
});

test('off-center contact on a bowed filter conserves translation and rotation and charges kinetic work', () => {
  const a=setup({bow:2,offset:2,speed:.13,reach:3});
  const points=[...a.attacker.massPoints,...a.victim.massPoints];
  a.fang.prevPos.y+=.07;
  a.victim.massPoints[1].prevPos.x+=.04;
  const measure = () => {
    let px=0, py=0, spin=0, kinetic=0;
    for(const {pos,prevPos} of points){
      const dx=pos.x-prevPos.x, dy=pos.y-prevPos.y;
      px+=dx; py+=dy; spin+=pos.x*dy-pos.y*dx; kinetic+=(dx*dx+dy*dy)*.5;
    }
    return {px,py,spin,kinetic};
  };
  const before=measure();
  a.tick();
  const after=measure();
  for(const key of ['px','py','spin']) close(after[key],before[key]);
  assert.equal(a.cuts.length,1);
  assert.ok(a.cuts[0].work>0);
  close(before.kinetic-after.kinetic,a.cuts[0].work);
});

test('the nearest strand screens tissue, and a closer disk, rock or crossbar can screen a strand', () => {
  const screened=setup();
  const rear=body(3,cell(85.2,40));
  screened.tick([rear]);
  assert.equal(screened.cuts.length,1);
  assert.equal(rear.creatureEnergy,20);
  const hit=setup();
  hit.tick([body(3,cell(83.6,40))]);
  assert.ok(hit.attacker.energyGainedFromPredation>0);
  assert.equal(hit.cuts.length,0);
  const r=setup(), bar=setup(), front=body(3,cell(83,30),cell(83,50));
  front.springs.push({p1:front.massPoints[0],p2:front.massPoints[1]});
  bar.tick([front]);
  r.tick([],{rocks:[{x:83,y:40,radius:.6}]});
  assert.equal(bar.cuts.length+r.cuts.length,0);
  const own=setup();
  own.attacker.massPoints.push(...own.victim.massPoints);
  own.attacker.filterWeb={...own.web,a:2,b:3};
  own.victim.filterWeb=undefined;
  own.victim.massPoints=[];
  own.tick();
  assert.equal(own.cuts.length,0);
});

test('two teeth cannot tear one load twice even when the population is reversed',()=>{
  for(const reverse of [false,true]){
    const a=setup({speed:.4,offset:3});
    const other=cutter(3,80,37,.4);
    const group=[a.attacker,a.victim,other];
    const tears=[];
    new FangPass().finish(reverse?group.reverse():group,rules,{},null,null,
      (prey,web,cutter)=>tears.push(cutter.id));
    assert.deepEqual(tears,[1]);
    assert.equal(other.massPoints[0].fouling,undefined);
  }
});

test('hard coating fouls an attacking tip only on actual wear, earlier rules keep their edge', () => {
  function strike(speed,hardness,r=152,shell=1,initial=0) {
    const a=cutter(1,80,40,speed), fang=a.massPoints[0], target=cell(84,40), b=body(2,target);
    if(initial) fang.fouling=initial;
    target.shell=shell;
    b.surfaceGenes.hardness=hardness;
    new FangPass().finish([a,b],{...rules,EVOLUTION_RULES:r},{surfaceTick:10});
    return {fouling:fang.fouling, loss:shell-target.shell, gained:a.energyGainedFromPredation};
  }
  const fresh=strike(.4,1), dulled=strike(.4,1,152,1,.5);
  assert.ok(fresh.fouling>0 && fresh.loss>0 && dulled.loss<fresh.loss);
  close(strike(.08,1,152,0,.5).gained,strike(.08,1,152,0).gained*.5);
  for(const row of [strike(0,1),strike(.2,0),strike(.2,1,151),strike(.2,1,152,0)])
    assert.equal(row.fouling,undefined);
});

test('a clogged tooth uses only its own stock to clear and can return to full function', () => {
  const a=cutter(1,80,40,0), [fang,base]=a.massPoints;
  fang.fouling=1;
  assert.equal(tissueActivity(fang),0);
  fang.localReserve=0; base.localReserve=40;
  depositShell(a,1/60,0,true);
  assert.equal(fang.fouling,1);
  fang.localReserve=20; base.localReserve=20;
  for(let i=0;i<160;i++) depositShell(a,1/60,i,true);
  assert.equal(tissueActivity(fang),1);
  close(base.localReserve,20);
  close(fang.localReserve,20-1.2*4);
  close(a.creatureEnergy,fang.localReserve+base.localReserve);
  close(a.energyCostFromBaseNodes,1.2*4);
});
