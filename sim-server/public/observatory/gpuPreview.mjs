import { browserLaunch, writeBrowserLaunch } from './browserLaunch.mjs';
import { bindWorldSetup } from './worldSetup.mjs';
import { createCamera } from './camera.mjs';
import { createGpuWorld, readScene } from './gpuWorld.mjs';
import { archiveLayout } from './gpuArchive.mjs';
import { createResidentBasin, WATER_SCALE } from './gpuSpacing.mjs';
import { showCellMix } from './gpuCellMix.mjs';
import { GUT_STORAGE } from './gpuDigestion.mjs';
import { anatomyFinder } from './gpuAnatomy.mjs';
import { seedFinder } from './gpuSeedView.mjs';
import { icon, installIcons } from './icons.mjs';
import { browserScales, dimensions, DEFAULT_HABITAT, DEFAULT_SCALE, habitats } from './world.mjs';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = params.has('seed') ? Number(params.get('seed')) >>> 0 : 1321;
const habitat = Object.hasOwn(habitats, params.get('habitat')) ? params.get('habitat') : DEFAULT_HABITAT;
const size = Number(params.get('size'));
const scale = browserScales(habitat).includes(size) ? size : DEFAULT_SCALE;
const { bodyScale: initialBodyScale=1, planKinds } = browserLaunch(params);
const canvas = $('water');
const status = $('status');
const play = $('play');
const panel = $('gpuCensus');
const dialog = $('newWorld');
const fileHelp = $('gpuFileHint').textContent;

function showCensus(census) {
  const { population, births, deaths, maxGeneration, cells, links, mutations,
    grown, regrown, peakPopulation, capacityBlocked } = census;
  $('gpuPopulation').textContent = population.toLocaleString();
  const fields = [
    ['Births',births], ['Deaths',deaths], ['Max gen',maxGeneration],
    ['Live cells',cells], ['Links',links], ['Peak count',peakPopulation],
    ['New cells',grown], ['Regrown',regrown], ['Mutations',mutations],
  ];
  panel.querySelector('dl').replaceChildren(...fields.map(([label,value]) => {
    const row = document.createElement('div');
    const term = document.createElement('dt');
    term.textContent = label;
    if (label==='New cells') row.title = 'At close zoom, white rings mark cells grown after birth.';
    if (label==='Births') row.title = 'Direct births and sprouted seeds. Dormant seeds are counted separately.';
    if (label==='Mutations') row.title = 'Includes mutations in dormant seeds.';
    const amount = document.createElement('dd');
    amount.textContent = value.toLocaleString();
    row.append(term,amount);
    return row;
  }));
  showCellMix($('gpuCellMix'),census);
  const rows = [
    ['Organisms',census.reservedBodies,census.bodyCapacity],
    ['Cells',census.reservedCells,census.cellCapacity],
    ['Links',census.reservedLinks,census.edgeCapacity],
  ];
  const table = $('gpuStorage').querySelector('tbody');
  table.replaceChildren();
  for (const values of rows) {
    const row = table.insertRow();
    for (const value of values) row.insertCell().textContent = value.toLocaleString();
  }
  const warnings = [];
  if (sim.growthError) warnings.push('Paused. GPU storage could not expand. Save this world before restarting. '+sim.growthError.message);
  if (capacityBlocked) warnings.push('Birth attempts blocked by GPU capacity · '+capacityBlocked.toLocaleString());
  $('gpuLimits').hidden = !warnings.length;
  $('gpuLimits').textContent = warnings.join(' ');
  panel.hidden = false;
}

