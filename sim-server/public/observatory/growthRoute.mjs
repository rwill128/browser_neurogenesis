import { RETURN_RULES, returnIndex, validAddress } from '../full-sim/js/engine/growthReturn.mjs';
import { attempts } from '../full-sim/js/engine/developmentTiming.mjs';
import config from '../full-sim/js/config.js';

// Current attempt counts already live on the selected sites. Keep the
// program's hidden state and registers out of the inspector packet.
export function inspectGrowthRoute(body, sites, rules) {
  const program = body.growthGenome?.growthProgram;
  const visits = rules >= RETURN_RULES;
  if (!sites?.length || (!visits && sites.length === 1) || !program?.length) return;
  const state = body.growthProgramState;
  const lines = [];
  for (const instruction of program) {
    const { op, line, reg, gte, minRatio, ticks } = instruction;
    const target = Math.max(0, Math.min(program.length - 1, Math.floor(Number(line) || 0)));
    switch (op) {
      case 'GROW': {
        const row = sites.find((r) => r.key === 'growth-' + instruction.site?.id);
        if (!row) return;
        lines.push([op, row.number]);
        break;
      }
      case 'GOTO':
        lines.push([op, target]);
        break;
      case 'IF_ENERGY_GOTO':
        lines.push([op, target, minRatio]);
        break;
      case 'IF_REG_GOTO':
        lines.push([op, target, reg, gte]);
        break;
      case 'INC':
      case 'DEC':
        lines.push([op, reg]);
        break;
      case 'WAIT':
        lines.push([op, ticks]);
        break;
      case 'HALT':
        lines.push([op]);
        break;
      default:
        return;
    }
  }
  const route = { lines, next: state?.halted ? -1 : (state?.ip ?? 0), wait: state?.waitRemaining ?? 0 };
  if (visits && route.next >= 0) {
    if (body.maturation) route.hold = 'maturing';
    else if (body.massPoints.length >= config.GROWTH_MAX_POINTS_PER_CREATURE) route.hold = 'capacity';
    else if (body.growthCooldownRemaining > 0) route.hold = body.growthCooldownRemaining;
  }
  return route;
}

// A jump or a stop can completely bypass a copy. Follow BOTH possible
// branches at every condition. This overestimates access, so only absence
// of a path is conclusive. Waiting and finite retries delay fallthrough.
function connectedSteps(lines, from, back) {
  const reached = new Set(),
    stack = [from];
  while (stack.length) {
    const i = stack.pop();
    if (reached.has(i) || !lines[i]) continue;
    reached.add(i);
    const [op, to] = lines[i];
    if (op === 'GOTO' || op === 'IF_ENERGY_GOTO' || op === 'IF_REG_GOTO') stack.push(to);
    if (op === 'GROW' && i === lines.length - 1 && back >= 0) stack.push(back);
    if (op !== 'GOTO' && op !== 'HALT' && i + 1 < lines.length) stack.push(i + 1);
  }
  return reached;
}

function describe([op, n, a, b], terminal, to) {
  switch (op) {
    case 'GROW':
      return 'Grow at site ' + n + (terminal ? (to ? ' → site ' + to : ' · repeat') : '');
    case 'GOTO':
      return 'Jump to step ' + (n + 1);
    case 'IF_ENERGY_GOTO':
      return 'Energy ≥ ' + Number((100 * a).toFixed(1)) + '% → step ' + (n + 1);
    case 'IF_REG_GOTO':
      return 'Counter ' + (a + 1) + ' ≥ ' + b + ' → step ' + (n + 1);
    case 'WAIT':
      return 'Wait ' + n + (n === 1 ? ' step' : ' steps');
    case 'INC':
      return 'Raise counter ' + (n + 1);
    case 'DEC':
      return 'Lower counter ' + (n + 1);
    case 'HALT':
      return 'Stop growing';
    default:
      return '';
  }
}

