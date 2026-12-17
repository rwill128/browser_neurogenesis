import { habitats, worldScales, DEFAULT_SCALE, dimensions } from './world.mjs';
import { openSession } from './session.mjs';
import { makeRenderer } from './renderer.mjs';
import { createCamera } from './camera.mjs';
import { installIcons, icon } from './icons.mjs';
import { overview, details, tune, clock } from './panels.mjs';

export function mountViewer(source) {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const scale = worldScales.includes(Number(params.get('size'))) ? Number(params.get('size')) : DEFAULT_SCALE;
  const size = dimensions(scale);
  const narrow = matchMedia('(max-width:930px)');
  let world,
    renderer,
    selected = null,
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
    notify('Simulation stopped. ' + error.message, 0);
  }
  function syncClock() {
    if (!session || !world) return;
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

  function setPage(name) {
    if (name === 'overview' && page === 'details' && following) camera.reset();
    if (name === 'overview') {
      following = false;
      selected = null;
      session?.inspect(null);
    }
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

  function select(b, follow = false) {
    selected = b;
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
    const { x, y } = camera.screenPos(selected.getAveragePosition()),
      box = selected.getBoundingBox();
    const r = Math.max(18, Math.max(box.width, box.height) * 0.71 * camera.view.z + 7);
    const ring = $('focus');
    ring.hidden = false;
    Object.assign(ring.style, { left: x + 'px', top: y + 'px', width: r * 2 + 'px', height: r * 2 + 'px' });
    ring.firstElementChild.textContent = 'Organism #' + selected.id;
  }

  // Delegate actions so live charts can refresh without per-row listeners.
  document.querySelector('aside').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !world) return;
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
      select(latest, true);
    }
  });

  function pause(value) {
    paused = value;
    syncClock();
    dirty = true;
    const label = paused ? 'Play' : 'Pause';
    $('play').setAttribute('aria-label', label);
    $('play').title = label + ' (space)';
    $('play').innerHTML = icon(paused ? 'play' : 'pause');
    document.body.classList.toggle('paused', paused);
  }
  $('play').onclick = () => pause(!paused);
  $('advance').onclick = () => {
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
  const modes = ['Natural', 'Light', 'Nutrients', 'Currents', 'Diet', 'Dye', 'Depth'];
  $('layers').innerHTML = modes
    .map((name, i) => '<button aria-pressed="' + (i === 0) + '">' + name + '</button>')
    .join('');
  $('viewMode').onclick = () => ($('layers').hidden = !$('layers').hidden);
  [...$('layers').children].forEach(
    (b, i) =>
      (b.onclick = () => {
        layer = i;
        $('layers').hidden = true;
        $('viewMode').querySelector('span').textContent = modes[i];
        for (const other of $('layers').children) other.setAttribute('aria-pressed', String(other === b));
        if (i)
          notify(
            [
              '',
              'Gold marks brighter water.',
              'Teal marks richer water.',
              'Blue marks faster flow.',
              'Dominant intake · green for light, gold for food, red for prey, gray for none.',
              'Secreted pigments absorb light between eyes and targets.',
              'Deep water is indigo. Teal marks the shallows.',
            ][i],
          );
      }),
  );
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#viewMode,#layers')) $('layers').hidden = true;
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
        d.width.toLocaleString() +
        ' × ' +
        d.height.toLocaleString() +
        ' · ' +
        d.founders.toLocaleString() +
        ' founders</option>'
      );
    })
    .join('');
  function newDialog(randomize) {
    if (!world) return;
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
  $('newForm').onsubmit = (e) => {
    e.preventDefault();
    const url = new URL(location.href);
    url.searchParams.delete('paused');
    url.searchParams.set('size', $('worldSize').value);
    url.searchParams.set('habitat', $('preset').value);
    url.searchParams.set('seed', $('seed').value);
    if ($('repeat').checked) url.searchParams.set('flow', 'cpu');
    else url.searchParams.delete('flow');
    location.assign(url.href);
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
      pause(!paused);
    }
    if (e.key === '.') $('advance').click();
    if (e.key === '0') camera.reset(true);
    if (e.key === 'Escape') {
      $('layers').hidden = true;
      select(null);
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
      if (!paused) pause(true);
      $('extinct').hidden = false;
    }
    showSelection();
    // Idle frames need no draw call unless the camera, fields or layer changed.
    const key = [
      world.version,
      camera.view.x,
      camera.view.y,
      camera.view.z,
      camera.view.w,
      camera.view.h,
      layer,
    ].join();
    if (dirty || frame.drawn !== key) {
      renderer.draw(world, camera.view, layer);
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
        (paused
          ? $('engine').dataset.state === 'pending'
            ? 'Pausing…'
            : 'Paused'
          : rate !== undefined
            ? rate.toFixed(1) + ' ticks/s'
            : 'Running');
      if (
        !document.body.classList.contains('hide-panel') &&
        (dirty || pendingPanel) &&
        !document.querySelector('aside :active, .scroll button:focus-visible')
      ) {
        pendingPanel = false;
        if (page === 'overview') overview(world, camera.view);
        if (page === 'details') details(world, selected, following);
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
    $('openWorld').disabled = false;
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
      meter.hidden = true;
    }
  }
  $('writeWorld').onclick = () =>
    fileJob('Saving', async (progress) => {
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
    const file = $('loadFile').files[0];
    $('loadFile').value = '';
    if (!file) return;
    fileJob('Loading', async (progress) => {
      await session.load(file, progress);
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
      notify('Restored tick ' + world.tick.toLocaleString() + ' · paused');
    });
  };

  async function boot() {
    const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : 1321;
    const habitat = Object.hasOwn(habitats, params.get('habitat')) ? params.get('habitat') : 'basin';
    $('seedLabel').textContent = 'Seed ' + seed;
    $('habitatName').textContent = habitats[habitat].name;
    renderer = makeRenderer($('water'));
    notify(
      'Growing ' +
        size.founders.toLocaleString() +
        ' organisms in ' +
        size.width.toLocaleString() +
        ' × ' +
        size.height.toLocaleString() +
        ' water…',
      0,
    );
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    session = openSession(
      source,
      (next, reset) => {
        world = next;
        pendingPanel = true;
        if (reset || paused) dirty = true;
        if (reset) frame.drawn = undefined;
      },
      reportError,
    );
    await session.start({ seed, habitat, scale, gpu: params.get('flow') !== 'cpu' });
    const visibility = () => session.display(!document.hidden);
    document.addEventListener('visibilitychange', visibility);
    visibility();
    tune(world);
    $('habitat').title = size.width + ' × ' + size.height + ' · Change habitat or world size';
    pause(params.get('paused') === '1');
    $('status').hidden = true;
    meterStart = performance.now();
    requestAnimationFrame(frame);
  }
  boot().catch((e) => {
    console.error(e);
    notify('Could not start the simulator. ' + e.message, 0);
  });
}
