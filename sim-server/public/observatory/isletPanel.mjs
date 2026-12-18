import { isletOverlay } from './isletOverlay.mjs';
import { isletSnapshot, islandResidents, frameIsland } from './isletSurvey.mjs';

const num = (n) => n.toLocaleString('en-US');
const label = (id) => (id > 0 ? 'bank ' + id : 'S' + -id);
function route(b) {
  const a = [];
  if (b.pollen) a.push('Pollen from ' + label(b.pollen));
  if (b.seed) a.push('Seed from ' + label(b.seed));
  return a.join(' · ');
}

export function islandLink(world, body) {
  // Only small-island members are present in this sparse list. Never
  // construct a whole-world report just to inspect one animal.
  if (world.islets) {
    for (const { id, members } of world.islets.rows) {
      for (let j = 0; j < members.length; j += 3) {
        if (world.population[members[j]]?.id !== body.id) continue;
        return link(id, route({ seed: members[j + 1], pollen: members[j + 2] }));
      }
    }
  } else if (world.referenceBanks?.small) {
    const { x, y } = body.getAveragePosition();
    const id = -world.referenceBanks.patchAt(x, y);
    if (id > 0) return link(id, '');
  }
  return '';
  function link(id, origin) {
    return (
      `<button type="button" class="islet-link" data-island="${id}">Island S${id} · View residents ↗</button>` +
      (origin ? `<small>${origin}</small>` : '')
    );
  }
}

function paint(canvas, data, chosen) {
  const { shape, residents, ties } = data;
  const ctx = canvas.getContext('2d');
  const width = canvas.width,
    height = canvas.height;
  const scale = Math.min((width - 82) / shape.width, (height - 74) / shape.height);
  const left = (width - shape.width * scale) / 2,
    top = (height - shape.height * scale) / 2;
  const X = (b) => left + b.x * scale,
    Y = (b) => top + b.y * scale;
  ctx.fillStyle = '#0a1c2b';
  ctx.fillRect(0, 0, width, height);
  const ink = ctx.createLinearGradient(0, 0, width, height);
  ink.addColorStop(0, '#174051');
  ink.addColorStop(1, '#246263');
  ctx.fillStyle = ink;
  for (const [x, y, w, h] of shape.rects)
    ctx.fillRect(
      Math.round(left + x * scale),
      Math.round(top + y * scale),
      Math.round(left + (x + w) * scale) - Math.round(left + x * scale),
      Math.round(top + (y + h) * scale) - Math.round(top + y * scale),
    );
  for (const [a, b] of ties) {
    ctx.strokeStyle = b.previous === a && b.linked ? '#76efd2' : '#a4c7dac4';
    ctx.lineWidth = b.previous === a && b.linked ? 5 : 2;
    ctx.beginPath();
    ctx.moveTo(X(a), Y(a));
    ctx.lineTo(X(b), Y(b));
    ctx.stroke();
  }
  function dot(b) {
    const x = X(b),
      y = Y(b);
    const ring = (r, color, size) => {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.stroke();
    };
    if (b.id === chosen) ring(26, '#fff', 3);
    if (b.seed || b.pollen) ring(17, '#ffce77', 4);
    ring(10, '#081a23', 5);
    ctx.fillStyle = b.linked ? '#69f2c9' : '#acd2fa';
    ctx.fill();
  }
  for (const b of residents) if (b.id !== chosen) dot(b);
  const target = residents.find((b) => b.id === chosen);
  if (target) dot(target);
  const bar = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].filter((v) => v * scale < width * 0.23).at(-1);
  if (bar) {
    const x = width - 27 - bar * scale,
      y = height - 25;
    ctx.fillStyle = '#d1e6ee';
    ctx.fillRect(x, y, bar * scale, 3);
    ctx.font = '26px system-ui';
    ctx.textAlign = 'right';
    ctx.fillText(String(bar) + ' units', width - 27, y - 11);
  }
  return (e) => {
    const box = canvas.getBoundingClientRect(),
      sx = width / box.width,
      sy = height / box.height;
    const x = (e.clientX - box.left) * sx,
      y = (e.clientY - box.top) * sy;
    let dist = 18 * sx,
      id = null;
    for (const b of residents) {
      const d = Math.hypot(X(b) - x, Y(b) - y);
      if (d < dist) {
        dist = d;
        id = b.id;
      }
    }
    return id;
  };
}

