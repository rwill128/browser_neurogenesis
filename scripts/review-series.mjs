import { join } from 'node:path';
import { publishSeries } from './publish-series.mjs';
import { openReviewWriter } from './review-writer.mjs';

// Rotation keeps the on-disk working set finite for --forever. Each file
// is independently seekable. A partial file never displaces a good one.
export function reviewSeries({ directory, reviewSamples = 24, reviewKeep = 3 }, emit) {
  const publish = publishSeries(reviewKeep);
  let writer,
    first,
    count,
    previous,
    failed = false;

  async function finish() {
    if (!writer) return;
    const result = await writer.finish();
    writer = null;
    await emit({ event: 'recording', tick: previous, first, ...result });
  }
  async function abort() {
    await writer?.abort();
    writer = null;
  }
  async function sample(world) {
    if (previous === world.tick) return;
    if (!writer) {
      first = world.tick;
      count = 0;
      const file = join(directory, 'recording-' + String(first).padStart(12, '0') + '.ngv');
      writer = await openReviewWriter(file, publish);
    }
    const start = performance.now();
    const result = await writer.capture(world);
    previous = result.tick;
    await emit({ event: 'observation', ...result, captureMs: performance.now() - start });
    if (++count >= reviewSamples) await finish();
  }
  // A failed recording must not take the actual simulation or its
  // checkpoint schedule down with it. Report once and leave it disabled.
  async function record(world, final = false, resourceStop = false) {
    if (failed) return;
    try {
      if (!resourceStop) await sample(world);
      if (final) await finish();
    } catch (error) {
      failed = true;
      let message = error.message;
      try {
        await abort();
      } catch (cleanup) {
        message += ' ' + cleanup.message;
      }
      await emit({ event: 'recording-error', tick: world.tick, message });
    }
  }
  return { record, abort };
}
