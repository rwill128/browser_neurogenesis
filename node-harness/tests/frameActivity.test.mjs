import assert from 'node:assert/strict';
import test from 'node:test';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { TRACE_SLOT } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { CHANGE_SLOT } from '../../sim-server/public/full-sim/js/classes/traceAdaptation.mjs';
import { aimTraceSites } from '../../sim-server/public/full-sim/js/classes/traceSites.mjs';
import { NodeType } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { seedStrokes } from '../../sim-server/public/full-sim/js/engine/growthStroke.mjs';
import { buildActivity, inspectSites } from '../../sim-server/public/observatory/growthSites.mjs';
import { traceSelections, watchMembranes } from '../../sim-server/public/observatory/membraneHistory.mjs';
import { foodActivityReader, startFoodHistory } from '../../sim-server/public/observatory/foodHistory.mjs';

test('trace rankings keep population order across ties and skip unsampled worlds', () => {
  const state = { simulationStep: 3, spatialGrid: {} };
  const fluid = { depthField:[.5], foodTrace:[.2], scaleX:1, scaleY:1, IX:()=>0 };
  const world = { rules:134, tick:3, state, fluid, population:[] };
  const sample = watchMembranes(world);
  const empty = { examples:[], turns:[], changes:[] };
  assert.deepEqual(traceSelections({...world, get population() { assert.fail('empty history scan'); }}), empty);
  for (let id=18; id>=1; id--) {
    const massPoints = [0,1].map(x => ({ nodeType:NodeType.EATER, pos:{x,y:0}, radius:1 }));
    const b = { id, massPoints, springs:[], surfaceGenes:{}, nutrientField:[.3] };
    world.population.push(b);
    aimTraceSites(b);
    const input = new Float64Array(2 * ORGAN_INPUTS);
    input[TRACE_SLOT] = id === 1 ? .6 : id === 18 ? .009 : .01;
    input[CHANGE_SLOT] = id === 3 ? -.8 : id === 17 ? 0 : .2;
    sample({ softBody:b, brainNode:{ neuronData:{} } },input);
  }
  assert.deepEqual(traceSelections(world), {
    examples:[1,17,16,15,14,13,12,11,10,9,8,7], turns:[],
    changes:[3,18,16,15,14,13,12,11,10,9,8,7],
  });
  assert.deepEqual(traceSelections({...world,tick:4}), empty);
});

test('one food reader distinguishes a past sighting, a blind bite and an unobserved neighbor', () => {
  const state = { spatialGrid:{}, simulationStep:1 };
  const w = { state, tick:1, rules:111, width:100, height:80 };
  startFoodHistory(w);
  const mouth = () => ({ nodeType:NodeType.EATER, pos:{x:1,y:1}, radius:1 });
  const a = { massPoints:[mouth()] }, b = { massPoints:[mouth()] };
  const food = { pos:{x:3,y:1}, radius:1 };
  const { sight, bite } = state.spatialGrid.observeFood;
  w.tick = state.simulationStep = 2;
  sight(a,{},food);
  w.tick = state.simulationStep = 3;
  bite(a,a.massPoints[0],food,1);
  bite(b,b.massPoints[0],food,1);
  const read = foodActivityReader(w);
  assert.equal(read(a).seenMeal,true);
  assert.equal(read(b).seenMeal,false);
  assert.equal(read({}),undefined);
  assert.equal(read(a).seenMeal,true);
});

test('fast growth flags agree with detailed site rows after shedding, mirrors and delayed payments', () => {
  const a = 'site-1-0', b = 'site-1-1';
  const siteUses = new Map([[a,2],[b,1]]);
  const growthProgram = [a,b].map(id=>({ op:'GROW', site:{id} }));
  const body = { growthGenome:{growthProgram}, growthProgramState:{siteUses}, growthNodesAdded:7 };
  seedStrokes([body],()=>.25);
  const cells = [[a,0,0,0],[a,0,0,1],[a,0,1,0],[a,0,2,0],[a,1,0,0],[b,0,0,0],[b,1,0,0]]
    .map(([id,build,slot,mirror])=>({
      policyOrigin:['dev',id,build,slot,mirror,'tip','dev',a,0,0,0,'tip'].join('/'),
      nodeType:NodeType.EATER,
    }));
  for (const paid of [0,1,2]) for (let mask=0; mask<128; mask++) {
    siteUses.set(b,paid);
    body.massPoints = cells.map((cell,i)=>({...cell, detached:!!(mask & (1<<i))}));
    const rows = inspectSites(body,false);
    const multiple = rows.filter(row=>row.built && row.cells.length).length > 1;
    const large = rows.some(row=>row.pattern.some(([use])=>row.pattern.filter(p=>p[0]===use).length>=4));
    const flags = buildActivity(body);
    assert.equal(!!flags?.multiSite,multiple);
    assert.equal(!!flags?.largeBuild,large);
  }
});
