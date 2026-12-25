import { affinityPanel } from './affinityView.mjs';
import { footingLabel, showShore, footPanel } from './shoreLife.mjs';
import { familyPanel, familyFilter, familyTarget } from './gripFamily.mjs';
import { mountedKey } from './mountFinder.mjs';
import { claspPanel, parentGripPanel, showClaspWatch } from './claspView.mjs';
import { canopyPanel, canopyReport } from './canopyView.mjs';
import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { habitatDetail } from './habitatWatch.mjs';
import { spacingDetail } from './spacingWatch.mjs';
import { MAX_SPACING_GAP, SPACING_RANGE } from '../full-sim/js/classes/spacingCourse.mjs';
import { FOOD_RANGE, SEED_COURSE_RULES } from '../full-sim/js/classes/foodCourse.mjs';
import { PREY_RANGE } from '../full-sim/js/classes/preyCourse.mjs';
import { showChase } from './chaseWatch.mjs';
import { showPursuit } from './courseWatch.mjs';
import { modulationPanel, usesRhythm } from './adaptiveView.mjs';
import { mealButton } from './firstMealsView.mjs';
import { livingSprouts } from './openingView.mjs';
import { traceTurnPanel } from './traceTurnView.mjs';
import { encounterButton } from './encounterView.mjs';
import { mealLessonPanel } from './mealLessonView.mjs';
import { bodyMapPanel } from './bodyMapView.mjs';
import { visionPanel } from './receptorView.mjs';
import { chemistryPanel } from './chemistryView.mjs';
import { eyeResponsePanel } from './eyeResponseView.mjs';
import { foodPanel, pressurePanel, uptakePanel } from './foodView.mjs';
import { fangPanel } from './fangView.mjs';
import { showCohorts } from './cohortPanel.mjs';
import { experiencePanel, investmentPanel, creditPanel } from './experience.mjs';
import { expectationPanel } from './expectationView.mjs';
import { islandLink } from './isletPanel.mjs';
import { showRelief } from './seabedPanel.mjs';
import { showPassages } from './passagePanel.mjs';
import { impactLabel } from './impactView.mjs';
import { surfacePanel } from './surfaceView.mjs';
import { powerPanel } from './powerView.mjs';
import { filterPanel } from './filterView.mjs';
import { defensePanel } from './defenseView.mjs';
import { circulationPanel } from './circulationView.mjs';
import { LOCAL_ENERGY_RULES } from '../full-sim/js/engine/localEnergy.mjs';
import { membranePanel } from './membraneView.mjs';
import { lastMembraneSample } from './membraneHistory.mjs';
import { energyTrailPanel } from './energyTrailView.mjs';
import { membraneSignals } from './membraneSampleView.mjs';
import { metabolismPanel } from './metabolismView.mjs';
import { splitCard, showSplitWatch } from './branchLossView.mjs';
import { linkPanel } from './linkView.mjs';
import { structuralView } from './structuralView.mjs';
import { MEMBRANE_RULES } from '../full-sim/js/classes/membrane.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { directBirthNote, provisionPanel } from './provisionView.mjs';
import { PROVISION_RULES } from '../full-sim/js/classes/provisions.mjs';
import { exchangePanel, recentBites } from './exchangePanel.mjs';
import { feedingProfile, lifetimeSources } from './feedingWatch.mjs';
import { dietPanel, feedingTotals } from './seedDietView.mjs';
import { mealCard, showSeedMeals } from './sharedSeedView.mjs';
import { pollenPanel } from './pollenReception.mjs';
import { journeyPanel, seedTraits, seedStock } from './journeyView.mjs';
import { crossPanel } from './crossView.mjs';
import { routeProfile } from './recordedRoutes.mjs';
import { jointPanel } from './hingeTrace.mjs';
import { responsePanel } from './responseView.mjs';
import { backcrossChild, livingKin } from './kinship.mjs';
import { censusDetail } from './censusPanel.mjs';
import { motorPanel, motionPanel } from './motorView.mjs';
import { fieldPanel } from './fieldView.mjs';
import { validDepthSense } from '../full-sim/js/classes/depthSense.mjs';
import { memoryPanel } from './neuralView.mjs';
import { observeLife, pastLifespan } from './activity.mjs';
import { repeatedArmLabel } from './frameArms.mjs';
import { forkKeys, forkLabel } from './shaftForkView.mjs';
import { segmentKeys, segmentLabel, segmentPanel } from './segmentView.mjs';
import { extendedBranch, branchLabel } from './branchReach.mjs';
import { formColor } from './pigment.mjs';
import { pointColor } from './tissues.mjs';
import { branchName, nodeNames, habitatDefaults } from './world.mjs';
import { icon } from './icons.mjs';
import { arrivalLabel, arrivalMask } from './bankArrivals.mjs';
import { armGroup, armGroupPanel, armOrigin } from './armOrigins.mjs';
import { bodyComparison, developmentPanel, inspectDevelopment, musclePanel, tissueColor } from './development.mjs';
import { sharedPanel } from './siteRelatives.mjs';

const el = (id) => document.getElementById(id);
const quantity = (n, noun, plural = noun + 's') => n.toLocaleString() + ' ' + (n === 1 ? noun : plural);
export const clock = (tick) =>
  [Math.floor(tick / 3600), Math.floor(tick / 60) % 60].map((n) => String(n).padStart(2, '0')).join(':');
const dot = (color) => '<i class="dot" style="--tone:' + color + '"></i>';
const bar = (n, color) =>
  '<div class="bar" style="--tone:' + color + '"><div style="width:' + Math.min(100, n) + '%"></div></div>';
const reading = (key, value) => '<div class="reading"><span>' + key + '</span><b>' + value + '</b></div>';
const metric = (label, value) => '<div>' + label + '<b>' + value + '</b></div>';

function steeringReadings({ sweep, jetOffset, motionGain }, outlets) {
  // Older rhythms describe the exhaust angle and have no momentum response.
  if (!outlets.length || ![sweep, jetOffset, motionGain].every(Number.isFinite) ||
      sweep < 0 || sweep > Math.PI || Math.abs(jetOffset) > Math.PI || Math.abs(motionGain) > 2) return '';
  const degrees = radians => Math.round(radians * 180 / Math.PI);
  const offset = degrees(jetOffset), arc = degrees(sweep);
  const gain = Number(motionGain.toFixed(2));
  const response = gain > 0 ? 'Aim tends to follow recent motion, including drift.' :
    gain < 0 ? 'Aim tends to oppose recent motion, including drift.' : 'Recent motion has little or no effect on aim.';
  return reading('Stroke sweep', (arc ? '±' : '') + arc + '°') +
    (outlets.some(m => m.jet) ? reading('Jet push offset', (offset > 0 ? '+' : '') + offset + '°') : '') +
    reading('Momentum response', (gain > 0 ? '+' : '') + gain) +
    '<small>' + response + ' Motors still need drive to fire.</small>';
}

const signedDepth = (n, digits = 3) => !n ? '0' : (n > 0 ? '+' : '−') +
  (Math.abs(n) < 10 ** -digits ? Math.abs(n).toPrecision(2) : Math.abs(n).toFixed(digits));

function depthReadings(gain, motor, label) {
  if (!Number.isFinite(gain) || Math.abs(gain) > 1) return '';
  const response = reading('Depth effect at 100%', signedDepth(gain));
  const z = motor?.depth;
  if (!Number.isFinite(z) || z < 0 || z > 1) return response;
  return response + reading(label(motor) + ' at ' + (100 * z).toFixed(1) + '% depth', signedDepth(gain * z)) +
    '<small>Change in drive if sampled here. Held effort can reflect an earlier depth.</small>';
}

