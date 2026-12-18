// Observation only. A checkpoint does not contain the payments leading up to it.
// Amounts here are positive reserve transfers. Earlier rules could discard part of
// the gain at the reserve ceiling, so their lifetime counters are not comparable.
const sessions = new WeakMap();
const recentTicks = 60;
const stride = 4; // tick, partner ID, received, lost
const maxLength = 64 * stride;

function payment(logs, body, other, tick, received, lost) {
  let log = logs.get(body);
  if (!log) {
    log = {
      received: 0,
      lost: 0,
      matched: 0,
      mutualTicks: 0,
      lastMutual: -1,
      data: new Float64Array(4 * stride),
      end: 0,
      size: 0,
      droppedThrough: -1,
    };
    logs.set(body, log);
  }
  log.received += received;
  log.lost += lost;
  let { data, end, size } = log;
  // Several fangs can pay in either direction. Match only the new portion
  // against the other direction for this same partner and completed tick.
  let i = end;
  for (let read = 0; read < size; read += stride) {
    i = i === 0 ? data.length - stride : i - stride;
    if (data[i] !== tick) break;
    if (data[i + 1] !== other) continue;
    const before = Math.min(data[i + 2], data[i + 3]);
    data[i + 2] += received;
    data[i + 3] += lost;
    const after = Math.min(data[i + 2], data[i + 3]);
    if (after > before) {
      log.matched += after - before;
      if (log.lastMutual !== tick) {
        log.mutualTicks++;
        log.lastMutual = tick;
      }
    }
    return;
  }
  if (size === data.length) {
    if (size < maxLength) {
      // A growing ring has never evicted anything.
      const next = new Float64Array(size * 2);
      next.set(data);
      data = log.data = next;
      end = size;
    } else {
      log.droppedThrough = data[end];
      // A dense single tick can overwhelm even the whole ring. Totals
      // remain exact, but long-term matching is then indeterminate.
      if (log.droppedThrough === tick) log.incomplete = true;
      size -= stride;
    }
  }
  data[end] = tick;
  data[end + 1] = other;
  data[end + 2] = received;
  data[end + 3] = lost;
  log.end = end + stride === data.length ? 0 : end + stride;
  log.size = size + stride;
}

function listener(clock, logs) {
  return (recipient, source, amount) => {
    const world = clock.deref();
    if (!world || !(amount > 0)) return;
    payment(logs, recipient, source.id, world.tick, amount, 0);
    payment(logs, source, recipient.id, world.tick, 0, amount);
  };
}

// Start once at a complete tick boundary, for example on the first live view.
// Repeated frame requests never reset or backfill this history.
export function startExchanges(world) {
  const grid = world.state?.spatialGrid;
  if (!(world.rules >= 66) || !grid) return false;
  const current = sessions.get(grid);
  if (current?.clock.deref() === world) return true;
  if (grid.observeExchange) return false;
  const clock = new WeakRef(world),
    logs = new WeakMap();
  const observe = listener(clock, logs);
  Object.defineProperty(grid, 'observeExchange', { value: observe, configurable: true });
  sessions.set(grid, { since: world.tick, clock, logs, observe });
  return true;
}

export function stopExchanges(world) {
  const grid = world.state?.spatialGrid,
    session = sessions.get(grid);
  if (session?.clock.deref() !== world) return;
  if (grid.observeExchange === session.observe) delete grid.observeExchange;
  sessions.delete(grid);
}

// Both intervals are (since, tick]. Matched is expressed in one direction,
// so the contribution to gross traffic that offsets is twice that amount.
export function inspectExchanges(world, id, skipEmpty = false) {
  const session = sessions.get(world.state?.spatialGrid);
  if (session?.clock.deref() !== world) return;
  const body = world.living.get(id);
  if (!body) return;
  const { tick } = world;
  const since = Math.max(session.since, body.observation.tick);
  const log = session.logs.get(body);
  if (skipEmpty && !log) return;
  const from = Math.max(since, tick - recentTicks);
  const start = Math.max(from, log?.droppedThrough ?? -1);
  const byId = new Map();
  let recentReceived = 0,
    recentLost = 0,
    recentMatched = 0;
  if (log) {
    const { data, end, size } = log;
    let i = end;
    for (let read = 0; read < size; read += stride) {
      i = i === 0 ? data.length - stride : i - stride;
      const when = data[i];
      if (when <= start) break;
      const partner = data[i + 1],
        received = data[i + 2],
        lost = data[i + 3];
      let row = byId.get(partner);
      if (!row) {
        row = {
          id: partner,
          living: world.living.has(partner),
          lastTick: when,
          received: 0,
          lost: 0,
          net: 0,
          matched: 0,
          mutualTicks: 0,
        };
        byId.set(partner, row);
      }
      row.received += received;
      row.lost += lost;
      row.net = row.received - row.lost;
      const matched = Math.min(received, lost);
      row.matched += matched;
      if (matched > 0) row.mutualTicks++;
      recentReceived += received;
      recentLost += lost;
      recentMatched += matched;
    }
  }
  const partners = Array.from(byId.values()).sort(
    (a, b) => b.received + b.lost - (a.received + a.lost) || b.lastTick - a.lastTick || a.id - b.id,
  );
  const received = log?.received ?? 0,
    lost = log?.lost ?? 0;
  return {
    since,
    tick,
    received,
    lost,
    net: received - lost,
    matched: log?.incomplete ? null : (log?.matched ?? 0),
    mutualTicks: log?.incomplete ? null : (log?.mutualTicks ?? 0),
    recent: {
      since: start,
      truncated: start > from,
      partners,
      received: recentReceived,
      lost: recentLost,
      net: recentReceived - recentLost,
      matched: recentMatched,
    },
  };
}

// Keep the largest recent pair in a frame. The totals still cover *all*
// opponents, including animals no longer in the water. Omit empty histories.
export function exchangeDetail(world, id) {
  const report = inspectExchanges(world, id, true);
  if (!report) return;
  const { since, tick, received, lost, recent } = report;
  const pair = recent.partners[0];
  return {
    since, tick, received, lost,
    ...(pair && { pair: {
      id: pair.id, since: recent.since, truncated: recent.truncated, others: recent.partners.length - 1,
      received: pair.received, lost: pair.lost, mutualTicks: pair.mutualTicks,
    } }),
  };
}
