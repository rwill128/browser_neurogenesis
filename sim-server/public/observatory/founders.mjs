import config from '../full-sim/js/config.js';
import { canAttach } from '../full-sim/js/engine/inheritedGeometry.mjs';
import {
  NodeType as N,
  MovementType as M,
  EyeTargetType as Eye,
  RLRewardStrategy,
} from '../full-sim/js/classes/constants.js';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';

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

export class Founder extends SoftBody {
  createShape(x, y) {
    const rand = Math.random;
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    this.rewardStrategy = RLRewardStrategy.ENERGY_CHANGE;
    const angle = rand() * 2 * Math.PI,
      size = 4.7 + rand() * 2.8;
    const count = 7 + Math.floor(rand() * 6);
    let mesh = scaffold(count, rand);
    // A narrow scaffold can close both sides of its first edge. Keep
    // enough sites for the same independently sampled starting traits.
    for (let attempt = 0; config.EVOLUTION_RULES >= 28 && mesh.points.length < 5 && attempt < 16; attempt++)
      mesh = scaffold(count, rand);
    const { points, edges } = mesh;
    const cx = points.reduce((s, p) => s + p[0], 0) / points.length,
      cy = points.reduce((s, p) => s + p[1], 0) / points.length;
    // Independent distributions. Each founder can sense and spend energy
    // on at least one actuator. No prescribed sensory-to-motor wiring.
    const uptake = [N.PHOTOSYNTHETIC, N.PHOTOSYNTHETIC, N.EATER, N.PREDATOR];
    const primary = pick(uptake);
    const roles = [N.NEURON, N.EYE, pick([N.SWIMMER, N.JET]), primary, rand() < 0.7 ? primary : pick(uptake)];
    const organs = [N.SWIMMER, N.EMITTER, N.EMITTER, N.REPULSOR, N.ATTRACTOR, N.JET, N.EYE, ...uptake];
    while (roles.length < points.length) roles.push(rand() < 0.24 ? primary : pick(organs));
    const pigment = [0, 1, 2].map(() => Math.floor(28 + rand() * 227));
    for (const [u, v] of points) {
      const nodeType = roles.splice(Math.floor(rand() * roles.length), 1)[0];
      this.blueprintPoints.push({
        relX: ((u - cx) * Math.cos(angle) - (v - cy) * Math.sin(angle)) * size,
        relY: ((u - cx) * Math.sin(angle) + (v - cy) * Math.cos(angle)) * size,
        nodeType,
        radius: size * (0.205 + rand() * 0.117),
        mass: 0.38 + rand() * 0.32,
        movementType: nodeType === N.SWIMMER ? M.NEUTRAL : M.FLOATING,
        dyeColor: [...pigment],
        canBeGrabber: rand() < 0.16,
        neuronDataBlueprint: nodeType === N.NEURON ? { hiddenLayerSize: 7 + Math.floor(rand() * 10) } : null,
        activationIntervalGene: 1 + Math.floor(rand() * 4),
        predatorRadiusGene: 4 + 3 * rand(),
        eyeTargetType: rand() < 0.5 ? Eye.PARTICLE : Eye.FOREIGN_BODY_POINT,
      });
    }
    for (const [a, b] of edges) {
      const p = this.blueprintPoints[a],
        q = this.blueprintPoints[b];
      this.blueprintSprings.push({
        p1Index: a,
        p2Index: b,
        restLength: Math.hypot(p.relX - q.relX, p.relY - q.relY),
        isRigid: rand() < 0.24,
        stiffness: 170 + rand() * 110,
        damping: 24,
        activationIntervalGene: 1,
      });
    }
    this.offspringSpawnRadius = 27 + rand() * 25;
    this.numOffspring = rand() < 0.8 ? 1 : 2;
    this.pointAddChance = 0.14 + rand() * 0.12;
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
  }
}
