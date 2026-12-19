// The weight of an earlier choice on a later outcome decays once per
// tick. This is independent of which senses retain a changing signal.
export const CREDIT_TIME_RULES = 102;
export const STANDARD_DISCOUNT = 0.98;
const MIN_TICKS = 2,
  MAX_TICKS = 256;
export const creditTicks = (discount) => -Math.LN2 / Math.log(discount);
export const discountFromTicks = (ticks) => 2 ** (-1 / ticks);

export function validDiscount(value) {
  return (
    Number.isFinite(value) && value >= discountFromTicks(MIN_TICKS) && value <= discountFromTicks(MAX_TICKS)
  );
}

// Use a separate seeded stream once the whole population exists. Vary
// the time scale continuously between 1/4 and 4 times the old value.
export function seedCreditTime(population, random) {
  for (const b of population) {
    const gene = b.temporalGene;
    gene.creditDecay = STANDARD_DISCOUNT ** (2 ** (4 * random() - 2));
    const circuit = b.brain?.brainNode?.neuronData?.temporal;
    if (circuit) circuit.gene.creditDecay = gene.creditDecay;
  }
}

export function varyCreditTime(gene, probability, random) {
  const discount = gene.creditDecay ?? STANDARD_DISCOUNT;
  const draw = random.creditTime ?? random;
  if (!(probability > 0) || draw() >= probability) return discount;
  const ticks = creditTicks(discount) * 2 ** (2 * draw() - 1);
  return discountFromTicks(Math.max(MIN_TICKS, Math.min(MAX_TICKS, ticks)));
}

// A command has weight two at settlement, then g, g², ... Distinct
// centered independent scores give a sum of squared coefficients
// 4 + g²/(1-g²). Keep the nominal step size comparable across times.
// Real trajectories need not have independent scores.
export function creditPowerRatio(g) {
  const weight = v => 4 + v * v / (1 - v * v);
  return weight(g) / weight(STANDARD_DISCOUNT);
}
