import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';
import { RING_RULES, SECTORS, SECTOR_ANGLE } from '../full-sim/js/classes/shellRing.mjs';
import { REPAIR_DELAY } from '../full-sim/js/classes/livingSurface.mjs';
import { nodeNames } from './tissues.mjs';

// A conservative lower bound on reuse. Accept only the identical material
// sectors on a continuing ring, even if the cell turns. A partly overlapping
// patch, a uniform cell or a possible repair breaks the chain of evidence.
// A meal on bare tissue must never extend the repair-free interval.
export function footprintHistory() {
  const rings = new WeakMap();
  return (point, patch, tick) => {
    const ring = point.ring;
    if (!ring || !patch) return {};
    // Fractional endpoints make the old start*32+count key ambiguous.
    // Number strings round-trip without merging closely spaced contacts.
    const key = patch.start + '/' + patch.count;
    let history = rings.get(ring);
    if (!history) {
      if (!(patch.before > 0)) return {};
      rings.set(ring, history = new Map());
    }
    // Insertion order tracks the last *positive* sample. Never retain
    // more entries per ring than the original set of sector footprints.
    for (const [k, entry] of history) {
      if (tick - entry.tick <= REPAIR_DELAY) break;
      history.delete(k);
    }
    const entry = history.get(key) ?? {};
    if (patch.before > 0) {
      entry.tick = tick;
      history.delete(key);
      if (history.size >= SECTORS*SECTORS/2) history.delete(history.keys().next().value);
      history.set(key, entry);
    }
    return entry;
  };
}

// Track the actual cell, never another expression of its locus. A movie
// beginning after a breach makes no claim about what caused the opening.
export function trackSurface(world, subject, locus) {
  if (!(world.rules >= SURFACE_RULES)) throw new Error('This world predates living surfaces.');
  const matches = subject.massPoints.filter(p => !p.detached && p.policyOrigin === locus);
  if (matches.length !== 1) throw new Error('Choose a unique living cell locus at the first recorded tick.');
  const p = matches[0], grid = world.state.spatialGrid, start = world.tick;
  if ('observeStrike' in grid) throw new Error('A strike observer is already attached.');
  const alive = () => world.living.get(subject.id) === subject && !p.detached && subject.massPoints.includes(p);
  let hits = 0, blocked = 0, breaches = 0, lost = 0, last = null;
  const patches = world.rules >= RING_RULES && footprintHistory();
  const cell = {};
  let lastRing, shared = null;
  const teeth = new Map();
  const events = [];
  function observe(a, b, fang, target, paid, before, after, potential,
    tip, fangRadius, normal, lateral, slide, stationary, load) {
    if (target !== p || b !== subject) return;
    teeth.set(a, { fang, tick: world.tick });
    hits++;
    if (paid === 0) blocked++;
    lost += paid;
    last = { tick: world.tick, attacker: a.id, fang: fang.policyOrigin, paid, before, after };
    const record = patches ? patches(p, load?.patch, world.tick) : cell;
    if (patches && load?.patch) {
      last.patch = { ...load.patch };
      lastRing = p.ring;
    }
    // Keep the first later draw by a different animal readable, even if
    // several contacts occur between camera frames. Any repair ends a gap.
    if (before > 0) {
      record.opening = null;
      if (after === 0) {
        breaches++;
        record.opening = last;
      }
    } else if (record.opening && paid > 0 && record.opening.tick < world.tick && record.opening.attacker !== a.id) {
      shared = { breach: record.opening, meal: last };
      record.opening = null;
    }
    events.push(last);
  }
  Object.defineProperty(grid, 'observeStrike', { configurable: true, value: observe });
  return {
    position: () => alive() ? p.pos : null,
    sample() {
      const point = alive() ? { x: p.pos.x, y: p.pos.y, radius: p.radius, shell: p.shell ?? 0 } : null;
      if (point && patches && p.ring) {
        point.ring = { angle: p.ring.angle, thickness: p.ring.thickness.slice(), tracked: lastRing === p.ring,
          ...(p.ring.arcs && { arcs:p.ring.arcs.slice() }) };
      }
      const attackers = [];
      for (const [a, { fang, tick }] of teeth) {
        if (world.tick - tick > 36 || world.living.get(a.id) !== a || fang.detached || !a.massPoints.includes(fang)) {
          teeth.delete(a);
        } else {
          attackers.push({ id: a.id, tick, x: fang.pos.x, y: fang.pos.y, radius: fang.radius });
        }
      }
      return { start, locus, role: nodeNames[p.nodeType], point, hits, blocked, breaches, lost, last, shared, attackers,
        ...(patches && { local: true }),
        events: events.splice(0) };
    },
    stop() { if (grid.observeStrike === observe) delete grid.observeStrike; },
  };
}

