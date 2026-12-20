// A launcher owns the active simulation between upload and return. Keep
// the capability out of URLs and let only one tab control a given handoff.
const prefix = 'neurogenesis.background.';
const eligible = () => location.protocol === 'http:' && location.hostname === '127.0.0.1' &&
  navigator.locks && crypto.randomUUID;

async function claim(key) {
  let unlock;
  const held = new Promise(resolve => { unlock = resolve; });
  return new Promise((resolve, reject) => {
    navigator.locks.request(prefix + key, { ifAvailable: true }, lock => {
      resolve(lock ? unlock : null);
      if (lock) return held;
    }).catch(reject);
  });
}

async function call(key, op, body) {
  const response = await fetch('/__background/' + op, {
    method: 'POST', cache: 'no-store', redirect: 'error', mode: 'same-origin',
    headers: { 'X-World-Key': key, 'Content-Type': 'application/octet-stream' },
    body, signal: AbortSignal.timeout(body || op === 'download' ? 300000 : 15000),
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw Object.assign(Error(result.error || 'Launcher returned ' + response.status), { status: response.status });
  }
  return op === 'download' ? response.blob() : response.json();
}

export function backgroundRun({ open, capture, retire, install, finish, fallback, counters }) {
  const el = id => document.getElementById(id);
  const title = el('runningTitle'), note = el('runningNote'), retry = el('runRetry');
  const live = el('renderOn'), pause = el('pauseReturn'), dialog = el('runningWorld');
  let current, available = false;

  function show(heading, detail, busy = false) {
    title.textContent = heading;
    note.textContent = detail;
    live.disabled = pause.disabled = busy;
    retry.hidden = true;
    dialog.classList.toggle('transferring', busy);
  }
  function disconnected(e) {
    show('Could not complete the handoff', e.message + ' Keep the launcher open and retry. The viewer will wait here.', true);
    retry.hidden = false;
  }
  function release(job) {
    clearTimeout(job.timer);
    try { localStorage.removeItem(prefix + job.key); } catch {}
    job.unlock();
    current = null;
    dialog.classList.remove('transferring');
    live.disabled = pause.disabled = false;
    retry.hidden = true;
  }
  function schedule(delay = 850) {
    const job = current;
    if (!job || job.busy) return;
    clearTimeout(job.timer);
    // No polling is required for the runner to advance or save.
    if (document.hidden && job.returnPaused == null && job.retired) return;
    job.timer = setTimeout(() => poll(job), delay);
  }
  async function poll(job) {
    if (job !== current || job.busy) return;
    job.busy = true;
    try {
      const stopping = job.returnPaused != null;
      const state = job.terminal ?? await call(job.key, stopping ? 'stop' : 'status');
      if (Number.isSafeInteger(state.tick)) counters(state);
      if (state.state === 'ready' || state.state === 'error') {
        job.terminal = state;
        // The launcher has stopped the only advancing process. Keep its
        // checkpoint available until the browser has validated a full load.
        const failed = state.state === 'error';
        if (!job.installed) {
          show('Restoring the world', 'Loading the last complete local checkpoint…', true);
          const file = await call(job.key, 'download');
          await install(file, job.meta, failed ? undefined : state.tick);
          job.installed = true;
        }
        try { await call(job.key, 'ack'); }
        catch (e) { if (e.status !== 404) throw e; } // A previous acknowledgement may have lost its reply.
        release(job);
        finish(failed || job.returnPaused !== false || !state.viable,
          failed ? 'Background run stopped. Restored the last complete save. ' + state.error : '');
        return;
      }
      if (state.state === 'running' || state.state === 'saving') {
        if (!job.retired) {
          retire();
          job.retired = true;
        }
        if (!stopping) {
          const engine = state.backend + (state.helpers ? ' · +' + state.helpers + ' workers' : '');
          show(state.state === 'saving' ? 'Saving a local checkpoint' : 'Running in the background',
            engine + ' · Full speed. You can switch tabs or close this one. Keep the launcher open and the computer awake.');
        }
      } else if (state.state !== 'starting') throw Error('Unknown launcher response.');
      job.busy = false;
      schedule(job.returnPaused != null || state.state === 'starting' ? 300 : 950);
    } catch (error) {
      job.busy = false;
      if (!job.retired && !job.installed && !job.reconnected && error.status === 404) {
        release(job);
        fallback('The launcher did not accept the world.');
      } else disconnected(error);
    }
  }
  function returnToViewer(paused) {
    if (!current || current.returnPaused != null) return;
    current.returnPaused = paused;
    show('Returning to the world', 'Finishing the current step and saving the world locally…', true);
    schedule(0);
  }
  retry.onclick = () => {
    show('Reconnecting', 'Checking the last complete local save…', true);
    schedule(0);
  };
  dialog.oncancel = e => {
    if (!current) return;
    e.preventDefault();
    returnToViewer(false);
  };

  async function start() {
    const key = crypto.randomUUID().replaceAll('-', '');
    const job = current = { key, busy:true };
    show('Preparing the background run', 'Saving a complete step before the local process starts…', true);
    let sent = false;
    try {
      job.unlock = await claim(key);
      if (!job.unlock) throw Error('This run is already open.');
      const { file, meta } = await capture();
      job.meta = meta;
      localStorage.setItem(prefix + key, JSON.stringify(meta));
      sessionStorage.setItem(prefix + 'recent', key);
      show('Starting the local process', 'Opening the checkpoint at tick ' + meta.tick.toLocaleString() + '…', true);
      sent = true;
      await call(key, 'start', file);
      job.busy = false;
      schedule(0);
    } catch (error) {
      job.busy = false;
      // If an upload response was lost, a second clock would fork the world.
      if (sent && (!error.status || error.status === 409)) return disconnected(error);
      job.unlock ??= () => {};
      release(job);
      fallback(error.message);
    }
  }
  async function connect() {
    if (!eligible()) return false;
    try {
      const config = await fetch('/__background', {
        cache:'no-store', mode:'same-origin', redirect:'error', signal:AbortSignal.timeout(2500),
      });
      if (!config.ok) return false;
      const info = await config.json();
      if (info.version !== 1) return false;
      available = info.available === true;
      const last = sessionStorage.getItem(prefix + 'recent');
      const keys = Object.keys(localStorage).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length));
      if (last && keys.includes(last)) keys.unshift(keys.splice(keys.indexOf(last), 1)[0]);
      for (const key of keys) {
        if (!/^[a-f0-9]{32}$/.test(key)) continue;
        const meta = JSON.parse(localStorage.getItem(prefix + key));
        if (!meta || !Number.isSafeInteger(meta.tick)) continue;
        const unlock = await claim(key);
        if (!unlock) continue;
        try { await call(key, 'status'); }
        catch (error) {
          if (error.status === 404) {
            localStorage.removeItem(prefix + key);
            unlock();
            continue;
          }
        }
        current = { key, unlock, meta, reconnected:true };
        open(meta);
        show('Reconnecting', 'Checking the local process…', true);
        schedule(0);
        return true;
      }
    } catch { /* A standalone viewer still has the in-tab counter. */ }
    return false;
  }
  return {
    get active() { return !!current; }, get available() { return available; },
    start, connect, returnToViewer, visibility: () => schedule(0),
  };
}
