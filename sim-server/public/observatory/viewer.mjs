import { featureRecord, FIELD_ORGAN_RULES } from './worldFeatures.mjs';
import { FEATURE_RULES } from './planFloor.mjs';
import { affinityKeys } from './affinityView.mjs';
import { SHAFT_FORK_RULES } from '../full-sim/js/engine/shaftForks.mjs';
import { forkKeys } from './shaftForkView.mjs';
import { pinnedSegment, segmentKeys } from './segmentView.mjs';
import { SEGMENT_RULES } from '../full-sim/js/engine/segmentPlan.mjs';
import { FLEXION_RULES } from '../full-sim/js/engine/flexion.mjs';
import { refreshFlexion } from './flexionView.mjs';
import { AFFINITY_RULES } from '../full-sim/js/classes/dyeAffinity.mjs';
import { placeName, supportsFeet } from './shoreLife.mjs';
import { EYE_SPAWN_RULES, hasShelves } from './dimensions.mjs';
import { familyFilter, familyTarget, familyIndex } from './gripFamily.mjs';
import { currentPartnerPair, receivesFromLinkedSuppliers } from './gripNetwork.mjs';
import { birthPartners } from './birthTurns.mjs';
import { claspIndex, claspKeys, claspRulesFor, gripHistoryKeys, parentGripKeys, opposingPartner, washingPartner } from './claspView.mjs';
import { pairWounded } from './gripHistory.mjs';
import { fieldKeys, fieldIndex } from './fieldView.mjs';
import { FIELD_VIEW_RULES } from './fieldForces.mjs';
import { tipKeys } from './tipView.mjs';
import { WEAPON_RULES, SURFACE_THORN_RULES } from '../full-sim/js/classes/weaponGenes.mjs';
import { biteLights } from './biteLight.mjs';
import { LATE_POLICY_RULES } from '../full-sim/js/classes/policySnapshot.mjs';
import { MEAL_HISTORY_RULES } from './firstMeals.mjs';
import { openMeals } from './firstMealsView.mjs';
import { selectedMeal, mealKey } from './sharedSeedView.mjs';
import { trialDialog } from './trialView.mjs';
import { feedingTests } from './historyCues.mjs';
import { DEEP_PASSAGE_RULES } from '../full-sim/js/engine/deepPassage.mjs';
import { OPENING_RULES, openingFilters } from './seedOpening.mjs';
import { openEncounter } from './encounterView.mjs';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { RETINAL_RULES } from '../full-sim/js/classes/retinalMotion.mjs';
import { lifePath, pathSites } from './lifePathView.mjs';
import { isletPanel } from './isletPanel.mjs';
import { BUD_RULES, DUPLICATION_RULES, FRAME_RULES, RAY_RULES } from '../full-sim/js/engine/embryonicStroke.mjs';
import { CLOSING_REACH_RULES } from '../full-sim/js/engine/closingReach.mjs';
import { MOUNT_RULES } from '../full-sim/js/engine/mountGene.mjs';
import { RETURN_RULES } from '../full-sim/js/engine/growthReturn.mjs';
import { mountedTarget } from './mountFinder.mjs';
import { SEQUENCE_RULES } from '../full-sim/js/engine/sequenceGene.mjs';
import { INDEPENDENT_BUD_RULES } from '../full-sim/js/engine/maturation.mjs';
import { RENEWAL_RULES, LOCAL_RENEWAL_RULES } from '../full-sim/js/classes/renewal.mjs';
import { reliefLocation } from './seabedPanel.mjs';
import { DYE_CHEMISTRY_RULES } from '../full-sim/js/classes/dyeChemistry.mjs';
import { filterAvailable, filterChoices } from './filterView.mjs';
import { linkKeys, linkAvailable } from './linkView.mjs';
import { LINK_RULES } from '../full-sim/js/engine/linkTissue.mjs';
import { defenseKeys, kinChoices } from './defenseView.mjs';
import { KIN_RULES } from '../full-sim/js/classes/kinGene.mjs';
import { FANG_CONTROL_RULES } from '../full-sim/js/classes/fangControl.mjs';
import { EYE_RESPONSE_RULES } from '../full-sim/js/classes/eyeResponses.mjs';
import { RECEPTOR_RULES, DIRECTIONAL_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { MAP_HISTORY_RULES } from '../full-sim/js/classes/temporal.mjs';
import { SURFACE_RULES } from '../full-sim/js/classes/surfaceGenes.mjs';
import { SEED_SIGHT_RULES } from '../full-sim/js/classes/seedPigment.mjs';
import { markedDiet } from './seedDietView.mjs';
import { SEED_DIET_RULES } from './seedDiet.mjs';
import { STROKE_RULES } from '../full-sim/js/engine/growthStroke.mjs';
import { DYE_LAYER } from './dyeField.mjs';
import { dyeKey } from './dyeKey.mjs';
import { CURRENT_LAYER, NUTRIENT_LAYER, nutrientKey } from './nutrientKey.mjs';
import { familyAlbum } from './familyAlbum.mjs';
import { journeyPlot, journeySites } from './journeyView.mjs';
import { ABUNDANCE_LAYER, nearestGrip } from './abundance.mjs';
import { abundanceKey } from './abundanceKey.mjs';
import { TRACE_RULES } from '../full-sim/js/classes/foodScent.mjs';
import { LIGHT_FOOD_LAYER } from './lightFoodLayer.mjs';
import { bitePanel } from './bitePanel.mjs';
import { watchCycle } from './watchCycle.mjs';
import { visionLayer } from './receptorView.mjs';
import { biteLayer } from './biteMarks.mjs';
import { regionalGallery } from './regionalGallery.mjs';
import { regionalPanel } from './regionalPanel.mjs';
import { sitePlot, selectSite } from './growthSites.mjs';
import { rateParent } from './siteRates.mjs';
import { sharedTarget, sharedSupports } from './siteRelatives.mjs';
import { responsePlot } from './responseView.mjs';
import { pairTracker } from './pairTracker.mjs';
import { pinnedCoatCell } from './surfaceView.mjs';
import { pinnedFeeder, feedingWatch } from './feedingWatch.mjs';
import { feedingPanel } from './feedingPanel.mjs';
import { rangePanel } from './rangePanel.mjs';
import { CENSUS_LAYER, censusGrid } from './censusMap.mjs';
import { censusKey, refreshCensus } from './censusPanel.mjs';
import { recoveryPanel } from './recoveryPanel.mjs';
import { arrivalFilters } from './bankArrivals.mjs';
import { filterGroups, observeLife } from './activity.mjs';
import { habitats, browserScales, DEFAULT_HABITAT, DEFAULT_SCALE, dimensions, DT } from './world.mjs';
import { browserLaunch, controllerNames, parallelAvailable, writeBrowserLaunch } from './browserLaunch.mjs';
import { TOUCH_RULES } from '../full-sim/js/classes/touchResponse.mjs';
import { spacingChoices, supportsSpacing, spacingDetail } from './spacingWatch.mjs';
import { appetiteKeys, appetiteChoices, supportsAppetite } from './appetiteWatch.mjs';
import { habitatKeys, habitatChoices, supportsHabitat } from './habitatWatch.mjs';
import { usesRhythm } from './adaptiveView.mjs';
import { ROUTES_LAYER, recordedRoutes, routeKey } from './recordedRoutes.mjs';
import { openRecordings } from './reviewFile.mjs';
import { reviewPlayer } from './reviewPlayer.mjs';
import { openSession } from './session.mjs';
import { backgroundRun } from './backgroundRun.mjs';
import { openRemoteSession, watchToken } from './remote-session.mjs';
import { hingePlot } from './hingeTrace.mjs';
import { SUPPORT_PIN, markSupport, matchesSupport } from './structuralView.mjs';
import { plotSplits } from './branchLossView.mjs';
import { setupThornReplay } from './thornReplay.mjs';
import { setupWashContrast } from './washContrast.mjs';
import { setupExchangeReplay } from './exchangeReplay.mjs';
import { motorPartner, workingPartner } from './gripBalanceView.mjs';
import { blockedWashes } from './washDye.mjs';
import { setupWashStory } from './washStory.mjs';
import { setupFoodReplay } from './foodReplay.mjs';
import { setupPullReplay } from './pullReplay.mjs';
import { setupAngleReplay } from './angleReplay.mjs';
import { setupSeedStory } from './seedStory.mjs';
import { plotSupport } from './supportMarks.mjs';
import { makeRenderer } from './renderer.mjs';
import { createCamera } from './camera.mjs';
import { installIcons, icon } from './icons.mjs';
import { overview, details, tune, clock } from './panels.mjs';
import { REGIONAL_RULES } from './epochs.mjs';
import { epochView } from './epochView.mjs';
import { mountPlanFloor } from './planFloorView.mjs';

const partSelector = '[data-muscle], [data-neuron], [data-motor], [data-hinge], [data-response], ' +
  '[data-feed], [data-coat-cell], [data-site], [data-segment]';
function partKey({ dataset: d }) {
  return d.muscle ?? d.neuron ?? d.motor ?? d.hinge ?? d.response ?? d.feed ?? d.coatCell ?? d.site ?? d.segment;
}

export function mountViewer(source) {
  const $ = (id) => document.getElementById(id);
  const paintEpoch = epochView($, clock, (x, y, detail) => {
    camera.visit(x, y, detail);
    dirty = true;
    if (narrow.matches) togglePanel(false);
  }, () => review);
  $('epochScope').onchange = $('epochSelect').onchange = () => { dirty = true; };
  const plotJourney = journeyPlot($('journeyPlot'));
  const plotResponse = responsePlot($('responseTrace'));
  const plotFeeding = feedingWatch($('feedingTrace'));
  const plotSite = sitePlot($('siteTrace'));
  const plotHinge = hingePlot($('hingeTrace'));
  const supportLayer = $('supportMarks'), splitLayer = $('splitMarks');
  const plotVision = visionLayer($('sightMarks'));
  const reduceBites = matchMedia('(prefers-reduced-motion: reduce)');
  const plotBites = biteLayer($('biteMarks'), reduceBites);
  function sharedChild(a,b) {
    return familyIndex(world).parents.get(a)?.some(g=>g.a===b || g.b===b);
  }
  const pair = pairTracker((body,partner,visits) => {
    if (pair.trio) {
      const ids = pair.trio.trioIds;
      const member = world.living.get(body.id);
      if (!member) return notify('This organism is gone.');
      if (selected && selected.id !== member.id) {
        if (trail.length === 64) trail.shift();
        trail.push(selected.id);
      }
      // Opening the inspector normally stops tracking. Restore the same
      // three identities in the original color order and keep the zoom.
      select(member,false,true);
      pair.startTrio(...ids,true);
      renderDetails();
      pendingSignal = {id:member.id,panel:'livingGrips'};
      return revealSignal();
    }
    if (visits) return followVisits(body,partner);
    if (partner != null) return watchGrip(body,partner,sharedChild(body.id,partner));
    if (pair.fieldPair) return watchField(body,pair.fieldPair.a===body.id?pair.fieldPair.b:pair.fieldPair.a);
    const contact=pair.chemistryPair;
    select(body,true);
    if (contact && world.surfacePulses?.some(r=>r.wash &&
        ((r.a===contact.a && r.b===contact.b) || (r.a===contact.b && r.b===contact.a)))) {
      pair.startChemistry(contact.a,contact.b);
      pendingSignal={id:body.id,panel:sharedChild(contact.a,contact.b)?'gripFamily':'livingGrips'};
      revealSignal();
    }
  }, () => watches.dismiss());
  $('stopPair').addEventListener('click',()=>{dirty=pendingPanel=true});
  function watchField(body,other){
    if(!body || !world.living.has(other))return notify('This pair is no longer alive.');
    if(layer!==0)showLayer(0);
    select(body,true);
    pair.startField(body.id,other);
    renderDetails();
    pendingSignal={id:body.id,panel:'fieldForces'};
    revealSignal();
  }
  function followFamily(body,panel='gripFamily'){
    if(!body)return notify('That family member is no longer alive.');
    const navigating=page==='details' && selected;
    if(navigating && body.id!==selected.id){
      if(trail.length===64)trail.shift();
      trail.push(selected.id);
    }
    select(body,true,!!navigating);
    pendingSignal={id:body.id,panel};
    revealSignal();
  }
  function followVisits(body,partner) {
    if(!body || !world.living.has(partner) || body.id===partner)
      return notify('Both animals must be present at this tick.');
    // Selecting the other animal closes the old panel. Keep each color
    // on the same individual when the pair is restored below.
    const prior=pair.chemistryPair;
    const reverse=prior?.visits && prior.a===partner && prior.b===body.id;
    if(layer!==0)showLayer(0);
    if(body.id!==selected?.id) {
      select(body,false,true);
      pendingSignal={id:body.id,panel:'livingGrips',history:true};
      revealSignal();
    }
    pinnedPart=null;
    following=false;
    if(reverse)pair.startVisits(partner,body.id);
    else pair.startVisits(body.id,partner);
    dirty=pendingPanel=true;
    if(narrow.matches)togglePanel(false);
  }
  function watchGrip(body,partner,family=false,chemistry=false) {
    if (!body || !world.clasps?.some(r => (r.a===body.id && r.b===partner) || (r.a===partner && r.b===body.id)))
      return notify('The grip has ended.');
    if (layer !== 0) showLayer(0);
    if (page==='details' && selected && body.id !== selected.id) {
      if (trail.length === 64) trail.shift();
      trail.push(selected.id);
    }
    select(body,true,page==='details');
    if(chemistry)pair.startChemistry(body.id,partner);
    else pair.start(body.id,partner,null,null,true);
    pendingSignal = {id:body.id,panel:family?'gripFamily':'livingGrips',history:pairWounded(world,body.id,partner)};
    revealSignal();
  }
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
  const places = regionalPanel(() => world, () => camera.view);
  const forms = regionalGallery($('regionalForms'), {
    current: () => world,
    syncClock,
    seek: async (tick) => {
      const player = review;
      if (!player) return false;
      const index = player.source.ticks.indexOf(tick);
      if (index < 0) return false;
      await player.seek(index);
      return review === player && player.settledRevision != null && world.tick === tick;
    },
    select: (body) => {
      pair.stop();
      if (layer !== 0) showLayer(0);
      select(body, true);
    },
  });
  $('openForms').onclick = () => forms.open();
  $('pairForms').onclick = () => forms.open([$('placeA').value, $('placeB').value]);
  const islets = isletPanel(() => world, sites => {
    pair.stop();
    camera.frameSites(sites);
    if (narrow.matches) togglePanel(false);
    dirty = true;
  }, id => {
    const body = world?.living.get(id);
    if (body) select(body, true);
    else notify('This organism is no longer a resident.');
  });
  const params = new URLSearchParams(location.search);
  const launch = browserLaunch(params);
  const canUseWorkers = parallelAvailable(source);
  const token = watchToken(location);
  const habitat = Object.hasOwn(habitats, params.get('habitat')) ? params.get('habitat') : DEFAULT_HABITAT;
  const requestedSize = Number(params.get('size'));
  const scale = browserScales(habitat).includes(requestedSize) ? requestedSize : DEFAULT_SCALE;
  const size = dimensions(scale, undefined, habitat);
  const narrow = matchMedia('(max-width:930px)');
  let world,
    renderer,
    selected = null,
    pinnedPart = null,
    support = null,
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
  let review, liveWorld, liveSpeed, reviewTarget, sampleVersion = 0;
  let session,
    clockVersion = 0,
    lastRequest,
    syncing;
  function reportError(error) {
    if ($('runningWorld').open && !background.active) $('runningWorld').close();
    console.error(error);
    if (token) notify('Runner request failed. ' + error.message, 5000);
    else notify('Simulation stopped. ' + error.message, 0);
  }
  function syncClock() {
    if (review || token || !session || !world) return;
    const playing = !paused && !document.querySelector('dialog[open]:not(#runningWorld)');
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
  const abundance = abundanceKey($('layerKey'), $('sampleFrame'), () => { dirty = true; }, group => {
    const match=nearestGrip(world,camera.view,group);
    if (!match) return notify('No matching grips on this tick.');
    watchGrip(match.body, match.partner);
    if (narrow.matches) togglePanel(false);
  });
  const camera = createCamera(
    $('water'),
    {
      world: () => world,
      tool: () => tool,
      select,
      survey: (pt, visit) => {
        if (layer === DYE_LAYER && world && !world.waterOmitted) return dye.survey(pt, visit);
        if (layer === NUTRIENT_LAYER && world && !world.waterOmitted) return nutrients.survey(pt, visit);
        if (!world || (layer !== ABUNDANCE_LAYER && layer !== LIGHT_FOOD_LAYER)) return false;
        return abundance.survey(world, camera, pt, visit);
      },
      unfollow: () => {
        watches.dismiss();
        pair.stop();
        following = false;
      },
    },
    size,
  );
  const dye = dyeKey($('layerKey'), $('lightPath'), {
    current: () => world, camera, notify,
    inspect: () => { if (tool !== 'inspect') $('tools').firstElementChild.click(); },
    changed: () => { dirty = true; },
  });
  const nutrients = nutrientKey($('layerKey'), $('nutrientMarks'), {
    current: () => world, camera, notify, changed: () => { dirty = true; },
  });
  installIcons();

  // UI ownership stays outside the stepper. A paused world still supports
  // inspection, zoom and painting without advancing its clock.
  function notify(message, timeout = 2300) {
    clearTimeout(statusTimer);
    $('status').textContent = message;
    $('status').hidden = false;
    if (timeout) statusTimer = setTimeout(() => ($('status').hidden = true), timeout);
  }
  function togglePanel(open, revealMark = false) {
    if (!open && !revealMark && pinnedPart === SUPPORT_PIN) pinnedPart = null;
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
  let trailAge = null;
  let awaitingInspector = null, pendingSignal;
  function compareMeals() {
    if (document.querySelector('dialog[open]')) return;
    const b = world.living.get(selected?.id);
    if (!b || !openMeals(world,b)) return notify('No complete first second in this observation.');
    syncClock();
  }
  function watchGrain(expected) {
    if (document.querySelector('dialog[open]')) return;
    const b = world.living.get(selected?.id);
    if (!b || (expected && !b[expected]) || !openEncounter(world, b))
      return notify('This particle replay is no longer available.');
    syncClock();
  }
  function revealSignal() {
    if (!pendingSignal || !selected || selected.id !== pendingSignal.id || world.selectedId !== selected.id) return;
    if (pendingSignal.mountedSite) {
      const { mountedSite, id } = pendingSignal;
      pendingSignal = undefined;
      if (mountedSite !== pinnedPart) return;
      if (!mountedTarget(world, id, mountedSite)) notify('The joints changed before inspection.');
      $('details').querySelector('.site-choice[aria-pressed="true"]')?.scrollIntoView({block:'start'});
      return;
    }
    if (pendingSignal.meals) {
      pendingSignal = undefined;
      return compareMeals();
    }
    if (pendingSignal.grain) {
      const { grain } = pendingSignal;
      pendingSignal = undefined;
      return watchGrain(grain);
    }
    const panel = pendingSignal.growthReturn ? $('details').querySelector('.growth-sites') : $(pendingSignal.panel);
    if (panel && pendingSignal.panel === 'neighborSpacing') {
      const r = spacingDetail(world, selected);
      // Allow room for the far rim and the desired retreat. Subsequent
      // decisions do not override the user's zoom.
      camera.focus(selected, 'spacing', r && Math.max(r.gap,r.preferred)+12);
      dirty = true;
    }
    if (panel && pendingSignal.renewal) {
      const cell = panel.querySelector('[data-wear-jump="paid"]');
      if (cell) cell.click();
      else if (panel.id==='cellSupport') notify('The renewed cell has changed. Try another match.');
    }
    if (panel && pendingSignal.history && $('gripPartners')) $('gripPartners').open = true;
    if (panel && pendingSignal.sense) {
      panel.dataset.picked = '-1';
      panel.querySelector('button[data-sense="' + pendingSignal.sense + '"]')?.click();
    }
    pendingSignal = undefined;
    if (panel) panel.scrollIntoView({block:'start'});
  }
  function inspect(id) {
    awaitingInspector = review ? null : id;
    if (review) {
      reviewTarget = id;
      review.inspect(id);
    } else session?.inspect(id);
  }
  function setPage(name) {
    if (review && name === 'tune') return;
    watches.dismiss();
    if (name !== 'details' && pinnedPart === SUPPORT_PIN) pinnedPart = null;
    pair.stop();
    if (name === 'overview' && page === 'details' && following) camera.reset();
    if (name !== 'details') pendingSignal = undefined;
    if (name === 'overview') {
      trail.length = 0;
      following = false;
      selected = null;
      lastSplit = undefined;
      meal = undefined;
      pinnedPart = null;
      inspect(null);
    }
    // Never expose the previous animal's controls while its replacement
    // is waiting for a worker packet or the next panel refresh.
    if (name === 'details' && world) renderDetails();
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
  const paintFloor = mountPlanFloor($, () => world);
  $('floorSummary').onclick = () => {
    setPage('tune');
    $('floorEnabled').focus({ preventScroll: true });
  };
  $('floorWorm').onclick = () => {
    const { body } = observeLife(world, 'segmented');
    if (!body) return notify('No worm has three connected spine cells right now.');
    select(body, true);
    if (layer !== 0) showLayer(0);
    camera.focus(body, 'part');
    pendingSignal = { id: body.id, panel: 'segmentPlan' };
    revealSignal();
  };

  // Let the reader finish inspecting a live snapshot after it rotates out
  // of the feed. A recording only knows the events inside the chosen frame.
  let lastSplit,meal,peerPage=0;
  function renderDetails() {
    const current = selected && world.branchLosses?.find(r => r.id === selected.id);
    if (review || current || lastSplit?.id !== selected?.id || lastSplit?.tick > world.tick)
      lastSplit = current;
    if (meal) meal = selectedMeal(world, selected?.id, mealKey(meal), review ? undefined : meal);
    details(world, selected, following, pinnedPart, trail.at(-1), ranges.first, trailAge, pair.fieldPair, lastSplit, peerPage, pair.chemistryPair ?? pair.trio, meal);
  }

  let preferredCue;
  function select(b, follow = false, navigating = false, seedMeal) {
    pendingSignal = undefined;
    preferredCue = undefined;
    if (!navigating) trail.length = 0;
    selected = b;
    meal = seedMeal;
    peerPage=0;
    trailAge = null;
    pinnedPart = null;
    following = !!b && follow;
    if (b) {
      inspect(b.id);
      if (review) {
        $('status').hidden = true;
        $('reviewId').value = b.id;
      }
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
      if (!review || reviewTarget == null) following = false;
      return;
    }
    if (pinnedPart === 'journey' || pinnedPart === 'life-path') {
      if (pinnedPart === 'journey' ? selected.observation.journey : lifePath(world, selected)) {
        $('focus').hidden = true;
        return null;
      }
      pinnedPart = null;
    }
    if (pair.active) {
      $('focus').hidden = true;
      return null;
    }
    if (following) camera.focus(selected);
    const box = selected.getBoundingBox();
    const { x, y } = camera.screenPos({ x: box.minX + box.width / 2, y: box.minY + box.height / 2 });
    const span = Math.max(box.width, box.height) * camera.view.z;
    if (pinnedPart && pinnedPart !== SUPPORT_PIN && world.selectedId === selected.id &&
        !markedDiet(world, pinnedPart) &&
        !world.development?.muscles?.some(m => m.key === pinnedPart) &&
        !world.development?.memory?.some(c => c.key === pinnedPart) &&
        world.development?.bend?.key !== pinnedPart &&
        !world.development?.joints?.some(j => j.key === pinnedPart) &&
        !world.development?.responses?.rows.some(m => m.key === pinnedPart) &&
        !selectSite(world.development?.sites, pinnedPart) &&
        !pinnedFeeder(world, selected, pinnedPart) &&
        !pinnedCoatCell(world, selected, pinnedPart) &&
        !pinnedSegment(selected, pinnedPart) &&
        !world.development?.feet?.some(c => c.key === pinnedPart) &&
        !world.development?.motors?.some(c => c.key === pinnedPart)) pinnedPart = null;
    const close = (span >= 54 || pinnedPart) && camera.view.z >= 1 &&
      x >= 0 && y >= 0 && x <= camera.view.w && y <= camera.view.h;
    const r = close ? box.height * camera.view.z / 2 + 10 : Math.max(18, span * 0.71 + 7);
    const ring = $('focus');
    ring.hidden = false;
    ring.classList.toggle('contour', close);
    Object.assign(ring.style, { left: x + 'px', top: y + 'px', width: r * 2 + 'px', height: r * 2 + 'px' });
    ring.firstElementChild.textContent = 'Organism #' + selected.id + (support && close
      ? ' · Test cell ' + (support.index + 1) + ' · ' + support.lost.size + ' at risk' : '');
    return close ? selected : null;
  }

  const selectors = [$('findTrait'), $('andTrait')];
  const neuralOnly = new Set([
    'reshapedLearned', 'waitingPolicy', 'lateController', 'biteInputs', 'biteCommands', 'bearingShift', 'uptakeShift',
  ]);
  const learningGroups = [], dyeGroups = [], fieldGroups = [], affinityGroups = [], linkGroups = [], adaptiveGroups = [], adaptiveOnly = new Set();
  for (const picker of selectors) {
    picker.add(new Option(picker === selectors[0] ? 'All organisms' : 'Also require…', 'all'));
    for (const [title, group] of filterGroups) {
      const menu = document.createElement('optgroup');
      menu.label = title;
      if (title === 'Learning') learningGroups.push(menu);
      if (title === 'Dye movement') affinityGroups.push(menu);
      if (title === 'Living links') linkGroups.push(menu);
      if (title === 'Dye chemistry') dyeGroups.push(menu);
      if (title === 'Push and pull') fieldGroups.push(menu);
      if (title === 'Adaptive rhythms') adaptiveGroups.push(menu);
      for (const [value, label] of group) {
        if (title === 'Learning') neuralOnly.add(value);
        if (title === 'Adaptive rhythms') adaptiveOnly.add(value);
        menu.append(new Option(label, value));
      }
      picker.add(menu);
    }
  }
  $('addTrait').onclick = () => {
    $('addTrait').hidden = true;
    $('otherTrait').hidden = false;
    $('andTrait').focus();
  };
  function clearCondition() {
    $('andTrait').value = 'all';
    $('otherTrait').hidden = true;
    $('addTrait').hidden = false;
    $('andTrait').onchange();
  }
  $('clearTrait').onclick = () => {
    clearCondition();
    $('addTrait').focus();
  };
  $('andTrait').onchange = $('findTrait').onchange = $('nearby').onchange = () => {
    delete $('specimen').dataset.body;
    if (world) overview(world, camera.view);
  };
  $('another').onclick = () => {
    if (world) overview(world, camera.view, true);
  };

  // Delegate actions so live charts can refresh without per-row listeners.
  function toggleJourney(mode = 'journey') {
    if (!world || !selected || !world.living.has(selected.id)) return;
    const sites = mode === 'life-path' ? pathSites(lifePath(world, selected)) : journeySites(world, selected);
    if (!sites) return;
    if (pinnedPart === mode) {
      pinnedPart = null;
      following = true;
      camera.focus(selected, true);
    } else {
      pinnedPart = mode;
      camera.frameSites(sites);
      if (narrow.matches) togglePanel(false);
    }
    dirty = true;
  }
  // The acknowledgement and its replacement frame may arrive in either
  // order. Keep the button unavailable until the tracker itself arrives.
  let startingPassages = false;
  function canStartPassages(w) {
    return !review && !w.recorded && !w.passages &&
      hasShelves(w.habitat) && w.rules >= 78 && session.supportsPassages;
  }
  async function startPassages(button) {
    if (page !== 'overview' || startingPassages || !canStartPassages(world)) return;
    const owner = world;
    startingPassages = true;
    button.disabled = true;
    try {
      const tick = await session.startPassages();
      if (owner === world) notify('Tracking crossings from tick ' + tick.toLocaleString());
    } catch (error) {
      if (owner !== world) return;
      startingPassages = false;
      owner.canStartPassages = canStartPassages(owner);
      button.disabled = !owner.canStartPassages;
      notify(error.message, 5000);
    } finally {
      dirty = true;
    }
  }
  $('closeJourney').onclick = () => toggleJourney(pinnedPart);
  document.querySelector('aside').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !world) return;
    if (b.hasAttribute('data-wash-story')) return showWashStory();
    if (b.dataset.peersNext && selected && pinnedPart?.startsWith('growth-site-')) {
      const focus=b.matches(':focus-visible');
      peerPage++;
      renderDetails();
      if(focus)$('details').querySelector('[data-peers-next]')?.focus({preventScroll:true});
      return;
    }
    if (b.dataset.sitePeer !== undefined || b.dataset.rateParent !== undefined) {
      const key=b.dataset.growthKey,from=Number(b.dataset.owner);
      const parent=b.dataset.rateParent !== undefined;
      const target=selected?.id===from && pinnedPart?.split('/')[0]===key &&
        (parent ? rateParent(world,selected,Number(b.dataset.rateParent),key) :
          sharedTarget(world,from,Number(b.dataset.sitePeer),key));
      if(!target)return notify(parent ? 'This parent is no longer available.' :
        'These bodies no longer share a supported tip.');
      pair.stop();
      if(trail.length===64)trail.shift();
      trail.push(from);
      select(target,true,true);
      pinnedPart=key;
      camera.focus(target,'part');
      dirty=pendingPanel=true;
      renderDetails();
      return;
    }
    if (b.id === 'firstMeals') return compareMeals();
    if (b.dataset.testOutlet && world.canCompare && !review && !token && selected) {
      const preferredMark = markSupport(world, selected, $('cellSupport'));
      if (!preferredMark) return notify('The cell layout changed. Pick a motor in the new diagram.');
      return trialDialog({source,session,world,id:selected.id,syncClock,preferredMark,
        preferredOutlet:Number(b.dataset.testOutlet)});
    }
    if (b.id === 'compareWorld' && world.canCompare && !review && !token && selected) {
      return trialDialog({source,session,world,id:selected.id,syncClock,preferredCue});
    }
    if (b.id === 'watchGrain') return watchGrain();
    if (b.dataset.startPassages != null) return startPassages(b);
    if (b.hasAttribute('data-trail-map')) return toggleJourney('life-path');
    if (b.dataset.trailAge != null) {
      if (!selected || !world.living.has(selected.id)) return;
      trailAge = b.dataset.trailAge === 'live' ? null : Number(b.dataset.trailAge);
      dirty = true;
      return;
    }
    if (b.matches('.upkeep-link, .sense-link, .trail-link')) {
      const panel = $(b.getAttribute('aria-controls'));
      panel?.focus({ preventScroll: true });
      panel?.scrollIntoView({ block: 'start' });
      return;
    }
    if (b.dataset.island && selected) {
      const id = selected.id;
      setPage('overview');
      islets.show(Number(b.dataset.island), id);
      return;
    }
    if (b.dataset.arrival && arrivalOptions) {
      // A link from the world totals should search all regions, even if
      // the previous search had a location or a second trait selected.
      $('findTrait').value = b.dataset.arrival;
      $('nearby').checked = false;
      clearCondition();
      $('findTrait').focus({ preventScroll: true });
      $('finder').scrollIntoView({ block: 'center' });
      return;
    }
    const between = b.dataset.gripBetween ?? b.dataset.gripTrio;
    if (b.dataset.gripPeer != null || between != null) {
      const owner = Number(b.dataset.owner);
      if (owner !== selected?.id) return;
      const ids = between != null ? currentPartnerPair(world, owner, between) : [owner, Number(b.dataset.gripPeer)];
      if (!ids) return notify('These three organisms are no longer all attached.');
      if (b.dataset.gripTrio != null) {
        if (layer !== 0) showLayer(0);
        pinnedPart = null;
        following = false;
        const active = pair.trio?.trioIds;
        const next = [owner,...ids];
        if (!active || !next.every(id => active.includes(id))) pair.startTrio(...next);
        dirty = pendingPanel = true;
      } else watchGrip(world.living.get(ids[0]), ids[1]);
      if (narrow.matches) togglePanel(false);
      return;
    }
    if (b.dataset.visitPartner != null) {
      const owner=Number(b.dataset.owner);
      if (owner!==selected?.id) return;
      return followVisits(world.living.get(owner),Number(b.dataset.visitPartner));
    }
    if (b.dataset.exchange != null) {
      const a = Number(b.dataset.owner), other = Number(b.dataset.exchange);
      if (selected?.id !== a || !world.living.has(a) || !world.living.has(other))
        return notify('Both animals must be present at this tick.');
      pinnedPart = null;
      following = false;
      showLayer(0);
      pair.start(a, other);
      if (narrow.matches) togglePanel(false);
      dirty = true;
      return;
    }
    if (b.dataset.journey != null) return toggleJourney();
    if (b.dataset.lifePath != null) return toggleJourney('life-path');
    if (b.dataset.coats != null && selected && world.living.has(selected.id)) {
      pair.stop();
      pinnedPart = pinnedPart === 'coats' ? null : 'coats';
      if (pinnedPart) {
        following = true;
        showLayer(0);
        camera.focus(selected, true);
        if (narrow.matches) togglePanel(false);
      }
      b.setAttribute('aria-pressed', String(!!pinnedPart));
      b.nextElementSibling.hidden = !pinnedPart;
      b.textContent = pinnedPart ? 'Hide matching coats' : 'Mark matching coats';
      dirty = true;
      return;
    }
    if (b.dataset.form != null || b.classList.contains('clearForm')) {
      const form = b.dataset.form == null ? null : Number(b.dataset.form);
      if (form !== null && (!selected || !world.living.has(selected.id) || selected.formId !== form))
        return notify('This observation has changed. Choose a living member.');
      if (ranges.choose(world, form)) {
        setPage('overview');
        $('ranges').scrollIntoView({ block: 'start' });
        notify('Comparing living members of both forms.');
      } else {
        renderDetails();
        notify(ranges.first === null ? 'Comparison cancelled.' :
          'Form #' + form + ' selected. Inspect another form and choose Compare under Inheritance.', 4800);
      }
      return;
    }
    const part = partKey(b);
    if (part && selected && world.living.has(selected.id)) {
      pair.stop();
      const parentSite = b.dataset.site?.includes('/') ? part.split('/')[0] : null;
      pinnedPart = pinnedPart === part ? parentSite : part;
      peerPage=0;
      // Endpoint identities survive the loss of cells elsewhere in the body.
      if (pinnedPart) {
        following = true;
        if (b.dataset.feed || b.dataset.coatCell || b.dataset.segment || b.closest('#footForces')) showLayer(0);
        camera.focus(selected, 'part');
        if (narrow.matches) togglePanel(false);
      }
      for (const row of $('details').querySelectorAll(partSelector))
        row.setAttribute('aria-pressed', partKey(row) === pinnedPart);
      dirty = true;
    }
    if (b.id === 'follow') {
      pair.stop();
      if (pinnedPart === 'journey' || pinnedPart === 'life-path') pinnedPart = null;
      following = !following;
      if (following) camera.focus(selected, true);
      if (following && narrow.matches) togglePanel(false);
      dirty = true;
    }
    if (b.dataset.relief != null) {
      const spot = reliefLocation(world, Number(b.dataset.relief));
      if (!spot) return;
      pair.stop();
      following = false;
      camera.visit(spot.x, spot.y, true);
      showLayer(6);
      if (narrow.matches) togglePanel(false);
      return;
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
    if (b.closest('#gripFamily')) {
      const card=b.closest('.kin-pair');
      if(!card)return;
      const key=card.dataset.familyA+'/'+card.dataset.familyB;
      const g=familyIndex(world).pairs.get(key);
      if(!g?.young.length)return notify('This family contact has ended.');
      if(b.dataset.familyWatch!=null){
        if(!g.links)return notify('These parents are no longer attached.');
        return watchGrip(world.living.get(Number(b.dataset.familyWatch)),Number(b.dataset.other),true);
      }
      const id=Number(b.dataset.familyChild??b.dataset.familyParent);
      if(id!==g.a && id!==g.b && !g.young.includes(id))return notify('That family member is no longer alive.');
      return followFamily(world.living.get(id));
    }
    if (b.id === 'pick') select(world.population.at(-1), true);
    if (b.dataset.body !== undefined || b.dataset.root !== undefined) {
      const target = world.living.get(Number(b.dataset.body));
      const clickedMeal = b.dataset.seedMeal;
      if (clickedMeal && !target) return notify('This eater has died.');
      const observation = clickedMeal && selectedMeal(world, target.id, clickedMeal, review ? undefined : meal);
      if (clickedMeal && !observation) return notify('This meal is no longer in the recent observations.');
      // The parent may be washing a different animal, far from the child.
      if (b.closest('.surface-trace')) {
        pair.stop();
        return followFamily(target,'livingGrips');
      }
      if (b.id === 'specimen' && selectors.some(p => p.value === 'claspLinked') &&
          (!target || !receivesFromLinkedSuppliers(claspIndex(world), target.id)))
        return notify('These transfers have changed. Try another match.');
      if (b.id === 'specimen' && selectors.some(p => p.value === 'growthReturn') &&
          (!target || (world.buffers && !target.growthReturn))) return notify('This match is no longer available.');
      if (b.id === 'specimen' && selectors.some(p => p.value === 'mountedStroke')) {
        const key = b.dataset.mountedSite;
        if (!target || !mountedTarget(world, target.id, key))
          return notify('These joints no longer match. Try another organism.');
        select(target, true);
        pinnedPart = key;
        camera.focus(target, 'part');
        dirty = pendingPanel = true;
        renderDetails();
        pendingSignal = {id:target.id, mountedSite:key};
        return revealSignal();
      }
      const tracing=b.id==='specimen' && selectors.some(p=>p.value==='sharedSupport');
      const site=tracing && target && sharedSupports(world).get(target.id);
      if(tracing && !site)return notify('This body no longer has a shared spring. Try another match.');
      if (!target && b.classList.contains('first-child')) return notify('The first child has died.');
      if (!target && b.classList.contains('journey-feeder')) return notify('The first feeder has died.');
      if (!target && b.closest('#parentGrip')) return notify('This parent has died.');
      if (b.id==='specimen') {
        if (selectors.some(s=>s.value==='birthTurn')) {
          const partners=target && birthPartners(world,target.id);
          if(!partners?.length)return notify('The reversal has ended. Try another match.');
          if(partners.length===1)return watchGrip(target,partners[0]);
          if(layer!==0)showLayer(0);
          select(target);
          pair.startTrio(target.id,...partners);
          pendingSignal={id:target.id,panel:'livingGrips'};
          return revealSignal();
        }
        const family=familyFilter(selectors[0].value,selectors[1].value);
        if(family){
          const g=target && familyTarget(world,target.id,family);
          if(!g || g.a+'/'+g.b!==b.dataset.familyPair)return notify('That family contact has ended. Try another match.');
          if(family==='childOfGrip')return followFamily(target);
          return watchGrip(target,g.a===target.id?g.b:g.a,true);
        }
        const field=selectors.find(s=>fieldKeys.has(s.value));
        if(field){
          const r=target && fieldIndex(world,field.value).get(target.id);
          if(!r)return notify('That force has ended. Try another match.');
          return watchField(target,r.b);
        }
      }
      if(b.closest('#fieldForces') && selected)return watchField(target,selected.id);
      if (target && b.id==='specimen') {
        if(selectors.some(p=>p.value==='claspWashDye')){
          const partner=blockedWashes(world).get(target.id)?.b;
          if(partner==null)return notify('That wash has ended. Try the next match.');
          return watchGrip(target,partner,false,true);
        }
        const work=selectors.find(p=>p.value==='claspWashOut'||p.value==='claspWashIn');
        if(work){
          const partner=workingPartner(world.clasps,target.id,work.value==='claspWashOut');
          if(partner==null)return notify('That wash or transfer has ended. Try the next match.');
          return watchGrip(target,partner);
        }
        if(selectors.some(p=>p.value==='claspMotorIn')){
          const partner=motorPartner(world.clasps,target);
          if(partner==null)return notify('That cell stopped receiving energy. Try the next match.');
          return watchGrip(target,partner);
        }
      }
      if (target && b.id==='specimen' && selectors.some(p=>p.value==='claspWashBoth')) {
        const partner=washingPartner(world.clasps,target.id);
        if(partner==null)return notify('The two cells have stopped washing each other. Try the next match.');
        return watchGrip(target,partner);
      }
      if (target && b.id==='specimen' && selectors.some(p=>p.value==='claspOpposing')) {
        const partner=opposingPartner(world.clasps,target.id);
        if(partner==null)return notify('These flows have changed. Try the next match.');
        return watchGrip(target,partner);
      }
      if (target && b.id==='specimen' && selectors.some(p=>p.value==='gripWounds')) {
        const link = world.clasps?.find(r=>(r.a===target.id || r.b===target.id) && pairWounded(world,r.a,r.b,r));
        if (link) return watchGrip(target,link.a===target.id ? link.b : link.a);
      }
      const historical = b.closest('#gripPartners');
      if (historical && !target) return notify('This partner has died.');
      if (!historical && b.closest('#livingGrips') && selected) return watchGrip(target, selected.id);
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
      select(latest, true, navigating, observation);
      if (observation) {
        pendingSignal = {id:target.id,panel:'selectedMeal'};
        return revealSignal();
      }
      if (historical) {
        pendingSignal = {id:target.id,panel:'livingGrips',history:true};
        return revealSignal();
      }
      if (target && b.id === 'specimen') {
        if(site){
          pinnedPart=site;
          camera.focus(target,'part');
          dirty=pendingPanel=true;
          renderDetails();
        }
        preferredCue=feedingTests.find(([key])=>selectors.some(p=>p.value===key))?.[2];
        const grain = selectors.find(p => p.value === 'grainCaught' || p.value === 'grainMissed')?.value;
        if (selectors.some(p => p.value === 'familyMeals' || p.value === 'offshoreMeals'))
          pendingSignal = {id:target.id, meals:true};
        else if (grain) pendingSignal = { id: target.id, grain };
        else if (selectors.some(p => appetiteKeys.has(p.value))) {
          sightToggle.checked = true;
          if (layer !== 0) showLayer(0);
          pendingSignal = {id:target.id, panel:'appetiteSteering'};
        }
        else if (selectors.some(p => habitatKeys.has(p.value))) {
          showLayer(0);
          pendingSignal = {id:target.id, panel:'habitatSteering'};
        }
        else if (selectors.some(p => spacingChoices.some(([key]) => p.value === key))) {
          showLayer(0);
          pendingSignal = {id:target.id, panel:'neighborSpacing'};
        }
        else if (selectors.some(p => p.value === 'hasFoot' || p.value === 'footPush')) {
          showLayer(0);
          camera.focus(target, 'part');
        }
        else if (selectors.some(p => forkKeys.has(p.value))) {
          if (layer !== 0) showLayer(0);
          camera.focus(target, 'part');
        }
        else if (selectors.some(p => filterChoices.some(([key]) => key === p.value)))
          pendingSignal = {id:target.id, panel:'filterFeeding'};
        else if (selectors.some(p => parentGripKeys.has(p.value)))
          pendingSignal = {id:target.id, panel:'parentGrip'};
        else if (selectors.some(p => claspKeys.has(p.value)))
          pendingSignal = {id:target.id, panel:'livingGrips',history:selectors.some(p=>gripHistoryKeys.has(p.value))};
        else if (selectors.some(p => p.value === 'activeSpine' || segmentKeys.has(p.value))) {
          if (layer !== 0) showLayer(0);
          camera.focus(target, 'part');
          pendingSignal = { id:target.id, panel:'segmentPlan' };
        }
        else if (selectors.some(p => affinityKeys.has(p.value))) {
          if (layer !== 0 && layer !== DYE_LAYER) showLayer(DYE_LAYER);
          camera.focus(target,'part');
          pendingSignal = {id:target.id, panel:'dyeAffinity'};
        }
        else if (selectors.some(p => linkKeys.has(p.value))) {
          if (layer !== 0) showLayer(0);
          camera.focus(target,'part');
          pendingSignal = {id:target.id, panel:'livingLinks'};
        }
        else if (selectors.some(p => defenseKeys.has(p.value) || tipKeys.has(p.value)))
          pendingSignal = {id:target.id, panel:'fangMechanics'};
        else if (selectors.some(p => p.value === 'dyeLoss' || p.value === 'dyeSignal'))
          pendingSignal = {id:target.id, panel:'dyeResponse'};
        else if (selectors.some(p => openingFilters.some(([key]) => p.value === key)))
          pendingSignal = {id:target.id, panel:'seedOpening'};
        else if (selectors.some(p => p.value === 'biteCommands')) pendingSignal = {id:target.id, panel:'biteCommand'};
        else if (selectors.some(p => p.value === 'biteInputs')) pendingSignal = {id:target.id, panel:'coatedBite'};
        else if (selectors.some(p => p.value === 'mouthOutlook')) pendingSignal = {id:target.id, panel:'mouthOutlook'};
        else if (selectors.some(p => p.value === 'mouthForecast')) pendingSignal = {id:target.id, panel:'mouthForecast'};
        else if (selectors.some(p => p.value === 'mealLesson')) pendingSignal = {id:target.id, panel:'mealLesson'};
        else if (selectors.some(p => p.value === 'oppositeTouch'))
          pendingSignal = {id:target.id, panel:'motorResponses'};
        else if (selectors.some(p => p.value === 'extraRenewal'))
          pendingSignal = {id:target.id, panel:target.massPoints.length===1?'cellRenewal':'cellSupport', renewal:true};
        else if (selectors.some(p => p.value === 'multiSense')) pendingSignal = {id:target.id, panel:'sensoryHistory'};
        else if (selectors.some(p => p.value === 'growthReturn')) pendingSignal = {id:target.id, growthReturn:true};
        revealSignal();
      }
    }
  });

  function showClock(value) {
    paused = value;
    $('renderOff').disabled = paused;
    $('renderOff').title = paused ? 'Press Play first to run without rendering' : 'Run without rendering';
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
  $('play').onclick = () => {
    if (token) return runnerAction(() => session.clock(paused));
    if (review && paused) return review.play();
    pause(!paused);
  };
  $('advance').onclick = () => {
    if (review) return review.step(1);
    if (token) return runnerAction(() => session.step());
    pause(true);
    if (world && viable()) session.step();
  };
  function describeSpeed(recording) {
    for (const b of $('speed').children) {
      const factor = parseInt(b.textContent, 10);
      b.title = recording
        ? 'Play up to ' + factor + (factor === 1 ? ' sample' : ' samples') + ' per second'
        : 'Target ' + Math.round(factor / DT) + ' ticks/s. Larger populations may run slower.';
    }
  }
  describeSpeed(false);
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
      if (review) return;
      if (dye.measuring) { dye.clear(); dirty = true; }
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
  const TRACE_LAYER = 11;
  const modes = ['Natural', 'Light', 'Nutrients', 'Currents', 'Diet', 'Dye', 'Depth', 'Ancestry', 'Descent', 'Abundance', 'Light & food', 'Food trace'];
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
      <span style="--dot:#bde978">Light</span><span style="--dot:#ffd376">Food + seeds</span>
      <span style="--dot:#ff8d78">Prey</span><span style="--dot:#9ba9bf">None yet</span></div>`,
    '', // Interactive dye key
    ramp('Shallow', 'Deep', '#084545', '#07071c'),
  ];
  keys[TRACE_LAYER] = `<div class="traceKey">
    <strong>Food trace in water</strong>
    <div class="traceRamp" role="img" aria-label="Concentration from zero to one, expanded at low values"></div>
    <div class="traceTicks"><span>0</span><span>0.01</span><span>0.1</span><span>1</span></div>
    <small>Plankton and remains leave a trail. It can drift past the food.</small>
    <button type="button" data-find-trace title="Follow a brain receiving different signals across its cells">Find contrast</button>
    <button type="button" data-find-change hidden title="Follow a cell reporting a rise or fall from its own recent exposure">Find change</button>
    <button type="button" data-find-turn title="Find a motor that responded to differences in food trace across the body">Find response</button>
  </div>`;
  $('layerKey').addEventListener('click', e => {
    if (layer !== TRACE_LAYER || !e.target.closest('[data-find-trace],[data-find-turn],[data-find-change]')) return;
    const turn = !!e.target.closest('[data-find-turn]');
    const change = !!e.target.closest('[data-find-change]');
    const ids = turn ? world.traceTurns : change ? world.traceChanges : world.traceBodies;
    if (change && !ids?.length) return notify(review ? 'No recorded change in this frame.' :
      'No recent change in exposure. Advance the world to sample more cells.');
    if (turn && !ids?.length) return notify('No recent change in thrust recorded for a brain with food trace memory.');
    if (!ids?.length) return notify(review ? 'No recorded contrast in this frame.' :
      'No measured contrast in this frame. Advance the world to sample more cells.');
    const b = world.living.get(ids[(ids.indexOf(selected?.id)+1) % ids.length]);
    pair.stop();
    select(b,true);
    pendingSignal = {id:b.id,panel:turn?'traceTurn':'membraneSignals',
      sense:turn ? null : change ? 'change' : 'trace'};
    revealSignal();
    dirty = true;
  });
  function showLayers(open) {
    $('layers').hidden = !open;
    $('viewMode').setAttribute('aria-expanded', String(open));
    $('layerKey').hidden = open || layer === 0;
  }
  $('viewMode').onclick = () => showLayers($('layers').hidden);
  let pendingCensus = false,
    currentPin;
  async function visitRecordedBody(index, id) {
    const player = review;
    if (!player) return;
    await player.seek(index);
    if (player !== review || player.index !== index) return;
    const specimen = world.living.get(id);
    if (!specimen) return notify('No sighting of #' + id + ' at this tick.');
    showLayer(0);
    select(specimen, true);
  }
  const album = familyAlbum({
    player: () => review, current: () => world, pause, visit: visitRecordedBody,
    refresh: () => { pendingPanel = true; dirty = true; },
  });
  const bites = bitePanel({
    current: () => world,
    track(a, b) {
      if (!world.living.has(a) || !world.living.has(b)) return notify('Both animals must be present at this tick.');
      pause(true);
      showLayer(0);
      pair.start(a, b);
      if (narrow.matches) togglePanel(false);
      dirty = true;
    },
    visit(id) {
      const b = world.living.get(id);
      if (!b) return notify('#' + id + ' is absent at this tick.');
      pause(true);
      showLayer(0);
      select(b, true);
    },
  });
  const feeding = feedingPanel({
    player: () => review, pause, visitBody: visitRecordedBody,
    active: () => page === 'overview' && paused && !document.body.classList.contains('hide-panel'),
    async visitPair(item, index) {
      const player = review;
      if (!player) return;
      pair.stop();
      await player.seek(index);
      if (player !== review || player.index !== index || page !== 'overview') return;
      if (!world.living.has(item.eater.id) || !world.living.has(item.predator.id))
        return notify('One of these relatives is absent from the sample.');
      showLayer(0);
      $('reviewId').value = '';
      pair.start(item.eater.id, item.predator.id, item);
      if (narrow.matches) togglePanel(false);
      dirty = true;
    },
  });
  const routes = recordedRoutes({
    player: () => review,
    pause, notify,
    showMap(recenter = true) {
      world.recordedTrace = routes.trace;
      $('layers').children[ROUTES_LAYER].hidden = false;
      showLayer(ROUTES_LAYER, recenter);
      if (!narrow.matches) togglePanel(true);
    },
    clearMap() {
      if (review && world.recordedTrace?.position) pair.stop();
      if (review) world.recordedTrace = null;
      $('layers').children[ROUTES_LAYER].hidden = true;
      if (layer === ROUTES_LAYER) showLayer(0);
      dirty = true;
    },
    visit: visitRecordedBody,
    async compare(index, ids, roles) {
      const player = review, trace = routes.trace;
      if (!player) return;
      pair.stop();
      await player.seek(index);
      if (player !== review || player.index !== index || trace !== routes.trace || !trace.tissueMode) return;
      if (!ids.every(id => world.living.has(id))) return;
      setPage('overview');
      showLayer(0);
      $('reviewId').value = '';
      pair.start(ids[0], ids[1], null, roles);
      if (narrow.matches) togglePanel(false);
      dirty = true;
    },
  });
  const canCensus = () => review ? world.ancestryTick != null : session?.supportsAncestry;
  function showLayer(i, fromPanel = false) {
    if (i === DYE_LAYER && world?.dyes === false) return;
    if (i === TRACE_LAYER && !(world?.rules >= TRACE_RULES)) return;
    const ancestry = i === CENSUS_LAYER;
    if (ancestry && !canCensus()) return;
    const descent = i === ROUTES_LAYER;
    if (descent && !routes.trace) return;
    const heat = i === ABUNDANCE_LAYER;
    // These layers can reuse the latest relief between terrain updates.
    if (token && !session?.layerReady(heat || ancestry || i === 6, () => showLayer(i, fromPanel))) {
      // Keep rendering and sampling the previous layer until the new maps arrive.
      showLayers(false);
      $('viewMode').setAttribute('aria-busy', 'true');
      $('viewMode').setAttribute('aria-label', 'View layers. Loading ' + modes[i]);
      $('viewMode').title = 'Loading ' + modes[i] + '…';
      return;
    }
    $('viewMode').removeAttribute('aria-busy');
    $('viewMode').setAttribute('aria-label', 'View layers');
    $('viewMode').removeAttribute('title');
    const fit = (descent || ancestry || heat) && (layer !== i || fromPanel);
    layer = i;
    if (i !== 0 && (pinnedPart === 'coats' || pinnedPart === SUPPORT_PIN)) pinnedPart = null;
    $('hover').hidden = true;
    abundance.close();
    dye.close();
    nutrients.close();
    if (heat || i === LIGHT_FOOD_LAYER) abundance.open(i,world?.rules);
    else if (i === DYE_LAYER) dye.open();
    else if (i === NUTRIENT_LAYER || i === CURRENT_LAYER) nutrients.open(keys[i], i);
    else $('layerKey').innerHTML = ancestry ? censusKey(world.ancestryTick) : descent ? routeKey(routes.trace) : keys[i];
    if (i === TRACE_LAYER) syncTraceFinder();
    $('viewMode').querySelector('span').textContent = modes[i];
    $('censusPanel').hidden = !ancestry;
    $('regionalMap').hidden = ancestry || !canCensus();
    for (const [j, button] of [...$('layers').querySelectorAll('button')].entries())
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
  $('layers').insertAdjacentHTML('beforeend',
    '<label id="biteOption" class="bite-option" hidden><input id="biteToggle" type="checkbox" checked> Bite feedback</label>' +
    '<label id="sightOption" class="bite-option" hidden><input id="sightToggle" type="checkbox" checked> Eye bearings and steering targets</label>');
  const sightToggle = $('sightToggle');
  sightToggle.onchange = () => { dirty = true; };
  const biteToggle = $('biteToggle');
  biteToggle.onchange = () => { dirty = true; };
  const watches = watchCycle({
    current: () => world, notify,
    follow(id, row) {
      if (layer !== 0) showLayer(0);
      if (id === 'watchPursuit' || id === 'watchChase') {
        const chase = id === 'watchChase';
        const target = world.living.get(row.id);
        sightToggle.checked = true;
        if (chase) biteToggle.checked = true;
        select(target, true);
        camera.focus(target, chase ? 'chase' : 'pursuit', row.distance);
      } else if (id === 'watchClasp') {
        watchGrip(world.living.get(row.a), row.b);
      } else if (id === 'watchSplit') {
        select(world.living.get(row.id), true);
        pendingSignal = {id:row.id, panel:'recentSplit'};
        revealSignal();
      } else if (id === 'watchBite' || id === 'watchChemistry') {
        pinnedPart = null;
        following = false;
        if (id === 'watchBite') {
          biteToggle.checked = true;
          pair.start(row.a, row.b);
        } else pair.startChemistry(row.a, row.b);
      } else {
        const target = world.living.get(row.id);
        select(target, true);
        if (id === 'pushing') camera.focus(target, 'part');
      }
      if (narrow.matches) togglePanel(false);
      dirty = true;
    },
    stop() {
      pair.stop();
      following = false;
      if (page !== 'overview') setPage('overview');
      if (narrow.matches) togglePanel(true);
      dirty = pendingPanel = true;
    },
  });
  $('layers').children[CENSUS_LAYER].hidden = true;
  $('layers').children[ROUTES_LAYER].hidden = true;
  $('layers').children[TRACE_LAYER].hidden = true;
  $('regionalMap').onclick = () => showLayer(CENSUS_LAYER, true);
  $('details').addEventListener('click', (e) => {
    const toggle = e.target.closest('[data-support-mark]');
    if (toggle || (pinnedPart === SUPPORT_PIN && e.target.closest('[data-support-cell],[data-support-step],[data-support-reset]'))) {
      const clear = toggle && pinnedPart === SUPPORT_PIN;
      support = clear ? null : markSupport(world, selected, $('cellSupport'));
      if (support) {
        pinnedPart = SUPPORT_PIN;
        if (toggle) {
          pair.stop();
          if (layer !== 0) showLayer(0);
          following = true;
          camera.focus(selected, 'part');
          if (narrow.matches) togglePanel(false, true);
        }
      } else {
        if (pinnedPart === SUPPORT_PIN) pinnedPart = null;
        if (!clear) notify('The cell layout changed. Pick a cell in the new diagram.');
      }
      if (toggle) toggle.setAttribute('aria-pressed', String(!!support));
      dirty = true;
    }
    if (e.target.closest('[data-sensor],[data-step-cell],[data-sense]')) dirty=true;
    if (e.target.closest('[data-show-trace]')) showLayer(TRACE_LAYER, true);
    if (e.target.closest('[data-show-census]')) showLayer(CENSUS_LAYER, true);
  });
  function syncTraceFinder() {
    for (const finder of $('layerKey').querySelectorAll('[data-find-change],[data-find-trace],[data-find-turn]'))
      finder.hidden = usesRhythm(world.controller) || (finder.hasAttribute('data-find-change') && !(world.rules >= CHANGE_RULES));
  }
  function showCensusState(reset) {
    if (reset && layer === TRACE_LAYER) syncTraceFinder();
    const traceAvailable = world.rules >= TRACE_RULES;
    $('layers').children[TRACE_LAYER].hidden = !traceAvailable;
    if (!traceAvailable && layer === TRACE_LAYER) showLayer(0);
    const available = canCensus();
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
    if (review || pendingCensus || !world || !session.supportsAncestry) return;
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
    if (review || pendingCensus || world?.ancestryTick == null) return;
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
    basin: 'Dense starting population. Broad sunlit water and gentle currents can support one large, crowded community.',
    archipelago: 'Rocky coves shelter some shoals. Open channels cross deep water between feeding grounds. Ridges rise and sink over generations.',
    tidelands: 'Swim through channels or crawl ashore. Feet push against the ground. Grippers hold while muscles pull. Coating limits water loss. Plankton grows in the sea.',
    twilight: 'Dim water favors organisms that can forage for food.',
    rapids: 'Strong currents carry organisms away from their feeding grounds.',
  };
  const ordinarySizeHint = $('worldSizeHint').textContent;
  function showSizeHint() {
    $('worldSizeHint').textContent = Number($('worldSize').value) >= 32
      ? 'Experimental. A 32× world starts with 11,264 organisms. It can take several gigabytes of memory and run at only a few ticks per second. Save your current world before starting.'
      : ordinarySizeHint;
  }
  $('worldSize').onchange = showSizeHint;
  function showSizes(selected) {
    const preset = $('preset').value;
    $('presetText').textContent = descriptions[preset];
    const scales = browserScales(preset);
    selected = Math.min(selected, scales.at(-1));
    $('worldSize').replaceChildren(...scales.map((n) => {
      const d = dimensions(n, undefined, preset);
      const text = n + '×  ·  ' + d.width.toLocaleString() + ' × ' + d.height.toLocaleString() +
        ' · ' + d.founders.toLocaleString() + ' organisms';
      return new Option(text, String(n), false, n === selected);
    }));
    showSizeHint();
  }
  const planInputs = [...$('bodyPlans').querySelectorAll('input[name="plan"]')];
  function selectedPlans() {
    return planInputs.filter(box => box.checked).map(box => box.value);
  }
  $('bodyPlans').onchange = () => {
    planInputs[0].setCustomValidity(selectedPlans().length ? '' : 'Choose at least one body plan.');
  };
  $('choosePlans').hidden = !!token;
  $('choosePlans').onclick = () => {
    newDialog(false);
    if ($('newWorld').open) planInputs[0].focus();
  };
  function newDialog(randomize) {
    if (review || token || !world) return;
    $('seed').value = world.seed;
    $('preset').value = world.habitat;
    $('bodyScale').value = String(world.bodyScale ?? 1);
    $('controller').value = world.controller ?? 'neural';
    $('allowDyes').checked = world.dyes !== false;
    $('allowFieldOrgans').checked = world.rules >= FIELD_ORGAN_RULES && world.fieldOrgans === true;
    $('startFloor').checked = world.planFloor?.enabled ?? true;
    for (const input of planInputs) input.checked = world.planKinds?.includes(input.value) ?? true;
    planInputs[0].setCustomValidity('');
    $('spawnEyes').checked = world.spawnEyes ?? world.rules < EYE_SPAWN_RULES;
    updateControllerHint();
    $('repeat').checked = world.fluid.backend === 'CPU';
    $('parallel').checked = launch.parallel;
    updateParallelOption();
    showSizes(world.scale);
    if (randomize) $('shuffle').click();
    $('newWorld').showModal();
    syncClock();
  }
  $('preset').onchange = () => showSizes(Number($('worldSize').value));
  function updateControllerHint() {
    const hints = {
      adaptive: 'Movement follows an inherited rhythm. Whether a brain develops and how strongly it steers can both evolve.',
      genetic: 'Creatures steer by inherited responses to their surroundings. They evolve across generations without neurons or lifetime learning.',
      neural: 'A neural network learns from experience and controls movement. Losing the brain stops active propulsion.',
    };
    $('controllerHint').textContent = hints[$('controller').value];
  }
  $('controller').onchange = updateControllerHint;
  function updateParallelOption() {
    $('parallelOption').hidden = !canUseWorkers || $('repeat').checked;
  }
  $('repeat').onchange = updateParallelOption;
  $('shuffle').onclick = () => ($('seed').value = crypto.getRandomValues(new Uint32Array(1))[0]);
  $('habitat').onclick = $('restart').onclick = () => newDialog(false);
  $('reseed').onclick = () => newDialog(true);
  $('gpuTest').hidden = !!source || !navigator.gpu;
  $('newForm').onsubmit = async (e) => {
    e.preventDefault();
    const planKinds = selectedPlans();
    if (!planKinds.length) {
      planInputs[0].setCustomValidity('Choose at least one body plan.');
      planInputs[0].reportValidity();
      return;
    }
    const url = new URL(location.href);
    url.searchParams.delete('paused');
    url.searchParams.delete('follow');
    url.searchParams.set('size', $('worldSize').value);
    url.searchParams.set('habitat', $('preset').value);
    url.searchParams.set('seed', $('seed').value);
    if (e.submitter === $('openGpuPreview')) {
      const preview = new URL(url.pathname, url);
      for (const key of ['habitat', 'size', 'seed']) preview.searchParams.set(key, url.searchParams.get(key));
      preview.searchParams.set('gpu', 'resident');
      writeBrowserLaunch(preview.searchParams, {
        bodyScale:Number($('bodyScale').value), planKinds, controller:'genetic', gpu:true, parallel:true,
      });
      window.open(preview.href, '_blank', 'noopener');
      return;
    }
    writeBrowserLaunch(url.searchParams, {
      controller: $('controller').value,
      bodyScale: Number($('bodyScale').value),
      spawnEyes: $('spawnEyes').checked,
      dyes: $('allowDyes').checked,
      fieldOrgans: $('allowFieldOrgans').checked,
      planKinds,
      planFloorEnabled: $('startFloor').checked,
      gpu: !$('repeat').checked,
      parallel: $('parallelOption').hidden || $('parallel').checked,
    });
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
    ['#ffd376', 'Gold ring · mouth for plankton and remains'],
    ['#ff8d78', 'Red disk · fang for biting live prey'],
    ['#e0ffff', 'Dark pupil · senses food or other bodies'],
    ['#a18bff', 'Purple core · neural tissue'],
    ['#62e3f1', 'Waving thread · pushes on the water'],
  ]
    .map(([c, name]) => '<div class="swatch" style="--tone:' + c + '"><i></i>' + name + '</div>')
    .join('');
  const showWashStory = setupWashStory($('washStory'),syncClock);
  $('guideWash').onclick = showWashStory;
  const showThornReplay = setupThornReplay($('thornReplay'),syncClock);
  $('guideThorn').onclick = showThornReplay;
  $('washThorn').onclick = showThornReplay;
  const showWashContrast = setupWashContrast($('washContrast'),syncClock);
  $('guideContrast').onclick = showWashContrast;
  const showExchange = setupExchangeReplay($('exchangeReplay'),syncClock);
  $('guideExchange').onclick = showExchange;
  $('washExchange').onclick = showExchange;
  $('guideBirth').onclick = async () => {
    const dialog=$('birthReplay'), message=dialog.querySelector('[data-message]');
    dialog.showModal();
    syncClock();
    dialog.scrollTop=0;
    dialog.querySelector('[data-study]').hidden=true;
    message.hidden=false;
    message.textContent='Opening recording…';
    try {
      const {showBirth}=await import('./birthReplay.mjs');
      if(dialog.open)await showBirth(dialog);
    } catch {
      message.textContent='Could not load the birth recording. Close and reopen it to retry.';
    }
  };
  $('washNext').onclick = () => {
    $('washStory').close();
    return showWashContrast();
  };
  $('guideSeeds').onclick = setupSeedStory($('seedStory'),syncClock);
  $('guideFoodReplay').onclick = setupFoodReplay($('foodReplay'),syncClock);
  $('guidePull').onclick = setupPullReplay($('pullReplay'),syncClock);
  $('guideAngle').onclick = setupAngleReplay($('angleReplay'),syncClock);
  $('guide').onclick = () => {
    $('shoreGuide').hidden = !world?.fluid.land;
    $('footGuide').hidden = !supportsFeet(world);
    $('touchGuide').hidden = !(world?.rules >= TOUCH_RULES && usesRhythm(world?.controller));
    $('adaptiveGuide').hidden = world?.controller !== 'adaptive';
    $('geneticGuide').hidden = world?.controller !== 'genetic';
    $('system').textContent = world
      ? 'Rules ' + world.rules + '   /   Flow · ' +
        world.fluid.backend +
        '   /   Display · ' +
        renderer.backend +
        '   /   60 ticks per simulated second'
      : 'Starting…';
    $('help').showModal();
    syncClock();
  };
  document.querySelectorAll('dialog:not(#runningWorld)').forEach((d) => {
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
    if (watches.active && (e.key === '[' || e.key === ']')) {
      e.preventDefault();
      if (!e.repeat) watches.step(e.key === ']' ? 1 : -1);
      return;
    }
    if (e.key === ' ') {
      if (e.target.closest('.watch-row, #watchNav, #shoreLife')) return;
      e.preventDefault();
      if (!e.repeat) $('play').click();
    }
    if (e.key === '.') $('advance').click();
    if (e.key === '0') camera.reset(true);
    if (e.key === 'Escape') {
      if (!$('layers').hidden) {
        showLayers(false);
        $('viewMode').focus({ preventScroll: true });
      } else if (dye.measuring) { dye.clear(); dirty = true; }
      else if (watches.active) watches.close();
      else select(null);
    }
    if (review && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      review.step(e.key === 'ArrowRight' ? 1 : -1);
    }
    if (!review && /^[1-4]$/.test(e.key)) $('tools').children[Number(e.key) - 1].click();
  });

  // The viewer only draws complete snapshots. Camera gestures never wait
  // for a physics step, a fluid readback or the simulation clock.
  function viable() {
    return world.population.length || world.planFloor?.enabled || world.dispersal.motes.some((m) => m.kind === 'seed');
  }
  // The counter runs independently of the camera. Never request geometry
  // while the user has explicitly switched the display off, even on focus.
  const running = $('runningWorld');
  let animation, progressTimer, pollVersion = 0, resetMeter = false;
  const tabNote = $('runningNote').textContent;
  function counters({ tick, population, rate }) {
    $('runningTime').textContent = clock(tick);
    $('runningTick').textContent = 'Tick ' + tick.toLocaleString();
    $('runningCount').textContent = population.toLocaleString();
    $('runningRate').textContent = rate > 0 ? rate.toFixed(1) : '…';
  }
  function openCounter(meta) {
    $('runningName').textContent = habitats[meta.habitat].name + ' ' + meta.scale + '×' + (meta.bodyScale === .5 ? ' · Half-size creatures' : '') + ' · Seed ' + meta.seed;
    $('runningTitle').textContent = 'Running without rendering';
    $('runningNote').textContent = tabNote;
    counters(meta);
    running.showModal();
    cancelAnimationFrame(animation);
  }
  const background = backgroundRun({
    open: openCounter, counters,
    async capture() {
      showClock(true);
      await syncClock();
      const state = await session.progress();
      if (state.playing || state.tick !== world.tick) throw Error('Could not pause the world.');
      const saved = await session.writeRecovery();
      recovery.event(saved);
      const meta = { ...state, speed, seed:world.seed, habitat:world.habitat, scale:world.scale,
        ...(world.rules >= EYE_SPAWN_RULES && {spawnEyes:world.spawnEyes}),
        ...featureRecord(world),
        ...(world.bodyScale === .5 && {bodyScale:world.bodyScale}), rules:world.rules, backend:world.fluid.backend, recovery:!!saved.active,
        selected:selected?.id, following };
      counters(meta);
      const file = await session.save(fraction => {
        $('runningNote').textContent = 'Preparing the world · ' + Math.floor(100 * fraction) + '%';
      });
      return { file, meta };
    },
    retire() {
      // The launcher now owns the advancing world and a complete disk save.
      // Free the original simulation heap, GPU device and helper threads.
      session?.close();
      session = null;
    },
    async install(file, meta, tick) {
      const prior = session;
      const next = openSession(source, receiveFrame, reportError, recovery.event);
      const sameView = !!world;
      session = next; // The reset packet arrives before the load acknowledgement.
      try {
        await next.resumeLocal(file, { ...meta, start:meta.tick, tick }, canUseWorkers && launch.parallel,
          fraction => { $('runningNote').textContent = 'Restoring the world · ' + Math.floor(100 * fraction) + '%'; });
      } catch (error) {
        next.close();
        session = prior;
        throw error;
      }
      prior?.close();
      lastRequest = 0;
      showClock(true);
      $('engine').dataset.state = 'paused';
      if (!sameView) {
        camera.setWorld(world);
        if (hasShelves(world.habitat)) camera.reset(true);
      }
      $('seedLabel').textContent = 'Seed ' + world.seed;
      $('habitatName').textContent = habitats[world.habitat].name;
      $('worldScale').textContent = world.scale + '×';
      $('habitat').title = world.width + ' × ' + world.height + ' · Change habitat or world size';
      $('extinct').hidden = $('status').hidden = true;
      speed = [1,2,4].includes(meta.speed) ? meta.speed : 1;
      for (const button of $('speed').children)
        button.setAttribute('aria-pressed', String(parseInt(button.textContent, 10) === speed));
      selected = world.living.get(meta.selected) ?? null;
      following = !!selected && meta.following;
      pinnedPart = null;
      if (selected) {
        inspect(selected.id);
        if (!sameView) setPage('details');
      } else if (page === 'details') setPage('overview');
      tune(world);
      recovery.reset();
      if (meta.recovery) {
        try { recovery.event(await session.enableRecovery()); }
        catch { notify('The world returned, but browser recovery could not restart.', 9000); }
      }
    },
    finish(stop, warning) {
      running.close();
      pause(stop);
      if (warning) notify(warning, 12000);
    },
    fallback(reason) {
      $('runningTitle').textContent = 'Running in this tab';
      $('runningNote').textContent = reason + ' ' + tabNote;
      pause(false);
      visibility();
    },
  });
  function visibility() {
    if (background.active) return background.visibility();
    session?.display(!running.open && !review && !document.hidden);
    clearTimeout(progressTimer);
    const version = ++pollVersion;
    if (!running.open || document.hidden) return;
    let prior;
    $('runningRate').textContent = '…';
    async function poll() {
      const sample = await session.progress();
      if (version !== pollVersion || !running.open) return;
      if (!sample.playing || !sample.viable) {
        running.close();
        return;
      }
      const now = performance.now();
      $('runningTime').textContent = clock(sample.tick);
      $('runningTick').textContent = 'Tick ' + sample.tick.toLocaleString();
      $('runningCount').textContent = sample.population.toLocaleString();
      if (prior) $('runningRate').textContent = ((sample.tick - prior.tick) * 1000 / (now - prior.time)).toFixed(1);
      prior = { tick: sample.tick, time: now };
      progressTimer = setTimeout(() => poll().catch(reportError), 1000);
    }
    poll().catch(reportError);
  }
  $('renderOff').onclick = () => {
    if (!session || token || review || paused || !world || !viable() || running.open) return;
    openCounter({ habitat:world.habitat, scale:world.scale, seed:world.seed, tick:world.tick, population:world.population.length });
    if (background.available) return background.start();
    visibility();
  };
  $('renderOn').onclick = () => background.active ? background.returnToViewer(false) : running.close();
  $('pauseReturn').onclick = () => {
    if (background.active) return background.returnToViewer(true);
    pause(true);
    running.close();
  };
  running.onclose = () => {
    if (running.open) return;
    visibility();
    resetMeter = true;
    rate = undefined;
    dirty = true;
    cancelAnimationFrame(animation);
    animation = requestAnimationFrame(frame);
  };
  function frame(timestamp) {
    if (!review) drawFrame(timestamp);
    else {
      try {
        drawFrame(timestamp);
      } catch {
        // A malformed observation must never strand a paused simulation.
        leaveRecording();
        notify('This recording contains an unreadable observation. Returned to the paused world.', 6000);
      }
    }
    animation = requestAnimationFrame(frame);
  }
  function drawFrame(timestamp) {
    if (review && !paused && !document.hidden && !document.querySelector('dialog[open]'))
      review.advance(timestamp, speed);
    if (!viable()) {
      if (!review && !token && !paused) pause(true);
      $('extinct').hidden = false;
    } else if (!$('extinct').hidden) $('extinct').hidden = true;
    if (pinnedPart === SUPPORT_PIN && (pair.active || !matchesSupport(world, selected, support))) {
      pinnedPart = null;
      dirty = true;
    }
    if (support && pinnedPart !== SUPPORT_PIN) {
      support = null;
      // A narrow inspector may have folded before the next details paint.
      $('cellSupport')?.querySelector('[data-support-mark]')?.setAttribute('aria-pressed', 'false');
    }
    const showBites = layer === 0 && biteToggle.checked && !pinnedPart;
    const biteId = world.living.has(selected?.id) ? selected.id : null;
    const watchingThree = !!pair.trio;
    if (pair.active && !pair.update(world, camera, showBites)) {
      if (watchingThree) pendingPanel = true;
      if (watchingThree) notify(review ? 'This sample does not connect all three organisms.' :
        'Tracking ended when the three organisms lost contact.');
      else notify(review ? 'This sample does not contain both neighbors.' : 'Tracking ended when one of the neighbors died.');
    }
    const focus = showSelection();
    islets.draw(world, camera, page === 'overview' && !pair.active);
    const mapPin = pinnedPart === 'journey' || pinnedPart === 'life-path';
    plotJourney(world, selected, camera, mapPin && world.living.has(selected?.id) && pinnedPart, trailAge);
    const waterOnly = (layer === DYE_LAYER && dye.overview) || (layer === NUTRIENT_LAYER && nutrients.overview);
    // Idle frames need no draw call unless the camera, fields or layer changed.
    const key = [
      world.version,
      biteId,
      pair.bitePair?.a,
      pair.bitePair?.b,
      pair.chemistryPair?.a,
      pair.chemistryPair?.b,
      pair.chemistryPair?.grip,
      pair.trio?.trioIds,
      pair.fieldPair?.a,
      pair.fieldPair?.b,
      pair.active,
      focus?.id,
      pinnedPart,
      camera.view.x,
      camera.view.y,
      camera.view.z,
      camera.view.w,
      camera.view.h,
      layer,
      abundance.group,
      dye.boost,
      waterOnly,
    ].join();
    if (dirty || frame.drawn !== key) {
      const trace = layer === ROUTES_LAYER ? routes.trace : null;
      if (waterOnly) $('hover').hidden = true;
      const feedback = showBites && (!pair.active || !!pair.bitePair);
      const lights = feedback ? biteLights(world.tick, world.biteFlow, reduceBites.matches, pair.bitePair) : null;
      renderer.draw(world, camera.view, trace ? CENSUS_LAYER : layer, focus, pinnedPart, trace, abundance.group, dye.boost, waterOnly, lights);
      if (layer === DYE_LAYER && !world.waterOmitted) dye.update();
      if (layer === NUTRIENT_LAYER || layer === CURRENT_LAYER) nutrients.update();
      if (layer === ABUNDANCE_LAYER || layer === LIGHT_FOOD_LAYER) abundance.update(world, camera);
      // The live worker reuses body objects. A recording replaces them on
      // every seek, but the organism ID is stable within that one run.
      const traceOwner = review ? focus?.id : focus;
      plotHinge(world, focus, pinnedPart, traceOwner);
      plotSite(world, focus, pinnedPart);
      plotFeeding(world, focus, pinnedPart);
      plotResponse(world, focus, pinnedPart, traceOwner);
      if (world.branchLosses || !splitLayer.hidden)
        plotSplits(splitLayer, layer === 0 && !pinnedPart && !pair.active ? world : null,
          camera.view, focus, reduceBites.matches);
      if (support || !supportLayer.hidden) plotSupport(supportLayer, world, camera.view, focus, support);
      drawGrid(world, camera.view, layer === CENSUS_LAYER || !!trace);
      const showSight = sightToggle.checked && !pair.active && !pinnedPart && (layer === 0 || layer === LIGHT_FOOD_LAYER);
      plotVision(world, camera.view, showSight ? focus : null,
        layer === TRACE_LAYER && !pinnedPart ? focus : null, layer === TRACE_LAYER ? $('membraneSignals')?.dataset : null,
        showSight && following ? selected : undefined);
      const partners = pair.trio ?? pair.fieldPair ?? pair.chemistryPair;
      const contacts = !pair.active || !!partners || !!pair.bitePair;
      plotBites(world, camera.view, feedback, biteId, pair.bitePair, layer===0 && !pinnedPart && contacts,
        partners,showBites && contacts);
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
      $('regionHere').textContent = placeName(world, camera.view);
      const panelVisible = !document.body.classList.contains('hide-panel');
      if (panelVisible && page !== 'details') paintFloor(!!token && !connected);
      paintEpoch(world, panelVisible && page === 'tune', camera.view, panelVisible && page === 'overview');
      const helpers = review ? null : world.fluid.helpers;
      const count = helpers ? helpers.drift + Number(helpers.flow) : 0;
      $('engine').textContent = review ? 'Recording · ' + (paused ? 'Paused' : speed + '×') :
        world.fluid.backend +
        (count ? ' · +' + count + (count === 1 ? ' worker' : ' workers') : '') +
        ' · ' +
        (token && !connected
          ? 'Disconnected'
          : paused
            ? $('engine').dataset.state === 'pending'
              ? 'Pausing…'
              : 'Paused'
            : rate !== undefined
              ? rate.toFixed(1) + ' ticks/s' + (token ? '' : ' · target ' + Math.round(speed / DT))
              : 'Running');
      watches.refresh(page === 'overview' && !document.body.classList.contains('hide-panel'));
      if (
        !document.body.classList.contains('hide-panel') &&
        (dirty || pendingPanel) &&
        !document.querySelector('aside :active, .scroll button:focus-visible:not(.watch-row button, #censusPanel button, #ranges button, #places button, #islets button, #epochReturns button, #membraneSignals button, #cellSupport button, #energyTrail button, #watchGrain, [data-seed-meal], [data-grip-trio], [data-segment])')
      ) {
        pendingPanel = false;
        if (page === 'overview') {
          overview(world, camera.view);
          bites.refresh();
          ranges.refresh(world);
          places.refresh();
          islets.refresh();
          if (layer === CENSUS_LAYER) refreshCensus(world, camera.view);
        }
        if (page === 'details') {
          while (trail.length && !world.living.has(trail.at(-1))) trail.pop();
          renderDetails();
          revealSignal();
        }
      }
      lastPaint = timestamp;
      dirty = false;
    }
  }

  function fileSummary() {
    $('fileSummary').textContent =
      habitats[world.habitat].name +
      ' · ' +
      world.width +
      ' × ' +
      world.height +
      (world.bodyScale === .5 ? ' · Half-size creatures' : '') +
      ' · ' +
      world.population.length.toLocaleString() +
      ' living · tick ' +
      world.tick.toLocaleString() +
      ' · ' +
      world.fluid.backend +
      ' · ' + controllerNames[world.controller ?? 'neural'] +
      (world.rules >= EYE_SPAWN_RULES ? (world.spawnEyes ? ' · Eyes allowed' : ' · Eyes off') : '') +
      (world.rules >= FEATURE_RULES ? (world.dyes === false ? ' · Dyes off' : ' · Dyes allowed') : '') +
      (world.rules >= FIELD_ORGAN_RULES ?
        (world.fieldOrgans === false ? ' · Attractors & repulsors off' : ' · Attractors & repulsors allowed') : '') +
      (world.rules ? ' · rules ' + world.rules : '');
  }
  $('archive').onclick = async () => {
    if (review) return leaveRecording();
    if (!world) return;
    fileSummary();
    $('fileStatus').textContent = '';
    $('writeWorld').disabled = true;
    $('openReview').disabled = true;
    $('openRegional').disabled = $('openEpochs').disabled = $('openWorld').disabled = true;
    $('files').showModal();
    await syncClock();
    fileSummary();
    $('writeWorld').disabled = false;
    $('openRegional').disabled = $('openEpochs').disabled = $('openWorld').disabled = !!token;
    $('openReview').disabled = !!token;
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
      const climate = world.rules >= REGIONAL_RULES ? '-regional' : world.epochOrigin !== undefined ? '-epochs' : '';
      const tag = (world.controller ? '-' + world.controller : '') + climate + (world.bodyScale === .5 ? '-half' : '');
      const name = 'neurogenesis-' + world.seed + tag + '-tick-' + world.tick + '.ngz';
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
  $('openRegional').onclick = () => $('regionalFile').click();
  $('openEpochs').onclick = () => $('epochFile').click();
  $('loadFile').onchange = () => loadWorld($('loadFile'), false);
  $('regionalFile').onchange = () => loadWorld($('regionalFile'), 'regional');
  $('epochFile').onchange = () => loadWorld($('epochFile'), true);
  function loadWorld(input, startEpochs) {
    if (token) return;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    fileJob('Loading', async (progress) => {
      await recovery.beforeReplace();
      await session.load(file, progress, startEpochs);
      recovery.reset();
      restored(startEpochs === 'regional' ? 'Regional copy at ' : startEpochs ? 'Epochs begin at ' : undefined);
    });
  }

  $('openReview').onclick = () => $('reviewFile').click();
  $('reviewFile').onchange = () => {
    const files = [...$('reviewFile').files];
    $('reviewFile').value = '';
    if (!files.length || token || review) return;
    fileJob('Opening recording', async (progress) => {
      await syncClock();
      const source = await openRecordings(files);
      progress(0.15);
      const first = await source.frame(0);
      progress(1);
      // Only switch after the directory and first frame have decoded.
      // The worker owns its original world for the whole review.
      liveWorld = world;
      liveSpeed = speed;
      session.display(false);
      $('tools').firstElementChild.click();
      review = reviewPlayer(source, first, {
        present: presentSample, pause, notify, refresh: () => { dirty = pendingPanel = true; },
      });
      $('speed').firstElementChild.click();
      recordingControls(true);
      presentSample(first.view, true);
      $('files').close();
    });
  };
  $('liveFind').onsubmit = $('reviewFind').onsubmit = (event) => {
    event.preventDefault();
    if (!world || (!review && event.currentTarget === $('reviewFind'))) return;
    const input = event.currentTarget.querySelector('input');
    const value = input.value.trim().replace(/^#\s*/, '');
    const body = /^\d+$/.test(value) && world.living.get(Number(value));
    if (!body) return notify('No organism with that ID at tick ' + world.tick.toLocaleString() + '.');
    if (review) pause(true);
    input.blur();
    select(body, true);
  };
  function recordingControls(open) {
    feeding.open(open ? review.source : null);
    document.body.classList.toggle('reviewing', open);
    $('reviewControls').hidden = !open;
    $('reviewId').value = '';
    $('habitat').disabled = open;
    const button = $('archive');
    button.innerHTML = icon(open ? 'close' : 'folder') + '<span>' + (open ? 'Close recording' : 'Worlds') + '</span>';
    button.title = open ? 'Close recording and return to the paused world' : 'Save or load a world';
    button.setAttribute('aria-label', button.title);
    describeSpeed(open);
    $('speed').setAttribute('aria-label', open ? 'Playback speed' : 'Simulation speed');
    $('status').hidden = true;
    reviewTarget = null;
    showClock(true);
  }
  function presentSample(next, reset = false) {
    // A pending click belongs to the chosen recording sample only.
    if (pendingSignal?.grain || pendingSignal?.meals) pendingSignal = undefined;
    // Live packet versions are positive. Every independently decoded sample
    // needs a distinct field cache key, including on a backwards seek.
    next.version = --sampleVersion;
    next.recorded = true;
    next.recordedTrace = routes.trace;
    next.albumTarget = album.target;
    routes.refresh(review.index);
    feeding.refresh(review.index);
    installFrame(next, reset);
    $('extinct').hidden = true;
    dirty = true;
    if (reset) {
      setPage('overview');
      camera.setWorld(world);
      camera.reset(true);
      $('seedLabel').textContent = 'Seed ' + world.seed;
      $('habitatName').textContent = 'Recording';
      $('worldScale').textContent = world.scale + '×';
      $('habitat').title = habitats[world.habitat].name + ' · ' + world.width + ' × ' + world.height;
      if (narrow.matches) togglePanel(false);
    } else if (reviewTarget != null) {
      selected = world.living.get(reviewTarget) ?? null;
      if (selected) {
        $('status').hidden = true;
        review.inspect(selected.id);
      } else {
        pinnedPart = null;
        if (page === 'details') notify('#' + reviewTarget + ' is absent at tick ' + world.tick.toLocaleString() + '.');
      }
    }
  }
  function leaveRecording() {
    album.clear();
    routes.clear();
    review.close();
    review = null;
    recordingControls(false);
    installFrame(liveWorld, true);
    liveWorld = null;
    session.display(!document.hidden);
    [...$('speed').children].find((button) => parseInt(button.textContent, 10) === liveSpeed).click();
    restored('Returned to ');
  }

  function restored(prefix = 'Restored ') {
    selected = null;
    following = false;
    camera.setWorld(world);
    if (hasShelves(world.habitat)) camera.reset(true);
    $('seedLabel').textContent = 'Seed ' + world.seed;
    $('habitatName').textContent = habitats[world.habitat].name;
    $('worldScale').textContent = world.scale + '×';
    $('habitat').title = world.width + ' × ' + world.height + ' · Change habitat or world size';
    $('extinct').hidden = true;
    setPage('overview');
    tune(world);
    pause(true);
    $('files').close();
    notify(prefix + 'tick ' + world.tick.toLocaleString(), 3000);
  }

  const recovery = token ? null : recoveryPanel({ session: () => session, fileJob, restored, notify });

  function receiveFrame(next, reset) {
    if (resetMeter) {
      meterStart = performance.now();
      meterTick = next.tick;
      resetMeter = false;
    }
    next.canCompare = !token && next.rules >= OPENING_RULES && typeof Worker === 'function';
    if (review) liveWorld = next;
    else installFrame(next, reset);
  }
  // The live worker reuses its view object when a crossing survey starts.
  let arrivalOptions, dimSightOption, dyeOption, fieldOption, mixedEyesOption, splitSightOption, seenMealOption, bearingShiftOption, uptakeShiftOption, pressureShiftOption, slipOption, mapChangeOptions, lessonOption, grainOption, biteInputOption, biteCommandOption, multiSenseOption;
  let affinityOption, linkOption, touchOption, feedingTestOptions, renewalOption, extraRenewalOption, advancedBudOption, sequenceOption, tipSupportOption, mountedOption, returnOption, lateOption, controllerOption;
  function installFrame(next, reset) {
    if (reset || !world) $('bodyScaleLabel').hidden = next.bodyScale !== .5;
    if (reset || next.passages) startingPassages = false;
    next.canStartPassages = canStartPassages(next);
    const arrivals = next.hasArrivals ?? typeof next.bankArrival === 'function';
    const dimSight = next.spawnEyes !== false && (next.hasDimSight ?? next.rules >= RECEPTOR_RULES);
    const affinity = next.dyes !== false && (next.hasAffinity ?? next.rules >= AFFINITY_RULES);
    const links = next.hasLinkTissue ?? next.rules >= LINK_RULES;
    const chemistry = next.dyes !== false && (next.hasChemistry ?? next.rules >= DYE_CHEMISTRY_RULES);
    const fields = next.fieldOrgans !== false && next.rules >= FIELD_VIEW_RULES;
    $('layers').children[DYE_LAYER].hidden = next.dyes === false;
    if (next.dyes === false && layer === DYE_LAYER) showLayer(0);
    const mixedEyes = next.spawnEyes !== false && (next.hasMixedEyes ?? next.rules >= EYE_RESPONSE_RULES);
    const splitSight = next.spawnEyes !== false && (next.hasSplitSight ?? next.rules >= DIRECTIONAL_RULES);
    const seenMeal = next.hasSeenMeal ?? next.rules >= RECEPTOR_RULES;
    const bearingShift = next.hasBearingShift === true;
    const pressureShift = next.hasPressureShift === true;
    const lesson = next.hasMealLesson === true;
    const grain = next.hasEncounters === true;
    const uptakeShift = next.hasUptakeShift === true;
    const slip = next.hasSlipChange ?? next.rules >= RETINAL_RULES;
    const mapChanges = next.hasMapChanges ?? next.rules >= MAP_HISTORY_RULES;
    const multiSense = next.hasMultiSense ?? next.rules >= 33;
    const canTest = next.hasFeedingTests ?? next.rules >= OPENING_RULES;
    const late = next.hasLateControllers ?? next.rules >= LATE_POLICY_RULES;
    const tipSupports = next.hasTipSupports ?? next.rules >= CLOSING_REACH_RULES;
    const mounted = next.hasMountedSites ?? next.rules >= MOUNT_RULES;
    const growthReturns = next.hasGrowthReturns ?? next.rules >= RETURN_RULES;
    const sequences = next.hasSequences ?? next.rules >= SEQUENCE_RULES;
    const advancedBuds = next.hasAdvancedBuds ?? next.rules >= INDEPENDENT_BUD_RULES;
    const localRenewal = next.hasExtraRenewal ?? next.rules >= LOCAL_RENEWAL_RULES;
    const renewal = next.hasRenewalCounts ?? next.rules >= RENEWAL_RULES;
    const touch = next.hasOppositeTouch ?? (next.rules >= TOUCH_RULES && usesRhythm(next.controller));
    const controller = next.controller ?? 'neural';
    if (reset || !world || affinityOption !== affinity || linkOption !== links || controllerOption !== controller || touchOption !== touch || world.rules !== next.rules || mountedOption !== mounted || returnOption !== growthReturns || multiSenseOption !== multiSense || biteInputOption !== next.hasBiteInputs || biteCommandOption !== next.hasBiteCommands || arrivalOptions !== arrivals || dimSightOption !== dimSight || seenMealOption !== seenMeal ||
        lateOption !== late || tipSupportOption !== tipSupports || advancedBudOption !== advancedBuds || sequenceOption !== sequences || renewalOption !== renewal || extraRenewalOption !== localRenewal || feedingTestOptions !== canTest || bearingShiftOption !== bearingShift || uptakeShiftOption !== uptakeShift || pressureShiftOption !== pressureShift || lessonOption !== lesson || grainOption !== grain || mapChangeOptions !== mapChanges || slipOption !== slip || dyeOption !== chemistry || mixedEyesOption !== mixedEyes || splitSightOption !== splitSight ||
        next.hasShaftForks !== world.hasShaftForks || next.hasExtraRay !== world.hasExtraRay || next.hasArmBuds !== world.hasArmBuds || next.hasArmOrigins !== world.hasArmOrigins || next.hasDuplications !== world.hasDuplications || next.hasFrameArms !== world.hasFrameArms || next.hasSeedSight !== world.hasSeedSight || next.hasSeedDiet !== world.hasSeedDiet || next.hasStrokes !== world.hasStrokes || next.hasBuildLinks !== world.hasBuildLinks || next.hasDormantData !== world.hasDormantData ||
        next.hasJourneyData !== world.hasJourneyData || next.hasBraceData !== world.hasBraceData || next.hasTurnData !== world.hasTurnData ||
        next.hasFlexion !== world.hasFlexion || next.hasLinkMouth !== world.hasLinkMouth ||
        fieldOption !== fields || supportsFeet(world) !== supportsFeet(next)) {
      controllerOption = controller;
      $('controllerLabel').textContent = controllerNames[controller];
      $('controllerLabel').hidden = controller === 'neural';
      for (const group of learningGroups) group.hidden = controller !== 'neural';
      for (const group of adaptiveGroups) group.hidden = controller !== 'adaptive';
      arrivalOptions = arrivals;
      biteCommandOption = next.hasBiteCommands;
      biteInputOption = next.hasBiteInputs;
      dimSightOption = dimSight;
      affinityOption = affinity;
      for (const group of affinityGroups) group.hidden = !affinity;
      linkOption = links;
      for (const group of linkGroups) group.hidden = !links;
      dyeOption = chemistry;
      for (const group of dyeGroups) group.hidden = !chemistry;
      fieldOption = fields;
      for (const group of fieldGroups) group.hidden = !fields;
      mixedEyesOption = mixedEyes;
      splitSightOption = splitSight;
      seenMealOption = seenMeal;
      bearingShiftOption = bearingShift;
      uptakeShiftOption = uptakeShift;
      pressureShiftOption = pressureShift;
      lessonOption = lesson;
      grainOption = grain;
      mapChangeOptions = mapChanges;
      multiSenseOption = multiSense;
      feedingTestOptions = canTest;
      advancedBudOption = advancedBuds;
      sequenceOption = sequences;
      tipSupportOption = tipSupports;
      mountedOption = mounted;
      returnOption = growthReturns;
      lateOption = late;
      renewalOption = renewal;
      touchOption = touch;
      extraRenewalOption = localRenewal;
      slipOption = slip;
      $('sightOption').hidden = !dimSight;
      $('biteOption').hidden = next.rules < SURFACE_RULES;
      $('arrivalLinks').hidden = !arrivals;
      const availability = new Map([
        ...openingFilters.map(([key]) => [key, next.rules >= OPENING_RULES &&
          (key !== 'deepSprout' || next.rules < DEEP_PASSAGE_RULES)]),
        ...arrivalFilters.map(([key]) => [key, arrivals]),
        ['familyMeals', next.rules >= MEAL_HISTORY_RULES],
        ['offshoreMeals', next.rules >= MEAL_HISTORY_RULES],
        ['impact', next.rules >= 70],
        ['biteInputs', biteInputOption === true],
        ['biteCommands', biteCommandOption === true],
        ['shellHit', next.rules >= SURFACE_RULES],
        ['shellBreach', next.rules >= SURFACE_RULES],
        ['mirroredArms', next.hasFrameArms ?? next.rules >= FRAME_RULES],
        ['radialArms', next.hasFrameArms ?? next.rules >= FRAME_RULES],
        ...Array.from(forkKeys, key => [key, next.hasShaftForks ?? next.rules >= SHAFT_FORK_RULES]),
        ...Array.from(segmentKeys, key => [key, next.rules >= SEGMENT_RULES && next.hasFrameArms !== false]),
        ['activeSpine', next.hasFlexion ?? next.rules >= FLEXION_RULES],
        ['matchingArms', next.hasFrameArms ?? next.rules >= FRAME_RULES],
        ['thornArms', next.rules >= WEAPON_RULES && (next.hasFrameArms ?? next.rules >= FRAME_RULES)],
        ['duplicatedArm', next.hasDuplications ?? next.rules >= DUPLICATION_RULES],
        ['extraRay', next.hasExtraRay ?? next.rules >= RAY_RULES],
        ['armBuds', next.hasArmBuds ?? next.rules >= BUD_RULES],
        ['pastLifespan', renewal],
        ['oppositeTouch', touch],
        ...spacingChoices.map(([key]) => [key,supportsSpacing(next)]),
        ...appetiteChoices.map(([key]) => [key,supportsAppetite(next)]),
        ...habitatChoices.map(([key]) => [key,supportsHabitat(next) &&
          ((key!=='drier' && key!=='wetter') || supportsFeet(next))]),
        ['hasFoot', supportsFeet(next)], ['footPush', supportsFeet(next)],
        ['extraRenewal', localRenewal],
        ['inheritedSequence', sequences],
        ['livingStages', sequences],
        ['advancedBud', advancedBuds],
        ['tipSupport', tipSupports],
        ['sharedSupport', tipSupports],
        ['mountedStroke', mounted],
        ['growthReturn', growthReturns],
        ['waitingPolicy', late], ['lateController', late],
        ['armCarrier', next.hasArmOrigins ?? next.rules >= DUPLICATION_RULES],
        ['armRoles', next.hasArmOrigins ?? next.rules >= DUPLICATION_RULES],
        ['seedSight', next.spawnEyes !== false && (next.hasSeedSight ?? next.rules >= SEED_SIGHT_RULES)],
        ['dimSight', dimSight],
        ['mixedEyes', mixedEyes],
        ['dyeLoss', chemistry], ['dyeSignal', chemistry && usesRhythm(controller)],
        ...filterChoices.map(([key]) => [key, filterAvailable(next.rules, key)]),
        ...Array.from(claspKeys,key=>[key,key==='birthTurn' ? next.hasBirthTurns :
          (key!=='claspWashDye' || chemistry) && next.rules >= claspRulesFor(key)]),
        ...Array.from(fieldKeys,key=>[key,fields]),
        ...Array.from(affinityKeys.keys(),key=>[key,affinity]),
        ...Array.from(linkKeys,key=>[key,linkAvailable(next,key)]),
        ...Array.from(defenseKeys,key=>[key,next.rules >= FANG_CONTROL_RULES]),
        ...kinChoices.map(([key])=>[key,next.hasKin ?? next.rules >= KIN_RULES]),
        ...Array.from(tipKeys,key=>[key,next.rules >= (key==='surfaceThorn' ? SURFACE_THORN_RULES : WEAPON_RULES)]),
        ['splitSight', splitSight],
        ['bearingShift', bearingShift],
        ['uptakeShift', uptakeShift],
        ['pressureShift', pressureShift],
        ['mouthOutlook', next.hasMouthOutlook === true],
        ['mouthForecast', next.hasMouthForecast === true],
        ['mealLesson', lesson],
        ['multiSense', multiSense],
        ...feedingTests.map(([key])=>[key,canTest]),
        ['grainCaught', grain],
        ['grainMissed', grain],
        ['seenMeal', seenMeal],
        ['imageChange', mapChanges],
        ['poseChange', mapChanges],
        ['slipChange', slip],
        ['survivedSeed', next.hasSeedDiet ?? next.rules >= SEED_DIET_RULES],
        ['seedMeal', next.hasSeedDiet ?? next.rules >= SEED_DIET_RULES],
        ['stroke', next.hasStrokes ?? next.rules >= STROKE_RULES],
        ['severalArms', next.hasStrokes ?? next.rules >= STROKE_RULES],
        ['joinedBuilds', next.hasBuildLinks ?? next.rules >= 67],
        ['restoredCore', next.hasDormantData ?? next.rules >= 58],
        ['dispersed', next.hasJourneyData ?? next.rules >= 57],
        ['variedTurns', next.hasTurnData ?? next.rules >= 53],
        ['unequalBrace', next.hasBraceData ?? next.rules >= 52],
        ['received', next.rules >= 45], ['multisite', next.rules >= 46], ['largeBuild', next.rules >= 47],
      ]);
      for (const picker of selectors) {
        for (const option of picker.options) {
          const key = option.value;
          option.hidden = option.disabled = (controller !== 'neural' && neuralOnly.has(key)) ||
            (controller !== 'adaptive' && adaptiveOnly.has(key)) || !(availability.get(key) ?? true);
          if (option.disabled && picker.value === key) picker.value = 'all';
        }
      }
    }
    world = next;
    if (!reset && next.hasFlexion && page === 'details' && !document.body.classList.contains('hide-panel'))
      refreshFlexion($('segmentPlan'), next);
    showCensusState(reset);
    pendingPanel = true;
    if (reset || paused) dirty = true;
    // The selection click may already have painted the waiting message.
    // Let the first matching answer through the panel's 260 ms throttle,
    // retaining the normal focus guard and cadence for later updates.
    if (reset) { awaitingInspector = null; pendingSignal = undefined; }
    if (awaitingInspector != null &&
        (next.selectedId === awaitingInspector || !next.living.has(awaitingInspector))) {
      awaitingInspector = null;
      dirty = true;
    }
    if (reset) {
      frame.drawn = undefined;
      lastSplit = undefined;
      meal = undefined;
      dye.clear();
      if (layer === NUTRIENT_LAYER || layer === CURRENT_LAYER) nutrients.open(keys[layer], layer);
      pair.stop();
      ranges.reset();
      bites.reset();
      watches.reset();
      places.reset();
      paintEpoch.reset();
      forms.reset();
      islets.reset();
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
    for (const id of ['speed', 'restart', 'reseed', 'openWorld', 'epochImport', 'recordings', 'research']) if ($(id)) $(id).hidden = true;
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
    $('seedLabel').textContent = 'Seed ' + seed;
    $('habitatName').textContent = habitats[habitat].name;
    $('worldScale').textContent = scale + '×';
    if (token) prepareLink();
    renderer = makeRenderer($('water'), (reason) => {
      // Keep pointer capture and resize observation on the original canvas.
      const surface = document.createElement('canvas');
      surface.setAttribute('aria-hidden', 'true');
      surface.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
      $('water').after(surface);
      notify(reason + ' Using Canvas 2D.', 6000);
      return surface;
    });
    notify(
      token
        ? 'Connecting to the local runner…'
        : 'Growing ' +
            size.founders.toLocaleString() +
            ' organisms in ' +
            habitats[habitat].name + ' · ' +
            size.width.toLocaleString() +
            ' × ' +
            size.height.toLocaleString() +
            '…',
      0,
    );
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    document.addEventListener('visibilitychange', visibility);
    if (!token && await background.connect()) {
      $('status').hidden = true;
      return;
    }
    session = token
      ? openRemoteSession(token, receiveFrame, runnerClock, linkStatus, reportError)
      : openSession(source, receiveFrame, reportError, recovery.event);
    if (token) {
      await session.start();
      camera.setWorld(world);
      $('seedLabel').textContent = 'Seed ' + world.seed;
      $('habitatName').textContent = habitats[world.habitat].name;
      $('worldScale').textContent = world.scale + '×';
      $('habitat').title = world.width + ' × ' + world.height + ' · Local runner';
    } else {
      await session.start({ seed, habitat, scale, ...launch, parallel: canUseWorkers && launch.parallel });
      camera.setWorld(world);
      $('habitat').title = size.width + ' × ' + size.height + ' · Change habitat or world size';
      pause(params.get('paused') === '1');
    }
    if (hasShelves(world.habitat)) camera.reset(true);
    if (!token && params.get('layer') === 'light-food') showLayer(LIGHT_FOOD_LAYER);
    if (!token && params.get('layer') === 'trace') showLayer(TRACE_LAYER);
    if (!token && params.get('layer') === 'dye') showLayer(DYE_LAYER);
    if (!token && params.get('layer') === 'nutrients') showLayer(NUTRIENT_LAYER);
    if (!token && params.get('layer') === 'currents') showLayer(CURRENT_LAYER);
    // A link to the opening population can point straight at one individual.
    // Local runners, restored worlds and later restarts have their own view.
    const follow = params.get('follow');
    if (!token && follow && /^\d+$/.test(follow)) {
      const first = world.living.get(Number(follow));
      if (first) select(first, true);
    }
    visibility();
    tune(world);
    $('status').hidden = true;
    meterStart = performance.now();
    animation = requestAnimationFrame(frame);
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
