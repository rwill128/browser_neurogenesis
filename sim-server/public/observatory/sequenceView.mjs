import { validSequence } from '../full-sim/js/engine/sequenceGene.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { nodeNames, tissueColor, tissueName } from './tissues.mjs';

// The finder needs one number per body. Count distinct paid stages at
// the same site, ignoring mirrored copies, shed cells and later plastic growth.
export function sequenceActivity(body) {
  const uses = body.growthProgramState?.siteUses;
  let result = 0;
  for (const op of body.growthGenome?.growthProgram ?? []) {
    const site = op.site;
    if (op.op !== 'GROW' || !site?.sequence) continue;
    result = 1;
    const paid = Math.min(uses?.get(site.id) ?? 0, site.sequence.stages.length);
    if (paid < 2) continue;
    const prefix = 'dev/' + site.id + '/';
    let first = -1;
    for (const p of body.massPoints) {
      const origin = p.policyOrigin;
      if (p.detached || !origin?.startsWith(prefix)) continue;
      const stage = Number.parseInt(origin.slice(prefix.length), 10);
      if (!(stage >= 0 && stage < paid)) continue;
      if (first >= 0 && stage !== first) return 2;
      first = stage;
    }
  }
  return result;
}

// Site keys, paid counts and living build addresses already travel with
// the selected body. Send only the parts of the sequence used in this view.
export function inspectSequences(body) {
  const out = [];
  for (const op of body.growthGenome?.growthProgram ?? []) {
    const gene = op.site?.sequence;
    if (op.op !== 'GROW' || !gene || !op.site.id || !validSequence(gene, true)) continue;
    out.push({
      key: 'growth-' + op.site.id,
      steps: gene.stages.map(s => [s.age, s.from, s.role]),
      plastic: gene.plastic,
      variable: gene.spread > 0,
      copies: gene.copies,
    });
  }
  return out;
}

// Validate the small display record before using it from a recording.
function readable(plan) {
  if (typeof plan?.key !== 'string' || !/^growth-site-\d+-\d+$/.test(plan.key) ||
      typeof plan.plastic !== 'boolean' || typeof plan.variable !== 'boolean' ||
      !Number.isInteger(plan.copies) || plan.copies < 0 || plan.copies > 8 ||
      !Array.isArray(plan.steps) || !plan.steps.length || plan.steps.length > 6) return false;
  return plan.steps.every((step, i) => Array.isArray(step) && step.length === 3 &&
    step.every(Number.isSafeInteger) && step[0] > (i ? plan.steps[i-1][0] : 0) &&
    step[1] >= -1 && step[1] < i && step[2] >= 0 && step[2] < nodeNames.length);
}

function stageLine(body, row, [age, from, role], i, paid, pin, alive, halted) {
  // Never infer the number of surviving cells from the requested number
  // of copies. Even a paid stage can have buds waiting to emerge.
  const cells = [];
  if (i < paid) for (const [use,,, index] of row.pattern ?? []) {
    const p = body.massPoints[index];
    if (use === i && p && !p.detached) cells.push(p);
  }
  const n = cells.length, key = row.key + '/' + (i + 1);
  const name = role === NodeType.PREDATOR
    ? (n && cells.every(p => tissueName(p) === tissueName(cells[0])) ? tissueName(cells[0]) : 'Fang or thorn')
    : nodeNames[role];
  const source = from === -1 ? 'Birth cells' : 'Step ' + (from + 1);
  const status = i < paid ? n + (alive ? ' living' : ' last seen') :
    !alive ? 'Unfunded' : halted ? 'Stopped' :
    age > body.absoluteAgeTicks ? 'Scheduled' : i === paid ? 'Waiting' : 'Queued';
  const label = `<b style="--role:${tissueColor(role)}">${i + 1}</b>
    <span>${name}<small>Age ${age.toLocaleString()}+ · From ${source.toLowerCase()}</small></span>
    <strong>${status}</strong>`;
  return alive && n
    ? `<button type="button" class="sequence-step" data-site="${key}" aria-pressed="${pin === key}" title="Locate cells from step ${i+1}">${label}</button>`
    : `<div class="sequence-step">${label}</div>`;
}

export function sequencePanel(body, data, pin, alive) {
  const plans = data.sequences;
  if (!Array.isArray(plans) || !Array.isArray(data.sites) || plans.length > data.sites.length || !plans.every(readable)) return;
  if (!plans.length) return { html: '<small class="sequence-note">This organism inherits growth probabilities. Each successful roll can produce different tissues.</small>', sites:data.sites, ordinary:true };
  let html = '', ordinary = false;
  const sites = data.sites.map(row => {
    const plan = plans.find(p => p.key === row.key);
    if (!plan || !Number.isSafeInteger(row.built) || row.built < 0) {
      ordinary = true;
      return row;
    }
    const {steps, plastic, variable, copies} = plan;
    const paid = Math.min(row.built, steps.length);
    const free = plastic && paid === steps.length;
    if (free) ordinary = true;
    const title = data.sites.length === 1 ? 'Inherited sequence' : 'Sequence · Site ' + row.number;
    const count = copies ? 'Target of ' + copies + (copies === 1 ? ' copy' : ' copies') : 'Copies follow the birth plan';
    const after = plastic ? 'Random growth can follow.' : 'This site stops after step ' + steps.length + '.';
    html += `<div class="growth-sequence">
      <div class="sectionhead"><h3>${title}</h3><small>${paid} of ${steps.length} funded</small></div>
      ${steps.map((s,i) => stageLine(body, row, s, i, paid, pin, alive, data.halted)).join('')}
      <small class="sequence-note">${count}. ${variable ? 'Turns can vary.' : 'Fixed turns.'} ${after}</small>
    </div>`;
    // Dormant chance factors and stroke windows do not describe a
    // scheduled build. Keep the original packet intact for tracking.
    return { ...row, sequenceLength:steps.length, ...(!free && {
      sequenceOnly:true, factor:undefined, stroke:undefined, mount:undefined, period:undefined,
    }) };
  });
  if (html) return {html, sites, ordinary,
    complete: !ordinary && sites.every(row => row.built >= row.sequenceLength)};
}
