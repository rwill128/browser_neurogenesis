import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { compactGrowth, growthNodeTypes, growthPairs, writePackedPairs } from '../../sim-server/public/full-sim/js/classes/growthPairs.mjs';
import { validGrowthTiming } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';

for (const land of [false,true]) for (const eyes of [false,true]) for (const neurons of [false,true]) {
  test(`growth and restored pairs preserve land=${land}, eyes=${eyes}, neurons=${neurons}`, () => {
    const config = { EVOLUTION_RULES:221, DRY_LAND:land, SPAWN_EYES:eyes, SPAWN_NEURONS:neurons };
    const expected = Object.values(N).filter(t => (eyes || t !== N.EYE) &&
      (neurons || t !== N.NEURON) && (land || t !== N.FOOT));
    const pool = growthNodeTypes(config);
    assert.deepEqual(pool,expected);
    assert.equal(pool,growthNodeTypes(config));
    assert.ok(Object.isFrozen(pool));

    // The same byte count and final role can encode different sets of organs.
    const rows = expected.flatMap((a,i)=>expected.slice(i).map(b=>({
      nodeTypeA:a, nodeTypeB:b, weight:a*16+b,
    })));
    const genome = { __growthGenomeSanitized:true, anchorEdgeNodePairWeights:rows };
    for (const shared of [undefined,new Set()]) {
      const packed = compactGrowth(genome,shared);
      assert.deepEqual(growthPairs(packed),rows);
      assert.ok(writePackedPairs(packed,(order,values)=>{
        assert.deepEqual(order.map((p,i)=>({...p,weight:values[i]})),rows);
      }));
      assert.deepEqual(packed.anchorEdgeNodePairWeights,rows);
    }

    const profile = () => ({newNodeTypeWeights:expected.map(nodeType=>({nodeType,weight:1}))});
    for (const type of [N.NEURON,N.EYE,N.JET]) {
      const op = {op:'GROW'};
      const stage = profile();
      const growthGenome = {...profile(), growthProgram:[op], growthStages:[{profile:stage}]};
      const valid = () => validGrowthTiming({growthGenome},221,land,eyes,neurons);
      const allowed = expected.includes(type);
      assert.ok(valid());
      stage.newNodeTypeWeights[0].nodeType = type;
      assert.equal(valid(),allowed);
      stage.newNodeTypeWeights[0].nodeType = N.PREDATOR;
      op.newNodeType = type;
      assert.equal(valid(),allowed);
      delete op.newNodeType;
      op.site = {sequence:{
        stages:[{age:80,from:-1,role:type,angle:0,length:7,scale:1,rigidLink:false}],
        plastic:false,spread:0,offset:0,copies:0,
      }};
      assert.equal(valid(),allowed);
    }
  });
}

test('missing tissue settings retain both organs in earlier worlds', () => {
  assert.equal(growthNodeTypes({}),growthNodeTypes({SPAWN_EYES:true,SPAWN_NEURONS:true}));
  assert.ok(growthNodeTypes({SPAWN_EYES:false}).includes(N.NEURON));
  assert.ok(growthNodeTypes({SPAWN_NEURONS:false}).includes(N.EYE));
});
