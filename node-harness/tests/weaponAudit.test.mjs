import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { startWeaponAudit, reconcileWeapons } from '../../sim-server/public/observatory/weaponAudit.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { weaponReturns } from '../../scripts/report-weapon-returns.mjs';

function fixture() {
  const point = (x,role,radius=2) => ({ pos:{x,y:40},prevPos:{x,y:40},radius,invMass:1,
    nodeType:role,localReserve:10,linkCount:1 });
  const body = (id,...massPoints) => ({ id,massPoints,springs:[],creatureEnergy:10*massPoints.length,
    currentMaxEnergy:10*massPoints.length,surfaceGenes:{toxin:0,resistance:0,coat:0,bias:0,hardness:0},
    _getNodeSenescenceScale:()=>1,_resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:v=>v });
  const p=point(80,N.PREDATOR), base=point(75,N.EATER), q=point(84,N.EYE,1);
  Object.assign(p,{thorn:true,venomStock:.6,venom:1,fangAngle:0,predatorRadiusGene:5});
  base.thorn=true; // Dormant switch on a mouth is not a weapon.
  const a=body(1,p,base), b=body(2,q);
  a.springs.push({p1:p,p2:base,stiffness:160});
  const grid={}, w={tick:0,population:[a,b],state:{spatialGrid:grid}};
  const audit=startWeaponAudit(w,4);
  const rules={EVOLUTION_RULES:201,WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,
    PREDATOR_RADIUS_GENE_MAX:10,ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0};
  const pass=new FangPass();
  function step() {
    grid.surfaceTick=++w.tick;
    pass.finish(w.population,rules,grid);
    audit.census();
  }
  return {w,a,b,base,p,q,grid,audit,step,rules};
}

test('a resting point, a moving puncture and a second encounter keep distinct denominators',()=>{
  const {a,p,q,audit,step}=fixture();
  assert.equal(audit.rows.length,1);
  step();
  step();
  assert.equal(audit.episodes.length,1);
  assert.equal(audit.episodes[0].loaded,0);
  p.prevPos.x-=.1;
  step();
  assert.equal(audit.episodes.length,1);
  assert.equal(audit.episodes[0].ticks,3);
  assert.equal(audit.episodes[0].hits,1);
  assert.ok(audit.rows[0].loss>0);
  assert.equal(audit.rows[0].prey,0);
  assert.equal(a.creatureEnergy,20);
  q.pos.x=q.prevPos.x=100;
  step();
  q.pos.x=q.prevPos.x=84;
  step();
  assert.equal(audit.episodes.length,2);
});

test('trace the actual wounded particle to its eater and exclude other sources and uncompleted lives',()=>{
  const {a,b,p,q,base,w,grid,audit}=fixture();
  const load={driveCost:0}, grain={}, unrelated={};
  grid.weaponAudit.upkeep(a,p,2,.1);
  grid.weaponAudit.spend(a,p,'point',.2);
  grid.weaponAudit.contact(a,p,{item:{bodyRef:b,pointRef:q}},load);
  grid.observeWoundDebris(a,p,b,q,10,grain,load);
  grid.observeWoundDebris(a,p,b,q,10,unrelated,{}); // same endpoint on a barbed link
  grid.observeFood.bite(a,base,unrelated,10);
  grid.observeFood.linkBite(a,{},grain,1);
  grid.observeFood.bite(b,q,grain,.5);
  grid.observeFilterCatch(a,{},grain,.3);
  const world={...audit,tick:w.tick,owners:[...audit.owners.values()]};
  assert.equal(weaponReturns([world],true).cells.cells,0);
  const r=weaponReturns([world],true,false);
  assert.equal(r.energy.returned,1);
  assert.equal(r.energy.scavenged,.5);
  assert.equal(r.energy.trapped,.3);
  assert.equal(r.cells.coveredExtra,1);
  assert.equal(r.cells.covered,0);
  world.tick++;
  assert.equal(weaponReturns([world],true).cells.cells,1);
});

test('nearby targets can fail separately on power, support, aim and extension, including across a seam',()=>{
  const {w,a,b,p,base,q,grid,audit,rules}=fixture();
  Object.assign(p,{thorn:false,fangExtension:0,fangReach:1,fangBend:0});
  grid.weaponAudit.upkeep(a,p,.5,0);
  p.pos.x=599;
  base.pos.x=594;
  q.pos.x=3;
  // Two nearby targets in one tick are still one opportunity.
  b.massPoints.push({...q,pos:{x:3,y:40.3}});
  const pose=()=>grid.weaponAudit.pose(w.population,rules);
  pose();
  const r=audit.rows.at(-1);
  assert.equal(r.aimed,1);
  assert.equal(r.projected,0);
  p.fangExtension=1;
  pose();
  grid.observeSpared(a,b,p,{item:{pointRef:q}},'child');
  p.fangAngle=Math.PI;
  pose();
  p.fouling=1;
  pose();
  p.fouling=0;
  a.springs=[];
  pose();
  assert.deepEqual([r.poses,r.near,r.poweredNear,r.supportNear,r.aimed,r.projected],[5,5,4,3,2,1]);
  assert.deepEqual([r.armed,r.withdrawn,r.disabled,r.noAxis,r.withheld,r.encounters],[2,1,1,1,1,0]);
  const world={...audit,tick:w.tick,owners:[...audit.owners.values()]};
  const report=weaponReturns([world],false,false);
  assert.equal(report.opportunity.owners.projected,1);
  assert.equal(report.cells.projectedWithoutContact,1);
  assert.equal(report.cells.withheldWithoutContact,1);
});

