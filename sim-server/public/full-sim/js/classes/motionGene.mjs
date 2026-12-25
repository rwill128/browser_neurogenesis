// Each locus is an independently inherited fraction. Phase, orientation
// and hue wrap through zero. The other traits have real limits.
const loci = ['pace', 'phase', 'drive', 'pulse', 'lag', 'bearing', 'sweep', 'touch', 'sight', 'steer', 'tint'];
export const THRUST_RULES = 195;
export const DEPTH_DRIVE_RULES = 196;
export const DEPTH_SENSE_RULES = 197;
export const FOOD_SENSE_RULES = 207;
export const PREY_SENSE_RULES = 210;
export const SPACING_RULES = 216;
export const HABITAT_RULES = 217;
export const APPETITE_RULES = 218;
export const PURSUIT_RULES = 219;
const directional = [...loci, 'jetOffset', 'motionGain'];
const depthAware = [...directional, 'depthDrive'];
const responses = ['trendDrive', 'trendTurn', 'gradientDrive', 'gradientTurn'];
const depthSensitive = [...depthAware, ...responses, 'depthMemory'];
const foodLoci = ['foodSense', 'foodApproach', 'foodCross', 'foodLead'];
const foodSensitive = [...depthSensitive, ...foodLoci];
const preyLoci = ['preySense', 'preyApproach', 'preyCross', 'preyLead'];
const preySensitive = [...foodSensitive, ...preyLoci];
const spacingLoci = ['spacingSense', 'spacingSimilar', 'spacingGap', 'spacingWeight'];
const spacingSensitive = [...preySensitive, ...spacingLoci];
const habitatLoci = ['sunSense', 'sunTarget', 'sunWeight', 'landSense', 'landTarget', 'landWeight',
  'waterSense', 'waterTarget', 'waterWeight'];
const habitatSensitive = [...spacingSensitive, ...habitatLoci];
const appetiteLoci = ['mealBias', 'hungerBias', 'mealValue', 'preyExposure'];
const appetiteSensitive = [...habitatSensitive, ...appetiteLoci];
const pursuitLoci = ['interceptGain', 'pursuitTurn', 'targetFidelity', 'gripDraw'];
const pursuitSensitive = [...appetiteSensitive, ...pursuitLoci];
const switches = new Set(['foodSense', 'preySense', 'spacingSense', 'spacingSimilar',
  'sunSense', 'landSense', 'waterSense']);
const circular = new Set(['phase', 'bearing', 'tint', 'jetOffset']);

// Many founders try a small departure from a common heading and a weak
// response to drift, with tails spanning both extremes. The bias is only
// at seeding. Offspring mutate the stored fractions on a linear scale.
const nearNeutral = draw => .5 + .5 * (2 * draw() - 1) ** 5;

// Each signal gets its own draws. A silent circuit still carries its aim
// and timing, which can drift before another mutation enables it.
function seedResponse(gene, [sense, approach, cross, lead], draw) {
  gene[sense] = draw() < .8 ? 1 : 0;
  const directed = draw() < .8;
  gene[approach] = directed ? .85 + .15 * draw() : draw();
  gene[cross] = directed ? .42 + .16 * draw() : draw();
  gene[lead] = directed ? .6 + .2 * draw() : draw();
}

// Light favors both extremes. Give each land plateau a fifth of the
// initial draws so an animal can prefer the interior of dry ground or
// open water. Intermediate shore targets and depth targets are uniform.
// Keep drawing targets and weights even when their switches are off.
function seedHabitat(gene, draw) {
  gene.sunSense = draw() < 1/3 ? 1 : 0;
  const light = draw();
  gene.sunTarget = light*light*(3-2*light);
  gene.sunWeight = draw();
  gene.landSense = draw() < 1/3 ? 1 : 0;
  gene.landTarget = Math.min(1, Math.max(0, (draw()-.2)/.6));
  gene.landWeight = draw();
  gene.waterSense = draw() < 1/3 ? 1 : 0;
  gene.waterTarget = draw();
  gene.waterWeight = draw();
}

