import { rateCaption, rateHistory } from './siteRates.mjs';
import { inspectTipSprings, markTipSprings, tipCaption, tipPanel } from './tipSupportView.mjs';
import { buildConnections, connectionPanel, jointColor } from './buildConnections.mjs';
import { bracePanel, inspectBraces, markBraceArms, markSpan } from './braceView.mjs';
import { command, visibleBuildCommand } from './commandView.mjs';
import { growthRoutePanel, readGrowthRoute, visitPanel, visitStatus } from './growthRoute.mjs';
import { returnIndex } from '../full-sim/js/engine/growthReturn.mjs';
import { nodeNames, tissueColor, tissueName, pointColor } from './tissues.mjs';
import { validStroke } from '../full-sim/js/engine/growthStroke.mjs';
import { mountCaption, strokeCell, strokeLabel, strokePanel, strokeTiming } from './strokeView.mjs';
import { inspectMount } from './mountView.mjs';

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
export const siteColors = ['#ffd378', '#64e3ff', '#deabff', '#8bf1ab', '#ff96a6', '#aab6ff'];
const siteHue = (row) => siteColors[(row.number - 1) % siteColors.length];
const phases = ['A', 'B', 'C'];

export function hasMultipleSites(body) {
  return !!buildActivity(body)?.multiSite;
}

export function hasLargeBuild(body) {
  return !!buildActivity(body)?.largeBuild;
}

// Check the same surviving material as the inspector, without constructing
// its descriptions, brace measurements and sorted patterns for every site.
export function buildActivity(body) {
  const uses = body.growthProgramState?.siteUses;
  if (!uses?.size) return;
  const mayBeLarge = body.growthNodesAdded >= 4 && body.massPoints.length >= 4;
  if (!mayBeLarge && uses.size < 2) return;
  let sites = 0, largeBuild = false;
  for (const op of body.growthGenome?.growthProgram ?? []) {
    const id = op.site?.id;
    if (op.op !== 'GROW' || !validSiteId(id)) continue;
    const built = Number(uses.get(id));
    if (!built) continue;
    const prefix = 'dev/' + id + '/';
    const cells = siteCells(body, prefix, validStroke(op.site.stroke));
    if (!cells.length) continue;
    sites++;
    // Four cells must be from a single paid event, including any mirrors.
    if (!largeBuild && mayBeLarge && cells.length >= 4) {
      const pattern = buildCells(body, cells, prefix, built);
      for (let i = 3; i < pattern.length; i++) if (pattern[i - 3][0] === pattern[i][0]) {
        largeBuild = true;
        break;
      }
    }
    if ((sites >= 2 || uses.size < 2) && (largeBuild || !mayBeLarge)) break;
  }
  const multiSite = uses.size >= 2 && sites >= 2;
  if (largeBuild || multiSite) return { multiSite, largeBuild };
}

const validSiteId = id => typeof id === 'string' && /^site-[0-9]+-[0-9]+$/.test(id);
function siteCells(body, prefix, stroke) {
  const cells = [];
  for (let k = 0; k < body.massPoints.length; k++) {
    // Only the outermost developmental origin identifies the producer.
    // A site's name can also occur inside the material references.
    const p = body.massPoints[k];
    if (p.policyOrigin?.startsWith(prefix) && !(stroke && p.detached)) cells.push(k);
  }
  return cells;
}

// Keep paid builds separate from what survives today. Never fill in missing
// slots from the pattern or from another generation's cells.
function buildCells(body, cells, prefix, built) {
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
  if (row.comparison) return siteHue(row.comparison.find((site) => site.cells.includes(index)));
  if (!row.period) return phaseColors[0];
  const cell = row.pattern?.find((entry) => entry[3] === index);
  return cell ? phaseColors[cell[0] % row.period] : phaseColors[0];
}