// Water coordinates follow the map, even when the organism turns.
// Arrow direction is independent of how strongly the body responds.
function depthSample({ x, y, mean, baseline, trend }) {
  const strength = Math.hypot(x, y);
  const angle = Math.atan2(y, x) * 180 / Math.PI;
  const direction = strength ? Math.round(angle + 360) % 360 + ' degrees clockwise from right' : 'no gradient';
  const arrow = strength ? `<path transform="rotate(${angle} 226 46)" d="M226 46H245M238 39L245 46L238 53"
    fill="none" stroke="var(--mint)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>` : '';
  const percent = n => Number((100 * n).toFixed(1)) + '%';
  const gradient = strength && strength < .001 ? '&lt;0.001' : strength.toFixed(3);
  const rows = [
    ['Body depth', percent(mean)],
    ['Remembered depth', percent(baseline)],
    [trend > 0 ? 'Deepening' : trend < 0 ? 'Shallowing' : 'No change', signedDepth(trend)],
    ['Gradient', gradient],
  ];
  return `<svg viewBox="0 0 264 92" role="img" aria-label="Body depth ${percent(mean)}, remembered depth ${percent(baseline)}. Trend ${signedDepth(trend)}. Gradient ${gradient}, ${direction}.">
    <title>Direction of deeper water · ${direction}</title>
    ${rows.map(([label, value], i) => `<g font-size="12" transform="translate(10 ${19 + 21 * i})">
      <text fill="#b5c3d4">${label}</text><text fill="#e6edf7" text-anchor="end" x="171">${value}</text></g>`).join('')}
    <circle cx="226" cy="46" r="26" fill="#102634" stroke="#35526b"/>
    <path d="M200 46H252M226 20V72" stroke="#365367"/>${arrow}
    <circle cx="226" cy="46" r="2.5" fill="#d7fff4"/>
  </svg>`;
}

function depthCues({ rhythm, depthSense, flexion, muscles }, age, steering) {
  const { trendDrive, trendTurn, gradientDrive, gradientTurn, depthMemory } = rhythm;
  if (!Number.isSafeInteger(depthMemory) || depthMemory < 4 || depthMemory > 64 ||
      ![trendDrive, trendTurn, gradientDrive, gradientTurn].every(Number.isFinite) ||
      Math.abs(trendDrive) > 1 || Math.abs(gradientDrive) > 1 ||
      Math.abs(trendTurn) > Math.PI || Math.abs(gradientTurn) > 2) return '';
  const sample = validDepthSense(depthSense, age);
  if (!sample && (depthSense || (!steering && !flexion?.length && !muscles?.length))) return '';
  const effort = !steering && flexion?.length && !muscles?.length ? ' pace' : ' drive';
  const aim = steering && gradientTurn ? ' Aim favors ' + (gradientTurn > 0 ? 'deeper' : 'shallower') + ' water.' : '';
  const arrow = sample && (depthSense.x || depthSense.y) ? ' The arrow points toward deeper water.' : '';
  return `<h3>Depth cues</h3>
    <small>${sample ? 'Last sample at age ' + depthSense.age.toLocaleString() : 'No sample yet'} · ${depthMemory}-tick memory</small>
    ${sample ? depthSample(depthSense) : ''}
    ${reading('Deepening', signedDepth(trendDrive) + effort + (steering ? ' · ' + signedDepth(trendTurn * 180 / Math.PI, 1) + '° sweep' : ''))}
    ${reading('Deeper side', signedDepth(gradientDrive) + effort + (steering ? ' · ' + signedDepth(gradientTurn) + ' aim' : ''))}
    <p>Inherited responses at full signal. Shallowing reverses the first response. The shallower side gets the opposite change in${effort}.${arrow}${aim}${flexion?.length ? ' These cues change the pace of bending joints.' : ''}</p>`;
}

// Use a stationary target to isolate the inherited steering vector. The
// moving animal's heading and the next particle position are not known here.
function steeringCue(rhythm, counts, cue, rules) {
  const prey = cue === 'prey', label = prey ? 'Prey steering' : 'Food steering';
  const sense = rhythm[cue+'Sense'], approach = rhythm[cue+'Approach'];
  const cross = rhythm[cue+'Cross'], leadTicks = rhythm[cue+'Lead'];
  if (typeof sense !== 'boolean') return '';
  if (!sense) return reading(label, 'Off');
  if (![approach, cross, leadTicks].every(Number.isFinite) ||
      Math.abs(approach) > 1 || Math.abs(cross) > 1 || Math.abs(leadTicks) > 30) return '';
  if (!counts.has(prey ? NodeType.PREDATOR : NodeType.EATER)) return reading(label, prey ? 'Needs a fang' : 'Needs a mouth cell');
  if (![NodeType.JET, NodeType.SWIMMER, NodeType.FOOT].some(t => counts.has(t)))
    return reading(label, 'Needs propulsion');
  const magnitude = n => Math.abs(n) > 0 && Math.abs(n) < .01 ? '&lt;0.01' : Number(Math.abs(n).toFixed(2));
  const lead = magnitude(leadTicks);
  const rows = [
    [(approach < 0 ? 'Away from ' : 'Toward ') + cue, magnitude(approach)],
    [cross < 0 ? 'Counterclockwise' : 'Clockwise', magnitude(cross)],
    [leadTicks < 0 ? 'Aim behind' : 'Aim ahead', lead + (lead === 1 ? ' tick' : ' ticks')],
  ];
  const angle = Math.atan2(cross, approach) * 180 / Math.PI;
  const arrow = approach || cross ? `<path transform="rotate(${angle} 214 36)" d="M214 36h24m-7-6 7 6-7 6"
    fill="none" stroke="${prey ? '#ff8e80' : 'var(--mint)'}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>` : '';
  return `<h3>${label}</h3>
    <svg viewBox="0 0 264 72" role="img" aria-label="${rows.map(row => row.join(' ')).join(', ')}">
      ${rows.map(([label, value], i) => `<g font-size="12" transform="translate(10 ${18 + 22 * i})">
        <text fill="#b5c3d4">${label}</text><text fill="#e6edf7" text-anchor="end" x="161">${value}</text></g>`).join('')}
      <circle cx="214" cy="36" r="28" fill="#102634" stroke="#35526b"/>
      <path d="M186 36H250M214 8V64" stroke="#48637a"/>${arrow}
      <circle cx="214" cy="36" r="3" fill="#d7fff4"/>
      <circle cx="251" cy="36" r="5" fill="${prey ? '#ff8e80' : '#ffd376'}"/>
    </svg>
    <small>${prey ? 'A fang can sense prey within ' + PREY_RANGE + ' units.' :
      rules >= SEED_COURSE_RULES ?
      'A mouth can sense loose food and seeds it can digest within ' + FOOD_RANGE + ' units, even without eyes or a brain.' :
      'A mouth can sense the nearest loose particle within ' + FOOD_RANGE + ' units without eyes or a brain.'}
      ${arrow ? 'The arrow shows the inherited push if the ' + (prey ? 'coral target' : 'gold target') + ' is still.' : 'Both steering strengths are zero.'}</small>`;
}

const habitatFields = [['sun','Light'],['land','Dry ground'],['water','Depth']];
const fraction = v => Number.isFinite(v) && v>=0 && v<=1;
function habitatReadings(g, cue, counts) {
  const fields = habitatFields.filter(([k]) => g[k+'Sense']===true &&
    fraction(g[k+'Target']) && fraction(g[k+'Weight']));
  if (!fields.length) return '';
  const percent = v => v>0 && v<.001 ? '&lt;0.1%' : v<1 && v>.999 ? '&gt;99.9%' : Number((100*v).toFixed(1))+'%';
  const mobile = [NodeType.JET,NodeType.SWIMMER,NodeType.FOOT].some(t=>counts.has(t));
  const share = !mobile ? 'Needs propulsion' : !cue ? 'No current sample' : percent(cue.weight)+' of steering';
  const rows = fields.map(([key,label]) => {
    const p = cue?.[key];
    const arrow = p && (p.x || p.y) ? '<i style="transform:rotate('+Math.atan2(p.y,p.x)+'rad)" aria-hidden="true"></i>' : '';
    return '<tr><th scope="row">'+label+arrow+'</th><td>'+(p ? percent(p.value) : '—')+
      '</td><td>'+percent(g[key+'Target'])+'</td><td>'+percent(g[key+'Weight'])+'</td></tr>';
  });
  return `<div id="habitatSteering">
    <div class="sectionhead"><h3>Habitat steering</h3><small>${share}</small></div>
    <table aria-label="Habitat preferences">
      <thead><tr><th scope="col">Signal</th><th scope="col">Here</th><th scope="col">Goal</th><th scope="col">Weight</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
    <small>Genes set each goal and weight.${cue?.weight ? ' The double arrow shows their combined direction.' : ''}
      ${cue ? percent(1-cue.weight)+' remains for neighbors, food, prey and rhythm.' : ''}</small>
  </div>`;
}