test('fang break-even counts held prey only once, then self wounds, kin transfers and seeds separately',()=>{
  const {w,a,b,p,base,q,grid,audit}=fixture();
  p.thorn=false;
  b.parentBodyId=a.id;
  grid.weaponAudit.upkeep(a,p,4,1);
  grid.weaponAudit.spend(a,p,'motor',1);
  grid.weaponAudit.spend(a,p,'repair',1);
  const tooth={item:{bodyRef:b,pointRef:q}}, load={driveCost:1,cutWork:1};
  grid.weaponAudit.contact(a,p,tooth,load);
  grid.observeLoad(a,b,p,q,tooth,load,0,0,6);
  grid.observeExchange(a,b,6,p,q);
  grid.observeEmbeddedMeal(a,b,p,q,2);
  grid.observeExchange(a,b,2,p,q);
  grid.observeSeedBite(a,p,null,null,w.tick,2);
  grid.observeSelfStrike(a,p,base,null,null,0,0,2);
  const world={...audit,tick:w.tick,owners:[...audit.owners.values()]};
  const {cells,energy}=weaponReturns([world],false,false);
  assert.deepEqual([energy.prey,energy.embedded,energy.preyKin,energy.seed,energy.upkeep,energy.self],[8,2,8,2,8,2]);
  assert.equal(energy.foodLessCostsAndSelf,0);
  assert.equal(cells.coveredFromPrey,1);
  assert.equal(cells.coveredFromPreyWithSelf,0);
  assert.equal(cells.coveredWithSelf,1);
  assert.equal(cells.coveredOutsideFamily,0);
  const totals={population:[],state:{globalEnergyGains:{predation:8},globalEnergyCosts:{predatorNodes:2}},
    dispersal:{stats:{fangSeedIntake:2}}};
  assert.deepEqual(reconcileWeapons(totals,audit),{prey:8,costs:2,seed:2});
  audit.rows.at(-1).embedded+=2;
  assert.throws(()=>reconcileWeapons(totals,audit),/Unmatched weapon energy/);
});

test('a guarding surface bills its point and cleaning alone and intercepts before cell contact',()=>{
  const {w,a,b,base,q,grid,audit}=fixture();
  w.rules=202;
  base.fangBias=.9;
  q.nodeType=N.PREDATOR;
  q.thorn=false;
  grid.weaponAudit.upkeep(a,base,0,0);
  grid.weaponAudit.spend(a,base,'point',.04);
  grid.weaponAudit.spend(a,base,'clean',.3);
  grid.observeSeedBite(a,base,null,null,w.tick,5);
  grid.weaponAudit.upkeep(b,q,1,0);
  grid.weaponAudit.contact(b,q,{item:{bodyRef:a,pointRef:base,guard:{}}},{driveCost:.2});
  grid.observeInterception(b,q,a,base);
  const world={...audit,tick:w.tick,owners:[...audit.owners.values()]};
  const host=weaponReturns([world],true,false,true), fang=weaponReturns([world],false,false);
  assert.equal(host.energy.upkeep,.04+.3);
  assert.equal(host.energy.received,0);
  assert.equal(host.contact.guards,1);
  assert.equal(fang.contact.intercepted,1);
  assert.equal(fang.energy.drive,.2);
  assert.equal(fang.contact.episodes,0);
});

test('private accounting leaves the real world unchanged and reconciles against its energy totals',async()=>{
  async function run(observe,rules) {
    const w=await createBasin({rules,scale:1,seed:17,habitat:'tidelands',controller:'adaptive',gpu:false});
    try {
      const audit=observe && startWeaponAudit(w,30);
      for (let i=0;i<30;i++) {
        w.step();
        if (audit) audit.census();
      }
      if (audit) {
        assert.ok(audit.rows.some(r=>r.thorn && r.point>0 && r.venom>0));
        assert.ok(reconcileWeapons(w,audit).costs>0);
      }
      return await digest(w);
    } finally { w.dispose(); }
  }
  for (const rules of [201,202,203]) assert.equal(await run(true,rules),await run(false,rules));
});

test('shielding only the owner cannot expose the animal behind its own tissue',()=>{
  const {w,a,b,q,p,grid,audit,step}=fixture();
  const own={...q,pos:{x:83.4,y:40},prevPos:{x:83.4,y:40}};
  a.massPoints.push(own);
  q.pos.x=q.prevPos.x=85;
  let skipped=0;
  grid.omitOwnThorn=(body,point)=>{
    assert.equal(body,a);
    assert.equal(point,p);
    skipped++;
    return true;
  };
  p.prevPos.x-=.1;
  step();
  assert.equal(skipped,1);
  assert.equal(audit.episodes.length,0);
  assert.equal(b.creatureEnergy,10);
  assert.equal(audit.rows[0].self,0);
  a.massPoints.pop();
  p.prevPos.x=p.pos.x-.1;
  step();
  assert.equal(w.tick,2);
  assert.equal(skipped,1);
  assert.ok(b.creatureEnergy<10);
});
