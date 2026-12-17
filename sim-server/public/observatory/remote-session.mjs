import { unpackView } from './viewPacket.mjs';

// A watch link is a capability for one loopback runner. Keep it in the URL
// fragment, never put it in the request URL or follow redirects with it.
export function watchToken(location) {
  if (location.protocol !== 'http:' || location.hostname !== '127.0.0.1') return null;
  return /^#watch=([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i.exec(location.hash)?.[1] ?? null;
}

const decode = new TextDecoder('utf-8', { fatal: true });
function readFrame(bytes, previous) {
  const sizes = new DataView(bytes);
  const json = sizes.getUint32(0, true),
    maps = sizes.getUint32(4, true),
    geometry = sizes.getUint32(8, true);
  if (12 + json + maps + geometry !== bytes.byteLength) throw new Error('Incomplete runner frame.');
  const frame = JSON.parse(decode.decode(new Uint8Array(bytes, 12, json)));
  if (typeof frame.version !== 'string' || typeof frame.paused !== 'boolean')
    throw new Error('Invalid runner frame.');
  // Copy only after the entire response arrives. No asynchronous work between
  // reusing this frame's display buffers and publishing its updated proxies.
  let offset = 12 + json;
  frame.packet.buffers = [maps, geometry].map((length, i) => {
    const old = previous?.buffers[i];
    const buffer = old?.byteLength >= length ? old : new ArrayBuffer(length);
    new Uint8Array(buffer).set(new Uint8Array(bytes, offset, length));
    offset += length;
    return buffer;
  });
  return frame;
}

export function openRemoteSession(token, onFrame, onClock, onConnection, onError) {
  let view,
    timer,
    inFlight = false,
    visible = false,
    nextPoll = 0;
  let selected = null,
    version = null,
    revision = 0,
    queued = 0;
  let commands = Promise.resolve(),
    ready;
  async function post(message) {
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
      if (response.status === 500 && message.op === 'save') {
        throw new Error('Checkpoint failed. Runner paused. Check the terminal and retry.');
      }
      throw new Error('The local runner returned HTTP ' + response.status + '.');
    }
    return response;
  }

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
      const response = await post({ op: 'frame', selected, version });
      const bytes = response.status === 204 ? null : await response.arrayBuffer();
      if (started !== revision) return;
      if (bytes) {
        const frame = readFrame(bytes, view);
        const reset = !view;
        view = unpackView(frame.packet, view);
        if (reset) {
          view.brush = (op, x, y, dx, dy) =>
            command(op === 'stir' ? { op, x, y, dx, dy } : { op, x, y }).catch(onError);
          // Habitat presets also contain a display name. Send numeric controls only.
          view.setControls = ({ light, food, mutation, current }) =>
            command({ op: 'set', light, food, mutation, current }).catch(onError);
        }
        version = frame.version;
        onFrame(view, reset);
        onClock(frame.paused);
      }
      // The runner can answer 204 while serving a different viewer. Wait
      // for our first complete frame before enabling any controls.
      if (!view) return;
      onConnection(true);
      ready?.resolve();
      ready = null;
    } catch (error) {
      onConnection(false);
      if (!view) {
        visible = false;
        ready?.reject(error);
      } else {
        // A reconnect must see a full snapshot, even if the clock is paused.
        version = null;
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
      const result = await (await post(message)).json();
      // A command can finish a tick ahead of the last frame. Acknowledge
      // the pause only after that exact state is available for inspection.
      if (message.op === 'clock' || message.op === 'step')
        onClock(result.paused, result.paused && view?.tick !== result.tick);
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
    inspect(id) {
      if (selected === id) return;
      selected = id;
      revision++;
      version = null;
      schedule();
    },
    clock: (playing) => command({ op: 'clock', paused: !playing }),
    step: () => command({ op: 'step' }),
    save: () => command({ op: 'save' }),
  };
}