// A site is an inherited growth instruction, not a fixed location on the
// animal. The ordinal is for display only. Naming stays stable as cells turn
// over, even when two instructions propose the same tissue.
export function inspectSites(body, includeSupports = true, bodyScale = 1) {
  const program = body.growthGenome?.growthProgram ?? [];
  const state = body.growthProgramState;
  const rows = [];
  for (let i = 0; i < program.length; i++) {
    const op = program[i];
    if (op.op !== 'GROW') continue;
    const id = op.site?.id;
    if (!validSiteId(id)) continue;
    const prefix = 'dev/' + id + '/';
    const stroke = validStroke(op.site.stroke) ? { ...op.site.stroke } : null;
    const cells = siteCells(body, prefix, stroke);
    const resumeAt = includeSupports ? op.site.resumeAt : undefined;
    const terminal = i === program.length - 1 && (resumeAt === undefined || returnIndex(program) < 0);
    const active = state?.ip === i && !state.halted && !state.waitRemaining;
    const built = Number(state?.siteUses?.get(id)) || 0;
    rows.push({
      key: 'growth-' + id,
      ...(op.site.copiedFrom ? { source: 'growth-' + op.site.copiedFrom } : {}),
      number: rows.length + 1,
      limit: terminal ? 0 : (op.attempts ?? 1),
      left: active && !terminal ? (state.growRemaining ?? 0) : 0,
      growing: cells.some((k) => body.massPoints[k] === body.maturation?.active?.point),
      built,
      ...(resumeAt !== undefined ? { resumeAt } : {}),
      ...(stroke ? { stroke } : {}),
      ...(includeSupports && stroke && op.site.mount ? inspectMount(body, op.site) : {}),
      ...(op.site.anchorAffinity !== undefined ? { affinity: op.site.anchorAffinity } : {}),
      ...(includeSupports && op.site.closingReach !== undefined ? inspectTipSprings(body,op.site,bodyScale) : {}),
      ...(op.site.braceSkew ? inspectBraces(body, op.site, cells) : {}),
      ...(op.patternPeriod ? { period: op.patternPeriod } : {}),
      ...(built || op.patternPeriod || stroke ? { pattern: buildCells(body, cells, prefix, built) } : {}),
      cells,
    });
  }
  return rows;
}

