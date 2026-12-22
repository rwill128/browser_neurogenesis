import { SURFACE_RULES, LOCAL_COAT_RULES, validSurface, validCoatTarget } from '../full-sim/js/classes/surfaceGenes.mjs';
import { coverageGoal, REPAIR_DELAY, shellUnitCost } from '../full-sim/js/classes/livingSurface.mjs';
import { BITE_PRESSURE_RULES, LOAD_RULES } from '../full-sim/js/engine/toothLoad.mjs';
import { BEARING_RULES } from '../full-sim/js/classes/pressureBearing.mjs';
import { RING_RULES, breached as hasGap } from '../full-sim/js/classes/shellRing.mjs';
import { rimDiagram } from './rimDiagram.mjs';
import { tissueName } from './tissues.mjs';

// The rim is a short-lived cue on the struck cell. No contact direction
// or split in the material is inferred from the timestamp.
const hitAge = (p, tick) => p.shellHit === undefined ? Infinity : tick - p.shellHit;

export function shellFlash(p, tick) {
  const age = hitAge(p, tick);
  return age >= 0 && age <= REPAIR_DELAY ? 1 - .65 * age / REPAIR_DELAY : 0;
}

// Two bytes per living cell. Keep even a very thin film distinct from a
// bare cell. The selected inspector carries the unrounded measurements.
export function shellByte(p) {
  return p.shell > 0 ? Math.max(1, Math.round(255 * p.shell)) : 0;
}

export function writeShell(bytes, offset, p, tick) {
  bytes[offset] = shellByte(p);
  const age = hitAge(p, tick);
  bytes[offset + 1] = age >= 0 && age <= REPAIR_DELAY ? age + 1 : 0;
}

export function readShell(p, bytes, offset, tick) {
  p.shell = bytes[offset] / 255;
  p.shellHit = recordedHit(bytes[offset + 1], tick);
}

export function recordedHit(code, tick) {
  return code && code <= REPAIR_DELAY + 1 && code <= tick + 1 ? tick - code + 1 : undefined;
}

// A naturally bare mouth or a growing bud does not count as a breach.
export function recentlyStruck(body, tick, breached) {
  if (body.recentShell !== undefined) return body.recentShell >= (breached ? 2 : 1);
  return body.massPoints?.some(p => (!breached || hasGap(p)) && shellFlash(p, tick) > 0);
}

export function inspectSurface(body, rules) {
  if (!(rules >= SURFACE_RULES) || !validSurface(body.surfaceGenes)) return;
  const { coat, bias, hardness } = body.surfaceGenes;
  // Only the inspector needs the inherited targets and unrounded means.
  // Use living cell order throughout, including after a loss or regrowth.
  const layers = rules >= LOCAL_COAT_RULES ? [] : null;
  let amount = 0, coated = 0, hit = -1, cell, profile;
  for (let i = 0; i < body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (layers) layers.push(p.coatTarget, p.shell ?? 0);
    amount += p.shell ?? 0;
    if (p.shell > 0) coated++;
    if (p.shellHit > hit) {
      hit = p.shellHit;
      cell = i + 1;
    }
    if (rules >= RING_RULES && p.ring && (!profile || p.shellHit > profile.hit))
      profile = { cell:i+1, hit:p.shellHit, ring:p.ring };
  }
  if (profile) {
    const { ring } = profile;
    profile.ring = { ...ring, thickness:ring.thickness.slice(), ...(ring.arcs && { arcs:ring.arcs.slice() }) };
  }
  return { coat, bias, hardness, coated, mean: amount / Math.max(1, body.massPoints.length),
    ...(cell && { hit, cell }), ...(profile && {profile}), ...(layers && { layers }) };
}

export function validLayers(data, count, rules) {
  const layers = data?.layers;
  if (!(rules >= LOCAL_COAT_RULES)) return layers === undefined;
  if (!validSurface(data) || !Array.isArray(layers) || layers.length !== 2 * count) return false;
  let coated = 0, total = 0;
  for (let i = 0; i < layers.length; i += 2) {
    const now = layers[i+1];
    if (!validCoatTarget(layers[i]) || !validCoatTarget(now)) return false;
    if (now > 0) coated++;
    total += now;
  }
  return data.coated === coated && data.mean === total / Math.max(1, count);
}

const percent = (x) => x > 0 && x < .005 ? '&lt;1%' : Math.round(100 * x) + '%';

// A tendency is a target for a given number of links, not a claim that
// this animal has such a joint or has paid to reach its target yet.
function favoredTissue(data) {
  const goals = [1, 2, 3, 4].map(degree => coverageGoal(data, degree));
  const best = Math.max(...goals);
  if (!best) return 'None';
  const i = goals.indexOf(best);
  if (goals.lastIndexOf(best) !== i) return 'Mixed';
  return ['Free ends', '2-link cells', '3-link joints', '4+ links'][i];
}

export function biteSenses(rules, genetic = false) {
  if (genetic) return '<p>A hit can trigger the inherited touch response at that cell and its attached muscles.</p>';
  const direction = rules >= BEARING_RULES
    ? ' Non-eye cells also report the combined direction of pressure from fangs, bodies and rocks.'
    : '';
  return '<p>The brain can sense touch and impact.' + direction +
    ' It gets no tip width or attack type, and no direct reading of friction.</p>';
}

