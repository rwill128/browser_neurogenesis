import assert from 'node:assert/strict';
import test from 'node:test';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { packView, unpackView } from '../../sim-server/public/observatory/viewPacket.mjs';
import { identity } from '../../sim-server/public/observatory/reviewFile.mjs';
import { parseOptions } from '../../scripts/run-world.mjs';

const settings = { seed:1321, scale:1, habitat:'tidelands', controller:'adaptive', gpu:false, rules:220 };

test('saves and reused views retain the eye setting, including pre-switch worlds', async t => {
  let view;
  for (const options of [{spawnEyes:true}, {}, {rules:219}]) {
    const expected = options.spawnEyes === true || options.rules === 219;
    const world = await createBasin({...settings,...options});
    t.after(()=>world.dispose());
    assert.equal(world.spawnEyes,expected);
    world.step();
    const copy = await loadFrames(checkpointFrames(world),undefined,{gpu:false});
    t.after(()=>copy.dispose());
    assert.equal(copy.spawnEyes,expected);
    assert.equal(copy.fluid.config.SPAWN_EYES,expected);
    copy.step();
    assert.equal(copy.tick,2);
    const {packet} = packView(copy);
    const {meta} = packet;
    assert.equal(meta.spawnEyes,options.rules === 219 ? undefined : expected);
    view = unpackView(packet,view);
    assert.equal(view.spawnEyes,expected);
    if (options.rules !== 219) {
      assert.notDeepEqual(identity(meta,copy.fluid),identity({...meta,spawnEyes:!expected},copy.fluid));
      assert.throws(()=>unpackView({...packet,meta:{...meta,spawnEyes:undefined}}),/eye setting/);
    }
    assert.throws(()=>unpackView({...packet,meta:{...meta,spawnEyes:options.rules === 219 ? false : 1}}),/eye setting/);
  }
});

test('only new worlds can change their tissue pool', async () => {
  for (const spawnEyes of [0,1,null,'false'])
    await assert.rejects(createBasin({...settings,spawnEyes}),/eye setting/);
  await assert.rejects(createBasin({...settings,rules:219,spawnEyes:false}),/eye setting/);
  const args = ['--out','unused','--ticks','1'];
  assert.equal(parseOptions([...args,'--eyes']).spawnEyes,true);
  assert.throws(()=>parseOptions([...args,'--eyes','--resume','old.ngz']),/resume/);
});
