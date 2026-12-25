import { LINK_BYTES, validLinkPlane } from './linkPacket.mjs';
import { terrainEpoch } from './terrainEpoch.mjs';
import { validFoodMotion, validFoodStock } from './foodMotion.mjs';
import { applyViewDetail, geometryBytes, geometryCapacity, unpackDisplay, validBiteFlow, validDyePlane, validFloorPacket } from './viewPacket.mjs';

// A watch link is a capability for one loopback runner. Keep it in the URL
// fragment, never put it in the request URL or follow redirects with it.
export function watchToken(location) {
  if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') return null;
  return /^#watch=([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(location.hash)?.[1] ?? null;
}

const decode = new TextDecoder('utf-8', { fatal: true });
function readFrame(bytes, previous, validate, allowOmission = false) {
  const sizes = new DataView(bytes);
  const json = sizes.getUint32(0, true),
    maps = sizes.getUint32(4, true),
    geometry = sizes.getUint32(8, true);
  if (12 + json + maps + geometry !== bytes.byteLength) throw new Error('Incomplete runner frame.');
  const frame = JSON.parse(decode.decode(new Uint8Array(bytes, 12, json)));
  if (typeof frame.version !== 'string' || typeof frame.paused !== 'boolean' ||
    (frame.ancestryRevision != null && (!Number.isSafeInteger(frame.ancestryRevision) || frame.ancestryRevision < 0)))
    throw new Error('Invalid runner frame.');
  const { counts, biteFlow, meta } = frame.packet;
  if (!validFloorPacket(frame.packet)) throw new Error('Invalid runner body plan census.');
  if (biteFlow !== undefined && !validBiteFlow(biteFlow, meta)) throw new Error('Invalid runner bite history.');
  const used = geometryBytes(counts);
  if (
    (frame.depthOnly !== undefined && (frame.depthOnly !== true || !frame.omitWater)) ||
    (frame.omitWater && (!allowOmission || !previous || frame.omitWater !== true || !frame.omitLabels ||
      !!frame.depthOnly !== (terrainEpoch(previous) !== terrainEpoch(frame.packet.meta)))) ||
    maps !== (frame.depthOnly ? counts.cells : frame.omitWater ? 0 : counts.cells * (frame.omitLabels ? 8 : 10)) ||
    (frame.omitLabels && previous?.buffers[0].byteLength !== counts.cells * 10) ||
    (counts.ancestry !== undefined && counts.ancestry !== counts.bodies) ||
    (counts.ranges !== undefined && counts.ranges !== counts.bodies) ||
    (counts.surface !== undefined && counts.surface !== counts.points) ||
    !validFoodMotion(counts, meta.rules) ||
    !validDyePlane(counts, meta.rules) ||
    !validLinkPlane(counts, meta.rules) ||
    geometry < used
  ) throw new Error('Incomplete runner buffers.');
  if (counts.foodStock) {
    const length = counts.foodStock * 4;
    const tail = (counts.linkMouth ?? 0) + LINK_BYTES * (counts.linkTissue ?? 0) + (counts.dyeLoad ?? 0);
    const stock = new DataView(bytes, 12 + json + maps + used - tail - length, length);
    if (!validFoodStock(stock)) throw new Error('Invalid runner food energy.');
  }
  validate?.(frame);
  // Copy only after the entire response arrives. No asynchronous work between
  // reusing this frame's display buffers and publishing its updated proxies.
  let offset = 12 + json;
  frame.packet.buffers = [maps, geometry].map((length, i) => {
    const old = previous?.buffers[i];
    // Omitted region labels stay in the last two bytes per cell at the
    // end of the maps buffer. Spare geometry capacity never crosses HTTP.
    const buffer = old?.byteLength >= length ? old : new ArrayBuffer(i ? geometryCapacity(length) : length);
    const incoming = new Uint8Array(bytes, offset, length);
    if (i === 0 && frame.depthOnly) {
      // Retain the immutable labels and leave RGB untouched. All other
      // water channels remain unavailable until a full refresh.
      const chemistry = new Uint8Array(buffer, counts.cells * 4, counts.cells * 4);
      for (let k = 0, j = 3; k < length; k++, j += 4) chemistry[j] = incoming[k];
    } else new Uint8Array(buffer).set(incoming);
    offset += length;
    return buffer;
  });
  return frame;
}

