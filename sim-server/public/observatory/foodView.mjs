import { foodDetail } from './foodHistory.mjs';
import { RECEPTOR_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { MIN_RESPONSE } from '../full-sim/js/classes/photoreceptor.mjs';

const count = n => Number.isSafeInteger(n) && n >= 0;
const valid = (r,tick) => {
  if (!r || ![r.since,r.seen,r.prior,r.same,r.unseen].every(count) || r.since >= tick ||
      r.same + r.prior > r.seen || !r.seen && !r.unseen) return false;
  const a = r.last;
  if (!r.prior) return a === undefined;
  return a && count(a.sight) && count(a.bite) && r.since < a.sight && a.sight < a.bite && a.bite <= tick &&
    typeof a.detritus === 'boolean' && Number.isFinite(a.amount) && a.amount > 0 &&
    Number.isFinite(a.light) && a.light > 0 && a.light <= 1 &&
    Number.isFinite(a.signal) && a.signal >= MIN_RESPONSE && a.signal <= 1;
};

const amt = n => n < .01 ? '&lt;0.01' : n.toFixed(2);
const percent = n => (n < .0001 ? '&lt;0.01' : (100*n).toFixed(n < .01 ? 2 : 1)) + '%';
const signed = n => Math.abs(n) < .005 ? '0' : (n < 0 ? '−' : '+') + Math.abs(n).toFixed(2);

// The gap is center to center. Use a common map scale and only the two
// sampled endpoints. A held shape in a current can still move a long way.
function diagram(m, w) {
  if (!m) return '';
  const {x,y,mx,my,fx,fy,mouth,food} = m;
  const limit = Math.hypot(w.width,w.height);
  if (![x,y,mx,my,fx,fy,mouth,food].every(n => Number.isFinite(n) && Math.abs(n) <= limit)) return '';
  const a = Math.hypot(x,y), b = Math.hypot(fx-mx,fy-my);
  if (Math.abs(a-b-mouth-food) > 1e-6) return '';
  const loX = Math.min(0,x,mx,fx), loY = Math.min(0,y,my,fy);
  const width = Math.max(0,x,mx,fx)-loX, height = Math.max(0,y,my,fy)-loY;
  const scale = Math.min(108/Math.max(.1,width),96/Math.max(.1,height));
  const at = (x,y) => [(68+scale*(x-loX-width/2)).toFixed(2),(64+scale*(y-loY-height/2)).toFixed(2)];
  const green = '#77ebce', gold = '#ffcb74';
  function move(p,q,color) {
    return `<path d="M${p}L${q}" stroke="${color}" stroke-width="2" stroke-dasharray="3 2"/>
      <circle cx="${p[0]}" cy="${p[1]}" r="5" fill="#0b1522" stroke="${color}" stroke-width="2"/>
      <circle cx="${q[0]}" cy="${q[1]}" r="4" fill="${color}" stroke="#091722"/>`;
  }
  return `<figure class="contact-diagram">
    <svg viewBox="0 0 288 128" role="img" aria-label="Distance closed by the mouth ${signed(mouth)}, by the food ${signed(food)} world units">
      <path d="M136 12v104" stroke="#24394d"/>
      ${move(at(0,0),at(mx,my),green)}${move(at(x,y),at(fx,fy),gold)}
      <text x="148" y="24" fill="#b5c7d9">Distance closed</text>
      <g fill="${green}"><text x="148" y="52">Mouth</text><text x="275" text-anchor="end" y="52">${signed(mouth)}</text></g>
      <g fill="${gold}"><text x="148" y="75">Food</text><text x="275" text-anchor="end" y="75">${signed(food)}</text></g>
      <text x="148" y="105" fill="#cfdded">Gap ${a.toFixed(1)} → ${b.toFixed(1)}</text>
    </svg>
    <figcaption>Open circles mark first sight. Solid dots mark the first bite. Negative values widened the gap. Currents can move both.</figcaption>
  </figure>`;
}

export function foodPanel(w, body, reading) {
  if (!(w.rules >= RECEPTOR_RULES) || !w.living.has(body.id)) return '';
  const r = w.buffers ? w.selectedId === body.id && w.foodHistory : foodDetail(w,body);
  if (!valid(r,w.tick)) return '';
  const a = r.last;
  const lead = a ? a.bite-a.sight : 0;
  const match = a ? `<div class="sectionhead"><h3>${a.detritus ? 'Remains' : 'Plankton'} · t${a.bite.toLocaleString()}</h3>
    <small>${lead} tick${lead===1?'':'s'} after sight</small></div>
    ${diagram(a.motion,w)}
    ${reading('Light → eye signal at sight',percent(a.light)+' → '+percent(a.signal))}
    ${reading('First bite',amt(a.amount)+' energy')}` : '';
  return `<section class="block food-history">
    <div class="sectionhead"><h2>Loose food</h2><small>Since t${r.since.toLocaleString()}</small></div>
    ${reading('Particles seen',r.seen.toLocaleString())}
    ${reading('Eaten on a later tick',r.prior.toLocaleString())}
    ${reading('Eaten on first sight',r.same.toLocaleString())}
    ${reading('Eaten with no sighting',r.unseen.toLocaleString())}
    <p>Each particle counts once. Sightings count up to the first bite and require an active brain.</p>
    ${match}
  </section>`;
}
