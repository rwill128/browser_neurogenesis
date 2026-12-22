import { programParent } from './alleleSource.mjs';
import { SITE_RATE_RULES, instructionGrowthChance } from '../full-sim/js/engine/developmentTiming.mjs';

const factor = n => Number.isFinite(n) && n >= 0.1 && n <= 4;
const id = n => Number.isSafeInteger(n) && n >= 0;

function programRates(body) {
  const rates = new Map();
  for (const op of body?.growthGenome?.growthProgram ?? []) {
    if (op.op !== 'GROW' || !op.site?.id) continue;
    const key = 'growth-' + op.site.id;
    rates.set(key, rates.has(key) ? null : op.chanceScale ?? 1);
  }
  return rates;
}

// Called only for the inspected body. A new copy has its own key. Compare
// inherited factors only, since a parent can be at a different growth stage.
export function inspectRates(rules, body, sites, profile, living, receipt) {
  const base = profile?.growthChancePerTick;
  if (!(rules >= SITE_RATE_RULES) || !sites.length || !(Number.isFinite(base) && base >= 0 && base <= 1)) return;
  const rates = programRates(body);
  const source = receipt && programParent(body, body.alleleSource?.frame);
  const parent = id(source) ? living?.get(source) : null;
  const previous = parent && parent.id === source ? programRates(parent) : null;
  for (const row of sites) {
    const n = rates.get(row.key);
    if (!factor(n)) continue;
    row.factor = n;
    const prior = previous?.get(row.key);
    if (factor(prior)) row.previousFactor = prior;
  }
  return { age: body.absoluteAgeTicks, base, ...(id(source) && { source }) };
}

function check(ok) {
  if (!ok) throw Error('Invalid growth rate detail.');
}

// Selection packets and recorded inspectors use the same checks. Older
// recordings have no rate readings and show no inferred values.
export function checkRates(view, body, data) {
  const rate = data?.rateProfile, rows = data?.sites;
  if (rate !== undefined) {
    check(view.rules >= SITE_RATE_RULES && body && rate && rate.age === body.absoluteAgeTicks &&
      id(rate.age) && Number.isFinite(rate.base) && rate.base >= 0 && rate.base <= 1 &&
      Array.isArray(rows) && rows.length && Array.isArray(data.windows) &&
      data.stage === data.windows.findIndex(w => rate.age >= w[0] && rate.age <= w[1]));
    if (rate.source !== undefined) check(id(rate.source) &&
      rate.source === programParent(body, data.cross?.frame));
  }
  if (!Array.isArray(rows)) return;
  const keys = rate ? new Set() : null;
  for (const row of rows) {
    if (row?.factor === undefined && row?.previousFactor === undefined) continue;
    check(rate && factor(row.factor) && typeof row.key === 'string' &&
      /^growth-site-\d+-\d+$/.test(row.key) && !keys.has(row.key));
    keys.add(row.key);
    if (row.previousFactor !== undefined)
      check(factor(row.previousFactor) && id(rate.source) && view.living.has(rate.source));
  }
}

function number(n) {
  return String(Number(n.toPrecision(3)));
}

export function rateCaption(row, rate) {
  if (!rate || !factor(row.factor)) return '';
  const p = instructionGrowthChance({ growthChancePerTick: rate.base }, { chanceScale: row.factor });
  return '<span class="site-rate"><b>' + number(row.factor) + '×</b>' +
    number(100 * p) + '% per funded attempt</span>';
}

export function rateHistory(row, rate, body) {
  if (!rate || !factor(row.factor)) return '';
  const base = number(rate.base * 100);
  let text = '<small>At this age the base chance is ' + base +
    '%. A successful roll proposes growth. The cells still need room and energy.</small>';
  if (!factor(row.previousFactor) || !id(rate.source)) return text;
  const delta = 100 * (row.factor / row.previousFactor - 1);
  const change = delta === 0 ? 'Same factor' : 'Child ' + (delta > 0 ? '+' : '−') +
    (Math.abs(delta) < 0.1 ? '&lt;0.1' : number(Math.abs(delta))) + '%';
  const label = body.pollenParentId == null ? 'Parent' :
    rate.source === body.pollenParentId ? 'Pollen parent' : 'Seed parent';
  return text + '<button type="button" class="rate-parent" data-rate-parent="' + rate.source +
    '" data-owner="' + body.id + '" data-growth-key="' + row.key + '">' +
    '<span>' + label + ' #' + rate.source + ' · ' + number(row.previousFactor) + '×</span>' +
    '<b>' + change + ' →</b></button>';
}

// A paused recording has only the selected program. Recheck its receipt
// and the living roster before following a potentially stale button.
export function rateParent(world, body, to, key) {
  if (!(world.rules >= SITE_RATE_RULES) || world.living.get(body.id) !== body || !id(to)) return;
  const parent = world.living.get(to);
  if (!parent) return;
  if (world.buffers) {
    const data = world.development;
    if (world.selectedId === body.id && data?.rateProfile?.source === to &&
        data.sites?.some(row => row.key === key && factor(row.previousFactor))) return parent;
  } else if (programParent(body, body.alleleSource?.frame) === to &&
      factor(programRates(body).get(key)) && factor(programRates(parent).get(key))) return parent;
}