async function post(token, message) {
  const response = await fetch('/live', {
    method: 'POST',
    cache: 'no-store',
    mode: 'same-origin',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(message),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403)
      throw new Error('This watch link has expired. Use the current link from the runner.');
    if (response.status === 409) throw new Error('Runner changed during capture.');
    if (response.status === 400 && message.op === 'startPassages')
      throw new Error('Tracking has already started or is unavailable in this world.');
    if (response.status === 500 && message.op === 'save') {
      throw new Error('Checkpoint failed. Runner paused. Check the terminal and retry.');
    }
    throw new Error('The local runner returned HTTP ' + response.status + '.');
  }
  return response;
}

// The recorder owns no simulation state and never sets the runner's clock.
// An ordinary viewer can still inspect the world between recorded frames.
export async function openRecording(token, selected = null) {
  let view, counts, base = null;
  async function receive(expectedTick, expectedBase) {
    const deadline = performance.now() + 10000;
    let response;
    do {
      // Request the complete geometry tail, including shell and food motion
      // after optional census and form IDs. No observer is started here.
      response = await post(token, { op: 'frame', selected, version: null, base, ancestryRevision: null, boundDye: true, linkTissue: true, linkMouth: true });
      if (response.status !== 204) break;
      // Another viewer can hold the outgoing buffer. Only retry reads.
      if (performance.now() > deadline) throw new Error('Timed out waiting for a runner frame.');
      await new Promise((done) => setTimeout(done, 50));
    } while (true);
    if (!response.headers.get('content-type')?.startsWith('application/octet-stream'))
      throw new Error('Expected a complete runner frame.');
    const frame = readFrame(await response.arrayBuffer(), view, (incoming) => {
      if (!incoming.paused) throw new Error('Recording requires an already paused runner.');
      const { meta, fluid } = incoming.packet;
      if (!Number.isSafeInteger(meta.tick) || typeof incoming.base !== 'string')
        throw new Error('Invalid runner frame.');
      if (!view) return;
      if (meta.tick !== expectedTick || incoming.base !== expectedBase || fluid.backend !== view.fluid.backend)
        throw new Error('Runner changed during capture.');
      // After a restart the GPU publication serial begins at zero again.
      if (view.fluid.published != null && fluid.published !== view.fluid.published + (meta.tick - view.tick))
        throw new Error('Incomplete water snapshot at tick ' + meta.tick);
    });
    base = frame.base;
    counts = frame.packet.counts;
    view = unpackDisplay(frame.packet, view);
  }
  await receive();
  return {
    view,
    get counts() { return counts; },
    async advanceTo(target) {
      if (!Number.isSafeInteger(target) || target < view.tick) throw new Error('Invalid recording tick.');
      if (target === view.tick) return;
      // Warm-up may span multiple ticks. An ambiguous failure must abort
      // without replaying a step the runner might already have completed.
      let expected = base;
      for (let tick = view.tick + 1; tick <= target; tick++) {
        const reply = await post(token, { op: 'stepIfUnchanged', base: expected });
        const ack = await reply.json();
        if (!ack.paused || ack.tick !== tick || typeof ack.base !== 'string')
          throw new Error('Runner did not acknowledge the requested tick.');
        expected = ack.base;
      }
      await receive(target, expected);
    },
  };
}

