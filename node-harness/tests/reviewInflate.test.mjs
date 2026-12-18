import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { expand } from '../../sim-server/public/observatory/reviewInflate.mjs';

function useWorker(t, worker) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'Worker', old);
    else delete globalThis.Worker;
  });
  globalThis.Worker = worker;
}

const source = new Uint8Array(2 * 1024 ** 2);
source[0] = 42;
source[source.length - 1] = 99;
const data = new Blob(['discard', gzipSync(source), 'ignore']);
const member = { offset: 7, length: data.size - 13, raw: source.length };

test('aborting a seek terminates its decoder and never requests a main-thread retry', async (t) => {
  let count = 0,
    terminated = 0;
  useWorker(
    t,
    class {
      postMessage({ blob, raw }) {
        assert.equal(blob.size, member.length);
        assert.equal(raw, member.raw);
        count++;
      }
      terminate() {
        terminated++;
      }
    },
  );
  const controller = new AbortController();
  const pending = expand(data, member, controller.signal);
  assert.equal(count, 1);
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(terminated, 1);
});

test('a browser that blocks workers can read the same bounded slice', async (t) => {
  let terminated = 0;
  useWorker(
    t,
    class {
      postMessage() {
        this.onerror(new Error('Worker blocked'));
      }
      terminate() {
        terminated++;
      }
    },
  );
  assert.deepEqual(new Uint8Array(await expand(data, member)), source);
  assert.equal(terminated, 1);
  await assert.rejects(expand(data, { ...member, raw: member.raw + 1 }));
  await assert.rejects(expand(data, { ...member, raw: member.raw - 1 }));
});

test('a decoder error rejects corrupt data without a second inflation', async (t) => {
  useWorker(
    t,
    class {
      postMessage() {
        this.onmessage({ data: { error: 'Corrupt block' } });
      }
      terminate() {}
    },
  );
  await assert.rejects(expand(data, member), /Corrupt block/);
});
