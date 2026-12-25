import assert from 'node:assert/strict';
import test from 'node:test';
import { browserLaunch, parallelAvailable, writeBrowserLaunch } from '../../sim-server/public/observatory/browserLaunch.mjs';

const defaults = { dyes:false, fieldOrgans:false, planKinds:['segmented', 'radial', 'bilateral'] };

test('a bare tab chooses genetic rhythms, no eyes and parallel WebGPU, including after a restart', () => {
  const initial = browserLaunch(new URLSearchParams());
  assert.deepEqual(initial, { controller: 'genetic', ...defaults, spawnEyes: false, gpu: true, parallel: true });
  const params = new URLSearchParams('seed=718&controller=neural&flow=cpu&compute=single&eyes=1&dyes=1&fieldOrgans=1');
  writeBrowserLaunch(params, initial);
  assert.equal(params.toString(), 'seed=718');
  assert.deepEqual(browserLaunch(params), initial);
});

test('explicit controller and worker choices survive relaunch independently', () => {
  const params = new URLSearchParams('size=12&compute=parallel');
  assert.equal(browserLaunch(params).parallel, true);
  for (const controller of ['neural', 'genetic', 'adaptive']) {
    for (const parallel of [false, true]) {
      const selected = { controller, ...defaults, spawnEyes: false, gpu: true, parallel };
      writeBrowserLaunch(params, selected);
      assert.deepEqual(browserLaunch(params), selected);
      assert.equal(params.get('size'), '12');
      assert.equal(params.get('controller'), controller === 'genetic' ? null : controller);
      assert.equal(params.get('compute'), parallel ? null : 'single');
    }
  }
  writeBrowserLaunch(params, { controller: 'genetic', gpu: false, parallel: false });
  assert.equal(params.get('flow'), 'cpu');
  assert.equal(params.has('compute'), false);
  assert.equal(browserLaunch(params).gpu, false);
  assert.equal(browserLaunch(params).controller, 'genetic');
  assert.equal(browserLaunch(new URLSearchParams('controller=toString')).controller, 'genetic');
});

test('eye cells require an explicit launch choice that survives a new seed and can be cleared', () => {
  for (const controller of ['adaptive', 'genetic', 'neural']) {
    const params = new URLSearchParams('size=4&habitat=tidelands&seed=6101&bodyScale=0.5');
    const selected = { ...browserLaunch(params), controller, spawnEyes:true };
    writeBrowserLaunch(params, selected);
    assert.equal(params.get('eyes'), '1');
    params.set('seed', '221');
    assert.deepEqual(browserLaunch(params), selected);
    writeBrowserLaunch(params, { ...selected, spawnEyes:false });
    assert.equal(params.has('eyes'), false);
    assert.equal(params.get('seed'), '221');
    assert.deepEqual(browserLaunch(params), { ...selected, spawnEyes:false });
  }
  for (const value of ['', '0', '-1', '1.1', 'false', 'yes']) {
    assert.equal(browserLaunch(new URLSearchParams({eyes:value})).spawnEyes, false);
  }
});

test('attractors and repulsors are opt-in, independently of eyes, dyes and the selected body plans', () => {
  for (const dyes of [false,true]) for (const spawnEyes of [false,true]) {
    const params = new URLSearchParams('habitat=tidelands&seed=718&plans=radial&floor=0');
    const selected = { ...browserLaunch(params), dyes, spawnEyes, fieldOrgans:true };
    writeBrowserLaunch(params, selected);
    assert.equal(params.get('fieldOrgans'), '1');
    params.set('seed','719');
    assert.deepEqual(browserLaunch(params), selected);
    writeBrowserLaunch(params, {...selected,fieldOrgans:false});
    assert.equal(params.has('fieldOrgans'), false);
    assert.equal(params.get('seed'), '719');
    assert.deepEqual(browserLaunch(params), {...selected,fieldOrgans:false});
  }
  for (const value of ['', '0', '-1', '1.1', 'false', 'yes']) {
    assert.equal(browserLaunch(new URLSearchParams({fieldOrgans:value})).fieldOrgans,false);
  }
  const fallback = browserLaunch(new URLSearchParams('fieldOrgans=1&plans=invalid'));
  assert.equal(fallback.fieldOrgans,true);
  assert.deepEqual(fallback.planKinds,defaults.planKinds);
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
  assert.deepEqual(selected, { controller:'genetic', ...defaults, spawnEyes:false, gpu:true, parallel:true, bodyScale:.5 });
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
