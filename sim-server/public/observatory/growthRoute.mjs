// A compact display of control flow, only for programs with several named
// growth sites. Keep genes, counters and hidden state out of the view packet.
export function inspectGrowthRoute(body, sites) {
  const program = body.growthGenome?.growthProgram;
  if (!(sites?.length > 1) || !program?.length) return;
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
  return { lines, next: state?.halted ? -1 : (state?.ip ?? 0), wait: state?.waitRemaining ?? 0 };
}

// A jump or a stop can completely bypass a copy. Follow BOTH possible
// branches at every condition. This overestimates access, so only absence
// of a path is conclusive. Waiting and finite retries delay fallthrough.
function connectedSteps(lines) {
  const reached = new Set(),
    stack = [0];
  while (stack.length) {
    const i = stack.pop();
    if (reached.has(i) || !lines[i]) continue;
    reached.add(i);
    const [op, to] = lines[i];
    if (op === 'GOTO' || op === 'IF_ENERGY_GOTO' || op === 'IF_REG_GOTO') stack.push(to);
    if (op !== 'GOTO' && op !== 'HALT' && i + 1 < lines.length) stack.push(i + 1);
  }
  return reached;
}

function describe([op, n, a, b], terminal) {
  switch (op) {
    case 'GROW':
      return 'Grow at site ' + n + (terminal ? ' · repeat' : '');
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

export function readGrowthRoute(route) {
  if (!route) return null;
  const { lines } = route;
  if (
    !Array.isArray(lines) ||
    !lines.length ||
    lines.length > 32 ||
    !lines.every((line) => Array.isArray(line) && line.slice(1).every(Number.isFinite))
  )
    return null;
  const reached = connectedSteps(lines);
  const bypassed = new Set();
  lines.forEach(([op, n], i) => {
    if (op === 'GROW' && !reached.has(i)) bypassed.add(n);
  });
  return { ...route, reached, bypassed };
}

export function growthRoutePanel(route, sites, color) {
  if (!route) return '';
  const { lines, next, wait, reached } = route;
  const rows = lines
    .map((line, i) => {
      const [op, n] = line;
      const site = op === 'GROW' ? sites[n - 1] : null;
      const title = describe(line, reached.has(i) && i === lines.length - 1);
      const tag = !reached.has(i) ? 'Bypassed' : i === next ? (wait ? 'Waiting' : 'Next') : '';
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
