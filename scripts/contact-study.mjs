// node scripts/contact-study.mjs SAVE.ngz TICKS [ID_A ID_B RATE]
// With no IDs, count encounters. With IDs, replay one hypothetical exchange
// after each completed tick. RATE=0 preserves the closed comparison.
// Neither mode edits the input save or enables exchange in ordinary worlds.
import { startChrome } from './webgpu-world.mjs';

async function study(w, { ticks, idA, idB, rate }) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { CollisionPass } = await import('./full-sim/js/engine/collisions.mjs');
  const { LOCAL_ENERGY_RULES } = await import('./full-sim/js/engine/localEnergy.mjs');
  if (!Number.isSafeInteger(w.tick + ticks)) throw Error('End tick exceeds the safe integer range');
  if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Parallel water unavailable');

  async function advance() {
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw Error('WebGPU lost');
  }

  // Hooks belong only to this isolated replay. Restore even an absent key
  // exactly as found if a solver or accounting check interrupts the study.
  const undo = [];
  function hook(object, key, fn) {
    const prior = Object.getOwnPropertyDescriptor(object, key);
    object[key] = fn;
    undo.push(() => {
      if (prior) Object.defineProperty(object, key, prior);
      else delete object[key];
    });
  }

  async function census() {
    const grid = w.state.spatialGrid, reef = w.state.fluidField.reefs;
    const pairs = new Map(), bodies = new Set(), touch = new Set();
    const start = w.tick, initial = w.population.length;
    const child = (a, b) => a.observation.parent === b.id || a.observation.donor === b.id;
    function pair(a, b) {
      if (a === b) throw Error('Unexpected self contact');
      if (a.id > b.id) [a, b] = [b, a];
      const key = a.id + '/' + b.id;
      if (!pairs.has(key)) {
        const kin = child(a, b) || child(b, a) ||
          (a.observation.parent != null && a.observation.parent === b.observation.parent);
        pairs.set(key, {
          a: a.id, b: b.id, kin, counts: 0, streak: 0, max: 0, last: -1, high: 0, rich: null,
          fang: 0, thorn: 0, dose: 0, web: 0, fangEnergy: 0, thornLoss: 0, first: w.tick,
        });
      }
      return pairs.get(key);
    }
    // Body and strut collisions count once per pair per tick. Individual
    // penetrations, doses and cuts can repeat or occur beyond skin contact.
    const record = reef.recordPair;
    hook(reef, 'recordPair', (a, b) => {
      record?.(a, b);
      const t = pair(a, b);
      if (t.last === w.tick) return;
      touch.add(a.id);
      touch.add(b.id);
      t.counts++;
      t.streak = t.last === w.tick - 1 ? t.streak + 1 : 1;
      t.last = w.tick;
      t.max = Math.max(t.streak, t.max);
      const ca = a.creatureEnergy / a.currentMaxEnergy, cb = b.creatureEnergy / b.currentMaxEnergy;
      if (Math.max(ca, cb) > .7 && Math.min(ca, cb) < .3) {
        t.high++;
        t.rich ??= ca > cb ? a.id : b.id;
      }
    });
    hook(grid, 'observeLoad', (a, b, p, q, t, l, before, after, paid) => {
      if (a === b || !(paid > 0)) return;
      const x = pair(a, b);
      x.fang++;
      x.fangEnergy += paid;
    });
    hook(grid, 'observeThorn', (a, b, p, q, t, l, before, after, lost) => {
      if (a === b || !(lost > 0)) return;
      const x = pair(a, b);
      x.thorn++;
      x.thornLoss += lost;
    });
    hook(grid, 'observeVenom', (a, b, p, q, released, added) => {
      if (a !== b && added > 0) pair(a, b).dose++;
    });
    hook(grid, 'observeFilterCut', (a, b) => {
      if (a !== b) pair(a, b).web++;
    });
    for (let i = 0; i < ticks; i++) {
      for (const a of w.population) bodies.add(a.id);
      await advance();
    }
    return { seed: w.seed, rules: w.rules, start, end: w.tick, n: w.population.length,
      initial, seen: bodies.size, touched: touch.size, pairs: [...pairs.values()] };
  }

  async function bridge() {
    if (w.rules >= 155) throw Error('Use clasp-evolution for saves with native grips');
    if (w.rules < LOCAL_ENERGY_RULES) throw Error('Exchange requires a save with local reserves');
    const a = w.living.get(idA), b = w.living.get(idB);
    if (!a || !b) throw Error('Both selected animals must be alive at the starting tick');
    const finish = CollisionPass.prototype.finish;
    let hit, contact;
    // Keep the first swept disk pair in solver order. A strut counts as a
    // hit but cannot conduct. Points may separate before the tick finishes.
    hook(CollisionPass.prototype, 'finish', function (pop, config, record) {
      let index = 0;
      return finish.call(this, pop, config, (x, y) => {
        if ((x === a && y === b) || (x === b && y === a)) {
          hit = true;
          for (let k = index; k < this.hits; k++) {
            const c = this.contacts[k];
            if (c.r) continue;
            if (c.a.b.body !== x || c.b.b.body !== y) throw Error('Unexpected contact order');
            contact = x === a ? [c.p, c.q] : [c.q, c.p];
            break;
          }
        }
        index = this.hits;
        record?.(x, y);
      });
    });

    function pose(o) {
      if (!w.living.has(o.id)) return null;
      const { x, y } = o.getAveragePosition();
      return { x, y, energy: o.creatureEnergy, cap: o.currentMaxEnergy, kids: o.observation.offspring,
        light: o.energyGainedFromPhotosynthesis, food: o.energyGainedFromEating,
        meat: o.energyGainedFromPredation, n: o.massPoints.length };
    }
    const row = () => ({ tick: w.tick, a: pose(a), b: pose(b) });
    const frames = [row()];
    let net = 0, back = 0, paid = 0;
    for (let i = 0; i < ticks; i++) {
      hit = false;
      contact = null;
      await advance();
      let t = 0, sites;
      if (contact && w.living.has(a.id) && w.living.has(b.id)) {
        const [p, q] = contact;
        if (a.massPoints.includes(p) && b.massPoints.includes(q)) {
          const ca = a.currentMaxEnergy / a.massPoints.length, cb = b.currentMaxEnergy / b.massPoints.length;
          const delta = p.localReserve / ca - q.localReserve / cb;
          // A positive transfer flows A to B. At rate 1 these two cells
          // equalize their fill fractions, subject to available storage.
          const amount = rate * delta / (1 / ca + 1 / cb);
          sites = [a.massPoints.indexOf(p) + 1, b.massPoints.indexOf(q) + 1,
            p.nodeType, q.nodeType, p.pos.x, p.pos.y, q.pos.x, q.pos.y, delta];
          t = amount > 0 ? Math.min(amount, p.localReserve, Math.max(0, b.currentMaxEnergy - b.creatureEnergy))
            : -Math.min(-amount, q.localReserve, Math.max(0, a.currentMaxEnergy - a.creatureEnergy));
          const before = a.creatureEnergy + b.creatureEnergy;
          if (t) {
            a.creatureEnergy -= t;
            p.localReserve -= t;
            b.creatureEnergy += t;
            q.localReserve += t;
            net += t;
            if (t > 0) paid += t;
            else back -= t;
          }
          if (!(Math.abs(before - a.creatureEnergy - b.creatureEnergy) <= 1e-7) || !Number.isFinite(t))
            throw Error('Transfer failed conservation check at tick ' + w.tick);
          for (const o of [a, b]) {
            const sum = o.massPoints.reduce((s, cell) => s + cell.localReserve, 0);
            if (!(Math.abs(sum - o.creatureEnergy) <= 1e-6))
              throw Error('Local reserve mismatch for #' + o.id + ' at tick ' + w.tick);
          }
        }
      }
      frames.push({ ...row(), hit, t, sites });
    }
    return { idA, idB, rate, net, back, paid, end: w.population.length, frames };
  }

  try {
    return await (idA === undefined ? census() : bridge());
  } finally {
    for (const restore of undo.reverse()) restore();
  }
}

const [resume, ...args] = process.argv.slice(2);
const [ticks, idA, idB, rate] = args.map(Number);
if (!resume || ![1, 4].includes(args.length) || args.some(x => !x.trim()) ||
    !Number.isSafeInteger(ticks) || ticks < 1)
  throw Error('Usage: node scripts/contact-study.mjs SAVE.ngz TICKS [ID_A ID_B RATE]');
if (args.length === 4 && (![idA, idB].every(Number.isSafeInteger) || idA < 0 || idB < 0 ||
    idA === idB || !Number.isFinite(rate) || rate < 0 || rate > 1))
  throw Error('Use two distinct nonnegative integer IDs and a rate between 0 and 1');
const host = await startChrome({ resume }, { intervene: study });
try {
  console.log(JSON.stringify(await host.intervene({ ticks, idA, idB, rate })));
} finally {
  await host.dispose();
}