export function openRemoteSession(token, onFrame, onClock, onConnection, onError) {
  let view,
    timer,
    inFlight = false,
    visible = false,
    nextPoll = 0;
  let selected = null,
    version = null,
    base = null,
    ancestryRevision = null,
    supportsPassages = false,
    paused = false,
    revision = 0,
    queued = 0;
  let staticLayer = false, waitingLayer;
  let commands = Promise.resolve(),
    ready;

  // The runner owns time. Visibility, inspection and polling never send clock
  // commands. A slow frame cannot overtake a more recent command or selection.
  function schedule() {
    clearTimeout(timer);
    if (visible && !inFlight && !queued)
      timer = setTimeout(poll, Math.max(0, Math.ceil(nextPoll - performance.now())));
  }
  async function poll() {
    if (!visible || inFlight || queued) return;
    inFlight = true;
    nextPoll = performance.now() + 500;
    const started = revision;
    try {
      const request = { op: 'frame', selected, version, base, ancestryRevision, boundDye: true, linkTissue: true, linkMouth: true };
      // Acknowledge only the geography actually installed in this view.
      // Returning to live water requires all channels even while paused.
      const refresh = !staticLayer && view?.waterOmitted;
      if (refresh) request.base = request.version = null;
      else if (staticLayer && base) {
        request.omitWater = true;
        request.terrainEpoch = terrainEpoch(view);
      }
      const response = await post(token, request);
      const detailOnly = response.headers.get('content-type')?.startsWith('application/json');
      const data = response.status === 204 ? null : await (detailOnly ? response.json() : response.arrayBuffer());
      // Do not overwrite shared display buffers until we know this is still
      // the latest selection and no command has overtaken the request.
      if (started !== revision) return;
      if (data) {
        const frame = detailOnly ? data : readFrame(data, view, undefined, request.omitWater);
        const reset = !view;
        if (detailOnly) {
          if (refresh || !view || !base || frame.base !== base || typeof frame.version !== 'string' ||
            (frame.ancestryRevision ?? null) !== ancestryRevision ||
            typeof frame.paused !== 'boolean' ||
            (frame.detail?.id ?? null) !== (view.living.has(selected) ? selected : null))
            throw new Error('Out-of-date runner inspection.');
          applyViewDetail(view, frame.detail);
        } else {
          view = unpackDisplay(frame.packet, view);
          view.waterOmitted = !!frame.omitWater;
          supportsPassages = frame.supportsPassages === true && frame.ancestryRevision != null;
        }
        if (reset) {
          view.brush = (op, x, y, dx, dy) =>
            command(op === 'stir' ? { op, x, y, dx, dy } : { op, x, y }).catch(onError);
          // Habitat presets also contain a display name. Send numeric controls only.
          view.setControls = ({ light, food, mutation, current }) =>
            command({ op: 'set', light, food, mutation, current }).catch(onError);
          if (view.planFloor) view.setPlanFloor = (enabled, minimum) =>
            command({ op: 'planFloor', enabled, minimum }).catch(onError);
        }
        version = frame.version;
        base = frame.base ?? null;
        ancestryRevision = frame.ancestryRevision ?? null;
        paused = frame.paused;
        if (!view.waterOmitted && waitingLayer) {
          const activate = waitingLayer;
          waitingLayer = null;
          activate();
        }
        onFrame(view, reset);
        onClock(paused);
      }
      // The runner can answer 204 while serving a different viewer. Wait
      // for our first complete frame before enabling any controls.
      if (!view) return;
      onConnection(true);
      ready?.resolve();
      ready = null;
    } catch (error) {
      if (started !== revision) return;
      onConnection(false);
      if (!view) {
        visible = false;
        ready?.reject(error);
      } else {
        // A reconnect must see a full snapshot, even if the clock is paused.
        version = base = null;
        nextPoll = performance.now() + 2000;
      }
    } finally {
      inFlight = false;
      schedule();
    }
  }
  function command(message) {
    revision++;
    queued++;
    const job = commands.then(async () => {
      const result = await (await post(token, message)).json();
      // A command can finish a tick ahead of the last frame. Acknowledge
      // the pause only after that exact state is available for inspection.
      if (message.op === 'clock' || message.op === 'step') {
        paused = result.paused;
        onClock(result.paused, result.paused && view?.tick !== result.tick);
      }
      return result;
    });
    // Failed actions are never replayed. A following request can still succeed.
    commands = job
      .catch(() => {})
      .finally(() => {
        queued--;
        version = null;
        schedule();
      });
    return job;
  }
  async function census(op) {
    // Old hosts ignore the optional frame field and return no revision.
    if (ancestryRevision === null) throw new Error('This runner cannot pin a census.');
    nextPoll = 0;
    return (await command({ op })).tick;
  }
  return {
    start() {
      return new Promise((resolve, reject) => {
        ready = { resolve, reject };
        visible = !document.hidden;
        schedule();
      });
    },
    display(show) {
      visible = show;
      schedule();
    },
    // Keep displaying the previous layer until fresh water arrives. A
    // second choice supersedes both the callback and any in-flight poll.
    layerReady(staticOnly, activate) {
      if (staticOnly !== staticLayer) {
        staticLayer = staticOnly;
        revision++;
      }
      waitingLayer = null;
      if (staticOnly || !view?.waterOmitted) return true;
      waitingLayer = activate;
      nextPoll = 0;
      schedule();
      return false;
    },
    inspect(id) {
      if (selected === id) return;
      selected = id;
      revision++;
      version = null;
      if (paused) nextPoll = 0;
      schedule();
    },
    clock: (playing) => command({ op: 'clock', paused: !playing }),
    step: () => command({ op: 'step' }),
    get supportsPassages() { return supportsPassages; },
    async startPassages() {
      if (!supportsPassages) throw new Error('This runner cannot track crossings.');
      nextPoll = 0;
      return (await command({ op: 'startPassages' })).tick;
    },
    get supportsAncestry() { return ancestryRevision !== null; },
    pinAncestry: () => census('pinAncestry'),
    clearAncestry: () => census('clearAncestry'),
    save: () => command({ op: 'save' }),
  };
}
