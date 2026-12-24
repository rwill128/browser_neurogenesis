// A body owns one region in the existing mesh arena. Only the first
// command transfers its anatomy. Later commands carry the current sensory
// outputs, tissue balances and a reference to the shared sky.
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { applyLight, collectorSlot, lightFrame } from './ownerLight.mjs';
import { sizeShell, seedShell, initShell, packShell, runShell, commitShell } from './ownerShell.mjs';
import { budgetKeys, budgetSize, seedBudget, eligibleBudget, packBudget, initBudget,
  runBudget, commitBudget } from './ownerBudget.mjs';
import { tissueSize, seedTissues, eligibleTissues, packTissues, initTissues,
  readTissues, writeTissues, commitTissues } from './ownerTissues.mjs';

export { budgetKeys, lightFrame };
export function createOwner(body, start) {
  if (!body.motionGene || !eligibleBudget(body) || !eligibleTissues(body)) return;
  const tissues = start + budgetSize(body);
  const slots = tissues + tissueSize(body);
  const leaves = body.massPoints.filter(p => p.nodeType === N.PHOTOSYNTHETIC);
  const strips = body.springs.filter(s => s.photo > 0);
  const tail = slots + leaves.length + strips.length;
  const shell = body.bends?.some(b=>b.flexor) ? tail : 0;
  return { start, tissues, slots, leaves, strips, shell, end:shell ? shell + sizeShell(body) : tail,
    muscles:body.muscles, genes:body.surfaceGenes, lane:-1 };
}

export function prepareOwner(plan, field, d, job, lane, tick) {
  const { body, owner } = plan;
  // Let the first live turn initialize the optional account fields
  // in the same order as a serial newborn, including depth memory.
  if (!owner || (!body.lastExchange && body.spatialGrid?.nutrientExchange?.active) ||
      (!job.light.count && (owner.leaves.length || owner.strips.length)) ||
      owner.genes !== body.surfaceGenes || owner.muscles !== body.muscles ||
      !eligibleBudget(body) || !eligibleTissues(body) ||
      owner.tissues + tissueSize(body) !== owner.slots) return false;
  plan.dye = body._getDyeEcologyStateAtBodyCenter(true);
  if (!packBudget(body, d, owner.start)) return false;
  if (owner.shell && !packShell(body,d,owner.shell)) return false;
  owner.carried = owner.lane === lane && owner.acceptedTick === tick-1 &&
    d[owner.tissues]+1 === body.absoluteAgeTicks;
  if (packTissues(body, d, owner.tissues, owner.carried) !== owner.slots) return false;
  owner.sentTick = tick;
  let cursor = owner.slots;
  for (const p of owner.leaves) d[cursor++] = collectorSlot(field,p);
  for (const s of owner.strips) d[cursor++] = collectorSlot(field,s);
  if (owner.lane !== lane) {
    (job.seeds ??= []).push({
      key:plan.start, start:owner.start, tissues:owner.tissues, slots:owner.slots,
      shell:owner.shell, armor:owner.shell ? seedShell(body) : undefined,
      budget:seedBudget(body), tissue:seedTissues(body),
      leaves:owner.leaves.map(p=>body.massPoints.indexOf(p)),
      strips:owner.strips.map(s=>body.springs.indexOf(s)),
    });
    owner.lane = lane;
  }
  return true;
}

// An unaccepted proposal is private to this worker. The coordinator
// never has to undo a nutrient debit, a spring impulse or a motor choice.
export function installOwners(plans, job, water, decode) {
  applyLight(water,job.light);
  if (job.seeds) for (const seed of job.seeds) {
    const state = plans.get(seed.key);
    const draft = state.owner = decode(job.data, seed.key, state.body.massPoints.length);
    const {body} = draft;
    draft.input = { start:seed.start, slots:seed.slots, shell:seed.shell, tissues:seed.tissues };
    draft.leaves = seed.leaves.map(i=>body.massPoints[i]);
    draft.strips = seed.strips.map(i=>body.springs[i]);
    initTissues(body,seed.tissue);
    initBudget(body,seed.budget);
    if (seed.shell) initShell(body,seed.armor);
  }
}

export function fundOwner(state, d, water, cells, dt) {
  const { body, input } = state;
  let cursor = input.slots;
  for (const p of state.leaves) p.collectorSlot = d[cursor++];
  for (const s of state.strips) s.collectorSlot = d[cursor++];
  water.canopy.invalid = false;
  if (readTissues(body, d, input.tissues) !== input.slots) return false;
  if (!runBudget(body, d, input.start, water, cells, dt) || water.canopy.invalid || body.isUnstable)
    return false;
  if (writeTissues(body, d, input.tissues) !== input.slots) return false;
  return !input.shell || runShell(body,d,input.shell,dt);
}

export function settleOwner(plan, d, dt) {
  const { body, owner } = plan;
  owner.acceptedTick = owner.sentTick;
  commitBudget(body,d,owner.start,dt);
  commitTissues(body,d,owner.tissues);
  if (owner.shell) commitShell(body,d,owner.shell);
}
