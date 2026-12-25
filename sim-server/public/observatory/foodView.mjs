import { mealMotor } from './mealWindow.mjs';
import { usesRhythm } from './adaptiveView.mjs';
import { BEARING_THRESHOLD, BEARING_WINDOW, BITE_MARK_TICKS, foodDetail } from './foodHistory.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { RECEPTOR_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { MIN_RESPONSE } from '../full-sim/js/classes/photoreceptor.mjs';
import { UPTAKE_RULES, uptakeSignal } from '../full-sim/js/classes/uptake.mjs';
import { BEARING_RULES } from '../full-sim/js/classes/pressureBearing.mjs';
import { touchPose } from './touchPose.mjs';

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
const percent = n => (n === 0 ? '0' : n < .0001 ? '&lt;0.01' : (100*n).toFixed(n < .01 ? 2 : 1)) + '%';
const signed = n => Math.abs(n) < .005 ? '0' : (n < 0 ? '−' : '+') + Math.abs(n).toFixed(2);

// The gap is center to center. Use a common map scale and only the two
// sampled endpoints. A held shape in a current can still move a long way.
function diagram(m, w, showClearance) {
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
    <figcaption>${showClearance ? 'Gap measures center to center. Open circles mark first sight, solid dots the first bite.' :
      'Open circles mark first sight. Solid dots mark the first bite.'} Negative values widened the gap. Currents can move both.</figcaption>
  </figure>`;
}

const positive = n => count(n) && n > 0;
const fraction = n => Number.isFinite(n) && n >= 0 && n <= 1;

// Recorded numbers are observations at the decision, not indices into the
// current body. Growth, injury or a new brain may since have changed the mesh.
function validBearing(r, tick) {
  const a = r.bearing;
  if (!a || !positive(r.compared) || r.compared > r.seen || !count(r.changed) || r.changed > r.compared ||
      !count(a.tick) || a.tick <= r.since || a.tick > tick ||
      ![a.eye,a.eyes,a.cell,a.motors].every(positive) || !mealMotor(a) ||
      typeof a.detritus !== 'boolean' || !fraction(a.signal) || a.signal < MIN_RESPONSE ||
      !fraction(a.actual) || !fraction(a.reversed) ||
      ![a.direction,a.angle,a.reversedAngle,a.shift].every(Number.isFinite) ||
      Math.abs(a.direction) > Math.PI || a.shift < 0 || a.shift > 2 + 1e-12 ||
      (a.shift >= BEARING_THRESHOLD && !r.changed) ||
      (a.bite !== undefined && (!count(a.bite) || a.bite < a.tick || a.bite > tick ||
        !Number.isFinite(a.amount) || a.amount <= 0 ||
        !(a.bite === a.tick ? r.same : r.prior)))) return false;
  const gap = Math.hypot(a.actual * Math.cos(a.angle) - a.reversed * Math.cos(a.reversedAngle),
    a.actual * Math.sin(a.angle) - a.reversed * Math.sin(a.reversedAngle));
  return Math.abs(gap - a.shift) < 1e-9;
}

function history(w, body) {
  return w.buffers ? w.selectedId === body.id && w.foodHistory : foodDetail(w,body);
}

export function foodMark(w, v, body) {
  if (!(w.rules >= RECEPTOR_RULES) || !w.living.has(body.id)) return;
  const r = history(w,body);
  if (!valid(r,w.tick) || !validBearing(r,w.tick)) return;
  const a = r.bearing;
  if (w.tick - a.tick >= BEARING_WINDOW || !a.mark ||
      ![a.mark.x,a.mark.y].every(Number.isFinite) ||
      (a.bite !== undefined && w.tick - a.bite >= BITE_MARK_TICKS)) return;
  const x = v.w/2 + v.z * wrapDelta(a.mark.x - v.x, w.width);
  const y = v.h/2 + v.z * wrapDelta(a.mark.y - v.y, w.height);
  if (x >= -15 && x <= v.w+15 && y >= -15 && y <= v.h+15)
    return { x, y, bitten: a.bite !== undefined };
}

const degrees = a => a % (2 * Math.PI) * 180 / Math.PI;
export function bearingDial(label, effort, angle, direction, color) {
  const length = 39 * effort;
  const vector = effort ? `<g transform="rotate(${degrees(angle)})" stroke="${color}" stroke-width="3">
    <path d="M0 0H${length}"/><circle cx="${length}" r="2.5" fill="${color}"/></g>` : '';
  const command = effort ? percent(effort) + ' · ' + Math.round((degrees(angle)+360)%360)%360 + '°' : 'Idle';
  return `<div style="color:${color}"><b>${label}</b>
    <svg viewBox="-52 -52 104 104" aria-hidden="true" fill="none" stroke-linecap="round">
      <g stroke="#335366"><circle r="39"/><circle r="19.5"/><path d="M-39 0H39M0 -39V39"/></g>
      ${direction === undefined ? '' : `<g transform="rotate(${degrees(direction)})" stroke="#ffd080">
        <path d="M0 0H42" stroke-dasharray="2 4"/><circle cx="45" r="3" fill="#ffd080"/></g>
      `}
      ${vector}<circle r="2.3" fill="#edfaff"/>
    </svg><strong>${command}</strong></div>`;
}

export function pressurePanel(w,body,reading) {
  if (!(w.rules >= BEARING_RULES) || !w.living.has(body.id)) return '';
  const a=history(w,body)?.pressure;
  if (!a || !positive(a.tick) || a.tick>w.tick || w.tick-a.tick>=BEARING_WINDOW ||
      !positive(a.source) || !positive(a.cell) || !positive(a.motors) || !mealMotor(a) ||
      ![a.forward,a.lateral,a.heading,a.angle,a.reversedAngle,a.shift].every(Number.isFinite) ||
      ![a.actual,a.reversed,a.pressure].every(fraction)) return '';
  const size=Math.hypot(a.forward,a.lateral);
  const gap=Math.hypot(a.actual*Math.cos(a.angle)-a.reversed*Math.cos(a.reversedAngle),
    a.actual*Math.sin(a.angle)-a.reversed*Math.sin(a.reversedAngle));
  if (!(size>0) || size>a.pressure+1e-9 || a.shift<0 || Math.abs(gap-a.shift)>1e-9) return '';
  const toward=a.heading+Math.atan2(a.lateral,a.forward);
  const turn=Math.round(Math.acos(Math.cos(a.angle-a.reversedAngle))*180/Math.PI);
  const motor = mealMotor(a) + ' ' + a.cell;
  return `<section class="block pressure-choice">
    <div class="sectionhead"><h2>Direction of touch</h2><small>Tick ${a.tick.toLocaleString()}</small></div>
    ${touchPose(a,toward)}
    ${reading('Cell '+a.source+' pressure · t'+(a.tick-1).toLocaleString(),percent(a.pressure))}
    ${reading('Directional signal',percent(size))}
    <div class="bearing-pair">
      ${bearingDial('As felt',a.actual,a.angle,toward,'#78ebd1')}
      ${bearingDial('Side reversed',a.reversed,a.reversedAngle,toward+Math.PI,'#c7b3ff')}
    </div>
    ${reading(motor+(a.jet?' exhaust':' push'),a.actual && a.reversed ? turn+'° apart' :
      a.actual || a.reversed ? 'On in one test' : 'Both idle')}
    <p>Gold points toward the pressure on cell ${a.source}. The left command ran.
      On the right only that cell’s direction is reversed. Pressure strength and the random draw stay the same.
      ${a.jet ? 'A jet pushes opposite its exhaust.' : ''}</p>
  </section>`;
}

// The labels are historical cell numbers. A lost arm may no longer be
// present and a later cell with that number may have a different role.
export function uptakePanel(w,body,reading) {
  if (!(w.rules >= UPTAKE_RULES) || !w.living.has(body.id)) return '';
  const a = history(w,body)?.uptake;
  if (!a || !positive(a.tick) || a.tick > w.tick || w.tick - a.tick >= BEARING_WINDOW ||
      a.shift < 0 || a.shift > 2 + 1e-12 ||
      !positive(a.from) || !count(a.to) || !positive(a.cell) || a.from === a.to ||
      a.from === a.cell || a.to === a.cell || !mealMotor(a) || typeof a.fang !== 'boolean' ||
      !(a.amount > 0) || ![a.amount,a.angle,a.alternateAngle,a.shift].every(Number.isFinite) ||
      !fraction(a.actual) || !fraction(a.alternate)) return '';
  const gap = Math.hypot(a.actual*Math.cos(a.angle)-a.alternate*Math.cos(a.alternateAngle),
    a.actual*Math.sin(a.angle)-a.alternate*Math.sin(a.alternateAngle));
  if (Math.abs(gap-a.shift)>1e-9) return '';
  const label = a.fang ? 'Fang ' : 'Mouth ';
  const where = a.to ? label + a.to : 'Signal off';
  const turn = Math.acos(Math.cos(a.angle-a.alternateAngle))*180/Math.PI;
  return `<section class="block uptake-choice">
    <div class="sectionhead"><h2>Intake signal</h2><small>${mealMotor(a)} ${a.cell}</small></div>
    ${reading(label + a.from + ' at tick ' + (a.tick-1).toLocaleString(), amt(a.amount) + ' energy')}
    ${reading('Signal at tick ' + a.tick.toLocaleString(), percent(uptakeSignal(a.amount)))}
    <div class="bearing-pair">
      ${bearingDial(label+a.from,a.actual,a.angle,undefined,'#78ebd1')}
      ${bearingDial(where,a.alternate,a.alternateAngle,undefined,'#c7b3ff')}
    </div>
    ${reading(a.jet ? 'Exhaust directions' : 'Push directions',
      a.actual && a.alternate ? Math.round(turn)+'° apart' : a.actual || a.alternate ? 'On in one test' : 'Both idle')}
    <p>Left shows the actual command. On the right, only the meal signal ${a.to ?
      'moves to '+where.toLowerCase() : 'is silenced'}.
      ${a.jet ? 'The jet pushes opposite its exhaust.' : 'The dials show the requested push.'}</p>
  </section>`;
}

export function bearingPanel(r, tick, reading, latest) {
  if (!validBearing(r,tick)) return '';
  const a = r.bearing;
  const eye = 'Eye ' + a.eye + (a.eyes > 1 ? ' +' + (a.eyes - 1) : '');
  const motor = mealMotor(a) + ' ' + a.cell;
  const result = a.bite === undefined ? 'No bite recorded' :
    a.bite === a.tick ? 'Bite that tick' : 'Bite ' + (a.bite - a.tick).toLocaleString() +
      (a.bite === a.tick + 1 ? ' tick later' : ' ticks later');
  const caption = a.shift >= BEARING_THRESHOLD && tick - a.tick < BEARING_WINDOW ?
    'Latest shift of 5% or more' : 'Latest comparison';
  return `<div class="food-bearing">
    <div class="sectionhead"><h3>Food bearing</h3><small>Tick ${a.tick.toLocaleString()}</small></div>
    ${latest ? `<small class="meal-link">${latest.bearing ? 'Same particle as the latest catch' : 'Different particle from the latest catch'}</small>` : ''}
    <small>${eye} → ${motor} at sighting${a.motors > 1 ? ' · largest of ' + a.motors + ' shifts' : ''}</small>
    <div class="bearing-pair">
      ${bearingDial('As seen', a.actual, a.angle, a.direction, '#78ebd1')}
      ${bearingDial('Reversed', a.reversed, a.reversedAngle, a.direction + Math.PI, '#c7b3ff')}
    </div>
    ${reading('Command shift', percent(a.shift) + ' of full scale')}
    ${reading(a.detritus ? 'Same remains' : 'Same plankton',result)}
    ${a.bite === undefined ? '' : reading('First bite',amt(a.amount)+' energy')}
    <p>Gold marks the eye reading. ${a.jet ? 'A jet points along its exhaust, opposite recoil.' : a.foot ? 'A foot points along its requested push. It needs ground contact to push.' : 'A swimmer points along its requested push.'}
      The right dial reverses the reading with the same random draw. Only the left command ran.</p>
    <small>${caption} · ${r.changed.toLocaleString()} of ${r.compared.toLocaleString()} tests reached 5%</small>
  </div>`;
}

// An older recording can tell us when food paid, but not when it first
// touched a mouth. Never derive one from the other, even for a single bite.
function mealWindow(r, w) {
  const data = r.window, a = data?.last;
  if (!a) return;
  const {advance,arrival,late,blind,energy} = data;
  const counts = [advance,arrival,late,blind];
  if (!counts.every(count)) return;
  const eaten = advance + arrival + late + blind;
  if (!positive(eaten) || eaten !== r.prior+r.same+r.unseen ||
      blind !== r.unseen || advance > r.prior || !Array.isArray(energy) || energy.length !== 4 ||
      !counts.every((n,i) => Number.isFinite(energy[i]) && (n ? energy[i] > 0 : energy[i] === 0))) return;
  const {sight,contact,bite,eye,mouth,gap,views,choices,strokes} = a;
  if (![contact,bite,views,choices,strokes].every(count) || contact <= r.since ||
      contact > bite || bite > w.tick || r.last?.bite > bite || !positive(mouth) ||
      typeof a.detritus !== 'boolean' || typeof a.bearing !== 'boolean') return;
  if (sight === null) {
    if (!blind || eye !== null || gap !== null || a.bearing) return;
  } else {
    if (!count(sight) || sight <= r.since || sight > bite || !positive(eye) ||
        !(sight < contact ? advance : sight === contact ? arrival : late) ||
        (gap !== null && !(Number.isFinite(gap) && Math.abs(gap) <= Math.hypot(w.width,w.height)))) return;
    if (sight === bite ? !r.same :
        r.last?.sight !== sight || r.last.bite !== bite || r.last.detritus !== a.detritus) return;
  }
  const lead = sight === null ? 0 : Math.max(0,contact-sight);
  if (views > lead || (lead && !views) || choices > lead || strokes > choices) return;
  // Never identify two particles only because their time stamps agree.
  const b = r.bearing;
  if (a.bearing && (!b || b.tick !== sight || b.bite !== bite || b.eye !== eye || b.detritus !== a.detritus)) return;
  return data;
}

function mealSummary(data,reading,genetic) {
  const {advance,arrival,late,blind,energy,last:a} = data;
  const counts = [advance,arrival,late,blind];
  const total = counts.reduce((sum,n) => sum+n);
  const labels = ['Before contact','On contact tick','After contact','No sighting'];
  const rows = counts.map((n,i) => `<tr><th scope="row">${labels[i]}</th>
    <td><i aria-hidden="true" style="width:${100*n/total}%"></i>${n.toLocaleString()}</td>
    <td>${n ? amt(energy[i]) : '0'}</td></tr>`).join('');
  const stamp = (name,tick) => `<div><dt>${name}</dt><dd>${tick === null ? 'None' : 't'+tick.toLocaleString()}</dd></div>`;
  const sight = stamp(a.eye ? 'Sight · Eye '+a.eye : 'Sight',a.sight);
  const touch = stamp((a.link ? 'Touch · Mouth link ' : 'Touch · Mouth ')+a.mouth,a.contact);
  const lead = a.sight === null ? 0 : a.contact-a.sight;
  const clearance = a.gap === null ? 'No mouth cell' : a.gap === 0 ? 'Touching' :
    amt(Math.abs(a.gap)) + (a.gap > 0 ? ' apart' : ' overlap');
  return `<table class="meal-totals" aria-label="Particles eaten by time of first sight">
      <thead><tr><th scope="col">First sight</th><th scope="col">Eaten</th><th scope="col">Energy</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <small>Each particle counts once. Energy includes repeat bites.${genetic ? '' : ' Sight requires an active brain.'}</small>
    <div class="meal-latest">
      <div class="sectionhead"><h3>Latest catch</h3><small>${a.detritus ? 'Remains' : 'Plankton'}</small></div>
      <dl>${lead < 0 ? touch+sight : sight+touch}${stamp('First bite',a.bite)}</dl>
      ${a.sight === null ? '' : reading(a.link ? 'Nearest mouth cell at sight' : 'Nearest mouth at sight',clearance)}
      ${lead > 0 ? `<small>Before contact · ${lead.toLocaleString()} tick${lead === 1 ? '' : 's'} from first sight</small>
        <dl><div><dt>In sight</dt><dd>${a.views.toLocaleString()}</dd></div>
          <div><dt>${genetic ? 'Command ticks' : 'New commands'}</dt><dd>${a.choices.toLocaleString()}</dd></div>
          <div><dt>With effort</dt><dd>${a.strokes.toLocaleString()}</dd></div></dl>
        <small>Counts ticks with fresh foot, jet or swimmer commands, including idle commands.</small>` : ''}
    </div>`;
}

export function foodPanel(w, body, reading) {
  if (!(w.rules >= RECEPTOR_RULES) || !w.living.has(body.id)) return '';
  const r = history(w,body);
  if (!valid(r,w.tick)) return '';
  const data = mealWindow(r,w);
  const a = r.last;
  const lead = a ? a.bite-a.sight : 0;
  const latest = data?.last;
  const earlier = latest && (latest.sight === null || latest.sight === latest.bite);
  const heading = latest ? (earlier ? 'Earlier catch' : 'Mouth &amp; food') :
    a && (a.detritus ? 'Remains' : 'Plankton')+' · t'+a.bite.toLocaleString();
  const match = a ? `<div class="sectionhead"><h3>${heading}</h3>
    <small>${earlier ? 't'+a.bite.toLocaleString()+' · ' : ''}${lead} tick${lead===1?'':'s'} after sight</small></div>
    ${diagram(a.motion,w,latest)}
    ${reading('Light → eye signal at sight',percent(a.light)+' → '+percent(a.signal))}
    ${reading('First bite',amt(a.amount)+' energy')}` : '';
  const bearing = bearingPanel(r,w.tick,reading,latest);
  const genetic = usesRhythm(w.controller);
  const summary = data ? mealSummary(data,reading,genetic) :
    `${reading('Eaten on a later tick',r.prior.toLocaleString())}
    ${reading('Eaten on first sight',r.same.toLocaleString())}
    ${reading('Eaten with no sighting',r.unseen.toLocaleString())}
    <p>Each particle counts once. Sightings count up to the first bite${genetic ? '' : ' and require an active brain'}.</p>`;
  return `<section class="block food-history">
    <div class="sectionhead"><h2>Loose food</h2><small>Since t${r.since.toLocaleString()}</small></div>
    ${reading('Particles seen',r.seen.toLocaleString())}
    ${summary}
    ${data ? match + bearing : bearing + match}
  </section>`;
}
