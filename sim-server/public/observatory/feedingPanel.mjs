import { findFeeding } from './feedingFinder.mjs';
import { nodeNames } from './tissues.mjs';

const fmt = (n) => n.toLocaleString();
const intro = 'Look for relatives that use the same inherited cell position to eat different foods.';
const amount = (n) => (n > 0 && n < 0.1 ? '<0.1' : n.toLocaleString(undefined, { maximumFractionDigits: 1 }));

function comparison(body, label) {
  const row = document.createElement('div');
  row.className = 'feedingRow';
  const heading = document.createElement('div');
  heading.className = 'sectionhead';
  const who = document.createElement('b');
  who.textContent = '#' + body.id + ' · ' + label;
  const births = document.createElement('small');
  births.textContent = 'Inherited ≥ ' + fmt(body.roleBirths) + (body.roleBirths === 1 ? ' time' : ' times');
  heading.append(who, births);
  const bar = document.createElement('div');
  bar.className = 'feedingBar';
  bar.setAttribute('aria-hidden', 'true');
  const values = document.createElement('div');
  values.className = 'feedingValues';
  const total = body.gains.reduce((a, b) => a + b);
  for (const [index, name] of ['Light', 'Particles', 'Prey'].entries()) {
    const n = body.gains[index];
    const block = document.createElement('span');
    block.style.width = (100 * n) / total + '%';
    bar.append(block);
    const value = document.createElement('span');
    value.textContent = name + ' ' + amount(n);
    value.title = name + ' · ' + ((100 * n) / total).toFixed(1) + '% of gross intake';
    values.append(value);
  }
  row.append(heading, bar, values);
  return row;
}

// The scan belongs to a recording. Neither the current sample nor its live
// counterpart must change during the search. Only a visit seeks the player.
export function feedingPanel({ player, pause, visitPair, visitBody, active }) {
  const el = (id) => document.getElementById(id);
  const panel = el('feedingPairs'),
    status = el('feedingStatus'),
    scan = el('feedingScan');
  let reading,
    examples = [],
    index = 0,
    matches = 0;

  function open(source) {
    reading?.abort();
    reading = null;
    examples = [];
    index = 0;
    el('feedingIntake').replaceChildren();
    panel.hidden = !source || source.ticks.length < 2;
    el('feedingNav').hidden = el('feedingEvidence').hidden = true;
    scan.hidden = false;
    scan.textContent = 'Find relatives';
    status.textContent = intro;
  }
  function show(offset, visit = true) {
    index = (index + examples.length + offset) % examples.length;
    const item = examples[index];
    el('feedingNav').hidden = el('feedingEvidence').hidden = false;
    el('feedingPrev').disabled = el('feedingNext').disabled = examples.length === 1;
    el('feedingIndex').textContent = index + 1 + ' / ' + examples.length;
    status.textContent =
      'A mouth in one relative and a fang in the other occupy the same inherited position.';
    el('feedingIntake').replaceChildren(comparison(item.eater, 'Mouth'), comparison(item.predator, 'Fang'));
    el('feedingStart').textContent = 'Start ' + fmt(item.start);
    el('feedingEnd').textContent = 'End ' + fmt(item.end);
    el('feedingAncestor').textContent = 'Visit shared ancestor #' + item.ancestor;
    const mark = item.feeding.join('/');
    const other = item.shared.join('/');
    el('feedingProof').textContent =
      'Both body plans trace to #' +
      item.ancestor +
      ' and retain the same ' +
      nodeNames[item.role].toLowerCase() +
      ' at site ' +
      other +
      '. The feeding cells occupy site ' +
      mark +
      '. The two animals were within 100 units at both observations. ' +
      'The search found ' +
      fmt(matches) +
      (matches === 1 ? ' match' : ' matches') +
      ' across consecutive samples. Examples favor different sites, large differences in diet and roles kept over many births.';
    refresh(player().index);
    if (visit) visitPair(item, item.frame);
  }
  function refresh(frame) {
    if (!examples.length) return;
    const item = examples[index];
    el('feedingStart').setAttribute('aria-pressed', String(frame === item.frame - 1));
    el('feedingEnd').setAttribute('aria-pressed', String(frame === item.frame));
  }
  scan.onclick = async () => {
    const current = player();
    if (!current) return;
    if (reading) return open(current.source);
    pause(true);
    const request = (reading = new AbortController());
    const from = current.settledRevision;
    scan.textContent = 'Cancel search';
    status.textContent = 'Reading recorded cells and meals…';
    try {
      const result = await findFeeding(current.source, { minBirths: 1 }, request.signal, (done, total) => {
        if (request === reading)
          status.textContent = 'Compared ' + fmt(done) + ' of ' + fmt(total) + ' samples';
      });
      if (request !== reading || current !== player()) return;
      matches = result.found;
      examples = result.examples;
      scan.hidden = true;
      if (examples.length) show(0, from != null && current.settledRevision === from && active());
      else
        status.textContent =
          'No matching pair in these samples. Missing births or meals can hide a difference.';
    } catch (error) {
      if (request !== reading) return;
      status.textContent = error.message;
      scan.textContent = 'Try again';
    } finally {
      if (request === reading) reading = null;
    }
  };
  el('feedingNext').onclick = () => show(1);
  el('feedingPrev').onclick = () => show(-1);
  el('feedingStart').onclick = () => visitPair(examples[index], examples[index].frame - 1);
  el('feedingEnd').onclick = () => visitPair(examples[index], examples[index].frame);
  el('feedingAncestor').onclick = () => visitBody(examples[index].ancestorFrame, examples[index].ancestor);
  return { open, refresh };
}