function spacingReadings(g, spacing, counts, habitat) {
  if (typeof g.spacingSense !== 'boolean') return '';
  if (!g.spacingSense) return reading('Neighbor spacing', 'Off');
  const {spacingGap:goal, spacingWeight:weight} = g;
  if (![goal,weight].every(Number.isFinite) || goal<0 || goal>MAX_SPACING_GAP || weight<0 || weight>1) return '';
  const mobile = [NodeType.JET,NodeType.SWIMMER,NodeType.FOOT].some(t => counts.has(t));
  const command = !mobile ? 'Needs propulsion' : !weight ? 'No steering share' :
    !spacing ? 'No current signal' : habitat?.weight===1 ? 'Habitat uses the full stroke' : !(spacing.ax || spacing.ay) ? 'At rest' :
    spacing.gap > spacing.preferred ? 'Steering closer' : 'Steering away';
  return `<div id="neighborSpacing">
    ${reading('Neighbor spacing',g.spacingSimilar ? 'Similar tissue' : 'Different tissue')}
    ${reading('Preferred gap',goal.toFixed(1)+' units')}
    ${reading(habitat?.weight ? 'Share of remaining steering' : 'Steering share',Number((weight*100).toFixed(1))+'%')}
    ${spacing ? reading('Gap to #'+spacing.target,spacing.gap.toFixed(1)+' units') : ''}
    <div class="gap-scale" aria-hidden="true">
      <i style="left:${100*goal/SPACING_RANGE}%"></i>
      ${spacing ? '<b style="left:'+100*spacing.gap/SPACING_RANGE+'%"></b>' : ''}
    </div>
    <small>${command}. Lilac marks the preferred gap${spacing ? ' and white marks the last sample' : ''}.</small>
  </div>`;
}