function prepare() {
  installIcons();
  document.title = 'GPU preview · Neurogenesis';
  document.body.classList.add('hide-panel','gpu-preview');
  $('gpuCellMix').open = window.innerWidth>710;
  for (const id of ['tools','viewMode','renderOff','archive','panel','readout']) $(id).hidden = true;
  document.querySelector('aside').hidden = true;
  canvas.setAttribute('aria-label','GPU preview. Drag to pan and scroll or pinch to zoom.');
  $('habitat').disabled = true;
  $('habitat').title = 'Choose habitat, creature size and starting body plans';
  $('habitat').setAttribute('aria-haspopup','dialog');
  $('habitatName').textContent = habitats[habitat].name;
  $('controllerLabel').hidden = false;
  $('controllerLabel').textContent = 'GPU preview';
  $('worldScale').textContent = scale+'×';
  $('bodyScaleLabel').hidden = initialBodyScale !== .5;
  const exit = $('guide');
  exit.innerHTML = icon('close')+'<span>Exit preview</span>';
  exit.title = 'Start this seed in the full simulator';
  exit.setAttribute('aria-label',exit.title);
  exit.onclick = () => {
    const url = new URL(location.href);
    for (const key of ['gpu','speed','bench','paused','spacing']) url.searchParams.delete(key);
    location.assign(url.href);
  };
  $('restart').title = 'Restart GPU preview';
  $('restart').onclick = () => location.reload();
  $('seedLabel').textContent = 'Seed '+seed;
  for (const el of document.querySelectorAll('.transport button')) el.disabled = el.id !== 'restart';
  status.textContent = 'Preparing GPU preview…';
}

let sim, world, frame, stopped = false;
function stop(error) {
  if (stopped) return;
  stopped = true;
  cancelAnimationFrame(frame);
  sim?.destroy();
  world?.dispose();
  if (error) {
    console.error(error);
    dialog.close();
    $('habitat').disabled = true;
    $('gpuPlans').hidden = true;
    status.hidden = false;
    panel.hidden = $('watchNav').hidden = $('focus').hidden = true;
    status.textContent = 'GPU preview stopped. '+error.message;
    $('engine').textContent = '';
    $('guide').disabled = false;
    for (const el of document.querySelectorAll('.transport button')) el.disabled = el.id !== 'restart';
  }
}

function basin(wide,bodyScale=initialBodyScale) {
  return createResidentBasin({ habitat, scale, seed, planKinds, bodyScale, wide, controller:'genetic',
    gpu:{api:navigator.gpu,globals:globalThis,resident:true},
    dyes:false, spawnEyes:false, fieldOrgans:false, planFloorEnabled:false });
}

function watchDevice() {
  const {device}=sim.scene;
  // Disposing the previous basin also rejects its device's future work.
  // Only the world currently on screen can stop the preview.
  device.lost.then(() => {
    if (sim.scene.device===device) stop(new Error('WebGPU device lost. Restart the preview to try again.'));
  });
  device.addEventListener('uncapturederror', e => {
    if (sim.scene.device===device) stop(e.error);
  });
  if (params.get('bench')==='1') window.gpuPreview = sim;
}

