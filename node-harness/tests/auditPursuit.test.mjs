import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { TRACE_SLOT } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { auditPursuit, describePursuit, equalizeTrace, trackApproach } from '../../scripts/audit-pursuit.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function encounter() {
  const mouth = x => ({ pos: { x, y: 6 }, nodeType: N.EATER, radius: 1 });
  const m = mouth(98), q = { pos:{ x:6, y:6 }, radius:1, life:5 };
  const b = { id:7, massPoints:[m, mouth(88)], creatureEnergy:10, currentMaxEnergy:50 };
  const w = { tick:12, width:100, height:80, living:new Map([[7,b]]) };
  const r = trackApproach(w,b,q,1);
  r.seen();
  return { w,b,m,q,r };
}

test('keep the opening mouth across the seam, stop at first unpaid contact and count later meals', () => {
  const { w,b,m,q,r } = encounter();
  r.seen(); // A second eye sees the same grain on this step.
  m.pos.x = 0;
  q.pos.x = 5;
  r.step(false);
  w.tick++;
  m.pos.x = 1;
  q.pos.x = 3;
  const other = b.massPoints[1];
  other.pos.x = 4;
  r.touch(other);
  r.step(false);
  w.tick++;
  m.pos.x = 30;
  r.touch(other);
  q.life = 0;
  q.isEaten = true;
  r.bite(b,other,q,2);
  const a = r.step(true);
  assert.equal(a.views,1);
  assert.equal(a.contact.tick,13);
  assert.equal(a.contact.original,false);
  assert.equal(a.stop.reason,'touch');
  assert.equal(a.stop.pose.initial,8);
  assert.equal(a.stop.pose.final,2);
  assert.equal(a.stop.pose.foodClosure,3);
  assert.equal(a.stop.pose.mouthClosure,3);
  assert.equal(a.caught,14);
  assert.equal(a.amount,2);
});

test('a competing consumer, expiry and a replacement mouth cannot invent a successful closure', () => {
  for (const reason of ['otherConsumer','expired','mouthLost','death','horizon']) {
    const { w,b,m,q,r } = encounter();
    q.pos.x = 5;
    r.step(false);
    w.tick++;
    q.pos.x = 4;
    if (reason === 'otherConsumer') {
      q.isEaten = true;
      r.bite({id:8}, {}, q, 2);
    } else if (reason === 'expired') q.life = 0;
    else if (reason === 'mouthLost') b.massPoints[0] = { ...m, pos:{ x:5, y:6 } };
    else if (reason === 'death') w.living.delete(7);
    const a = r.step(true);
    assert.equal(a.stop.reason,reason);
    assert.equal(a.caught,null);
    assert.equal(a.stop.pose.mouthClosure,0);
    assert.equal(a.stop.pose.foodClosure,reason === 'otherConsumer' || reason === 'horizon' ? 2 : 1);
    assert.equal(a.consumedBy, reason === 'otherConsumer' ? 8 : null);
  }
});

test('preselected misses stay in both arms, and missing movement stays out of the paired distance', () => {
  const make = (caught,along) => ({ caught, amount:caught ? 3 : 0, loose:4, stop:{ reason:'horizon',
    pose:{ mouthClosure:0, foodClosure:0 } }, motion:{30:{mouth:along === null ? null : {along}}} });
  const rows = [[null,null],[1,null],[null,1],[1,1]].map(([a,b],i) =>
    ({ ordinary:make(a,i), hidden:make(b,i === 0 ? null : 1) }));
  const t = describePursuit(rows);
  assert.equal(t.subjects,4);
  assert.equal(t.caught,2);
  assert.deepEqual(t.paired,{ visibleOnly:1, hiddenOnly:1, both:1, neither:1, hiddenTarget:6,
    hiddenLoose:16, n30:3, visibleAlong:6, hiddenAlong:3, fartherAlong:2, lessAlong:0 });
  assert.throws(() => describePursuit([rows[0], {ordinary:make(null,1)}]), /Incomplete/);
  // Leave all images visible in one comparison. In the other, keep the
  // image hidden on both sides, including cases where hiding changed a catch.
  const mean = { ...make(1,1), trace:{ changed:2 } };
  const four = rows.map(r => ({ ...r, mean, meanHidden: r.hidden.caught
    ? { ...make(null,1), trace:{ changed:1 } } : { ...r.hidden, trace:{ changed:0 } } }));
  assert.deepEqual(describePursuit(four).trace, {
    mean:{ changed:4, originalOnly:0, meanOnly:2, both:2, neither:0, target:12, loose:16 },
    meanHidden:{ changed:2, originalOnly:2, meanOnly:0, both:0, neither:2, target:0, loose:16 },
  });
  assert.throws(() => describePursuit([four[0],rows[1]]), /Incomplete trace/);
});

