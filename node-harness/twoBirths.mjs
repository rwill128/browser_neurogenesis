// node node-harness/twoBirths.mjs
// A fixed-input decision audit of one archived rules-43 family. The fixture
// contains observed changes between rounded weight matrices, not gradients.
// It cannot regenerate the basin or predict another lifetime.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function readTwoBirths() {
  return JSON.parse(readFileSync(new URL('./fixtures/two-births.json', import.meta.url)));
}

function checkArray(x, length) {
  assert.equal(x.length, length);
  assert(x.every(Number.isFinite));
}

// Each pair is a mean and a spread. Only means receive temporal input.
// An eye gained color channels and one grip disappeared at the first birth.
function firstBirth(grandparent, parent, layout) {
  function keys({ inputs, outputs }) {
    const names = [];
    for (let i = 0; i < outputs.length; i += 2)
      for (const sensor of inputs) names.push(JSON.stringify([outputs[i], outputs[i + 1], sensor]));
    assert.equal(new Set(names).size, names.length);
    return names;
  }
  const from = keys(grandparent),
    into = keys(layout);
  checkArray(grandparent.weights, from.length);
  const prior = new Map(from.map((name, i) => [name, grandparent.weights[i]]));
  const inherited = into.map((name) => (prior.get(name) ?? 0) * parent.retention);
  assert.deepEqual(inherited, parent.weights);
  assert.equal(inherited.filter(Boolean).length, parent.received);
  assert.equal(parent.received, 72);
  assert.equal(grandparent.newCell, 'locus/' + grandparent.id + '/7');
  const key = 'organ/' + grandparent.newCell + '/2/Local light';
  const column = layout.inputs.indexOf(key);
  const sourceColumn = grandparent.inputs.indexOf(key);
  assert(sourceColumn >= 0 && column >= 0);
  assert.equal(
    grandparent.weights.filter((w, i) => w && i % grandparent.inputs.length === sourceColumn).length,
    10,
  );
  const isNew = (i) => i % layout.inputs.length === column;
  const transmitted = inherited.filter((x, i) => isNew(i) && x !== 0).length;
  assert.equal(transmitted, 9);
  return { inherited, isNew, transmitted };
}

function verifyTrajectory(data, inherited) {
  const { archive, parent, child, startChild, windows, trajectorySHA256, clearedEndpoint } = data;
  const digest = createHash('sha256');
  let factual = inherited,
    cleared = inherited.map(() => 0),
    index = 0;
  let subject = parent,
    updates = 0,
    parentUpdates;
  for (let t = archive.tick0; t <= archive.tick1; t++) {
    if (t === child.born) {
      parentUpdates = updates;
      subject = child;
      updates = 0;
      factual = factual.map((x) => x * child.retention);
      cleared = cleared.map((x) => x * child.retention);
      assert.deepEqual(factual, startChild);
      assert.equal(factual.filter(Boolean).length, child.received);
      assert.equal(child.received, 99);
    }
    // The first decision has no earlier draw to settle. Ten settled draws
    // complete one update. These two controllers trained every full window.
    if (t > subject.born + 1 && (t - subject.born - 1) % 10 === 0) {
      const event = windows[index++];
      assert.equal(event?.tick, t);
      const d = event.delta;
      checkArray(d, factual.length);
      assert(Math.hypot(...d) <= 2 * subject.rate + 1e-13);
      factual = factual.map((x, i) => x + d[i]);
      cleared = cleared.map((x, i) => x + d[i]);
      // Neither path hit the rule's clipping boundary. Removing just one
      // column selects that column from the cleared copy, the rest unchanged.
      assert(factual.every((x) => Math.abs(x) < 3) && cleared.every((x) => Math.abs(x) < 3));
      updates++;
    }
    digest.update(JSON.stringify([t, subject.id, updates, factual]) + '\n');
  }
  assert.equal(index, windows.length);
  assert.deepEqual([parentUpdates, updates], [29, 30]);
  assert.equal(updates, child.updates);
  assert.equal(digest.digest('hex'), trajectorySHA256, 'Full recorded control trajectory');
  assert.deepEqual(factual, child.weights, 'Archived grandchild weights');
  // Subtracting adjacent observations loses a few low bits of the original
  // update. Check against the independently logged copy, then use that copy
  // for the final commands. Nothing in the fixture encodes the arrow deltas.
  checkArray(clearedEndpoint, cleared.length);
  const maxError = Math.max(...cleared.map((x, i) => Math.abs(x - clearedEndpoint[i])));
  assert(maxError < 1e-13);
  return { parentUpdates, grandchildUpdates: updates, maxError };
}