export function isletPanel(getWorld, visit, follow) {
  const overlay = isletOverlay();
  const el = (id) => document.getElementById(id);
  const panel = el('islets'),
    picker = el('isletSelect'),
    target = el('isletBody'),
    canvas = el('isletMap');
  let island, chosen, data, hit, last, menu, people;
  function choose(id) {
    const b = data?.residents.find((r) => r.id === id);
    if (!b) return;
    chosen = id;
    target.value = String(id);
    el('isletJourney').textContent = [num(b.age) + ' ticks old', route(b)].filter(Boolean).join(' · ');
    hit = paint(canvas, data, id);
  }
  function refresh(force = false) {
    const w = getWorld();
    if (!w) return;
    panel.hidden = !(w.islets || w.referenceBanks?.small);
    if (panel.hidden || !panel.open) return;
    if (!force && last === (w.version ?? w.tick)) return;
    last = w.version ?? w.tick;
    const report = isletSnapshot(w);
    if (!report) return;
    const { total, rows } = report;
    el('isletTotal').textContent = num(rows.length) + ' of ' + num(total) + ' occupied';
    if (island == null) island = rows[0]?.id;
    const row = rows.find((r) => r.id === island);
    const key = rows.map((r) => r.id + '-' + r.members.length).join('/') + '@' + island;
    if (key !== menu) {
      const options = rows.map(
        (r) => new Option('Island S' + r.id + ' · ' + num(r.members.length / 3) + ' living', r.id),
      );
      if (!row && island != null) options.unshift(new Option('Island S' + island + ' · empty', island));
      picker.replaceChildren(...options);
      picker.value = String(island);
      picker.disabled = !options.length;
      menu = key;
    }
    data = row ? islandResidents(w, row) : null;
    el('isletContent').hidden = !data;
    el('visitIslet').disabled = !data;
    el('isletEmpty').hidden = !!data;
    if (!data) return;
    const { residents, shape, arrivals, median, family } = data;
    el('isletArea').textContent = num(Math.round(shape.area)) + ' units²';
    el('isletAge').textContent = num(median) + ' ticks';
    el('isletArrivals').textContent = num(arrivals) + ' of ' + num(residents.length);
    el('isletFamily').textContent = family.length
      ? num(family.length) + ' generations together'
      : 'No resident parent–child pair';
    const links = el('isletRelatives');
    const chain = family.join('/');
    if (links.dataset.chain !== chain) {
      links.dataset.chain = chain;
      links.replaceChildren(
        ...family.map((id) => {
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = '#' + id;
          button.dataset.resident = id;
          button.title = 'Locate #' + id + ' on the island';
          return button;
        }),
      );
    }
    const ids = residents.map((r) => r.id).join('/');
    if (people !== ids) {
      people = ids;
      target.replaceChildren(
        ...residents.map((b) => new Option('#' + b.id + (b.seed || b.pollen ? ' · arrival' : ''), b.id)),
      );
    }
    choose(
      residents.find((b) => b.id === chosen)?.id ??
        residents.find((b) => b.seed || b.pollen)?.id ??
        residents[0].id,
    );
  }
  panel.ontoggle = () => (panel.open ? refresh(true) : overlay.close());
  picker.onchange = () => {
    overlay.close();
    island = Number(picker.value);
    chosen = null;
    refresh(true);
  };
  target.onchange = () => choose(Number(target.value));
  canvas.onclick = (e) => choose(hit?.(e));
  el('isletRelatives').onclick = (e) => choose(Number(e.target.closest('button')?.dataset.resident));
  el('visitIslet').onclick = () => {
    refresh(true);
    if (data) {
      overlay.open(island, data.shape, getWorld());
      visit(frameIsland(data.shape));
    }
  };
  el('followIslet').onclick = () => {
    const id = chosen;
    refresh(true);
    if (data && id === chosen) follow(id);
    else follow(null);
  };
  return {
    refresh,
    show(id, body) {
      island = id;
      chosen = body;
      panel.open = true;
      refresh(true);
      if (data && chosen === body) {
        overlay.open(island, data.shape, getWorld());
        visit(frameIsland(data.shape));
      }
      panel.scrollIntoView({ block: 'center' });
    },
    draw(world, camera, active) {
      overlay.draw(world, camera, data ? chosen : null, active && !panel.hidden && panel.open);
    },
    reset() {
      overlay.close();
      panel.open = false;
      island = chosen = data = hit = last = menu = people = null;
    },
  };
}
