import { usesRhythm } from './adaptiveView.mjs';
import { rangeActivities, rangeActivity } from './activity.mjs';
import { compareMix } from './rangeMix.mjs';
import { nodeNames } from './tissues.mjs';

const intake = ['Light', 'Food', 'Prey'];
function percent(value) {
  if (value == null) return '—';
  if (value <= 1e-12) return '0%';
  if (value >= 1 - 1e-12) return '100%';
  if (value < 0.005) return '<1%';
  if (value >= 0.995) return '>99%';
  return Math.round(value * 100) + '%';
}

export function rangeMixView(root, refresh, follow) {
  const controls = root.querySelectorAll('#mixMode button');
  const rows = root.querySelector('tbody');
  const find = (name) => root.querySelector('#mix' + name);
  const nearby = find('Nearby');
  const table = root.querySelector('table');
  nearby.onchange = refresh;
  let cells = false,
    activity = false,
    entries = [];
  const head = table.querySelector('thead th');
  const key = find('Key'),
    originalKey = key.textContent;
  function select(mode) {
    cells = mode === 1;
    activity = mode === 2;
    controls.forEach((button, i) => button.setAttribute('aria-pressed', String(mode === i)));
    for (const row of table.querySelectorAll('tfoot tr:not(:first-child)')) row.hidden = activity;
    head.textContent = activity ? 'Living share' : 'Mean share';
    table.setAttribute(
      'aria-label',
      activity ? 'Activity of living members' : 'Average shares and pair differences',
    );
    key.textContent = originalKey;
    const labels = activity ? rangeActivities.map(([, name]) => name) : cells ? nodeNames : intake;
    entries = labels.map((name) => {
      const row = document.createElement('tr');
      const label = document.createElement('th');
      label.scope = 'row';
      label.textContent = name;
      row.append(label);
      function column() {
        const td = row.insertCell();
        if (activity) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'watchActivity';
          button.onclick = () => {
            if (button.dataset.example !== undefined) follow(Number(button.dataset.example));
          };
          td.append(button);
        }
        return td;
      }
      return { row, name, left: column(), right: column() };
    });
    rows.replaceChildren(...entries.map((entry) => entry.row));
  }
  controls.forEach((button, i) => {
    button.onclick = () => {
      select(i);
      refresh();
    };
  });
  select(0);

  function cell(element, value) {
    element.textContent = percent(value);
    element.style.setProperty('--share', (value ?? 0) * 100 + '%');
  }
  function renderActivity(world, group, side, suffix, form) {
    const { n, counts, examples } = rangeActivity(world, group);
    find('Count' + suffix).textContent = n.toLocaleString();
    entries.forEach(({ name, [side]: td }, i) => {
      const button = td.firstChild;
      const kind = rangeActivities[i][0];
      const waiting = (kind === 'jet' || kind === 'paddle') && world.motorStep === false;
      const id = waiting ? null : examples[i],
        value = n && !waiting ? counts[i] / n : null;
      const label =
        name +
        ' · Form #' +
        form +
        ' · ' +
        (waiting ? 'Advance the world to measure flow' : counts[i] + ' of ' + n);
      button.disabled = id == null;
      if (id == null) delete button.dataset.example;
      else button.dataset.example = String(id);
      button.textContent = percent(value);
      button.title = label + (id == null ? '' : ' · Follow #' + id);
      button.setAttribute('aria-label', button.title);
      td.style.setProperty('--share', (value ?? 0) * 100 + '%');
    });
  }
  return {
    reset() {
      nearby.checked = false;
      select(0);
    },
    update(world, members, neighbors) {
      const { left, right } = members;
      const { a, b } = nearby.checked ? neighbors : members;
      const empty = !a.length || !b.length;
      table.hidden = empty;
      find('Empty').hidden = !empty;
      find('Key').hidden = empty;
      find('Excluded').hidden = true;
      find('Context').hidden = empty;
      if (empty) return;

      find('Context').textContent = activity
        ? 'Select a percentage to follow an example. An organism can count in several rows.'
        : cells
          ? 'Each organism counts equally. Cell shares reflect its body now.'
          : world.rules >= 66
            ? 'Each organism counts equally. Lifetime intake counts all light energy and only the food and prey energy that fit in reserve.'
            : 'Each organism counts equally. Lifetime intake can include energy above storage limits.';
      find('A').textContent = '#' + left;
      find('B').textContent = '#' + right;
      if (activity) {
        const genetic = usesRhythm(world.controller);
        key.textContent = (genetic ? '' : 'Sensory effect means muting sensory history links shifts a sampled command by at least 5% of maximum. ') +
          'Meals cover the last simulated second. A dash means no observation yet.';
        entries.forEach(({ row }, i) => {
          row.hidden = genetic && ['response', 'distributed', 'transfer', 'developed'].includes(rangeActivities[i][0]);
        });
        renderActivity(world, a, 'left', 'A', left);
        renderActivity(world, b, 'right', 'B', right);
        return;
      }
      const result = compareMix(world.living, a, b, cells ? nodeNames.length : 0);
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
