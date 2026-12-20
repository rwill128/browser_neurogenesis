import { OPENING_RULES, deepOpening, dimOpening, validOpening } from './seedOpening.mjs';

const amount = x => !x ? '0' : x < .005 ? '&lt;0.01' : x.toFixed(2);
const pct = x => !x ? '0%' : x < .0005 ? '&lt;0.1%' : (100*x).toFixed(1)+'%';

// Use the original measured site, never today's view of the seabed.
export function openingPanel(q, tick) {
  if (!validOpening(q) || !Number.isSafeInteger(tick)) return '';
  const paid = q.paid > 0;
  const finding = !q.collectors ? 'The embryo had no light collectors. Its reserve paid the full cost.' :
    !paid ? 'Light gathered while waiting covered the full cost. The reserve stayed intact.' :
    q.work > q.limit ? 'The reserve alone could not cover this opening within the inherited limit.' :
    q.solar ? 'Light gathered earlier reduced the amount drawn from the reserve.' :
      'The collectors supplied no work. The reserve covered this opening.';
  const site = deepOpening(q) ? 'Deep water' : q.depth <= .45 ? 'Shelf' : 'Slope';
  return `<div class="seed-opening" id="seedOpening">
    <div class="sectionhead"><h3>At sprouting</h3><small>Tick ${tick.toLocaleString()}</small></div>
    <div class="opening-site">
      <span>${site}<b>${q.depth.toFixed(3)}</b></span>
      <span>Light<b>${pct(q.light)}</b></span>
      <span>Nutrients<b>${q.nutrient.toFixed(3)}</b></span>
    </div>
    <div class="reading"><span>Opening cost · ${q.cells} cells</span><b>${amount(q.work)}</b></div>
    <div class="opening-bar" aria-hidden="true"><i style="width:${q.solar/q.work*100}%"></i></div>
    <div class="opening-split"><span>Light <b>${amount(q.solar)}</b></span><span>Reserve <b>${amount(q.paid)}</b></span></div>
    <div class="reading"><span>Limit from reserve</span><b>${amount(q.limit)}</b></div>
    <div class="reading"><span>Energy left</span><b>${amount(q.before)} → ${amount(q.before-q.paid)}</b></div>
    <p>${finding}</p>
  </div>`;
}

// A census of survivors. Membership uses the sprouting site and newborn
// light, independent of movement, subsequent tissue loss or camera position.
export function livingSprouts(w) {
  if (!(w.rules >= OPENING_RULES)) return '';
  let total=0, dim=0, deep=0, old=0;
  for (const b of w.population) {
    if (b.pollenParentId == null) continue;
    total++;
    const q=b.observation.opening;
    if (b.dimSprout ?? dimOpening(q)) dim++;
    if (b.deepSprout ?? deepOpening(q)) {
      deep++;
      if (b.absoluteAgeTicks >= 600) old++;
    }
  }
  if (!total) return '';
  return `<div class="seed-stock"><h3>Alive from seed · ${total.toLocaleString()}</h3>
    <div class="reading"><span>Sprouted below 8% light</span><b>${dim}</b></div>
    <div class="reading"><span>Sprouted in deep water</span><b>${deep}</b></div>
    ${deep ? `<div class="reading"><span>Of those, age 600+ ticks</span><b>${old}</b></div>` : ''}
    <p>These groups can overlap. They describe where living animals started, even if they have since moved.</p>
  </div>`;
}
