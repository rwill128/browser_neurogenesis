import { applyViewDetail, unpackDisplay } from './viewPacket.mjs';
import { installSimulationWorker } from './simulation-worker.mjs';

// The downloadable edition includes both entry points in one self-contained
// script. The hosted app loads its worker as a regular relative ES module.
function startPort(source, isolated = false, signal) {
  if (typeof Worker === 'function') {
    const url = source
      ? URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
      : new URL('./app.mjs', document.baseURI);
    try {
      const worker = new Worker(url, { type: source ? 'classic' : 'module',
        name: isolated ? 'Neurogenesis comparison' : 'Neurogenesis physics' });
      if (source) {
        // A module fetch can begin after the constructor returns.
        const release = () => {
          URL.revokeObjectURL(url);
          signal?.removeEventListener('abort',release);
        };
        signal?.addEventListener('abort',release,{once:true});
        worker.addEventListener('message', release, { once: true });
        worker.addEventListener('error', release, { once: true });
      }
      return worker;
    } catch (e) {
      if (source) URL.revokeObjectURL(url);
      if (isolated) throw e;
      console.warn('Worker unavailable, using the local simulation loop.', e);
    }
  }
  if (isolated) throw new Error('Comparisons need a separate web worker.');
  const { port1, port2 } = new MessageChannel();
  installSimulationWorker(port2);
  return port1;
}

// Never bind a second basin in the live physics realm. The comparison
// has no start, playback, recovery or save commands of its own.
export function compareWorld(source, file, options, signal, progress) {
  return new Promise((resolve,reject) => {
    signal.throwIfAborted();
    const lifetime=new AbortController();
    const worker=startPort(source,true,lifetime.signal);
    const finish=(fn,value)=>{
      signal.removeEventListener('abort',cancel);
      lifetime.abort();
      worker.terminate();
      fn(value);
    };
    const cancel=()=>finish(reject,signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
    worker.onerror=event=>finish(reject,new Error(event.message || 'Comparison stopped.'));
    worker.onmessageerror=()=>finish(reject,new Error('Could not read the comparison.'));
    worker.onmessage=({data})=>{
      if (data.progress) progress(data.progress);
      else if (data.error) finish(reject,new Error(data.error));
      else if (data.id===1) finish(resolve,data.value);
    };
    try { worker.postMessage({op:'compare',id:1,file,options}); }
    catch (error) { finish(reject,error); }
  });
}

export function openSession(source, onFrame, onError, onRecovery) {
  const port = startPort(source);
  const work = new Map();
  let view,
    snapshot,
    supportsAncestry = false,
    supportsPassages = false,
    nonce = 0,
    failed;
  const visible = [];
  const send = (msg, transfer = []) => port.postMessage(msg, transfer);
  function request(msg, progress, transfer) {
    if (failed) return Promise.reject(failed);
    return new Promise((resolve, reject) => {
      const id = ++nonce;
      send({ ...msg, id }, transfer);
      work.set(id, { resolve, reject, progress });
    });
  }
  function census(op) {
    if (!supportsAncestry) return Promise.reject(new Error('This simulation worker cannot pin a census.'));
    return request({ op });
  }
  function fail(error) {
    failed = error;
    for (const job of work.values()) job.reject(error);
    work.clear();
    for (const job of visible.splice(0)) job.reject(error);
    onError(error);
  }
  port.onerror = (e) => fail(new Error(e.message || 'The simulation worker stopped.'));
  port.onmessageerror = () => fail(new Error('Could not read the simulation update.'));
  port.onmessage = ({ data }) => {
    if (data.recovery) return onRecovery?.(data.recovery);
    if ('inspection' in data) {
      // A late detail must never be applied to a same-tick replacement.
      // The geometry and both transferred buffers stay owned by this view.
      if (!view || snapshot !== data.snapshot) return;
      applyViewDetail(view, data.inspection);
      onFrame(view, false);
      return;
    }
    const { packet, reset, id, error, value, fraction } = data;
    if (packet) {
      const buffers = view?.buffers ?? [];
      view = unpackDisplay(packet, reset ? undefined : view);
      snapshot = data.snapshot;
      if (reset) {
        supportsAncestry = data.supportsAncestry === true;
        supportsPassages = data.supportsPassages === true;
        view.brush = (...args) => send({ op: 'brush', args });
        view.setControls = (patch) => send({ op: 'controls', patch });
        if (view.planFloor)
          view.setPlanFloor = (enabled, minimum) => send({ op: 'planFloor', enabled, minimum });
      }
      send({ op: 'recycle', buffers }, buffers);
      onFrame(view, reset);
      for (let i = visible.length - 1; i >= 0; i--) {
        const { tick, resolve } = visible[i];
        if (reset || tick <= view.tick) {
          visible.splice(i, 1);
          resolve();
        }
      }
    } else if (id) {
      const job = work.get(id);
      if (!job) return;
      if (fraction !== undefined) return job.progress?.(fraction);
      work.delete(id);
      if (error) job.reject(new Error(error));
      else job.resolve(value);
    } else if (error) fail(new Error(error));
  };

  return {
    close() {
      if (port.terminate) port.terminate();
      else {
        send({ op: 'release' });
        port.close();
      }
    },
    start: (options) => request({ op: 'start', options }),
    async clock(playing, speed) {
      const tick = await request({ op: 'clock', playing, speed });
      if (!playing && view.tick < tick)
        await new Promise((resolve, reject) => visible.push({ tick, resolve, reject }));
    },
    step: () => send({ op: 'step' }),
    display: (visible) => send({ op: 'display', visible }),
    progress: () => request({ op: 'progress' }),
    inspect: (body) => send({ op: 'inspect', body, snapshot }),
    get supportsPassages() { return supportsPassages; },
    async startPassages() {
      if (!supportsPassages) throw new Error('This worker cannot track crossings.');
      return request({ op: 'startPassages' });
    },
    get supportsAncestry() { return supportsAncestry; },
    pinAncestry: () => census('pinAncestry'),
    clearAncestry: () => census('clearAncestry'),
    load: (file, progress, startEpochs = false) => request({ op: 'load', file, startEpochs }, progress),
    resumeLocal: (file, expected, parallel, progress) =>
      request({ op: 'load', file, expected, parallel }, progress),
    listRecovery: () => request({ op: 'listRecovery' }),
    enableRecovery: progress => request({ op: 'enableRecovery' }, progress),
    writeRecovery: progress => request({ op: 'writeRecovery' }, progress),
    disableRecovery: () => request({ op: 'disableRecovery' }),
    recover: (runId, progress) => request({ op: 'recover', runId }, progress),
    deleteRecovery: runId => request({ op: 'deleteRecovery', runId }),
    async save(progress, destination) {
      // Transfer a standard stream across the worker boundary. Keep file
      // handles on the main thread. Some browsers only support cloned Blobs.
      const { readable, writable } = new TransformStream();
      let writing;
      try {
        writing = request({ op: 'save', destination: writable }, progress, [writable]);
        if (!writable.locked) await writing;
      } catch (e) {
        if (e.name !== 'DataCloneError') throw e;
        const blob = await request({ op: 'save' }, progress);
        return destination ? blob.stream().pipeTo(destination) : blob;
      }
      const collect = destination ? readable.pipeTo(destination) : new Response(readable).blob();
      const [, result] = await Promise.all([writing, collect]);
      return result;
    },
  };
}
