import { epochAt, EPOCH_RULES } from './epochs.mjs';
import { localEpoch, REGIONAL_RULES } from './regionalClimate.mjs';

function write(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

function hide(el, hidden) {
  if (el.hidden !== hidden) el.hidden = hidden;
}

// Rasterize only the open map. Current residents and the camera are sharp
// overlays, independent of which forecast is displayed underneath them.
function climateAtlas($, visit) {
  const canvas = $('epochMap'), now = $('epochLive'), later = $('epochFuture');
  let width, height, center, raster, pixels, lastSky, lastFrame, ahead = 0;
  function choose(offset) {
    ahead = offset;
    now.setAttribute('aria-pressed', String(!ahead));
    later.setAttribute('aria-pressed', String(!!ahead));
  }
  now.onclick = () => choose(0);
  later.onclick = () => choose(6000);
  canvas.onclick = e => {
    const rect = canvas.getBoundingClientRect();
    visit(width * (e.clientX - rect.left) / rect.width, height * (e.clientY - rect.top) / rect.height);
  };
  canvas.onkeydown = e => {
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
    if (!dx && !dy) return;
    e.preventDefault();
    e.stopPropagation();
    visit(center.x + dx * width / 20, center.y + dy * height / 20);
  };
  return (world, view) => {
    width = world.width;
    height = world.height;
    center = view;
    if (!raster) {
      raster = canvas.ownerDocument.createElement('canvas');
      raster.width = 180;
      raster.height = Math.round(raster.width * height / width);
      pixels = raster.getContext('2d').createImageData(raster.width, raster.height);
    }
    const sky = [world.seed, width, height, world.epochOrigin, world.regionalStart, ahead,
      Math.floor(world.tick / 60)].join('/');
    const frame = [sky, world.tick, view.x, view.y, world.population.length].join('/');
    if (frame === lastFrame) return;
    lastFrame = frame;
    if (sky !== lastSky) {
      lastSky = sky;
      const w = raster.width, h = raster.height, n = world.fluid.size;
      const field = world.textures.chemistry;
      for (let j = 0, k = 0; j < h; j++) {
        const v = (j + .5) / h, row = Math.floor(v * n) * n;
        for (let i = 0; i < w; i++) {
          const u = (i + .5) / w;
          const phase = localEpoch(world, u * width, v * height, world.tick + ahead);
          const shelf = 1 - field[4 * (row + Math.floor(u * n)) + 3] / 255;
          const sun = 1 - phase.light, food = 1 - phase.food;
          pixels.data[k++] = 8 + 16 * shelf + 242 * sun + 30 * food;
          pixels.data[k++] = 24 + 28 * shelf + 166 * sun + 167 * food;
          pixels.data[k++] = 39 + 30 * shelf + 30 * sun + 125 * food;
          pixels.data[k++] = 255;
        }
      }
      raster.getContext('2d').putImageData(pixels, 0, 0);
    }
    const ctx = canvas.getContext('2d'), sx = canvas.width / width, sy = canvas.height / height;
    ctx.drawImage(raster, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#ffffffac';
    for (const body of world.population) {
      const p = body.getAveragePosition();
      ctx.fillRect(p.x * sx - 1, p.y * sy - 1, 2, 2);
    }
    ctx.beginPath();
    ctx.arc(view.x * sx, view.y * sy, 11, 0, 2 * Math.PI);
    ctx.strokeStyle = '#091524';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.stroke();
  };
}

function comparePlaces($, world, survey) {
  for (const column of ['A', 'B']) {
    const area = world.regions.areas[Number($('place' + column).value)];
    const phase = localEpoch(world, area.x, area.y);
    const row = survey.occupied.find(o => o.region === area.id);
    write($('epochSun' + column), percent(world.controls.light * phase.light));
    write($('epochFood' + column), percent(world.controls.food * phase.food));
    write($('epochTime' + column), row ? num(world.tick - row.since) : '—');
    write($('epochBorn' + column), row ? num(row.births) : '—');
  }
}

const num = n => n.toLocaleString();
function route(event, name) {
  const origin = event.from == null ? '' : ' from ' + name(event.from);
  const entry = event.via === 'seed' ? 'a seed' + origin + ' sprouted' :
    event.via === 'migrant' ? 'an organism crossed in' + origin : 'a child was born here';
  let text = 'After ' + num(event.returned - event.empty) + ' empty ticks, ' + entry +
    ' at tick ' + num(event.returned) + ' (#' + event.id + ').';
  if (event.landed != null && event.landed < event.returned) {
    text += ' The seed first settled at tick ' + num(event.landed) +
      (event.landed < event.empty ? ', before the vacancy.' : '.');
  }
  return text;
}

// Check the most recent completed low, even if the next resource is
// already falling. A newly started climate can have a full-supply wait.
function vacancyLow(world, { x, y, returned, empty }) {
  let phase = localEpoch(world, x, y, returned);
  if (phase.trough >= returned) {
    phase = localEpoch(world, x, y, phase.start - 1);
    if (phase.trough >= returned && world.regionalStart > empty)
      phase = localEpoch(world, x, y, world.regionalStart - 1);
  }
  if (phase.trough > empty && phase.trough < returned) return phase.trough;
}

// A recording must actually bracket the return. Never offer playback
// if the only samples skip straight over the confirmed occupation.
function returnFrame(ticks, event) {
  if (!ticks) return -1;
  let lo = 0, hi = ticks.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (ticks[mid] < event.returned) lo = mid + 1;
    else hi = mid;
  }
  if (!lo || lo === ticks.length || ticks[lo] > event.confirmed || ticks[lo - 1] < event.empty) return -1;
  return lo >= 2 && ticks[lo - 2] >= event.empty ? lo - 2 : lo - 1;
}

function settlementPanel($, clock, visit, player) {
  const panel = $('epochReturns'), select = $('epochSelect'), scope = $('epochScope');
  let listKey, event, oldest, hasBanks, previousScope;
  const key = e => e.region + '/' + e.returned;
  $('epochVisit').onclick = () => { if (event) visit(event.x, event.y, true); };
  $('epochWatch').onclick = async () => {
    const replay = player?.(), selected = event;
    if (!replay || !selected) return;
    const frame = returnFrame(replay.source.ticks, selected);
    if (frame < 0) return;
    await replay.seek(frame);
    if (player() !== replay || replay.settledRevision == null || replay.index !== frame) return;
    visit(selected.x, selected.y, true);
    replay.play();
  };
  $('epochOldest').onclick = () => { if (oldest) visit(oldest.x, oldest.y, true); };

  function reset() {
    // A world switch can reuse the same view and even the same seed. Replays
    // call reset on entry and exit, but keep the choice through ordinary seeks.
    hasBanks = previousScope = listKey = event = oldest = undefined;
    panel.open = false;
    select.replaceChildren();
    hide($('epochEvent'), true);
    hide($('epochOldest'), true);
  }

  function refresh(world, regions) {
    if ($('places').open) comparePlaces($, world, regions);
    const { areas } = world.regions;
    const banks = world.passages?.banks > 0 ? world.bankRecolonization : undefined;
    if (hasBanks !== !!banks) {
      hasBanks = !!banks;
      scope.value = hasBanks ? 'banks' : 'regions';
      hide($('epochScopeGroup'), !hasBanks);
    }
    write($('epochTotal'), banks ? 'Banks ' + num(banks.total) + ' · Regions ' + num(regions.total)
      : num(regions.total) + ' confirmed');
    if (!panel.open) return;
    const byBank = hasBanks && scope.value === 'banks';
    const unit = byBank ? 'bank' : 'region';
    const count = byBank ? world.passages.banks : areas.length;
    const { recent, occupied, start } = byBank ? banks : regions;
    // Bank ranks start at 1. Zero is a known origin outside all major
    // banks, while region 0 is an ordinary location in the area survey.
    const name = byBank ? id => id ? 'Bank ' + id : 'outside the major banks' : id => areas[id].name;
    oldest = null;
    let breeding = 0;
    for (const row of occupied) {
      if (!row.births) continue;
      breeding++;
      if (!oldest || row.since < oldest.since) oldest = row;
    }
    write($('epochOngoing'), num(occupied.length) + ' of ' + num(count) + ' ' + unit +
      (count === 1 ? '' : 's') + ' occupied · ' + num(breeding) + ' with local births since settlement' +
      (start ? ' · tracked since tick ' + num(start) : ''));
    hide($('epochOldest'), !oldest);
    if (oldest) write($('epochOldest'), 'Visit ' + name(oldest.region) +
      ' · ' + num(world.tick - oldest.since) + ' ticks occupied');
    hide($('epochNoReturns'), !!recent.length);
    hide($('epochEvent'), !recent.length);
    if (!recent.length) {
      if (event) select.replaceChildren();
      event = listKey = previousScope = undefined;
      const other = byBank ? regions : banks;
      write($('epochNoReturns'), 'No confirmed ' + unit + ' returns yet.' +
        (other?.total ? ' See ' + (byBank ? 'Named regions' : 'Habitat banks') + ' for recorded returns.' : ''));
      return;
    }
    const nextKey = recent.map(e => key(e) + '/' + name(e.region)).join('|');
    if (nextKey !== listKey || unit !== previousScope) {
      const previous = unit === previousScope ? select.value : null;
      select.replaceChildren(...recent.map(e => {
        const option = select.ownerDocument.createElement('option');
        option.value = key(e);
        option.textContent = name(e.region) + ' · ' + clock(e.returned);
        return option;
      }));
      select.value = recent.some(e => key(e) === previous) ? previous : key(recent[0]);
      listKey = nextKey;
      previousScope = unit;
    }
    event = recent.find(e => key(e) === select.value) ?? recent[0];
    hide($('epochWatch'), returnFrame(player?.()?.source.ticks, event) < 0);
    const living = byBank ? occupied.find(o => o.region === event.region)?.population ?? 0
      : areas[event.region].population;
    write($('epochRoute'), route(event, name));
    write($('epochEstablished'), 'First local birth at tick ' + num(event.localAt) +
      '. Confirmed at tick ' + num(event.confirmed) + '. ' + num(living) + ' living ' +
      (byBank ? 'on this bank' : 'in the region') + ' now.');
    // Keep the historical percentages independent of any later slider edits.
    const low = vacancyLow(world, event);
    hide($('epochLowRow'), low === undefined);
    if (low !== undefined) write($('epochLowAt'), 'Last low · ' + num(low));
    const times = [['Empty', event.empty], ['Low', low], ['Return', event.returned],
      ['Birth', event.localAt], ['Here', world.tick]];
    for (const [row, tick] of times) {
      if (tick === undefined) continue;
      const phase = localEpoch(world, event.x, event.y, tick);
      write($('epoch' + row + 'Light'), percent(100 * phase.light));
      write($('epoch' + row + 'Food'), percent(100 * phase.food));
    }
  }
  return { refresh, reset };
}

const percent = n => n > 0 && n < 0.5 ? '<1%' : Math.round(n) + '%';
const height = fraction => 36 - 32 * fraction;

// Draw the actual schedule for the current epoch. Only the marker moves
// between changes of epoch, even when seeking through a recording.
function curve(sample, { source, start, end }) {
  let path = '';
  for (let x = 0; x <= 224; x += 4) {
    const tick = start + Math.round(x * (end - start) / 224);
    const y = height(sample(tick)[source]);
    path += (x ? 'L' : 'M') + x + ' ' + y.toFixed(2);
  }
  return path;
}

export function epochView($, clock, visit, player) {
  const map = climateAtlas($, visit), settlements = settlementPanel($, clock, visit, player);
  const regionalOnly = ['epochLocation', 'epochAtlas', 'epochRegionalGuide', 'epochAtlasGuide', 'epochReturnGuide', 'epochReturnCriteria'].map($);
  const intro = $('epochIntro'), originalIntro = intro.textContent;
  const label = $('epochReadout'), panel = $('epoch'), guide = $('epochGuide');
  const dot = $('epochNow');
  const history = $('epochHistory'), rows = $('epochRows');
  let lastCurve, lastHistory, lastMode;
  function showCounts(world) {
    const counts = world.epochCensus;
    if (history.hidden !== !(counts?.length >= 2)) history.hidden = !(counts?.length >= 2);
    if (history.hidden) return;
    const key = counts.join('/') + '/' + (world.epochOrigin ?? 0);
    if (lastHistory === key) return;
    lastHistory = key;
    // Only complete sightings are shown. A missing sample is never a zero.
    const living = new Map(counts);
    const column = tick => '<td>' + (living.get(tick)?.toLocaleString() ?? '—') + '</td>';
    let html = '';
    for (const [tick] of counts) {
      const { start, trough, end, source } = epochAt(world.seed, tick, world.epochOrigin);
      if (tick !== start) continue;
      const name = source === 'light' ? 'Sun' : 'Food';
      html += '<tr><th scope="row" data-source="' + source + '">' + name + ' · ' + clock(start) +
        '</th>' + column(start) + column(trough) + column(end) + '</tr>';
    }
    rows.innerHTML = html;
  }
  function paint(world, showPanel, view, showOverview = false) {
    const { rules, seed, tick, controls, epochOrigin } = world;
    const disabled = !(rules >= EPOCH_RULES);
    const regional = rules >= REGIONAL_RULES;
    const mode = disabled ? 0 : regional ? 2 : 1;
    if (mode !== lastMode) {
      lastMode = mode;
      hide(label, disabled);
      hide(panel, disabled);
      hide(guide, disabled || regional);
      for (const el of regionalOnly) hide(el, !regional);
      write(intro, regional ? 'The sliders affect the whole ocean. The forecast follows the center of your view.' : originalIntro);
      label.title = regional ? 'Supply at the camera center. See Environment for the regional forecast.' : '';
    }
    const survey = regional && world.recolonization;
    hide($('epochCompare'), !survey);
    hide($('epochReturns'), !survey);
    if (disabled) return;
    if (showOverview && survey) settlements.refresh(world, survey);
    const sample = regional ? t => localEpoch(world, view.x, view.y, t) : t => epochAt(seed, t, epochOrigin);
    const phase = sample(tick);
    const { source, start, trough, end } = phase;
    const waiting = tick < start, falling = tick < trough;
    const sun = source === 'light';
    const now = percent(controls[source] * phase[source]);
    if (label.dataset.source !== source) label.dataset.source = source;
    write(label, (sun ? 'Sun ' : 'Food ') + (controls[source] ? now + (waiting ? '' : falling ? ' ↘' : ' ↗') : 'off'));
    if (!showPanel) return;
    const synced = regional && tick < world.regionalStart;
    hide($('epochSync'), !synced);
    if (synced) write($('epochSync'), 'Shared climate until tick ' + num(world.regionalStart));
    if (regional) {
      hide(history, true);
      const local = world.regions.regionAt(view.x, view.y);
      write($('epochLocation'), 'Camera center · ' + local.name);
      map(world, view);
    } else showCounts(world);

    if (panel.dataset.source !== source) panel.dataset.source = source;
    write($('epochBaseLight'), percent(controls.light));
    write($('epochBaseFood'), percent(controls.food));
    write($('epochLight'), percent(controls.light * phase.light));
    write($('epochFood'), percent(controls.food * phase.food));

    const title = sun ? 'Sunlight' : 'Plankton supply';
    const off = controls[source] === 0;
    write($('epochTitle'), title + (off ? ' off' : waiting ? ' steady' : falling ? ' falling' : ' recovering'));
    const minimum = sample(trough)[source];
    write($('epochMinimum'), off ? '' : 'Low ' + percent(controls[source] * minimum));
    const forecast = $('epochForecast');
    if (forecast.hidden !== off) forecast.hidden = off;
    if (off) return;
    const next = waiting ? start : falling ? trough : end;
    write($('epochNext'), (waiting ? 'Decline at ' : falling ? 'Low at ' : 'Restored at ') + clock(next));
    write($('epochTick'), 'Tick ' + next.toLocaleString());

    const key = seed + '/' + (epochOrigin ?? 0) + '/' + source + '/' + minimum;
    if (lastCurve !== key) {
      $('epochCurve').setAttribute('d', curve(sample, phase));
      lastCurve = key;
    }
    const x = String(Math.round(224 * Math.max(0, tick - start) / (end - start)));
    const y = String(Math.round(height(phase[source])));
    if (dot.getAttribute('cx') !== x) dot.setAttribute('cx', x);
    if (dot.getAttribute('cy') !== y) dot.setAttribute('cy', y);
  }
  paint.reset = settlements.reset;
  return paint;
}
