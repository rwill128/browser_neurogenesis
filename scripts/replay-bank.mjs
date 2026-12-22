#!/usr/bin/env node
// Replay an Archipelago checkpoint without affecting the running viewer.
// Experimental changes apply only to this isolated world.
// Never write these experimental worlds as resumable simulation saves.
import { parseArgs } from 'node:util';
import { startChrome } from './webgpu-world.mjs';
import { openReviewWriter } from './review-writer.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  bank: { type: 'string' }, until: { type: 'string' }, interval: { type: 'string', default: '500' },
  treatment: { type: 'string', default: 'observed' }, record: { type: 'string' },
  'by-depth': { type: 'boolean' }, 'exit-id': { type: 'string' }, trial: { type: 'string' },
} });
const { treatment, record } = values;
const trial = values.trial, selected = values['exit-id'];
const exitId = selected === undefined ? null : Number(selected);
const trials = ['block-thrust', 'reverse-sight', 'freeze-learning', 'silence-neural'];
if ((trial !== undefined || exitId !== null) && (record || !trials.includes(trial) ||
    !selected?.trim() || !Number.isSafeInteger(exitId) || exitId < 0))
  throw new Error('Use --exit-id ID --trial ' + trials.join('|') + ' without --record.');
const bank = Number(values.bank), until = Number(values.until), interval = Number(values.interval);
const modes = ['observed', 'full-sun', 'full-food', 'both', 'no-sun', 'no-food', 'low-coupling', 'stop-forcing',
  'pulse-up', 'pulse-down', 'reef-drag'];
if (positionals.length !== 1 || ![bank, until, interval].every(n => Number.isSafeInteger(n) && n > 0) ||
    !modes.includes(treatment) || (record && treatment !== 'observed'))
  throw new Error('Expected WORLD.ngz --bank RANK --until TICK [--interval N] [--treatment ' + modes.join('|') +
    '] [--by-depth] [--exit-id ID --trial NAME] [--record OBSERVED.ngv]. ' +
    'Only an unmodified replay is recordable.');

