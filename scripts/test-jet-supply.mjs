// Fixed-pose intervention in the normal budget, fluid stroke and circulation
// code. Reapply the opening posture and calm water before every stroke.
// The controller and movement of the animal are intentionally excluded.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createBasin, DT } from '../sim-server/public/observatory/world.mjs';
import { encodeBody, decodeBody } from '../sim-server/public/observatory/specimens.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import { NODE_EVALUATED } from '../sim-server/public/full-sim/js/classes/gripLatch.mjs';
import { motorFlow } from '../sim-server/public/full-sim/js/classes/motorFlow.mjs';
import { prepareTissuePower, localPower } from '../sim-server/public/full-sim/js/classes/tissuePower.mjs';
import { openLocal, LOCAL_ENERGY_RULES } from '../sim-server/public/full-sim/js/engine/localEnergy.mjs';
import { circulate } from '../sim-server/public/full-sim/js/engine/circulation.mjs';

export async function compare(rules = 151, ticks = 1200, stock = 30, light = .72) {
  const w = await createBasin({ scale:8, seed:1321, rules, controller:'adaptive', habitat:'archipelago', gpu:false });
  try {
    const founder = w.living.get(62);
    assert.deepEqual(founder.massPoints.map(p=>p.nodeType),[1,6,7,2,4,2,7,2,4,1]);
    const bytes = encodeBody(founder), f = w.fluid;
    function trial(source, efforts) {
      const b = decodeBody(bytes,w.state,rules), P = b.massPoints;
      const jets = [P[2],P[6]], pose = P.map(p=>({x:p.pos.x,y:p.pos.y}));
      const scratch = {}, samples = [], output = [0,0];
      assert.equal(P[3].radius,P[7].radius);
      b.creatureEnergy = P.length*stock;
      if (rules>=LOCAL_ENERGY_RULES) openLocal(b);
      f.clear();
      b.lightField.fill(light);
      b.nutrientField.fill(1);
      f.depthField.fill(b.surfaceGenes.optimum);
      // Optical mask at the two equal-sized collectors. No other part of
      // the water, supply, actuator timing or inherited body changes.
      f.reefs.light = { transmission:(x,y) => x===pose[source-1].x && y===pose[source-1].y ? 1 : 0 };
      let worst = 0;
      for(let t=1;t<=ticks;t++){
        for(let i=0;i<P.length;i++){
          const p=P[i];
          p.pos.copyFrom(pose[i]);
          p.prevPos.copyFrom(p.pos);
          p.force.x = p.force.y = 0;
          p.currentExertionLevel = 0;
          p.__actuationEvaluatedThisTick = NODE_EVALUATED;
        }
        for(let i=0;i<2;i++){
          const p=jets[i];
          p.currentExertionLevel = efforts[i];
          p.jetData.currentMagnitude = config.MAX_JET_OUTPUT_MAGNITUDE * efforts[i];
          p.jetData.currentAngle = 0;
          p.maxEffectiveJetVelocity = 10;
        }
        f.Vx.fill(0); f.Vy.fill(0);
        prepareTissuePower(b,rules);
        const state=b._updateEnergyBudget(DT,f,b.nutrientField,b.lightField);
        b._performPhysicalUpdates(DT,f,state);
        assert.ok(!b.isUnstable && b.creatureEnergy>0);
        for(let j=0;j<2;j++) {
          const flow=motorFlow(jets[j]);
          if(flow) output[j]+=Math.hypot(flow.x,flow.y);
        }
        // Restrain only the pose, so both arms have their original link lengths.
        for(let i=0;i<P.length;i++) P[i].pos.copyFrom(pose[i]);
        if (rules>=LOCAL_ENERGY_RULES) {
          circulate(b,scratch,true);
          worst=Math.max(worst,Math.abs(b.creatureEnergy-P.reduce((n,p)=>n+p.localReserve,0)));
        }
        if(t===1 || t%100===0 || t===ticks)
          samples.push({ t,power:jets.map(localPower),output:[...output],energy:b.creatureEnergy,
            light:b.energyGainedFromPhotosynthesis,work:b.energyCostFromJetNodes });
      }
      return { source,efforts,worst,samples };
    }
    return [trial(4,[1,1]),trial(8,[1,1]),trial(4,[0,1]),trial(4,[1,0])];
  } finally { w.dispose(); }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(await compare(...process.argv.slice(2).map(Number)),null,2));
