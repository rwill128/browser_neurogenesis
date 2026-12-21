import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { openReviewWriter, reviewDescription } from '../../scripts/review-writer.mjs';
import { startViewer } from '../../scripts/view-host.mjs';
import { stopBiteFlow } from '../../sim-server/public/observatory/biteFlow.mjs';
import { loadStream, saveStream } from '../../sim-server/public/observatory/checkpoints.mjs';
import { openRecording, watchToken } from '../../sim-server/public/observatory/remote-session.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';
import { applyViewDetail, inspectView, packView, unpackDisplay, validBiteFlow } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

async function basin(t, rules = 104) {
  const w = await createBasin({ rules, scale: 1, seed: 1321, habitat: 'basin', gpu: false });
  t.after(() => w.dispose());
  return w;
}

async function movie(t) {
  const dir = await mkdtemp(join(tmpdir(), 'ng-bite-flow-'));
  const path = join(dir, 'strike.ngv');
  const writer = await openReviewWriter(path);
  t.after(async () => { await writer.abort(); await rm(dir, { recursive: true, force: true }); });
  return {
    capture: writer.capture,
    async open() {
      await writer.finish();
      return openReview(new Blob([await readFile(path)]));
    },
  };
}

test('recording starts at the first boundary and carries actual blocked and paid strikes across skipped displays', async t => {
  const w = await basin(t), recorder = await movie(t);
  assert.equal(w.state.spatialGrid.observeBiteFlow, undefined);
  await recorder.capture(w);
  assert.equal(typeof w.state.spatialGrid.observeBiteFlow, 'function');
  for (let i = 0; i < 72; i++) w.step();
  const { packet, transfer } = packView(w, 39);
  const live = unpackDisplay(structuredClone(packet, { transfer }));
  const report = live.biteFlow;
  assert.equal(report.since, 12);
  const contact = report.rows.find(r => r.contact?.pose)?.contact;
  assert.ok(contact && Math.abs(contact.pose.signed) === contact.lateral);
  const pair = report.rows.find(r => r.a === 39 && r.b === 40);
  assert.ok(pair.gain > 0 && pair.blocked > 0 && pair.hits > pair.blocked);
  assert.equal(pair.gain, live.exchanges.pair.received);
  assert.equal(live.living.get(39).massPoints[pair.fang].nodeType, 0);
  applyViewDetail(live, inspectView(w, 40));
  assert.equal(live.biteFlow, report);
  await recorder.capture(w);
  const file = await recorder.open();
  for (const i of [1, 0, 1]) {
    const { view, detail } = await file.frame(i);
    assert.deepEqual(view.biteFlow, i ? report : null);
    assert.ok(view.population.every(b => b.shape === null));
    applyViewDetail(view, await detail(39));
    assert.deepEqual(view.biteFlow, i ? report : null);
  }
  const old = await basin(t, 103);
  const legacy = packView(old).packet;
  assert.equal(old.state.spatialGrid.observeBiteFlow, undefined);
  assert.ok(!Object.hasOwn(legacy, 'biteFlow'));
  assert.equal(unpackDisplay(legacy, live).biteFlow, null);
});

test('a single checkpoint conversion has no live strike history and opens no observer', async t => {
  const w = await basin(t);
  packView(w);
  w.step();
  const file = await new Response(saveStream(w)).blob();
  await loadStream(file.stream(), undefined, { gpu: false, captureReview(snapshot) {
    assert.equal(snapshot.step, undefined);
    assert.ok(!Object.hasOwn(packView(snapshot).packet, 'biteFlow'));
    assert.equal(snapshot.state.spatialGrid.observeBiteFlow, undefined);
  } });
});

