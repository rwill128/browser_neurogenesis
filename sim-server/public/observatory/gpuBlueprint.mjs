import { expression } from '../full-sim/js/engine/developmentLoci.mjs';
import { proposeStage } from '../full-sim/js/engine/stageGrowth.mjs';
import { computeGrowthSizeCostMultiplier } from '../full-sim/js/engine/growthControls.mjs';
import { linksCost } from '../full-sim/js/engine/linkGenes.mjs';

// Compile scheduled visits in the inherited pose. The original constructors
// choose the tissues and connections. A visit is atomic even if it repeats
// around an entire whorl. Its placement is checked again in the moving body.
export function compileBody(source, cfg) {
  const body = Object.assign(Object.create(Object.getPrototypeOf(source),Object.getOwnPropertyDescriptors(source)),{
    massPoints:source.massPoints.slice(), springs:source.springs.slice(),
    growthProgramState:{}, spatialGrid:null, core:source.massPoints.length, stages:[],
  });
  const {massPoints:cells,springs,stages} = body;
  for (const {site} of body.growthGenome?.growthProgram ?? []) {
    if (!site?.sequence?.stages?.length) continue;
    for (const stage of site.sequence.stages) {
      const first = cells.length, edge = springs.length;
      const profile = body._resolveGrowthProfileForAge(body.growthGenome,stage.age);
      const visit = expression(body,site,0,true);
      const result = proposeStage(body,site,profile,visit,cfg);
      if (!result.nodesAdded) break;
      const multiplier = computeGrowthSizeCostMultiplier({
        currentPoints:cells.length, maxPoints:cfg.GROWTH_SIZE_COST_REFERENCE ?? cfg.GROWTH_MAX_POINTS_PER_CREATURE,
        exponent:cfg.GROWTH_SIZE_COST_EXPONENT, maxMultiplier:cfg.GROWTH_SIZE_COST_MAX_MULTIPLIER
      });
      const cost = cfg.GROWTH_ENERGY_COST_SCALAR * multiplier * (result.nodesAdded * cfg.GROWTH_COST_PER_NODE +
        (springs.length-edge)*cfg.GROWTH_COST_PER_EDGE + result.totalEdgeLength*cfg.GROWTH_COST_PER_EDGE_LENGTH) +
        linksCost(springs,edge);
      stages.push({first, end:cells.length, age:stage.age, cost, threshold:profile.minEnergyRatioToGrow,
        interval:profile.growthCooldownTicks});
      for (let i=first; i<cells.length; i++) {
        const p = cells[i], joint = springs[edge+i-first];
        const anchor = joint.p1 === p ? joint.p2 : joint.p1;
        p.gpuBud = [cells.indexOf(anchor),cells.indexOf(result.tipAxes.get(p))];
      }
      visit.commit();
    }
  }
  return body;
}