export function seedMotion(draw, steering, depth, sense, food, prey, spacing, habitat, appetite, pursuit) {
  const gene = {};
  for (const key of loci) gene[key] = draw();
  if (steering) {
    gene.jetOffset = nearNeutral(steering);
    gene.motionGain = nearNeutral(steering);
    // Signed after decoding. Small effects are common but strong
    // suppression and excitation are both reachable at founding.
    if (depth) gene.depthDrive = .5 + .5 * (2 * depth() - 1) ** 3;
    if (depth && sense) {
      for (const key of responses) gene[key] = .5 + .5 * (2 * sense() - 1) ** 3;
      gene.depthMemory = sense();
      if (food) seedResponse(gene, foodLoci, food);
      if (food && prey) seedResponse(gene, preyLoci, prey);
      if (food && prey && spacing) {
        gene.spacingSense = spacing() < .5 ? 1 : 0;
        gene.spacingSimilar = spacing() < .5 ? 1 : 0;
        gene.spacingGap = spacing();
        gene.spacingWeight = spacing();
        if (habitat) {
          seedHabitat(gene, habitat);
          // Keep latent preferences even in a body without both feeding organs.
          if (appetite) {
            for (const key of appetiteLoci) gene[key] = appetite();
            if (pursuit) for (const key of pursuitLoci) gene[key] = pursuit();
          }
        }
      }
    }
  }
  return gene;
}

function inheritResponse(gene, keys, a, b, chance, draw) {
  for (const key of keys) {
    let value = (b && draw() < .5 ? b : a)[key];
    if (chance > 0 && draw() < chance) {
      value = switches.has(key) ? 1 - value :
        Math.min(1, Math.max(0, value + (draw() - draw()) * .18));
    }
    gene[key] = value;
  }
}

export function inheritMotion(a, b, chance, draw, food = draw.food ?? draw,
    prey = draw.prey ?? draw, spacing = draw.spacing ?? draw, habitat = draw.habitat ?? draw,
    appetite = draw.appetite ?? draw, pursuit = draw.pursuit ?? draw) {
  const gene = {};
  const fields = a.depthMemory !== undefined ? depthSensitive :
    a.depthDrive !== undefined ? depthAware : a.jetOffset === undefined ? loci : directional;
  for (const key of fields) {
    let value = (b && draw() < 0.5 ? b : a)[key];
    if (chance > 0 && draw() < chance) {
      value += (draw() - draw()) * 0.18;
      value = circular.has(key) ? value - Math.floor(value) : Math.min(1, Math.max(0, value));
    }
    gene[key] = value;
  }
  if (a.foodSense !== undefined) inheritResponse(gene, foodLoci, a, b, chance, food);
  if (a.preySense !== undefined) inheritResponse(gene, preyLoci, a, b, chance, prey);
  if (a.spacingSense !== undefined) inheritResponse(gene, spacingLoci, a, b, chance, spacing);
  if (a.sunSense !== undefined) inheritResponse(gene, habitatLoci, a, b, chance, habitat);
  if (a.mealBias !== undefined) inheritResponse(gene, appetiteLoci, a, b, chance, appetite);
  if (a.interceptGain !== undefined) inheritResponse(gene, pursuitLoci, a, b, chance, pursuit);
  return gene;
}

export function validMotion(gene, parent, rules) {
  const extended = rules === undefined ? gene?.jetOffset !== undefined : rules >= THRUST_RULES;
  const depth = rules === undefined ? gene?.depthDrive !== undefined : rules >= DEPTH_DRIVE_RULES;
  const sense = rules === undefined ? gene?.depthMemory !== undefined : rules >= DEPTH_SENSE_RULES;
  const food = rules === undefined ? gene?.foodSense !== undefined : rules >= FOOD_SENSE_RULES;
  const prey = rules === undefined ? gene?.preySense !== undefined : rules >= PREY_SENSE_RULES;
  const spacing = rules === undefined ? gene?.spacingSense !== undefined : rules >= SPACING_RULES;
  const habitat = rules === undefined ? gene?.sunSense !== undefined : rules >= HABITAT_RULES;
  const appetite = rules === undefined ? gene?.mealBias !== undefined : rules >= APPETITE_RULES;
  const pursuit = rules === undefined ? gene?.interceptGain !== undefined : rules >= PURSUIT_RULES;
  const fields = pursuit ? pursuitSensitive : appetite ? appetiteSensitive :
    habitat ? habitatSensitive : spacing ? spacingSensitive :
    prey ? preySensitive : food ? foodSensitive :
    sense ? depthSensitive : depth ? depthAware : extended ? directional : loci;
  return !!gene && Object.keys(gene).length === fields.length && fields.every(key =>
    Number.isFinite(gene[key]) && gene[key] >= 0 && gene[key] <= 1 &&
    (!switches.has(key) || Number.isInteger(gene[key])) &&
    (!parent || gene[key] === parent[key]));
}
