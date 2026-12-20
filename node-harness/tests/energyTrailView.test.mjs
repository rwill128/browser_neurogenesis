import assert from 'node:assert/strict';
import test from 'node:test';
import { energyTrailPanel, trailChart } from '../../sim-server/public/observatory/energyTrailView.mjs';

// A 1-tick partial ending after two 12-tick windows. The cumulative Food
// column includes seeds, and action costs are already included in upkeep.
const path = {
  age: 25, stride: 12, xy: [40, 5, 50, 6, 61, 7], x: 62, y: 7, length: 40.5,
  energy: [
    100, 110, 0, 0, 0, 0, 0, 0, 0, 0,
    92, 110, 5, 3, 0, 1, 9, 3, 0, 14,
    117, 135, 43, 5, 12, 5, 21, 10, 14, 39,
    115, 125, 43.25, 5, 12, 5.25, 21.75, 10, 14, 40.5,
  ],
};

test('trail interval totals separate seeds, movement and transfers from the measured reserve change', () => {
  const html = energyTrailPanel(path, 24, true);
  assert.match(html, /Food &amp; reserves/);
  assert.match(html, /Age 12–24 ticks/);
  assert.match(html, /92\.00 → 117\.0[\s\S]*?>\+25\.00</);
  const ledger = Object.fromEntries([...html.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map(m => m.slice(1)));
  assert.deepEqual(ledger, {
    '↑ Intake': '54.00', '↓ Upkeep': '12.00', 'Loose food': '36.00', Light: '4.00',
    Seeds: '2.00', Prey: '12.00', 'Movement &amp; grip · in upkeep': '7.00',
    'To offspring &amp; seeds': '14.00', 'Other reserve changes': '−3.00', 'Distance traveled': '25.00 units',
  });
  assert.match(html, /data-trail-map aria-pressed="true"/);
  assert.match(html, /data-trail-age="live" aria-pressed="false"/);
  assert.match(html, /data-trail-age="12" aria-label="Previous interval"/);
  assert.match(html, /data-trail-age="25" aria-label="Next interval"/);
});

test('partial windows follow actual age and a lost pin follows the enclosing retained interval', () => {
  const latest = energyTrailPanel(path);
  assert.equal(energyTrailPanel(path, 36), latest, 'pinned beyond the current frame');
  assert.equal(energyTrailPanel(path, 15), energyTrailPanel(path, 24));
  assert.match(latest, /data-trail-age="live" aria-pressed="true"/);
  assert.match(latest, /data-trail-map aria-pressed="false"/);
  assert.match(latest, /<b>Age 24–25 ticks<\/b>/);
  assert.match(latest, /<strong class="trail-loss">−2\.00</);
  assert.match(latest, /↑ Intake<\/dt><dd>0\.50</);
  assert.match(latest, /disabled aria-label="Next interval"/);
  assert.match(energyTrailPanel(path, 12), /disabled aria-label="Previous interval"/);
  const steps = [...latest.matchAll(/data-trail-age="(\d+)"[^>]+flex-grow:(\d+)/g)].map(m => m.slice(1).map(Number));
  assert.deepEqual(steps, [[12, 12], [24, 12], [25, 1]]);
  // The last 1/25 of the line occupies the last 1/25 of the time axis.
  assert.match(latest, /<rect x="245\.76" width="10\.24"/);
});

test('the full retained path has a control per interval and remains finite even when idle', () => {
  const samples = Array.from({ length: 65 }, (_, age) => ({
    age, reserve: 0, capacity: 100, loose: 0, seeds: 0, prey: 0, light: 0,
    upkeep: 0, motion: 0, transfer: 0, length: 0, x: 7, y: 9,
  }));
  const html = trailChart(samples);
  assert.equal(html.match(/tabindex="-1"/g).length, 64);
  assert.match(html, /age="64" tabindex="-1" aria-pressed="true"/);
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
});

test('legacy, malformed and birth-only paths do not fabricate a feeding interval', () => {
  const born = { ...path, age: 0, xy: [1, 2], energy: path.energy.slice(0, 10), length: 0 };
  for (const data of [null, undefined, born, { ...path, energy: undefined },
    { ...path, energy: path.energy.slice(1) }, { ...path, age: '<script>' }])
    assert.equal(energyTrailPanel(data), '');
});
