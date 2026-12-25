import { Worker } from 'node:worker_threads';
import { once } from 'node:events';
import { basename } from 'node:path';
import { terrainEpoch } from '../sim-server/public/observatory/terrainEpoch.mjs';
import { inspectView, packView } from '../sim-server/public/observatory/viewPacket.mjs';

// Only the runner calls service(), at a completed tick, outside checkpoint
// writes. No attached viewer means no packing, cloning or display work.
export async function startViewer({ paused = false } = {}) {
  const worker = new Worker(new URL('./view-http.mjs', import.meta.url));
  const [{ url }] = await once(worker, 'message');
  const queue = [];
  let spare,
    // Shared revision for optional observers. Neither changes the base
    // acknowledged by a recorder advancing the underlying simulation.
    ancestryRevision = 0,
    revision = 0;
  // Keep the observer out of the simulation mutation guard so a second
  // viewer cannot interrupt a recording by pinning.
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
    async service(w, { apply, advance, save, observerChanged }) {
      // One step per boundary preserves the runner's scheduled command order.
      const count = queue.length;
      for (let i = 0; i < count; i++) {
        const { id, command: c } = queue.shift();
        const frame = c.op === 'frame';
        const guarded = c.op === 'stepIfUnchanged';
        const respond = (result, status = 200, buffers) =>
          worker.postMessage({ id, result, status, buffers, frame }, buffers ?? []);
        try {
          const supportsAncestry = typeof w.pinAncestry === 'function' && typeof w.clearAncestry === 'function';
          const supportsPassages = typeof w.startPassages === 'function';
          if (frame) {
            const selected = c.selected ?? null;
            if (selected !== null && (!Number.isSafeInteger(selected) || selected < 0))
              throw new Error('Invalid selection');
            const base = baseFor(w.tick);
            // Opt in by sending null on first contact, then acknowledge
            // the revision actually displayed alongside the simulation base.
            const census = supportsAncestry && Object.hasOwn(c, 'ancestryRevision');
            const current = !census || c.ancestryRevision === ancestryRevision;
            const version = [base, selected, paused].join('/') + (census ? '/' + ancestryRevision : '');
            const header = { version, base, paused, ancestryRevision: census ? ancestryRevision : undefined };
            if (census && supportsPassages) header.supportsPassages = true;
            if (current && c.version === version) {
              respond(null, 204);
              continue;
            }
            // Only an explicit acknowledgement of the displayed state permits
            // a detail-only reply. A brush or step changes the base for everyone.
            if (current && c.base === base) {
              const detail = selected === null ? null :
                w.inspectView ? await w.inspectView(selected) : inspectView(w, selected);
              if (!census && detail) delete detail.census;
              respond({ ...header, detail });
              continue;
            }
            // Only a viewer acknowledging its displayed terrain can receive
            // a depth-only update. Old clients get normal water after a change.
            // Chrome's snapshot bridge always supplies the full textures.
            const epoch = terrainEpoch(w);
            const supportsDepth = Number.isSafeInteger(c.terrainEpoch) && c.terrainEpoch >= 0;
            const omitWater = c.omitWater === true && typeof c.base === 'string' && !w.snapshot &&
              (epoch === 0 || supportsDepth);
            const depthOnly = omitWater && supportsDepth && epoch !== c.terrainEpoch;
            const { buffers, ...packet } = w.snapshot
              ? await w.snapshot(selected)
              : packView(w, selected, spare, { omitWater, depthOnly }).packet;
            spare = undefined;
            // Viewers that can pin a census may still predate tissue dye.
            // Keep their expected geometry length and food stock offset.
            if (!census || c.boundDye !== true || c.linkTissue !== true) {
              delete packet.counts.linkTissue;
              delete packet.linkMarks;
              delete packet.severedLinks;
            }
            if (packet.counts.linkTissue === undefined || c.linkMouth !== true) {
              delete packet.counts.linkMouth;
              delete packet.linkMeals;
            }
            if (!census || c.boundDye !== true) delete packet.counts.dyeLoad;
            if (!census) {
              // The optional bytes come last. The HTTP writer sends only
              // the prefix described by counts, even for a pinned world.
              delete packet.counts.foodStock;
              delete packet.counts.foodMotion;
              delete packet.remnants;
              delete packet.counts.surface;
              // Directional wear names cells in the omitted coating plane.
              delete packet.rings;
              delete packet.counts.ranges;
              delete packet.meta.rangePairs;
              delete packet.counts.ancestry;
              delete packet.meta.ancestryTick;
              if (packet.detail) delete packet.detail.census;
            }
            // Each capability serves one world. Its region labels never change.
            // Older clients and reconnects omit the base and get all three planes.
            const omitLabels = typeof c.base === 'string';
            respond({ ...header, packet, omitLabels, omitWater: omitWater || undefined,
              depthOnly: depthOnly || undefined }, 200, buffers);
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
          else if (c.op === 'pinAncestry' || c.op === 'clearAncestry' || c.op === 'startPassages') {
            const supported = c.op === 'startPassages' ? supportsPassages : supportsAncestry;
            if (!supported || Object.hasOwn(c, 'at')) throw new Error('Invalid observer request');
            await w[c.op]();
            ancestryRevision++;
            observerChanged?.();
          } else if (['stir', 'shade', 'feed', 'set', 'planFloor'].includes(c.op) && !Object.hasOwn(c, 'at')) {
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