// Cells born together keep their relative order. Drop the mark if a loss
// changes that cohort, even when the replacement has the same tissue type.
function coatKeys(body, ages) {
  if (!Number.isSafeInteger(body.id) || !Number.isSafeInteger(body.absoluteAgeTicks) ||
      !Array.isArray(ages) || ages.length !== body.massPoints.length) return;
  const groups = new Map();
  for (const age of ages) {
    if (!Number.isSafeInteger(age) || age < 0 || age > body.absoluteAgeTicks) return;
    if (!groups.has(age)) groups.set(age, { count:0, next:0 });
    groups.get(age).count++;
  }
  return ages.map(age => {
    const group = groups.get(age);
    return ['coat', body.id, body.absoluteAgeTicks - age, group.count, group.next++].join('-');
  });
}

export function pinnedCoatCell(world, body, pin) {
  if (!body || !pin?.startsWith('coat-') || (world.buffers && world.selectedId !== body.id)) return;
  const ages = world.buffers ? world.development?.ages : body.massPoints.map(p=>p.ageTicks);
  const i = coatKeys(body, ages)?.indexOf(pin);
  if (i >= 0) return body.massPoints[i];
}

function layerTable(body, { hardness, layers }, ages, pin) {
  const keys = coatKeys(body, ages);
  const rows = body.massPoints.map((p,i) => {
    const target = layers[2*i], now = layers[2*i+1];
    const cost = shellUnitCost(hardness, p.radius) * target;
    const price = cost === 0 ? '0' : cost < .05 ? '&lt;0.1' : cost.toFixed(1);
    const name = `${i+1} · ${tissueName(p)}`;
    const label = keys ? `<button type="button" data-coat-cell="${keys[i]}" aria-pressed="${keys[i]===pin}"
      title="Locate cell ${i+1}">${name}</button>` : name;
    return `<tr>
      <th scope="row">${label}<small>Radius ${p.radius.toFixed(1)}</small></th>
      <td>${percent(target)}</td><td>${percent(now)}</td><td>${price}</td>
    </tr>`;
  });
  return `<div id="coatCells" data-owner="${body.id}" role="region" aria-label="Coating by cell" tabindex="0">
    <table aria-label="Coating thickness and energy cost">
      <thead><tr><th>Cell</th><th>Target</th><th>Now</th><th>Cost</th></tr></thead>
      <tbody>${rows.join('')}</tbody>
    </table>
  </div>`;
}

export function surfacePanel(data, count, tick, reading, rules, genetic = false, body, ages, pin) {
  if (!validSurface(data) || !(data.mean >= 0 && data.mean <= 1) || !Number.isFinite(data.mean) ||
      !Number.isSafeInteger(data.coated) || data.coated < 0 || data.coated > count ||
      !validLayers(data, count, rules)) return '';
  const { coat, hardness, mean, coated, hit, cell } = data;
  const last = Number.isSafeInteger(hit) && hit >= 0 && hit <= tick &&
    Number.isSafeInteger(cell) && cell > 0 && cell <= count;
  const damage = last ? reading('Last coating loss on live cells', 'Cell ' + cell + ' · t' + hit) : '';
  const rim = data.profile?.cell <= count ? rimDiagram(data.profile.ring,data.profile.cell,rules) : '';
  if (rules >= LOCAL_COAT_RULES) {
    if (body?.massPoints.length !== count) return '';
    return `<section class="block" id="livingShell" tabindex="-1">
      <div class="sectionhead"><h2>Living shell</h2><small>${coated} of ${count} coated</small></div>
      <p>Blue shows how much coating remains. Select a cell to mark it on the organism.</p>
      ${reading('Shared hardness', percent(hardness))}
      ${layerTable(body, data, ages, pin)}
      <p>Cost is the energy needed to build the inherited target thickness at this size. Repairs cost only what the cell replaces.</p>
      <p>Thicker coating slows feeding and reduces light collection.</p>
      ${damage}${rim}
    </section>`;
  }
  return `<section class="block">
    <div class="sectionhead"><h2>Living shell</h2><small>${coated} of ${count} cells coated</small></div>
    ${reading('Mean thickness', percent(mean))}
    ${reading('Inherited coat', percent(coat) + ' · ' + favoredTissue(data))}
    ${reading('Hardness', percent(hardness))}
    ${damage}
    ${rules >= RING_RULES
      ? rim +
        '<p>Deeper blue in the outer gel means more coating remains there. The cell pays energy to build it. A fang wears the part it touches and can take energy through a gap while the other side stays protected. Nearby joints turn the coating with the cell.</p>'
      : '<p>Blue in the outer gel shows coating. ' + (last ? 'Copper flecks mark recent wear. ' : '') +
        'Each cell has one layer. Wear on one side thins the whole layer. A bite can take energy only after the coating is gone.</p>'}
    ${rules >= LOAD_RULES
      ? (rules >= BITE_PRESSURE_RULES ? '<p>A braced fang can spend local energy pressing through a coating, even when the bodies are still. A lodged tip can keep drawing from that cell.</p>' : '') +
        '<p>Cell size and a gene set the width of a rounded tip. Joints aim and turn it. Closing motion can wear the coating. Friction can add wear when a projecting tip slides against a supported cell during impact. Sliding alone causes no wear. A harder coating resists both.</p><p>With equally sharp fangs at the same thickness and hardness, a tip half as wide needs half the work to clear the layer. A gap exposes the cell’s local reserve.</p>' + biteSenses(rules, genetic)
      : `<p>A fang gene sets the width of a rounded tip. The joints set its direction. If they give no clear direction, only the cell itself can bite.
      Wear depends on hardness, fang width, angle and how fast the cells move sideways past each other. These older rules give narrow tips extra wear against hard coating and broad tips extra wear against soft coating. Neither animal senses an attack type.</p>`}
  </section>`;
}
