import { FluidField } from '../full-sim/js/classes/FluidField.js';
import { AFFINITY_RULES } from '../full-sim/js/classes/dyeAffinity.mjs';
import { openingPower } from '../full-sim/js/classes/tissuePower.mjs';
import { surfaceOpenness } from '../full-sim/js/classes/claspGenes.mjs';
import { markDyeBand } from '../full-sim/js/classes/dyeFlow.mjs';
import { FlowInputs } from './flow.mjs';
import { transportPackedDye } from './dyeTransport.mjs';

// One outstanding job per water solver. Capture the opening state before
// movement, growth or death can change the identity of a cell at a slot.
export class DyeBatch {
  points = [];
  stats = { batches: 0, tissues: 0, moved: 0 };

  pack(population, tick) {
    const points = this.points;
    let rows = this.rows, count = 0;
    for (const b of population) {
      if (b.isUnstable) continue;
      for (const p of b.massPoints) {
        const code = p.dyeAffinity;
        if (!code || p.detached) continue;
        const strength = openingPower(b, p, AFFINITY_RULES) * surfaceOpenness(p);
        if (!(strength > 0)) continue;
        if (!rows || count === this.marks.length) {
          const capacity = Math.max(1024, 2*count);
          const next = new Float64Array(new SharedArrayBuffer(capacity*32));
          if (rows) next.set(rows);
          rows = this.rows = next;
          this.marks = new Uint8Array(new SharedArrayBuffer(capacity));
        }
        const i = 4*count;
        rows[i] = p.pos.x;
        rows[i+1] = p.pos.y;
        rows[i+2] = code;
        rows[i+3] = strength;
        points[count++] = p;
      }
    }
    points.length = count;
    if (!count) return;
    this.tick = tick;
    this.stats.batches++;
    this.stats.tissues += count;
    return { rows, count, marks: this.marks };
  }

  // This is only the visual history. The actual transfers already changed
  // the GPU input. Mass probes run synchronously in the original solver.
  publish() {
    const { points, marks, tick } = this;
    let moved = 0;
    for (let i=0; i<points.length; i++) {
      if (!marks[i]) continue;
      moved++;
      for (let bits=marks[i], k=0; bits; k++,bits>>>=1)
        if (bits & 1) markDyeBand(points[i],k,tick);
    }
    this.stats.moved += moved;
    points.length = 0;
  }
}

// Rebuild only the occupied slots of the pending deposit queue. Each row
// is already a composed transform. Do not reapply or re-round the splats.
export function applyTissueDye(field, front, deposits, { count, dt, dye }, inputs) {
  inputs ??= new FlowInputs(field.size**2);
  if (inputs.data.length < count*8) inputs.data = new Float32Array(deposits.length);
  inputs.data.set(deposits.subarray(0,count*8));
  inputs.count = count;
  for (let i=0; i<count*8; i+=8) inputs.slots[inputs.data[i]] = i+1;
  field.solver.inputs = inputs;
  field.IX = FluidField.prototype.IX;
  field.densityR = front[2];
  field.densityG = front[3];
  field.densityB = front[4];
  transportPackedDye(field,dt,dye);
  return inputs;
}