function rhythmPanel(development, age, counts, pin, rules, spacing, habitat) {
  if (!development?.rhythm) return '';
  const { rhythm, motors, feet, modulation, eyeResponses } = development;
  const { period, phase, drive, pulse, touch, sight } = rhythm;
  if (!Number.isSafeInteger(period) || period < 1 || ![phase, drive, pulse, touch, age].every(Number.isFinite) ||
      (!eyeResponses && !Number.isFinite(sight))) return '';
  const signed = n => (n > 0 ? '+' : '') + n.toFixed(2);
  const effort = m => m.foot ? m.effort : m.command;
  const all = Array.isArray(feet) && feet.length ? [...(motors ?? []), ...feet] : motors ?? [];
  const outlets = all.filter(m => Number.isSafeInteger(m?.index) && Number.isFinite(effort(m)) &&
    Number.isFinite(m.offset) && typeof m.key === 'string' && /^motor-[a-zA-Z0-9%_.!~*'()-]+$/.test(m.key));
  const selected = outlets.find(m => m.key === pin);
  const label = m => (m.foot ? 'Foot ' : m.jet ? 'Jet ' : 'Swimmer ') + (m.index + 1);
  // Age increments after actuation. Plot the drive at the last simulated
  // tick. A motor's actual effort can still reflect an earlier command.
  const t = (Math.max(0, age - 1) % period) / period;
  function curve(offset, color) {
    const y = x => (26 - 11 * (drive + pulse * Math.sin(phase + 2 * Math.PI * x + offset))).toFixed(2);
    const wave = Array.from({ length: 65 }, (_, i) => (4 + 4 * i) + ',' + y(i / 64)).join(' ');
    return `<polyline points="${wave}" fill="none" stroke="${color}" stroke-width="1.7"/>
      <circle cx="${4 + t * 256}" cy="${y(t)}" r="3" fill="${color}"/>`;
  }
  return `<section class="block inherited-rhythm">
    <div class="sectionhead"><h2>Inherited rhythm</h2><small>${period} ticks per cycle</small></div>
    <p>Genes set the rhythm. Touch and sight can change effort.${modulation?.active ? ' The curves show the pattern before neural adjustments.' : ''}</p>
    <svg viewBox="0 0 264 52" role="img" aria-label="One cycle of motor drive before sensory input. The dot marks the current age within the cycle.">
      <path d="M4 26H260" stroke="#445872" stroke-dasharray="3 3"/>
      <path d="M${4 + t * 256} 4V48" stroke="#536982"/>
      ${curve(0, 'var(--mint)')}
      ${selected ? curve(selected.offset, '#ffd376') : ''}
    </svg>
    <small>Mint shows one cycle before sensory input.${selected ? ' Gold shows the timing of ' + label(selected) + '.' : ''}</small>
    ${outlets.length ? `<div class="rhythm-effort">${outlets.map(m =>
      `<button data-motor="${m.key}" aria-pressed="${m === selected}">${label(m)} <b>${Math.round(100*effort(m))}%</b></button>`).join('')}</div>
      <small>Choose a motor to see its timing and location. Effort can hold between commands.</small>` : ''}
    ${reading('Base drive', signed(drive))}
    ${reading('Pulse amplitude', pulse.toFixed(2))}
    ${reading(outlets.some(m=>Number.isFinite(m.touch)) ? 'Shared touch response' : 'Touch response', signed(touch))}
    ${Number.isFinite(selected?.touch) ? reading(label(selected)+' touch', signed(selected.touch)) : ''}
    ${depthReadings(rhythm.depthDrive, selected, label)}
    ${eyeResponses ? '' : reading(counts.has(NodeType.EYE) ? 'Sight response' : 'Sight response · no eyes', signed(sight))}
    <p>Positive responses increase drive. Negative responses reduce it.${!modulation && counts.has(NodeType.NEURON) ? ' Neural tissue still costs energy but stays inactive.' : ''}</p>
    ${habitatReadings(rhythm,habitat,counts)}
    ${spacingReadings(rhythm,spacing,counts,habitat)}
    ${steeringCue(rhythm, counts, 'prey', rules)}
    ${steeringCue(rhythm, counts, 'food', rules)}
    ${steeringReadings(rhythm, outlets)}
    ${depthCues(development, age, outlets.length)}
  </section>`;
}

function retentionPanel(rates, initial) {
  if (!rates) return '';
  const labels = ['Central network', 'Local neurons', 'Single sensory signals', 'Combined signals'];
  const colors = ['#b4a2f6', '#87bce9', '#66dabf', '#e5c582'];
  const rows = rates.map((fraction, i) => {
    const n = 100 * fraction;
    const pct = n > 0 && n < 0.1 ? '&lt;0.1' : n < 100 && n > 99.9 ? '&gt;99.9' : Number(n.toFixed(1));
    return reading(labels[i], pct + '%') + bar(n, colors[i]);
  });
  return `<section class="block retention"><h2>Learning across generations</h2>
    <p>These genes set how much of a parent’s learned change each matching connection can inherit.</p>
    ${rows.join('')}
    <p>${initial ? 'This organism began the run with no parent.' : 'Unmatched connections start fresh. A match can appear later as tissue grows.'}</p></section>`;
}

/** Miniature portraits use live geometry rather than a library of animal icons. */
function portrait(body, tissues = false) {
  const { minX, minY, width, height } = body.getBoundingBox();
  const size = Math.max(width, height, 1) * 1.24;
  const color = tissues ? '#7794aa' : formColor(body);
  const links = body.springs
    .map(({ p1: a, p2: b }) => 'M' + a.pos.x + ',' + a.pos.y + 'L' + b.pos.x + ',' + b.pos.y)
    .join('');
  const nodes = body.massPoints
    .map(p => {
      const { pos: { x, y }, radius: r } = p;
      const fill = tissues ? pointColor(p) : color;
      return `<circle cx="${x}" cy="${y}" r="${r * 1.06}" stroke="${fill}" stroke-width=".5" fill="#152532"/><circle cx="${x}" cy="${y}" r="${r * (tissues ? .9 : .65)}" fill="${fill}"/>`;
    })
    .join('');
  return `<svg class="mini${tissues ? ' tissues' : ''}" aria-hidden="true" viewBox="${minX + (width - size) / 2} ${minY + (height - size) / 2} ${size} ${size}"><path fill="none" stroke="${color}" stroke-width=".94" d="${links}"/>${nodes}</svg>`;
}

function historyChart(w) {
  const a = w.history;
  el('span').textContent = 'Last ' + Math.max(1, Math.round((w.tick - a[0].tick) / 60)) + 's';
  if (el('chart').hasAttribute('hidden')) return dietChart(a);
  const low = Math.max(0, Math.min(...a.map((p) => p.count)) - 3),
    high = Math.max(...a.map((p) => p.count)) + 3;
  const ys = a.map((p) => 73 - (64 * (p.count - low)) / (high - low));
  const x = (i) => 3 + (269 * i) / Math.max(1, a.length - 1);
  const path = ys.map((y, i) => (i ? 'L' : 'M') + x(i) + ',' + y).join('');
  el('area').setAttribute('d', path + 'L' + x(ys.length - 1) + ',83L3,83Z');
  el('line').setAttribute('d', path);
  el('tip').setAttribute('cx', x(ys.length - 1));
  el('tip').setAttribute('cy', ys.at(-1));
  el('chart').setAttribute(
    'aria-label',
    'Population over time, ' + a[0].count + ' to ' + a.at(-1).count + ' organisms',
  );
}

/** Update only the active pane, at a lower frequency than the physical world. */
export function overview(w, view, advance = false) {
  historyChart(w);
  for (const [id, n] of Object.entries({
    count: w.population.length,
    births: w.births,
    deaths: w.deaths,
    generation: w.maxGeneration,
  }))
    el(id).textContent = n;
  showShore(el('shoreLife'), w);
  showCohorts(el('birthHistory'), w);
  showSeedMeals(el('seedMeals'), w);
  showClaspWatch(el('watchClasp'), w);
  showPursuit(el('watchPursuit'), w);
  showChase(el('watchChase'), w);
  showSplitWatch(el('watchSplit'), w);
  const mixes = new Set();
  for (const body of w.population) mixes.add(body.observation.cellMix);
  el('mixes').textContent = mixes.size + (mixes.size === 1 ? ' cell mix' : ' cell mixes');
  const d = w.divergence;
  el('diversity').textContent = d?.contrasts == null
    ? quantity(d?.branches ?? 0, 'form') : quantity(d.contrasts, 'pair');
  el('diversity').title = 'Last survey at tick ' + (d?.tick ?? 0).toLocaleString() +
    (d?.contrasts == null ? '. Pair count available at the next survey.' :
      '. Each pair counts once. A form can differ from several others.');
  const lines = (d?.evidence ?? []).filter((e) => w.living.has(e.id)).slice(0, 4);
  el('branches').innerHTML = lines.length
    ? lines
        .map((e) => {
          const body = w.living.get(e.id);
          return `<button class="specimen" data-body="${body.id}" title="${e.uncertainty}">
    ${portrait(body)}<div class="barbox">${e.status === 'branch' ? branchName(e.form) : e.status === 'candidate' ? 'Possible shift' : 'Replacement'}
    <small>${e.status === 'branch' ? e.living + ' vs ' + e.relatives + ' living' : e.living + ' living'} · ${quantity(e.generations, 'generation')}<br>${e.shifts.slice(0, 2).join(' · ')}</small></div>${icon('right')}</button>`;
        })
        .join('')
    : '<p>Watching for inherited differences that persist across generations while related populations continue to reproduce.</p>';
  const areas = w.regions.areas,
    here = w.regions.regionAt(view.x, view.y);
  el('regionCount').textContent = areas.length + ' surveyed';
  const ranked = areas.slice().sort((a, b) => a.depth - b.depth);
  el('regional').innerHTML = [...new Set([here, ranked[0], ranked.at(-1)])]
    .map(
      (a) =>
        `<button class="specimen" data-region="${a.id}">${dot(a === here ? '#66ebcb' : '#7494b1')}<div class="barbox">${a.name} · ${a.population.toLocaleString()}<small>${quantity(a.births, 'birth')} · ${quantity(a.arrivals.bodies, 'arrival')} · ${quantity(a.arrivals.seeds, 'incoming seed')}</small></div>${icon('right')}</button>`,
    )
    .join('');
  showRelief(el('seabed'), w);
  const sample = el('specimen');
  const region = el('nearby').checked ? here.id : null;
  const main = el('findTrait').value, also = el('andTrait').value;
  const crossing = !!w.passages && (arrivalMask.has(main) || arrivalMask.has(also));
  const includes = key => main === key || also === key;
  const grain = includes('grainCaught') || includes('grainMissed');
  el('grainHint').hidden = !grain;
  el('biteCommandsHint').hidden = !includes('biteCommands');
  el('biteInputsHint').hidden = !includes('biteInputs');
  el('outlookHint').hidden = !includes('mouthOutlook');
  el('forecastHint').hidden = !includes('mouthForecast');
  el('lessonHint').hidden = !includes('mealLesson');
  el('bankHint').hidden = !crossing;
  if (crossing) el('bankHint').textContent = 'Living arrivals since tick ' + w.passages.start.toLocaleString() +
    '. Banks follow the starting resource map. The region filter uses current location.';
  const findBranch = includes('reach') || includes('activeTip');
  el('armHint').hidden = !includes('mirroredArms') && !includes('radialArms');
  const hint = includes('activeSpine') ? 'At least one muscle is pulling on a spinal joint this tick. Follow an animal to compare muscle effort with the actual bend.'
    : includes('repeatedFork') ? 'At least two forks from the same mutation remain connected. Their tissues can differ.'
    : includes('nestedFork') ? 'A branch forks again. Mint rings mark the junctions in the inherited and living body.'
    : includes('shaftFork') ? 'A shaft has a joint with a side branch still attached. Deeper forks appear first.'
    : includes('pairedLimbs') ? 'At least two sections of the spine still have a limb on each side. Select an animal to see its spine.'
    : includes('distinctEnds') ? 'The cells at the two ends of the longest intact stretch of spine are different tissue types.'
    : includes('segmented') ? 'At least three spine cells remain linked in a row. Select an animal to see its spine.'
    : includes('thornArms') ? 'At least two living arms carry thorns at the same position. Read outward from the center. The supports can differ.'
    : includes('matchingArms') ? 'At least two living arms have the same first two tissues, reading outward from the central cell.'
    : includes('mountedStroke') ? 'The stroke is enabled and every copy has a matching joint. Its age window may be closed. Growth still needs space and energy.'
    : includes('birthTurn') ? 'A parent gave birth in the last 60 ticks and energy is still flowing the other way. Follow it to see up to two partners. A dotted rim marks the newborn.'
    : includes('claspLinked') ? 'Two suppliers also transfer energy between them this tick. Choose Between partners in Living grips to watch their connection.'
    : includes('growthReturn') ? 'The final growth instruction points back to an earlier site. This organism may never reach that step.'
    : includes('armRoles') ? 'Two living cells at matching positions have different roles. Either side may have changed.'
    : includes('extraRay') ? 'Orange rings mark the arm added at this birth, including any forks. The living view follows its surviving cells.'
    : includes('armBuds') ? 'Pink rings mark the cells added by division on matching arms at this birth. Some may since have been shed.'
    : includes('armCarrier') ? 'Includes descendants with a copied position in their plan, even after shedding.'
    : includes('duplicatedArm') ? 'Only the first animal to carry a new copy. Choose Inherited a copied arm for descendants.' : '';
  el('copyHint').hidden = !hint;
  if (hint) el('copyHint').textContent = hint;
  el('branchHint').hidden = !findBranch;
  if (findBranch) el('branchHint').querySelector('span').hidden = !includes('activeTip');
  const last = sample.dataset.body;
  const {learners,activeBrains,grips,transmitted,count,body} = observeLife(w, main, region,
    last == null ? null : Number(last), advance, also);
  el('nearbyLabel').textContent = here.name + ' only';
  el('matches').textContent = quantity(count, 'match', 'matches');
  el('another').disabled = count < 2;
  el('noMatch').hidden = !!body;
  sample.hidden = !body;
  delete sample.dataset.familyPair;
  delete sample.dataset.mountedSite;
  if (body) {
    sample.dataset.body = body.id;
    if (includes('mountedStroke')) sample.dataset.mountedSite = mountedKey(w, body);
    const filter=familyFilter(main,also);
    const group=filter && familyTarget(w,body.id,filter);
    if(group)sample.dataset.familyPair=group.a+'/'+group.b;
    const area = w.regions.areas[body.observation.regionId];
    const branch = findBranch && extendedBranch(body);
    const past = includes('pastLifespan') && pastLifespan(body);
    const origin = (includes('armCarrier') || includes('armRoles')) ? armOrigin(body, w.founders) : null;
    const pattern = forkKeys.has(main) || forkKeys.has(also) ? forkLabel(body) :
      includes('activeSpine') || segmentKeys.has(main) || segmentKeys.has(also) ? segmentLabel(body) :
      includes('thornArms') ? repeatedArmLabel(body, 'thornArms') :
      includes('matchingArms') && repeatedArmLabel(body);
    sample.innerHTML = `${portrait(body, !!pattern)}<div class="barbox">${grain ? 'Watch' : 'Follow'} #${body.id}
      <small>${area.name} · Gen ${body.generation} · ${quantity(body.massPoints.length, 'cell')}</small>
      ${group ? '<small class="branch-label">'+(filter==='childOfGrip'?'Parents #'+group.a+' &amp; #'+group.b:
        'With #'+(group.a===body.id?group.b:group.a)+' · '+quantity(group.young.length,'living child','living children'))+'</small>' : ''}
      ${crossing ? '<small class="branch-label">' + arrivalLabel(w, body) + '</small>' : ''}
      ${origin != null ? '<small class="branch-label">Arm copied in #' + origin + '</small>' : ''}
      ${pattern ? '<small class="branch-label">' + pattern + '</small>' : ''}
      ${past ? '<small class="branch-label">' + quantity(past, 'cell') + ' past the original limit</small>' : ''}
      ${branch ? '<small class="branch-label">' + branchLabel(branch) + '</small>' : ''}</div>${icon('right')}`;
  } else delete sample.dataset.body;
  const genetic = w.controller === 'genetic';
  const adaptive = w.controller === 'adaptive';
  el('learners').textContent = adaptive ? quantity(activeBrains, 'active brain') :
    genetic ? 'Genetic rhythms' : learners.toLocaleString() + ' learning';
  const ds = w.dispersal.stats;
  el('lifeStats').innerHTML =
    `<div class="metrics">${metric('Gripping', grips)}${metric('Pollinated', ds.pollinated)}${metric('Sprouted', ds.germinated)}</div>` +
    (adaptive ? reading('Rhythm alone', (w.population.length - activeBrains).toLocaleString()) +
      reading('With learning updates', learners.toLocaleString()) : '') +
    (genetic ? '' : reading('Received learned changes', transmitted)) +
    seedStock(w.dispersal) + livingSprouts(w) + feedingTotals(ds) +
    (w.admissions?.delayedTicks
      ? `<p>The population limit delayed reproduction on ${quantity(w.admissions.delayedTicks, 'tick')} since this run began.</p>`
      : '');
  showPassages(el('passages'), w);
  el('events').innerHTML =
    w.events
      .slice(0, 4)
      .map(
        (e) =>
          `<button class="log" data-body="${e.id}" data-root="${e.root}">${dot(w.living.has(e.id) ? formColor(w.living.get(e.id)) : '#8197aa')}<span><strong>Organism #${e.id}</strong>${e.text}</span><time>${clock(e.tick)}</time></button>`,
      )
      .join('') || '<p>The first birth will appear here.</p>';
}

// Live cards above a pinned reading appear and disappear as the animal
// moves. Preserve the visible row's position across DOM replacement. Once
// the reader scrolls away, or a remap loses the pin, leave the scroll alone.
export function retainReading(pane, pin, childId, coatOwner) {
  if (coatOwner != null) {
    const restore = anchorReading(pane,['#coatCells'],'owner',String(coatOwner));
    if (restore) return restore;
  }
  const field = pin?.startsWith('response-') ? 'response' : pin?.startsWith('feed-') ? 'feed' : null;
  if (field) {
    const sections = field === 'feed' ? ['.feed-map', '.feeding-watch'] : ['#sensoryHistory'];
    const selectors = sections.map(section => section + ' [data-' + field + '][aria-pressed="true"]');
    const restore = anchorReading(pane,selectors,field,pin);
    if (restore) return restore;
  }
  if (childId != null) return anchorReading(pane,['#parentGrip'],'child',String(childId));
}

function anchorReading(pane,selectors,field,pin) {
  const scroller = pane.parentElement;
  if (!scroller || pane.hidden) return;
  const viewport = scroller.getBoundingClientRect();
  if (viewport.bottom <= viewport.top) return;
  for (const selector of selectors) {
    const row = pane.querySelector(selector);
    if (row?.dataset[field] !== pin) continue;
    const before = row.getBoundingClientRect();
    if (before.bottom <= viewport.top || before.top >= viewport.bottom) continue;
    return () => {
      const next = pane.querySelector(selector);
      if (next?.dataset[field] !== pin) return;
      const delta = next.getBoundingClientRect().top - before.top;
      if (Math.abs(delta) >= .5) scroller.scrollTop += delta;
    };
  }
}

export function details(w, body, follow, pin = null, previousId = null, firstForm = null, trailAge = null, fieldPair = null, split = null, peerPage = 0, tracked = null, meal = null) {
  const pane = el('details');
  if (!body) {
    // The empty inspector has no live values. Keep its focus and hit target
    // stable even when an expensive tick spans several display frames.
    if (pane.querySelector('#pick')) return;
    pane.innerHTML =
      '<section class="block"><h2>Inspect an organism</h2><p>Select a glowing cluster in the water to see how it feeds, moves and reproduces.</p><button class="secondary" id="pick">Find an organism</button></section>';
    return;
  }
  if (w.buffers && w.living.has(body.id) && w.selectedId !== body.id) {
    pane.innerHTML =
      '<section class="block"><h2>Organism #' +
      body.id +
      '</h2><p>Reading the next complete observation…</p></section>';
    return;
  }
  const { observation: obs, id } = body;
  const development = w.buffers ? (w.selectedId === id ? w.development : null) : inspectDevelopment(body, w.rules, w.state?.fluidField, w.living, w.dispersal);
  const adaptive = w.controller === 'adaptive';
  const genetic = usesRhythm(w.controller);
  const policySource = genetic ? null : body.policyParentId ?? obs.policyParentId;
  const waiting = !genetic && (body.waitingPolicy ?? !!body.latePolicy);
  const sourceName = policySource === obs.donor ? 'Pollen' : obs.donor != null ? 'Recipient' : 'Parent';
  const alive = w.living.has(id);
  const sample = !genetic && alive && (w.buffers ? development?.membraneSample : lastMembraneSample(w, body));
  const energy = alive && energyTrailPanel(development?.path, trailAge, pin === 'life-path', body.nectarEaten > 0);
  const grainFocus = el('watchGrain')?.matches?.(':focus-visible');
  const feedFocus = pane.querySelector?.('[data-feed]:focus-visible');
  const segmentFocus = pane.querySelector?.('[data-segment]:focus-visible')?.dataset?.segment;
  const trailFocus = energy && el('energyTrail')?.querySelector?.('button:focus-visible');
  const turn = sample && traceTurnPanel(sample.turn,w.rules,w.tick);
  const lesson = !genetic && alive && mealLessonPanel(w,body);
  const signals = sample && membraneSignals(sample, w.rules, w.tick, id, el('membraneSignals'));
  const upkeep = alive && metabolismPanel(body, development?.membrane?.basal, development?.expenses, w.rules);
  const power = alive && powerPanel(w, body);
  const encounters = el('gripPartners');
  const focusPeer = pane.querySelector?.('[data-grip-peer]:focus-visible, [data-grip-between]:focus-visible, [data-grip-trio]:focus-visible');
  const focusEater = pane.querySelector?.('[data-seed-meal]:focus-visible')?.dataset.body;
  const peer = focusPeer?.dataset.owner === String(id) ? focusPeer.dataset : null;
  const gripFocus = encounters?.dataset?.id===String(id) && encounters.querySelector('summary:focus-visible');
  const rates=el('membraneRates');
  const rateFocus=rates?.dataset?.id===String(id) && rates.querySelector('summary:focus-visible');
  // A tracked trio has no single preferred partner.
  const partner = tracked?.trioTones ? null : tracked?.a === body.id ? tracked.b : tracked?.b === body.id ? tracked.a : null;
  const clasp = claspPanel(w,body,development,reading,relation,encounters,rates,partner,tracked?.trioTones);
  const family = alive && familyPanel(w,body,portrait);
  const parentGrip = parentGripPanel(w,body,reading,relation);
  const canopy = alive && canopyPanel(canopyReport(w,body));
  const filter = alive && filterPanel(w, body, reading);
  const defense = alive && defensePanel(w, body, development, reading);
  const shell = alive ? surfacePanel(development?.surface, body.massPoints.length, w.tick, reading, w.rules, genetic, body, development?.ages, pin) : '';
  const cells = shell && el('coatCells');
  const sameCells = cells?.dataset?.owner === String(id);
  const restoreReading = alive && (pin || obs.parentGrip || sameCells)
    ? retainReading(pane, pin, obs.parentGrip && id, sameCells ? id : undefined) : undefined;
  const coatScroll = sameCells && cells.scrollTop;
  const coatFocus = sameCells && cells.matches(':focus-visible');
  const coatKey = sameCells && cells.querySelector('[data-coat-cell]:focus-visible')?.dataset.coatCell;
  const reserves = alive ? circulationPanel(body, development?.circulation, reading, w.rules) : '';
  const local = w.rules >= LOCAL_ENERGY_RULES && !!reserves;
  const support = alive && structuralView(body, w.rules, development, el('cellSupport'), pin, w.canCompare);
  const provisions = w.rules >= PROVISION_RULES;
  const bites = alive ? recentBites(w, body) : '';
  const group = alive ? armGroup(w, body) : null;
  const position = w.recordedTrace?.tissueMode && w.recordedTrace.paths.get(id)?.position;
  const nd = genetic ? null : body.brain?.brainNode?.neuronData;
  const brainOff = adaptive && development?.modulation?.active && power?.silentNeurons === development.modulation.neurons;
  const control = brainOff ? 'Adaptive rhythm · brain offline' :
    adaptive ? (development?.modulation?.active ? 'Adaptive rhythm · brain active' : 'Rhythm alone') :
    genetic ? 'Genetic rhythms' :
    power?.coreOff ? 'Neural control · core offline' :
    body.massPoints.some((p) => p.neuronData?.isBrain) ? 'Neural control' : 'No active neural tissue';
  const evidence = w.descent.inspect(body.id)?.evidence;
  const formId = body.formId ?? obs.descent?.form;
  const kin = livingKin(w.population, body);
  const youngerParent = backcrossChild(body, w.living);
  const olderParent = youngerParent === obs.parent ? obs.donor : obs.parent;
  function relation(label, id) {
    return w.living.has(id)
      ? `<button class="relation" data-body="${id}"><span>${label}</span><b>#${id} ${icon('right')}</b></button>`
      : reading(label, '#' + id + ' · deceased');
  }
  const feeding = alive && feedingProfile(w, body, development?.ages, pin);
  const fields = alive && fieldPanel(w,body,reading,relation,fieldPair);
  const sources = lifetimeSources(body, development?.diet, w.rules);
  const sum = sources.reduce((n, s) => n + s[1], 0);
  const counts = new Map();
  for (const p of body.massPoints) {
    const role=isThorn(p) ? 'Thorn' : p.nodeType;
    counts.set(role,(counts.get(role) || 0)+1);
  }
  pane.innerHTML = `<section class="block profile">
    ${previousId == null ? '' : `<button class="kin-back" data-return-to="${previousId}">${icon('right')} Back to #${previousId}</button>`}
    ${body.massPoints.length ? (development ? bodyComparison(body, development, nodeNames, alive, pin, position, group?.pair, feeding?.number) : portrait(body)) : ''}
    ${alive && development ? sharedPanel(w,body,pin,peerPage) : ''}
    <h2 style="color:${formColor(body)}">Organism #${id}</h2>
    <small>${alive ? 'Generation ' + body.generation + ' · ' + control : !body.unstableReason ? 'Last seen · no longer living' : 'Died · ' + (body.unstableReason === 'energy_depleted' ? 'Energy depleted' : body.unstableReason === 'node_old_age_exhaustion' ? 'Old age' : 'Unstable body')}</small>
    ${alive && w.fluid.land ? '<small class="footing">' + footingLabel(w,body) + '</small>' : ''}
    ${alive && w.fluid.land ? footPanel(body, development, pin) : ''}
    ${feeding ? feeding.map : ''}
    ${alive ? `<button class="secondary" id="follow">${icon('follow')}${follow ? 'Stop following' : 'Follow organism'}</button>` : ''}
    ${alive ? encounterButton(w, body) : ''}
    ${alive ? mealButton(development?.firstMeals) : ''}
    ${alive && waiting ? `<p class="late-policy">${sourceName} #${policySource} passed on neural weights. They can take effect if a first neuron grows.${w.canCompare ? ' Choose “Test parental learning” in Two futures.' : ''}</p>` : ''}
    ${alive && w.canCompare && development?.trialOptions?.length ? `<button type="button" class="sense-link" id="compareWorld" aria-haspopup="dialog" aria-controls="trialDialog">
      <span>Run an experiment</span><b>Two futures</b>${icon('right')}</button>` : ''}
    <div class="metrics">${metric('Age', clock(body.absoluteAgeTicks))}${metric('Cells', body.massPoints.length)}${metric('Young', obs.offspring)}</div>
    ${split?.id === id ? splitCard(split) : ''}
    ${alive && w.rules >= 70 ? reading(dot('#ffa157') + 'Body contact', impactLabel(body)) : ''}
    ${fields ? `<button class="sense-link" type="button" aria-controls="fieldForces">
      <span>Push and pull</span><b>${fieldPair ? "Tracking pair" : "Active this tick"}</b>${icon('right')}</button>` : ''}
    ${clasp ? `<button class="sense-link" type="button" aria-controls="livingGrips">
      <span>${clasp.title}</span><b>${clasp.summary}</b>${icon('right')}</button>` : ''}
    ${family ? `<button class="sense-link" type="button" aria-controls="gripFamily">
      <span>Family contacts</span><b>${family.summary}</b>${icon('right')}</button>` : ''}
    ${parentGrip ? `<button class="sense-link" type="button" aria-controls="parentGrip">
      <span>Parents at pollination</span><b>${parentGrip.summary}</b>${icon('right')}</button>` : ''}
    ${canopy ? `<button class="sense-link" type="button" aria-controls="canopy">
      <span>${canopy.title}</span><b>${canopy.summary}</b>${icon('right')}</button>` : ''}
    ${filter ? `<button class="sense-link" type="button" aria-controls="filterFeeding">
      <span>${filter.title}</span><b>${filter.summary}</b>${icon('right')}</button>` : ''}
    ${defense ? `<button class="sense-link" type="button" aria-controls="fangMechanics">
      <span>${defense.title}</span><b>${defense.summary}</b>${icon('right')}</button>` : ''}
    ${shell && development.surface.layers ? `<button class="sense-link" type="button" aria-controls="livingShell">
      <span>Living shell</span><b>${development.surface.coated} of ${body.massPoints.length} coated</b>${icon('right')}</button>` : ''}
    ${local ? `<button class="sense-link" type="button" aria-controls="cellReserves">
      <span>Cell reserves</span><b>${power?.summary ?? (body.massPoints.length === 1 ? 'View cell' : 'View map')}</b>${icon('right')}</button>` :
    power ? `<button class="sense-link" type="button" aria-controls="cellPower">
      <span>Local power</span><b>${power.summary}</b>${icon('right')}</button>` : ''}
    ${lesson ? `<button class="sense-link" type="button" aria-controls="mealLesson">
      <span>Meal &amp; thrust</span><b>${lesson.label}</b>${icon('right')}</button>` : ''}
    ${upkeep ? `<button class="upkeep-link" type="button" aria-controls="upkeep" title="Inspect the cost of keeping these cells alive">
      <span>Base upkeep</span><b>${development.membrane.basal.current.toFixed(1)} /s</b>${icon('right')}</button>` : ''}
    ${support ? `<button class="sense-link" type="button" aria-controls="cellSupport" title="Test which single cell loss would shed the most other cells">
      <span>Cell support</span><b>${support.summary}</b>${icon('right')}</button>` : ''}
    ${signals ? `<button class="sense-link" type="button" aria-controls="membraneSignals" title="Inspect the last measured neural inputs by cell">
      <span>Membrane signals</span><b>${signals.range}</b>${icon('right')}</button>` : ''}
    ${turn ? `<button class="sense-link" type="button" aria-controls="traceTurn">
      <span>Food trace &amp; thrust</span><b>${turn.label}</b>${icon('right')}</button>` : ''}
    ${energy ? `<button class="trail-link" type="button" aria-controls="energyTrail">
      <span>Food &amp; reserves</span><b>${development.path.age.toLocaleString('en-US')} ticks</b>${icon('right')}</button>` : ''}
    ${alive ? islandLink(w, body) : ''}
    </section>
    ${alive ? segmentPanel(w, body, pin, development?.flexion) : ''}
    ${family?.html ?? ''}
    ${clasp?.html ?? ''}
    ${canopy?.html ?? ''}
    ${filter?.html ?? ''}
    ${defense?.html ?? ''}
    ${adaptive && alive ? modulationPanel(development?.modulation, reading, bar, brainOff) : ''}
    ${genetic && alive ? rhythmPanel(development, body.absoluteAgeTicks, counts, pin, w.rules, spacingDetail(w,body), habitatDetail(w,body)) : ''}
    ${genetic && alive ? eyeResponsePanel(body, development?.eyeResponses) : ''}
    ${alive ? affinityPanel(w,body) : ''}
    ${alive ? chemistryPanel(body, development?.chemistry) : ''}
    ${lesson?.html ?? ''}
    ${bites}
    ${alive ? pressurePanel(w, body, reading) : ''}
    ${local ? reserves : ''}
    ${power?.html ?? ''}
    ${local ? '' : reserves}
    ${alive ? fangPanel(body, development?.fangs, w.rules, reading) : ''}
    ${alive ? bodyMapPanel(body, development, reading, w.rules, w.tick) : ''}
    ${alive ? uptakePanel(w, body, reading) : ''}
    ${alive ? visionPanel(body, development?.vision, reading, w.rules, w) : ''}
    ${alive ? foodPanel(w, body, reading) : ''}
    ${shell}
    ${alive ? linkPanel(w, body, reading, dot, development?.linkUpkeep) : ''}
    ${signals?.html ?? ''}
    ${turn?.html ?? ''}
    ${alive && w.rules >= MEMBRANE_RULES ? membranePanel(development?.membrane, reading, metric, w.rules) : ''}
    ${upkeep || ''}
    ${support?.html ?? ''}
    ${alive && provisions ? provisionPanel(development?.provisions, reading, metric, bar, w.rules) : ''}
    ${alive ? experiencePanel(development?.experience, w.living, w.controller) : ''}
    ${armGroupPanel(group, relation)}
    ${alive ? motionPanel(development?.motion, development?.path, pin) : ''}
    ${parentGrip?.html ?? ''}
    ${alive ? journeyPanel(w, body, pin) : ''}
    ${alive ? pollenPanel(body, development, w.rules, reading) : ''}
    ${alive ? seedTraits(development?.seed, w) : ''}
    ${meal ? `<section id="selectedMeal" class="block" tabindex="-1">
      <div class="sectionhead"><h2>Energy taken from this seed</h2></div>
      ${mealCard(w,meal,id)}
      <p>Last observed bite at tick ${meal.last.toLocaleString()}. Amounts include energy reserved for offspring.</p>
    </section>` : ''}
    ${alive ? dietPanel(development?.diet, pin) : ''}
    ${crossPanel(body, development, waiting ? null : policySource, alive && w.hasPositionSources)}
    ${alive ? routeProfile(w, id, pin) : ''}
    ${alive ? jointPanel(development?.joints, pin, development?.sites) : ''}
    ${alive ? censusDetail(w, body) : ''}
    <section class="block"><div class="sectionhead"><h2>Energy</h2><small>${Math.round(body.creatureEnergy)} / ${Math.round(body.currentMaxEnergy)}</small></div>
    ${bar((body.creatureEnergy * 100) / Math.max(1, body.currentMaxEnergy), '#7ce9c8')}
    ${alive ? directBirthNote(body, development, reading, w.rules) : ''}
    ${provisions ? '<p>Gross lifetime intake, before setting any aside</p>' : alive ? '' : '<p>Lifetime intake</p>'}
    ${sum ? sources.map(([s, v, c]) => reading(dot(c) + s,
      (v > 0 && v < .1 ? '&lt;0.1' : v.toLocaleString('en-US',{maximumFractionDigits:1})) + ' · ' +
      (v > 0 && v * 100 < sum ? '&lt;1' : Math.round(v * 100 / sum)) + '%')).join('') : '<small>No energy collected yet.</small>'}
    ${feeding ? feeding.detail : ''}
    ${alive ? exchangePanel(w, body, !bites) : ''}
    </section>
    ${energy || ''}
    ${
      nd
        ? `<section class="block"><h2>Neural activity</h2>
    ${reading('Inputs · hidden units · outputs', nd.inputVectorSize + ' · ' + nd.hiddenLayerSize + ' · ' + nd.outputVectorSize / 2)}
    ${reading(development?.experience ? 'Updates in this brain' : 'Learning updates', nd.learningUpdates ?? 0)}
    ${development?.memory ? '' : reading('Memory activity', (nd.memoryStrength || 0).toFixed(3))}
    ${expectationPanel(nd, w.rules, reading, development?.anticipation)}
    ${creditPanel(development?.creditDecay)}
    ${investmentPanel(nd.lastInvestment)}
    ${nd.latePolicyAge !== undefined ? reading('First controller grew', 'Age ' + nd.latePolicyAge.toLocaleString('en-US') + ' ticks') : ''}
    ${reading(nd.latePolicyAge !== undefined ? 'Weight shift at growth' : 'Weight shift at birth', (nd.inheritedLearning || 0).toPrecision(3))}
    ${Number.isSafeInteger(policySource) ? reading('Neural inheritance', sourceName + ' #' + policySource) : ''}
    ${nd.deferredTransfers ? reading(nd.dormantTransfers ? 'From parent at growth' : 'Weights and biases set at growth', nd.deferredTransfers) +
      reading('With learned changes', nd.deferredChanges ?? 0) +
      reading('Of those, motor controls', nd.deferredMotorChanges ?? 0) : ''}
    ${nd.deferredLocalChanges ? reading('Of those, local memory', nd.deferredLocalChanges) : ''}
    ${nd.dormantTransfers ? reading('Wiring skipped a generation', nd.dormantTransfers) +
      '<p>These weights and biases lay dormant in the parent. Matching tissue grew here and recovered the inherited values without the grandparent’s learned changes.</p>' : ''}
    <p>Working memory resets at birth.${development?.retention || w.rules >= 43 ? '' : ' Matching connections can carry a quarter of a parent’s learned change.'}${nd.deferredTransfers ? ' Counts include changes applied when new tissue grew, even if later learning changed them again.' : ''}</p></section>`
        : ''
    }
    ${genetic ? '' : retentionPanel(development?.retention, obs.parent == null)}
    ${alive && !genetic ? responsePanel(development?.responses, pin) : ''}
    ${fields || ''}
    ${alive ? motorPanel(development?.motors, pin, w.rules, development?.motorReach, w.tick) : ''}
    ${alive && !genetic ? memoryPanel(development?.memory, pin) : ''}
    ${development ? musclePanel(body, development, nodeNames, reading, pin) : ''}
    ${development ? developmentPanel(body, development, reading, pin, alive, w.bodyScale) : ''}
    <section class="block"><h2>Inheritance</h2>
    ${reading('Region', w.regions.areas[obs.regionId].name)}
    ${Number.isSafeInteger(formId) ? reading('Inherited form', '#' + formId) : ''}
    ${alive && Number.isSafeInteger(formId) && w.hasFormIds ? `<div class="compareForms">
      <button class="secondary" data-form="${formId}">${firstForm === null
        ? 'Compare ranges with another form'
        : firstForm === formId ? 'Cancel comparison of #' + firstForm
        : 'Compare #' + firstForm + ' with #' + formId}</button>
      ${firstForm !== null && firstForm !== formId ? '<button type="button" class="clearForm" aria-label="Cancel form comparison" title="Cancel form comparison">×</button>' : ''}
    </div>` : ''}
    ${
      evidence
        ? `<h3>${evidence.status === 'branch' ? branchName(evidence.form) : 'Evidence of change'}</h3>
      <p>${evidence.shifts.join(' · ')}<br>${evidence.uncertainty}</p>
      ${reading('Births in this branch', evidence.births)}${reading('Crosses', evidence.crossings)}
      ${evidence.comparison && w.living.has(evidence.comparison.id) ? `<button class="secondary" data-body="${evidence.comparison.id}">Compare with #${evidence.comparison.id} ${icon('right')}</button>` : ''}`
        : ''
    }
    ${obs.descent?.axes ? reading('Variant carried for', quantity(obs.descent.depth, 'generation')) : ''}
    ${obs.parent == null ? '<p>Initial population</p>' : relation(obs.donor == null ? 'Parent' : 'Seed parent', obs.parent)}
    ${obs.donor == null ? '' : relation('Pollen parent', obs.donor)}
    ${development?.cross && Number.isSafeInteger(development.cross.frame) && Number.isSafeInteger(development.cross.copied)
      ? reading('Body frame', '#' + development.cross.frame) +
        reading('Sites copied from other parent', development.cross.copied) : ''}
    ${youngerParent != null ? `<p class="backcross"><strong>Backcross</strong> · #${olderParent} is also a parent of #${youngerParent}. That makes #${youngerParent} both a parent and a half-sibling of #${id}.</p>` : ''}
    ${(obs.parent != null || obs.change === 'Introduced by the population floor') && obs.change ? '<p>' + obs.change + '</p>' : ''}
    ${reading('Living siblings', kin.siblings)}
    ${kin.throughDonorOnly ? reading('Shared pollen parent only', kin.throughDonorOnly) : ''}
    ${reading('Living offspring', kin.children)}
    ${reading('Others with this cell mix', kin.sameMix)}
    ${development ? '' : reading('Growth events', body.growthEventsCompleted || 0)}
    ${kin.child ? relation('Youngest offspring', kin.child.id) : ''}
    ${kin.sibling ? relation('Youngest sibling', kin.sibling.id) : ''}
    ${kin.pollenSibling && kin.pollenSibling !== kin.sibling && kin.pollenSibling.id !== youngerParent ? relation('Pollen-side sibling', kin.pollenSibling.id) : ''}
    ${
      obs.ancestors.length
        ? '<h3>Recent ancestors</h3><small>Follows the seed parent at each cross.</small>' +
          obs.ancestors
            .map(
              (a) =>
                `<button class="ancestor" data-body="${a.id}" ${w.living.has(a.id) ? '' : 'disabled'}><b>G${a.generation} · #${a.id} · ${quantity(a.cells, 'inherited cell')} ${w.living.has(a.id) ? '↗' : ''}</b><small>${a.change}</small></button>`,
            )
            .join('')
        : ''
    }
    <h3>Cell functions</h3>${[...counts].map(([type, n]) => '<span class="pill">' + dot(type==='Thorn'?'#ffefcb':tissueColor(type)) + (nodeNames[type]??type) + ' × ' + n + '</span>').join('')}
    </section>`;
  if (signals) signals.bind(el('membraneSignals'));
  if (support) support.bind(el('cellSupport'));
  if (coatScroll) el('coatCells').scrollTop = coatScroll;
  if (coatFocus) el('coatCells').focus({ preventScroll:true });
  if (coatKey) (pane.querySelector('[data-coat-cell="' + coatKey + '"]') ?? el('coatCells')).focus({ preventScroll:true });
  if (/^segment--?\d+$/.test(segmentFocus))
    pane.querySelector('[data-segment="' + segmentFocus + '"]')?.focus({preventScroll:true});
  if (feedFocus && /^feed-[\d-]+$/.test(feedFocus.dataset.feed)) {
    const container = feedFocus.closest('.feed-map') ? '.feed-map' : '.feeding-watch';
    pane.querySelector(container + ' [data-feed="' + feedFocus.dataset.feed + '"]')?.focus({preventScroll:true});
  }
  if (grainFocus) el('watchGrain')?.focus?.({preventScroll:true});
  if (rateFocus) el('membraneRates')?.querySelector('summary')?.focus({preventScroll:true});
  if (peer != null) {
    const panel = el('livingGrips');
    const target = panel?.querySelector(peer.gripTrio != null ? '[data-grip-trio="' + peer.gripTrio + '"]' :
      peer.gripBetween != null ?
      '[data-grip-between="' + peer.gripBetween + '"]' : '[data-grip-peer="' + peer.gripPeer + '"]');
    (target ?? panel)?.focus({preventScroll:true});
  }
  if (gripFocus) el('gripPartners')?.querySelector('summary')?.focus({preventScroll:true});
  if (focusEater && meal) (pane.querySelector('[data-seed-meal][data-body="' + focusEater + '"]') ??
    el('selectedMeal'))?.focus({preventScroll:true});
  restoreReading?.();
  if (energy) {
    const section = el('energyTrail');
    if (section) section.tabIndex = -1;
    if (trailFocus) {
      const selector = trailFocus.hasAttribute('data-trail-map') ? '[data-trail-map]' :
        trailFocus.dataset.trailPeak ? '[data-trail-peak="' + trailFocus.dataset.trailPeak + '"]' :
        trailFocus.dataset.trailAge === 'live' ? '[data-trail-age="live"]' :
          trailFocus.matches(':first-child') ? '.trail-steps button:first-child' : '.trail-steps button:last-child';
      const target = section?.querySelector(selector);
      (target?.disabled ? section.querySelector('[data-trail-age="live"]') : target)?.focus({ preventScroll: true });
    }
  }
}

const settings = {
  light: ['Sunlight', 'Energy available to chloroplasts.'],
  food: ['Food supply', 'Rate at which new food enters the water.'],
  current: ['Current strength', 'Strength of currents throughout the water.'],
  mutation: [
    'Anatomy variation',
    'Scales inherited changes to cell roles and shape. Other traits can still vary.',
  ],
};
export function tune(world) {
  const controls =
    world.rules >= 32
      ? {
          ...settings,
          mutation: [
            'Mutation strength',
            'Scales mutations at conception. At 0%, parents can still combine traits, and offspring still grow' +
              (world.controller === 'genetic' ? '.' : world.controller === 'adaptive' ?
                '. Active brains can still learn.' : ' and learn.'),
          ],
        }
      : settings;
  el('settings').innerHTML = Object.entries(controls)
    .map(
      ([key, [label, hint]]) =>
        `<label><div class="sectionhead">${label}<output id="${key}Value">${world.controls[key]}%</output></div>
    <input type="range" min="0" max="200" step="1" value="${world.controls[key]}" data-setting="${key}" aria-label="${label}">
    <small>${hint}</small></label>`,
    )
    .join('');
  el('settings').oninput = ({ target }) => {
    const key = target.dataset.setting;
    world.controls[key] = Number(target.value);
    world.setControls?.({ [key]: Number(target.value) });
    el(key + 'Value').textContent = target.value + '%';
  };
  el('resetSettings').onclick = () => {
    const defaults = habitatDefaults(world.habitat, world.rules);
    Object.assign(world.controls, defaults);
    world.setControls?.(defaults);
    tune(world);
  };
}

/** Smooth bursty meals over one second. Legend totals use the full visible window. */
function dietChart(samples) {
  const colors = ['#bde978', '#ffd376', '#ff8d78'],
    names = ['Light', 'Food', 'Prey'];
  const totals = [0, 0, 0],
    recent = [0, 0, 0],
    curves = [[], [], []];
  for (const [i, s] of samples.entries()) {
    for (let k = 0; k < 3; k++) {
      totals[k] += s.intake[k];
      recent[k] += s.intake[k] - (samples[i - 4]?.intake[k] || 0);
    }
    const sum = recent[0] + recent[1] + recent[2];
    let y = 80;
    for (let k = 0; k < 3; k++) {
      if (sum > 1e-6) y -= (76 * recent[k]) / sum;
      curves[k].push(y);
    }
  }
  const total = totals.reduce((a, b) => a + b, 0);
  el('sources').innerHTML = totals
    .map(
      (v, i) =>
        '<div>' +
        dot(colors[i]) +
        names[i] +
        '<b>' +
        (total ? Math.round((v / total) * 100) + '%' : '–') +
        '</b></div>',
    )
    .join('');
  el('dietChart').innerHTML = curves
    .map((curve, k) => {
      const points = curve.map((y, i) => 'L' + (275 * i) / Math.max(1, curve.length - 1) + ',' + y).join('');
      return '<path d="M0,80' + points + 'L275,80Z" fill="' + colors[k] + '" fill-opacity=".77"/>';
    })
    .reverse()
    .join('');
}
