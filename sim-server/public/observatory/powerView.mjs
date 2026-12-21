import { POWER_RULES, inspectPower } from '../full-sim/js/classes/tissuePower.mjs';
import { LOCAL_ENERGY_RULES } from '../full-sim/js/engine/localEnergy.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { tissueName, pointColor } from './tissues.mjs';

// A frame shows the power available for the next action. Recompute from
// current reserves, never from last tick's command or the bite history.
// RecordedBody can be consulted without expanding its lazy mesh.
export function displayedPower(world, body) {
  if (!(world.rules >= POWER_RULES)) return;
  return world.buffers ? body.cellPower : inspectPower(body, world.rules);
}

// One sparse row per impaired animal. Full precision keeps an inactive
// organ distinct from one that has only just resumed work. Reuse neither
// the live body's localPower cache nor a previous frame's array.
export function packPower(slot, levels) {
  const row = [slot];
  for (let i = 0; i < levels.length; i++)
    if (levels[i] < 1) row.push(i, levels[i]);
  return row;
}

export function readPower(row, count) {
  if (!Number.isSafeInteger(count) || count < 1 || !Array.isArray(row) ||
      row.length < 3 || row.length % 2 !== 1 || row.length > 1+2*count)
    throw new Error('Invalid cell power row.');
  const levels = Array(count).fill(1);
  let prior = -1;
  for (let i = 1; i < row.length; i += 2) {
    const slot = row[i], value = row[i+1];
    if (!Number.isSafeInteger(slot) || slot <= prior || slot >= count ||
        !Number.isFinite(value) || value < 0 || value >= 1) throw new Error('Invalid cell power.');
    levels[slot] = value;
    prior = slot;
  }
  return levels;
}

const percent = v => v < .01 ? '&lt;1%' : v > .99 ? '&gt;99%' : Math.round(100*v) + '%';

export function powerPanel(world, body) {
  const levels = displayedPower(world, body);
  if (!levels) return '';
  const cells = body.massPoints;
  if (levels.length !== cells.length) return '';
  let rows = '', inactive = 0, lowest = 1, summary;
  let silentNeurons = 0, coreOff = false;
  for (let i = 0; i < levels.length; i++) {
    const v = levels[i];
    if (v === 1) continue;
    if (!(Number.isFinite(v) && v >= 0 && v < 1)) return '';
    if (!v) inactive++;
    const type = cells[i].nodeType;
    if (!v && type === NodeType.NEURON && !cells[i].detached) {
      silentNeurons++;
      if (cells[i].neuronData?.isBrain) coreOff = true;
    }
    const name = tissueName(cells[i]) + ' ' + (i+1);
    if (v < lowest) {
      lowest = v;
      summary = name + (v ? ' · ' + percent(v) : ' inactive');
    }
    rows += '<div class="reading"><span><i class="dot" style="background:' + pointColor(cells[i]) +
      '"></i>' + name + '</span><b>' +
      (v ? percent(v) : 'Inactive') + '</b></div>';
  }
  if (!rows) return '';
  const note = world.rules >= LOCAL_ENERGY_RULES ?
    'These cells start the next tick below full power. A pale line marks zero power. Upkeep and dye can further limit what a cell can do.' :
    'Power available for the next action from each cell’s reserves. Dye can reduce this further. A pale line marks an inactive cell. As it refills, it can work again.';
  const html = '<section class="block" id="cellPower" tabindex="-1"><div class="sectionhead"><h2>Local power</h2><small>' +
    (inactive ? inactive + ' inactive' : 'Reduced') + '</small></div>' + rows +
    '<p>' + note + '</p></section>';
  return { summary, html, silentNeurons, coreOff };
}

// Close the colored core as power falls. Leave the outer coating and
// the membrane intact. Only an exact zero receives the pale seam.
export function canvasPower(ctx, p, power, z) {
  const { x, y } = p.pos, r = .75*p.radius;
  const a = Math.asin(power), alpha = ctx.globalAlpha;
  ctx.beginPath();
  ctx.arc(x, y, r, a, Math.PI-a);
  ctx.moveTo(x-r*Math.cos(a), y-r*power);
  ctx.arc(x, y, r, Math.PI+a, Math.PI*2-a);
  ctx.fillStyle = '#081022';
  ctx.globalAlpha = alpha*.85;
  ctx.fill();
  ctx.globalAlpha = alpha;
  if (power === 0) {
    ctx.beginPath();
    ctx.moveTo(x-.64*r, y);
    ctx.lineTo(x+.64*r, y);
    ctx.lineWidth = Math.max(.14*r, .94/z);
    ctx.strokeStyle = '#ffdec0';
    ctx.stroke();
  }
}
