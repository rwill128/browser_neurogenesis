import { AFFINITY_RULES, AFFINITY_COLORS, affinityAt, affinityUpkeep } from '../full-sim/js/classes/dyeAffinity.mjs';
import { DYE_FLOW_TICKS, dyeFlowAges } from '../full-sim/js/classes/dyeFlow.mjs';
import { POINT } from './displayGeometry.mjs';
import { tissueName } from './tissues.mjs';
import { dyeColors } from './dyeField.mjs';

const choices = [
  ['dyePullRecent', 'Drew dye in · ' + DYE_FLOW_TICKS + ' ticks', 1, -1, true],
  ['dyePushRecent', 'Pushed dye away · ' + DYE_FLOW_TICKS + ' ticks', -1, -1, true],
  ['dyePull', 'Attracts dye', 1, -1],
  ['dyePush', 'Repels dye', -1, -1],
  ...AFFINITY_COLORS.flatMap((color,band) => [
    ['dyePull' + color, 'Attracts ' + color.toLowerCase(), 1, band],
    ['dyePush' + color, 'Repels ' + color.toLowerCase(), -1, band],
  ]),
];
export const affinityChoices = choices.map(([key,label]) => [key,label]);
export const affinityKeys = new Map(choices.map(row => [row[0],row]));

function matches(code, ages, direction, band, recent) {
  if (band !== -1) return affinityAt(code,band) * direction > 0;
  for (let j = 0; j < 6; ++j)
    if ((!recent || (ages >> (5*j) & 31)) && affinityAt(code,j) * direction > 0) return true;
  return false;
}

export function affinityMatch(world,body,key) {
  if (!(world.rules >= AFFINITY_RULES)) return false;
  const [,,direction,band,recent] = affinityKeys.get(key);
  if (body.source) {
    // Query recording slots without unpacking cells, joints or coatings.
    const a = body.source.affinities;
    if (!a) return false;
    const start = body.pointOffset / POINT;
    for (let slot = start; slot < start + body.cellCount; ++slot) {
      const i = a.offsets[slot];
      if (i && matches(a.rows[i],a.rows[i+1],direction,band,recent)) return true;
    }
    return false;
  }
  for (const p of body.massPoints) if (p.dyeAffinity && !p.detached &&
      matches(p.dyeAffinity, recent && dyeFlowAges(p,world.tick), direction, band, recent)) return true;
  return false;
}

export function affinityPanel(world,body) {
  if (!(world.rules >= AFFINITY_RULES)) return '';
  const rows = [];
  let cost = 0;
  for (const [i,p] of body.massPoints.entries()) {
    if (!p.dyeAffinity || p.detached) continue;
    cost += affinityUpkeep(p.dyeAffinity);
    const ages = dyeFlowAges(p,world.tick);
    for (let band = 0; band < 6; ++band) {
      const strength = affinityAt(p.dyeAffinity,band);
      if (!strength) continue;
      const color = AFFINITY_COLORS[band], age = ages >> (5*band) & 31;
      const last = age === 0 ? '—' : age === 1 ? 'Now' : age === 2 ? '1 tick' : (age-1) + ' ticks';
      rows.push(`<tr><th scope="row">${tissueName(p)} ${i+1}</th>
        <td><i style="--dye:${dyeColors[color]}"></i>${color}</td>
        <td>${strength > 0 ? 'Pull' : 'Push'} ${Math.round(Math.abs(strength)*100)}%</td><td>${last}</td></tr>`);
    }
  }
  if (!rows.length) return '';
  return `<section class="block dye-response" id="dyeAffinity">
    <div class="sectionhead"><h2>Dye movement</h2><small>Upkeep ${cost < .001 ? '&lt;0.001' : cost.toFixed(3)} /s</small></div>
    <table aria-label="Dye movement by cell"><thead><tr><th>Cell</th><th>Dye</th><th>Strength</th><th>Last move</th></tr></thead>
    <tbody>${rows.join('')}</tbody></table>
    <small>Strength is inherited. Arrows show the direction dye moved. A dash means no movement was recorded in the last ${DYE_FLOW_TICKS} ticks.</small>
  </section>`;
}
