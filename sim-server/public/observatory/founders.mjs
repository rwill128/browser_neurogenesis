import { ANTICIPATION_RULES, seedAnticipation } from '../full-sim/js/classes/expectation.mjs';
import { CREDIT_TIME_RULES, seedCreditTime } from '../full-sim/js/classes/creditTime.mjs';
import { MOUNT_RULES, seedMounts } from '../full-sim/js/engine/mountGene.mjs';
import { STROKE_RULES, seedStrokes } from '../full-sim/js/engine/growthStroke.mjs';
import { SEQUENCE_RULES, seedSequences } from '../full-sim/js/engine/sequenceGene.mjs';
import { CLOSING_REACH_RULES, seedClosingReach } from '../full-sim/js/engine/closingReach.mjs';
import { seedCoupling } from '../full-sim/js/classes/propulsion.mjs';
import { seedRetention } from '../full-sim/js/classes/retention.mjs';
import { seedBranches } from '../full-sim/js/engine/branches.mjs';
import { JAW_RULES, seedJaws } from '../full-sim/js/classes/jawGenes.mjs';
import { PURSUIT_RULES } from '../full-sim/js/classes/motionGene.mjs';
import { mulberry32 } from '../full-sim/js/engine/random.mjs';
import { FRAME_RULES, frameStroke } from '../full-sim/js/engine/embryonicStroke.mjs';
import { LINK_RULES, seedLinks } from '../full-sim/js/engine/linkGenes.mjs';
import { SEGMENT_RULES, segmentLinkKey } from '../full-sim/js/engine/segmentPlan.mjs';
import { PLAN_KINDS } from '../full-sim/js/engine/planKind.mjs';
import { segmentFrame, segmentTissues } from '../full-sim/js/engine/segmentFrame.mjs';
import { symmetricFrame } from '../full-sim/js/engine/symmetricFrame.mjs';
import { ORGAN_PATTERN_RULES, expressOrgan, rowOf } from '../full-sim/js/engine/organPattern.mjs';
import { seedFangBias, seedWeapons } from '../full-sim/js/classes/weaponGenes.mjs';
import { FANG_BIAS_RULES } from '../full-sim/js/classes/fangControl.mjs';
import { MOTOR_GAIN_RULES, seedMotorGains } from '../full-sim/js/classes/motorGains.mjs';
import { KIN_RULES, seedKin } from '../full-sim/js/classes/kinGene.mjs';
import config from '../full-sim/js/config.js';
import { canAttach } from '../full-sim/js/engine/inheritedGeometry.mjs';
import { FOOT_RULES } from '../full-sim/js/engine/land.mjs';
import {
  NodeType as N,
  MovementType as M,
  EyeTargetType as Eye,
  RLRewardStrategy,
} from '../full-sim/js/classes/constants.js';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';

// A new arrival uses the same independent streams as a member
// of the initial population, seeded without consuming the world's stream.
export function seedFounderTraits(population, seed, rules) {
  if (rules >= 12) seedBranches(population, mulberry32(seed ^ 0x54d7995d), rules);
  if (rules >= STROKE_RULES) seedStrokes(population, mulberry32(seed ^ 0xf1973be3));
  if (rules >= MOUNT_RULES) seedMounts(population, mulberry32(seed ^ 0x4d4f554e));
  if (rules >= CLOSING_REACH_RULES) seedClosingReach(population, mulberry32(seed ^ 0x434c4f53));
  if (rules >= ANTICIPATION_RULES) seedAnticipation(population, mulberry32(seed ^ 0x41544e43));
  if (rules >= CREDIT_TIME_RULES) seedCreditTime(population, mulberry32(seed ^ 0x43524454));
  if (rules >= 43) seedRetention(population, mulberry32(seed ^ 0x2dfca253));
  if (rules >= 62) seedCoupling(population, mulberry32(seed ^ 0x464c4f57));
  if (rules >= SEQUENCE_RULES) seedSequences(population, mulberry32(seed ^ 0x53544550));
}

