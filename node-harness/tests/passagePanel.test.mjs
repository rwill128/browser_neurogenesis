import test from 'node:test';
import assert from 'node:assert/strict';
import { passagePanel, showPassages } from '../../sim-server/public/observatory/passagePanel.mjs';

const world = { habitat: 'archipelago', rules: 80, canStartPassages: true };
const totals = {
  pollinations: 120, pollenKnown: 116, pollenCross: 29,
  landings: 104, flightKnown: 100, flightCross: 4,
  sprouts: 60, sproutKnown: 50, sproutCross: 10,
  viaPollen: 6, viaSeed: 7, both: 3, reproduced: 4,
};
const passages = {
  start: 2400, banks: 6,
  regions: totals,
  bank: {
    ...totals, pollenKnown: 75, pollenCross: 1, flightKnown: 25, flightCross: 3,
    sproutKnown: 30, sproutCross: 3, viaPollen: 1, viaSeed: 2, both: 0, reproduced: 2,
  },
};
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('only eligible earlier live Archipelagos can start tracking', () => {
  for (const rules of [78, 79, 80]) {
    assert.match(passagePanel({ ...world, rules }), /data-start-passages>Start tracking crossings/);
  }
  for (const other of [
    { rules: 77 }, { rules: 81 }, { recorded: true }, { habitat: 'basin' }, { canStartPassages: false },
  ]) assert.equal(passagePanel({ ...world, ...other }), '');
  assert.equal(passagePanel({}), '');
});

test('a partial survey uses known endpoints and counts each arriving sprout once, even in a recording', () => {
  const html = passagePanel({ ...world, recorded: true, passages });
  assert.doesNotMatch(html, /data-start-passages/);
  const text = plain(html);
  assert.match(text, /Since tick 2,400 · 6 initial banks/);
  assert.match(text, /Pollinations 120 total 25% 29 of 116 1.3% 1 of 75/);
  assert.match(text, /First landings 104 total 4% 4 of 100 12% 3 of 25/);
  assert.match(text, /Sprouts 60 total 20% 10 of 50 10% 3 of 30/);
  assert.match(text, /Via pollen 6 1 Via seed 7 2 Via both 3 0/);
  assert.match(text, /Left offspring at destination 40% 4 of 10 66.7% 2 of 3/);
});

test('zero crossings, missing denominators and rare events remain distinct', () => {
  const empty = Object.fromEntries(Object.keys(totals).map((k) => [k, 0]));
  const report = { start: 0, banks: 1, regions: { ...empty }, bank: { ...empty } };
  for (const side of [report.regions, report.bank]) {
    side.pollinations = side.landings = 5000;
    side.pollenKnown = 5000;
  }
  Object.assign(report.regions, { pollenCross: 1, flightKnown: 5000, flightCross: 4999 });
  const text = plain(passagePanel({ passages: report }));
  assert.match(text, /Since tick 0 · 1 initial bank /);
  assert.match(text, /&lt;0.1% 1 of 5,000 0% 0 of 5,000/);
  assert.match(text, /&gt;99.9% 4,999 of 5,000 — Sprouts 0 total — —/);
  assert.doesNotMatch(text, /NaN|Infinity|undefined|0 of 0/);
});

test('updating the survey preserves the foldout and avoids replacing unchanged controls', () => {
  const stats = { writes: 0, set innerHTML(html) { this.html = html; this.writes++; } };
  const el = { open: true, querySelector: (id) => { assert.equal(id, '#passageStats'); return stats; } };
  showPassages(el, world);
  showPassages(el, { ...world });
  assert.equal(stats.writes, 1);
  assert.match(stats.html, /data-start-passages/);
  showPassages(el, { passages });
  showPassages(el, { passages: structuredClone(passages) });
  assert.equal(stats.writes, 2);
  assert.equal(el.hidden, false);
  assert.equal(el.open, true);
  showPassages(el, { passages: { ...passages, start: 9 } });
  assert.match(stats.html, /Since tick 9 /);
  showPassages(el, { ...world, recorded: true });
  assert.equal(el.hidden, true);
  assert.equal(stats.html, '');
});
