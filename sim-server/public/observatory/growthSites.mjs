import { nodeNames, tissueColor } from './tissues.mjs';

// The public flags describe progress through an instruction. They cannot
// tell whether a particular proposal expressed its inherited quantiles.
export function cycleActivity(body) {
  const uses = body.growthProgramState?.siteUses;
  if (!uses?.size) return 0;
  let used = 0;
  for (const op of body.growthGenome?.growthProgram ?? []) {
    if (op.op !== 'GROW' || !op.patternPeriod) continue;
    const n = uses.get(op.site?.id);
    if (n > op.patternPeriod) return 2;
    if (n > 0) used = 1;
  }
  return used;
}

export const phaseColors = ['#ffd378', '#90dffa', '#d4aaff'];
const phases = ['A', 'B', 'C'];

// Keep paid builds separate from what survives today. Never fill in missing
// slots from the pattern or from another generation's cells.
function cycleCells(body, cells, prefix, built) {
  const result = [];
  for (const index of cells) {
    const point = body.massPoints[index];
    const match = /^(\d+)\/(\d+)\/([01])\//.exec(point.policyOrigin.slice(prefix.length));
    if (!match || !(Number(match[1]) < built) || !Number.isSafeInteger(Number(match[2]))) continue;
    result.push([Number(match[1]), Number(match[2]), Number(match[3]), index, point.nodeType]);
  }
  return result.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
}

export function siteColor(row, index) {
  const cell = row.pattern?.find((entry) => entry[3] === index);
  return cell ? phaseColors[cell[0] % row.period] : phaseColors[0];
}

// A site is an inherited growth instruction, not a fixed location on the
// animal. The ordinal is for display only. Naming stays stable as cells turn
// over, even when two instructions propose the same tissue.
export function inspectSites(body) {
  const program = body.growthGenome?.growthProgram ?? [];
  const state = body.growthProgramState;
  const rows = [];
  for (let i = 0; i < program.length; i++) {
    const op = program[i];
    if (op.op !== 'GROW') continue;
    const id = op.site?.id;
    if (typeof id !== 'string' || !/^site-[0-9]+-[0-9]+$/.test(id)) continue;
    const prefix = 'dev/' + id + '/';
    const cells = [];
    for (let k = 0; k < body.massPoints.length; k++) {
      // Only the outermost developmental origin identifies the producer.
      // A site's name can also occur inside the material references.
      if (body.massPoints[k].policyOrigin?.startsWith(prefix)) cells.push(k);
    }
    const terminal = i === program.length - 1;
    const active = state?.ip === i && !state.halted && !state.waitRemaining;
    const built = Number(state?.siteUses?.get(id)) || 0;
    rows.push({
      key: 'growth-' + id,
      number: rows.length + 1,
      limit: terminal ? 0 : (op.attempts ?? 1),
      left: active && !terminal ? (state.growRemaining ?? 0) : 0,
      growing: cells.some((k) => body.massPoints[k] === body.maturation?.active?.point),
      built,
      ...(op.patternPeriod
        ? { period: op.patternPeriod, pattern: cycleCells(body, cells, prefix, built) }
        : {}),
      cells,
    });
  }
  return rows;
}

// A build number is local to a stable site, never a mass-point index.
// Keep the pin even if all traceable cells from that build are shed.
export function selectSite(rows, pin) {
  if (!pin?.startsWith('growth-')) return null;
  const [key, number, rest] = pin.split('/');
  const row = rows?.find((row) => row.key === key);
  if (!row || rest !== undefined) return null;
  if (number === undefined) return row;
  const build = Number(number);
  if (
    !row.period ||
    !Number.isSafeInteger(build) ||
    String(build) !== number ||
    build < 1 ||
    build > row.built
  )
    return null;
  const cells = row.pattern.filter(([use]) => use === build - 1).map((entry) => entry[3]);
  return { ...row, build, cells };
}

