import { compareMix } from './rangeMix.mjs';
import { nodeNames } from './tissues.mjs';

const intake = ['Light', 'Particles', 'Prey'];
function percent(value) {
  if (value == null) return '—';
  if (value <= 1e-12) return '0%';
  if (value >= 1 - 1e-12) return '100%';
  if (value < 0.005) return '<1%';
  if (value >= 0.995) return '>99%';
  return Math.round(value * 100) + '%';
}

export function rangeMixView(root, refresh) {
  const controls = root.querySelectorAll('button');
  const rows = root.querySelector('tbody');
  const find = (name) => root.querySelector('#mix' + name);
  const nearby = find('Nearby');
  const table = root.querySelector('table');
  nearby.onchange = refresh;
  let cells = false,
    entries = [];

  function select(showCells) {
    cells = showCells;
    controls[0].setAttribute('aria-pressed', String(!cells));
    controls[1].setAttribute('aria-pressed', String(cells));
    find('Context').textContent = cells
      ? 'Each organism counts equally. Cell shares reflect its body now.'
      : 'Each organism counts equally. Lifetime intake includes passive feeding and energy above storage limits.';
    entries = (cells ? nodeNames : intake).map((name) => {
      const row = document.createElement('tr');
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = name;
      row.append(label);
      return { row, left: row.insertCell(), right: row.insertCell() };
    });
    rows.replaceChildren(...entries.map((entry) => entry.row));
  }
  controls.forEach((button, i) => {
    button.onclick = () => {
      select(i === 1);
      refresh();
    };
  });
  select(false);

  function cell(element, value) {
    element.textContent = percent(value);
    element.style.setProperty('--share', (value ?? 0) * 100 + '%');
  }
  return {
    reset() {
      nearby.checked = false;
      select(false);
    },
    update(living, members, neighbors) {
      const { left, right } = members;
      const { a, b } = nearby.checked ? neighbors : members;
      const empty = !a.length || !b.length;
      table.hidden = empty;
      find('Empty').hidden = !empty;
      find('Key').hidden = empty;
      find('Excluded').hidden = true;
      find('Context').hidden = empty;
      if (empty) return;
      const result = compareMix(living, a, b, cells ? nodeNames.length : 0);
      find('A').textContent = '#' + left;
      find('B').textContent = '#' + right;
      for (let i = 0; i < entries.length; i++) {
        const row = entries[i],
          x = result.a.mean?.[i],
          y = result.b.mean?.[i];
        row.row.hidden = cells && !x && !y;
        cell(row.left, x);
        cell(row.right, y);
      }
      find('WithinA').textContent = percent(result.a.within);
      find('WithinB').textContent = percent(result.b.within);
      find('Across').textContent = percent(result.across);
      find('CountA').textContent = result.a.n.toLocaleString();
      find('CountB').textContent = result.b.n.toLocaleString();
      find('Excluded').hidden = cells || (result.a.n === a.length && result.b.n === b.length);
    },
  };
}
