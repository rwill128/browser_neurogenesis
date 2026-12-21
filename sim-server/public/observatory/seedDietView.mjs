import { isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { SEED_JAW_RULES, digestibility, halfWidth, validDiet } from './seedDiet.mjs';
import { seedPigment } from '../full-sim/js/classes/seedPigment.mjs';
import { EyeTargetType, NodeType } from '../full-sim/js/classes/constants.js';

export function inspectDiet(body, rules) {
  const g = body.dispersalGenes;
  if (!validDiet(g)) return;
  const o = body.observation;
  let sight;
  for (let i = 0; i < body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (
      p.nodeType !== NodeType.EYE ||
      p.eyeTargetType !== EyeTargetType.PARTICLE ||
      p.eyeSeedCoat === undefined
    )
      continue;
    sight ??= { eyes: 0, signal: 0 };
    sight.eyes++;
    if (p.seesTarget && p.eyeSeedCoat >= 0 && p.eyeTransmission > sight.signal) {
      sight.cell = i + 1;
      sight.coat = p.eyeSeedCoat;
      sight.signal = p.eyeTransmission;
    }
  }
  return {
    ...(sight && { sight }),
    coat: g.coat,
    digestion: g.digestion,
    breadth: g.breadth,
    mouths: body.massPoints.reduce((n, p) => n + Number(p.nodeType === NodeType.EATER), 0),
    ...(rules >= SEED_JAW_RULES ? {
      fangs: body.massPoints.reduce((n, p) => n + Number(p.nodeType === NodeType.PREDATOR && !isThorn(p)), 0),
      fangIntake: o?.fangSeedIntake ?? 0,
    } : {}),
    intake: o?.seedIntake ?? 0,
    last: o?.lastCoat,
    missed: o?.resistantCoat,
  };
}

// Seed-coat compatibility alone. Actual uptake also needs physical
// contact, headroom and a feeding cell with digestive work left this tick.
export function markedDiet(world, pin) {
  if (pin !== 'coats') return;
  const diet = world.development?.diet;
  return (diet?.mouths || diet?.fangs) && validDiet(diet) ? diet : undefined;
}
export function matchCoat(diet, m) {
  return m.kind === 'seed' && Number.isFinite(m.coat) && digestibility(diet, m.coat) > 0;
}

const row = (label, text) => `<div class="reading"><span>${label}</span><b>${text}</b></div>`;
const number = (x) => x.toLocaleString('en-US');
const units = (x) => (x > 0 && x < 0.1 ? '&lt;0.1' : number(Number(x.toFixed(1))));
export function feedingTotals(s) {
  if (![s.bittenSeeds, s.eatenSeeds, s.eatenAfloat, s.sproutedAfterBite].every(Number.isSafeInteger))
    return '';
  return `<div class="seed-stock"><h3>Seed feeding</h3>
    ${row('Seeds bitten', number(s.bittenSeeds))}
    ${Number.isFinite(s.fangSeedIntake) ? row('Energy through mouths', units(s.seedIntake - s.fangSeedIntake)) +
      row('Energy through fangs', units(s.fangSeedIntake)) : ''}
    ${row('Fully eaten while afloat', number(s.eatenAfloat))}
    ${row('Fully eaten on the bed', number(s.eatenSeeds - s.eatenAfloat))}
    ${row('Sprouted after a bite', number(s.sproutedAfterBite))}
    ${Number.isSafeInteger(s.rupturedAfterBite) ? row('Ruptured after a bite', number(s.rupturedAfterBite)) : ''}
    ${row('Still dormant after a bite', number(s.bittenSeeds - s.eatenSeeds - s.sproutedAfterBite - (s.rupturedAfterBite ?? 0)))}
    <p>Each seed counts once. The last bite determines where it was eaten. A partially eaten seed can still sprout.</p>
  </div>`;
}

// The same angular scale is used across animals. A circle keeps the
// chemistry continuous at the zero seam. The three markers have separate
// radii so coincident records cannot obscure one another.
function dial(diet, seen) {
  const xy = (turn, radius) => {
    const phi = 2 * Math.PI * turn;
    return [56 + radius * Math.sin(phi), 56 - radius * Math.cos(phi)];
  };
  const width = halfWidth(diet.breadth);
  const start = xy(diet.digestion - width, 39),
    end = xy(diet.digestion + width, 39);
  const [u, v] = xy(diet.coat, 27),
    [a, b] = xy(diet.last ?? 0, 39),
    [x, y] = xy(diet.missed ?? 0, 49),
    [sx, sy] = xy(seen?.coat ?? 0, 39);
  return `<svg viewBox="0 0 112 112" aria-hidden="true">
    <circle cx="56" cy="56" r="39" fill="#0b1926" stroke="#273e52" stroke-width="9"/>
    <path d="M${start} A39 39 0 0 1 ${end}" stroke="#63dfbd" stroke-width="9" fill="none"/>
    <path d="M${u},${v - 4.5}l4.5,4.5 -4.5,4.5 -4.5,-4.5Z" fill="#a7c9ff"/>
    ${Number.isFinite(diet.last) ? `<circle cx="${a}" cy="${b}" r="4.5" fill="#ffdc85" stroke="#081e2d" stroke-width="1.5"/>` : ''}
    ${Number.isFinite(diet.missed) ? `<path d="M${x - 3} ${y - 3}l6 6m0 -6l-6 6" stroke="#ffadad" stroke-linecap="round" stroke-width="2"/>` : ''}
    ${
      seen
        ? `<circle cx="${sx}" cy="${sy}" r="6" stroke="#061d2a" stroke-width="3.5" fill="none"/>
    <circle cx="${sx}" cy="${sy}" r="6" stroke="white" stroke-width="1.8" fill="none"/>`
        : ''
    }
    <text x="56" y="60" fill="#e6fff8" font-size="13" text-anchor="middle" font-weight="600">${(width * 200).toFixed(0)}%</text>
  </svg>`;
}

export function dietPanel(diet, pin) {
  if (!validDiet(diet) || !Number.isFinite(diet.intake) || !Number.isSafeInteger(diet.mouths)) return '';
  const feeding = diet.mouths || diet.fangs;
  const jaws = Number.isSafeInteger(diet.fangs);
  const organs = [];
  if (diet.mouths) organs.push(diet.mouths === 1 ? '1 mouth' : diet.mouths + ' mouths');
  if (diet.fangs) organs.push(diet.fangs === 1 ? '1 fang' : diet.fangs + ' fangs');
  const active = pin === 'coats';
  const s = diet.sight;
  const watching = Number.isSafeInteger(s?.eyes) && s.eyes > 0;
  const seen =
    watching &&
    Number.isSafeInteger(s.cell) &&
    s.cell > 0 &&
    Number.isFinite(s.coat) &&
    s.coat >= 0 &&
    s.coat <= 1 &&
    Number.isFinite(s.signal) &&
    s.signal > 0 &&
    s.signal <= 1
      ? s
      : null;
  const chip =
    seen &&
    seedPigment(s.coat, [])
      .map((x) => Math.round(x * 255))
      .join(',');
  const last = Number.isFinite(diet.last),
    missed = Number.isFinite(diet.missed);
  return `<section class="block seed-diet">
    <div class="sectionhead"><h2>Seed feeding</h2><small>${organs.join(' · ') || (jaws ? 'No mouth or fang' : 'No mouth')}</small></div>
    <div class="coat-spectrum">${dial(diet, seen)}
      <div>
        <span><i></i>${feeding ? 'Digestible range' : 'Inherited range'}</span>
        <span><i>◆</i>Coat it produces</span>
        ${watching ? `<span><i class="sight-chip" ${seen ? `style="background:rgb(${chip})"` : ''}></i>${seen ? 'Coat in sight' : 'No seed in sight'}</span>` : ''}
        ${last ? '<span><i>●</i>Last coat eaten</span>' : ''}
        ${missed ? '<span><i class="resistant">×</i>Last resistant coat</span>' : ''}
      </div>
    </div>
    ${watching ? row(s.eyes === 1 ? 'Seed signal' : 'Strongest seed signal', seen ? `Cell ${s.cell} · ${Math.round(100 * s.signal)}%` : '—') : ''}
    <p>${feeding ? 'A wider range covers more coats but slows uptake at the best match.' :
      'It can pass on these traits. Feeding requires ' + (jaws ? 'a mouth or fang.' : 'a mouth.')}</p>
    ${diet.intake || feeding ? row('Energy from seeds', units(diet.intake)) +
      (jaws && diet.intake ? row('Through mouths', units(diet.intake - diet.fangIntake)) +
        row('Through fangs', units(diet.fangIntake)) : '') + '<p>Included in food intake.</p>' : ''}
    ${
      feeding
        ? `<button class="secondary" type="button" data-coats aria-pressed="${active}">${active ? 'Hide matching coats' : 'Mark matching coats'}</button>
      <p class="coat-key" ${active ? '' : 'hidden'}>Gold rings show matching coats in the water. Eating requires contact and room for energy.</p>`
        : ''
    }
  </section>`;
}