test('contrast removal starts on sight, preserves the mean and excludes eyes and other animals', () => {
  const { w,b } = encounter();
  const grid = {};
  w.state = { spatialGrid:grid };
  b.massPoints.splice(1,0,{ nodeType:N.EYE });
  const start = 3, i = start + TRACE_SLOT, j = i + 2*ORGAN_INPUTS;
  const input = new Float64Array(start + 3*ORGAN_INPUTS).fill(-1);
  input[i] = .25;
  input[j] = .75;
  const original = input.slice();
  const trial = equalizeTrace(w,{ id:b.id,sight:{ tick:13 } });
  assert.deepEqual(Object.keys(grid),[]);
  const gather = who => grid.observeTraceInputs(who,input,start,ORGAN_INPUTS);
  gather(b);
  w.tick++;
  gather({...b});
  assert.deepEqual(input,original);
  assert.equal(trial.stats.samples,0);
  gather(b);
  original[i] = original[j] = .5;
  assert.deepEqual(input,original);
  assert.deepEqual(trial.stats.opening,{ tick:13, sites:2, mean:.5, span:.5 });
  w.tick++;
  gather(b);
  assert.equal(trial.stats.samples,2);
  assert.equal(trial.stats.changed,1);
  assert.equal(trial.stats.firstChange,13);
  assert.throws(() => equalizeTrace(w,{ id:b.id,sight:{ tick:14 } }));
  trial.close();
  assert.ok(!('observeTraceInputs' in grid));
});

test('full-world first sights include misses and match the original state with aligned exploratory draws', async t => {
  const w = await createBasin({ seed:1321, habitat:'basin', rules:132, scale:1, gpu:false });
  const dir = await mkdtemp(join(tmpdir(),'pursuit-')), source = join(dir,'opening.ngz');
  t.after(async () => { w.dispose(); await rm(dir,{ recursive:true, force:true }); });
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const options = { source, history:20, search:50, ticks:30 };
  for (let i = 0; i < 99; i++) w.step();
  const expect = await digest(w);
  const r = await auditPursuit({ ...options, expect, hide:true });
  assert.equal(r.end,expect);
  assert.equal(r.counts.enrolled,r.rows.length);
  assert.deepEqual(r.rows.map(x => x.id),[28,32,16]);
  assert.ok(r.totals.paired.neither > 0);
  for (const { ordinary:a, hidden:h, sight } of r.rows) {
    assert.ok(sight.gap > 0 && sight.room >= 10);
    assert.ok(h.blanked > 0);
    assert.equal(h.steps,30);
    assert.equal(a.end,h.end);
    assert.deepEqual(a.firstChoice?.noise,h.firstChoice?.noise);
    assert.ok(Math.abs(a.stop.pose.initial - a.stop.pose.final -
      a.stop.pose.mouthClosure - a.stop.pose.foodClosure) < 1e-10);
  }
  const four = await auditPursuit({ ...options, expect, trace:true });
  assert.equal(four.end,expect);
  assert.deepEqual(four.rows.map(({ id,sight,ordinary,hidden }) => ({ id,sight,ordinary,hidden })),r.rows);
  assert.ok(four.totals.trace.mean.changed > 0);
  for (const { sight, ordinary, mean, meanHidden } of four.rows) {
    assert.deepEqual(mean.trace.opening,meanHidden.trace.opening);
    assert.equal(mean.trace.opening.tick,sight.tick);
    assert.equal(meanHidden.blanked,meanHidden.samples);
    assert.ok(meanHidden.blanked > 0);
    for (const alt of [mean,meanHidden]) {
      assert.equal(alt.end,ordinary.end);
      assert.deepEqual(alt.firstChoice?.noise,ordinary.firstChoice?.noise);
      assert.deepEqual(alt.opening,ordinary.opening);
    }
  }
  await assert.rejects(auditPursuit({ ...options, expect:'wrong' }),/diverged/);
});
