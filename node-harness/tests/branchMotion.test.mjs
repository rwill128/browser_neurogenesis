import assert from 'node:assert/strict';
import test from 'node:test';
import { separation } from '../../scripts/branch-motion.mjs';

test('a branch break, late bud and change of cell order cannot create a path difference', () => {
  const a = [ [1,0,0,1], [2,10,10,1], [3,12,12,1], [4,30,30,1] ];
  const left = [{ tick:30, cells:a }, { tick:31, cells:[a[2],a[1],[4,48,0,1],[5,80,70,1]] }];
  const right = [{ tick:30, cells:a }, { tick:31, cells:a }];
  const result = separation(left,right,[4]);
  assert.deepEqual(result.tracked,[2,3]);
  assert.deepEqual(result.delta,[[11,11,11,11,0],[11,11,11,11,0]]);
  right[1].cells = [[2,13,14,1],[3,15,16,1]];
  assert.deepEqual(separation(left,right,[4]).delta[1], [11,11,14,15,2.5]);
  assert.throws(() => separation(left,right,[2,3]), /No common/);
  right[1].tick++;
  assert.throws(() => separation(left,right,[4]));
});
