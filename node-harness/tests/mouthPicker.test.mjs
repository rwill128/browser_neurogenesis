import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { mouthPicker } from '../../sim-server/public/observatory/outletPicker.mjs';
import { saveTrial } from '../../sim-server/public/observatory/trialExport.mjs';
import { trialDialog } from '../../sim-server/public/observatory/trialView.mjs';

function animal(types = [N.PREDATOR, N.EATER, N.JET, N.EYE, N.EATER]) {
  const massPoints = types.map((nodeType, i) => ({ nodeType, radius: 1, pos: { x: 3 * i, y: i % 2 } }));
  const springs = massPoints.slice(1).map((p2, i) => ({ p1: massPoints[i], p2 }));
  return { id: 27, massPoints, springs, absoluteAgeTicks: 80 };
}

test('mouth choices use physical opening cells, including added mouths but never fangs or all mouths', () => {
  const body = animal();
  const picker = mouthPicker(body, undefined, [80, 80, 80, 80, 0]);
  assert.equal(picker.ready, false);
  assert.equal(picker.treatment, null);
  assert.throws(() => picker.options, /Choose a mouth/);
  assert.deepEqual([...picker.html.matchAll(/data-mouth="([^"]+)"/g)].map(m => m[1]), ['2', '5']);
  assert.match(picker.html, /data-mouth-point="5"/);
  assert.match(picker.html, /data-mouth-tag="2"/);
  assert.match(picker.html, /Mouth #2<span>At birth/);
  assert.match(picker.html, /Mouth #5<span>Grew later/);
  const selected = mouthPicker(body, 5, [80, 80, 80, 80, 8]);
  assert.deepEqual(selected.options, { mouth: 5 });
  body.massPoints.pop();
  assert.equal(selected.treatment[2], 'Mouth #5 blocked');
  assert.match(selected.treatment[1], /after birth/);
  assert.equal(mouthPicker(animal([N.PREDATOR])), undefined);
  const single = animal([N.PREDATOR, N.EATER]);
  assert.deepEqual(mouthPicker(single).options, { mouth: 2 });
  for (const ages of [undefined, [0], [80, null], [80, 100]])
    assert.doesNotMatch(mouthPicker(single, 2, ages).treatment[1], /birth/);
  for (const bad of [null, 0, 1, '2', 2.5, 3, 'all'])
    assert.equal(mouthPicker(single, bad).ready, false);
  single.massPoints[1].detached = true;
  assert.equal(mouthPicker(single), undefined);
});

function controls() {
  const mesh = {}, group = {}, label = {};
  return {
    querySelectorAll: () => [],
    querySelector: s => ({ strong: label, '.trial-outlet-mesh': mesh, '.trial-outlets': group })[s],
    click(dataset) { this.onclick({ target: { closest: () => ({ dataset }) } }); },
  };
}

test('the dialog keeps mouth and motor choices separate and rejects a replay of another cell', async t => {
  const body = animal(), id = body.id;
  const world = { tick: 97, living: new Map([[id, body]]),
    development: { trialOptions: ['mouth', 'motor'], ages: [80, 80, 80, 80, 5] } };
  const mouth = controls(), motor = controls(), mode = { value: 'mouth' };
  const run = {}, form = {}, text = {}, output = {}, download = { click() {} };
  const dialog = { addEventListener() {}, showModal() { this.open = true; } };
  const stage = { querySelector: s => ({
    '#trialMouthPicker': mouth, '#trialOutletPicker': motor, '#trialMode': mode, '#trialOutput': output,
    '#trialRun': run, '#trialTicks': { value: '120' }, '#trialExplain': text, form,
  })[s] ?? {} };
  const sent = [];
  const { document, Worker } = globalThis;
  t.after(() => {
    if (document) globalThis.document = document;
    else delete globalThis.document;
    if (Worker) globalThis.Worker = Worker;
    else delete globalThis.Worker;
  });
  globalThis.document = { getElementById: n => n === 'trialDialog' ? dialog : stage, styleSheets: [],
    querySelector() {}, baseURI: 'http://localhost/observatory/', createElement: () => download };
  globalThis.Worker = class {
    postMessage({ options }) {
      sent.push(options);
      this.onmessage({ data: { id: 1, value: { mouth: 2 } } });
    }
    terminate() {}
  };
  await trialDialog({ world, id, syncClock() {}, session: { async save() { return {}; } } });
  const submit = () => form.onsubmit({ preventDefault() {} });
  assert.match(stage.innerHTML, /Block one mouth/);
  assert.ok(motor.hidden && !mouth.hidden && run.disabled);
  for (const value of ['all', '05', '1', '3']) mouth.click({ mouth: value });
  await submit();
  assert.equal(sent.length, 0);
  mouth.click({ mouthTag: '2' });
  assert.match(text.textContent, /present at birth/);
  mouth.click({ mouthPoint: '5' });
  assert.match(text.textContent, /Mouth #5.*after birth/);
  await submit();
  assert.deepEqual(sent[0], { id, mode: 'mouth', mouth: 5, ticks: 120, start: 97, cue: undefined });
  assert.match(output.textContent, /did not match the chosen mouth/);
  mode.value = 'motor';
  mode.onchange();
  assert.ok(!motor.hidden && mouth.hidden);
  motor.click({ outlet: '3' });
  await submit();
  assert.deepEqual(sent[1], { id, mode: 'motor', outlet: 3, ticks: 120, start: 97, cue: undefined });
  t.mock.method(globalThis, 'setTimeout', fn => fn());
  saveTrial({ ...sent[0], seed: 4 }, {});
  assert.equal(download.download, 'neurogenesis-4-97-27-mouth-cell-5.html');
});