// Recover the same return address in a recording using the stable site
// names. The solver owns the rule for incomplete or interrupted blocks.
function resolveReturn(lines, sites) {
  if (!sites?.some(s => s.resumeAt !== undefined)) return -1;
  return returnIndex(lines.map(([op, n]) => {
    if (op !== 'GROW') return { op };
    const row = sites[n - 1];
    return { op, site: { id: row.key.slice(7), resumeAt: row.resumeAt } };
  }));
}

export function readGrowthRoute(route, sites) {
  if (!route) return null;
  const { lines, next, wait, hold } = route;
  if (
    !Array.isArray(lines) ||
    !lines.length ||
    lines.length > 32 ||
    !Number.isInteger(next) || next < -1 || next >= lines.length ||
    !Number.isSafeInteger(wait) || wait < 0 ||
    (hold !== undefined && hold !== 'capacity' && hold !== 'maturing' &&
      !(Number.isSafeInteger(hold) && hold > 0)) ||
    !lines.every((line) => Array.isArray(line) && line.length && line.slice(1).every(Number.isFinite))
  )
    return null;
  if (sites) {
    const grows = lines.filter(([op]) => op === 'GROW');
    if (sites.length !== grows.length || !grows.every(([, n], i) => n === i + 1 &&
        sites[i]?.number === n && typeof sites[i].key === 'string' &&
        Number.isInteger(sites[i].limit) && Number.isInteger(sites[i].left))) return null;
  }
  const back = resolveReturn(lines, sites);
  const reached = connectedSteps(lines, 0, back);
  const future = connectedSteps(lines, next, back);
  const bypassed = new Set(), past = new Set();
  lines.forEach(([op, n], i) => {
    if (op !== 'GROW') return;
    if (!reached.has(i)) bypassed.add(n);
    else if (next >= 0 && !future.has(i)) past.add(n);
  });
  return { ...route, reached, bypassed, past, back };
}

// A missing target is a legitimate latent return. A dormant preference
// cannot assign a finite budget to a self-repeating final instruction.
export function checkGrowthVisits(view, body, data) {
  const { sites, route } = data ?? {};
  const returns = Array.isArray(sites) && sites.some(s => s?.resumeAt !== undefined);
  if (view.hasGrowthReturns && body?.growthReturn && !returns) throw Error('Missing growth return detail.');
  if (!returns && route?.hold === undefined && (!route || view.rules < RETURN_RULES)) return;
  function check(ok) { if (!ok) throw Error('Invalid growth visit detail.'); }
  check(body && view.rules >= RETURN_RULES && Array.isArray(sites));
  const seq = readGrowthRoute(route, sites);
  check(seq);
  if (view.hasGrowthReturns && body.growthReturn !== (seq.back >= 0)) throw Error('Inconsistent growth return roster.');
  const keys = new Set();
  for (const [i, [op, n]] of seq.lines.entries()) {
    if (op !== 'GROW') continue;
    const row = sites[n - 1];
    check(row.key.startsWith('growth-') && validAddress(row.key.slice(7)) && !keys.has(row.key));
    keys.add(row.key);
    if (row.resumeAt !== undefined) check(validAddress(row.resumeAt));
    const repeats = i === seq.lines.length - 1 && seq.back < 0;
    check(repeats ? row.limit === 0 && row.left === 0 :
      row.limit === attempts(row.limit) && row.left >= 0 && row.left < row.limit &&
      (!row.left || (seq.next === i && !seq.wait)));
  }
}

function holdText(route, site, age) {
  if (route.hold === 'maturing') return 'New tissue is maturing';
  if (route.hold === 'capacity') return 'At the cell limit';
  if (route.hold) return 'Cooldown · ' + route.hold + (route.hold === 1 ? ' tick' : ' ticks');
  if (route.wait) return 'Waiting · ' + route.wait + (route.wait === 1 ? ' step' : ' steps');
  const stroke = site?.stroke;
  if (stroke?.enabled && Number.isSafeInteger(stroke.onset) && age < stroke.onset)
    return 'Waiting for age ' + stroke.onset;
  return '';
}

