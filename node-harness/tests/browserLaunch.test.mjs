import assert from 'node:assert/strict';
import test from 'node:test';
import { browserLaunch, parallelAvailable, writeBrowserLaunch } from '../../sim-server/public/observatory/browserLaunch.mjs';

test('a bare tab chooses adaptive rhythms and parallel WebGPU, including after a restart', () => {
  const initial = browserLaunch(new URLSearchParams());
  assert.deepEqual(initial, { controller: 'adaptive', gpu: true, parallel: true });
  const params = new URLSearchParams('seed=718&controller=neural&flow=cpu&compute=single');
  writeBrowserLaunch(params, initial);
  assert.equal(params.toString(), 'seed=718');
  assert.deepEqual(browserLaunch(params), initial);
});

test('explicit controller and worker choices survive relaunch independently', () => {
  const params = new URLSearchParams('size=12&compute=parallel');
  assert.equal(browserLaunch(params).parallel, true);
  for (const controller of ['neural', 'genetic', 'adaptive']) {
    for (const parallel of [false, true]) {
      const selected = { controller, gpu: true, parallel };
      writeBrowserLaunch(params, selected);
      assert.deepEqual(browserLaunch(params), selected);
      assert.equal(params.get('size'), '12');
      assert.equal(params.get('compute'), parallel ? null : 'single');
    }
  }
  writeBrowserLaunch(params, { controller: 'genetic', gpu: false, parallel: false });
  assert.equal(params.get('flow'), 'cpu');
  assert.equal(params.has('compute'), false);
  assert.equal(browserLaunch(params).gpu, false);
  assert.equal(browserLaunch(params).controller, 'genetic');
  assert.equal(browserLaunch(new URLSearchParams('controller=toString')).controller, 'adaptive');
});

test('the standalone bundle and browsers without worker support keep their original solver', () => {
  const host = { crossOriginIsolated: true, navigator: { gpu: {} }, Worker: class {}, SharedArrayBuffer };
  assert.equal(parallelAvailable(null, host), true);
  assert.equal(parallelAvailable('offline worker source', host), false);
  for (const key of Object.keys(host)) assert.equal(parallelAvailable(null, { ...host, [key]: undefined }), false);
  assert.equal(parallelAvailable(null, { ...host, navigator: {} }), false);
});

test('half-size creatures use a numeric launch option independent of habitat, seed and world size', () => {
  const params = new URLSearchParams('habitat=tidelands&size=4&seed=1321&bodyScale=0.5');
  const selected = browserLaunch(params);
  assert.deepEqual(selected, { controller:'adaptive', gpu:true, parallel:true, bodyScale:.5 });
  params.delete('bodyScale');
  writeBrowserLaunch(params, selected);
  assert.equal(params.get('bodyScale'), '0.5');
  assert.deepEqual(browserLaunch(params), selected);
  writeBrowserLaunch(params, { ...selected, bodyScale:1 });
  assert.equal(params.toString(), 'habitat=tidelands&size=4&seed=1321');
  for (const value of ['1', '0', '0.25', '-0.5', 'half', '0.5px']) {
    params.set('bodyScale', value);
    assert.equal(Object.hasOwn(browserLaunch(params), 'bodyScale'), false);
  }
});
