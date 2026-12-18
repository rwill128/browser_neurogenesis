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
    rows.push({
      key: 'growth-' + id,
      number: rows.length + 1,
      limit: terminal ? 0 : (op.attempts ?? 1),
      left: active && !terminal ? (state.growRemaining ?? 0) : 0,
      growing: cells.some((k) => body.massPoints[k] === body.maturation?.active?.point),
      built: Number(state?.siteUses?.get(id)) || 0,
      cells,
    });
  }
  return rows;
}

export function pinnedSite(world, body, pin) {
  if (!body || !pin?.startsWith('growth-')) return null;
  if (world.buffers && world.selectedId !== body.id) return null;
  const rows = world.buffers ? world.development?.sites : inspectSites(body);
  return rows?.find((row) => row.key === pin) ?? null;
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

export function sitePanel(rows, pin) {
  if (!rows?.length || (rows.length === 1 && rows[0].limit <= 1 && !rows[0].built)) return '';
  return (
    '<div class="growth-sites"><h3>Growth sites</h3>' +
    rows
      .map((row) => {
        const pressed = pin === row.key;
        return `<button data-site="${row.key}" aria-pressed="${pressed}" class="site-choice">
        <span><b>Site ${row.number}</b><em>${duration(row)}</em></span>
        <span><i>${events(row)}</i><strong>${pressed ? 'Unpin' : 'Track'}</strong></span>
      </button>`;
      })
      .join('') +
    '<small>Gold rings mark living cells traced to the selected site.</small></div>'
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
    value.textContent = duration(row);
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
    if (point) draw(point.pos, point.radius * 1.57 + 0.25);
  }
}
