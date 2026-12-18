import { sitePlot, selectSite } from './growthSites.mjs';
import { responsePlot } from './responseView.mjs';
import { pairTracker } from './pairTracker.mjs';
import { rangePanel } from './rangePanel.mjs';
import { CENSUS_LAYER, censusGrid } from './censusMap.mjs';
import { censusKey, refreshCensus } from './censusPanel.mjs';
import { recoveryPanel } from './recoveryPanel.mjs';
import { filters } from './activity.mjs';
import { habitats, worldScales, DEFAULT_SCALE, dimensions } from './world.mjs';
import { openSession } from './session.mjs';
import { openRemoteSession, watchToken } from './remote-session.mjs';
import { hingePlot } from './hingeTrace.mjs';
import { makeRenderer } from './renderer.mjs';
import { createCamera } from './camera.mjs';
import { installIcons, icon } from './icons.mjs';
import { overview, details, tune, clock } from './panels.mjs';

export function mountViewer(source) {
  const $ = (id) => document.getElementById(id);
  const plotResponse = responsePlot($('responseTrace'));
  const plotSite = sitePlot($('siteTrace'));
  const plotHinge = hingePlot($('hingeTrace'));
  const pair = pairTracker((body) => select(body, true));
  const ranges = rangePanel((id) => {
    const body = world?.living.get(id);
    if (body) select(body, true);
    else notify('This organism has died.');
  }, (a, b) => {
    if (!world.living.has(a) || !world.living.has(b)) return notify('One of the neighbors has died.');
    pair.start(a, b);
    if (narrow.matches) togglePanel(false);
    dirty = true;
  });
  const params = new URLSearchParams(location.search);
  const token = watchToken(location);
  const scale = worldScales.includes(Number(params.get('size'))) ? Number(params.get('size')) : DEFAULT_SCALE;
  const size = dimensions(scale);
  const narrow = matchMedia('(max-width:930px)');
  let world,
    renderer,
    selected = null,
    pinnedPart = null,
    following = false,
    speed = 1,
    paused = false;
  let tool = 'inspect',
    page = 'overview',
    layer = 0,
    statusTimer,
    lastPaint = 0;
  let meterTick = 0,
    rate,
    meterStart = 0,
    dirty = true,
    pendingPanel = false;
  let session,
    clockVersion = 0,
    lastRequest,
    syncing;
  function reportError(error) {
    console.error(error);
    if (token) notify('Runner request failed. ' + error.message, 5000);
    else notify('Simulation stopped. ' + error.message, 0);
  }
  function syncClock() {
    if (token || !session || !world) return;
    const playing = !paused && !document.querySelector('dialog[open]');
    const request = playing ? speed : 0;
    if (lastRequest === request) return syncing;
    lastRequest = request;
    meterStart = performance.now();
    meterTick = world.tick;
    rate = undefined;
    const version = ++clockVersion;
    $('engine').dataset.state = 'pending';
    return (syncing = session
      .clock(playing, speed)
      .then(() => {
        if (clockVersion !== version) return;
        $('engine').dataset.state = playing ? 'running' : 'paused';
        dirty = true;
      })
      .catch(reportError));
  }
  const camera = createCamera(
    $('water'),
    {
      world: () => world,
      tool: () => tool,
      select,
      unfollow: () => {
        pair.stop();
        following = false;
      },
    },
    size,
  );
  installIcons();

  // UI ownership stays outside the stepper. A paused world still supports
  // inspection, zoom and painting without advancing its clock.
  function notify(message, timeout = 2300) {
    clearTimeout(statusTimer);
    $('status').textContent = message;
    $('status').hidden = false;
    if (timeout) statusTimer = setTimeout(() => ($('status').hidden = true), timeout);
  }
  function togglePanel(open) {
    document.body.classList.toggle('hide-panel', !open);
    $('panel').setAttribute('aria-pressed', String(open));
    dirty = true;
  }
  togglePanel(!narrow.matches);
  narrow.onchange = () => togglePanel(!narrow.matches);
  $('panel').onclick = () => togglePanel(document.body.classList.contains('hide-panel'));

  // Keep just the route through the inspector. A new world or a fresh
  // selection clears it. Never hold on to a dead body or its neural state.
  const trail = [];
  function setPage(name) {
    pair.stop();
    if (name === 'overview' && page === 'details' && following) camera.reset();
    if (name === 'overview') {
      trail.length = 0;
      following = false;
      selected = null;
      pinnedPart = null;
      session?.inspect(null);
    }
    // Never expose the previous animal's controls while its replacement
    // is waiting for a worker packet or the next panel refresh.
    if (name === 'details' && world) details(world, selected, following, pinnedPart, trail.at(-1), ranges.first);
    page = name;
    for (const target of ['details', 'overview', 'tune']) $(target).hidden = target !== page;
    document
      .querySelectorAll('[data-page]')
      .forEach((btn) => btn.classList.toggle('active', btn.dataset.page === page));
    document.querySelector('.scroll').scrollTop = 0;
    $('environment').querySelector('span').textContent =
      name === 'tune' ? 'Back to ecosystem' : 'Environment';
    dirty = true;
  }
  document.querySelectorAll('[data-page]').forEach((b) => (b.onclick = () => setPage(b.dataset.page)));
  $('environment').onclick = () => setPage(page === 'tune' ? 'overview' : 'tune');

  function select(b, follow = false, navigating = false) {
    if (!navigating) trail.length = 0;
    selected = b;
    pinnedPart = null;
    following = !!b && follow;
    if (b) {
      session.inspect(b.id);
      if (follow) camera.focus(b, true);
      setPage('details');
      togglePanel(true);
    } else {
      setPage('overview');
      if (narrow.matches) togglePanel(false);
    }
  }
  function showSelection() {
    if (!selected || !world.living.has(selected.id)) {
      $('focus').hidden = true;
      following = false;
      return;
    }
    if (following) camera.focus(selected);
    const box = selected.getBoundingBox();
    const { x, y } = camera.screenPos({ x: box.minX + box.width / 2, y: box.minY + box.height / 2 });
    const span = Math.max(box.width, box.height) * camera.view.z;
    if (pinnedPart && world.selectedId === selected.id &&
        !world.development?.muscles?.some(m => m.key === pinnedPart) &&
        !world.development?.memory?.some(c => c.key === pinnedPart) &&
        world.development?.bend?.key !== pinnedPart &&
        !world.development?.joints?.some(j => j.key === pinnedPart) &&
        !world.development?.responses?.rows.some(m => m.key === pinnedPart) &&
        !selectSite(world.development?.sites, pinnedPart) &&
        !world.development?.motors?.some(c => c.key === pinnedPart)) pinnedPart = null;
    const close = (span >= 54 || pinnedPart) && camera.view.z >= 1 &&
      x >= 0 && y >= 0 && x <= camera.view.w && y <= camera.view.h;
    const r = close ? box.height * camera.view.z / 2 + 10 : Math.max(18, span * 0.71 + 7);
    const ring = $('focus');
    ring.hidden = false;
    ring.classList.toggle('contour', close);
    Object.assign(ring.style, { left: x + 'px', top: y + 'px', width: r * 2 + 'px', height: r * 2 + 'px' });
    ring.firstElementChild.textContent = 'Organism #' + selected.id;
    return close ? selected : null;
  }

  for (const [value, label] of filters) $('findTrait').add(new Option(label, value));
  $('findTrait').onchange = $('nearby').onchange = () => {
    delete $('specimen').dataset.body;
    if (world) overview(world, camera.view);
  };
  $('another').onclick = () => {
    if (world) overview(world, camera.view, true);
  };

  // Delegate actions so live charts can refresh without per-row listeners.
  document.querySelector('aside').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !world) return;
    if (b.dataset.form != null || b.classList.contains('clearForm')) {
      const form = b.dataset.form == null ? null : Number(b.dataset.form);
      if (form !== null && (!selected || !world.living.has(selected.id) || selected.formId !== form))
        return notify('This observation has changed. Choose a living member.');
      if (ranges.choose(world, form)) {
        setPage('overview');
        $('ranges').scrollIntoView({ block: 'start' });
        notify('Comparing living members of both forms.');
      } else {
        details(world, selected, following, pinnedPart, trail.at(-1), ranges.first);
        notify(ranges.first === null ? 'Comparison cancelled.' :
          'Form #' + form + ' selected. Inspect another form and choose Compare under Inheritance.', 4800);
      }
      return;
    }
    const part = b.dataset.muscle ?? b.dataset.neuron ?? b.dataset.motor ?? b.dataset.hinge ?? b.dataset.response ?? b.dataset.site;
    if (part && selected && world.living.has(selected.id)) {
      const parentSite = b.dataset.site?.includes('/') ? part.split('/')[0] : null;
      pinnedPart = pinnedPart === part ? parentSite : part;
      // Endpoint identities survive the loss of cells elsewhere in the body.
      if (pinnedPart) {
        following = true;
        camera.focus(selected, 'part');
        if (narrow.matches) togglePanel(false);
      }
      for (const row of $('details').querySelectorAll('[data-muscle], [data-neuron], [data-motor], [data-hinge], [data-response], [data-site]'))
        row.setAttribute('aria-pressed', (row.dataset.muscle ?? row.dataset.neuron ?? row.dataset.motor ?? row.dataset.hinge ?? row.dataset.response ?? row.dataset.site) === pinnedPart);
      dirty = true;
    }
    if (b.id === 'follow') {
      following = !following;
      if (following) camera.focus(selected, true);
      if (following && narrow.matches) togglePanel(false);
      dirty = true;
    }
    if (b.dataset.region != null) {
      const r = world.regions.areas[Number(b.dataset.region)];
      following = false;
      camera.visit(r.x, r.y);
      if (narrow.matches) togglePanel(false);
    }
    if (b.dataset.returnTo != null) {
      const id = Number(b.dataset.returnTo);
      const i = trail.lastIndexOf(id);
      if (i < 0) return;
      trail.length = i;
      const previous = world.living.get(id);
      if (!previous) {
        dirty = true;
        return notify('This organism has died.');
      }
      return select(previous, true, true);
    }
    if (b.id === 'pick') select(world.population.at(-1), true);
    if (b.dataset.body !== undefined || b.dataset.root !== undefined) {
      const target = world.living.get(Number(b.dataset.body));
      const latest =
        target ||
        world.population.findLast(
          (c) => c.parentBodyId === Number(b.dataset.body) || c.pollenParentId === Number(b.dataset.body),
        );
      if (!latest) return notify('This organism has died.');
      if (!target && b.dataset.body !== undefined) notify('This organism died. Showing a living offspring.');
      const navigating = selected && $('details').contains(b);
      if (navigating && latest.id !== selected.id) {
        if (trail.length === 64) trail.shift();
        trail.push(selected.id);
      }
      select(latest, true, navigating);
    }
  });

  function showClock(value) {
    paused = value;
    dirty = true;
    const label = paused ? 'Play' : 'Pause';
    $('play').setAttribute('aria-label', label);
    $('play').title = label + ' (space)';
    $('play').innerHTML = icon(paused ? 'play' : 'pause');
    document.body.classList.toggle('paused', paused);
  }
  function pause(value) {
    showClock(value);
    syncClock();
  }
  let connected = false,
    clockBusy = false;
  function linkStatus(online) {
    $('play').disabled = $('advance').disabled = !online || clockBusy;
    $('archive').disabled = !online;
    if (connected === online) return;
    connected = online;
    $('runner').textContent = online ? 'Linked' : 'Offline';
    $('runner').classList.toggle('offline', !online);
    if (!online) notify('Connection lost. Showing the last snapshot while reconnecting.', 0);
    else if (world) $('status').hidden = true;
    dirty = true;
  }
  function runnerClock(value, pending = false) {
    const state = pending ? 'pending' : value ? 'paused' : 'running';
    if (value === paused && $('engine').dataset.state === state) return;
    meterStart = performance.now();
    meterTick = world.tick;
    rate = undefined;
    $('engine').dataset.state = state;
    showClock(value);
  }
  async function runnerAction(action) {
    clockBusy = true;
    linkStatus(connected);
    try {
      await action();
    } catch (e) {
      reportError(e);
    } finally {
      clockBusy = false;
      linkStatus(connected);
    }
  }
  $('play').onclick = () => (token ? runnerAction(() => session.clock(paused)) : pause(!paused));
  $('advance').onclick = () => {
    if (token) return runnerAction(() => session.step());
    pause(true);
    if (world && viable()) session.step();
  };
  for (const b of $('speed').children)
    b.onclick = () => {
      speed = parseInt(b.textContent, 10);
      syncClock();
      for (const other of $('speed').children) other.setAttribute('aria-pressed', String(other === b));
    };
  const hints = {
    inspect: 'Select a body to inspect it. Drag to pan.',
    stir: 'Drag to create a current.',
    feed: 'Paint golden food particles into the water.',
    shade: 'Paint a patch of shade. Light returns gradually.',
  };
  for (const b of $('tools').children)
    b.onclick = () => {
      tool = b.dataset.tool;
      $('brush').hidden = true;
      for (const other of $('tools').children) other.setAttribute('aria-pressed', String(other === b));
      notify(hints[tool]);
    };
  $('chartMode').onclick = () => {
    const energy = !$('chart').hasAttribute('hidden');
    $('chart').toggleAttribute('hidden', energy);
    $('dietChart').toggleAttribute('hidden', !energy);
    $('sources').hidden = !energy;
    $('countrow').hidden = energy;
    $('chartMode').querySelector('span').textContent = energy ? 'Energy intake' : 'Population';
    dirty = true;
  };
  const drawGrid = censusGrid($('censusGrid'));
  const modes = ['Natural', 'Light', 'Nutrients', 'Currents', 'Diet', 'Dye', 'Depth', 'Ancestry'];
  $('layers').innerHTML = modes
    .map((name, i) => '<button aria-pressed="' + (i === 0) + '">' + name + '</button>')
    .join('');
  // Keys use the same endpoints as the field shader. Diet aggregates each
  // organism's lifetime, independently of the rolling population chart.
  const ramp = (low, high, start, end) =>
    `<span>${low}</span><i style="background:linear-gradient(to right,${start},${end})"></i><span>${high}</span>`;
  const keys = [
    '',
    ramp('Dim', 'Bright', '#08091c', '#805c1a'),
    ramp('Scarce', 'Rich', '#080414', '#05594a'),
    ramp('Still', 'Fast', '#050813', '#2e78c9'),
    `<div class="dietKey"><strong>Top lifetime source</strong>
      <span style="--dot:#bde978">Light</span><span style="--dot:#ffd376">Food</span>
      <span style="--dot:#ff8d78">Prey</span><span style="--dot:#9ba9bf">None yet</span></div>`,
    'Dye clouds obscure vision',
    ramp('Shallow', 'Deep', '#084545', '#07071c'),
  ];
  function showLayers(open) {
    $('layers').hidden = !open;
    $('viewMode').setAttribute('aria-expanded', String(open));
    $('layerKey').hidden = open || layer === 0;
  }
  $('viewMode').onclick = () => showLayers($('layers').hidden);
  let pendingCensus = false,
    currentPin;
  function showLayer(i, fromPanel = false) {
    const ancestry = i === CENSUS_LAYER;
    if (ancestry && !session?.supportsAncestry) return;
    const fit = ancestry && (layer !== i || fromPanel);
    layer = i;
    $('layerKey').innerHTML = ancestry ? censusKey(world.ancestryTick) : keys[i];
    $('viewMode').querySelector('span').textContent = modes[i];
    $('censusPanel').hidden = !ancestry;
    $('regionalMap').hidden = ancestry || !session?.supportsAncestry;
    for (const [j, button] of [...$('layers').children].entries())
      button.setAttribute('aria-pressed', String(i === j));
    showLayers(false);
    if (fit) {
      setPage('overview');
      camera.reset(true);
      if (narrow.matches && fromPanel) togglePanel(false);
    }
    $('viewMode').focus({ preventScroll: true });
    dirty = true;
  }
  [...$('layers').children].forEach((button, i) => (button.onclick = () => showLayer(i)));
  $('layers').children[CENSUS_LAYER].hidden = true;
  $('regionalMap').onclick = () => showLayer(CENSUS_LAYER, true);
  $('details').addEventListener('click', (e) => {
    if (e.target.closest('[data-show-census]')) showLayer(CENSUS_LAYER, true);
  });
  function showCensusState(reset) {
    const available = session.supportsAncestry;
    const tick = world.ancestryTick;
    $('layers').children[CENSUS_LAYER].hidden = !available;
    if (reset || tick !== currentPin) {
      currentPin = tick;
      delete $('traceExample').dataset.body;
      if (layer === CENSUS_LAYER) showLayer(available ? CENSUS_LAYER : 0);
      $('regionalMap').textContent =
        tick == null ? 'Compare ancestry' : 'Ancestry since tick ' + tick.toLocaleString();
      dirty = true;
    }
    $('regionalMap').hidden = !available || layer === CENSUS_LAYER;
  }
  async function changeCensus(clear = false) {
    if (pendingCensus || !world || !session.supportsAncestry) return;
    pendingCensus = true;
    const controls = document.querySelectorAll('[data-pin-census],#moveCensus,#clearCensus');
    for (const b of controls) b.disabled = true;
    try {
      const tick = await (clear ? session.clearAncestry() : session.pinAncestry());
      notify(clear ? 'Census cleared' : 'Census pinned at tick ' + tick.toLocaleString());
    } catch (error) {
      notify(error.message, 5000);
    } finally {
      pendingCensus = false;
      for (const b of controls) b.disabled = false;
      dirty = true;
    }
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-pin-census]') && world?.ancestryTick == null) changeCensus();
  });
  function editCensus(clear) {
    if (pendingCensus || world?.ancestryTick == null) return;
    const original = world.ancestryTick;
    const label = clear ? 'Clear census' : 'Pin a new census';
    const dialog = $('editCensus');
    $('editCensusTitle').textContent = label + '?';
    $('editCensusText').textContent =
      'This will ' +
      (clear ? 'remove' : 'replace') +
      ' the comparison from tick ' +
      original.toLocaleString() +
      (token ? ' for everyone watching this run.' : '.') +
      ' Earlier saves will keep their data.';
    $('confirmCensus').textContent = label;
    $('confirmCensus').onclick = () => {
      dialog.close();
      if (world.ancestryTick !== original) return notify('The census has already changed.');
      changeCensus(clear);
    };
    dialog.showModal();
    syncClock();
  }
  $('nextTrace').onclick = () => refreshCensus(world, camera.view, true);
  $('moveCensus').onclick = () => editCensus(false);
  $('clearCensus').onclick = () => editCensus(true);
  document.addEventListener('pointerdown', (e) => {
    if (!$('layers').hidden && !e.target.closest('#viewMode,#layers')) showLayers(false);
  });
  const descriptions = {
    basin: 'Balanced sunlight and floating food, with gentle currents.',
    twilight: 'Dim water favors organisms that can forage for food.',
    rapids: 'Strong currents carry organisms away from their feeding grounds.',
  };
  $('worldSize').innerHTML = worldScales
    .map((n) => {
      const d = dimensions(n);
      return (
        '<option value="' +
        n +
        '">' +
        n + '×  ·  ' +
        d.width.toLocaleString() +
        ' × ' +
        d.height.toLocaleString() +
        ' · ' +
        d.founders.toLocaleString() +
        ' organisms</option>'
      );
    })
    .join('');
  function newDialog(randomize) {
    if (token || !world) return;
    $('seed').value = world.seed;
    $('worldSize').value = world.scale;
    $('preset').value = world.habitat;
    $('repeat').checked = world.fluid.backend === 'CPU';
    $('preset').onchange();
    if (randomize) $('shuffle').click();
    $('newWorld').showModal();
    syncClock();
  }
  $('preset').onchange = () => ($('presetText').textContent = descriptions[$('preset').value]);
  $('shuffle').onclick = () => ($('seed').value = crypto.getRandomValues(new Uint32Array(1))[0]);
  $('habitat').onclick = $('restart').onclick = () => newDialog(false);
  $('reseed').onclick = () => newDialog(true);
  $('newForm').onsubmit = async (e) => {
    e.preventDefault();
    const url = new URL(location.href);
    url.searchParams.delete('paused');
    url.searchParams.set('size', $('worldSize').value);
    url.searchParams.set('habitat', $('preset').value);
    url.searchParams.set('seed', $('seed').value);
    if ($('repeat').checked) url.searchParams.set('flow', 'cpu');
    else url.searchParams.delete('flow');
    const dialog = $('newWorld');
    if (dialog.dataset.busy) return;
    dialog.dataset.busy = 'true';
    $('newWorld').querySelector('button[type="submit"]').disabled = true;
    try {
      await recovery.beforeReplace();
      location.assign(url.href);
    } catch (error) {
      if (error.name !== 'AbortError') notify(error.message);
    } finally {
      delete dialog.dataset.busy;
      $('newWorld').querySelector('button[type="submit"]').disabled = false;
    }
  };
  $('key').innerHTML = [
    ['#90a9b4', 'Stone · a surface for grasping organs'],
    ['#ffa0d9', 'Pink grain · drifting pollen'],
    ['#99ffbc', 'Green capsule · dormant seed'],
    ['#bde978', 'Green rosette · absorbs sunlight'],
    ['#ffd376', 'Gold ring · eats drifting food'],
    ['#ff8d78', 'Red fang · drains energy on contact'],
    ['#e0ffff', 'Dark pupil · senses food or other bodies'],
    ['#a18bff', 'Purple core · controls a neural network'],
    ['#62e3f1', 'Waving thread · pushes on the water'],
  ]
    .map(([c, name]) => '<div class="swatch" style="--tone:' + c + '"><i></i>' + name + '</div>')
    .join('');
  $('guide').onclick = () => {
    $('system').textContent = world
      ? 'Flow · ' +
        world.fluid.backend +
        '   /   Display · ' +
        renderer.backend +
        '   /   60 ticks per simulated second'
      : 'Starting…';
    $('help').showModal();
    syncClock();
  };
  document.querySelectorAll('dialog').forEach((d) => {
    d.onclose = syncClock;
    d.oncancel = (e) => {
      if (d.dataset.busy) e.preventDefault();
    };
    d.querySelector('.close').onclick = () => {
      if (!d.dataset.busy) d.close();
    };
    d.onclick = (e) => {
      if (e.target !== d || d.dataset.busy) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    };
  });
  window.addEventListener('keydown', (e) => {
    if (
      document.querySelector('dialog[open]') ||
      e.target.matches('input,select,textarea') ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey
    )
      return;
    if (e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) $('play').click();
    }
    if (e.key === '.') $('advance').click();
    if (e.key === '0') camera.reset(true);
    if (e.key === 'Escape') {
      if (!$('layers').hidden) {
        showLayers(false);
        $('viewMode').focus({ preventScroll: true });
      } else select(null);
    }
    if (/^[1-4]$/.test(e.key)) $('tools').children[Number(e.key) - 1].click();
  });

  // The viewer only draws complete snapshots. Camera gestures never wait
  // for a physics step, a fluid readback or the simulation clock.
  function viable() {
    return world.population.length || world.dispersal.motes.some((m) => m.kind === 'seed');
  }
  function frame(timestamp) {
    if (!viable()) {
      if (!token && !paused) pause(true);
      $('extinct').hidden = false;
    }
    if (pair.active && !pair.update(world, camera)) notify('Tracking ended when one of the neighbors died.');
    const focus = showSelection();
    // Idle frames need no draw call unless the camera, fields or layer changed.
    const key = [
      world.version,
      focus?.id,
      pinnedPart,
      camera.view.x,
      camera.view.y,
      camera.view.z,
      camera.view.w,
      camera.view.h,
      layer,
    ].join();
    if (dirty || frame.drawn !== key) {
      renderer.draw(world, camera.view, layer, focus, pinnedPart);
      plotHinge(world, focus, pinnedPart);
      plotSite(world, focus, pinnedPart);
      plotResponse(world, focus, pinnedPart);
      drawGrid(world, camera.view, layer === CENSUS_LAYER);
      frame.drawn = key;
    }
    if (timestamp - meterStart >= 1200) {
      rate = ((world.tick - meterTick) * 1000) / (timestamp - meterStart);
      meterStart = timestamp;
      meterTick = world.tick;
    }
    if (dirty || timestamp - lastPaint > 260) {
      $('clock').textContent = clock(world.tick);
      $('clock').dataset.tick = world.tick;
      $('clock').title = 'Tick ' + world.tick.toLocaleString() + ' · 60 ticks per simulated second';
      $('regionHere').textContent = world.regions.regionAt(camera.view.x, camera.view.y).name;
      $('engine').textContent =
        world.fluid.backend +
        ' · ' +
        (token && !connected
          ? 'Disconnected'
          : paused
            ? $('engine').dataset.state === 'pending'
              ? 'Pausing…'
              : 'Paused'
            : rate !== undefined
              ? rate.toFixed(1) + ' ticks/s'
              : 'Running');
      if (
        !document.body.classList.contains('hide-panel') &&
        (dirty || pendingPanel) &&
        !document.querySelector('aside :active, .scroll button:focus-visible:not(#censusPanel button, #ranges button)')
      ) {
        pendingPanel = false;
        if (page === 'overview') {
          overview(world, camera.view);
          ranges.refresh(world);
          if (layer === CENSUS_LAYER) refreshCensus(world, camera.view);
        }
        if (page === 'details') {
          while (trail.length && !world.living.has(trail.at(-1))) trail.pop();
          details(world, selected, following, pinnedPart, trail.at(-1), ranges.first);
        }
      }
      lastPaint = timestamp;
      dirty = false;
    }
    requestAnimationFrame(frame);
  }

  function fileSummary() {
    $('fileSummary').textContent =
      habitats[world.habitat].name +
      ' · ' +
      world.width +
      ' × ' +
      world.height +
      ' · ' +
      world.population.length.toLocaleString() +
      ' living · tick ' +
      world.tick.toLocaleString() +
      ' · ' +
      world.fluid.backend;
  }
  $('archive').onclick = async () => {
    if (!world) return;
    fileSummary();
    $('fileStatus').textContent = '';
    $('writeWorld').disabled = true;
    $('openWorld').disabled = true;
    $('files').showModal();
    await syncClock();
    fileSummary();
    $('writeWorld').disabled = false;
    $('openWorld').disabled = !!token;
    recovery?.refresh();
  };
  async function fileJob(label, action) {
    const d = $('files'),
      status = $('fileStatus'),
      meter = $('fileProgress');
    if (d.dataset.busy) return;
    d.dataset.busy = 'true';
    const controls = [...d.querySelectorAll('button')];
    for (const b of controls) b.disabled = true;
    status.textContent = label + '…';
    meter.value = 0;
    if (token) meter.removeAttribute('value');
    meter.hidden = false;
    try {
      await action((v) => {
        meter.value = v;
        status.textContent = label + ' · ' + Math.round(v * 100) + '%';
      });
    } catch (e) {
      status.textContent = e.name === 'AbortError' ? 'Cancelled.' : e.message;
    } finally {
      delete d.dataset.busy;
      for (const b of controls) b.disabled = false;
      if (token) $('openWorld').disabled = true;
      meter.hidden = true;
    }
  }
  $('writeWorld').onclick = () =>
    fileJob('Saving', async (progress) => {
      if (token) {
        const { tick, file } = await session.save();
        $('fileStatus').textContent = 'Saved tick ' + tick.toLocaleString() + ' as ' + file;
        return;
      }
      const name = 'neurogenesis-' + world.seed + '-tick-' + world.tick + '.ngz';
      if (window.showSaveFilePicker) {
        const handle = await window.showSaveFilePicker({
          suggestedName: name,
          types: [{ description: 'Neurogenesis checkpoint', accept: { 'application/gzip': ['.ngz'] } }],
        });
        await session.save(progress, await handle.createWritable());
        $('fileStatus').textContent = 'Saved ' + handle.name;
      } else {
        const file = await session.save(progress);
        const a = document.createElement('a');
        a.download = name;
        a.href = URL.createObjectURL(file);
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        $('fileStatus').textContent = 'Download started for ' + name;
      }
    });
  $('openWorld').onclick = () => $('loadFile').click();
  $('loadFile').onchange = () => {
    if (token) return;
    const file = $('loadFile').files[0];
    $('loadFile').value = '';
    if (!file) return;
    fileJob('Loading', async (progress) => {
      await recovery.beforeReplace();
      await session.load(file, progress);
      recovery.reset();
      restored();
    });
  };

  function restored(prefix = 'Restored ') {
    selected = null;
    following = false;
    camera.setWorld(world);
    $('seedLabel').textContent = 'Seed ' + world.seed;
    $('habitatName').textContent = habitats[world.habitat].name;
    $('habitat').title = world.width + ' × ' + world.height + ' · Change habitat or world size';
    $('extinct').hidden = true;
    setPage('overview');
    tune(world);
    pause(true);
    $('files').close();
    notify(prefix + 'tick ' + world.tick.toLocaleString() + ' · paused', 4500);
  }

  const recovery = token ? null : recoveryPanel({ session: () => session, fileJob, restored, notify });

  function receiveFrame(next, reset) {
    world = next;
    showCensusState(reset);
    pendingPanel = true;
    if (reset || paused) dirty = true;
    if (reset) {
      frame.drawn = undefined;
      pair.stop();
      ranges.reset();
      delete $('specimen').dataset.body;
    }
    if (token && !reset) {
      // Another viewer can change the environment. Keep the active slider
      // under the user's pointer and update the other values in place.
      for (const input of $('settings').querySelectorAll('input[data-setting]')) {
        const key = input.dataset.setting;
        if (input.matches(':active') || +input.value === world.controls[key]) continue;
        input.value = world.controls[key];
        $(key + 'Value').textContent = input.value + '%';
      }
    }
  }
  function prepareLink() {
    document.body.classList.add('linked');
    for (const id of ['speed', 'restart', 'reseed', 'openWorld', 'research']) if ($(id)) $(id).hidden = true;
    $('habitat').disabled = true;
    $('runner').hidden = false;
    $('runner').title = 'Linked to a local runner. Closing this tab leaves its clock unchanged.';
    $('archive').querySelector('span').textContent = 'Save';
    $('archive').title = 'Save a checkpoint in the local run folder';
    $('archive').setAttribute('aria-label', $('archive').title);
    $('writeWorld').textContent = 'Save in run folder';
    $('fileHelp').textContent =
      'The local runner writes a checkpoint to its run folder. Opening this window leaves the simulation clock unchanged.';
    $('habitatName').textContent = 'Local runner';
    $('habitat').title = '';
    linkStatus(false);
  }

  async function boot() {
    const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : 1321;
    const habitat = Object.hasOwn(habitats, params.get('habitat')) ? params.get('habitat') : 'basin';
    $('seedLabel').textContent = 'Seed ' + seed;
    $('habitatName').textContent = habitats[habitat].name;
    if (token) prepareLink();
    renderer = makeRenderer($('water'));
    notify(
      token
        ? 'Connecting to the local runner…'
        : 'Growing ' +
            size.founders.toLocaleString() +
            ' organisms in ' +
            size.width.toLocaleString() +
            ' × ' +
            size.height.toLocaleString() +
            ' water…',
      0,
    );
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    session = token
      ? openRemoteSession(token, receiveFrame, runnerClock, linkStatus, reportError)
      : openSession(source, receiveFrame, reportError, recovery.event);
    const visibility = () => session.display(!document.hidden);
    document.addEventListener('visibilitychange', visibility);
    if (token) {
      await session.start();
      camera.setWorld(world);
      $('seedLabel').textContent = 'Seed ' + world.seed;
      $('habitatName').textContent = habitats[world.habitat].name;
      $('habitat').title = world.width + ' × ' + world.height + ' · Local runner';
    } else {
      await session.start({ seed, habitat, scale, gpu: params.get('flow') !== 'cpu' });
      $('habitat').title = size.width + ' × ' + size.height + ' · Change habitat or world size';
      pause(params.get('paused') === '1');
    }
    visibility();
    tune(world);
    $('status').hidden = true;
    meterStart = performance.now();
    requestAnimationFrame(frame);
  }
  boot().catch((e) => {
    console.error(e);
    if (token) {
      $('runner').textContent = 'Offline';
      $('runner').classList.add('offline');
      notify('Could not connect to the local runner. ' + e.message, 0);
    } else notify('Could not start the simulator. ' + e.message, 0);
  });
}