function readout({ decision, weights }, layout, cleared, novelOnly) {
  const { senses, heading, actions, motors } = decision;
  checkArray(senses, layout.inputs.length);
  const dot = (w, row) => senses.reduce((sum, v, i) => sum + v * w[row * senses.length + i], 0);
  const draw = (key, w) => {
    const row = layout.outputs.indexOf(key) / 2;
    const a = actions.find((a) => a.row === row);
    assert(a && Number.isInteger(row) && row >= 0);
    const direct = dot(weights, row);
    assert.equal(a.base + direct, a.mean);
    // Hold the recurrent contribution, scale, sampled residual and heading fixed.
    return a.draw + (dot(w, row) - direct);
  };
  return motors.map(({ label, key, strength, radians, impulse }) => {
    function command(w) {
      return { strength: 1 / (1 + Math.exp(-draw(key + '0', w))), radians: heading + draw(key + '2', w) };
    }
    const recorded = command(weights);
    assert(Math.abs(recorded.strength - strength) < 1e-14 && recorded.radians === radians);
    const x = Math.cos(radians),
      y = Math.sin(radians);
    assert(x * impulse[0] + y * impulse[1] > 0);
    assert(Math.abs(x * impulse[1] - y * impulse[0]) < 1e-13);
    function contrast(w) {
      const alt = command(w);
      // Signed turn is recorded minus recomputed, in screen coordinates.
      const difference = radians - alt.radians;
      const turnDegrees = (Math.atan2(Math.sin(difference), Math.cos(difference)) * 180) / Math.PI;
      const vectorDelta = Math.hypot(
        strength * x - alt.strength * Math.cos(alt.radians),
        strength * y - alt.strength * Math.sin(alt.radians),
      );
      return { ...alt, turnDegrees, vectorDelta };
    }
    return {
      label,
      recorded: { strength, radians, impulse },
      withoutInherited: contrast(cleared),
      withoutNewInputWeights: contrast(novelOnly),
    };
  });
}

export function verifyTwoBirths(data = readTwoBirths()) {
  const { grandparent, parent, child, archive, layout, clearedEndpoint } = data;
  assert.deepEqual([grandparent.id, parent.id, child.id], [24555, 26954, 29299]);
  assert.deepEqual([parent.parent, child.parent], [grandparent.id, parent.id]);
  assert.deepEqual([archive.tick0, archive.tick1, archive.rules], [4200, 4800, 43]);
  assert.equal(archive.tick0 - parent.born, 5);
  assert.equal(parent.updates, 0);
  assert.deepEqual([grandparent.generation, parent.generation, child.generation], [10, 11, 12]);
  assert.equal(child.born, 4491);
  const { inherited, isNew, transmitted } = firstBirth(grandparent, parent, layout);
  const controls = verifyTrajectory(data, inherited);
  const novelOnly = child.weights.map((w, i) => (isNew(i) ? clearedEndpoint[i] : w));
  const jets = readout(child, layout, clearedEndpoint, novelOnly);
  assert.deepEqual(
    jets.map((j) => j.label),
    ['Jet 5', 'Jet 6', 'Jet 7'],
  );
  return {
    family: [grandparent.id, parent.id, child.id],
    received: [parent.received, child.received],
    fromNewInput: transmitted,
    ...controls,
    jets,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(verifyTwoBirths(), null, 2));
