import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { strokeStudy, strokePage } from '../../scripts/compare-strokes.mjs';

function film({ controlsOnly = false, rules = 112 } = {}) {
  const head = { seed: 4, rules, scale: 1, width: 600, height: 440, id: 13, start: 100, ticks: 5,
    initial: 'start', end: 'sham', first: { tick: 101, cell: 3, kind: 'plankton' }, film: true, controlsOnly };
  const strokes = [101,102,103,104].map(tick => ({ tick, draw: tick === 101 ? null : 102, cell: 2,
    locus: 'locus/1/1', jet: true, x: -1.125, y: 5.02, turn: -4 }));
  function row(mode, caught, omitted = []) {
    const drift = mode === 'drift';
    const frames = [101,102,103,104,105].map(tick => {
      const dead = drift && tick === 105;
      return { tick, meal: tick === caught ? 4 : tick === 105 && caught === 103 ? 2 : 0,
        cells: dead ? [] : [[N.EATER,598,437,1], [N.JET,600.25,437,1], [N.EYE,596,437,1]],
        links: dead ? [] : [[0,1],[0,2]], food: drift && tick >= 104 ? null : [1,1,1] };
    });
    const pushes = drift ? [] : strokes.filter(p => !omitted.includes(p.tick));
    const gained = frames.reduce((a,f) => a + f.meal, 0);
    return { mode, pulse: strokes.find(p => p.tick === omitted[0]), omitted, pushes,
      seen: [{ tick: 101, eyes: [3] }], mouth: caught && 1, poseTicks: mode === 'pose' ? 5 : 0,
      target: { caught, gained, frames }, stats: { id: 13, start: 100, ticks: 5, initial: 'start', key: 4,
        policy: 'online', vision: mode === 'hidden' ? 'blank' : 'accurate', withheld: 0, noRecoil: drift,
        impulses: pushes.length, suppressed: drift ? strokes.length : omitted.length, death: drift ? 105 : null,
        plankton: { energy: gained + 10 }, endHash: mode === 'live' ? 'sham' : 'other' } };
  }
  const rows = [head, row('live',103), row('drift',null), row('hidden',103), row('reversed',104)];
  if (rules >= 113) rows.push(row('pose',103));
  if (!controlsOnly) rows.push(row('single',102,[101]), row('single',104,[102]), row('single',103,[103]),
    row('command',105,[102,103,104]));
  return rows;
}

test('compares actual first payments, later receipts and a command held past the natural catch', async () => {
  const d = await strokeStudy(film());
  assert.equal(d.runs.live.caught, 103);
  assert.equal(d.runs.live.gained, 6);
  assert.equal(d.selected, 'command:102:2');
  assert.equal(d.runs[d.selected].caught, 105);
  assert.deepEqual(d.runs[d.selected].omitted, [102,103,104]);
  assert.equal(d.runs[d.selected].pulse.turn, -4);
  assert.equal(d.runs['single:101:2'].pulse.draw, null);
  assert.equal(d.choices.length, 4, 'no new single-push fork after payment');
  const miss = d.runs.drift;
  assert.equal(miss.caught, null);
  assert.equal(miss.death, 105);
  assert.equal(miss.lost, 104);
  assert.deepEqual(miss.closest, { tick: 101, gap: 3 }, 'wrapped 3-4-5 separation minus both radii');
});

test('standalone replay shares unchanged frames and losslessly embeds only the relevant geometry', async () => {
  const rows = film({ rules: 113 });
  const secret = '</script><script>wrong()</script>';
  rows[1].stats.unrelated = secret;
  const page = await strokePage(rows, { single: '102:2', control: 'pose' });
  assert.ok(!page.includes(secret) && !page.includes('unrelated'));
  assert.doesNotMatch(page, /<script[^>]+src=|<link[^>]+href=/);
  const d = JSON.parse(page.match(/id="study">(.+?)<\/script>/)[1]);
  assert.equal(d.control, 'pose');
  assert.equal(d.selected, 'single:102:2');
  const r = d.runs[d.selected];
  const frames = JSON.parse(gunzipSync(Buffer.from(r.frames, 'base64')));
  assert.equal(r.prefix, 1);
  assert.equal(frames.length, 4);
  assert.deepEqual(frames[0][1], [598,437,600.25,437,596,437]);
  assert.deepEqual(d.meshes[frames[0][0]][1], [[0,1],[0,2]]);
  assert.equal(frames[2][3], 4);
});

test('the controls-only film works without inventing omissions or accepting unavailable selections', async () => {
  const rows = film({ controlsOnly: true });
  const d = await strokeStudy(rows, { control: 'hidden' });
  assert.deepEqual(d.choices, []);
  assert.equal(d.selected, 'reversed');
  await assert.rejects(strokeStudy(rows, { single: '101:2' }), /No such omission/);
  await assert.rejects(strokeStudy(rows, { control: 'pose' }), /Unavailable control/);
  await assert.rejects(strokeStudy(film(), { command: '103:2' }), /No such omission/);
  await assert.rejects(strokeStudy(film(), { single: '101:1' }), /No such omission/);
  await assert.rejects(strokeStudy(film(), { single: '101:2', command: '102:2' }), /either/);
});

test('rejects truncated, mismatched or mislabeled experiments and broken geometry', async () => {
  const cases = [
    [r => r.pop(), /Missing trial/],
    [r => r.splice(3,1), /Missing trial/],
    [r => r.push(r[1]), /Duplicate trial/],
    [r => { r[1].stats.endHash = 'wrong'; }, /verified natural replay/],
    [r => { r[2].stats.id++; }, /Foreign trial/],
    [r => { r.at(-1).pulse = { ...r.at(-1).pulse, draw: 103 }; }, /does not match/],
    [r => { r.at(-1).omitted[0]++; }, /Wrong omitted/],
    [r => { r.at(-1).target.frames[0].cells[0][1]++; }, /differs before/],
    [r => r[4].target.frames.pop(), /Incomplete film/],
    [r => { r[2].target.frames[0].links[0][1] = 4; }, /Invalid recorded geometry/],
    [r => { r[3].target.caught = 105; }, /Inconsistent target payment/],
    [r => { r[0].width++; }, /world dimensions/],
  ];
  for (const [damage, reason] of cases) {
    const rows = film();
    damage(rows);
    await assert.rejects(strokeStudy(rows), reason);
  }
});
