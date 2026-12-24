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
  return {w,a,b,base,p,q,grid,audit,step};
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

test('private accounting leaves the real world unchanged and reconciles against its energy totals',async()=>{
  async function run(observe) {
    const w=await createBasin({rules:201,scale:1,seed:17,habitat:'tidelands',controller:'adaptive',gpu:false});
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
  assert.equal(await run(true),await run(false));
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
