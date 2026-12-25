// Every tile settles once, after the last organism and the separate birth
// debits. Tissue competes at the position used for its metabolic charge.
// Earlier worlds spread .0015 per cell over a weighted disk every 12 ticks.
// Preserve that integrated demand for one second at zero recycling.
import { collectionRate, reclaimCapacity, retained } from '../full-sim/js/classes/recycling.mjs';
import { NEXT_STOCK, RATE_STRIDE, REUSED } from '../full-sim/js/engine/metabolicRates.mjs';

// The third value in a metabolic rate row is stock before any renewal.
const OPENING = 2;

export function concentrationPerUnit(footprint) {
  return footprint.offsets.reduce((sum,o) => sum + o.weight,0) * .0015 * (60 / 12);
}

export class NutrientExchange {
  constructor(size, footprint) {
    this.perUnit = concentrationPerUnit(footprint);
    // Only one integer per world tile. Demand, claimants and receipts
    // scale with occupied water. Untouched tiles require no clearing pass.
    this.slots = new Int32Array(size * size);
    this.patches = [];
    this.claims = [];
    this.owners = [];
    this.count = this.used = this.ownerCount = 0;
  }

  begin(grid) {
    this.observer = grid.observeRecycling;
    this.watch = grid.observeDraw;
    this.active = true;
  }

  startBody(body) {
    const r = body.lastExchange ??= { cells: 0, shared: 0, reused: 0, delivered: 0, unmet: 0 };
    r.cells = r.shared = r.reused = r.delivered = r.unmet = 0;
    return r;
  }

  demand(id, index, dt, reused) {
    const { slots, patches } = this;
    let slot = slots[index];
    if (!slot) {
      slots[index] = slot = ++this.used;
      const patch = patches[slot] ??= {};
      patch.index = index;
      patch.owner = id;
      patch.demand = 0;
    }
    const patch = patches[slot];
    if (patch.owner !== id) patch.owner = -1;
    patch.demand += dt * (1 - reused);
    return patch;
  }

  request(body, receipt, point, index, dt, reused, trait, price, charged, raw, opening, renewalWork, nextStock) {
    if (this.lane) {
      this.lane.add(body.id,receipt,point,-1-index,1,reused,point.reclaim ?? 0,trait);
      return;
    }
    const c = this.claims[this.count++] ??= {};
    c.patch = this.demand(body.id, index, dt, reused);
    c.point = point;
    c.receipt = receipt;
    c.reused = reused;
    c.trait = trait;
    c.nextStock = nextStock;
    c.opening = opening ?? point.reclaim ?? 0;
    if (this.observer) {
      c.body = body;
      c.price = price;
      c.charged = charged;
      c.raw = raw;
      c.renewalWork = renewalWork ?? 0;
    }
  }

  // One accepted owner contributes an uninterrupted run of cell claims.
  // Keep their exact place among local requests. The ordered rate rows
  // remain valid until finish, but growth or shedding can change the live
  // cell array before then, so retain the actual point and patch.
  requestOwner(body, receipt, data, first, rates, dt) {
    const { id, massPoints } = body, n = massPoints.length;
    if (!n) return;
    const group = this.owners[this.ownerCount++] ??= {};
    group.start = this.count;
    group.end = this.count + n;
    group.data = data;
    group.receipt = receipt;
    group.trait = body.surfaceGenes.recycling;
    for (let i = 0, row = rates; i < n; ++i, row += RATE_STRIDE) {
      const tile = data[first+i], c = this.claims[this.count++] ??= {};
      c.point = massPoints[i];
      if (tile < 0) {
        c.row = -1;
        c.reused = data[first+n+i];
        c.patch = this.demand(id, -1 - tile, dt, c.reused);
      } else {
        c.row = row;
        c.patch = this.demand(id, tile, dt, data[row+REUSED]);
      }
    }
  }

  settleOwner(group, dt) {
    const { data, receipt, trait, start, end } = group;
    const collection = collectionRate(trait), capacity = reclaimCapacity(trait);
    for (let i = start; i < end; ++i) {
      const c = this.claims[i], { point, patch, row } = c;
      const reused = row < 0 ? c.reused : data[row+REUSED];
      const before = point.reclaim ?? 0, delivered = (1 - reused) * patch.share;
      point.reclaim = row >= 0 && patch.share === 1 && before === data[row+OPENING]
        ? data[row+NEXT_STOCK] : retained(before, reused, dt, collection * (reused + delivered), capacity);
      if (patch.owner === -1) receipt.shared++;
      receipt.reused += dt * reused;
      receipt.delivered += dt * delivered;
      if (patch.share !== 1) receipt.unmet += dt * (1 - reused) * (1 - patch.share);
      c.point = null;
    }
    receipt.cells += end - start;
    group.data = group.receipt = null;
  }

  finish(field, dt) {
    if (this.lane) {
      this.lane.finish();
      this.lane = undefined;
      this.active = false;
      return;
    }
    const { patches, claims, slots, perUnit, observer, watch } = this;
    for (let j = 1; j <= this.used; j++) {
      const patch = patches[j], index = patch.index;
      const available = field[index], wanted = patch.demand * perUnit;
      // The pricing floor is not a physical source. An empty tile yields
      // nothing until the environment replenishes it. Round only the field.
      patch.share = wanted > available ? available / wanted : 1;
      field[index] = Math.max(0, available - wanted);
      slots[index] = 0;
      if (watch) watch(index, available, field[index], patch.demand, patch.share, patch.owner === -1);
    }
    let group = 0;
    for (let j = 0; j < this.count;) {
      if (group < this.ownerCount && j === this.owners[group].start) {
        const owner = this.owners[group++];
        this.settleOwner(owner, dt);
        j = owner.end;
        continue;
      }
      const c = claims[j++], { patch, point, receipt, reused, trait } = c;
      const before = point.reclaim ?? 0, delivered = (1 - reused) * patch.share;
      const turnover = reused + delivered;
      // Workers quote full supply. A birth or neighbor can still drain
      // this tile, and renewal can spend stock after the opening sample.
      point.reclaim = patch.share === 1 && c.nextStock !== undefined && before === c.opening ?
        c.nextStock : retained(before, reused, dt, collectionRate(trait) * turnover, reclaimCapacity(trait));
      receipt.cells++;
      if (patch.owner === -1) receipt.shared++;
      receipt.reused += dt * reused;
      receipt.delivered += dt * delivered;
      receipt.unmet += dt * (1 - reused) * (1 - patch.share);
      if (observer) {
        observer(c.body, point, trait, c.opening, point.reclaim, dt, reused, c.price,
          c.charged, c.raw, patch.share, patch.index, c.opening - before, c.renewalWork);
        c.body = null;
      }
      c.point = c.receipt = null;
    }
    this.count = this.used = this.ownerCount = 0;
    this.active = false;
    this.observer = this.watch = undefined;
  }
}
