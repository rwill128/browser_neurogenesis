import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { firstSightPage } from '../../scripts/show-first-sight.mjs';

function study() {
  const input = { rules:122, seed:41, scale:1, width:600, height:440, id:7, earlyTick:60,
    sight:{ tick:301, eye:2, gap:3, kind:'detritus', signal:.15, light:.28, depth:.6 }, arms:{} };
  for (const mode of ['organic','hidden','late','lateHidden','early','earlyHidden']) {
    const caught = mode === 'organic', dies = mode === 'late', gone = dies || caught;
    const frames = [0,1,2,3].map(step => {
      const dead = dies && step === 3, present = !(gone && step === 3);
      // The original mouth and particle straddle both seams. At step 1
      // the body wraps, preserving its link to an eye outside the map.
      const x = step === 0 ? 598 : step === 1 ? .25 : 1;
      const y = step === 0 ? 438 : 1;
      const radius = caught && step === 2 ? .5 : 1;
      return { tick:301+Math.max(0,step-1), step,
        cells:dead ? [] : [[1,x,y,1],[6,x-2,y,1]], links:dead ? [] : [[0,1]],
        reserve:dead ? null : 10, food:present ? [2,1,radius] : null,
        cell:present ? 1 : null, gap:present ? step ? 2-x-1-radius : 3 : null,
        meal:caught && step >= 2 ? step-1 : 0 };
    });
    input.arms[mode] = { id:7, width:600, height:440, start:301, end:303, steps:3,
      death:dies ? 303 : null, lostAt:gone ? 303 : null, caught:caught ? 302 : null,
      firstPayment:caught ? { tick:302, cell:1, mouth:[1,1,1], food:[2,1,1], gap:-1, amount:1 } : null,
      amount:caught ? 3 : 0, frames, samples:1, blanked:/hidden$/i.test(mode) ? 1 : 0,
      policy:{ tick:301, from:60, earlier:mode.startsWith('early'), freeze:!['organic','hidden'].includes(mode),
        remappedAt:dies ? 302 : null, replacedAt:dies ? 303 : null } };
  }
  return input;
}

test('stdin builds a standalone six-arm replay with a separate opening pose, wraps and actual receipts', () => {
  const data = study();
  data.arms.organic.unrelated = '</script><script>foreign()</script>';
  const file = fileURLToPath(new URL('../../scripts/show-first-sight.mjs', import.meta.url));
  const page = execFileSync(process.execPath,[file],{input:JSON.stringify(data),encoding:'utf8'});
  assert.equal(page,firstSightPage(data));
  assert.doesNotMatch(page,/foreign\(\)|<script[^>]+src=|<link[^>]+href=|fetch\(/);
  const { tracks, meshes } = JSON.parse(page.match(/id="study">(.+?)<\/script>/)[1]);
  assert.equal(tracks.length,6);
  const [live,hidden,late] = tracks;
  assert.deepEqual(live.frames[0].food,[602,441,1]);
  assert.deepEqual(live.frames[1].points,[[600.25,441],[598.25,441]]);
  assert.deepEqual(meshes[live.frames[1].mesh][1],[[0,1]]);
  assert.deepEqual(live.frames.map(f => f.paid),[0,0,1,3]);
  assert.deepEqual(live.frames[2].food,[602,441,.5]);
  assert.equal(live.frames[2].gap,-.5);
  assert.equal(live.bite.gap,-1);
  assert.deepEqual(live.bite.site,[601,441,1]);
  assert.equal(live.frames[3].food,null);
  assert.equal(hidden.paid,0, 'recorded overlap alone is not a meal');
  assert.equal(hidden.closest.step,2);
  assert.deepEqual([late.remappedAt,late.replacedAt,late.death],[302,303,303]);
  assert.deepEqual(late.frames[3].points,[]);
});

test('rejects broken timing, incompatible interventions, fabricated payments and stale geometry', () => {
  for (const change of [
    a => a.early.frames.pop(), a => a.organic.frames[1].tick++,
    a => a.hidden.frames[0].reserve++, a => a.late.policy.freeze=false,
    a => a.earlyHidden.blanked=0, a => a.organic.firstPayment.gap=0,
    a => a.organic.amount++, a => a.late.frames[3].food=[2,1,1],
    a => a.hidden.frames[1].links.push([0,2]), a => a.hidden.frames[2].gap=NaN,
  ]) {
    const data=study();
    change(data.arms);
    assert.throws(()=>firstSightPage(data),assert.AssertionError);
  }
});

test('paired repeats exclude the recorded draw and reject a new event, re-used key or changed original outcome', () => {
  const original=study(),draw=i=>({...study(),motorSeed:i});
  const page=firstSightPage(original,[draw(41),draw(100),draw(101)]);
  assert.match(page,/Tracking began at tick 60/);
  assert.match(page,/2 new sets of motor draws/);
  assert.match(page,/class="n1">2<\/b>/);
  assert.equal((page.match(/<i class="n[0-3]">/g)??[]).length,6);
  assert.throws(()=>firstSightPage(original,[draw(41),draw(41)]),/Duplicate/);
  const wrong=draw(100);
  wrong.sight.eye++;
  assert.throws(()=>firstSightPage(original,[draw(41),wrong]),/Encounter changed/);
  const changed=draw(41);
  changed.arms.organic.amount=1.5;
  assert.throws(()=>firstSightPage(original,[changed,draw(100)]),assert.AssertionError);
});
