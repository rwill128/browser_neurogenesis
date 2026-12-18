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
  const labels = world.regions.labels,
    field = world.textures.chemistry,
    n = world.fluid.size;
  const rows = new Int32Array(w).fill(-1);
  for (let j = 0; j < h; j++) {
    const start = Math.floor(((j + 0.5) * n) / h) * n;
    let prev = -1;
    for (let i = 0; i < w; i++) {
      const cell = start + Math.floor(((i + 0.5) * n) / w);
      const region = labels[cell];
      const edge = (i && prev !== region) || (j && rows[i] !== region);
      const level = 1 - field[cell * 4 + 3] / 255;
      const offset = (j * w + i) * 4;
      pixels.data[offset] = edge ? 61 : 8 + level * 13;
      pixels.data[offset + 1] = edge ? 87 : 24 + level * 30;
      pixels.data[offset + 2] = edge ? 105 : 39 + level * 29;
      pixels.data[offset + 3] = 255;
      prev = rows[i] = region;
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
  let world, base, tick, survey, members, selection;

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
      canvas.width = base.width;
      canvas.height = base.height;
    }
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0a1724';
    ctx.fillRect(0, 0, base.width, base.height);
    const sx = (base.width - 48) / world.width,
      sy = sx;
    const top = (base.height - world.height * sy) / 2;
    ctx.save();
    ctx.translate(24, top);
    ctx.drawImage(base, 0, 0, world.width * sx, world.height * sy);
    ctx.strokeStyle = '#345064';
    ctx.lineWidth = 1.7;
    ctx.strokeRect(0, 0, world.width * sx, world.height * sy);
    const radius = a.length + b.length > 300 ? 3.2 : 5.5;
    function dots(group, color) {
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      for (const p of group) {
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
      const u = a.find((p) => p.id === nearest.a),
        v = b.find((p) => p.id === nearest.b);
      ctx.beginPath();
      ctx.arc(
        ((u.x + v.x) * sx) / 2,
        ((u.y + v.y) * sy) / 2,
        16 + (nearest.distance * sx) / 2,
        0,
        Math.PI * 2,
      );
      ctx.strokeStyle = '#031521';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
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
    const result = compareRanges(a, b);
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
    el('rangeNote').textContent = nearest
      ? 'The ring marks the closest pair, ' + nearest.distance.toFixed(1) + ' units apart.'
      : (sharedRegion == null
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
    const scale = (((canvas.width - 48) / world.width) * box.width) / canvas.width;
    let distance2 = 12 * 12,
      chosen = null;
    for (const group of [members.a, members.b])
      for (const p of group) {
        const dx = (p.x - world.width / 2) * scale + box.width / 2 - (e.clientX - box.left);
        const dy = (p.y - world.height / 2) * scale + box.height / 2 - (e.clientY - box.top);
        const d = dx * dx + dy * dy;
        if (d < distance2) {
          chosen = p.id;
          distance2 = d;
        }
      }
    if (chosen !== null) follow(chosen);
  };
  return {
    refresh(view) {
      world = view;
      panel.hidden = !world.rangePairs?.length;
      update();
    },
    reset() {
      world = base = tick = survey = members = selection = null;
      panel.open = false;
      panel.hidden = true;
      chooser.replaceChildren();
      canvas.width = 0;
    },
  };
}