// The concentric marks follow the selected cell at its displayed position.
// Hits are counted by the simulation, even when a video skips ticks.
export function surfaceOverlay(source, id) {
  const target = document.createElement('canvas');
  const w = target.width = source.width, h = target.height = source.height;
  const ctx = target.getContext('2d');
  const scale = Math.min(w / 900, h / 560);
  const pale = '#c1f6f5', amber = '#ffb680', white = '#f1f7ff', dim = '#acc2da';
  function text(value, x, y, size, color, bold = false, right = false) {
    ctx.font = (bold ? '600 ' : '400 ') + size + 'px system-ui';
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
  }
  return (sample, tick, view) => {
    const { point, last, blocked, breaches, lost, hits, role, shared } = sample;
    const recent = last && tick - last.tick < 18;
    ctx.drawImage(source, 0, 0);
    ctx.save();
    ctx.scale(scale, scale);
    const width = w / scale, height = h / scale;
    if (point) {
      const x = ((point.x - view.x) * view.z + w/2) / scale;
      const y = ((point.y - view.y) * view.z + h/2) / scale;
      const r = point.radius * view.z / scale + 6;
      if (point.ring) {
        // Follow the material frame at this sample. Only show the earlier
        // footprint if its actual ring is still present.
        const { angle, thickness, arcs, tracked } = point.ring;
        const origin = angle - SECTOR_ANGLE / 2;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 2 * Math.PI);
        ctx.strokeStyle = '#031225';
        ctx.lineWidth = 6;
        ctx.stroke();
        for (let i = 0; i < (arcs ? arcs.length/2 : SECTORS); i++) {
          const h = arcs ? arcs[2*i+1] : thickness[i];
          if (!h) continue;
          const from = arcs && i ? arcs[2*i-2] : i, to = arcs ? arcs[2*i] : i+1;
          ctx.beginPath();
          ctx.arc(x, y, r, origin + from * SECTOR_ANGLE, origin + to * SECTOR_ANGLE);
          ctx.strokeStyle = pale;
          ctx.lineWidth = 1.5 + 4 * h;
          ctx.stroke();
        }
        if (tracked && recent && last.patch) {
          const from = origin + last.patch.start * SECTOR_ANGLE;
          ctx.beginPath();
          ctx.arc(x, y, r + 5, from, from + last.patch.count * SECTOR_ANGLE);
          ctx.strokeStyle = amber;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      } else for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(x, y, r, Math.PI * (i * .5 + .10), Math.PI * (i * .5 + .40));
        ctx.strokeStyle = '#031225';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = recent ? amber : white;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      // Label the two most recent attackers at the actual tooth positions.
      // Keep labels outside the contact and fan them apart in a crowd.
      const jaws = sample.attackers.toSorted((a, b) => b.tick - a.tick).slice(0, 2).sort((a, b) => a.x - b.x);
      jaws.forEach((jaw, i) => {
        const fx = ((jaw.x - view.x) * view.z + w/2) / scale;
        const fy = ((jaw.y - view.y) * view.z + h/2) / scale;
        const direction = jaws.length === 1 ? (fx < x ? -1 : 1) : (i ? 1 : -1);
        const dx = direction * 68, dy = fy > y ? 49 : -49;
        const endX = fx + dx, endY = fy + dy;
        const label = '#' + jaw.id;
        ctx.font = '600 15px system-ui';
        const len = ctx.measureText(label).width + 17;
        const left = direction > 0 ? endX : endX - len;
        if (left < 0 || left + len > width || endY < 90 || endY > height - 95) return;
        const fraction = Math.min(.85, jaw.radius * view.z / scale / Math.hypot(dx, dy));
        ctx.beginPath();
        ctx.moveTo(fx + dx * fraction, fy + dy * fraction);
        ctx.lineTo(endX, endY);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#031225';
        ctx.stroke();
        ctx.strokeStyle = white;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#071729';
        ctx.fillRect(left, endY - 13, len, 26);
        text(label, left + 8, endY + 5, 15, white, true);
      });
    }
    const gradient = ctx.createLinearGradient(0, 0, 0, height);
    for (const [at, alpha] of [[0, .92], [.18, 0], [.72, 0], [.91, .89], [1, .98]])
      gradient.addColorStop(at, 'rgba(4,12,28,' + alpha + ')');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    text('#' + id + '   /   ' + role, 29, 39, 21, white, true);
    text('Tick ' + tick.toLocaleString('en-US'), width - 29, 39, 17, dim, false, true);
    if (shared) {
      const { breach, meal } = shared;
      const note = '#' + breach.attacker + ' broke through at t' + breach.tick +
        '   ·   #' + meal.attacker + ' fed at t' + meal.tick;
      ctx.font = '600 15px system-ui';
      ctx.fillStyle = 'rgba(4,12,28,.87)';
      ctx.fillRect(22, 51, ctx.measureText(note).width + 16, 27);
      text(note, 29, 70, 15, amber, true);
    }
    const action = !point ? 'Cell lost' : !last ? 'No strike yet' :
      '#' + last.attacker + (last.before > 0 && last.after === 0 ? ' broke through' :
        last.paid > 0 ? ' drew energy' : ' was blocked') + '  ·  t' + last.tick;
    const y = height - 58;
    text(sample.local ? 'MEAN COATING' : 'SHELL', 29, y, 12, dim, true);
    text('STRIKES BLOCKED', 195, y, 12, dim, true);
    text(sample.local ? 'PATCH BREACHES' : 'BREACHES', 366, y, 12, dim, true);
    text('ENERGY LOST', 482, y, 12, dim, true);
    text('LAST CONTACT', width - 29, y, 12, dim, true, true);
    text(point ? (point.shell * 100).toFixed(1) + '%' : '—', 29, y + 28, 20, pale, true);
    ctx.fillStyle = '#39506a';
    ctx.fillRect(106, y + 17, 60, 6);
    ctx.fillStyle = pale;
    if (point) ctx.fillRect(106, y + 17, 60 * point.shell, 6);
    text(blocked + ' / ' + hits, 195, y + 28, 20, white, true);
    text(breaches, 366, y + 28, 20, white, true);
    text(lost.toFixed(2), 482, y + 28, 20, white, true);
    text(action, width - 29, y + 28, 17, recent ? amber : white, true, true);
    ctx.restore();
    return target;
  };
}
