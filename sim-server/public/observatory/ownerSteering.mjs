// Motor decisions share the same lifetime and publication fence as the
// metabolic and physics proposal. Nothing touches live clock state, sensory
// memory or the viewer until the coordinator accepts the entire proposal.
import { supportsWorkerSteering } from './ownerRules.mjs';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';
import config from '../full-sim/js/config.js';
import { commandPlan, seedCommands, packCommands, initCommands, readCommands,
  writeCommands, commitCommands } from './ownerCommands.mjs';
import { FOOD_SIZE, packFood, readFood, writeFood, commitFood } from './ownerFood.mjs';
import { TARGET_SIZE, packTargets, readTargets, writeTargets, commitTargets } from './ownerTargets.mjs';

export const steeringKeys = [
  'WORLD_WIDTH','WORLD_HEIGHT','GRID_CELL_SIZE','SENSORY_CONTROL',
  'PHOTOSYNTH_FORCE_RIGID_CONNECTED_SPRINGS','PHOTOSYNTH_NEUTRALIZE_NON_PHOTOSYNTH_NEIGHBORS',
  'PREDATOR_RADIUS_GENE_MIN','ACTUATION_INTERVAL_GENE_MIN','ACTUATION_INTERVAL_GENE_MAX',
  ...['GRABBER','EMITTER','SWIMMER','EATER','PREDATOR','JET','ATTRACTOR','REPULSOR','DEFAULT']
    .map(k=>'ACTUATION_COOLDOWN_MULTIPLIER_'+k),
];

// Optional inspector record for the three habitat preferences. A fresh
// reading of zero and a held command have different display semantics.
const WATCH=1, FOOD=2, ENABLED=4;
const HABITAT=1+TARGET_SIZE+FOOD_SIZE, COMMANDS=HABITAT+13;
function noteHabitat(body,cue) { body.spatialGrid.habitatSample=cue; }
function savePreference(d,k,p) {
  d[k]=p ? p.value : NaN;
  if (p) { d[k+1]=p.x; d[k+2]=p.y; }
}
function loadPreference(d,k) {
  return Number.isNaN(d[k]) ? null : {value:d[k],x:d[k+1],y:d[k+2]};
}

export function steeringPlan(b,start) {
  // The adaptive controller can sample and learn during its turn. Only
  // inherited rhythms without optical or recurrent state travel here.
  if (!supportsWorkerSteering(config.EVOLUTION_RULES) || !b.motionGene || b.modulation || b.numEyeNodes ||
      !b.brain || !b.blueprintPoints || b.restAxis===undefined) return;
  const plan=commandPlan(b);
  if (!plan) return;
  return {start,end:start+COMMANDS+plan.size,plan,axis:b.brain.replacementAxis,
    gene:b.motionGene,points:b.blueprintPoints};
}

export function seedSteering(b,s) {
  if (!s) return;
  return {start:s.start,commands:seedCommands(b,s.plan),
    axis:s.axis,rest:b.restAxis,diet:b.dispersalGenes && {
      digestion:b.dispersalGenes.digestion,breadth:b.dispersalGenes.breadth},
    points:s.points.map(p=>({policyLocus:p.policyLocus,relX:p.relX,relY:p.relY})),
    mouths:b.numEaterNodes,fangs:b.numPredatorNodes};
}

export function initSteering(b,seed) {
  if (!seed) return;
  b.blueprintPoints=seed.points;
  b.dispersalGenes=seed.diet;
  b.restAxis=seed.rest;
  b.brain ??= {};
  b.brain.replacementAxis=seed.axis;
  b.numEyeNodes=0;
  b.numEaterNodes=seed.mouths;
  b.numPredatorNodes=seed.fangs;
  return {start:seed.start,plan:initCommands(b,seed.commands),axis:seed.axis};
}

export function packSteering(b,s,cells,d,carry,light) {
  const {start:k,plan}=s, g=b.motionGene, grid=b.spatialGrid;
  if (g!==s.gene || s.axis!==b.brain.replacementAxis || b.blueprintPoints!==s.points ||
      b._prepareCommands!==SoftBody.prototype._prepareCommands ||
      !config.SENSORY_CONTROL || config.PHOTOSYNTH_FORCE_RIGID_CONNECTED_SPRINGS ||
      grid.observeHabitat) return false;
  if (!packCommands(b,plan,d,k+COMMANDS,carry)) return false;
  // If the solar job missed its deadline we have no reliable rock shade
  // and climate snapshot. No arbitrary light sample may replace it.
  if (plan.turning && g.sunSense && !light.input) return false;
  if (!packTargets(b,cells,d,k+1,plan.turning,plan.fang)) return false;
  const food=plan.turning && g.foodSense;
  if (food && !packFood(b,d,k+1+TARGET_SIZE,cells)) return false;
  d[k]=ENABLED | (food ? FOOD : 0) | (plan.turning && grid.watchHabitat ? WATCH : 0);
  return true;
}

// Called on the owning worker with opening reserves and field inputs
// installed, before the ordinary energy update charges the new stroke.
export function runSteering(b,s,d,water,cells,dt) {
  const {start:k,plan}=s, flags=d[k], grid=b.spatialGrid;
  if (!(flags & ENABLED)) return true;
  if (readCommands(b,plan,d,k+COMMANDS)===false) return false;
  readTargets(b,cells,d,k+1);
  if ((flags & FOOD) && readFood(b,d,k+1+TARGET_SIZE,cells)===false) return false;
  grid.watchHabitat=flags & WATCH ? noteHabitat : undefined;
  grid.habitatSample=undefined;
  b._prepareCommands(dt,water,cells,true);
  if (flags & FOOD) writeFood(b,d,k+1+TARGET_SIZE);
  writeTargets(b,d,k+1);
  if (flags & WATCH) {
    const r=grid.habitatSample, at=k+HABITAT;
    d[at]=r===undefined ? -2 : r===null ? -1 : r.weight;
    if (r) {
      d[at+1]=r.x; d[at+2]=r.y;
      savePreference(d,at+3,r.sun);
      savePreference(d,at+6,r.land);
      savePreference(d,at+9,r.water);
    }
  }
  // A folded body may have to establish a new material reference frame.
  // The live turn alone can bind the surviving cells to that frame.
  if (b.brain.replacementAxis!==s.axis) {
    b.brain.replacementAxis=s.axis;
    return false;
  }
  return writeCommands(b,plan,d,k+COMMANDS)!==false;
}

export function settleSteering(b,s,d,stats) {
  const k=s.start, flags=d[k], grid=b.spatialGrid;
  commitCommands(b,s.plan,d,k+COMMANDS);
  if (flags & WATCH) {
    const i=k+HABITAT;
    if (d[i]!==-2) grid.watchHabitat?.(b,d[i]===-1 ? null : {
      x:d[i+1],y:d[i+2],weight:d[i],sun:loadPreference(d,i+3),
      land:loadPreference(d,i+6),water:loadPreference(d,i+9),
    });
  }
  if (flags & FOOD) commitFood(b,d,k+1+TARGET_SIZE,stats);
  commitTargets(b,d,k+1);
  grid.observeFood?.genetic?.(b);
}
