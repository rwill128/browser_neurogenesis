import test from 'node:test';
import assert from 'node:assert/strict';
import { readTwoBirths, verifyTwoBirths } from '../twoBirths.mjs';

test('replaying 59 learning changes isolates two observed transfers in one jet decision', () => {
  const report = verifyTwoBirths();
  assert.deepEqual(report.received, [72, 99]);
  assert.equal(report.fromNewInput, 9);
  assert.deepEqual([report.parentUpdates, report.grandchildUpdates], [29, 30]);
  assert.ok(report.maxError < 2e-15);
  const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7);
  for (const [i, [power, turn, offset, newTurn, newOffset]] of [
    [0.6723241269, 36.72122762, 0.4021653955, -2.64891087, 0.03186873],
    [0.020750261, -22.52269457, 0.07353089, -1.50225096, 0.00077634],
    [0.998533509, -26.82217388, 0.4633276, 0.18184278, 0.00316919],
  ].entries()) {
    const { recorded, withoutInherited, withoutNewInputWeights } = report.jets[i];
    close(recorded.strength, power);
    close(withoutInherited.turnDegrees, turn);
    close(withoutInherited.vectorDelta, offset);
    close(withoutNewInputWeights.turnDegrees, newTurn);
    close(withoutNewInputWeights.vectorDelta, newOffset);
  }
});

for (const [name, bad] of [
  ['novel locus', (q) => (q.grandparent.newCell = 'locus/24555/3')],
  ['first transfer', (q) => (q.parent.weights[78] += 0.001)],
  ['developmental mapping', (q) => q.layout.inputs.reverse()],
  ['second transfer', (q) => (q.startChild[62] = 0)],
  ['missing update', (q) => q.windows.splice(34, 1)],
  ['altered update', (q) => (q.windows[0].delta[0] *= 0.99)],
  ['control history', (q) => (q.trajectorySHA256 = '')],
  ['factual endpoint', (q) => (q.child.weights[31] *= 0.99)],
  ['independent copy', (q) => (q.clearedEndpoint[31] += 0.0001)],
  ['altered decision', (q) => (q.child.decision.actions[0].draw += 0.1)],
  ['water impulse direction', (q) => (q.child.decision.motors[0].impulse[0] *= -1)],
]) {
  test('Reject changed ' + name, () => {
    const fixture = readTwoBirths();
    bad(fixture);
    assert.throws(() => verifyTwoBirths(fixture));
  });
}