test('linked snapshots relay the whole report and a later empty window clears reused views', { timeout: 15000 }, async t => {
  const w = await basin(t), host = await startViewer({ paused: true });
  const url = new URL(host.url), send = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (path, opts) =>
    send(url.origin + path, { ...opts, headers: { ...opts.headers, origin: url.origin } }));
  let running = true;
  const service = (async () => {
    while (running) {
      await host.service(w, { advance() {
        w.step();
        if (w.tick !== 1) return;
        const a = w.population.find(b => b.massPoints.some(p => p.nodeType === 0));
        const b = w.population.find(b => b !== a);
        const fang = a.massPoints.find(p => p.nodeType === 0);
        for (const paid of [1.25, 0]) w.state.spatialGrid.observeBiteFlow(a, b, fang, b.massPoints[0], paid);
      } });
      await delay(1);
    }
  })();
  t.after(async () => { running = false; await service; await host.close(); });
  assert.equal(w.state.spatialGrid.observeBiteFlow, undefined);
  const player = await openRecording(watchToken(url));
  assert.equal(player.view.biteFlow, null);
  await player.advanceTo(1);
  assert.deepEqual(player.view.biteFlow, packView(w).packet.biteFlow);
  assert.ok(player.view.biteFlow.rows.some(r => r.gain >= 1.25 && r.paid === 0 && r.blocked > 0));
  stopBiteFlow(w);
  await player.advanceTo(2);
  assert.equal(player.view.biteFlow, null);
});

test('recording rejects impossible balances, repeated pairs and stale or missing endpoint identities', async t => {
  const w = await basin(t), recorder = await movie(t);
  const row = { a: 0, b: 1, gain: 2, blocked: 1, hits: 2, last: 1, paid: 0, fang: -1, target: 0 };
  const flow = { since: 0, rows: [row] };
  const valid = (value, rules = 104, tick = 1) => validBiteFlow(value, { rules, tick });
  assert.ok(valid(flow));
  assert.ok(!valid(flow, 103));
  assert.ok(!valid(flow, 104, 61));
  for (const malformed of [null, {}, { ...flow, rows: [] }, { ...flow, rows: [row, row] }])
    assert.ok(!valid(malformed));
  for (const change of [{ b: 0 }, { paid: -1 }, { paid: 1 }, { last: 0 }, { last: 2 }, { gain: Infinity },
    { hits: 1 }, { blocked: 0 }, { blocked: 2 }, { fang: -2 }, { target: .5 }])
    assert.ok(!valid({ ...flow, rows: [{ ...row, ...change }] }));
  // Exercise the actual compressed-file boundary, including a lost partner.
  const wrongRole = w.living.get(0).massPoints.findIndex(p => p.nodeType !== 0);
  assert.ok(wrongRole >= 0);
  for (const change of [{}, { blocked: 3 }, { target: 999 }, { b: 1e6 }, { b: 1e6, target: -1 },
    { a: 1e6, b: 2e6, target: -1 }, { fang: wrongRole }]) {
    w.step();
    const { packet } = packView(w, null, undefined, { exactGeometry: true });
    packet.biteFlow = { since: 0, rows: [{ ...row, ...change }] };
    await recorder.capture({
      tick: w.tick, snapshot: () => packet,
      inspectGroup: (lo, hi) => w.population.slice(lo, hi).map(b => inspectView(w, b.id)),
    });
  }
  const file = await recorder.open();
  for (const i of [1, 2, 3, 5, 6]) await assert.rejects(file.frame(i), /Invalid/);
  assert.equal((await file.frame(4)).view.biteFlow.rows[0].target, -1);
  assert.deepEqual((await file.frame(0)).view.biteFlow, flow);
});