async function start() {
  prepare();
  if (!navigator.gpu) throw new Error('WebGPU is unavailable in this browser.');
  let wide = params.get('spacing')!=='classic';
  world = await basin(wide);
  // Keep the ordinary pan and pinch behaviour, without CPU hit testing
  // against positions that stopped being current at tick zero.
  const empty = { population:[] };
  let seeds;
  const camera = createCamera(canvas, { world:()=>empty, tool:()=>'inspect', unfollow(){seeds?.deselect();}, select(){} }, world);
  camera.reset(true);
  sim = await createGpuWorld(world, canvas);
  const finder = anatomyFinder(sim,camera,readScene);
  watchDevice();
  window.addEventListener('pagehide', e => { if (!e.persisted) stop(); });

  const stats = { ticks:0, frames:0, pending:0, tps:0, camera:null, census:null };
  if (params.get('bench') === '1') window.gpuPreviewStats = stats;
  let paused, speed, steps = 0, credit = 0, batchLimit = 6;
  let lastFrame, sampleTime, startTick, displayed = -1, canvasWidth, canvasHeight;
  let reading = false, revision = 0, busy = false;
  seeds = seedFinder(camera,()=>sim.scene,readScene,()=>
    paused && !panel.hidden && !finder.focus && !busy && !stopped && !dialog.open);

  // Vents belong to the landscape. Visiting one never reads live particles
  // or requests a new census, and playback simply keeps the current view.
  function bindVents() {
    const vents = sim.scene.foodVents;
    const visit = $('gpuFindVent'), count = visit.querySelector('b');
    visit.hidden = !vents?.length;
    visit.onclick = null;
    if (visit.hidden) return;
    let index = -1;
    visit.querySelector('span').textContent = 'Find food vent';
    count.textContent = vents.length.toLocaleString();
    visit.onclick = e => {
      e.preventDefault(); // Clicking the button should not toggle the summary.
      if (!paused || !stats.census || panel.hidden || finder.focus || busy) return;
      index = (index+1)%vents.length;
      if (vents.length>1) visit.querySelector('span').textContent = 'Next vent';
      count.textContent = (index+1).toLocaleString()+' / '+vents.length.toLocaleString();
      const { w,h } = camera.view;
      camera.frameSites([vents[index]],{maxHeight:Math.min(w,h),margin:190});
      // On small screens keep the button visible and uncover the water.
      if (w/2 < panel.offsetWidth+100) panel.open = false;
    };
  }
  bindVents();

  async function openWorld(file) {
    const {width,height,fieldSize}=dimensions(scale,world.rules,habitat);
    const k=wide ? 1 : WATER_SCALE;
    const {alternate,bodyScale}=await archiveLayout(sim.scene,file,{width:width*k,height:height*k,fieldSize:fieldSize*k});
    if (!alternate && bodyScale===world.bodyScale) return sim.restore(file);

    // Map dimensions and creature clearances are baked into GPU kernels.
    // Keep the paused world alive until the other solver accepts every
    // chunk. Both renderers use this canvas, so rebind whichever survives.
    const context=canvas.getContext('webgpu');
    const original=context.getConfiguration();
    const nextWide=alternate ? !wide : wide;
    const nextWorld=await basin(nextWide,bodyScale);
    let candidate,result;
    try {
      candidate=await createGpuWorld(nextWorld,canvas);
      result=await candidate.restore(file);
      if (stopped || nextWorld.fluid.solver?.device!==candidate.scene.device)
        throw new Error('The new GPU world was closed.');
    } catch (error) {
      candidate?.destroy();
      nextWorld.dispose();
      if (!stopped) {
        context.configure(original);
        stats.camera=null;
      }
      throw error;
    }
    const replacement=context.getConfiguration();
    sim.destroy();
    world.dispose();
    sim=candidate;
    world=nextWorld;
    wide=nextWide;
    $('bodyScaleLabel').hidden = bodyScale !== .5;
    context.configure(replacement);
    watchDevice();
    camera.setWorld(world);
    camera.reset(true);
    finder.setSimulation(sim);
    bindVents();
    const url=new URL(location.href);
    if (wide) url.searchParams.delete('spacing');
    else url.searchParams.set('spacing','classic');
    if (bodyScale===.5) url.searchParams.set('bodyScale','0.5');
    else url.searchParams.delete('bodyScale');
    history.replaceState(history.state,'',url);
    return result;
  }

  // A population snapshot belongs to one completed pause. Panning and
  // zooming reuse it. Discard results if playback or another step began.
  async function snapshot() {
    reading = true;
    const request = revision, tick = stats.ticks;
    try {
      const result = await sim.census();
      if (stopped || request !== revision || sim.tick !== tick) return;
      if (result.tick !== tick) throw new Error('Population snapshot did not match the paused tick.');
      stats.census = result;
      showCensus(result);
      finder.show(result);
      seeds.show(result);
    } finally { reading = false; }
  }

  // The file belongs to this GPU configuration. The solver validates
  // compatibility before replacing live storage. Camera-only redraws also
  // wait while the solver takes or restores the snapshot.
  async function transfer(file) {
    if (busy || !paused || !stats.census || stopped) return;
    const controls = document.querySelectorAll('.transport button, #guide, #habitat, #gpuPlans, #gpuCensus button, #gpuType');
    const hint = $('gpuFileHint');
    const enabled = [...controls].filter(button => !button.disabled);
    busy = true;
    for (const button of controls) button.disabled = true;
    hint.textContent = file ? 'Opening GPU save…' : 'Saving GPU world…';
    try {
      await sim.done();
      if (file) {
        const {legacy}=await openWorld(file);
        stats.ticks = sim.tick;
        stats.camera = null;
        setPause(true);
        hint.textContent = 'Opened GPU save at tick '+sim.tick.toLocaleString()+'.'+
          (wide ? '' : ' This world uses classic map spacing.')+
          (legacy ? ' Older plans with multiple fangs now use some as digestive cells.' : '')+
          ' Kept up to '+GUT_STORAGE+' raw prey units per living gut. The original file is unchanged.';
      } else {
        const data = await sim.save();
        const anchor = document.createElement('a');
        const tag=world.bodyScale===.5 ? '-half' : '';
        anchor.download = 'neurogenesis-'+habitat+'-'+scale+'x-'+seed+tag+'-tick-'+sim.tick+'.basin-gpu';
        anchor.href = URL.createObjectURL(data);
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(anchor.href),60_000);
        hint.textContent = 'GPU save created at tick '+sim.tick.toLocaleString()+'.';
      }
    } catch (error) {
      hint.textContent = (file ? 'Could not open file. ' : 'Could not save world. ')+error.message;
    } finally {
      busy = false;
      if (!stopped) for (const button of enabled) button.disabled = false;
    }
  }
  $('gpuSave').onclick = () => transfer();
  $('gpuOpen').onclick = () => $('gpuFile').click();
  $('gpuFile').onchange = e => {
    const [file] = e.target.files;
    e.target.value = '';
    if (file) transfer(file);
  };

  function resetClock() {
    credit = 0;
    lastFrame = sampleTime = performance.now();
    startTick = stats.ticks;
    stats.tps = 0;
  }
  function report(now) {
    const dt = now-sampleTime;
    if (dt >= 1000) {
      stats.tps = (stats.ticks-startTick)*1000/dt;
      // Keep snapshots responsive when the requested rate exceeds capacity.
      // Two frames can be queued. Never drop a physics step inside a batch.
      if (!paused && stats.tps) batchLimit = Math.min(8,Math.max(2,Math.ceil(stats.tps/30)));
      sampleTime = now;
      startTick = stats.ticks;
    }
    if (displayed === stats.ticks && dt < 1000) return;
    displayed = stats.ticks;
    $('clock').textContent = 'Tick '+displayed.toLocaleString();
    const rate = stats.tps ? stats.tps.toFixed(1)+' ticks/s' : 'Measuring…';
    $('engine').textContent = paused ? 'Paused' : rate+' · target '+(speed*60);
  }
  function setPause(value) {
    paused = value;
    revision++;
    panel.hidden = true;
    stats.census = null;
    finder.clear();
    seeds.clear(!paused);
    if (!busy) $('gpuFileHint').textContent = fileHelp;
    $('regionHere').textContent = paused ? 'Genetic rhythms' : 'Pause to browse organisms';
    resetClock();
    displayed = -1;
    play.innerHTML = icon(paused ? 'play' : 'pause');
    play.title = (paused ? 'Play' : 'Pause')+' (space)';
    play.setAttribute('aria-label', paused ? 'Play' : 'Pause');
    document.body.classList.toggle('paused',paused);
  }
  const buttons = [...$('speed').children];
  function setSpeed(value) {
    speed = value;
    batchLimit = 6;
    resetClock();
    displayed = -1;
    buttons.forEach((b,i) => b.setAttribute('aria-pressed',2**i===speed));
  }
  buttons.forEach((b,i) => b.onclick = () => setSpeed(2**i));
  setSpeed([2,4].includes(Number(params.get('speed'))) ? Number(params.get('speed')) : 1);
  setPause(params.get('paused')==='1');
  play.onclick = () => setPause(!paused);
  $('advance').onclick = () => { setPause(true); steps++; };

  // The preview seeds the same plans but has no population floor or
  // selectable controller. Opening setup leaves the paused census intact.
  const setup = bindWorldSetup();
  $('newWorldTitle').textContent = 'Start a GPU world';
  $('bodyPlans').querySelector('legend').textContent = 'Starting body plans';
  $('planHint').textContent = 'Choose one or more types for the starting population. Descendants can evolve new shapes.';
  $('startFloor').closest('label').hidden = true;
  $('controller').closest('.world-setup').hidden = true;
  $('controllerHint').hidden = true;
  $('repeat').closest('.compute-options').hidden = true;
  $('newForm').querySelector('.primary').textContent = 'Start GPU world';
  $('habitat').disabled = false;
  $('gpuPlans').hidden = false;
  $('habitat').onclick = $('gpuPlans').onclick = e => {
    if (busy || stopped || dialog.open) return;
    setup.reset(world,wide ? WATER_SCALE : 1);
    dialog.showModal();
    if (e.currentTarget === $('gpuPlans')) setup.focusPlans();
    else $('preset').focus();
  };
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const {left,right,top,bottom} = dialog.getBoundingClientRect();
    if (e.clientX<left || e.clientX>right || e.clientY<top || e.clientY>bottom) dialog.close();
  };
  dialog.onclose = resetClock;
  $('newForm').onsubmit = e => {
    e.preventDefault();
    const kinds = setup.readPlans();
    if (!kinds || busy || stopped) return;
    const url = new URL(location.href), p = url.searchParams;
    p.set('size',$('worldSize').value);
    p.set('habitat',$('preset').value);
    p.set('seed',$('seed').value);
    p.set('speed',String(speed));
    if (paused) p.set('paused','1');
    else p.delete('paused');
    writeBrowserLaunch(p,{...browserLaunch(p),bodyScale:setup.bodyScale,planKinds:kinds});
    location.assign(url.href);
  };
  document.addEventListener('keydown', e => {
    if (dialog.open || e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.target.matches?.('input,select,textarea')) return;
    if (finder.shortcut(e)) return;
    if (e.key===' ' && (panel.contains(e.target) || $('watchNav').contains(e.target) ||
      e.target === $('gpuPlans') || e.target === $('habitat'))) return;
    if (e.key===' ') play.click();
    else if (e.key==='.') $('advance').click();
    else if (e.key==='0') camera.reset(true);
    else return;
    e.preventDefault();
  });
  document.addEventListener('visibilitychange',resetClock);
  for (const el of document.querySelectorAll('.transport button')) el.disabled = false;
  status.hidden = true;
  $('readout').hidden = false;

  // Limit the submitted backlog so Pause and camera input stay responsive.
  // The command fence, not the RAF callback, advances the visible counter.
  function draw(now) {
    if (stopped) return;
    if (busy || dialog.open) { frame = requestAnimationFrame(draw); return; }
    if (sim.resizing) {
      $('engine').textContent = 'Expanding GPU storage…';
      displayed = -1;
      frame = requestAnimationFrame(draw);
      return;
    }
    if (sim.growthError && (!paused || steps)) {
      steps = 0;
      setPause(true);
      panel.open = true;
    }
    const elapsed = Math.max(0,now-lastFrame);
    lastFrame = now;
    if (!paused) credit = Math.min(16,credit+elapsed*.06*speed);
    const count = steps ? 1 : Math.min(batchLimit, Math.floor(credit));
    const { x, y, z } = camera.view;
    const prior = stats.camera;
    const dirty = !prior || prior.focus!==finder.focus || prior.seed!==seeds.selected || x!==prior.x || y!==prior.y || z!==prior.zoom ||
      canvasWidth!==canvas.width || canvasHeight!==canvas.height;
    if (stats.pending < 2 && (dirty || count)) {
      if (steps) steps--;
      else credit -= count;
      try {
        if (paused && dirty) finder.draw();
        stats.camera = { x:camera.view.x, y:camera.view.y, zoom:camera.view.z, focus:finder.focus, seed:seeds.selected };
        canvasWidth = canvas.width;
        canvasHeight = canvas.height;
        sim.submit(count,stats.camera);
        const submitted = sim.tick;
        stats.pending++;
        sim.done().then(() => {
          stats.pending--;
          stats.ticks = submitted;
          stats.frames++;
        }).catch(stop);
      } catch (error) { stop(error); return; }
    }
    report(now);
    if (paused && !steps && !reading && !stats.pending && !stats.census && sim.tick===stats.ticks)
      snapshot().catch(stop);
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
}
start().catch(stop);
