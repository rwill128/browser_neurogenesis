import { NodeType as N, MovementType as M, EyeTargetType as Eye } from '../full-sim/js/classes/constants.js';
import { SoftBody } from '../full-sim/js/classes/SoftBody.js';

/**
 * Start with a range of viable body plans. Only founders are assembled here.
 * All descendants are made by SoftBody.reproduce from their parent's genotype.
 * The layouts are real spring meshes, also used for sight, feeding and thrust.
 */
export class Founder extends SoftBody {
  createShape(x, y) {
    const rand = Math.random;
    const angle = rand() * Math.PI * 2;
    const size = 4.5 + rand() * 3.5;
    const variant = this.id % 5;
    const hunter = this.id % 7 === 1;
    const grazer = !hunter && this.id % 3 === 0;
    const food = hunter ? N.PREDATOR : grazer ? N.EATER : N.PHOTOSYNTHETIC;
    const eye = hunter ? Eye.FOREIGN_BODY_POINT : Eye.PARTICLE;
    const count = 4 + Math.floor(rand() * 5);
    const points = this.blueprintPoints;
    const links = this.blueprintSprings;
    const add = (u, v, nodeType, radius = 1) => {
      points.push({
        relX: (u * Math.cos(angle) - v * Math.sin(angle)) * size,
        relY: (u * Math.sin(angle) + v * Math.cos(angle)) * size,
        nodeType,
        radius: radius * size * (0.27 + rand() * 0.08),
        mass: 0.4 + rand() * 0.25,
        movementType: nodeType === N.SWIMMER ? M.NEUTRAL : M.FLOATING,
        dyeColor: [
          [55, 210, 170],
          [92, 124, 250],
          [238, 93, 102],
        ][this.id % 3],
        canBeGrabber: false,
        neuronDataBlueprint: nodeType === N.NEURON ? { hiddenLayerSize: 8 } : null,
        activationIntervalGene: 1 + Math.floor(rand() * 4),
        predatorRadiusGene: 4 + 3 * rand(),
        eyeTargetType: eye,
      });
    };
    const join = (a, b) => {
      const p = points[a],
        q = points[b];
      links.push({
        p1Index: a,
        p2Index: b,
        restLength: Math.hypot(p.relX - q.relX, p.relY - q.relY),
        isRigid: rand() < 0.24,
        stiffness: 170 + rand() * 110,
        damping: 24,
        activationIntervalGene: 1,
      });
    };
    const accessory = () =>
      [N.SWIMMER, N.EMITTER, N.REPULSOR, N.ATTRACTOR, N.JET, N.EATER][Math.floor(rand() * 6)];
    // Radial rosettes, crescent fans and long zigzag ribbons share an edge-connected skeleton.
    if (variant < 3) {
      const fan = variant === 2;
      add(0, 0, this.id % 6 === 2 ? N.NEURON : food, 1.35);
      for (let i = 0; i < count; i++) {
        const a = fan ? (i / (count - 1) - 0.5) * 3.8 : (i * 2 * Math.PI) / count;
        const r = variant === 1 && i % 2 === 0 ? 1.52 : 1.02;
        const role =
          i === 0
            ? N.SWIMMER
            : i === 1
              ? food
              : i === 2 && (hunter || grazer)
                ? N.EYE
                : i % 3 === 0
                  ? food
                  : accessory();
        add(r * Math.cos(a), r * Math.sin(a) * (fan ? 1.4 : 1), role, 0.9);
        join(0, i + 1);
        if (i) join(i, i + 1);
      }
      if (!fan) join(count, 1);
    } else {
      for (let i = 0; i < count; i++) {
        const u = i * (variant === 3 ? 0.72 : 0.53);
        const v = ((i % 2) - 0.5) * 0.93 + (variant === 4 ? Math.sin(u * 1.5) * 0.6 : 0);
        add(
          u,
          v,
          i === 0
            ? N.SWIMMER
            : i === count - 1
              ? food
              : i === count - 2
                ? N.EYE
                : i === 1
                  ? food
                  : accessory(),
          i === 0 ? 0.8 : 1.04,
        );
        if (i) join(i, i - 1);
        if (i > 1) join(i, i - 2);
      }
    }
    const cx = points.reduce((s, p) => s + p.relX, 0) / points.length;
    const cy = points.reduce((s, p) => s + p.relY, 0) / points.length;
    for (const p of points) {
      p.relX -= cx;
      p.relY -= cy;
    }
    this.offspringSpawnRadius = 27 + rand() * 25;
    this.numOffspring = rand() < 0.8 ? 1 : 2;
    this.pointAddChance = 0.14 + rand() * 0.12;
    this._instantiatePhenotypeFromBlueprint(x, y);
    this._calculateBlueprintRadius();
  }
}
