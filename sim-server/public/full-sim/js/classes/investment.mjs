// Account separately for capital spent by the growth and reproductive
// clocks. Only the physical caller can debit reserves or build tissue.
export const INVESTMENT_RULES = 98;

export function invest(body, paid) {
  body.autonomousInvestment = (body.autonomousInvestment ?? 0) + paid;
}

export function rememberInvestment(body, nd, cost, feedback) {
  nd.lastInvestment = {
    age: body.absoluteAgeTicks,
    change: body.creatureEnergy - nd.previousEnergyForReward,
    gift: (body.energyTransferredToOffspring ?? 0) - nd.previousTransfer,
    cost,
    feedback,
  };
}

const paid = (v) => Number.isFinite(v) && v >= 0;

export function validInvestment(body) {
  const nd = body.brain?.brainNode?.neuronData;
  const spent = body.autonomousInvestment ?? 0;
  const transfer = body.energyTransferredToOffspring ?? 0;
  if (!paid(spent) || !paid(transfer)) return false;
  if (!nd) return true;
  if (nd.pendingState || nd.previousInvestment !== undefined) {
    if (!paid(nd.previousInvestment) || nd.previousInvestment > spent) return false;
    if (!paid(nd.previousTransfer) || nd.previousTransfer > transfer) return false;
  }
  const r = nd.lastInvestment;
  if (r === undefined) return true;
  return (
    !!r &&
    Number.isSafeInteger(r.age) &&
    r.age >= 0 &&
    r.age <= body.absoluteAgeTicks &&
    Number.isFinite(r.change) &&
    paid(r.gift) &&
    r.gift <= nd.previousTransfer &&
    r.cost > 0 &&
    r.cost <= nd.previousInvestment &&
    Number.isFinite(r.feedback) &&
    r.change + r.gift + r.cost === r.feedback
  );
}
