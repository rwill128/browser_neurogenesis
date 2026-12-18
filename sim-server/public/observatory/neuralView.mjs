import { ORGAN_INPUTS } from '../full-sim/js/classes/organSenses.mjs';

// Snapshot the selected controller only. An index locates the cell in this
// complete geometry frame. A material key follows it through later remaps.
export function inspectMemory(body) {
  const core = body.brain?.brainNode,
    nd = core?.neuronData;
  if (!nd?.hiddenState) return null;
  const n = body.massPoints.length;
  const describe = (index, values) => ({
    index,
    values,
    key: 'neuron-' + encodeURIComponent(body.massPoints[index].policyOrigin ?? index),
  });
  const index = body.massPoints.indexOf(core);
  if (index < 0) return null;
  const groups = [describe(index, nd.hiddenState.slice())];
  const local = nd.localMemory;
  if (!local) return groups;
  const first = nd.inputVectorSize - n * ORGAN_INPUTS;
  let last;
  for (let j = 0; j < local.rows.length; j++) {
    const cell = (local.rows[j].offset - first) / ORGAN_INPUTS;
    if (last?.index !== cell) {
      last = describe(cell, []);
      groups.push(last);
    }
    last.values.push(local.now[j]);
  }
  return groups;
}

export function pinnedNeuron(world, body, pin) {
  if (!body || !pin?.startsWith('neuron-')) return null;
  const cells = world.buffers
    ? world.selectedId === body.id && world.development?.memory
    : inspectMemory(body);
  if (!cells) return null;
  const cell = cells.find((c) => c.key === pin);
  return cell ? body.massPoints[cell.index] : null;
}

// The same vertical scale on every row, independent of tissue size. The
// axis is zero and both signed extents are one. No interpolation of time.
function bars(values) {
  const width = 138;
  const pitch = Math.min(16, width / values.length);
  const marks = values
    .map((v, i) => {
      const x = (width - pitch * values.length) / 2 + pitch * (i + 0.5);
      if (v == null) return '';
      const height = 18 * Math.abs(v);
      const color = v >= 0 ? '#77e7c7' : '#ff9c86';
      const title = '<title>Unit ' + (i + 1) + ' · ' + v.toFixed(3) + '</title>';
      if (height && height < 1.6)
        return (
          '<circle cx="' +
          x +
          '" cy="' +
          (19 - 18 * v) +
          '" r="1.1" fill="' +
          color +
          '">' +
          title +
          '</circle>'
        );
      return (
        '<rect x="' +
        (x - pitch * 0.36) +
        '" width="' +
        pitch * 0.72 +
        '" y="' +
        (v > 0 ? 19 - height : 19) +
        '" height="' +
        height +
        '" rx="0.9" fill="' +
        color +
        '">' +
        title +
        '</rect>'
      );
    })
    .join('');
  return (
    '<svg viewBox="0 0 138 38" aria-hidden="true"><path d="M0 19H138" stroke="#536278"/>' + marks + '</svg>'
  );
}

export function memoryPanel(cells, pin) {
  if (!cells?.length) return '';
  const rows = cells
    .map(({ key, index, values }, i) => {
      const n = values.length;
      const label = i === 0 ? 'Core' : 'Cell ' + (index + 1);
      const measured = values.filter((v) => v != null);
      const magnitude = measured.length
        ? Math.sqrt(measured.reduce((s, v) => s + v * v, 0) / measured.length).toFixed(3)
        : '—';
      return `<button class="memory-sample" data-neuron="${key}" aria-pressed="${key === pin}" title="Locate cell ${index + 1} in the water">
      <span>${label}<small>${n} unit${n === 1 ? '' : 's'}</small></span>${bars(values)}
      <strong>${magnitude}</strong></button>`;
    })
    .join('');
  return `<section class="block neural-map"><div class="sectionhead"><h2>Memory by cell</h2><small>Activity</small></div>
    ${rows}
    <p>Each mark shows one unit’s state, from −1 to +1. Select a row to locate the cell in the water.</p></section>`;
}