test('recordings may omit the coating marker but cannot attach stale or inconsistent readings', async t => {
  const w = await basin(t), recorder = await movie(t);
  const contact = { tick: 2, order: 0, before: .2, after: 0, hardness: .5, tipRatio: .5,
    normal: 1, lateral: 0, slide: 0, stationary: 0, paid: 1 };
  const row = { a: 0, b: 1, gain: 3, blocked: 0, hits: 2, last: 2, paid: 1, fang: -1, target: 0, contact };
  const marked = { ...row, coatedLast: true };
  const valid = value => validBiteFlow({ since: 0, rows: [value] }, { rules: 104, tick: 2 });
  assert.ok(valid(row));
  assert.ok(valid(marked));
  for (const coatedLast of [false, 1, null, undefined]) assert.ok(!valid({ ...row, coatedLast }));
  for (const bad of [undefined, { ...contact, tick: 1 }, { ...contact, paid: 2 }, { ...contact, before: 0 }])
    assert.ok(!valid({ ...marked, contact: bad }));
  w.step();
  for (const entry of [row, marked]) {
    w.step();
    const { packet } = packView(w, null, undefined, { exactGeometry: true });
    packet.biteFlow = { since: 0, rows: [entry] };
    await recorder.capture({
      tick: w.tick, snapshot: () => packet,
      inspectGroup: (lo, hi) => w.population.slice(lo, hi).map(b => inspectView(w, b.id)),
    });
  }
  const file = await recorder.open();
  for (const i of [0, 1, 0]) assert.deepEqual((await file.frame(i)).view.biteFlow.rows[0], i ? marked : row);
});

test('description limit omits entire optional fields, preferring the preexisting tissue receipt', () => {
  const base = { meta: { rules: 104 } };
  const biteFlow = { since: 0, rows: [{ a: 0 }] };
  const size = obj => Buffer.byteLength(JSON.stringify(obj));
  const packet = { ...base, biteFlow, tissueV2: 'AQAB' };
  let result = reviewDescription(packet, size({ ...base, biteFlow }));
  assert.deepEqual(JSON.parse(result.description), { ...base, tissueV2: 'AQAB' });
  assert.ok(result.biteFlowSkipped && !result.tissueSkipped);
  result = reviewDescription({ ...packet, tissueV2: 'A'.repeat(100) }, size({ ...base, biteFlow }));
  assert.deepEqual(JSON.parse(result.description), { ...base, biteFlow });
  assert.ok(!result.biteFlowSkipped && result.tissueSkipped);
  result = reviewDescription(packet, size(base));
  assert.deepEqual(JSON.parse(result.description), base);
  assert.ok(result.biteFlowSkipped && result.tissueSkipped);
  assert.throws(() => reviewDescription(packet, size(base) - 1), /size limit/);
});

test('sector footprints require a surviving local frame and round-trip through backward seeks', async t => {
  const w = await basin(t, 130), recorder = await movie(t);
  await recorder.capture(w);
  let row;
  for (let i = 0; i < 200 && !row; i++) {
    w.step();
    row = packView(w).packet.biteFlow?.rows.find(r => r.footprint);
  }
  assert.ok(row);
  await recorder.capture(w);
  const file = await recorder.open();
  for (const i of [1, 0, 1]) {
    const { view } = await file.frame(i);
    assert.ok(view.population.every(b => b.shape === null));
    if (i) {
      assert.deepEqual(view.biteFlow.rows.find(r => r.footprint), row);
      assert.ok(view.living.get(row.b).massPoints[row.target].ring);
    } else assert.equal(view.biteFlow, null);
  }
  const { packet } = packView(w);
  const meta = packet.meta, flow = packet.biteFlow;
  assert.ok(validBiteFlow(flow, meta));
  for (const footprint of [[], [0, 0], [0, 17], [-1, 2], [32, 1], [1.1, 2], [0, 1, 2], null])
    assert.ok(!validBiteFlow({ since: flow.since, rows: [{ ...row, footprint }] }, meta));
  assert.ok(!validBiteFlow(flow, { ...meta, rules:124 }));
  assert.ok(!validBiteFlow(flow, { ...meta, tick:row.last + 12 }));
  delete packet.rings;
  assert.throws(() => unpackDisplay(packet), /Missing coating frame/);
});
