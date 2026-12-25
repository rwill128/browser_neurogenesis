import assert from 'node:assert/strict';
import test from 'node:test';
import { mountPlanFloor } from '../../sim-server/public/observatory/planFloorView.mjs';

function panel() {
  const nodes = {}, calls = [];
  const $ = id => nodes[id] ??= {
    min: '1', max: '50', focused: false, matches() { return this.focused; },
    get valueAsNumber() { return this.value === '' ? NaN : Number(this.value); },
    classList: { toggle(key, on) { this[key] = on; } },
  };
  const floor = { enabled:false, minimum:10, introduced:0, counts:{segmented:4, radial:15, bilateral:10, free:23} };
  const world = { rules:211, planFloor:floor, setPlanFloor(...args) { calls.push(args); } };
  const paint = mountPlanFloor($, () => world);
  paint();
  return { $, calls, world, floor, paint, input:$('floorMinimum'), toggle:$('floorEnabled') };
}

test('the floor shows counts while off and separates introductions from births even after disabling', () => {
  const { $, calls, toggle, floor, paint } = panel();
  assert.equal($('floorSegmented').textContent, '4');
  assert.ok($('floorSummary').hidden);
  toggle.checked = true;
  toggle.onchange();
  paint(); // An earlier, still-disabled frame must not flip the switch back.
  assert.equal(toggle.checked, true);
  assert.equal($('floorSegmented').classList.below, true);
  assert.equal($('floorBilateral').classList.below, false);
  floor.enabled = true;
  floor.introduced = 3;
  paint();
  toggle.checked = false;
  toggle.onchange();
  assert.deepEqual(calls, [[true,10],[false,10]]);
  assert.equal($('floorStatus').textContent, 'Floor off');
  assert.equal($('floorTotal').textContent, '3 introduced');
  assert.equal($('floorSummary').hidden, false);
});

test('committed minimum is bounded and other viewers cannot interrupt typing', () => {
  const { calls, input, paint, floor, toggle } = panel();
  input.focused = true;
  input.value = '';
  floor.minimum = 7;
  paint();
  assert.equal(input.value, '');
  input.onchange();
  assert.equal(input.valueAsNumber, 7);
  input.value = '51';
  input.onchange();
  toggle.checked = true;
  toggle.onchange();
  assert.deepEqual(calls, [[false,50],[true,50]]);
  input.focused = false;
  paint(true);
  assert.ok(input.disabled && toggle.disabled);
  assert.equal(input.valueAsNumber, 7);
});

test('a new world never inherits a pending change and older packets can omit the floor', () => {
  const { $, toggle, world, paint } = panel();
  toggle.checked = true;
  toggle.onchange();
  world.setPlanFloor = () => {};
  paint();
  assert.equal(toggle.checked, false);
  delete world.planFloor;
  paint();
  assert.ok($('planFloor').hidden && $('floorSummary').hidden);
});