export function pinnedSite(world, body, pin) {
  if (!body || !pin?.startsWith('growth-')) return null;
  if (world.buffers && world.selectedId !== body.id) return null;
  const rows = world.buffers ? world.development?.sites : inspectSites(body);
  return selectSite(rows, pin);
}

function duration(row) {
  if (row.growing) return 'Maturing';
  if (!row.limit) return 'Repeats';
  if (row.limit === 1) return 'One try';
  return row.left ? row.left + ' of ' + row.limit + ' left' : 'Up to ' + row.limit + ' tries';
}

function events(row) {
  return row.built + (row.built === 1 ? ' build' : ' builds');
}

function cyclePanel(row, selected) {
  const byBuild = new Map();
  for (const [use, slot, mirror, , role] of row.pattern) {
    if (!byBuild.has(use)) byBuild.set(use, []);
    const label = (nodeNames[role] ?? 'Cell') + (mirror ? ' (mirror)' : '');
    byBuild
      .get(use)
      .push(`<span title="Slot ${slot + 1}"><i style="background:${tissueColor(role)}"></i>${label}</span>`);
  }
  if (selected.build && !byBuild.has(selected.build - 1)) byBuild.set(selected.build - 1, []);
  const lines = [...byBuild]
    .sort(([a], [b]) => a - b)
    .map(([use, labels]) => {
      const phase = use % row.period;
      return `<button class="site-build" data-site="${row.key}/${use + 1}" aria-pressed="${selected.build === use + 1}"><b style="color:${phaseColors[phase]}">Build ${use + 1} · ${phases[phase]}</b><span>${labels.join('') || 'No traced cells'}</span></button>`;
    });
  return `<div class="site-builds"><small>Choose a build to locate its living cells.</small>
    ${lines.join('') || '<small>No living cells traced to this site.</small>'}
    <small>Ring colors show the phase. Tissues can vary within a phase.</small></div>`;
}

export function sitePanel(rows, pin) {
  if (!rows?.length || (rows.length === 1 && rows[0].limit <= 1 && !rows[0].built && !rows[0].period))
    return '';
  const selected = selectSite(rows, pin);
  return (
    '<div class="growth-sites"><h3>Growth sites</h3>' +
    rows
      .map((row) => {
        const pressed = selected?.key === row.key;
        return `<button data-site="${row.key}" aria-pressed="${pressed}" class="site-choice">
        <span><b>Site ${row.number}</b><em>${duration(row)}</em></span>
        <span><i>${events(row)}${row.period ? ' · ' + row.period + '-build cycle' : ''}</i><strong>${!pressed ? 'Track' : selected.build ? 'All builds' : 'Unpin'}</strong></span>
      </button>${pressed && row.period ? cyclePanel(row, selected) : ''}`;
      })
      .join('') +
    (selected?.period ? '' : '<small>Track a site to mark its living cells in the water.</small>') +
    '</div>'
  );
}

// Read only the most recent completed tick. A missed interval cannot tell
// us whether a particular visit expired or the next visit already began.
export function sitePlot(root) {
  const label = root.querySelector('span'),
    value = root.querySelector('strong');
  const bar = root.querySelector('i'),
    note = root.querySelector('small');
  return (world, body, pin) => {
    const row = pinnedSite(world, body, pin);
    root.hidden = !row;
    if (!row) return;
    label.textContent = 'Site ' + row.number;
    value.textContent = row.build
      ? 'Build ' + row.build + ' · ' + phases[(row.build - 1) % row.period]
      : duration(row);
    bar.style.width = (row.left ? (100 * row.left) / row.limit : 0) + '%';
    note.textContent =
      events(row) + ' · ' + row.cells.length + ' traced ' + (row.cells.length === 1 ? 'cell' : 'cells');
  };
}

export function siteMarks(world, body, pin, draw) {
  const row = pinnedSite(world, body, pin);
  if (!row) return;
  for (const index of row.cells) {
    const point = body.massPoints[index];
    if (point) draw(point.pos, point.radius * 1.57 + 0.25, siteColor(row, index));
  }
}
