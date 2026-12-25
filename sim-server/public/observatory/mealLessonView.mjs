import { mealMotor } from './mealWindow.mjs';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { BEARING_WINDOW, foodDetail } from './foodHistory.mjs';

const positiveInt = n => Number.isSafeInteger(n) && n > 0;
const effort = n => Number.isFinite(n) && n >= 0 && n <= 1;

// These are the motor numbers when the decision was made. A sampled
// limb may no longer exist, so never look it up in today's body.
function valid(a, tick) {
  if (!a || !Number.isSafeInteger(tick) || ![a.meal,a.tick,a.payments,a.cell,a.motors].every(positiveInt) ||
      a.tick <= a.meal || a.tick-a.meal > 32 || a.tick > tick || tick-a.tick >= BEARING_WINDOW ||
      a.cell > 256 || a.motors > 256 || !mealMotor(a) ||
      ![a.amount,a.feedback,a.without,a.angle,a.reversedAngle,a.shift].every(Number.isFinite) ||
      !(a.amount > 0) || !effort(a.actual) || !effort(a.reversed) || a.shift < 0 || a.shift > 2+1e-12) return false;
  // Settlement subtracts from reserve before adding the other payments.
  // Allow rounding at that subtraction without trusting a forged reward.
  if (Math.abs(a.feedback-a.amount-a.without) > 1e-9) return false;
  const dx = a.actual*Math.cos(a.angle) - a.reversed*Math.cos(a.reversedAngle);
  const dy = a.actual*Math.sin(a.angle) - a.reversed*Math.sin(a.reversedAngle);
  return Math.abs(Math.hypot(dx,dy)-a.shift) < 1e-9;
}

const number = n => n.toLocaleString('en-US');
const signed = n => n === 0 ? '0' : (n < 0 ? '−' : '+') +
  (Math.abs(n) < .005 || Math.abs(n) >= 1e4 ? Math.abs(n).toExponential(1) : Math.abs(n).toFixed(2));
const percent = n => !n ? '0%' : n < .0001 ? '&lt;0.01%' : (100*n).toFixed(n < .1 ? 2 : 1)+'%';

// Both dials share the map axes and one fixed full-effort radius. Jets
// are specified by exhaust angle, so draw their opposite reaction.
function push(value, angle, jet) {
  const sign = jet ? -1 : 1;
  const deg = Math.atan2(sign*Math.sin(angle),sign*Math.cos(angle))*180/Math.PI;
  const bearing = (Math.round((deg+360)*10)%3600)/10;
  const length = (37*value).toFixed(3);
  const head = Math.min(5,12*value);
  const arrow = value ? `<g transform="rotate(${deg.toFixed(3)})" stroke="currentColor" stroke-width="2.6">
    <path d="M0 0H${length}"/><path d="M-${head} -${head*.72}L0 0 -${head} ${head*.72}" transform="translate(${length} 0)"/>
  </g>` : '';
  const dial = `<svg viewBox="-43 -43 86 86" fill="none" stroke="#334a61" aria-hidden="true">
    <circle r="37"/><circle r="18.5" stroke-dasharray="2 3"/><path d="M-37 0H37M0 -37V37"/>
    ${arrow}<circle r="2" fill="#e2edf7" stroke="none"/></svg>`;
  return { dial, effort:value ? percent(value) : 'Idle', direction:value ? bearing+'°' : '—' };
}

export function mealLessonPanel(world, body) {
  if (!(world.rules >= CHANGE_RULES && world.living.has(body.id))) return;
  const history = world.buffers ? world.selectedId === body.id && world.foodHistory : foodDetail(world,body);
  const a = history?.lesson;
  if (!valid(a,world.tick)) return;
  const actual = push(a.actual,a.angle,a.jet), replay = push(a.reversed,a.reversedAngle,a.jet);
  const row = (label,x,y) => `<tr><th scope="row">${label}</th><td>${x}</td><td>${y}</td></tr>`;
  const label = percent(a.shift)+' shift';
  const html = `<section class="block" id="mealLesson" tabindex="-1">
    <div class="sectionhead"><h2>Meal &amp; thrust</h2><small>${mealMotor(a)} ${a.cell}</small></div>
    <div class="lesson-times">
      <span>t${number(a.meal)}</span><div>Loose food · <b>${signed(a.amount)} energy</b>${a.payments>1?' in '+number(a.payments)+' payments':''}</div>
      <span>t${number(a.tick)}</span><div>First choice after the update</div>
    </div>
    <table aria-label="Feedback from the meal tick and requested push after training">
      <thead><tr><th></th><th scope="col">Actual</th><th scope="col">Replay</th></tr></thead>
      <tbody>${row('Feedback',signed(a.feedback),signed(a.without))}
        ${row('Push',actual.dial,replay.dial)}
        ${row('Effort',actual.effort,replay.effort)}
        ${row('Direction',actual.direction,replay.direction)}
      </tbody>
    </table>
    <div class="lesson-shift">
      <span>${a.motors>1?'Largest shift':'Command shift'}<small>${a.motors} motor${a.motors===1?'':'s'} compared</small></span>
      <span><b>${percent(a.shift)}</b><small>of full scale</small></span>
    </div>
    <p>The replay subtracts only the loose food at t${number(a.meal)} from learning feedback. Reserves, senses and random draws stay the same.
      Arrows show requested pushes${a.jet?', opposite the exhaust':''}. Angles run clockwise from right.</p>
  </section>`;
  return {html,label};
}