export function visitStatus(route, row) {
  if (!route) return '';
  if (route.bypassed.has(row.number)) return 'Bypassed';
  if (route.next < 0) return 'Stopped';
  if (route.past.has(row.number)) return 'No return path';
  if (route.lines[route.next][0] === 'GROW' && route.lines[route.next][1] === row.number)
    return 'Current';
  return '';
}

// Only consecutive sites have a fixed itinerary. A conditional or jump
// gets the actual cursor and instruction, never a guess at its outcome.
export function visitPanel(route, sites, age, reserves, minimum) {
  if (!route) return '';
  const { lines, next, back, reached } = route;
  if (next < 0) return '<div class="visit-order"><b>Growth program stopped</b></div>';
  const line = lines[next], last = lines.length - 1;
  const site = line[0] === 'GROW' ? sites[line[1] - 1] : null;
  const step = 'Step ' + (next + 1) + ' of ' + lines.length;
  const hold = holdText(route, site, age);
  const short = !hold && site && Number.isFinite(reserves) && reserves < minimum;
  const label = site ? 'Site ' + site.number : describe(line);
  const remaining = site?.left || site?.limit;
  const progress = !site ? '' : !site.limit ? 'Repeats here' : site.limit === 1 ? 'One try left' :
    remaining + ' of ' + site.limit + ' tries left';
  const simple = lines.every(q => q[0] === 'GROW');
  const order = simple && sites.length > 1 ? '<div class="visit-sites" role="group" aria-label="Site order">' +
    sites.map((s,i) => '<span' + (i === next ? ' aria-current="step"' : '') + '>' + s.number + '</span>').join(' → ') +
    (back >= 0 ? ' ↩ ' + lines[back][1] : ' ↻') + '</div>' : '';
  const loop = back >= 0 && reached.has(last)
    ? 'Site ' + lines[last][1] + ' returns to site ' + lines[back][1] + ' after a build or its last try.'
    : next === last && site && sites.length > 1
      ? 'The final site keeps repeating. Earlier sites get no more tries.'
      : simple && sites.length > 1 ? 'The final site repeats.' : '';
  const detail = [hold, progress].filter(Boolean).join(' · ');
  return '<div class="visit-order"><div><b>' + label + '</b> · ' + step + '</div>' + order +
    (detail ? '<div>' + detail + '</div>' : '') +
    (short ? '<small class="visit-short">Below the energy threshold. ' +
      (site.limit ? 'A try still counts.' : 'The growth roll is skipped.') + '</small>' : '') +
    (loop ? '<small>' + loop + '</small>' : '') + '</div>';
}

export function growthRoutePanel(route, sites, color) {
  if (!route) return '';
  const { lines, next, wait, reached } = route;
  const rows = lines
    .map((line, i) => {
      const [op, n] = line;
      const site = op === 'GROW' ? sites[n - 1] : null;
      const title = describe(line, reached.has(i) && i === lines.length - 1, lines[route.back]?.[1]);
      const tag = !reached.has(i) ? 'Bypassed' : i === next ? (wait ? 'Waiting' : 'Next')
        : site && route.past.has(n) ? 'No return' : '';
      const style = site ? ' style="color:' + color(site) + '"' : '';
      return `<li class="${!reached.has(i) ? 'bypassed' : i === next ? 'next' : ''}"><i>${i + 1}</i><span${style}>${title}</span><b>${tag}</b></li>`;
    })
    .join('');
  const note =
    reached.size < lines.length
      ? 'Bypassed steps have no path from the start.'
      : lines.some(([op]) => op === 'IF_ENERGY_GOTO' || op === 'IF_REG_GOTO')
        ? 'A condition can change the path each time.'
        : '';
  return `<div class="growth-route"><div>Growth sequence${next === -1 ? ' · stopped' : ''}</div><ol>${rows}</ol>${note ? '<small>' + note + '</small>' : ''}</div>`;
}
