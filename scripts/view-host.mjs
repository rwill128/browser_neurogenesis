import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { basename } from 'node:path';
import { inspectView, packView } from '../sim-server/public/observatory/viewPacket.mjs';

// Only the runner calls service(), at a completed tick, outside checkpoint
// writes. No attached viewer means no packing, cloning or display work.
export async function startViewer({ paused = false } = {}) {
  const worker = new Worker(new URL('./view-http.mjs', import.meta.url));
  const [{ url }] = await once(worker, 'message');
  const queue = [];
  let spare,
    revision = 0;
  const baseFor = (tick) => [tick, revision].join('/');
  worker.on('message', (msg) => {
    if (msg.recycle) spare = msg.recycle;
    else queue.push(msg);
  });
  worker.on('error', (e) => console.error('Viewer stopped.', e.message));
  return {
    url,
    get paused() {
      return paused;
    },
    changed() {
      revision++;
    },
    close: () => worker.terminate(),
    async service(w, { apply, advance, save }) {
      // One step per boundary preserves the runner's scheduled command order.
      const count = queue.length;
      for (let i = 0; i < count; i++) {
        const { id, command: c } = queue.shift();
        const frame = c.op === 'frame';
        const guarded = c.op === 'stepIfUnchanged';
        const respond = (result, status = 200, buffers) =>
          worker.postMessage({ id, result, status, buffers, frame }, buffers ?? []);
        try {
          if (frame) {
            const selected = c.selected ?? null;
            if (selected !== null && (!Number.isSafeInteger(selected) || selected < 0))
              throw new Error('Invalid selection');
            const base = baseFor(w.tick);
            const version = [base, selected, paused].join('/');
            if (c.version === version) {
              respond(null, 204);
              continue;
            }
            // Only an explicit acknowledgement of the displayed state permits
            // a detail-only reply. A brush or step changes the base for everyone.
            if (c.base === base) {
              const detail = selected === null ? null :
                w.inspectView ? await w.inspectView(selected) : inspectView(w, selected);
              respond({ version, base, paused, detail });
              continue;
            }
            const { buffers, ...packet } = w.snapshot
              ? await w.snapshot(selected)
              : packView(w, selected, spare).packet;
            spare = undefined;
            // Each capability serves one world. Its region labels never change.
            // Older clients and reconnects omit the base and get all three planes.
            const omitLabels = typeof c.base === 'string';
            respond({ version, base, paused, packet, omitLabels }, 200, buffers);
            continue;
          }
          let file;
          if (c.op === 'clock' && typeof c.paused === 'boolean') paused = c.paused;
          else if (c.op === 'step' || guarded) {
            // Check at the mutation boundary. Another viewer, scheduled
            // intervention or tick may have overtaken the recorder.
            if (guarded && (!paused || c.base !== baseFor(w.tick))) {
              respond({ error: 'Runner changed before capture.' }, 409);
              continue;
            }
            paused = true;
            await advance();
            respond({ tick: w.tick, paused, base: guarded ? baseFor(w.tick) : undefined });
            return;
          } else if (c.op === 'save') file = basename(await save());
          else if (['stir', 'shade', 'feed', 'set'].includes(c.op) && !Object.hasOwn(c, 'at')) {
            await apply(c);
            revision++;
          } else throw new Error('Invalid viewer command');
          respond({ tick: w.tick, paused, file });
        } catch (e) {
          // A failed manual save leaves the world intact. Keep the runner
          // available so the operator can free space and retry.
          if (c.op === 'save') {
            paused = true;
            console.error('Manual checkpoint failed. Paused for retry.', e.message);
            respond({ error: 'Checkpoint failed. Runner paused. Check the terminal and retry.' }, 500);
            continue;
          }
          respond({ error: e.message }, 400);
          if (c.op === 'step' || guarded) throw e;
        }
      }
    },
  };
}