const host = await startChrome({ resume: positionals[0] }, {
  async intervene(w, { bank, end, treatment, byDepth, exitId, trial }) {
    const sky = w.fluid.climate, at = w.referenceBanks?.bankAt;
    if (!sky || !at || bank > w.referenceBanks.count) throw new Error('Choose a regional Archipelago and a major bank.');
    const resident = b => at(b.observation.path.x, b.observation.path.y) === bank;
    if (!w.study) {
      const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
      const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
      const { looseStock } = await import('./full-sim/js/classes/plankton.mjs');
      const { NodeType } = await import('./full-sim/js/classes/constants.js');
      if (treatment === 'reef-drag') {
        // The worker builds its own solver. Change only the drag on the
        // existing rocks, preserving both their locations and the drivers.
        if (w.rules !== 176 || w.fluid.reefDrag) throw new Error('Use a rules 176 checkpoint for reef drag.');
        const { reefDrag } = await import('./observatory/coast.mjs');
        w.fluid.config.REEF_DRAG = true;
        w.fluid.reefDrag = reefDrag(w.fluid, w.rocks);
      }
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw new Error('Missing workers.');
      const { TRIAL } = await import('./full-sim/js/classes/trialControl.mjs');
      const { wrapDelta } = await import('./full-sim/js/engine/topology.mjs');
      const study = w.study = {
        TRIAL, wrapDelta,
        looseStock, NodeType, victims: new Map(), roster: new Set(), cohort: new Set(), away: new Map(),
        members: new Set(), family: new Set(), history: new WeakMap(),
      };
      for (const b of w.population) if (resident(b)) {
        study.roster.add(b);
        study.cohort.add(b.id);
        study.members.add(b.id);
        study.family.add(b.id);
      }
      for (const [key, resource] of [['foodAt', 'food'], ['lightAt', 'sun']]) {
        const normal = sky[key];
        if (treatment === 'both' || treatment.endsWith('-' + resource)) {
          const level = treatment.startsWith('no-') ? 0 : 1;
          sky[key] = (x, y) => at(x, y) === bank ? level : normal(x, y);
        }
      }
      if (treatment === 'stop-forcing') w.controls.current = 0;
      if (treatment === 'low-coupling') {
        // Limit only the physical response of the observed residents and
        // descendants. Preserve genotypes, sensor inputs and motor commands.
        const { MIN_COUPLING } = await import('./full-sim/js/classes/propulsion.mjs');
        if (!study.roster.size) throw new Error('Low coupling requires an occupied bank.');
        const proto = Object.getPrototypeOf(w.population[0]);
        const step = proto._performPhysicalUpdates;
        proto._performPhysicalUpdates = function (...args) {
          if (!study.family.has(this.id)) return step.apply(this, args);
          const original = this.waterCoupling;
          this.waterCoupling = MIN_COUPLING;
          try { return step.apply(this, args); }
          finally { this.waterCoupling = original; }
        };
      }
      if (treatment.startsWith('pulse-')) {
        // Perturb the source strength by one part in 10,000 for a single step.
        study.restore = w.controls.current;
        w.controls.current *= treatment === 'pulse-up' ? 1.0001 : .9999;
      }
      const accept = w.state.ambientFood;
      w.state.ambientFood = (x, y, draw) => {
        const ok = accept(x, y, draw);
        if (ok && at(x, y) === bank) study.row.arrivals++;
        return ok;
      };
      const g = w.state.spatialGrid, wound = g.observePartnerWound;
      g.observePartnerWound = (...args) => {
        wound?.(...args);
        const [, target, , , removed] = args;
        if (removed > 0 && study.members.has(target.id)) {
          if (study.roster.has(target)) study.row.wounds += removed;
          study.victims.set(target.id, w.tick);
        }
      };
      if ('observeFood' in g) throw new Error('A food observer is already active.');
      g.observeFood = {
        // Restore the optical data immediately after the adaptive controller
        // samples the reversed directions. Other organs read the real scene.
        genetic(b) {
          if (b.id !== exitId || !study.rotated) return;
          for (const [p, bearing] of study.rotated) p.nearestTargetDirection = bearing;
          study.rotated.length = 0;
        },
        sight() {},
        bite(body, point, p, energy) {
          if (!study.roster.has(body)) return;
          study.row[p.detritusEnergy === undefined ? 'plankton' : 'debris'] += energy;
        },
      };
    }
    const s = w.study;
    const r = s.row = {
      tick: end, living: 0, cells: 0, residents: 0, cohort: 0, cohortElsewhere: 0,
      births: 0, sprouts: 0, entries: 0, exits: 0, deaths: [], firstEmpty: null,
      arrivals: 0, stock: 0, grains: 0, sun: 0, food: 0, reserve: 0,
      light: 0, overflow: 0, eaten: 0, plankton: 0, debris: 0, seeds: 0, nectar: 0, prey: 0,
      wounds: 0, above: 0, tooSmall: 0, bodies: [], departures: [], outsideDeaths: [],
      family: 0, away: 0, elsewhere: 0, base: 0, filter: 0,
      residentTicks: 0, comparisons: [], emigrants: [], returns: [],
    };
    const { roster } = s;
    const before = roster.size;
    // The survey boundary is fixed. The seabed moves under it. Sample
    // the actual center depth rather than inferring it from bank membership.
    const depthAt = ({ x, y }) => {
      const f = w.fluid;
      return f.depthField[f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY))];
    };
    // Optional whole-world ledger. Attribute income and bills to the
    // starting center, including on the step an animal dies or crosses.
    const band = () => ({ bodyTicks: 0, food: 0, light: 0, prey: 0, upkeep: 0, deaths: 0, depleted: 0, births: 0 });
    const prior = [];
    if (byDepth) r.depth = { shelf: band(), slope: band(), offshore: band() };
    function location(b) {
      const z = depthAt(b.observation.path);
      return z <= .45 ? r.depth.shelf : z < .82 ? r.depth.slope : r.depth.offshore;
    }
    function energy(b, zone, sign) {
      zone.food += sign * b.energyGainedFromEating;
      zone.light += sign * (b.energyGainedFromPhotosynthesis - b.observation.path.lostLight);
      zone.prey += sign * b.energyGainedFromPredation;
      zone.upkeep += sign * b.energyCostFromBaseNodes;
    }
    // Compare the same animal for 500 uninterrupted steps on each side
    // of the boundary. Retain only one rolling window per current resident.
    const span = 500;
    function gains(b) {
      return [b.energyGainedFromEating, b.energyGainedFromPhotosynthesis - b.observation.path.lostLight,
        b.energyGainedFromPredation, b.creatureEnergy, b.energyCostFromBaseNodes];
    }
    function delta(a, b) {
      return { food: b[0] - a[0], light: b[1] - a[1], prey: b[2] - a[2], reserve: b[3] - a[3],
        upkeep: b[4] - a[4] };
    }
    function intake(b, sign) {
      r.base += sign * b.energyCostFromBaseNodes;
      r.filter += sign * (b.filterWeb?.meals ?? 0);
      r.light += sign * b.energyGainedFromPhotosynthesis;
      r.overflow += sign * b.observation.path.lostLight;
      r.eaten += sign * b.energyGainedFromEating;
      r.prey += sign * b.energyGainedFromPredation;
      r.seeds += sign * (b.observation.seedIntake ?? 0);
      r.nectar += sign * (b.nectarEaten ?? 0);
    }
    while (w.tick < end) {
      if (byDepth) {
        prior.length = 0;
        for (const b of w.population) {
          const zone = location(b);
          prior.push(b, zone);
          zone.bodyTicks++;
          energy(b, zone, -1);
        }
      }
      r.residentTicks += roster.size;
      for (const b of roster) {
        intake(b, -1);
        if (!s.history.has(b)) s.history.set(b, []);
        s.history.get(b)[w.tick % span] = gains(b);
      }
      w.step();
      if (s.restore !== undefined) {
        w.controls.current = s.restore;
        delete s.restore;
      }
      await w.fluid.settled();
      if (!w.fluid.solver) throw new Error('WebGPU device lost.');
      if (byDepth) {
        for (let i = 0; i < prior.length; i += 2) {
          const b = prior[i], zone = prior[i+1];
          energy(b, zone, 1);
          if (!w.living.has(b.id)) {
            zone.deaths++;
            if (b.unstableReason === 'energy_depleted') zone.depleted++;
          }
        }
      }
      for (const [b, trip] of s.away) {
        const { exit, prior, edge } = trip;
        const p = b.observation.path, depth = depthAt(p);
        trip.maxDepth = Math.max(trip.maxDepth, depth);
        trip.range = Math.max(trip.range, Math.hypot(s.wrapDelta(p.x-trip.x, w.width), s.wrapDelta(p.y-trip.y, w.height)));
        if (prior && w.tick - exit === span)
          r.comparisons.push({ id: b.id, exit, before: delta(prior, edge), after: delta(edge, gains(b)) });
        if (w.living.has(b.id)) continue;
        r.outsideDeaths.push({ tick: w.tick, id: b.id, exit, depth, maxDepth: trip.maxDepth, cause: b.unstableReason,
          lastWound: s.victims.get(b.id) ?? null, x: p.x, y: p.y });
        s.away.delete(b);
        s.victims.delete(b.id);
      }
      for (const b of roster) {
        intake(b, 1);
        if (!w.living.has(b.id)) {
          r.deaths.push({ tick: w.tick, id: b.id, age: b.absoluteAgeTicks, cause: b.unstableReason,
            energy: b.creatureEnergy, lastWound: s.victims.get(b.id) ?? null });
          s.victims.delete(b.id);
        } else if (!resident(b)) {
          r.exits++;
          const { x, y } = b.observation.path;
          const f = w.fluid, i = f.IX(Math.floor(x / f.scaleX), Math.floor(y / f.scaleY));
          const exit = { tick: w.tick, id: b.id, x, y, depth: f.depthField[i], vx: f.Vx[i], vy: f.Vy[i],
            energy: b.creatureEnergy, age: b.absoluteAgeTicks, coupling: b.waterCoupling,
            leaves: b.massPoints.filter(p => p.nodeType === s.NodeType.PHOTOSYNTHETIC).length,
            mouths: b.massPoints.filter(p => p.nodeType === s.NodeType.EATER).length };
          r.departures.push(exit);
          const prior = s.history.get(b)[w.tick % span];
          s.away.set(b, { exit: w.tick, prior, edge: gains(b), maxDepth: exit.depth, x, y, range: 0 });
          // Test only the first trip of one named emigrant, beginning on
          // the tick after departure. No observer tells the animal its bank.
          if (b.id === exitId && !s.trial) {
            if (b[s.TRIAL]) throw new Error('A motor intervention is already active.');
            const log = s.trial = { trial, id: b.id, exit: w.tick, returned: null };
            if (trial === 'reverse-sight') {
              if (!b.motionGene || Object.hasOwn(b, '_updateEyeNodes')) throw new Error('Expected a rhythm controller.');
              s.rotated = [];
              log.readings = 0;
              const look = b._updateEyeNodes;
              b._updateEyeNodes = function (...args) {
                look.apply(this, args);
                for (const p of this.massPoints) if (p.nodeType === s.NodeType.EYE && p.seesTarget) {
                  s.rotated.push([p, p.nearestTargetDirection]);
                  p.nearestTargetDirection += p.nearestTargetDirection < 0 ? Math.PI : -Math.PI;
                  log.readings++;
                }
              };
            } else if (trial === 'freeze-learning' || trial === 'silence-neural') {
              if (!b.modulation) throw new Error('Expected an adaptive controller.');
              log.changes = 0;
              b[s.TRIAL] = trial === 'freeze-learning'
                ? { freezeModulation: true, onFrozen() { log.changes++; } }
                : { silenceModulation: true, onSilent() { log.changes++; } };
            } else {
              // Physical outlets close after each command has been paid for.
              log.requests = 0;
              b[s.TRIAL] = { block(dx,dy) { if (dx || dy) log.requests++; } };
            }
          }
        } else continue;
        s.history.delete(b);
        roster.delete(b);
      }
      for (const b of w.population) {
        if (byDepth && b.observation.tick === w.tick) location(b).births++;
        if (b.observation.tick === w.tick && (s.family.has(b.parentBodyId) || s.family.has(b.pollenParentId)))
          s.family.add(b.id);
        if (!resident(b) || roster.has(b)) continue;
        const trip = s.away.get(b);
        if (trip) {
          r.returns.push({ id: b.id, exit: trip.exit, tick: w.tick, range: trip.range, maxDepth: trip.maxDepth });
          if (b.id === exitId && s.trial?.exit === trip.exit) {
            if (trial === 'reverse-sight') delete b._updateEyeNodes;
            else delete b[s.TRIAL];
            s.trial.returned = w.tick;
          }
          s.away.delete(b);
        }
        s.members.add(b.id);
        if (b.observation.tick !== w.tick) r.entries++;
        else if (b.pollenParentId != null) r.sprouts++;
        else r.births++;
        roster.add(b);
      }
      if (!roster.size) r.firstEmpty ??= w.tick;
    }
    if (exitId !== null) r.trial = s.trial ?? { trial, id: exitId, exit: null };
    r.living = w.population.length;
    r.cells = w.population.reduce((sum, b) => sum + b.massPoints.length, 0);
    r.worldBirths = w.births;
    r.worldDeaths = w.deaths;
    r.residents = roster.size;
    if (r.residents !== before + r.births + r.sprouts + r.entries - r.exits - r.deaths.length)
      throw new Error('Census mismatch');
    r.away = s.away.size;
    for (const [b, trip] of s.away) {
      const { x, y } = b.observation.path;
      r.emigrants.push({ id: b.id, x, y, depth: depthAt(b.observation.path), maxDepth: trip.maxDepth });
    }
    for (const b of w.population) if (s.family.has(b.id)) {
      r.family++;
      if (!roster.has(b)) r.elsewhere++;
    }
    for (const id of s.cohort) if (w.living.has(id)) {
      if (roster.has(w.living.get(id))) r.cohort++;
      else r.cohortElsewhere++;
    }
    for (const p of w.state.particles) if (p.planktonEnergy !== undefined && at(p.pos.x, p.pos.y) === bank) {
      r.stock += s.looseStock(p);
      r.grains++;
    }
    for (const b of roster) {
      const { x, y } = b.observation.path;
      r.sun += sky.lightAt(x, y);
      r.food += sky.foodAt(x, y);
      r.reserve += b.creatureEnergy;
      if (b.creatureEnergy >= b.reproductionEnergyThreshold) r.above++;
      if (b.currentMaxEnergy < b.reproductionEnergyThreshold) r.tooSmall++;
      r.bodies.push({ id: b.id, parent: b.parentBodyId, form: b.observation.descent.form, x, y,
        energy: b.creatureEnergy, capacity: b.currentMaxEnergy, age: b.absoluteAgeTicks,
        light: b.energyGainedFromPhotosynthesis, waste: b.observation.path.lostLight,
        eat: b.energyGainedFromEating, prey: b.energyGainedFromPredation,
        coupling: b.waterCoupling, nodes: b.massPoints.map(p => p.nodeType) });
    }
    for (const k of ['sun', 'food', 'reserve']) r[k] = roster.size ? r[k] / roster.size : null;
    return r;
  },
});
let writer;
try {
  if (host.tick >= until) throw new Error('Choose an end tick after the checkpoint.');
  if (record) writer = await openReviewWriter(record);
  let end = host.tick;
  for (;;) {
    const row = await host.intervene({ bank, end, treatment, exitId, trial, byDepth: values['by-depth'] });
    host.tick = end;
    console.log(JSON.stringify({ seed: host.seed, scale: host.scale, rules: host.rules, bank, treatment, ...row }));
    if (writer) await writer.capture(host);
    if (end === until) break;
    end = Math.min(end + interval, until);
  }
  if (writer) await writer.finish();
} catch (error) {
  await writer?.abort();
  throw error;
} finally {
  await host.dispose();
}
