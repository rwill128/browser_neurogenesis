// These are fractions of acquired changes on matching connections. They
// carry neither neural activity nor a parent's credit, rewards or actions.
export const LEARNING_TRANSFER = 0.25;
export const retentionKeys = Object.freeze(['keepCore', 'keepLocal', 'keepDirect', 'keepMixed']);

export function copyRetention(to, from) {
  if (!retentionKeys.some((key) => from[key] !== undefined)) return to;
  for (const key of retentionKeys) {
    const value = from[key];
    if (!(Number.isFinite(value) && value >= 0 && value <= 1))
      throw new Error('Invalid learning retention in temporal gene.');
    to[key] = value;
  }
  return to;
}

export function sameRetention(a, b) {
  return retentionKeys.every((key) => a[key] === b[key]);
}

// Use an independent stream after the founding population has been built.
// U cubed places more initial probability near zero while keeping the
// expected retention at the previous one quarter. All fractions can evolve.
export function seedRetention(population, random) {
  for (const b of population) {
    const gene = b.temporalGene;
    for (const key of retentionKeys) gene[key] = random() ** 3;
    const circuit = b.brain?.brainNode?.neuronData?.temporal;
    if (circuit) copyRetention(circuit.gene, gene);
  }
}

// Operate only on an offspring's own copy, before any neural parameters
// arrive. External plans with no fractions use the historical baseline.
export function varyRetention(gene, probability, random) {
  for (const key of retentionKeys) {
    let fraction = gene[key] ?? LEARNING_TRANSFER;
    if (probability > 0 && random() < probability)
      fraction = Math.max(0, Math.min(1, fraction + 0.2 * (2 * random() - 1)));
    gene[key] = fraction;
  }
  return gene;
}
