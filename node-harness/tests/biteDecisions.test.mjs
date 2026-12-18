import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { biteDecisions } from '../biteDecisions.mjs';

test('the same prey is within learned reach and then beyond it, with the same draws per comparison', () => {
  const [first, second, third] = biteDecisions();
  assert.deepEqual([first.tick, second.tick, third.tick], [5115, 5142, 5400]);
  assert.deepEqual([first.updates, second.updates, third.updates], [82, 85, 111]);
  assert.deepEqual(first.actual.hits, [25150]);
  assert.deepEqual(second.actual.hits, []);
  assert.deepEqual(third.actual.hits, [25540]);
  for (const arm of ['received', 'juvenile']) {
    assert.deepEqual(first[arm].hits, []);
    assert.deepEqual(second[arm].hits, [25150]);
    assert.deepEqual(third[arm].hits, []);
    assert(first.actual.afterContact - first[arm].afterContact > 1.6);
    assert(second.actual.afterContact - second[arm].afterContact < -1.6);
  }
  assert.deepEqual(third.single.hits, []);
  assert(third.actual.afterContact - third.single.afterContact > 1.78);
  assert(first.single.gross > first.single.credited + 0.01); // reserve cap
});

test('a different draw or missing target fails ordinary reproduction', () => {
  const load = () => JSON.parse(readFileSync(new URL('../fixtures/bite-decisions.json', import.meta.url)));
  const noise = load();
  noise.seed++;
  assert.throws(() => biteDecisions(noise), assert.AssertionError);
  const geometry = load();
  geometry.selected[2].targets = [];
  assert.throws(() => biteDecisions(geometry), assert.AssertionError);
});
