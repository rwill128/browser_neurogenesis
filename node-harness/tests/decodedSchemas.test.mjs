import test from 'node:test';
import assert from 'node:assert/strict';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { encodeGamete, decodeGamete } from '../../sim-server/public/observatory/specimens.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const frame = (data) => encodeGamete({ record: { id: 0 }, genome: { blueprintPoints: [] }, data });

test('only a complete ordered header matches, including offsets, empty keys and the final byte', () => {
  for (let i = 0; i < 8; i++) {
    const a = '☀'.repeat(i) + 'firstA',
      b = '☀'.repeat(i) + 'firstB';
    const bytes = frame([
      { '': 1, [a]: 2 },
      { [b]: 3, '': 4 },
    ]);
    const slab = Buffer.alloc(bytes.length + 9);
    slab.set(bytes, 7);
    const sub = slab.subarray(7, -2);
    assert.deepEqual(encodeGamete(decodeGamete(sub)), bytes);
    sub[sub.indexOf(a) + Buffer.byteLength(a) - 1] = 66;
    assert.deepEqual(Object.keys(decodeGamete(sub).data[0]), ['', b]);
    assert.deepEqual(encodeGamete(decodeGamete(bytes)), bytes);
    assert.throws(() => decodeGamete(sub.subarray(0, sub.indexOf(b) + Buffer.byteLength(b) - 1)), /Invalid/);
  }
});

test('a cached key list cannot bypass duplicate, reserved or newly shadowed member checks', (t) => {
  const bytes = Buffer.from(frame({ stageNumber: 1, stageMember: 2 }));
  decodeGamete(bytes);
  const i = bytes.indexOf('stageMember');
  assert.ok(i > 0);
  for (const replacement of ['stageNumber', 'constructor', 'stageMemb\0r']) {
    const altered = Buffer.from(bytes);
    altered.write(replacement, i);
    assert.throws(() => decodeGamete(altered), /Invalid/);
  }
  const body = Object.assign(Object.create(SoftBody.prototype), { futureMember: 1 });
  const custom = frame(body);
  decodeGamete(custom);
  t.after(() => {
    delete SoftBody.prototype.futureMember;
  });
  SoftBody.prototype.futureMember = () => {};
  assert.throws(() => decodeGamete(custom), /Invalid/);
});

test('cache eviction cannot reorder schemas or move aliases across frames', () => {
  const pin = { x: 0, y: -0, angle: Math.PI };
  const small = frame([pin, pin, { y: 2, angle: 1, x: -3 }]);
  const first = decodeGamete(small);
  const many = frame(Array.from({ length: 600 }, (_, i) => ({ [i + 'x'.repeat(1024)]: i })));
  assert.deepEqual(encodeGamete(decodeGamete(many)), many);
  const next = decodeGamete(small);
  assert.equal(next.data[0], next.data[1]);
  assert.notEqual(next.data[0], first.data[0]);
  assert.deepEqual(encodeGamete(next), small);
});

test('validation still reaches escaped keys and labels nested in checkpoint JSON arrays', async (t) => {
  const world = await createBasin({ scale: 1, seed: 751, rules: 27, gpu: false });
  t.after(() => world.dispose());
  const data = Buffer.from(await new Response(checkpointFrames(world)).arrayBuffer());
  const end = 4 + data.readUInt32LE();
  const raw = data.subarray(4, end).toString();
  async function load(extra) {
    const header = Buffer.from('{"nested":[[{"label":' + extra + '}]],' + raw.slice(1));
    const length = Buffer.alloc(4);
    length.writeUInt32LE(header.length);
    return loadFrames(new Blob([length, header, data.subarray(end)]).stream(), undefined, { gpu: false });
  }
  const normal = await load('["☀", 0, true, null, {"sensor": 2}]');
  normal.dispose();
  for (const extra of [
    '{"__proto__":0}',
    '{"constr\\u0075ctor":0}',
    '{"prototype":0}',
    '"\\u003c"',
    '"\\u0022"',
  ])
    await assert.rejects(load(extra), /Invalid/);
});
