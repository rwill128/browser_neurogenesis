// This function also runs verbatim in an isolated browser worker. Keep it
// self-contained so the offline edition can use the same bounded decoder.
async function inflate(blob, raw, signal) {
  signal?.throwIfAborted();
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'), { signal: signal ?? undefined });
  const out = new Uint8Array(raw);
  let used = 0;
  for await (const part of stream) {
    if (used + part.length > raw) throw new Error('Recording block exceeds its declared size.');
    out.set(part, used);
    used += part.length;
  }
  if (used !== raw) throw new Error('Incomplete recording block.');
  signal?.throwIfAborted();
  return out.buffer;
}

// Never put any part of a file into the program text. Send just the slice
// and its validated length, and transfer ownership of the expanded buffer.
function decoder() {
  const source = `onmessage = async ({data: {blob, raw}}) => {
    try {
      const bytes = await (${inflate})(blob, raw);
      postMessage(bytes, [bytes]);
    } catch (error) {
      postMessage({error: error.message});
    }
  };`;
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  try {
    return new Worker(url, { name: 'Neurogenesis recording' });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// A large frame can spend hundreds of milliseconds inflating two independent
// planes. Run them concurrently, never queue a stale seek behind a new one,
// and leave no worker (or decompressed frame) behind after reading.
export async function expand(file, { offset, length, raw }, signal) {
  signal?.throwIfAborted();
  const blob = file.slice(offset, offset + length);
  if (raw < 2 * 1024 ** 2 || typeof Worker !== 'function' || !(blob instanceof Blob))
    return inflate(blob, raw, signal);
  let worker, cancel, result;
  try {
    result = await new Promise((resolve, reject) => {
      worker = decoder();
      cancel = () => reject(signal.reason);
      signal?.addEventListener('abort', cancel, { once: true });
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = worker.onmessageerror = reject;
      worker.postMessage({ blob, raw });
    });
  } catch {
    // A browser can block blob workers at construction or during launch.
    signal?.throwIfAborted();
  } finally {
    worker?.terminate();
    if (cancel) signal?.removeEventListener('abort', cancel);
  }
  if (!result) return inflate(blob, raw, signal);
  if (result instanceof ArrayBuffer) return result;
  throw new Error(result.error);
}
