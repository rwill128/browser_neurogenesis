import test from 'node:test';
import assert from 'node:assert/strict';
import { CellDispatch, readOpening, readLight } from '../../sim-server/public/observatory/cellDispatch.mjs';
import { MeshBatch } from '../../sim-server/public/observatory/meshSampling.mjs';

const shared = (n = 4) => new Float32Array(new SharedArrayBuffer(n * 4));

test('mesh bindings detect in-place changes to physics and metabolic settings', () => {
  const mesh = new MeshBatch();
  const settings = { MAX_JET_OUTPUT_MAGNITUDE:2, globalLightMultiplier:.4 };
  function frame(own = true) {
    mesh.begin([],settings,true,own);
    mesh.count = 1;
    return mesh.job({}).parametersForStep;
  }
  const first = frame();
  assert.equal(frame(),first);
  settings.globalLightMultiplier = .8;
  const second = frame();
  assert.equal(first.globalLightMultiplier,.4);
  assert.equal(second.globalLightMultiplier,.8);
  assert.equal(frame(),second);
  settings.MAX_JET_OUTPUT_MAGNITUDE = 3;
  assert.equal(frame().MAX_JET_OUTPUT_MAGNITUDE,3);
  assert.equal(second.MAX_JET_OUTPUT_MAGNITUDE,2);
  assert.equal(frame(false).globalLightMultiplier,undefined);
  assert.equal(frame().globalLightMultiplier,.8);
});

test('retained lanes alternate water banks without carrying over a motion command', () => {
  const dispatch = new CellDispatch(), field = {};
  const stats = { openingBindings:0, boundOpenings:0 };
  const water = [0,1].map(() => ({ Vx:shared(), Vy:shared() }));
  const buffers = { values:shared(), meta:shared(), order:shared(), remaining:shared() };
  const mesh = { generation:2, data:shared(), status:shared(), offsets:shared(),
    parametersForStep:{ EVOLUTION_RULES:204 } };
  let step = 0, dt = 1/60;
  function open(bank, short, lane = 0) {
    dispatch.begin({ dt, cap:NaN }, bank);
    const next = { cells:true, lane, from:step, to:step+10, ...buffers, ...water[bank],
      mesh:{ ...mesh, step:++step } };
    const wire = structuredClone(dispatch.opening(next,stats));
    assert.equal(!wire.mesh, short);
    if (short) {
      assert.throws(() => readOpening({},wire), /Missing/);
      assert.throws(() => readOpening(field,{ ...wire, generation:0 }), /Missing/);
    }
    const job = readOpening(field,wire);
    assert.equal(job.motion, undefined);
    assert.equal(job.owners, undefined);
    assert.equal(job.mesh.step, step);
    assert.equal(job.mesh.generation, mesh.generation);
    assert.equal(job.from, step-1);
    assert.equal(job.to, step+9);
    assert.equal(job.settings.dt, dt);
    job.Vx[0] = step;
    assert.equal(water[bank].Vx[0], step);
    job.motion = true;
    job.owners = { seeds:[{}] };
    job.mesh.step = -1;
  }
  open(0,false);
  open(1,false);
  open(0,true);
  open(1,true);
  open(1,false,1);
  open(1,true,1);
  water[0].Vx = shared();
  open(0,false);
  open(1,true);
  dt *= 2;
  open(1,false);
  mesh.parametersForStep = { ...mesh.parametersForStep, MAX_JET_OUTPUT_MAGNITUDE:1 };
  open(1,false);
  for (const [object, key] of [[mesh,'data'], [mesh,'status'], [mesh,'offsets'],
    [buffers,'values'], [buffers,'meta'], [buffers,'order']]) {
    object[key] = shared(8);
    open(1,false);
  }
  mesh.generation++;
  open(1,false);
  open(1,true);
  assert.deepEqual(stats,{ openingBindings:13, boundOpenings:5 });
});

test('shared light always refreshes climate tick and collector count and rebinds a changed reef', () => {
  const dispatch = new CellDispatch(), field = {};
  const stats = { skyBindings:0, boundSkies:0 };
  const frame = { input:shared(), output:shared(), lightField:shared(), reef:{ heads:shared() } };
  function motion(tick, count, short) {
    const command = { lane:0, owners:{ light:{ ...frame, tick, count } } };
    dispatch.motion(command,stats);
    assert.equal(!command.owners.light,short);
    const job = structuredClone(command);
    if (short) assert.throws(() => readLight({},job), /Missing/);
    readLight(field,job);
    const { light } = job.owners;
    assert.equal(light.count,count);
    assert.equal(light.tick,tick);
    light.reef.heads[0] = tick;
    assert.equal(frame.reef.heads[0],tick);
  }
  motion(10,1,false);
  motion(12,0,true);
  frame.reef = { heads:shared() };
  motion(13,1,false);
  frame.lightField = shared(8);
  motion(14,1,false);
  frame.input = new Float32Array(3);
  motion(15,1,false);
  assert.deepEqual(stats,{ skyBindings:3, boundSkies:1 });
});
