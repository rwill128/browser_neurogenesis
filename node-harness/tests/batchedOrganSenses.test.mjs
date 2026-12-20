import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { bodyHeading, ORGAN_INPUTS, sampleBodySenses } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';

// The original per-organ equations. Keep the independent reductions and signs
// of zero because these numbers enter recurrent state and saved trajectories.
function scalar(body, p, f, light, heading) {
  const i = f.IX(Math.floor(p.pos.x / f.scaleX), Math.floor(p.pos.y / f.scaleY));
  const transmission = f.reefs?.light?.transmission(p.pos.x, p.pos.y) ?? 1;
  const target = p.eyeDyeIndex ?? -1;
  const t = p.seesTarget ? p.eyeTransmission ?? 0 : 0;
  const angle = (p.nearestTargetDirection || 0) - heading;
  const c = Math.cos(heading), s = Math.sin(heading);
  const x = (f.Vx[i] || 0) * f.scaleX, y = (f.Vy[i] || 0) * f.scaleY;
  const scale = (f.scaleX + f.scaleY) * 0.5;
  const energy = body.creatureEnergy;
  const previous = body.brain?.brainNode?.neuronData?.previousEnergyForReward ?? energy;
  let forward = t * Math.cos(angle), lateral = t * Math.sin(angle);
  const reef = p.reefContact?.pressure ?? 0, load = p.impactLoad ?? 0, impact = Math.tanh(2*load);
  if (config.EVOLUTION_RULES >= 126 && p.nodeType !== N.EYE && (load || reef)) {
    const gain = Math.max(impact,reef)/(impact+reef);
    const dx=(p.pressureX ?? 0)*(load ? impact/load : 0) - (p.reefContact?.nx ?? 0)*reef;
    const dy=(p.pressureY ?? 0)*(load ? impact/load : 0) - (p.reefContact?.ny ?? 0)*reef;
    forward=(dx*c+dy*s)*gain;
    lateral=(dy*c-dx*s)*gain;
  }
  let first = (f.densityR[target] || 0) * t / 255;
  if (config.EVOLUTION_RULES >= 128 && p.nodeType !== N.EYE) {
    const g = body.surfaceGenes, n = body.nutrientField[i];
    const offset = (f.depthField[i] - body.tunedDepth) / (.32 + .75 * g.breadth * g.breadth);
    const rate = (n + g.affinity * (1.12 * n / (.33 + n) - n)) * (.35 + .65 / (1 + offset * offset));
    first = rate / (1 + rate);
  }
  let second = (f.densityG[target] || 0) * t / 255;
  if (config.EVOLUTION_RULES >= 131 && p.nodeType !== N.EYE) {
    const sample = (x,y,coat) => {
      const u = x / f.scaleX - .5, v = y / f.scaleY - .5;
      const col = Math.floor(u), row = Math.floor(v);
      const line = y => {
        const a = f.foodTrace[f.IX(col,y)], b = f.foodTrace[f.IX(col+1,y)];
        return a + (u-col) * (b-a);
      };
      const concentration = line(row) * (1-(v-row)) + line(row+1) * (v-row);
      const bound = concentration * body.surfaceGenes.chemoreception * (1-.8*coat);
      return bound / (.012 + bound);
    };
    second=sample(p.pos.x,p.pos.y,p.shell ?? 0);
    if (config.EVOLUTION_RULES>=132) {
      // This short fixture has no damaged sectors. Reconstruct each
      // axis from this point alone, independently of the batch sweep.
      assert.equal(p.ring,undefined);
      let x=0, y=0;
      for (const link of body.springs) {
        const q=link.p1===p ? link.p2 : link.p2===p ? link.p1 : null;
        if (!q || q.detached || link.detached || p.detached) continue;
        const u=p.pos.x-q.pos.x, v=p.pos.y-q.pos.y, d=Math.sqrt(u*u+v*v);
        if (d>1e-8) { x+=u/d; y+=v/d; }
      }
      const bias=2*body.surfaceGenes.tracePolarity-1, length=Math.sqrt(x*x+y*y);
      if (length>1e-8 && bias) {
        const share=Math.min(length,1)*Math.abs(bias);
        const rim=sample(p.pos.x+p.radius*(Math.sign(bias)*x/length),
          p.pos.y+p.radius*(Math.sign(bias)*y/length),p.shell ?? 0);
        second=share===1 ? rim : second+share*(rim-second);
      }
    }
  }
  return [
    (f.densityR[i] || 0) / 255, (f.densityG[i] || 0) / 255, (f.densityB[i] || 0) / 255,
    first, second,
    (f.densityB[target] || 0) * t / 255, p.reefContact || p.feedingContact || p.impactLoad !== undefined ? 1 : 0,
    Math.tanh((x * c + y * s) / scale), Math.tanh((y * c - x * s) / scale),
    Math.max(p.reefContact?.pressure ?? 0, Math.tanh(2 * (p.impactLoad ?? 0))),
    Math.min(1, Math.max(0, (light[i] || 0) * transmission * (config.globalLightMultiplier ?? 1))),
    forward, lateral, t,
    Math.tanh((energy - previous) / Math.max(1, (body.currentMaxEnergy || 0) * 0.01)),
    config.EVOLUTION_RULES >= 116 && (p.nodeType === N.EATER || p.nodeType === N.PREDATOR)
      ? (p.intakeLastTick ?? 0) / (1 + (p.intakeLastTick ?? 0)) : t * (1 - (p.nearestTargetMagnitude || 0)),
  ];
}

for (const rules of [131,132]) test('R'+rules+' batched inputs preserve every scalar after motion, including signed zero and occlusion', async t => {
  const w = await createBasin({ seed: 77, rules, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 8; i++) w.step();
  const { fluid: f, state: { lightField: light } } = w;
  for (const b of w.population) {
    const [p, q] = b.massPoints;
    Object.assign(p, { seesTarget: false, eyeDyeIndex: -1, nearestTargetDirection: 0 });
    Object.assign(q, { nodeType:N.EYE, seesTarget: true, eyeDyeIndex: 2, eyeTransmission: 0.37,
      nearestTargetDirection: 2.1, nearestTargetMagnitude: 0.2, reefContact: { pressure: 0.43, nx:1, ny:0 } });
    const center = b.getAveragePosition();
    const h = bodyHeading(b, center);
    assert.equal(h, bodyHeading(b));
    for (const heading of [h, 0, -0, Math.PI, -Math.PI]) {
      const expected = b.massPoints.flatMap(point => scalar(b, point, f, light, heading));
      const out = new Float64Array(2 + b.massPoints.length * ORGAN_INPUTS).fill(12345);
      const end = sampleBodySenses(b, f, light, out, 1, heading);
      assert.equal(end, out.length - 1);
      assert.deepEqual([...out], [12345, ...expected, 12345]);
    }
  }
});
