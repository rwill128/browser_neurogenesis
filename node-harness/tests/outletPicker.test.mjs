import test from 'node:test';
import assert from 'node:assert/strict';
import { outletPicker } from '../../sim-server/public/observatory/outletPicker.mjs';
import { markSupport, structuralView } from '../../sim-server/public/observatory/structuralView.mjs';

function animal() {
  const massPoints = Array.from({ length: 16 }, (_, i) => ({
    nodeType: i === 15 ? 7 : i === 2 ? 5 : 1, radius: 1, pos: { x: i * 2 - 3, y: i % 4 },
  }));
  const springs = massPoints.slice(1).map((p2, i) => ({ p1: massPoints[i], p2 }));
  return { id: 92, massPoints, springs, growthNodesAdded: 2 };
}

function controls() {
  const options = ['all', '3', '16'].map(outlet => ({
    dataset: { outlet }, setAttribute(k, v) { this[k] = v; },
  }));
  const summary = {}, diagram = {}, buttons = {};
  const root = { open: true, hidden: false, querySelectorAll: () => options,
    querySelector: s => ({ strong: summary, '.trial-outlet-mesh': diagram, '.trial-outlets': buttons })[s] };
  return { root, options, diagram, summary, click(dataset) { root.onclick({target:{closest:() => ({ dataset })}}); } };
}

test('motor buttons, opening positions and labels agree for sparse motor numbers and All', () => {
  const body = animal(), picker = outletPicker(body);
  assert.ok(picker.ready);
  assert.deepEqual(picker.options, {});
  assert.equal(picker.treatment, null);
  assert.match(picker.html, /data-outlet="all"\s+aria-pressed="true"/);
  assert.match(picker.html, /data-outlet-point="16".*class="on"/);
  assert.match(picker.html, /data-outlet-tag="16"/);
  assert.equal(picker.html.match(/data-outlet="/g).length, 3);
  assert.doesNotMatch(picker.html, /data-outlet-point="1"/);
  const { root, click, options, diagram, summary } = controls();
  let changes = 0;
  picker.bind(root, () => changes++);
  click({ outletPoint: '16' });
  assert.deepEqual(picker.options, { outlet: 16 });
  assert.equal(summary.textContent, 'Jet #16');
  assert.equal(options[2]['aria-pressed'], 'true');
  assert.match(diagram.innerHTML, /data-outlet-point="3".*class="off"/);
  assert.match(picker.treatment[1], /Jet #16/);
  assert.equal(picker.treatment[2], 'Jet #16 blocked');
  // Do not let a reused worker proxy relabel the opening tissue.
  body.massPoints[15].nodeType = 6;
  assert.equal(picker.treatment[2], 'Jet #16 blocked');
  click({ outletTag: '3' });
  assert.equal(picker.treatment[2], 'Swimmer #3 blocked');
  picker.lock(true);
  assert.ok(options.every(b => b.disabled));
  click({ outlet: 'all' });
  assert.deepEqual(picker.options, { outlet: 3 });
  picker.lock(false);
  click({ outlet: 'all' });
  assert.deepEqual(picker.options, {});
  assert.equal(changes, 3);
});

test('a stale preference never silently broadens the intervention or substitutes another motor', () => {
  assert.deepEqual(outletPicker(animal(), 16).options, { outlet: 16 });
  for (const invalid of [null, -1, 0, 1, '3', 3.5, 17, Infinity]) {
    const picker = outletPicker(animal(), invalid);
    assert.equal(picker.ready, false);
    assert.throws(() => picker.options, /Choose a motor/);
    assert.doesNotMatch(picker.html, /aria-pressed="true"/);
    const { root, click } = controls();
    picker.bind(root, () => {});
    click({ outlet: '03' });
    click({ outletPoint: '10' });
    assert.equal(picker.ready, false);
    click({ outlet: '3' });
    assert.deepEqual(picker.options, { outlet: 3 });
  }
  for (const change of [b => b.massPoints.forEach(p => { p.nodeType = 1; }),
    b => { b.massPoints[2].detached = true; }, b => { b.springs[2].p1 = {}; },
    b => { b.massPoints[3].pos.x = NaN; }, b => { b.massPoints[3].radius = '<svg>'; }]) {
    const b = animal();
    change(b);
    assert.equal(outletPicker(b), undefined);
  }
});

test('Two futures checks the layout after pausing, isolates the chosen motor, and retains cue trials', async t => {
  const { trialDialog } = await import('../../sim-server/public/observatory/trialView.mjs');
  const body = animal(), id = body.id;
  const world = { tick: 40, rules: 143, living: new Map([[id, body]]), selectedId: id,
    development: { added: 2, trialOptions: ['learning', 'motor'], responses: { cues: ['trace'], retained: 1 } } };
  const key = structuralView(body, world.rules, world.development).html.match(/data-support-key="([^"]+)"/)[1];
  const preferredMark = markSupport(world, body, { dataset: { tested: '15', supportKey: key } });
  const { root, click } = controls();
  const mode = { value: 'learning', querySelector: () => ({}) }, run = {}, form = {}, text = {};
  const dialog = { addEventListener() {}, showModal() { this.open = true; } };
  const stage = { querySelector: s => ({
    '#trialOutletPicker': root, '#trialRun': run, '#trialTicks': { value: '120' },
    '#trialMode': mode, '#trialExplain': text, form,
  })[s] ?? {} };
  const doc = globalThis.document, worker = globalThis.Worker;
  t.after(() => {
    if (doc) globalThis.document = doc;
    else delete globalThis.document;
    if (worker) globalThis.Worker = worker;
    else delete globalThis.Worker;
  });
  globalThis.document = { getElementById: n => n === 'trialDialog' ? dialog : stage,
    querySelector() {}, baseURI: 'http://localhost/observatory/' };
  const sent = [];
  globalThis.Worker = class {
    postMessage({ options }) { sent.push(options); throw new Error('Stopped after dispatch'); }
    terminate() {}
  };
  const open = extra => trialDialog({ world, id, session: { async save() { return {}; } },
    syncClock() {}, preferredCue: 'trace', ...extra });
  const submit = () => form.onsubmit({ preventDefault() {} });
  await open({ preferredOutlet: 16, preferredMark });
  assert.equal(mode.value, 'motor');
  assert.match(text.textContent, /Jet #16/);
  await submit();
  assert.deepEqual(sent[0], { id, mode: 'motor', outlet: 16, ticks: 120, start: 40, cue: undefined });
  click({ outlet: 'all' });
  await submit();
  assert.equal(sent[1].mode, 'motor');
  assert.ok(!('outlet' in sent[1]));
  const branch = markSupport(world, body, { dataset: { tested: '12', supportKey: key } });
  assert.ok(branch.lost.has(15));
  await open({ preferredOutlet: 16, preferredMark: branch });
  assert.equal(run.disabled, false);
  assert.match(text.textContent, /Jet #16/);
  await open({ preferredOutlet: 3, preferredMark: branch });
  assert.equal(run.disabled, true, 'a retained motor is outside the requested branch');
  await open({ preferredOutlet: 16, preferredMark, syncClock() { body.growthNodesAdded++; } });
  assert.equal(run.disabled, true);
  await submit();
  assert.equal(sent.length, 2);
  click({ outlet: '3' });
  await submit();
  assert.equal(sent.at(-1).outlet, 3);
  await open({});
  assert.equal(mode.value, 'receipt-trace');
  assert.equal(root.hidden, true);
  await submit();
  assert.equal(sent.at(-1).cue, 'trace');
  assert.ok(!('outlet' in sent.at(-1)));
});
