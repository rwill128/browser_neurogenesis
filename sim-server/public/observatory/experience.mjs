import { usesRhythm } from './adaptiveView.mjs';
import { creditTicks, validDiscount } from '../full-sim/js/classes/creditTime.mjs';

// These observations only describe a living parent. A gamete or a resting
// embryo is not a child in the population until it germinates.
export function recordChild(parent, id, route) {
  const o = parent.observation;
  const life = o.experience;
  if (life && !o.offspring) {
    life.first = {
      id,
      route,
      age: parent.absoluteAgeTicks,
      choices: life.choices,
      updates: life.updates,
    };
  }
  o.offspring++;
}

const bounded = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;
const routes = { direct: 'Direct birth', seed: 'Seed parent', pollen: 'Pollen donor' };

export function validExperience(body, nextId) {
  const o = body.observation,
    life = o?.experience,
    age = body.absoluteAgeTicks;
  if (!life || !bounded(life.choices, age) || !bounded(life.updates, age) || !bounded(o.offspring, nextId))
    return false;
  if (!bounded(body.brain?.brainNode?.neuronData?.learningUpdates ?? 0, life.updates)) return false;
  const f = life.first;
  if (!o.offspring) return f === null;
  return (
    !!f &&
    bounded(f.id, nextId - 1) &&
    f.id > body.id &&
    typeof f.route === 'string' &&
    Object.hasOwn(routes, f.route) &&
    bounded(f.age, age) &&
    bounded(f.choices, Math.min(f.age, life.choices)) &&
    bounded(f.updates, Math.min(f.age, life.updates)) &&
    life.choices - f.choices <= age - f.age &&
    life.updates - f.updates <= age - f.age
  );
}

// Selected body only. Copy the milestone so a captured display cannot
// mutate a running world and a later birth cannot change an earlier frame.
export function inspectExperience(body) {
  const { choices, updates, first } = body.observation.experience;
  return {
    age: body.absoluteAgeTicks,
    choices,
    updates,
    first: first && { ...first },
    elapsed: body.ticksSinceBirth,
    maturity: body.effectiveReproductionCooldown + 1,
    mature: body.canReproduce,
  };
}

export function experiencePanel(life, living, controller) {
  const genetic = controller === 'genetic';
  if (!life) return '';
  const f = life.first;
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const row = (name, key) => `<tr><th scope="row">${name}</th>
    ${f ? `<td>${fmt(f[key])}</td>` : ''}<td>${fmt(life[key])}</td></tr>`;
  let outcome = '';
  if (f && Number.isSafeInteger(f.id) && Object.hasOwn(routes, f.route)) {
    const link = living.has(f.id)
      ? `<button class="first-child" data-body="${f.id}" title="Inspect first child">#${f.id} ↗</button>`
      : `#${f.id} · deceased`;
    outcome = `<p>${routes[f.route]} · First child ${link}</p>`;
  }
  const mature = life.mature || life.elapsed >= life.maturity;
  const width = mature ? 100 : Math.max(0, (100 * life.elapsed) / life.maturity);
  return `<section class="block experience">
    <div class="sectionhead"><h2>Life history</h2><small>${f ? '' : 'No offspring yet'}</small></div>
    <table><thead><tr><td></td>${f ? '<th scope="col">At first child</th>' : ''}<th scope="col">Now</th></tr></thead>
    <tbody>${row('Age in ticks', 'age')}${row(usesRhythm(controller) ? 'Command ticks' : 'Decision ticks', 'choices')}${genetic ? '' : row('Learning updates', 'updates')}</tbody></table>
    ${outcome}
    <div class="reading"><span>Direct reproduction</span><b>${mature ? 'Mature' : fmt(life.elapsed) + ' / ' + fmt(life.maturity) + ' ticks'}</b></div>
    <div class="cycle-track"><i style="width:${width}%"></i></div>
    <p>${mature ? 'Still needs energy, room and suitable conditions.' : 'Growth can extend this cycle. Pollen and seeds can come earlier.'}</p>
  </section>`;
}

export function investmentPanel(r) {
  if (!r || ![r.age, r.change, r.gift, r.cost, r.feedback].every(Number.isFinite)) return '';
  const amount = (v) => (v > 0.0005 ? '+' : '') + (Math.abs(v) < 0.0005 ? 0 : v).toFixed(3);
  const row = (label, v) => `<div class="reading"><span>${label}</span><b>${amount(v)}</b></div>`;
  return `<div class="build-learning investment">
    <strong>Last growth or reproduction cost</strong>
    <small>Feedback at age ${r.age.toLocaleString('en-US')} ${r.age === 1 ? 'tick' : 'ticks'}</small>
    ${row('Reserve change', r.change)}
    ${r.gift ? row('Passed to offspring', r.gift) : ''}
    ${row('Automatic spending', r.cost)}
    ${row('Energy feedback', r.feedback)}
    <small>The body paid these costs. The brain adds them back when evaluating its actions.</small>
  </div>`;
}

// This curve describes the inherited decay of the delayed part of
// feedback. The extra immediate term has no tail.
export function creditPanel(discount) {
  if (!validDiscount(discount)) return '';
  const half = creditTicks(discount);
  const percent = 100 * discount ** 60;
  const kept = percent < 1 ? '&lt;1%' : Math.round(percent) + '%';
  const y = (t) => (45 - 42 * discount ** t).toFixed(2);
  let curve = 'M0 3';
  for (let t = 1; t <= 120; t += t < 10 ? 1 : 5) curve += 'L' + 2 * t + ' ' + y(t);
  return `<div class="credit-time">
    <div class="reading"><span>Earlier choices</span><b>Half in ${half.toFixed(1)} ticks</b></div>
    <svg viewBox="0 0 240 48" width="100%" height="48" preserveAspectRatio="none" aria-hidden="true">
      <path d="${curve}V45H0Z" fill="#74d7ef" opacity=".12"/>
      <path d="M0 45H240M120 45V${y(60)}" stroke="#516477" fill="none"/>
      <path d="${curve}" fill="none" stroke="#89d8ef" stroke-width="2" vector-effect="non-scaling-stroke"/>
      <circle cx="120" cy="${y(60)}" r="3" fill="#a6f6e3"/>
    </svg>
    <div class="credit-scale"><span>Now</span><span>60</span><span>120 ticks ago</span></div>
    <p>After 60 ticks, a choice retains ${kept} of its weight in delayed feedback.</p>
  </div>`;
}
