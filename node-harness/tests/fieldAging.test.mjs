import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { MovementType, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { AGING_FIELD_RULES, senescenceScale } from '../../sim-server/public/full-sim/js/classes/senescence.mjs';
import { localPower, prepareTissuePower } from '../../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { openLocal } from '../../sim-server/public/full-sim/js/engine/localEnergy.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { createBasin, DT } from '../../sim-server/public/observatory/world.mjs';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-9, a+' vs '+b);
const fields = [N.ATTRACTOR,N.REPULSOR];

// Freeze the pose between billing and the field pass. One controlled command,
// one foreign point, no other field on the same animal to muddy the bill.
async function fixture(t,rules=AGING_FIELD_RULES) {
  const w=await createBasin({seed:1329,habitat:'archipelago',controller:'adaptive',rules,gpu:false});
  t.after(()=>w.dispose());
  const source=new Map(fields.map(type=>{
    const b=w.population.find(b=>b.massPoints.filter(p=>fields.includes(p.nodeType)).length===1 &&
      b.massPoints.some(p=>p.nodeType===type && !p.isFixed));
    return [type,encodeBody(b)];
  }));
  const target=encodeBody(w.population.find(b=>!b.massPoints.some(p=>fields.includes(p.nodeType))));
  return function run(type,{age=925,command=.8,held=true,reserve=60,distance=3,
    seam=false,fixed,omit=false}={}) {
    const a=decodeBody(source.get(type),w.state,rules), b=decodeBody(target,w.state,rules);
    const p=a.massPoints.find(p=>p.nodeType===type), q=b.massPoints[0];
    const bill=type===N.ATTRACTOR?'energyCostFromAttractorNodes':'energyCostFromRepulsorNodes';
    openLocal(a);
    a.creatureEnergy+=reserve-p.localReserve;
    p.localReserve=reserve;
    p.maxAgeTicks=1000;
    p.ageTicks=age;
    p.senescenceScale=senescenceScale(age,p.maxAgeTicks);
    prepareTissuePower(a,rules);
    a._prepareActuationStateForTick();
    p.actuationCooldownByChannel.node=held?2:0;
    p.currentExertionLevel=held?command:0;
    if (a._shouldEvaluatePointActuation(p)) p.currentExertionLevel=command;
    const before=a[bill]??0;
    a._updateEnergyBudget(DT,w.fluid,a.nutrientField,a.lightField);
    const cost=a[bill]-before, power=localPower(p), spent=reserve-p.localReserve;
    const grid=a.spatialGrid=[], size=config.GRID_CELL_SIZE;
    const gap=distance*p.radius;
    // Translate the source as one body to keep its spring lengths intact.
    const dx=(seam?config.WORLD_WIDTH-gap/2:100)-p.pos.x;
    for (const cell of a.massPoints) cell.pos.x+=dx;
    q.pos.x=seam?gap/2:p.pos.x+gap;
    q.pos.y=p.pos.y;
    p.movementType=fixed==='source'||fixed==='both'?MovementType.FIXED:MovementType.NEUTRAL;
    q.movementType=fixed==='target'||fixed==='both'?MovementType.FIXED:MovementType.NEUTRAL;
    grid[Math.floor(q.pos.y/size)*config.GRID_COLS+Math.floor(q.pos.x/size)]=[
      {type:'softbody_point',bodyRef:b,pointRef:q}];
    let seen, withheld=0;
    function endpoints(owner,cell,other,partner) {
      assert.ok(owner===a && cell===p && other===b && partner===q);
    }
    if (omit) grid.omitFieldForce=(...args)=>{ endpoints(...args); withheld++; return true; };
    grid.observeFieldForce=(owner,cell,other,partner,x,y,effort,reach)=>{
      endpoints(owner,cell,other,partner);
      assert.equal(seen,undefined);
      seen={x,y,effort,reach:reach/p.radius};
    };
    for (const c of [p,q]) {
      c.prevPos.copyFrom(c.pos);
      c.force.x=c.force.y=0;
    }
    a._finalizeUpdateAndCheckStability(DT);
    assert.ok(!a.isUnstable);
    assert.equal(p.ageTicks,age+1);
    assert.equal(p.currentExertionLevel,command);
    const x=p.force.x, otherX=q.force.x;
    close(p.force.y,0);
    close(q.force.y,0);
    // Field force is queued after the owner's integration. Verify it
    // contributes once, on the next Verlet update, including at a seam.
    for (const c of [p,q]) {
      const start=c.pos.x, queued=c.force.x;
      c.update(DT);
      close(c.pos.x-start,queued*c.invMass*DT*DT);
      assert.equal(c.force.x,0);
    }
    return {cost,spent,power,x,otherX,seen,withheld};
  };
}

