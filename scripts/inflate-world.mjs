// Run strict gzip validation off the world thread. At most four posted
// blocks can await consumption. Every transfer detaches the sender's bytes.
import { createReadStream } from 'node:fs';
import { on } from 'node:events';
import { Readable } from 'node:stream';
import { parentPort, workerData } from 'node:worker_threads';

const source = createReadStream(workerData);
const raw = Readable.toWeb(source, { strategy: { highWaterMark: 2 } });
const credits = on(parentPort, 'message');
let window = 4;
async function post(block) {
  if (window > 0) window--;
  else await credits.next();
  parentPort.postMessage({ block, bytesRead: source.bytesRead }, [block.buffer]);
}

let block = new Uint8Array(256 * 1024);
let used = 0;
try {
  for await (const data of raw.pipeThrough(new DecompressionStream('gzip'))) {
    let offset = 0;
    while (offset < data.length) {
      const count = Math.min(block.length - used, data.length - offset);
      block.set(data.subarray(offset, offset + count), used);
      offset += count;
      used += count;
      if (used === block.length) {
        await post(block);
        block = new Uint8Array(256 * 1024);
        used = 0;
      }
    }
  }
  if (used) await post(block.subarray(0, used));
  parentPort.postMessage({ bytesRead: source.bytesRead });
} finally {
  await credits.return();
}
