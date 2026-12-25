// A body owns one region in the existing mesh arena. Only the first
// command transfers its anatomy. Later jobs share sensory inputs, tissue
// balances and the sky. The proposal includes motors where supported.
import { steeringPlan, seedSteering, initSteering, settleSteering } from './ownerSteering.mjs';
import { applyLight, collectorSlot, lightFrame } from './ownerLight.mjs';
import { sizeShell, seedShell, initShell, packShell, runShell, commitShell } from './ownerShell.mjs';
import { budgetKeys, budgetSize, seedBudget, eligibleBudget, packBudget, initBudget,
  runBudget, commitBudget } from './ownerBudget.mjs';
import { stockColumn, tissuePlan, seedTissues, eligibleTissues, packTissues, initTissues,
  readTissues, writeTissues, commitTissues } from './ownerTissues.mjs';

export { budgetKeys, lightFrame };
export function createOwner(body, start) {
  if (!body.motionGene || !eligibleBudget(body) || !eligibleTissues(body)) return;
  const tissues = start + budgetSize(body);
  const layout = tissuePlan(body);
  const slots = tissues + layout.size;
  const tail = slots + layout.leaves.length + layout.strips.length;
  // The owner pays maintenance before motion, then settles muscle
  // work on that exact pose. Keep the pre- and post-contact balances
  // separate until meals, births and collisions have been reconciled.
  const shell = tail;
  layout.fullShell = true;
  const end = shell ? shell + sizeShell(body) : tail;
  const steering = steeringPlan(body,end);
  // Claims settle after growth and shedding. Retain the original
  // references even when a body changes its live cell array in place.
  const settlement=steering?.end ?? end;
  return { start, tissues, slots, layout, settlement, sites:body.massPoints.slice(),
    stock:stockColumn(tissues,layout.n), shell, steering, end:settlement + 3 + 2*layout.n,
    genes:body.surfaceGenes, lane:-1 };
}

export function prepareOwner(plan, field, d, job, lane, tick) {
  const { body, owner } = plan;
  // Let the first live turn initialize the optional account fields
  // in the same order as a serial newborn, including depth memory.
  if (!owner || (!body.lastExchange && body.spatialGrid?.nutrientExchange?.active) ||
      (!job.light.count && (owner.layout.leaves.length || owner.layout.strips.length)) ||
      owner.genes !== body.surfaceGenes || !eligibleBudget(body) ||
      !eligibleTissues(body,owner.layout) || owner.end > d.length) return false;
  if (owner.steering && !plan.remote) d[owner.steering.start] = 0;
  plan.dye = body._getDyeEcologyStateAtBodyCenter(true);
  owner.carried = owner.lane === lane && owner.acceptedTick === tick-1 &&
    d[owner.tissues]+1 === body.absoluteAgeTicks;
  if (!packBudget(body, d, owner.start, owner.carried)) return false;
  if (owner.shell && !packShell(body,d,owner.shell)) return false;
  if (packTissues(body,d,owner.tissues,owner.carried,owner.layout,!!field.land,
      plan.remote && owner.commandTick===tick-1) !== owner.slots) return false;
  owner.sentTick = tick;
  let cursor = owner.slots;
  for (const p of owner.layout.leaves) d[cursor++] = collectorSlot(field,p);
  for (const s of owner.layout.strips) d[cursor++] = collectorSlot(field,s);
  if (owner.lane !== lane) {
    (job.seeds ??= []).push({
      key:plan.start, start:owner.start, tissues:owner.tissues, slots:owner.slots, settlement:owner.settlement,
      shell:owner.shell, armor:owner.shell ? seedShell(body) : undefined,
      budget:seedBudget(body), tissue:seedTissues(body), steering:seedSteering(body,owner.steering),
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
    draft.input = { settlement:seed.settlement, start:seed.start, slots:seed.slots, shell:seed.shell, tissues:seed.tissues };
    draft.layout = initTissues(body,seed.tissue);
    initBudget(body,seed.budget);
    draft.steering = initSteering(body,seed.steering);
    if (seed.shell) initShell(body,seed.armor);
  }
}

export function fundOwner(state, d, water, cells, dt) {
  const { body, input, layout } = state;
  if (input.tissues + layout.size !== input.slots) return false;
  let cursor = input.slots;
  for (const p of layout.leaves) p.collectorSlot = d[cursor++];
  for (const s of layout.strips) s.collectorSlot = d[cursor++];
  water.canopy.invalid = false;
  if (readTissues(body,d,input.tissues,layout) !== input.slots) return false;
  if (!runBudget(body, d, input.start, water, cells, dt, state.steering) || water.canopy.invalid || body.isUnstable)
    return false;
  if (writeTissues(body,d,input.tissues,layout,!!input.shell) !== input.slots) return false;
  return !input.shell || runShell(body,d,input.shell,dt);
}

export function settleOwner(plan, d, dt, stats) {
  const { body, owner } = plan;
  owner.acceptedTick = owner.sentTick;
  if (plan.remote) {
    settleSteering(body,owner.steering,d,stats);
    owner.commandTick = owner.sentTick;
  }
  commitBudget(body,d,owner.start,dt,owner);
  commitTissues(body,d,owner.tissues,owner.layout,!!owner.shell);
  if (owner.shell) commitShell(body,d,owner.shell);
}
