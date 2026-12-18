import { PERIODIC_RULES, wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { lineImages } from './viewImages.mjs';
import { validBite } from './seedDiet.mjs';
import { bankSummary } from './bankArrivals.mjs';
import { validJourney } from './seedJourney.mjs';

const gold = '#ffda86',
  mint = '#79f0ca',
  blue = '#9fcaff';
const distance = (u, v) => Math.hypot(v.x - u.x, v.y - u.y);
function units(n) {
  return n === 0 ? '0' : n < 0.1 ? '&lt;0.1' : n.toFixed(1);
}
export function journeySites(world, body) {
  const j = body?.observation?.journey;
  if (!j || !validJourney(j, world.tick)) return;
  const site = (tick, k) => ({ tick: j[tick], x: j[k], y: j[k + 1] });
  const stops = [site(0, 1), site(3, 4), site(3, 6), site(8, 9), site(12, 13)];
  return stops.every((p) => Number.isFinite(Math.fround(p.x)) && Number.isFinite(Math.fround(p.y)))
    ? stops
    : undefined;
}

const seconds = (value) => Number(value.toFixed(value < 1 ? 2 : 1)) + ' s';
const duration = (value) => {
  if (!Number.isFinite(value) || value < 0) return '—';
  const t = Math.round(value);
  if (t < 60) return seconds(value);
  return (t >= 3600 ? Math.floor(t / 3600) + ' h ' : '') +
    Math.floor(t / 60) % 60 + ' min ' + (t % 60) + ' s';
};
const row = (label, text) => `<div class="reading"><span>${label}</span><b>${text}</b></div>`;

export function seedStock({ stats, stock }) {
  if (!stock) return '';
  const { afloat, resting, oldest } = stock;
  const count = afloat + resting;
  if (!count && !stats.germinated) return '';
  const pct = count ? 100 * afloat / count : 0;
  return `<div class="seed-stock">
    <h3>Dormant seeds</h3>
    <div class="journey-dist"><span>Afloat <b>${afloat.toLocaleString()}</b></span>
    <span>Resting <b>${resting.toLocaleString()}</b></span></div>
    ${count ? `<div class="seed-share" aria-hidden="true"><i style="width:${pct}%"></i></div>` : ''}
    ${count ? row('Oldest dormant seed', duration(oldest)) : ''}
    ${stats.oldestAtSprout > 0 ? row('Longest wait to sprout', duration(stats.oldestAtSprout)) : ''}
    <p>Drift and rest cost no energy. The parents supply the reserve when the seed forms.</p>
  </div>`;
}

export function seedTraits(traits) {
  if (!traits || ![traits.buoyant, traits.response, traits.ready, traits.light].every(Number.isFinite)) return '';
  return `<section class="block seed-traits">
    <div class="sectionhead"><h2>Seed traits</h2><small>Heritable</small></div>
    ${row('Can float for up to', seconds(traits.buoyant))}
    ${row('Halfway to current speed', seconds(traits.response * Math.LN2))}
    ${row('Roots ready at', seconds(traits.ready))}
    ${row('Minimum light', traits.light.toFixed(3))}
    <p>Once ready, a seed can take root in passing. When it sinks, it can wait for light, nutrients and room.</p>
  </section>`;
}

export function journeyPanel(world, body, pin) {
  const sites = journeySites(world, body);
  if (!sites) return '';
  const [release, contact, seed, land, sprout] = sites,
    o = body.observation;
  const attempts = o.journey[11];
  const bite = o.seedBite;
  const bitten = validBite(bite, o.journey, sprout.tick - 1, bite?.remaining);
  const lost = bitten ? bite.provision - bite.remaining : 0;
  const energy = n => n < 0.01 ? '&lt;0.01' : String(+n.toFixed(2));
  const gap = world.rules >= PERIODIC_RULES
    ? (a, b) => Math.hypot(wrapDelta(b.x - a.x, world.width), wrapDelta(b.y - a.y, world.height))
    : distance;
  const after = gap(land, sprout);
  const region = (p) => world.regions.regionAt(p.x, p.y).name;
  const name = (p) => p.tick.toLocaleString('en-US');
  const event = (
    p,
    title,
    color,
    detail,
  ) => `<div class="journey-event" style="--tone:${color}"><time>${name(p)}</time>
   <span><b>${title}</b><small>${detail}</small></span></div>`;
  let meal = '';
  if (bitten) {
    const label = 'First bite by #' + bite.eater;
    const link = world.living?.has(bite.eater)
      ? `<button class="journey-feeder" data-body="${bite.eater}" title="Inspect #${bite.eater}">${label} ↗</button>`
      : label;
    meal = event(bite, link, '#ffb088', bite.tick < land.tick ? 'While afloat' : 'On the bed');
  }
  return `<section class="block journey"><div class="sectionhead"><h2>Seed journey</h2><small>${(sprout.tick - release.tick).toLocaleString('en-US')} ticks</small></div>
 ${bankSummary(world,body)}
 <div class="journey-events">
 ${event(release, 'Pollen from #' + o.donor, gold, region(release))}
 ${event(seed, 'Seed from #' + o.parent, mint, region(seed))}
 ${bitten && bite.tick < land.tick ? meal : ''}
 ${event(land, 'First landing', blue, region(land))}
 ${bitten && bite.tick >= land.tick ? meal : ''}
 ${event(sprout, 'Sprouted', mint, attempts === 1 ? 'First attempt' : attempts + ' attempts')}
 </div>
 ${bitten ? `<p>Bites took ${energy(lost)} energy in total. The seed sprouted with ${energy(bite.remaining)} of its original ${energy(bite.provision)}.</p>` : ''}
 <div class="journey-dist"><span>Pollen <b>${units(gap(release, contact))}</b></span><span>Seed <b>${units(gap(seed, land))}</b></span></div>
 <div class="journey-dist"><span>Afloat <b>${duration((land.tick - seed.tick) / 60)}</b></span><span>Resting <b>${duration((sprout.tick - land.tick) / 60)}</b></span></div>
 <p>Straight-line displacement in world units. ${after ? 'After landing the seed shifted ' + units(after) + ' units before sprouting in ' + region(sprout) + '.' : sprout.tick === land.tick ? 'It took root on landing.' : 'It sprouted at the landing site.'}</p>
 <button class="secondary" type="button" data-journey aria-pressed="${pin === 'journey'}">${pin === 'journey' ? 'Return to organism' : 'Show sites in world'}</button></section>`;
}

function label(stops, p, text, color, width, height) {
  // Put labels near the event without moving the event itself. Try several
  // sides so close or coincident sites can still be read on a narrow phone.
  const w = 14 + text.length * 6.8,
    h = 24;
  let best,
    score = Infinity;
  for (const dy of [-40, 16, -70, 46, -100, 76]) {
    for (const dx of [-w / 2, 14, -w - 14]) {
      const x = Math.max(6, Math.min(width - w - 6, p.x + dx)),
        y = Math.max(56, Math.min(height - 96, p.y + dy));
      let cost = Math.hypot(x + w / 2 - p.x, y + h / 2 - p.y);
      for (const box of stops)
        if (x < box.x + box.w + 4 && x + w + 4 > box.x && y < box.y + box.h + 4 && y + h + 4 > box.y)
          cost += 1000;
      if (cost < score) {
        score = cost;
        best = { x, y, w, h };
      }
    }
  }
  const { x, y } = best;
  stops.push(best);
  return `<g><path d="M${p.x} ${p.y}L${x + w / 2} ${y + h / 2}" stroke="${color}" stroke-opacity=".64"/>
   <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#081621" fill-opacity=".95" stroke="${color}" stroke-opacity=".6"/>
   <text x="${x + w / 2}" y="${y + 16}" text-anchor="middle" fill="${color}">${text}</text></g>`;
}

// The water keeps running. Only the five historical positions are marked.
export function journeyPlot(el) {
  let previous;
  const svg = el.querySelector('svg');
  return function plot(world, body, camera, active) {
    const sites = active && journeySites(world, body);
    if (!sites) {
      if (previous) {
        el.hidden = true;
        svg.replaceChildren();
        previous = null;
      }
      return;
    }
    const { w, h, x, y, z } = camera.view;
    const key = [body.id, w, h, x, y, z, ...body.observation.journey].join();
    if (key === previous) return;
    previous = key;
    const positions = sites.map((p) => camera.screenPos(p));
    const [a, b, c, d, e] = positions;
    const line = (p, q, tone) => {
      let path = '';
      lineImages(world, camera.view, p, q, (a, b) => {
        path += `<path d="M${a.x} ${a.y}L${b.x} ${b.y}" fill="none" stroke="${tone}" stroke-width="2.5" stroke-dasharray="6 5"/>`;
      });
      return path;
    };
    const mark = (p, color, r) =>
      `<circle cx="${p.x}" cy="${p.y}" r="${r}" stroke="${color}" stroke-width="2.5" fill="#081621" fill-opacity=".76"/>`;
    const boxes = positions.map((p) => ({ x: p.x - 9, y: p.y - 9, w: 18, h: 18 }));
    const tags = [];
    const tag = (p, text, color) => {
      if (p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h) tags.push(label(boxes, p, text, color, w, h));
    };
    tag(a, 'Pollen · ' + sites[0].tick, gold);
    tag(c, 'Seed · ' + sites[2].tick, mint);
    if (distance(d, e) > 20) tag(d, 'Landed · ' + sites[3].tick, blue);
    tag(e, 'Sprouted · ' + sites[4].tick, mint);
    svg.innerHTML =
      line(a, b, gold) +
      line(c, d, mint) +
      line(d, e, blue) +
      tags.join('') +
      mark(a, gold, 6) +
      mark(c, mint, 6) +
      mark(b, gold, 3) +
      mark(d, blue, 9) +
      mark(e, mint, 4);
    el.hidden = false;
  };
}
