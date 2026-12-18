import { PERIODIC_RULES, wrap, nearestImage } from '../full-sim/js/engine/topology.mjs';
import { images } from './viewImages.mjs';
import { geography, refreshGeography } from './surveyMap.mjs';
import { rangeMixView } from './rangeMixView.mjs';
import { regionContours } from './censusMap.mjs';
import { rangeCamera, nearestDot, projectDot } from './rangeCamera.mjs';
import { compareRanges, NEIGHBOR_RADIUS } from './rangeStats.mjs';

const colorA = '#ffbd63',
  colorB = '#54e6d5';
const keyOf = (a, b) => a + '/' + b;
const formOf = (body) => body.formId ?? body.observation?.descent?.form;
const pairLabel = (key) => 'Form #' + key.replace('/', ' × #');

// IDs are exact integers, including zero. Neither a shared founder nor
// a listing in today's survey is required for a manual comparison.
export function formKey(first, second) {
  const ids = [first, second].map((value) => value.trim().replace(/^#/, ''));
  if (!ids.every((s) => /^\d+$/.test(s) && Number.isSafeInteger(Number(s)))) return null;
  const [a, b] = ids.map(Number);
  return a === b ? null : keyOf(a, b);
}

const percent = (n) =>
  n > 0 && n < 0.005 ? '<1%' : n < 1 && n >= 0.995 ? '>99%' : Math.round(n * 100) + '%';

// Keep survey comparisons distinct from today's living counts. Do not
// require the specimen chosen at the survey to have survived this long.
export function livingPairs(world) {
  const counts = new Map();
  for (const body of world.population) {
    const id = formOf(body);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const pairs = [];
  for (const [a, b] of world.rangePairs ?? []) {
    const left = counts.get(a),
      right = counts.get(b);
    if (left && right)
      pairs.push({ a, b, key: keyOf(a, b), smaller: Math.min(left, right), total: left + right });
  }
  return pairs.sort((x, y) => y.smaller - x.smaller || y.total - x.total || x.a - y.a || x.b - y.b);
}

export function rangeMembers(world, key, pinTick = null) {
  const [left, right] = key.split('/').map(Number);
  const a = [],
    b = [];
  let joinedA = 0,
    joinedB = 0;
  for (const body of world.population) {
    const form = formOf(body);
    const group = form === left ? a : form === right ? b : null;
    if (!group) continue;
    // Admission is tick minus absolute age. Count living recruits only,
    // even if the viewer was closed for several generations.
    if (pinTick !== null && body.absoluteAgeTicks < world.tick - pinTick) {
      if (group === a) joinedA++;
      else joinedB++;
    }
    let { x, y } = body.getAveragePosition();
    if (world.rules >= PERIODIC_RULES) {
      x = wrap(x, world.width);
      y = wrap(y, world.height);
    }
    group.push({ x, y, id: body.id, region: body.observation.regionId });
  }
  return { left, right, a, b, joinedA, joinedB };
}

// A missing optional ID plane from an older runner cannot establish
// disappearance. With a pin, the survey is context only.
export function rangeComparison(world, key, pinTick = null) {
  const members = rangeMembers(world, key, pinTick);
  const { left, right, a, b } = members;
  const listed = !!world.rangePairs?.some(
    ([l, r]) => (l === left && r === right) || (l === right && r === left),
  );
  const unknown = world.hasFormIds === false && world.population.length > 0;
  const period = world.rules >= PERIODIC_RULES ? world : null;
  const observation = !unknown && (pinTick !== null || listed) ? compareRanges(a, b, true, period) : null;
  return { members, listed, unknown, observation };
}

export function rangePanel(follow, track) {
  const el = (id) => document.getElementById(id);
  const panel = el('ranges'),
    chooser = el('rangePair'),
    canvas = el('rangeMap');
  const both = el('visitPair');
  const visitA = el('visitA'),
    visitB = el('visitB'),
    next = el('nextRange');
  const ids = el('rangeIds'),
    pinButton = el('pinRange'),
    missing = el('rangeMissing');
  let world, base, contours, tick, survey, members, selection, view, observation;
  let pin = null, first = null;
  const extents = [...el('rangeZoom').querySelectorAll('button')];
  const mix = rangeMixView(el('rangeMix'), () => {
    if (world && members && observation) mix.update(world, members, observation.neighbors);
  }, follow);
  let extent = 'world';
  for (const button of extents)
    button.onclick = () => {
      extent = button.dataset.extent;
      if (observation) paint(members.a, members.b, observation.nearest);
    };

  function choices() {
    chooser.disabled = !!pin;
    next.disabled = true;
    if (pin) {
      chooser.replaceChildren(new Option(pairLabel(pin.key), pin.key));
      return;
    }
    const pairs = world.rangePairs?.length ? livingPairs(world) : [];
    const desired = chooser.value;
    const options = pairs.map(({ key }) => new Option(pairLabel(key), key));
    // Preserve an unlisted selection until the user chooses another.
    if (desired && desired !== 'ids' && !pairs.some((p) => p.key === desired))
      options.unshift(new Option(pairLabel(desired) + ' · unlisted', desired));
    options.push(new Option('Enter form IDs…', 'ids'));
    chooser.replaceChildren(...options);
    const editing = ids.matches(':focus-within') || ids.elements.first.value || ids.elements.second.value;
    if (desired && (desired !== 'ids' || editing || !pairs.length)) chooser.value = desired;
    next.disabled = !pairs.length || (pairs.length === 1 && pairs[0].key === chooser.value);
  }

  function setPin(key) {
    first = null;
    pin = key ? { key, tick: world.tick } : null;
    if (!pin && !world.rangePairs?.some(([a, b]) => keyOf(a, b) === chooser.value))
      chooser.replaceChildren();
    survey = tick = null;
    refresh(world);
  }

  function paint(a, b, nearest) {
    if (!base) {
      base = geography(world);
      contours = regionContours(world);
      canvas.width = base.width;
      canvas.height = base.height;
    } else refreshGeography(world, base);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0a1724';
    ctx.fillRect(0, 0, base.width, base.height);
    if (extent === 'neighbors' && !nearest) extent = 'groups';
    for (const button of extents) {
      button.disabled = button.dataset.extent === 'neighbors' && !nearest;
      button.setAttribute('aria-pressed', String(button.dataset.extent === extent));
    }
    view = rangeCamera(world, a, b, nearest, extent);
    const sx = (base.width - 48) / view.width,
      sy = sx;
    const top = (base.height - view.height * sy) / 2;
    const width = view.width * sx,
      height = view.height * sy;
    ctx.save();
    ctx.translate(24, top);
    const frame = view.period && { ...view.period, left: view.x, top: view.y,
      right: view.x + view.width, bottom: view.y + view.height };
    if (frame) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, height);
      ctx.clip();
      ctx.scale(sx, sy);
      ctx.translate(-view.x, -view.y);
      const tx = world.width / base.width, ty = world.height / base.height;
      ctx.scale(tx, ty);
      ctx.fillStyle = ctx.createPattern(base, 'repeat');
      ctx.fillRect(view.x / tx - 1, view.y / ty - 1, view.width / tx + 2, view.height / ty + 2);
      ctx.restore();
    } else ctx.drawImage(
      base,
      (view.x / world.width) * base.width,
      (view.y / world.height) * base.height,
      (view.width / world.width) * base.width,
      (view.height / world.height) * base.height,
      0,
      0,
      width,
      height,
    );
    ctx.strokeStyle = '#345064';
    ctx.lineWidth = 1.7;
    ctx.strokeRect(0, 0, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();
    ctx.translate(-view.x * sx, -view.y * sy);
    ctx.scale(sx, sy);
    ctx.strokeStyle = '#8eaac080';
    ctx.lineWidth = 1.9 / sx;
    images(frame, 0, 0, world.width, world.height, (dx, dy) => {
      ctx.translate(dx, dy);
      ctx.stroke(contours);
      ctx.translate(-dx, -dy);
    });
    ctx.restore();
    ctx.translate(-view.x * sx, -view.y * sy);
    const u = nearest && projectDot(view, a.find((p) => p.id === nearest.a));
    const v = nearest && projectDot(view, b.find((p) => p.id === nearest.b));
    if (extent === 'neighbors') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(view.x * sx, view.y * sy, width, height);
      ctx.clip();
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([10, 8]);
      for (const point of [u, v]) {
        ctx.beginPath();
        ctx.arc(point.x * sx, point.y * sy, NEIGHBOR_RADIUS * sx, 0, Math.PI * 2);
        ctx.strokeStyle = point === u ? colorA : colorB;
        ctx.stroke();
      }
      ctx.restore();
    }
    const radius = extent === 'neighbors' ? 6 : a.length + b.length > 300 ? 3.2 : 5.5;
    let visible = 0;
    function dots(group, color) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      for (const raw of group) {
        const p = projectDot(view, raw);
        if (p.x < view.x || p.x > view.x + view.width || p.y < view.y || p.y > view.y + view.height) continue;
        visible++;
        ctx.moveTo(sx * p.x + radius, sy * p.y);
        ctx.arc(sx * p.x, sy * p.y, radius, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    // Keep the smaller group visible in shared patches.
    if (a.length >= b.length) {
      dots(a, colorA);
      dots(b, colorB);
    } else {
      dots(b, colorB);
      dots(a, colorA);
    }
    ctx.globalAlpha = 1;
    if (nearest) {
      ctx.beginPath();
      if (extent === 'neighbors') {
        for (const point of [u, v]) {
          ctx.moveTo(point.x * sx + 13, point.y * sy);
          ctx.arc(point.x * sx, point.y * sy, 13, 0, Math.PI * 2);
        }
      } else {
        const periodic = world.rules >= PERIODIC_RULES;
        const x = (u.x + (periodic ? nearestImage(v.x, u.x, world.width) : v.x)) / 2;
        const y = (u.y + (periodic ? nearestImage(v.y, u.y, world.height) : v.y)) / 2;
        const r = 16 / sx + nearest.distance / 2;
        const clip = periodic && { width: world.width, height: world.height,
          left: view.x, top: view.y, right: view.x + view.width, bottom: view.y + view.height };
        images(clip, x - r, y - r, x + r, y + r, (dx, dy) => {
          ctx.moveTo((x + dx + r) * sx, (y + dy) * sy);
          ctx.arc((x + dx) * sx, (y + dy) * sy, r * sx, 0, Math.PI * 2);
        });
      }
      ctx.strokeStyle = '#031521';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    el('rangeScale').textContent =
      Math.round(view.width).toLocaleString() +
      ' units across · ' +
      visible.toLocaleString() +
      ' of ' +
      (a.length + b.length).toLocaleString() +
      ' shown';
    if (nearest)
      el('rangeNote').textContent =
        (extent === 'neighbors'
          ? 'Dashed circles reach 100 units. Counts and percentages cover both whole forms. Closest pair '
          : 'The ring marks the closest pair, ') +
        nearest.distance.toFixed(1) +
        ' units apart.';
    ctx.restore();
  }

  function visit(button, form, group, id, joined) {
    const who = id ?? group[0].id;
    button.innerHTML = '<b>#' + form + '</b><span>' + group.length.toLocaleString() + ' living ↗</span>';
    button.title = 'Follow organism #' + who;
    const turnover = !pin ? '' : tick < pin.tick ? 'Before pin' : joined.toLocaleString() + ' joined since pin';
    if (turnover) {
      const note = document.createElement('small');
      note.textContent = turnover;
      button.append(note);
    }
    button.setAttribute(
      'aria-label',
      'Follow organism #' + who + ' from form #' + form + ', ' + group.length + ' living' +
        (turnover ? ', ' + turnover : ''),
    );
    button.onclick = () => follow(who);
  }

  function update() {
    if (!world || !panel.open || panel.hidden) return;
    const latest = world.divergence?.tick ?? 0;
    if (survey !== latest) {
      choices();
      survey = latest;
      tick = null;
    }
    const key = pin?.key ?? chooser.value;
    if (tick === world.tick && selection === key) return;
    tick = world.tick;
    const changed = selection !== key;
    selection = key;
    ids.hidden = key !== 'ids';
    el('rangeKeep').hidden = !ids.hidden;
    if (!ids.hidden) {
      members = observation = null;
      el('rangeResult').hidden = true;
      if (changed) {
        missing.hidden = false;
        missing.textContent = 'Find each form ID under Inheritance when inspecting an organism.';
      }
      return;
    }
    const comparison = rangeComparison(world, key, pin?.tick);
    const { listed, unknown } = comparison;
    ({ members, observation } = comparison);
    const { left, right, a, b } = members;
    pinButton.textContent = pin ? 'Unpin' : 'Pin pair';
    pinButton.disabled = !pin && (unknown || !a.length || !b.length);
    el('rangeStatus').textContent = pin
      ? 'Pinned at tick ' + pin.tick.toLocaleString() + (listed ? ' · In latest survey' : ' · Outside latest survey')
      : 'Keep comparing these IDs as the survey changes.';
    el('rangeResult').hidden = !observation;
    missing.hidden = !!observation;
    if (!observation) {
      if (unknown) missing.textContent = 'This frame has no form IDs. Living counts are unknown.';
      else if (!a.length || !b.length)
        missing.textContent =
          '#' + left + ' has ' + a.length.toLocaleString() + ' living. #' + right + ' has ' +
          b.length.toLocaleString() + ' living. A dormant seed could still hatch.';
      else missing.textContent = 'Outside the latest survey. Pin this pair to keep comparing it.';
      return;
    }
    const { overlap, nearA, nearB, nearest, sharedRegion } = observation;
    paint(a, b, nearest);
    mix.update(world, members, observation.neighbors);
    visit(visitA, left, a, nearest?.a, members.joinedA);
    visit(visitB, right, b, nearest?.b, members.joinedB);
    canvas.setAttribute(
      'aria-label',
      a.length +
        ' amber members of form #' +
        left +
        ' and ' +
        b.length +
        ' turquoise members of form #' +
        right +
        '. Each dot marks one living organism.',
    );
    if (pin && tick === pin.tick) pin.overlap = overlap;
    el('rangeStart').textContent = pin?.overlap == null ? '' : '· ' + percent(pin.overlap) + ' at pin';
    el('rangeOverlap').textContent = percent(overlap);
    el('rangeFill').style.width = overlap * 100 + '%';
    el('rangeNeighbors').replaceChildren(
      ...[nearA, nearB].map((n, i) => {
        const span = document.createElement('span');
        span.textContent = percent(n);
        span.title =
          'Share of form #' +
          (i ? right : left) +
          ' with a member of the other within ' +
          NEIGHBOR_RADIUS +
          ' units';
        return span;
      }),
    );
    el('rangeNeighbors').firstChild.after(' / ');
    both.hidden = !nearest;
    both.onclick = nearest ? () => track(nearest.a, nearest.b) : null;
    if (!nearest)
      el('rangeNote').textContent =
        (sharedRegion == null
          ? 'No region contains both forms.'
          : 'Both live in ' + world.regions.areas[sharedRegion].name + '.') +
        ' No neighbors within ' +
        NEIGHBOR_RADIUS +
        ' units.';
    el('rangeTime').textContent =
      'Positions at tick ' + tick.toLocaleString() + ' · Survey ' + survey.toLocaleString();
  }

  panel.ontoggle = update;
  chooser.onchange = () => {
    // The final option is the manual form, never a target of Next.
    next.disabled = chooser.options.length <= (chooser.value === 'ids' ? 1 : 2);
    update();
  };
  next.onclick = () => {
    if (pin || next.disabled) return;
    const count = chooser.options.length - 1;
    chooser.selectedIndex = chooser.value === 'ids' ? 0 : (chooser.selectedIndex + 1) % count;
    chooser.onchange();
  };
  pinButton.onclick = () => setPin(pin ? null : selection);
  ids.onsubmit = (event) => {
    event.preventDefault();
    const key = formKey(ids.elements.first.value, ids.elements.second.value);
    missing.hidden = false;
    if (!key) {
      missing.textContent = 'Enter two different numeric form IDs.';
      return;
    }
    if (world.hasFormIds === false && world.population.length) {
      missing.textContent = 'This frame has no form IDs. Living counts are unknown.';
      return;
    }
    const { a, b, left, right } = rangeMembers(world, key);
    if (!a.length || !b.length) {
      missing.textContent = 'No living members found for form #' + (!a.length ? left : right) + '.';
      return;
    }
    setPin(key);
    ids.reset();
  };
  canvas.onclick = (e) => {
    if (!observation) return;
    const box = canvas.getBoundingClientRect();
    const scale = (((canvas.width - 48) / view.width) * box.width) / canvas.width;
    const x = view.x + view.width / 2 + (e.clientX - box.left - box.width / 2) / scale;
    const y = view.y + view.height / 2 + (e.clientY - box.top - box.height / 2) / scale;
    const chosen = nearestDot(view, [members.a, members.b], x, y, 12 / scale);
    if (chosen !== null) follow(chosen);
  };
  function refresh(frame) {
    world = frame;
    panel.hidden = !pin && !world.rangePairs?.length && !(world.hasFormIds && world.population.length);
    update();
  }
  return {
    refresh,
    get first() { return first; },
    // Retain only the form ID. The chosen individual may die before the
    // observer visits a second population on the far side of the basin.
    choose(frame, id) {
      if (id === null || id === first) {
        first = null;
        return false;
      }
      if (first === null) {
        first = id;
        return false;
      }
      world = frame;
      panel.open = true;
      setPin(keyOf(first, id));
      return true;
    },
    reset() {
      world = base = contours = tick = survey = members = selection = view = observation = null;
      extent = 'world';
      first = pin = null;
      ids.reset();
      panel.open = false;
      panel.hidden = true;
      mix.reset();
      chooser.replaceChildren();
      canvas.width = 0;
    },
  };
}