// Seed the population with connected, load-bearing triangles. An open edge can
// sprout another triangle on either side of the axis. Persistence, spread and
// taper control the geometry independently of diet, sensing and actuation.
function scaffold(count, random) {
  const points = [
    [0, 0],
    [1, 0],
  ];
  const edges = [[0, 1]];
  // Roles and actual radii are drawn later. Reserve just the maximum
  // possible normalized cell radius while extending the starter mesh.
  const strict = config.EVOLUTION_RULES >= 28;
  const disk = ([relX, relY]) => ({ relX, relY, radius: 0.322 });
  const cells = strict ? points.map(disk) : [];
  const links = [{ p1Index: 0, p2Index: 1 }];
  const front = [
    [0, 1],
    [1, 0],
  ];
  const persistence = random();
  const taper = 0.65 + random() * 0.62;
  const spread = 0.63 + random() * 0.61;
  while (points.length < count && front.length) {
    const slot = random() < persistence ? front.length - 1 : Math.floor(random() * front.length);
    const [a, b] = front.splice(slot, 1)[0];
    const [x, y] = points[a],
      [u, v] = points[b];
    const dx = u - x,
      dy = v - y,
      d = Math.hypot(dx, dy);
    const h = spread * (0.78 + 0.42 * random()) * (1 + ((taper - 1) * points.length) / count);
    const along = 0.18 + 0.64 * random();
    const p = x + dx * along - (dy * h) / d,
      q = y + dy * along + (dx * h) / d;
    if (strict) {
      const tip = disk([p, q]);
      if (!canAttach(cells, links, tip, [a, b])) continue;
      links.push({ p1Index: a, p2Index: cells.length }, { p1Index: cells.length, p2Index: b });
      cells.push(tip);
    } else if (points.some(([px, py]) => (p - px) ** 2 + (q - py) ** 2 < 0.54 ** 2)) continue;
    const i = points.push([p, q]) - 1;
    edges.push([a, i], [i, b]);
    const left = [a, i],
      right = [i, b];
    if (random() < 0.5) front.push(left, right);
    else front.push(right, left);
  }
  return { points, edges };
}

// Build from the same bag of organs as an irregular founder. Where the
// draw contains a second copy of an organ, let the matching row on another
// ray use it. Symmetry never adds or replaces tissue in the sampled bag.
function repeatedTissues(sites, roles, rng) {
  const rows = new Map();
  const tissue = sites.map((site, i) => {
    const key = site ? Math.abs(site) % 16 : -i;
    let row = rows.get(key);
    if (!row) {
      row = { mass: 0.38 + rng() * 0.32, bending: 0.22 + rng() * 0.75, members: [] };
      rows.set(key, row);
    }
    row.members.push(i);
    return { mass: row.mass, bending: row.bending };
  });
  const axial = sites.flatMap((s, i) => (!s ? [i] : []));
  const center = axial[Math.floor(rng() * axial.length)];
  tissue[center].nodeType = roles.shift();
  const deck = [...rows.values()];
  while (deck.length) {
    const { members } = deck.splice(Math.floor(rng() * deck.length), 1)[0];
    if (members[0] === center) continue;
    // A random rotation of ray order avoids a privileged first sector.
    const start = Math.floor(rng() * members.length);
    let previous;
    for (let j = 0; j < members.length; j++) {
      const same = roles.indexOf(previous);
      const slot = same >= 0 ? same : Math.floor(rng() * roles.length);
      previous = roles.splice(slot, 1)[0];
      tissue[members[(start + j) % members.length]].nodeType = previous;
    }
  }
  return tissue;
}

// A row represents one organ choice, regardless of how many arms execute it.
// Reserve one row for intake. Independent axial cells and both prongs of a
// fork can have different jobs. Occasionally a single site starts released.
function patternedTissues(sites, first, organs, rng, pick) {
  const rows = [...new Set(sites.filter(Boolean).map(s => Math.abs(s) & 15))];
  const end = Math.max(...rows.map(r => r & 7));
  const tips = rows.filter(r => (r & 7) === end);
  const intake = pick(rng() < .75 ? rows.filter(r => !tips.includes(r)) : rows);
  const release = rng() < .17 ? pick(sites.filter(Boolean)) : null;
  const genes = [];
  return sites.map((site, i) => {
    if (!site) return {
      mass: .38 + rng() * .32, bending: .55 + rng() * .44, nodeType: i ? pick(organs) : first,
    };
    const row = Math.abs(site) & 15;
    if (!genes[row]) {
      const nodeType = row === intake ? pick([N.PHOTOSYNTHETIC, N.PHOTOSYNTHETIC, N.EATER])
        : tips.includes(row) ? pick([...organs, N.PREDATOR, N.PREDATOR, N.PREDATOR])
        : pick(organs);
      genes[row] = { nodeType, mass: .38 + rng() * .32, bending: .6 + rng() * .39, organRepeat: true };
    }
    return site === release ? { ...genes[row], organRepeat: false, nodeType: pick(organs) } : genes[row];
  });
}

function expressRows(body, rng) {
  seedWeapons(body, config.EXPLORATION_SEED);
  const source = [];
  for (const p of body.blueprintPoints) {
    if (!p.organRepeat) continue;
    const row = rowOf(p);
    if (source[row]) expressOrgan(p, source[row]);
    else {
      source[row] = p;
      if (p.nodeType === N.PREDATOR) p.thorn = rng() < .5;
    }
  }
}

