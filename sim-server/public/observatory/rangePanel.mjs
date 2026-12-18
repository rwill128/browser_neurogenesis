import { rangeMixView } from './rangeMixView.mjs';
import { regionContours } from './censusMap.mjs';
import { rangeCamera, nearestDot } from './rangeCamera.mjs';
import { compareRanges, NEIGHBOR_RADIUS } from './rangeStats.mjs';

const colorA = '#ffbd63',
  colorB = '#54e6d5';
const keyOf = (a, b) => a + '/' + b;
const percent = (n) =>
  n > 0 && n < 0.005 ? '<1%' : n < 1 && n >= 0.995 ? '>99%' : Math.round(n * 100) + '%';

// Keep survey comparisons distinct from today's living counts. Do not
// require the specimen chosen at the survey to have survived this long.
export function livingPairs(world) {
  const counts = new Map();
  for (const body of world.population) {
    const id = body.formId;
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

export function rangeMembers(world, key) {
  const [left, right] = key.split('/').map(Number);
  const a = [],
    b = [];
  for (const body of world.population) {
    const group = body.formId === left ? a : body.formId === right ? b : null;
    if (!group) continue;
    const { x, y } = body.getAveragePosition();
    group.push({ x, y, id: body.id, region: body.observation.regionId });
  }
  return { left, right, a, b };
}

// One small fixed background per open world. Use the actual region labels
// and depth, including in restored archives with irregular coastlines.
function geography(world) {
  const canvas = document.createElement('canvas');
  const w = (canvas.width = 810);
  const h = (canvas.height = Math.round((w * world.height) / world.width));
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(w, h);
  const field = world.textures.chemistry,
    n = world.fluid.size;
  for (let j = 0; j < h; j++) {
    const start = Math.floor(((j + 0.5) * n) / h) * n;
    for (let i = 0; i < w; i++) {
      const cell = start + Math.floor(((i + 0.5) * n) / w);
      const level = 1 - field[cell * 4 + 3] / 255;
      const offset = (j * w + i) * 4;
      pixels.data[offset] = 8 + level * 13;
      pixels.data[offset + 1] = 24 + level * 30;
      pixels.data[offset + 2] = 39 + level * 29;
      pixels.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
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
  let world, base, contours, tick, survey, members, selection, view, observation;
  const extents = [...el('rangeZoom').querySelectorAll('button')];
  const mix = rangeMixView(el('rangeMix'), () => {
    if (world && members && observation) mix.update(world.living, members, observation.neighbors);
  });
  let extent = 'world';
  for (const button of extents)
    button.onclick = () => {
      extent = button.dataset.extent;
      if (observation) paint(members.a, members.b, observation.nearest);
    };

  function choices() {
    const pairs = livingPairs(world);
    const desired = chooser.value;
    const options = pairs.map(({ a, b, key }) => new Option('Form #' + a + '  ×  #' + b, key));
    // A selection should never jump to a different pair without notice.
    if (desired && !pairs.some((p) => p.key === desired))
      options.unshift(new Option('#' + desired.replace('/', ' × #') + ' · unavailable', desired));
    chooser.replaceChildren(...options);
    if (desired) chooser.value = desired;
    next.disabled = chooser.options.length < 2;
  }

  function paint(a, b, nearest) {
    if (!base) {
      base = geography(world);
      contours = regionContours(world);
      canvas.width = base.width;
      canvas.height = base.height;
    }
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
    ctx.drawImage(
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
    ctx.stroke(contours);
    ctx.restore();
    ctx.translate(-view.x * sx, -view.y * sy);
    const u = nearest && a.find((p) => p.id === nearest.a);
    const v = nearest && b.find((p) => p.id === nearest.b);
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
      for (const p of group) {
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
        ctx.arc(
          ((u.x + v.x) * sx) / 2,
          ((u.y + v.y) * sy) / 2,
          16 + (nearest.distance * sx) / 2,
          0,
          Math.PI * 2,
        );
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

  function visit(button, form, group, id) {
    const who = id ?? group[0].id;
    button.innerHTML = '<b>#' + form + '</b><span>' + group.length.toLocaleString() + ' living ↗</span>';
    button.title = 'Follow organism #' + who;
    button.setAttribute(
      'aria-label',
      'Follow organism #' + who + ' from form #' + form + ', ' + group.length + ' living',
    );
    button.onclick = () => follow(who);
  }

  function update() {
    if (!world || !panel.open || panel.hidden) return;
    if (survey !== world.divergence.tick) {
      choices();
      survey = world.divergence.tick;
    }
    if (tick === world.tick && selection === chooser.value) return;
    tick = world.tick;
    selection = chooser.value;
    members = rangeMembers(world, selection);
    const { left, right, a, b } = members;
    const result = (observation = compareRanges(a, b, true));
    const available = !!result && world.rangePairs.some(([l, r]) => l === left && r === right);
    el('rangeResult').hidden = !available;
    el('rangeMissing').hidden = available;
    if (!available) {
      el('rangeMissing').textContent = !result
        ? 'This pair no longer has two living groups.'
        : 'This pair no longer qualifies at the latest survey. Choose another pair.';
      return;
    }
    const { overlap, nearA, nearB, nearest, sharedRegion } = result;
    paint(a, b, nearest);
    mix.update(world.living, members, observation.neighbors);
    visit(visitA, left, a, nearest?.a);
    visit(visitB, right, b, nearest?.b);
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
  chooser.onchange = update;
  next.onclick = () => {
    chooser.selectedIndex = (chooser.selectedIndex + 1) % chooser.options.length;
    update();
  };
  canvas.onclick = (e) => {
    if (!members) return;
    const box = canvas.getBoundingClientRect();
    const scale = (((canvas.width - 48) / view.width) * box.width) / canvas.width;
    const x = view.x + view.width / 2 + (e.clientX - box.left - box.width / 2) / scale;
    const y = view.y + view.height / 2 + (e.clientY - box.top - box.height / 2) / scale;
    const chosen = nearestDot(view, [members.a, members.b], x, y, 12 / scale);
    if (chosen !== null) follow(chosen);
  };
  return {
    refresh(view) {
      world = view;
      panel.hidden = !world.rangePairs?.length;
      update();
    },
    reset() {
      world = base = contours = tick = survey = members = selection = view = observation = null;
      extent = 'world';
      panel.open = false;
      panel.hidden = true;
      mix.reset();
      chooser.replaceChildren();
      canvas.width = 0;
    },
  };
}
