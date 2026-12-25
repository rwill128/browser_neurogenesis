import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WatchList } from '../../sim-server/public/observatory/watchCycle.mjs';

const make = () => new WatchList(r => r.id);
const rows = (...ids) => ids.map(id => ({id}));
const ids = list => list.items.map(r => r.id);

test('best match can change until a click, then previous and next wrap in a stable order', () => {
  const list = make();
  list.update(rows(4,7,0));
  list.update(rows(0,4,7));
  assert.equal(list.shown.id,0);
  assert.equal(list.move(0).id,0);
  assert.equal(list.move(-1).id,7);
  assert.equal(list.move(1).id,0);
  assert.equal(list.move(1).id,4);
  const newest = rows(13,7,4,0,1);
  list.update(newest);
  assert.equal(list.shown,newest[2]);
  assert.deepEqual(ids(list),[0,4,7,13,1]);
  assert.equal(list.move(1).id,7);
  assert.equal(list.move(1).id,13);
});

test('expired subjects stay unselected with the next surviving match at the cursor', () => {
  const list = make();
  list.update(rows(0,3,4,5,9));
  list.move(1);
  list.update(rows(9,3,4,5));
  assert.equal(list.index,0);
  list.move(1);
  list.update(rows(13,5,3));
  assert.equal(list.watching,false);
  assert.equal(list.shown.id,5);
  list.update(rows(5,13));
  assert.equal(list.watching,false);
  assert.equal(list.shown.id,5);
  assert.equal(list.move(-1).id,13);
  list.update(rows(5));
  assert.equal(list.watching,false);
  assert.equal(list.shown.id,5);
  list.update([]);
  assert.equal(list.move(1),undefined);
  list.update(rows(0));
  assert.equal(list.watching,false);
  assert.equal(list.move(0).id,0);
  assert.equal(list.watching,true);
});

test('cursor is local to a category, reset forgets old IDs, and a new prey is a new chase', () => {
  const food = make(), chase = new WatchList(r => r.id + '/' + r.target);
  food.update(rows(0,1));
  food.move(1);
  chase.update([{id:1,target:2}]);
  chase.move(0);
  chase.update([{id:1,target:3}]);
  assert.equal(chase.watching,false);
  assert.equal(food.shown.id,1);
  food.reset();
  food.update(rows(1,0));
  assert.equal(food.watching,false);
  food.update(rows(0,1));
  assert.equal(food.shown.id,0);
});

test('a press chooses the preview across a re-rank, repeated presses advance, stale previews fail closed', () => {
  const list = make();
  list.update(rows(0,5,2));
  assert.equal(list.choose(rows(5,2,0),0).id,0);
  assert.equal(list.choose(rows(5,2,0),0).id,5);
  assert.equal(list.choose(rows(2,0),0),undefined);
  assert.equal(list.shown.id,2);
  assert.equal(list.choose(rows(0,2),0).id,2);
  assert.equal(list.choose(rows(0,9),1,true).id,0);
  list.update(rows(9));
  assert.equal(list.choose(rows(9),1,true).id,9);
  assert.equal(list.choose([],1,true),undefined);
});
