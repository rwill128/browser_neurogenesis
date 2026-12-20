import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { MovementType, NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { TRACE_LABEL, TRACE_SLOT } from '../../sim-server/public/full-sim/js/classes/foodScent.mjs';
import { wearPatch } from '../../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { newMeter } from '../../sim-server/public/observatory/mealWindow.mjs';
import { saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkTraceReading } from '../../scripts/replay-food-trace.mjs';
import { eligibleRoster, followTraceCohort, mealObserver, replayTraceCohort } from '../../scripts/replay-trace-cohort.mjs';
import { digest } from '../../scripts/replay-world.mjs';

function mouth(x) { return { pos: { x, y: 0 }, nodeType: N.EATER }; }
function observer() {
  return { particles: new WeakMap(), meter: newMeter(), row: {
    bites: 0, loose: 0, plankton: 0, detritus: 0, distinctPaid: 0, seen: 0, contacted: 0,
    closure: { n: 0, missing: 0, initial: 0, final: 0, mouthClosure: 0, foodClosure: 0,
      mouthTravel: 0, foodTravel: 0, leadTicks: 0, withChoice: 0, withStroke: 0 },
  } };
}

test('first sight and first touch survive repeats, sharing and a seam crossing', () => {
  const w = { tick: 10, width: 100, height: 60 };
  const left = mouth(98), right = mouth(4), q = { pos: { x: 6, y: 0 } };
  const b = { massPoints: [left] }, c = { massPoints: [right] };
  const a = observer(), other = observer();
  const food = mealObserver(w, new Map([[b, a], [c, other]]));
  food.sight(b, null, q);
  a.meter.choices++;
  w.tick++;
  left.pos.x = 2;
  q.pos.x = 5;
  food.sight(b, null, q);
  food.contact(b, left, q);
  food.contact(c, right, q);
  w.tick++;
  food.contact(b, left, q);
  food.sight(c, null, q);
  food.bite(c, right, q, 4);
  food.bite(b, left, q, 7);
  w.tick++;
  food.sight(b, null, q);
  food.contact(b, left, q);
  food.bite(b, left, q, 2);
  assert.equal(food.unique, 1);
  assert.equal(a.row.seen, 1);
  assert.equal(a.row.contacted, 1);
  assert.equal(a.row.distinctPaid, 1);
  assert.equal(a.row.bites, 2);
  assert.equal(a.meter.advance, 1);
  assert.equal(a.meter.energy[0], 9);
  assert.equal(other.meter.late, 1);
  assert.equal(other.row.closure.n, 0);
  assert.deepEqual(a.row.closure, { n: 1, missing: 0, initial: 8, final: 3,
    mouthClosure: 4, foodClosure: 1, mouthTravel: 4, foodTravel: 1,
    leadTicks: 1, withChoice: 1, withStroke: 0 });
});

test('an earlier sight never supplies an invented position for a new mouth', () => {
  const w = { tick: 15, width: 100, height: 60 };
  const old = mouth(8), b = { massPoints: [old] }, q = { pos: { x: 10, y: 0 }, detritusEnergy: 2 };
  const r = observer(), food = mealObserver(w, new Map([[b,r]]));
  food.sight(b, null, q);
  const fresh = b.massPoints[0] = mouth(8);
  w.tick++;
  food.contact(b, fresh, q);
  food.bite(b, fresh, q, 2);
  assert.equal(r.meter.advance, 1);
  assert.equal(r.row.detritus, 2);
  assert.equal(r.row.closure.n, 0);
  assert.equal(r.row.closure.missing, 1);
  const stranger = { massPoints: [fresh] };
  food.bite(stranger, fresh, { pos: q.pos }, 3);
  assert.equal(food.unique, 1);
});

async function fixture(t, rules = 131) {
  const w = await createBasin({ seed: 1321, habitat: 'basin', scale: 1, rules, gpu: false });
  t.after(() => w.dispose());
  for (let i = 0; i < 5; i++) w.step();
  return w;
}

function readings(w, id) {
  const nd = w.living.get(id).brain.brainNode.neuronData;
  const values = [];
  for (const [i,key] of nd.policyLayout.inputs.entries()) if (key.endsWith('/' + TRACE_LABEL))
    values.push(nd.pendingState[i]);
  return values;
}

test('each member receives its own mean, an unlisted neighbor keeps contrast, hooks leave the grid', async t => {
  const actual = await fixture(t);
  actual.step();
  const mean = await fixture(t);
  const result = await followTraceCohort(mean, { ids: [16,33], ticks: 1, mode: 'mean' });
  assert.equal(result.totals.changed, 2);
  for (const id of [16,33]) {
    const values = readings(actual,id), after = readings(mean,id);
    assert.ok(Math.max(...values) > Math.min(...values));
    const expected = values.reduce((sum,v) => sum+v, 0) / values.length;
    assert.ok(after.length && after.every(v => v === expected));
  }
  assert.notEqual(readings(mean,16)[0], readings(mean,33)[0]);
  assert.deepEqual(readings(mean,38), readings(actual,38));
  for (const k of ['observeTraceInputs','observeFood','observeExchange'])
    assert.ok(!(k in mean.state.spatialGrid));
  await assert.rejects(followTraceCohort(mean, { ids: [16,16], ticks: 1 }), /distinct/);
  await assert.rejects(followTraceCohort(mean, { ids: [9001], ticks: 1 }), /living/);
  await assert.rejects(followTraceCohort(mean, { ids: [16], ticks: 1, mode: 'flipped' }), /132/);
});

test('eligible uses opening physiology, regardless of diet or eye, and excludes immobilized tissue', async t => {
  const w = await fixture(t);
  const rows = eligibleRoster(w);
  assert.ok(rows.some(r => r.eye) && rows.some(r => !r.eye && !r.majority));
  const ids = rows.map(r => r.id);
  const [a,b,c,d,e] = ids.map(id => w.living.get(id));
  for (const p of a.massPoints) if (p.nodeType === N.EATER) p.movementType = MovementType.FIXED;
  for (const p of b.massPoints) if (p.nodeType === N.JET || p.nodeType === N.SWIMMER) p.invMass = 0;
  c.surfaceGenes.chemoreception = 0;
  d.isUnstable = true;
  e.brain.brainNode.neuronData.outputVectorSize = 0;
  assert.deepEqual(eligibleRoster(w), rows.slice(5));
  await assert.rejects(replayTraceCohort({ ids, eligible: true }), /either/);
});

test('placement changes only non-eye samples, using the opposite coating and water at the original share', async t => {
  // Compare the two interventions against independent reconstruction at
  // the ordinary pre-action pose, including a locally breached cell.
  const setup = async () => {
    const w = await fixture(t,132), b = w.living.get(7);
    const p = b.massPoints[1];
    p.shell = .5;
    wearPatch(p, { start: 0, count: 16, angle: 0, before: .5 }, 0, w.tick);
    const f = w.fluid;
    for (let i = 0; i < f.foodTrace.length; i++) f.foodTrace[i] = .001 + .05 * (i % f.size) / f.size;
    return w;
  };
  const branches = [];
  for (const mode of ['distributed','flipped']) {
    const w = await setup(), b = w.living.get(7), genes = { ...b.surfaceGenes };
    const r = await followTraceCohort(w, { ids: [7], mode, ticks: 1 });
    assert.equal(r.totals.changed, 1);
    assert.deepEqual(b.surfaceGenes, genes);
    branches.push({ mode, values: b.brain.brainNode.neuronData.pendingState });
  }
  const w = await setup();
  let checked = 0;
  w.state.spatialGrid.observeTraceInputs = (b, input, start, stride) => {
    if (b.id !== 7) return;
    const slots = new Map();
    for (const [i,p] of b.massPoints.entries()) if (p.nodeType !== N.EYE)
      slots.set(start + i * stride + TRACE_SLOT, p);
    assert.ok(slots.size < b.massPoints.length);
    for (const {mode,values} of branches) {
      const genes = { ...b.surfaceGenes, tracePolarity: mode === 'distributed' ? .5 : 1 - b.surfaceGenes.tracePolarity };
      for (let i = 0; i < input.length; i++) {
        if (slots.has(i)) checkTraceReading(w, { springs: b.springs, surfaceGenes: genes }, slots.get(i), values[i]);
        else assert.equal(values[i], input[i]);
      }
      checked++;
    }
  };
  w.step();
  assert.equal(checked, 2);
});

test('automatically selected placement arms reuse one roster across flow histories', async t => {
  const w = await fixture(t,132), rows = eligibleRoster(w);
  const dir = await mkdtemp(join(tmpdir(), 'trace-placement-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz');
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const r = await replayTraceCohort({ source, eligible: true, placement: true, ticks: 2 });
  assert.deepEqual(r.eligible, rows);
  for (const f of Object.values(r.flows)) {
    assert.equal(f.ordinary.end, f.reference);
    assert.equal(f.mean, undefined);
    assert.equal(f.muted, undefined);
    for (const a of [f.distributed, f.flipped]) {
      assert.ok(a.totals.changed > 0);
      assert.deepEqual(a.rows.map(r=>r.id), rows.map(r=>r.id));
    }
  }
});

test('three flow histories have matched openings, inert observer controls and accounted outcomes', async t => {
  const w = await fixture(t);
  const dir = await mkdtemp(join(tmpdir(), 'trace-cohort-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const source = join(dir, 'start.ngz'), initial = await digest(w);
  await writeFile(source, new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const ids = [38,16,33], ticks = 30;
  for (let i = 0; i < ticks; i++) w.step();
  const expect = await digest(w);
  const r = await replayTraceCohort({ source, ids, ticks, pulseSign: 'both', expect });
  assert.equal(r.initial, initial);
  assert.equal(r.flows.original.initial, initial);
  assert.equal(r.flows.original.ordinary.end, expect);
  assert.equal(r.flows.positive.pulse.sign, 1);
  assert.equal(r.flows.negative.pulse.sign, -1);
  const flows = Object.values(r.flows);
  assert.equal(new Set(flows.map(f=>f.initial)).size, 3);
  assert.equal(new Set(flows.map(f=>f.reference)).size, 3);
  assert.ok(r.flows.original.ordinary.totals.closure.n > 0);
  for (const f of flows) {
    assert.equal(f.ordinary.end, f.reference);
    assert.equal(f.ordinary.totals.changed, 0);
    assert.notEqual(f.mean.end, f.muted.end);
    for (const mode of ['ordinary', 'mean', 'muted']) {
      const { rows, totals } = f[mode];
      assert.deepEqual(rows.map(p=>p.id), ids);
      assert.ok(totals.uniqueParticles > 0 && totals.uniqueParticles <= totals.distinctPaid);
      assert.equal(totals.distinctPaid, totals.advance + totals.arrival + totals.late + totals.blind);
      assert.equal(totals.followed, ticks * ids.length);
      assert.ok(totals.updates > 0 && totals.motion > 0 && totals.freshTicks > 0);
      assert.ok(Math.abs(totals.loose - totals.motion - totals.looseMinusMotion) < 1e-9);
      for (const x of rows) {
        assert.ok(Math.abs(x.loose - x.plankton - x.detritus) < 1e-9);
        if (mode === 'ordinary') continue;
        assert.ok(x.changed > 0);
        assert.equal(x.pair.through, r.until);
        assert.equal(x.pair.unmatched, 0);
        assert.equal(x.pair.matched, x.draws);
      }
    }
  }
  await assert.rejects(replayTraceCohort({source, ids, ticks:1, expect}), /Untreated/);
});

test('adaptation controls isolate each sensory input in identical original and perturbed waters', async t => {
  const w = await fixture(t,134);
  const dir = await mkdtemp(join(tmpdir(),'trace-branches-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const source=join(dir,'start.ngz');
  w.fluid.foodTrace.fill(.05);
  await writeFile(source,new Uint8Array(await new Response(saveStream(w)).arrayBuffer()));
  const opts={source,eligible:true,adaptation:true,ticks:3};
  const r=await replayTraceCohort(opts);
  await assert.rejects(replayTraceCohort({...opts,placement:true}),/Choose one/);
  for (const f of Object.values(r.flows)) {
    assert.equal(f.ordinary.end,f.reference);
    for (const a of [f.levelOnly,f.changeOnly,f.neither]) {
      assert.ok(a.totals.changed>0);
      assert.deepEqual(a.rows.map(x=>x.id),r.eligible.map(x=>x.id));
      assert.ok(a.rows.some(x=>x.pair.matched>0));
    }
  }
});
