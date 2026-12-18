import { applyViewDetail } from './viewPacket.mjs';

// Use sample indices for transport. Gaps between samples may differ by
// thousands of ticks. Never reconstruct an unobserved instant by tweening.
export function reviewPlayer(source, current, { present, refresh, pause, notify }) {
  const el = (id) => document.getElementById(id);
  const ticks = source.ticks,
    last = ticks.length - 1;
  const slider = el('reviewSeek');
  let index = 0,
    target = 0,
    revision = 0,
    loading,
    reading,
    tracking,
    closed = false,
    previousTime;
  slider.max = last;
  slider.disabled = el('play').disabled = last === 0;

  function update() {
    const stamp = 'Tick ' + ticks[target].toLocaleString();
    slider.value = target;
    slider.setAttribute('aria-valuetext', stamp);
    el('reviewTime').textContent = stamp;
    el('reviewCount').textContent = loading ? 'Opening…' : 'Sample ' + (index + 1) + ' / ' + ticks.length;
    el('reviewBack').disabled = target === 0;
    el('reviewNext').disabled = target === last;
    el('reviewControls').setAttribute('aria-busy', String(!!loading));
  }

  async function inspect(id) {
    tracking = id;
    reading?.abort();
    reading = null;
    if (closed || id == null || id === current.view.selectedId) return;
    const request = (reading = new AbortController());
    try {
      const data = await current.detail(id, request.signal);
      if (reading !== request || !data) return;
      applyViewDetail(current.view, data);
      refresh();
    } catch (error) {
      if (reading === request) {
        pause(true);
        notify('Could not read organism #' + id + '. ' + error.message, 5000);
      }
    } finally {
      if (reading === request) reading = null;
    }
  }

  async function seek(to, manual = true) {
    if (closed) return;
    revision++;
    if (manual) pause(true);
    loading?.abort();
    loading = null;
    target = Math.max(0, Math.min(last, to));
    if (target === index) return update();
    // Decoding water and the selected inspector uses part of this sample's
    // interval. Wait for both, without adding another full interval on top.
    previousTime = performance.now();
    const request = (loading = new AbortController());
    update();
    try {
      const frame = await source.frame(target, request.signal);
      if (loading !== request) return;
      // Commit a tracked organism and the matching field at once. A
      // transient empty inspector would erase the plotted history and
      // jump the user to the top of the side panel on every observation.
      const id = tracking;
      if (id != null && frame.view.living.has(id)) {
        const data = await frame.detail(id, request.signal);
        if (loading !== request) return;
        if (tracking === id) applyViewDetail(frame.view, data);
      }
      reading?.abort();
      reading = null;
      current = frame;
      index = target;
      present(frame.view);
      if (index === last) pause(true);
    } catch (error) {
      if (loading === request) {
        pause(true);
        notify('Could not open tick ' + ticks[target].toLocaleString() + '. ' + error.message, 5000);
        target = index;
      }
    } finally {
      if (loading === request) {
        loading = null;
        update();
      }
    }
  }

  const step = (delta) => seek(target + delta);
  slider.oninput = () => seek(slider.valueAsNumber);
  el('reviewBack').onclick = () => step(-1);
  el('reviewNext').onclick = () => step(1);
  update();
  return {
    source,
    get index() { return index; },
    // A background scan may navigate only if no seek was in flight at
    // its start and nobody sought elsewhere while it was reading.
    get settledRevision() { return loading || closed ? null : revision; },
    get view() { return current.view; },
    seek,
    inspect,
    step,
    play() {
      previousTime = performance.now();
      pause(false);
      if (index === last && !loading) seek(0, false);
    },
    advance(time, speed) {
      if (!loading && !reading && time - previousTime >= 1000 / speed) seek(index + 1, false);
    },
    close() {
      closed = true;
      loading?.abort();
      reading?.abort();
      loading = reading = null;
      current = null;
      slider.oninput = el('reviewBack').onclick = el('reviewNext').onclick = null;
      el('play').disabled = false;
    },
  };
}
