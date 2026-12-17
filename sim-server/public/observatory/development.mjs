// Only the selected organism sends a plan. No controller, genotype object,
// live point reference or whole-population history crosses the worker boundary.
export function inspectDevelopment(body) {
  const age = body.absoluteAgeTicks;
  const genome = body.growthGenome;
  const stages = genome?.growthStages ?? [];
  const current = stages.findIndex((s) => age >= s.startAgeTicks && age <= s.endAgeTicks);
  const profile = stages[current]?.profile ?? genome;
  const added = Number(body.growthNodesAdded) || 0;
  return {
    points: body.blueprintPoints.map((p) => [
      Number(p.relX),
      Number(p.relY),
      Number(p.radius),
      Number(p.nodeType),
    ]),
    links: body.blueprintSprings.map((s) => [Number(s.p1Index), Number(s.p2Index)]),
    // All cells age at the end of integration, before the growth pass.
    // A younger cell was therefore added during this organism's lifetime.
    ages: body.massPoints.map((p) => p.ageTicks ?? age),
    added,
    lost: body.blueprintPoints.length + added - body.massPoints.length,
    energy: Number(body.totalGrowthEnergySpent) || 0,
    stage: current,
    windows: stages.map((s) => [Number(s.startAgeTicks), Number(s.endAgeTicks)]),
    minEnergy: profile?.minEnergyRatioToGrow ?? 0,
    halted: !!body.growthProgramState?.halted,
  };
}

const colors = [
  '#ff917a',
  '#ffd479',
  '#bde978',
  '#c1a6ff',
  '#fd93c6',
  '#6aeaca',
  '#91d7ff',
  '#779bff',
  '#f1b78d',
  '#d8def0',
];

export function tissueColor(role) {
  return colors[role] ?? '#b1c5da';
}

function bounds(points) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const [x, y, radius] of points) {
    l = Math.min(l, x - radius);
    r = Math.max(r, x + radius);
    t = Math.min(t, y - radius);
    b = Math.max(b, y + radius);
  }
  return { x: (l + r) / 2, y: (t + b) / 2, span: Math.max(r - l, b - t) };
}

// Same spatial scale in both drawings. The inherited plan stays in its own
// frame while the live springs rotate and deform with the animal.
export function bodyComparison(body, data, names, alive) {
  const live = body.massPoints.map((p) => [p.pos.x, p.pos.y, p.radius, p.nodeType]);
  const links = body.springs.map((s) => [body.massPoints.indexOf(s.p1), body.massPoints.indexOf(s.p2)]);
  const a = bounds(data.points),
    b = bounds(live);
  const side = Math.max(a.span, b.span, 1) * 1.24;
  const draw = (label, points, edges, center, ages) => {
    const path = edges
      .map(([i, j]) => 'M' + points[i][0] + ' ' + points[i][1] + 'L' + points[j][0] + ' ' + points[j][1])
      .join('');
    const nodes = points
      .map(([x, y, r, role], i) => {
        const grown = ages && ages[i] < body.absoluteAgeTicks;
        const color = tissueColor(role);
        const ring = grown ? `<circle r="${r * 1.45}" fill="none" stroke="#f3fcff" stroke-width=".35"/>` : '';
        return `<g transform="translate(${x} ${y})"><title>${names[role]}${grown ? ' · grew after birth' : ''}</title>
        ${ring}<circle r="${r}" stroke="${color}" stroke-width=".32" fill="#152532"/>
        <circle r="${r * 0.67}" fill="${color}"/></g>`;
      })
      .join('');
    return `<figure><svg aria-hidden="true" viewBox="${center.x - side / 2} ${center.y - side / 2} ${side} ${side}">
      <path fill="none" stroke="#7794aa" stroke-width=".7" stroke-linecap="round" d="${path}"/>${nodes}
      </svg><figcaption>${label} · ${points.length}</figcaption></figure>`;
  };
  const grown = data.ages.filter((t) => t < body.absoluteAgeTicks).length;
  return `<div class="anatomy-pair">${draw('Inherited', data.points, data.links, a)}
    ${draw(alive ? 'Living' : 'Last seen', live, links, b, data.ages)}</div>
    ${grown ? '<small class="grown-key">White rings mark cells grown after birth</small>' : ''}`;
}

export function developmentPanel(body, data, reading) {
  const age = body.absoluteAgeTicks;
  const last = Math.max(age + 1, 1, ...data.windows.map((s) => s[1] + 1));
  const schedule = data.windows
    .map(
      ([start, end], i) =>
        `<i class="${data.stage === i ? 'current' : ''}" style="left:${(100 * start) / last}%;width:${(100 * (end + 1 - start)) / last}%"></i>`,
    )
    .join('');
  const stage = data.stage < 0 ? 'Base profile' : 'Stage ' + (data.stage + 1) + ' of ' + data.windows.length;
  const next = data.windows.find(([start]) => start > age)?.[0];
  const progress = data.halted
    ? 'Growth program halted'
    : next != null
      ? 'Next stage in ' + (next - age).toLocaleString() + ' ticks'
      : data.stage < 0
        ? 'No later stage scheduled'
        : 'Last scheduled stage';
  return `<section class="block development"><div class="sectionhead"><h2>Development</h2><small>${stage}</small></div>
    ${schedule ? `<div class="growth-timeline" aria-hidden="true">${schedule}<b style="left:${(100 * age) / last}%"></b></div>` : ''}
    <small>${progress}</small>
    ${reading('Cells added · lost', data.added + ' · ' + data.lost)}
    ${reading('Growth events', body.growthEventsCompleted || 0)}
    ${reading('Energy spent growing', data.energy.toFixed(1))}
    ${data.halted ? '' : reading('Minimum energy to grow', Math.round(100 * data.minEnergy) + '%')}
    </section>`;
}