test('old saves retain full field forces, new fields use the age and power billed on this tick',async t=>{
  for (const rules of [158,AGING_FIELD_RULES]) {
    const run=await fixture(t,rules);
    for (const type of fields) for (const held of [true,false]) {
      const young=run(type,{age:500,held}), aged=run(type,{held});
      const rest=run(type,{command:0,held});
      assert.ok(young.cost>0);
      close(aged.cost,young.cost*.25);
      close(aged.spent-rest.spent,aged.cost);
      const effort=rules===158 ? .8 : .4, reach=.1+20*effort;
      close(aged.seen.effort,effort);
      close(aged.seen.reach,reach);
      close(aged.x,(type===N.ATTRACTOR?5:-5)*effort*(1-3/reach));
      close(aged.x,aged.seen.x);
      close(aged.otherX,-aged.x);
      const far=run(type,{distance:10,held});
      close(far.cost,aged.cost);
      assert.equal(!!far.seen,rules===158);
      assert.equal(!!far.x,rules===158);
    }
  }
});

test('a held field uses local power once and gates the resulting effort',async t=>{
  const run=await fixture(t);
  for (const type of fields) {
    const full=run(type), half=run(type,{reserve:16}), empty=run(type,{reserve:0});
    close(half.power,.5);
    close(half.cost,full.cost*.25);
    close(half.seen.effort,.2);
    close(half.seen.reach,4.1);
    close(empty.cost,0);
    assert.equal(empty.seen,undefined);
    // Both targets are inside the radius. Only the second clears the effort gate.
    assert.equal(run(type,{command:.018,distance:.15}).seen,undefined);
    assert.ok(run(type,{command:.022,distance:.15}).seen);
  }
});

test('an unaffordable command uses the power left after rationing',async t=>{
  const run=await fixture(t);
  for (const type of fields) {
    const key=type===N.ATTRACTOR?'ATTRACTOR_NODE_ENERGY_COST':'REPULSOR_NODE_ENERGY_COST';
    const price=config[key], full=run(type);
    try {
      // Quote twice the local reserve. Basal work has first claim.
      config[key]=price*120/full.cost;
      const limited=run(type);
      assert.ok(limited.cost>0 && limited.cost<60);
      close(limited.power,Math.sqrt(limited.cost/120));
      close(limited.seen.effort,.4*limited.power);
      close(limited.seen.reach,.1+8*limited.power);
    } finally {
      config[key]=price;
    }
  }
});

test('wrapped fields respect fixed endpoints and can be withheld after payment',async t=>{
  const run=await fixture(t);
  for (const type of fields) {
    const free=run(type), wrapped=run(type,{seam:true});
    close(wrapped.x,free.x);
    close(wrapped.otherX,-free.x);
    for (const fixed of ['source','target','both']) {
      const result=run(type,{seam:true,fixed});
      close(result.x,fixed==='target'?free.x:0);
      close(result.otherX,fixed==='source'?-free.x:0);
      if (fixed==='both') assert.equal(result.seen,undefined);
      else close(result.seen.x,free.x);
    }
    const withheld=run(type,{seam:true,omit:true});
    assert.equal(withheld.withheld,1);
    assert.equal(withheld.seen,undefined);
    close(withheld.cost,wrapped.cost);
    close(withheld.spent,wrapped.spent);
    close(withheld.x,0);
    close(withheld.otherX,0);
  }
});
