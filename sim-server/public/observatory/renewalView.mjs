import { RENEWAL_RULES, withinRenewalBudget } from '../full-sim/js/classes/renewal.mjs';
import { tissueName } from './tissues.mjs';

// The metabolism panel compares the living cell with the most postponed wear.
// Older recordings carry this witness and ages, without individual limits.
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

const ticks = n => {
  const amount = format(n);
  return amount + (amount === '1' ? ' tick' : ' ticks');
};

function comparison({ index, age, life, delayed }, role) {
  const label = `Cell ${index + 1} · ${role ?? 'Tissue'}`;
  const len = n => 162 * n / Math.max(age, life);
  const limit = (47 + len(life)).toFixed(2);
  const wear = age - delayed;
  // Never round a living cell's wear up to its removal threshold.
  const measured = format(wear) === format(life) ? '&lt;' + format(life) : format(wear);
  const bar = (title, y, ticks, ink, amount) => `
    <text x="10" y="${y + 4}">${title}</text>
    <rect x="47" y="${y - 3}" width="162" height="6" rx="3" fill="#31465d"/>
    <rect x="47" y="${y - 3}" width="${len(ticks).toFixed(2)}" height="6" rx="3" fill="${ink}"/>
    <text x="270" y="${y + 4}" text-anchor="end" fill="${ink}" font-family="var(--mono)">${amount}</text>`;
  return `<svg class="cost-map" viewBox="0 0 280 90" role="img" font-size="12" fill="#d0dfed"
    aria-label="${label}. Age ${ticks(age)}. Wear ${measured} of ${ticks(life)}. ${ticks(delayed)} of wear postponed.">
    <text x="10" y="18">${label}</text>
    <text x="270" y="18" text-anchor="end" fill="#ffce8d">Limit ${ticks(life)}</text>
    ${bar('Age', 36, age, '#8dcdf9', format(age))}
    ${bar('Wear', 56, wear, '#75e3c5', measured)}
    <path d="M${limit} 28v36" stroke="#ffce8d" stroke-width="1.5"/>
    <text x="10" y="80" fill="#75e3c5">${ticks(delayed)} of wear postponed</text>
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
    chart = comparison(witness, tissueName(body.massPoints[index]));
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

// The first N entries are individual wear limits. Only cells that have paid
// need an extra [index, cumulative postponement] pair. Ages already travel
// in the selected inspector. Neither array belongs in the population roster.
export function inspectCellWear(body) {
  const wear = body.massPoints.map(p => p.maxAgeTicks);
  for (let i = 0; i < body.massPoints.length; i++) {
    const paid = body.massPoints[i].renewedTicks;
    if (paid > 0) wear.push(i, paid);
  }
  return wear;
}

const natural = n => Number.isSafeInteger(n) && n >= 0;

// Return detached readings so clicking the drawing never picks up another
// frame's cell age. Validate the sparse tail in order, including holes,
// duplicate indices and a disagreement with the original witness.
export function supportWear(rules, n, data) {
  const ages = data?.ages, limits = data?.cellWear;
  if (!(rules >= RENEWAL_RULES && natural(n) && n > 1 && n <= 256 &&
      Array.isArray(ages) && ages.length === n)) return;
  const r = data.membrane?.basal?.renewal, witness = r?.witness;
  if (limits === undefined) {
    // No limit is recoverable from elapsed age or from a sibling's birth.
    const seen = r?.cells === n && natural(witness?.index) && witness.index < n &&
      natural(witness.age) && witness.age === ages[witness.index] && natural(witness.life) && witness.life > 0 &&
      Number.isFinite(witness.delayed) && witness.delayed > 0 && witness.delayed < witness.age &&
      witness.age - witness.delayed < witness.life && Number.isFinite(r.spent) && r.spent > 0
      ? witness.index : undefined;
    return ages.map((age, index) => {
      if (!natural(age)) return;
      if (index === seen) return { index, age, life: witness.life, delayed: witness.delayed };
      return { index, age, seen };
    });
  }
  if (!Array.isArray(limits) || limits.length < n || limits.length > 3 * n ||
      r?.cells !== n || !natural(r.active) || !Number.isFinite(r.spent) || r.spent < 0 ||
      !Number.isFinite(r.trait) || r.trait < 0 || r.trait > 1 || (!r.trait && r.spent)) return;
  const rows = [];
  let cursor = n, beyond = 0, max = 0, peak;
  for (let index = 0; index < n; index++) {
    const age = ages[index], life = limits[index];
    if (!natural(age) || !natural(life) || !life) return;
    let delayed = 0;
    if (limits[cursor] === index) {
      delayed = limits[cursor + 1];
      cursor += 2;
      // Use the same age-dependent upper bound as resumable worlds.
      if (!r.spent || !Number.isFinite(delayed) || delayed <= 0 ||
          !withinRenewalBudget(age, life, r.trait, delayed)) return;
      if (delayed > max) { max = delayed; peak = index; }
    }
    if (age - delayed >= life) return;
    if (age >= life) beyond++;
    rows.push({ index, age, life, delayed });
  }
  if (cursor !== limits.length || r.active > (cursor - n) / 2 || r.beyond !== beyond) return;
  if (max) {
    if (witness?.index !== peak || witness.age !== ages[peak] || witness.life !== limits[peak] ||
        witness.delayed !== max) return;
  } else if (witness !== undefined) return;
  return rows;
}

export function checkWearDetail(view, body, data) {
  if (data?.cellWear === undefined) return;
  if (!body || !supportWear(view.rules, body.cellCount ?? body.massPoints.length, data) ||
      (view.hasRenewalCounts && body.pastLifespan !== data.membrane.basal.renewal.beyond))
    throw Error('Invalid cell wear detail.');
}

export function wearPanel(row, role) {
  if (!row) return '';
  if (row.life === undefined) return '<div class="support-wear">Age '+ticks(row.age)+
    '. Wear and limit were not recorded for this cell.'+
    (row.seen === undefined ? '' : ' <button type="button" data-support-cell="'+row.seen+
      '">See wear on cell #'+(row.seen+1)+'</button>')+'</div>';
  return '<div class="support-wear">'+comparison(row, role)+
    'Age counts ticks since this cell formed. Renewal spends energy and stored material to slow wear. '+
    'The cell expires when wear reaches the gold line.</div>';
}
