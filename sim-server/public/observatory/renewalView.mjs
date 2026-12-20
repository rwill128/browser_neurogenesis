import { RENEWAL_RULES } from '../full-sim/js/classes/renewal.mjs';
import { nodeNames } from './tissues.mjs';

// Only the selected specimen needs this comparison. Keep one witness
// rather than copying the maintenance history of every cell into a film.
export function inspectRenewal(body, rules) {
  const trait = body.surfaceGenes?.renewal;
  if (!(rules >= RENEWAL_RULES && Number.isFinite(trait))) return;
  const cells = body.massPoints.length;
  let active = 0, beyond = 0, witness;
  for (let index = 0; index < cells; index++) {
    const p = body.massPoints[index];
    if (p.renewalStep > 0) active++;
    if (p.ageTicks >= p.maxAgeTicks) beyond++;
    if (p.renewedTicks > (witness?.delayed ?? 0))
      witness = { index, age: p.ageTicks, life: p.maxAgeTicks, delayed: p.renewedTicks };
  }
  return { trait, spent: body.energyCostFromRenewal ?? 0, cells, active, beyond, ...(witness && { witness }) };
}

const format = n => n > 0 && n < .05 ? '&lt;0.1' : n.toLocaleString('en-US', { maximumFractionDigits: 1 });

function comparison({ index, age, life, delayed }, type) {
  const label = `Cell ${index + 1} · ${nodeNames[type] ?? 'Tissue'}`;
  const len = n => 162 * n / Math.max(age, life);
  const limit = (47 + len(life)).toFixed(2);
  const wear = age - delayed;
  // Never round a living cell's wear up to its removal threshold.
  const measured = life - wear < .05 ? '&lt;' + format(life) : format(wear);
  const bar = (title, y, ticks, ink, amount) => `
    <text x="10" y="${y + 4}">${title}</text>
    <rect x="47" y="${y - 3}" width="162" height="6" rx="3" fill="#31465d"/>
    <rect x="47" y="${y - 3}" width="${len(ticks).toFixed(2)}" height="6" rx="3" fill="${ink}"/>
    <text x="270" y="${y + 4}" text-anchor="end" fill="${ink}" font-family="var(--mono)">${amount}</text>`;
  return `<svg class="cost-map" viewBox="0 0 280 90" role="img" font-size="12" fill="#d0dfed"
    aria-label="${label}. Age ${format(age)} ticks. Wear ${measured} of ${format(life)} ticks. ${format(delayed)} ticks of wear postponed.">
    <text x="10" y="18">${label}</text>
    <text x="270" y="18" text-anchor="end" fill="#ffce8d">Limit ${format(life)} ticks</text>
    ${bar('Age', 36, age, '#8dcdf9', format(age))}
    ${bar('Wear', 56, wear, '#75e3c5', measured)}
    <path d="M${limit} 28v36" stroke="#ffce8d" stroke-width="1.5"/>
    <text x="10" y="80" fill="#75e3c5">${format(delayed)} ticks of wear postponed</text>
  </svg>`;
}

export function renewalPanel(body, data, rules) {
  if (!(rules >= RENEWAL_RULES && data)) return '';
  const { cells, trait, spent, active, beyond, witness } = data;
  if (cells !== body.massPoints.length || !Number.isFinite(trait) || trait < 0 || trait > 1 ||
      !Number.isFinite(spent) || spent < 0 || (!trait && spent) ||
      ![active, beyond].every(n => Number.isSafeInteger(n) && n >= 0 && n <= cells) ||
      (!witness && (active || beyond))) return '';
  let chart = '';
  if (witness) {
    const { index, age, life, delayed } = witness;
    if (!spent || ![index, age, life].every(Number.isSafeInteger) || index < 0 || index >= cells ||
        !(life > 0 && age > 0 && Number.isFinite(delayed) && delayed > 0 && delayed < age &&
          age - delayed < life) || (age >= life && !beyond)) return '';
    chart = comparison(witness, body.massPoints[index].nodeType);
  }
  const status = !trait ? 'No renewal capacity.' : !spent ? 'No renewal paid yet. Older cells can use stored material and energy to slow wear.'
    : !chart ? 'No living cell has postponed wear.' : 'Shown here is the living cell with the most wear postponed.';
  return `<div class="cost-ledger" id="cellRenewal">
    <div class="sectionhead"><h3>Cell renewal</h3><small>Inherited trait ${format(100 * trait)}%</small></div>
    ${chart}
    ${chart ? `<div class="reading"><span>Renewed last step</span><b>${active} of ${cells} cells</b></div>
    <div class="reading"><span>At or past original limit</span><b>${beyond} of ${cells} cells</b></div>` : ''}
    ${spent ? `<div class="reading"><span>Lifetime renewal</span><b>${format(spent)} energy</b></div>` : ''}
    <small>${status}${spent ? ' Renewal is included in Cells &amp; coating.' : ''}</small>
  </div>`;
}
