import assert from 'node:assert/strict';
import { thrustEffort } from '../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { trainTemporal } from '../sim-server/public/full-sim/js/classes/temporal.mjs';
import { productNames, sameProduct } from '../sim-server/public/full-sim/js/classes/sensoryProducts.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import { motorKeys, motorNoise } from '../sim-server/public/full-sim/js/engine/motorNoise.mjs';
import { sigmoid } from '../sim-server/public/full-sim/js/utils.js';

function index(nd, motor, column) {
  const { slots, products } = nd.temporal;
  return slots.length * (nd.policyLayout.outputs.length / 2) + (motor / 2) * products.length + column;
}

// Independently reconstruct a complete mean and the keyed exploration
// draw. Replacing one group of weights must explain the full difference.
function decision(nd, body, a, changes, shift) {
  const s = nd.temporal,
    i = a.outputIndex;
  const n = s.slots.length,
    row = nd.weightsHO[i];
  let core = 0,
    direct = 0,
    mixed = 0,
    other = 0;
  for (let k = 0; k < row.length; k++) core += row[k] * nd.hiddenState[k];
  core += nd.biasesO[i];
  for (let j = 0; j < n; j++) direct += s.weights[(i / 2) * n + j] * s.senses[2 * n + j];
  const at = index(nd, i, 0);
  for (let j = 0; j < s.products.length; j++) {
    const x = s.senses[3 * n + j],
      link = changes.find((c) => c.at === at + j);
    mixed += x * s.weights[at + j];
    other += x * (link ? link.alternate : s.weights[at + j]);
  }
  const key = motorKeys(nd.policyLayout.outputs)[i / 2];
  const noise = motorNoise(config.EXPLORATION_SEED, body.id, body.absoluteAgeTicks, key) * a.stdDev;
  assert.equal(core + direct + mixed, a.mean);
  assert.equal(noise + a.mean, a.sampledAction);
  const alternate = noise + (core + direct + other);
  assert.ok(
    Math.abs(a.sampledAction - alternate - shift) <
      1e-10 * Math.max(1, Math.abs(a.sampledAction), Math.abs(alternate)),
  );
  return alternate;
}