// A build number is local to a stable site, never a mass-point index.
// Keep the pin even if all traceable cells from that build are shed.
export function selectSite(rows, pin) {
  if (!pin?.startsWith('growth-')) return null;
  if (pin === 'growth-compare' && rows?.length > 1)
    return { key: pin, comparison: rows, cells: rows.flatMap((row) => row.cells) };
  const [key, number, rest] = pin.split('/');
  const row = rows?.find((row) => row.key === key);
  if (!row || rest !== undefined) return null;
  if (number === undefined) return row;
  const build = Number(number);
  if (
    !row.pattern ||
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
  const rows = world.buffers ? world.development?.sites : inspectSites(body,true,world.bodyScale);
  return selectSite(rows, pin);
}

function duration(row) {
  if (row.growing) return 'Maturing';
  if (row.sequenceOnly) return row.built >= row.sequenceLength ? 'Complete' : 'Step ' + (row.built + 1) + ' next';
  if (!row.limit) return 'Repeats';
  if (row.limit === 1) return 'One try per visit';
  return row.left ? row.left + ' of ' + row.limit + ' left' : 'Up to ' + row.limit + ' tries';
}

function events(row) {
  return row.built + (row.built === 1 ? ' build' : ' builds');
}

function learningPanel(selected) {
  const c = visibleBuildCommand(selected);
  if (!c) return '';
  const receptors = c.receptors === 1 ? '1 sensor' : c.receptors + ' sensors';
  return `<div class="build-learning">
    <strong>${c.signal} → ${c.label}</strong>
    <small>Build ${c.build} · ${receptors} · largest effect</small>
    ${command('Actual', c.actual, c.angle, 'actual', true, c)}
    ${command('Replay', c.restored, c.restoredAngle, 'received', true, c)}
    <small>Replay uses the initial strengths of these direct links. Other learning, signals and the random draw stay fixed.</small>
  </div>`;
}

function buildPanel(row, selected, body, links, bodyScale) {
  const byBuild = new Map();
  const plan = strokePanel(row.stroke, row, body, bodyScale);
  for (const [use, slot, mirror, index, role] of row.pattern) {
    const cell = plan && strokeCell(slot, mirror);
    const kind = use < row.sequenceLength ? 'Sequence' : !plan ? '' : cell ? 'Stroke' : Number.isInteger(slot) && slot >= 0 && slot <= 4 ? 'Ordinary' : '';
    if (!byBuild.has(use)) byBuild.set(use, { labels: [], kind });
    const build = byBuild.get(use);
    if (build.kind !== kind) build.kind = '';
    if (cell) {
      // A flank may outlive its center. Count the arm once, even when
      // several rows and both flanks from that copy still survive.
      (build.arms ??= new Set()).add(2 * cell.ray + mirror);
      if (cell.side !== 'center') build.flanks = (build.flanks ?? 0) + 1;
    }
    const living = body?.massPoints[index];
    const label = ((living && tissueName(living)) ?? nodeNames[role] ?? 'Cell') + (mirror ? ' (mirror)' : '');
    const color = living ? pointColor(living) : tissueColor(role);
    const title = cell ? strokeLabel(cell) : Number.isSafeInteger(slot) ? 'Slot ' + (slot + 1) : 'Cell';
    build.labels.push(`<span title="${title}"><i style="background:${color}"></i>${label}</span>`);
  }
  if (selected.build && !byBuild.has(selected.build - 1)) byBuild.set(selected.build - 1, { labels: [] });
  const lines = [...byBuild]
    .sort(([a], [b]) => a - b)
    .map(([use, { labels, kind, arms, flanks }]) => {
      const phase = row.period ? use % row.period : 0;
      const suffix = row.period ? ' · ' + phases[phase] : '';
      let counts = '';
      if (arms) {
        const rays = arms.size + (arms.size === 1 ? ' arm' : ' arms');
        const sides = flanks ? ' · ' + flanks + (flanks === 1 ? ' flank cell' : ' flank cells') : '';
        counts = `<small style="flex-basis:100%;min-width:0;white-space:normal">${rays}${sides}</small>`;
      }
      return `<button class="site-build" data-site="${row.key}/${use + 1}" aria-pressed="${selected.build === use + 1}"><b style="color:${phaseColors[phase]}">Build ${use + 1}${suffix}${kind ? '<br>' + kind : ''}</b><span>${counts}${labels.join('') || 'No traced cells'}</span></button>`;
    });
  return `<div class="site-builds">${plan}${connectionPanel(row, links)}<small>Choose a build to locate its living cells.</small>
    ${lines.join('') || '<small>No living cells traced to this site.</small>'}
    ${tipPanel(selected, body)}
    ${bracePanel(selected, body)}
    ${learningPanel(selected)}
    ${row.period ? '<small>Ring colors show the phase. Tissues can vary within a phase.</small>' : ''}</div>`;
}

function livingRoles(row, body) {
  const counts = new Map();
  for (const i of row.cells) {
    const point = body?.massPoints[i];
    const role = (point && tissueName(point)) ?? 'Cell';
    counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return [...counts].map(([name, n]) => (n > 1 ? name + ' × ' + n : name)).join(' · ');
}

// A payment identifies a build, even when the last cell from that build
// has gone. Summarize the surviving groups from this pose. Never loop over
// the lifetime payment count or assign an untraced cell to a missing group.
function livingBuilds(row, body, expanded) {
  if (!(row.built > 1 && Number.isSafeInteger(row.built)) || !body?.massPoints ||
      !Array.isArray(row.pattern) || row.pattern.length !== row.cells.length) return;
  const remaining = new Set(row.cells), groups = new Map();
  for (const [use,,, index] of row.pattern) {
    const p = body.massPoints[index];
    if (!p || p.detached || !remaining.delete(index) || !Number.isSafeInteger(use) ||
        use < 0 || use >= row.built) return;
    const n = use + 1;
    if (!groups.has(n)) groups.set(n, new Map());
    const roles = groups.get(n), name = tissueName(p) ?? 'Cell';
    if (!roles.has(name)) roles.set(name, { color: pointColor(p), count: 0 });
    roles.get(name).count++;
  }
  // Show the last three represented groups. Track opens the full list.
  const numbers = [...groups.keys()].sort((a, b) => a - b);
  const gaps = [];
  let previous = 0;
  for (const n of [...numbers, row.built + 1]) {
    const first = previous + 1, last = n - 1;
    if (first <= last) gaps.push(first === last ? first : first + '–' + last);
    previous = n;
  }
  const lost = gaps.length ? '<span class="build-gap">No traced cells left · ' +
    (row.built - groups.size === 1 ? 'build ' : 'builds ') + gaps.join(', ') + '</span>' : '';
  if (expanded || !groups.size) return lost;
  const lines = numbers.slice(-3).map(n => {
    const parts = [...groups.get(n)].map(([name, { color, count }]) =>
      `<span><i aria-hidden="true" style="background:${color}"></i>${name}${count > 1 ? ' × ' + count : ''}</span>`);
    return `<span class="build-row"><b>${n}</b><span>${parts.join(' ')}</span></span>`;
  });
  const earlier = groups.size - lines.length;
  const more = earlier ? '<span class="build-gap">+' + earlier +
    (earlier === 1 ? ' earlier build' : ' earlier builds') + ' still traced</span>' : '';
  return '<span class="build-preview">Living cells by build' + more + lines.join('') + '</span>' + lost;
}

// Count direct physical links between the cells on screen. A shared
// scaffold or a reference buried inside an origin string is insufficient.
function siteLinks(rows, body) {
  if (!body?.springs?.length) return '';
  const owner = new Map();
  for (const row of rows) for (const i of row.cells) owner.set(body.massPoints[i], row);
  const links = new Map();
  for (const { p1, p2 } of body.springs) {
    const a = owner.get(p1),
      b = owner.get(p2);
    if (!a || !b || a === b) continue;
    const cell = (r, p) =>
      `<b style="color:${siteHue(r)}">Site ${r.number} · ${tissueName(p) ?? 'Cell'}</b>`;
    const name = (a.number < b.number ? [cell(a, p1), cell(b, p2)] : [cell(b, p2), cell(a, p1)]).join(' ↔ ');
    links.set(name, (links.get(name) ?? 0) + 1);
  }
  return links.size
    ? '<div class="site-links">Direct connections' +
        [...links].map(([key, n]) => '<div>' + key + (n > 1 ? ' × ' + n : '') + '</div>').join('') +
        '</div>'
    : '';
}

export function sitePanel(rows, pin, body, route, rate, minimum, bodyScale = 1) {
  if (!rows?.length || (!rate && rows.length === 1 && rows[0].limit <= 1 && !rows[0].built && !rows[0].period && rows[0].closingReach === undefined && !validStroke(rows[0].stroke)))
    return '';
  const selected = selectSite(rows, pin);
  const multi = rows.length > 1;
  const sequence = readGrowthRoute(route, rows);
  const reserves = body?.currentMaxEnergy > 0 ? body.creatureEnergy / body.currentMaxEnergy : undefined;
  const comparing = !!selected?.comparison;
  return (
    '<div class="growth-sites"><div class="sectionhead"><h3>Growth sites</h3>' +
    (multi
      ? `<button class="site-compare" data-site="growth-compare" aria-pressed="${comparing}">${comparing ? 'Stop comparing' : 'Compare sites'}</button>`
      : '') +
    '</div>' + visitPanel(sequence, rows, body?.absoluteAgeTicks, reserves, minimum) +
    rows
      .map((row) => {
        const pressed = selected?.key === row.key;
        const timing = strokeTiming(row.stroke, body?.absoluteAgeTicks);
        const links = buildConnections(row, body);
        const source = row.source && rows.find((r) => r.key === row.source);
        const origin = source ? ' · Copy of site ' + source.number : row.source ? ' · Copy' : '';
        const creator = comparing && row.source && /^growth-site-([0-9]+)-[0-9]+$/.exec(row.key);
        const bypassed = sequence?.bypassed.has(row.number);
        const status = visitStatus(sequence, row);
        const latent = row.resumeAt !== undefined &&
          (sequence?.back == null || sequence.back < 0 || sequence.lines.at(-1)[1] !== row.number);
        const preview = livingBuilds(row, body, pressed);
        const roles = preview ?? (multi ? '<span class="site-roles">' +
          (livingRoles(row, body) || (row.built ? 'No traced cells left' :
            bypassed ? 'No path to this site' : 'No cells built yet')) + '</span>' : '');
        return `<button data-site="${row.key}" aria-pressed="${pressed}" class="site-choice">
        <span><b${comparing ? ' style="color:' + siteHue(row) + '"' : ''}>Site ${row.number}${origin}</b><em>${status || duration(row)}</em></span>
        ${latent ? '<span class="site-roles">Return preference inactive</span>' : ''}
        ${rateCaption(row, rate)}
        ${tipCaption(row, bodyScale)}
        ${timing ? '<span class="brace-count">' + timing + '</span>' : ''}
        ${mountCaption(row)}
        ${roles}
        ${links.length ? '<span class="brace-count">' + links.length + (links.length === 1 ? ' link between builds' : ' links between builds') + '</span>' : ''}
        ${row.braces?.length ? '<span class="brace-count">' + row.braces.length + (row.braces.length === 1 ? ' unequal brace' : ' unequal braces') + '</span>' : ''}
        ${creator ? '<span class="copy-origin">Copy arose in #' + creator[1] + '</span>' : ''}
        <span><i>${events(row)}${row.period ? ' · ' + row.period + '-build cycle' : ''}</i><strong>${!pressed ? 'Track' : selected.build ? 'All builds' : 'Unpin'}</strong></span>
      </button>${pressed && row.limit && sequence ? '<small>A paid build ends the visit. A failed try still counts, even with too little energy.</small>' : ''}${pressed ? rateHistory(row, rate, body) : ''}${pressed && row.pattern ? buildPanel(row, selected, body, links, bodyScale) : ''}`;
      })
      .join('') +
    (comparing ? siteLinks(rows, body) + growthRoutePanel(sequence, rows, siteHue) : '') +
    (comparing
      ? '<small>Ring colors match the site that built each living cell.</small>'
      : selected?.pattern
        ? ''
        : '<small>Track a site to mark its living cells in the water.</small>') +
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
    if (bar.parentElement) bar.parentElement.hidden = !!row.comparison;
    if (row.comparison) {
      label.textContent = 'Growth sites';
      value.textContent = row.cells.length + (row.cells.length === 1 ? ' cell' : ' cells');
      note.textContent =
        row.comparison
          .filter((r) => r.cells.length)
          .map((r) => 'Site ' + r.number + ' · ' + livingRoles(r, body))
          .join('\n') || 'No living cells traced yet';
      return;
    }
    label.textContent = 'Site ' + row.number;
    value.textContent = row.build
      ? 'Build ' + row.build + (row.period ? ' · ' + phases[(row.build - 1) % row.period] : '')
      : duration(row);
    bar.style.width = (row.left ? (100 * row.left) / row.limit : 0) + '%';
    const c = visibleBuildCommand(row);
    if (c) {
      note.textContent = c.signal + ' → ' + c.label + '\nMint is actual · Coral is replay';
      return;
    }
    const count = row.supports?.filter(([,tip])=>row.cells.includes(tip)).length;
    if (count) {
      if (bar.parentElement && !row.left) bar.parentElement.hidden = true;
      note.textContent = 'Mint · '+count+' added spring'+(count === 1 ? '' : 's')+
        '\nTip reach · '+(row.closingReach*(world.bodyScale ?? 1)).toFixed(2)+' units';
      return;
    }
    if (row.build && !row.period) {
      note.textContent = livingRoles(row, body) || 'No traced cells left';
      return;
    }
    note.textContent =
      events(row) + ' · ' + row.cells.length + ' traced ' + (row.cells.length === 1 ? 'cell' : 'cells');
  };
}

export function siteMarks(world, body, pin, draw, arm) {
  const row = pinnedSite(world, body, pin);
  if (!row) return;
  if (arm) {
    markBraceArms(row, body, arm);
    if (!row.build) for (const { p1, p2 } of buildConnections(row, body)) markSpan(p1, p2, jointColor, arm);
    markTipSprings(row,body,arm);
  }
  for (const index of row.cells) {
    const point = body.massPoints[index];
    if (point) draw(point.pos, point.radius * 1.57 + 0.25, siteColor(row, index));
  }
}