export class Founder extends SoftBody {
  createShape(x, y, _parent, plan) {
    const rand = Math.random;
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    this.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
    const angle = rand() * 2 * Math.PI,
      size = 4.7 + rand() * 2.8;
    const count = 7 + Math.floor(rand() * 6);
    let mesh;
    const patterns = config.EVOLUTION_RULES >= ORGAN_PATTERN_RULES;
    // A restricted start draws the frame, just as a floor request names it.
    // Leave unrestricted worlds on their historical random stream.
    const restricted = config.PLAN_KINDS?.length < PLAN_KINDS.length;
    if (restricted && !plan) plan = pick(config.PLAN_KINDS);
    const layout = patterns && !plan ? rand() : 1;
    // A run of rejected meshes must not introduce an excluded freeform
    // founder. The midpoint dimensions give a valid frame for every count.
    const midpoint = () => .5;
    if (config.EVOLUTION_RULES >= SEGMENT_RULES && (layout < .26 || plan === 'segmented')) {
      for (let trial = 0; trial < 5 && !mesh; trial++) mesh = segmentFrame(rand, canAttach, config.EVOLUTION_RULES);
      if (restricted && !mesh) mesh = segmentFrame(midpoint, canAttach, config.EVOLUTION_RULES);
    }
    if (!mesh && (layout < .78 || plan === 'radial' || plan === 'bilateral')) {
      const reflect = plan ? plan === 'bilateral' : undefined;
      for (let trial = 0; trial < 5 && !mesh; trial++) mesh = symmetricFrame(count, rand, canAttach, reflect);
      if (restricted && !mesh) mesh = symmetricFrame(count, midpoint, canAttach, reflect);
    }
    const patterned = !!mesh;
    if (!mesh && !plan && config.EVOLUTION_RULES >= FRAME_RULES && rand() < (patterns ? .22 : .64)) {
      for (let trial = 0; trial < 5 && !mesh; trial++) mesh = frameStroke(count, rand, canAttach);
    }
    mesh ??= scaffold(count, rand);
    // A narrow scaffold can close both sides of its first edge. Keep
    // enough sites for the same independently sampled starting traits.
    for (let attempt = 0; config.EVOLUTION_RULES >= 28 && mesh.points.length < 5 && attempt < 16; attempt++)
      mesh = scaffold(count, rand);
    const { points, edges } = mesh;
    const cx = points.reduce((s, p) => s + p[0], 0) / points.length,
      cy = points.reduce((s, p) => s + p[1], 0) / points.length;
    // Independent distributions. No prescribed sensory-to-motor wiring.
    const uptake = [N.PHOTOSYNTHETIC, N.PHOTOSYNTHETIC, N.EATER, N.PREDATOR];
    const primary = patterned ? null : pick(uptake);
    const eyes = config.SPAWN_EYES !== false;
    const organs = [N.SWIMMER];
    if (config.DYES_ENABLED !== false) organs.push(N.EMITTER, N.EMITTER);
    if (config.FIELD_ORGANS_ENABLED !== false) organs.push(N.REPULSOR, N.ATTRACTOR);
    organs.push(N.JET);
    if (eyes) organs.push(N.EYE);
    organs.push(...uptake);
    // On mixed land and water maps give a foot the same total weight
    // as both water motors. Repeated rows draw once, including trunk
    // and tip sites. No site, birthplace, muscle or rhythm is required.
    const tidal = config.DRY_LAND && config.EVOLUTION_RULES >= FOOT_RULES;
    if (tidal) organs.push(N.FOOT, N.FOOT);
    // Only the neural controller and older genetic worlds reserve a
    // neuron. Adaptive bodies can draw neurons like other organs. The
    // current genetic controller gives every site a functional role.
    const freeSite = config.ADAPTIVE_RHYTHMS || config.SPAWN_NEURONS === false;
    if (config.ADAPTIVE_RHYTHMS) organs.push(N.NEURON, N.NEURON);
    const first = freeSite ? pick(organs) : N.NEURON;
    const motors = tidal ? [N.SWIMMER, N.JET, N.FOOT, N.FOOT] : [N.SWIMMER, N.JET];
    // An unpatterned founder used to reserve one eye. Release the site
    // to the ordinary organ draw when eyes are excluded in this world.
    const roles = patterned ? null : [first, eyes ? N.EYE : pick(organs), pick(motors), primary, rand() < 0.7 ? primary : pick(uptake)];
    while (roles && roles.length < points.length) roles.push(rand() < 0.24 ? primary : pick(organs));
    const pigment = [0, 1, 2].map(() => Math.floor(28 + rand() * 227));
    const sites = mesh.sites;
    const tissues = mesh.sections ? segmentTissues(mesh.sections, first, organs, rand, pick, freeSite, config.EVOLUTION_RULES)
      : patterned ? patternedTissues(sites, first, organs, rand, pick)
      : sites ? repeatedTissues(sites, roles, rand) : null;
    for (const [i, [u, v]] of points.entries()) {
      const address = sites?.[i];
      const nodeType = tissues ? tissues[i].nodeType : roles.splice(Math.floor(rand() * roles.length), 1)[0];
      this.blueprintPoints.push({
        relX: ((u - cx) * Math.cos(angle) - (v - cy) * Math.sin(angle)) * size,
        relY: ((u - cx) * Math.sin(angle) + (v - cy) * Math.cos(angle)) * size,
        nodeType,
        ...(sites || mesh.sections
          ? {
              radius: size * mesh.cells[i].radius,
              mass: tissues[i].mass,
              bending: tissues[i].bending,
              ...(tissues[i].organRepeat ? { organRepeat: true } : {}),
              ...mesh.sections?.[i],
              ...(address === undefined ? {} : { frameSite: address }),
            }
          : {
              radius: size * (0.205 + rand() * 0.117),
              mass: 0.38 + rand() * 0.32,
            }),
        movementType: nodeType === N.SWIMMER || nodeType === N.FOOT ? M.NEUTRAL : M.FLOATING,
        dyeColor: [...pigment],
        canBeGrabber: rand() < 0.16,
        neuronDataBlueprint: nodeType === N.NEURON ? { hiddenLayerSize: 7 + Math.floor(rand() * 10) } : null,
        activationIntervalGene: 1 + Math.floor(rand() * 4),
        predatorRadiusGene: 4 + 3 * rand(),
        eyeTargetType: rand() < 0.5 ? Eye.PARTICLE : Eye.FOREIGN_BODY_POINT,
      });
    }
    if (patterned) expressRows(this, rand);
    if (config.EVOLUTION_RULES >= FANG_BIAS_RULES) {
      // Older frames share an initial angle even at independent sites.
      // Set that angle first so it cannot overwrite their separate biases.
      if (!patterned) seedWeapons(this, config.EXPLORATION_SEED);
      seedFangBias(this, config.EXPLORATION_SEED);
    }
    if (config.EVOLUTION_RULES >= MOTOR_GAIN_RULES) seedMotorGains(this, config.EXPLORATION_SEED);
    if (config.EVOLUTION_RULES >= KIN_RULES) seedKin(this, config.EXPLORATION_SEED);
    if (config.EVOLUTION_RULES >= JAW_RULES) seedJaws(this, config.EXPLORATION_SEED);
    // Give the founding pool variation in the same contractility that
    // descendants can gain or lose. The draw knows neither birthplace
    // nor grip placement. Repeated arms share their link material.
    const muscle = config.DRY_LAND || config.EVOLUTION_RULES >= PURSUIT_RULES
      ? mulberry32(config.EXPLORATION_SEED ^ Math.imul(1 + this.id, 0x2c1b3c6d)) : null;
    const materials = sites || mesh.sections ? new Map() : null;
    for (const [a, b] of edges) {
      const p = this.blueprintPoints[a],
        q = this.blueprintPoints[b];
      // Homologous links start with the same properties. A chord supports
      // the arm bases without locking their movements together.
      const chord =
        sites && sites[a] && sites[b] && Math.abs(sites[a]) % 16 === 1 && Math.abs(sites[b]) % 16 === 1;
      const key = mesh.sections ? segmentLinkKey(p, q)
        : !sites || !sites[b] ? null : chord ? 0 : Math.abs(sites[b]) % 16;
      let material = materials?.get(key);
      if (!material) {
        material = { isRigid: !chord && rand() < 0.24, stiffness: 170 + rand() * 110 };
        if (muscle && !material.isRigid && muscle() < .38)
          material.contractility = .04 + .18 * muscle();
        if (key !== null) materials.set(key, material);
      }
      this.blueprintSprings.push({
        p1Index: a,
        p2Index: b,
        restLength: Math.hypot(p.relX - q.relX, p.relY - q.relY),
        ...material,
        damping: 24,
        activationIntervalGene: 1,
      });
    }
    this.offspringSpawnRadius = 27 + rand() * 25;
    this.numOffspring = rand() < 0.8 ? 1 : 2;
    this.pointAddChance = 0.14 + rand() * 0.12;
    if (config.EVOLUTION_RULES >= LINK_RULES) seedLinks(this, config, true);
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
  }
}