// Replay the measured gradient steps, including clipping, on coefficients
// starting from zero. Keep a separate comparison for each delivery event.
// There is no second ecosystem. The comparison holds the complete
// environmental trajectory, actions used for training and rewards fixed.
export function productHistory(limit) {
  assert.ok(Number.isSafeInteger(limit) && limit > 0);
  const tracks = new Map();
  let entries = [];
  function finish(event, reason) {
    entries.push({ ...event.stats, reason });
  }
  function start(nd, body, links) {
    const t = nd.temporal;
    if (!t?.products) return;
    const received = links.filter((l) => l.column >= t.slots.length);
    if (!received.length) return;
    const groups = productNames(t.products, t.slots, nd.policyLayout);
    const keys = nd.policyLayout.outputs;
    const changes = received.map(({ at, column, motor, weight }) => {
      assert.equal(t.weights[at], weight);
      return {
        at,
        group: groups[column - t.slots.length],
        pair: keys.slice(motor, motor + 2),
        column: column - t.slots.length,
        motor,
        live: weight,
        initial: weight,
        alternate: 0,
      };
    });
    const stats = {
      id: body.id,
      age: body.absoluteAgeTicks,
      generation: body.generation,
      links: changes.length,
      remodels: 0,
      steps: 0,
      updates: 0,
      exposed: 0,
      over1: 0,
      over5: 0,
      remaining: changes.length,
      peak: null,
    };

    const list = tracks.get(nd) ?? [];
    list.push({ stats, changes });
    tracks.set(nd, list);
  }

  function remodel(nd) {
    const list = tracks.get(nd);
    if (!list) return;
    const t = nd.temporal;
    const groups = t?.products ? productNames(t.products, t.slots, nd.policyLayout) : [];
    const keys = nd.policyLayout.outputs;
    for (const event of list) {
      event.stats.remodels++;
      event.changes = event.changes.filter((c) => {
        const column = groups.findIndex((row) => sameProduct(row, c.group)),
          motor = keys.indexOf(c.pair[0]);
        if (column < 0 || motor < 0 || motor % 2 || keys[motor + 1] !== c.pair[1]) return false;
        const at = index(nd, motor, column);
        if (t.weights[at] !== c.live) {
          assert.equal(t.weights[at], 0);
          return false;
        }
        Object.assign(c, { column, motor, at });
        return true;
      });
      event.stats.remaining = event.changes.length;
    }
    keep(nd, list);
  }
  function keep(nd, list) {
    const next = [];
    for (const event of list) {
      if (event.stats.steps >= limit) finish(event, 'window');
      else if (!event.changes.length) finish(event, 'links lost');
      else next.push(event);
    }
    if (next.length) tracks.set(nd, next);
    else tracks.delete(nd);
  }

  function beforeTraining(nd) {
    const list = tracks.get(nd);
    if (!list) return;
    const t = nd.temporal;
    const { gene } = t;
    return list.map(({ changes, stats }) => {
      const weights = t.weights.slice();
      for (const c of changes) {
        assert.equal(c.live, weights[c.at]);
        weights[c.at] = c.alternate;
      }
      const gradient = t.gradient.slice(),
        updates = nd.temporalUpdates;
      return () => {
        if (updates === nd.temporalUpdates) return;
        stats.updates++;
        assert.ok(trainTemporal({ gene, weights, gradient }, nd.returnPower));
        for (const c of changes) {
          c.live = t.weights[c.at];
          c.alternate = weights[c.at];
        }
      };
    });
  }
  function sample(nd, body) {
    const list = tracks.get(nd);
    if (!list) return;
    for (const { stats, changes } of list) {
      const t = nd.temporal,
        actions = nd.currentFrameActionDetails,
        keys = nd.policyLayout.outputs;
      const shifts = new Map();
      for (const c of changes) {
        assert.equal(c.live, t.weights[c.at]);
        const response = t.senses[t.slots.length * 3 + c.column];
        shifts.set(c.motor, (shifts.get(c.motor) ?? 0) + response * (c.live - c.alternate));
      }
      let available = false,
        best = 0;
      for (let i = 0; i < actions.length; i++) {
        const a = actions[i],
          m = a.outputIndex,
          key = keys[m];
        const vector = key.endsWith('/JET/0') || key.endsWith('/SWIMMER/0');
        const next = vector ? actions[++i] : null;
        if (vector) assert.equal(next.outputIndex, m + 2);
        if (!shifts.has(m) && !(vector && shifts.has(m + 2))) continue;
        available = true;
        const turn = vector ? (shifts.get(m + 2) ?? 0) : 0,
          delta = shifts.get(m) ?? 0;
        const decode = vector
          ? (x) => thrustEffort(nd, x)
          : key.startsWith('muscle/')
            ? (x) => Math.max(0, Math.tanh(x))
            : key.endsWith('/GRABBER_TOGGLE/0')
              ? (x) => Number(sigmoid(x) > 0.5)
              : sigmoid;
        const actual = decode(a.sampledAction),
          alternate = decode(decision(nd, body, a, changes, delta));
        if (vector) decision(nd, body, next, changes, turn);
        const change = turn
          ? Math.hypot(actual - alternate * Math.cos(turn), alternate * Math.sin(turn))
          : Math.abs(actual - alternate);
        if (change > best) best = change;
        if (!stats.peak || change > stats.peak.change) {
          const terms = changes
            .filter((c) => c.motor === m || (vector && c.motor === m + 2))
            .map((c) => ({
              direction: c.motor !== m,
              signal: t.senses[3 * t.slots.length + c.column],
              live: c.live,
              alternate: c.alternate,
              initial: c.initial,
            }));
          stats.peak = {
            age: body.absoluteAgeTicks,
            offset: stats.steps,
            label: a.label,
            actual,
            alternate,
            turn,
            change,
            updates: stats.updates,
            terms,
          };
        }
      }
      if (!stats.steps) stats.first = best;
      if (available) stats.exposed++;
      if (best >= 0.01) stats.over1++;
      if (best >= 0.05) stats.over5++;
      stats.steps++;
    }
    keep(nd, list);
  }
  // Drain after each complete tick. Only living controllers with open
  // windows retain state, even if the source world runs indefinitely.
  function drain(living, end = false) {
    for (const [nd, list] of tracks) {
      const b = living.get(list[0].stats.id);
      if (!end && b?.brain?.brainNode?.neuronData === nd) continue;
      const reason = !b
        ? 'body lost'
        : b.brain?.brainNode?.neuronData !== nd
          ? 'core lost'
          : 'interval ended';
      for (const event of list) finish(event, reason);
      tracks.delete(nd);
    }
    const rows = entries;
    entries = [];
    return rows;
  }
  return { drain, start, remodel, beforeTraining, sample };
}
