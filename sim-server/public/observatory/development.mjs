import { SEQUENCE_RULES } from '../full-sim/js/engine/sequenceGene.mjs';
import { inspectSequences, sequencePanel } from './sequenceView.mjs';
import { LINK_RULES, linkUpkeep } from '../full-sim/js/engine/linkTissue.mjs';
import { RESPONSE_RULES, sameResponse, copyResponse } from '../full-sim/js/classes/membraneResponse.mjs';
import { parentSurfaces } from './surfaceTrace.mjs';
import { CLASP_RULES, setClaspGenes, validClaspGenes, sameClaspGenes } from '../full-sim/js/classes/claspGenes.mjs';
import { WEAPON_RULES, isThorn } from '../full-sim/js/classes/weaponGenes.mjs';
import { thornColor } from './tissues.mjs';
import { inspectMeals } from './firstMeals.mjs';
import { inspectRecoil } from './recoilHistory.mjs';
import { inspectBodyMap } from './bodyMapView.mjs';
import { retinalDetail } from './retinalView.mjs';
import { inspectEyes } from './receptorView.mjs';
import { inspectChemistry } from '../full-sim/js/classes/dyeChemistry.mjs';
import { inspectEyeResponses } from '../full-sim/js/classes/eyeResponses.mjs';
import { inspectFangs } from './fangView.mjs';
import { inspectDefense } from './defenseView.mjs';
import { inspectProvisions } from '../full-sim/js/classes/provisions.mjs';
import { inspectMembrane } from '../full-sim/js/classes/membrane.mjs';
import { EXCHANGE_RULES, validExchange } from '../full-sim/js/classes/recycling.mjs';
import { LATCH_RULES } from '../full-sim/js/classes/gripLatch.mjs';
import { INDEPENDENT_BUD_RULES } from '../full-sim/js/engine/maturation.mjs';
import { inspectExpenses } from './metabolismView.mjs';
import { inspectRenewal, inspectCellWear } from './renewalView.mjs';
import { copyPath } from './lifePath.mjs';
import { inspectExperience } from './experience.mjs';
import { armLegend, armRings } from './armOrigins.mjs';
import { SHAFT_FORK_RULES } from '../full-sim/js/engine/shaftForks.mjs';
import { forkDiagram, inspectForks } from './shaftForkView.mjs';
import { armCaption, inspectArms } from './frameArms.mjs';
import { FLEXION_RULES, inspectFlexion } from '../full-sim/js/engine/flexion.mjs';
import { inspectDiet } from './seedDietView.mjs';
import { inspectSurface } from './surfaceView.mjs';
import { inspectCirculation } from './circulationView.mjs';
import { inspectSeed } from './seedTravel.mjs';
import { crossMarkers } from './crossView.mjs';
import { extendedBranch, branchLabel } from './branchReach.mjs';
import { inspectCross, validSource } from './alleleSource.mjs';
import { retentionKeys } from '../full-sim/js/classes/retention.mjs';
import { tissueColor } from './tissues.mjs';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
export { tissueColor } from './tissues.mjs';
import { inspectGrowthRoute } from './growthRoute.mjs';
import { tipDiagram } from './tipSupportView.mjs';
import { inspectRates } from './siteRates.mjs';
import { inspectSites, sitePanel, siteColor, selectSite } from './growthSites.mjs';
import { inspectResponses, mapDecisions } from './responses.mjs';
import { inspectBend, inspectJoints } from './jointAngle.mjs';
import { inspectFeet, inspectMotors, inspectMotion } from './motorView.mjs';
import { inspectMotorReach } from './motorReach.mjs';
import { inspectMemory } from './neuralView.mjs';
import { inspectModulation } from '../full-sim/js/classes/modulation.mjs';
import { motionPhenotype } from '../full-sim/js/classes/geneticMotion.mjs';

// The two loci survive movement, reordering, growth and the loss of
// unrelated cells. Only a selected body needs these display keys.
function linkKey(a, b) {
  return encodeURIComponent(JSON.stringify([a, b].sort()));
}

// The live endpoint order is identical in the worker and the view packet.
// Use indices so a lost muscle cannot remain attached to a recycled view.
export function inspectMuscles(body) {
  if (!body.muscles?.length) return [];
  return body.muscles.map((s) => ({
    edge: body.springs.indexOf(s),
    key: linkKey(s.p1.policyOrigin, s.p2.policyOrigin),
    activation: s.activation,
    capacity: s.contractility,
    tension: s.muscleTension,
  }));
}

function budReceipt(note, size) {
  return note && typeof note.fork === 'boolean' && Number.isInteger(note.row) &&
    note.row >= 2 && note.row <= (note.fork ? 7 : 6) && Number.isInteger(note.copies) &&
    note.copies >= 2 && note.copies <= 8 && size >= note.copies * 3 ? note : null;
}

function rayReceipt(note, size) {
  return note && Number.isInteger(note.from) && note.from >= 2 && note.from < 8 && note.to === note.from + 1 &&
    Number.isInteger(note.source) && note.source >= 1 && note.source <= note.from &&
    Number.isInteger(note.cells) && note.cells >= 2 && note.cells <= 14 &&
    size >= 1 + 2 * note.from + note.cells ? note : null;
}

// Only this birth's additions are at the end of the plan. Earlier copies
// can still carry their tags, and surviving cells may have changed order.
function livingSuffix(body, count) {
  return body.blueprintPoints.slice(-count).map(({ policyLocus }) =>
    body.massPoints.findIndex(p => policyLocus && !p.detached && p.policyOrigin === policyLocus));
}

// A gripper is a second function of a cell. Its latch stays readable even
// if the brain is gone or no command was sampled in the displayed frame.
function inspectGrips(points) {
  let rows;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], hit = p.reefContact;
    if (!p.canBeGrabber || p.detached || typeof p.isGrabbing !== 'boolean') continue;
    if (hit?.gripped && (!p.isGrabbing || typeof hit.fixed !== 'boolean')) continue;
    const state = hit?.gripped ? (hit.fixed ? 2 : 3) : Number(p.isGrabbing);
    (rows ??= []).push([i, state]);
  }
  return rows;
}

// Trace the current cell to one position on *this child's* plan. A locus
// names its first bearer, not necessarily the parent who supplied the site.
// The parent need not still be alive. Mutation can change the copied traits.
function claspSources(body) {
  const {id, parentBodyId:parent, pollenParentId:donor, alleleSource:cross, absoluteAgeTicks:age} = body;
  const born = body.observation?.tick;
  if (!Number.isSafeInteger(parent) || parent < 0 || parent >= id || !Number.isSafeInteger(id) ||
      !Number.isSafeInteger(born) || born < 0 || !Number.isSafeInteger(age) || age < 0) return;
  const plan = new Map(), seen = new Set();
  for (const p of body.blueprintPoints)
    plan.set(p.policyLocus,plan.has(p.policyLocus) ? null : p);
  for (const p of body.massPoints) {
    if (seen.has(p.policyOrigin)) plan.delete(p.policyOrigin);
    seen.add(p.policyOrigin);
  }
  let from;
  for (const [i,p] of body.massPoints.entries()) {
    const origin = p.policyOrigin, bp = plan.get(origin);
    if (!bp || p.detached || typeof origin !== 'string' ||
        p.nodeType !== bp.nodeType || isThorn(p) !== isThorn(bp) || !!p.canBeGrabber !== !!bp.canBeGrabber ||
        !validClaspGenes(p) || !sameClaspGenes(p,bp) ||
        !sameResponse(p,bp)) continue;
    const locus = /^locus\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/.exec(origin);
    if (!locus || !Number.isSafeInteger(Number(locus[2]))) continue;
    let source = parent;
    if (cross) source = cross.loci.includes(origin) ? (cross.frame === parent ? donor : parent) : cross.frame;
    if (Number(locus[1]) > source) continue;
    (from ??= Array(body.massPoints.length).fill(null))[i] = source;
  }
  if (from) return {id,age,tick:born+age,from};
}

// Only the selected organism sends a plan. No controller, genotype object,
// live point reference or whole-population history crosses the worker boundary.
export function inspectDevelopment(body, rules, fluid, living, dispersal) {
  const age = body.absoluteAgeTicks;
  const receipt = !(rules >= CLASP_RULES) || validSource(body,rules);
  const sources = rules >= CLASP_RULES && receipt && claspSources(body);
  if(sources && rules>=RESPONSE_RULES && living){
    const pairs=parentSurfaces(living,body,sources.from);
    if(pairs)sources.surfaces=pairs;
  }
  const genome = body.growthGenome;
  const stages = genome?.growthStages ?? [];
  const current = stages.findIndex((s) => age >= s.startAgeTicks && age <= s.endAgeTicks);
  const profile = stages[current]?.profile ?? genome;
  const added = Number(body.growthNodesAdded) || 0;
  const active = body.maturation?.active;
  let advanced;
  if (rules >= INDEPENDENT_BUD_RULES) {
    for (const [i, p] of body.massPoints.entries()) {
      if (p.deferredRole !== undefined && !p.detached) (advanced ??= []).push([i, p.nodeType, p.deferredRole]);
    }
  }
  const bend = inspectBend(body);
  const arms = inspectArms(body);
  const shaftForks = rules >= SHAFT_FORK_RULES && inspectForks(body);
  const flexion = rules >= FLEXION_RULES && body.bends?.length && inspectFlexion(body);
  const grips = rules >= LATCH_RULES && inspectGrips(body.massPoints);
  const buds = budReceipt(body.planChange?.buds, body.blueprintPoints.length);
  const ray = rayReceipt(body.planChange?.ray, body.blueprintPoints.length);
  const seed = inspectSeed(body.dispersalGenes);
  const experience = body.observation?.experience && inspectExperience(body);
  const pollen = seed && experience && dispersal?.inspectPollen?.(body, experience);
  const diet = inspectDiet(body, rules);
  const surface = inspectSurface(body, rules);
  const vision = inspectEyes(body, rules);
  const chemistry = fluid?.config?.DYES_ENABLED !== false && inspectChemistry(body);
  const eyeResponses = body.motionGene && inspectEyeResponses(body);
  const retinal = vision && retinalDetail(body,rules);
  if (retinal) vision.retinal = retinal;
  const bodyMap = inspectBodyMap(body, rules);
  const recoil = bodyMap && inspectRecoil(body);
  const mapChoice = bodyMap && mapDecisions(body);
  const fangs = inspectFangs(body, rules);
  const defense = inspectDefense(body, rules);
  const circulation = inspectCirculation(body, rules);
  const motorReach = inspectMotorReach(body,rules);
  const membrane = inspectMembrane(body, rules, fluid);
  // The engine can refill the same receipt on the next tick. Detach it
  // from the current-pose quote before sending this observation.
  if (rules >= EXCHANGE_RULES && membrane?.basal && validExchange(body.lastExchange))
    membrane.basal.lastExchange = { ...body.lastExchange };
  const renewal = membrane?.basal && inspectRenewal(body, rules);
  if (renewal) membrane.basal.renewal = renewal;
  const provisions = inspectProvisions(body, rules, fluid);
  const sites = inspectSites(body,true,fluid?.config?.BODY_LENGTH_SCALE);
  const rateProfile = inspectRates(rules, body, sites, profile, living, receipt);
  const route = inspectGrowthRoute(body, sites, rules);
  const sizes = [...new Set(profile?.nodesPerGrowthWeights?.filter((e) => e.weight > 0).map((e) => e.count))]
    .filter((n) => Number.isSafeInteger(n) && n > 0).sort((a, b) => a - b);
  return {
    planChange: body.planChange ?? null,
    ...(flexion?.length && { flexion }),
    ...(body.motionGene && { rhythm: motionPhenotype(body.motionGene) }),
    // The last sensory sample belongs to its own tick. Don't infer it
    // from the displayed pose or keep a reference to live memory.
    ...(body.depthSense && { depthSense: { ...body.depthSense } }),
    ...(eyeResponses && { eyeResponses }),
    ...(chemistry && { chemistry }),
    ...(body.modulation && { modulation: inspectModulation(body) }),
    ...(advanced && { advanced }),
    ...(buds && { budCells: livingSuffix(body, buds.copies) }),
    ...(ray && { rayCells: livingSuffix(body, ray.cells) }),
    ...(body.observation?.firstMeals && { firstMeals: inspectMeals(body) }),
    ...(experience && { experience }),
    ...(pollen && { pollen }),
    ...(body.temporalGene?.anticipation !== undefined && { anticipation: body.temporalGene.anticipation }),
    ...(body.temporalGene?.creditDecay !== undefined && { creditDecay: body.temporalGene.creditDecay }),
    ...(body.observation?.path && { path: copyPath(body.observation.path, body) }),
    ...(receipt && body.alleleSource ? { cross: inspectCross(body) } : {}),
    ...(body.temporalGene?.keepCore !== undefined
      ? { retention: retentionKeys.map((key) => body.temporalGene[key]) } : {}),
    ...(bend ? { bend } : {}),
    ...(arms ? { arms } : {}),
    ...(shaftForks && { shaftForks }),
    ...(grips && { grips }),
    ...(seed ? { seed } : {}),
    ...(diet ? { diet } : {}),
    ...(surface ? { surface } : {}),
    ...(vision && { vision }),
    ...(bodyMap && { bodyMap }),
    ...(recoil && { recoil }),
    ...(mapChoice && { mapChoice }),
    ...(fangs && { fangs }),
    ...(rules >= WEAPON_RULES && body.blueprintPoints.some(isThorn) &&
      { thornPlan:body.blueprintPoints.flatMap((p,i)=>isThorn(p)?[i]:[]) }),
    ...(defense && { defense }),
    ...(rules >= CLASP_RULES && { claspSites:body.massPoints.map(p => rules>=RESPONSE_RULES ? copyResponse(setClaspGenes({},p),p) : setClaspGenes({},p)) }),
    ...(sources && { claspSources:sources }),
    ...(circulation && { circulation }),
    ...(rules >= LINK_RULES && body.springs?.length && {
      linkUpkeep: body.springs.reduce((sum,s) => sum + linkUpkeep(s,1,body.chemistry?.Amber), 0),
    }),
    ...(membrane ? { membrane, ...(membrane.basal && { expenses: inspectExpenses(body, rules) }) } : {}),
    ...(provisions ? { provisions } : {}),
    ...(body.bends?.length ? { joints: inspectJoints(body) } : {}),
    points: body.blueprintPoints.map((p) => [
      Number(p.relX),
      Number(p.relY),
      Number(p.radius),
      Number(p.nodeType),
    ]),
    links: body.blueprintSprings.map((s) => [
      Number(s.p1Index),
      Number(s.p2Index),
      s.contractility || 0,
      0,
      s.contractility
        ? linkKey(body.blueprintPoints[s.p1Index].policyLocus, body.blueprintPoints[s.p2Index].policyLocus)
        : null,
    ]),
    motors: inspectMotors(body, fluid),
    ...((body.numFootNodes || body.energyCostFromFootNodes > 0) && {
      feet: inspectFeet(body, fluid), footCost: body.energyCostFromFootNodes ?? 0,
    }),
    ...(motorReach && { motorReach }),
    ...(body.waterCoupling !== undefined ? { motion: inspectMotion(body) } : {}),
    muscles: inspectMuscles(body),
    memory: inspectMemory(body),
    responses: inspectResponses(body, sites),
    holdCost: body.energyCostFromMuscleTension || 0,
    workCost: body.energyCostFromMuscleWork || 0,
    // All cells age at the end of integration, before the growth pass.
    // A younger cell was therefore added during this organism's lifetime.
    ages: body.massPoints.map((p) => p.ageTicks ?? age),
    ...(renewal && (renewal.cells > 1 || renewal.biases) && renewal.cells <= 256 && { cellWear: inspectCellWear(body) }),
    growth: body.maturation ? {
      index: active ? body.massPoints.indexOf(active.point) : -1,
      fraction: active ? active.elapsed / active.seconds : 0,
      pending: body.maturation.pending.length,
    } : null,
    added,
    lost: body.blueprintPoints.length + added - body.massPoints.length,
    sites,
    ...(rules >= SEQUENCE_RULES && { sequences: inspectSequences(body) }),
    ...(rateProfile && { rateProfile }),
    ...(route ? { route } : {}),
    ...(sizes.length ? { sizes } : {}),
    attempts: Number(body.growthProgramState?.opCounts?.GROW) || 0,
    lowEnergy: Number(body.growthSuppressedByEnergy) || 0,
    blocked: Number(body.growthSuppressedByPlacement) || 0,
    chanceMisses: Number(body.growthSuppressedByChanceRoll) || 0,
    energy: Number(body.totalGrowthEnergySpent) || 0,
    stage: current,
    windows: stages.map((s) => [Number(s.startAgeTicks), Number(s.endAgeTicks)]),
    minEnergy: profile?.minEnergyRatioToGrow ?? 0,
    halted: !!body.growthProgramState?.halted,
  };
}

function bounds(points) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity;
  for (const [x, y, radius] of points) {
    l = Math.min(l, x - radius);
    r = Math.max(r, x + radius);
    t = Math.min(t, y - radius);
    b = Math.max(b, y + radius);
  }
  return { x: (l + r) / 2, y: (t + b) / 2, span: Math.max(r - l, b - t) };
}

// Only the inherited drawing uses these birth indices. Live cells may
// since have been shed, added, or reindexed by development.
function planChanges(data, names) {
  const { joint, tissue, scale, division, fusion, brace, repeat, duplication } = data.planChange ?? {};
  const lines = [];
  let marks = '';
  if (duplication && Number.isInteger(duplication.rows) && duplication.rows >= 2 && duplication.rows <= 4 &&
      Number.isInteger(duplication.copies) && duplication.copies >= 2 && duplication.copies <= 5) {
    const { rows, copies, mirrored } = duplication;
    const first = data.points.length - (copies - 1) * rows;
    if (first > rows) {
      for (const [x, y, r] of data.points.slice(first))
        marks += '<circle cx="' + x + '" cy="' + y + '" r="' + r * 1.34 +
          '" stroke="#8be9eb" stroke-width=".4" fill="none"/>';
      lines.push('Blue rings · ' + (mirrored ? 'Mirrored a ' + rows + '-cell branch' :
        'Rotated a ' + rows + '-cell branch to form ' + copies + ' arms'));
    }
  }
  if (repeat && Number.isSafeInteger(repeat.row) && repeat.row >= 1 && repeat.row <= 7 &&
      Number.isSafeInteger(repeat.copies) && repeat.copies >= 2 && repeat.copies <= 8 &&
      Number.isFinite(repeat.bend) && Number.isFinite(repeat.stretch) && repeat.stretch > 0) {
    lines.push('One change reshaped ' + repeat.copies + ' arms at row ' + repeat.row + '.');
  }
  if (Number.isInteger(division) && data.points[division]) {
    const [x, y, r] = data.points[division];
    marks +=
      '<circle cx="' + x + '" cy="' + y + '" r="' + r * 1.34 +
      '" stroke="#8be9eb" stroke-width=".4" fill="none"/>';
    lines.push('Blue ring · New cell along an inherited spring');
  }
  if (fusion) lines.push('A two-link cell fused into a neighbor');
  if (brace && data.points[brace.a] && data.points[brace.b]) {
    const [x, y] = data.points[brace.a], [u, v] = data.points[brace.b];
    const dash = brace.added ? '' : ' stroke-dasharray="1 0.8"';
    marks += `<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="#ffe39a" stroke-width=".85"${dash}/>`;
    lines.push(brace.added ? 'Gold link · Brace added at birth' : 'Gold dashes · Brace released at birth');
  }
  if (Number.isFinite(scale)) lines.push('Frame spacing ×' + scale.toFixed(2));
  if (
    joint &&
    data.points[joint.a] &&
    data.points[joint.b] &&
    [joint.before, joint.after, joint.bend].every(Number.isFinite)
  ) {
    const [x, y] = data.points[joint.a],
      [u, v] = data.points[joint.b];
    marks +=
      '<line x1="' +
      x +
      '" y1="' +
      y +
      '" x2="' +
      u +
      '" y2="' +
      v +
      '" stroke="#ffe39a" stroke-width="1.15"/>';
    const turn = Math.round((Math.abs(joint.bend) * 180) / Math.PI);
    lines.push(
      'Gold link · ' +
        joint.before.toFixed(2) +
        ' → ' +
        joint.after.toFixed(2) +
        (turn ? ' · ' + turn + '° turn' : ''),
    );
  }
  if (tissue && data.points[tissue.from] && data.points[tissue.to] && Number.isFinite(tissue.fraction)) {
    const [x, y, r, type] = data.points[tissue.to];
    marks +=
      '<circle cx="' +
      x +
      '" cy="' +
      y +
      '" r="' +
      r * 1.34 +
      '" stroke="#ffe39a" stroke-width=".4" fill="none"/>';
    const donor = names[data.points[tissue.from][3]] ?? 'cell';
    lines.push(
      'Gold ring · ' +
        donor +
        ' → ' +
        (names[type] ?? 'Cell') +
        ' · ' +
        Math.round(tissue.fraction * 100) +
        '% of donor mass',
    );
  }
  return { marks, notes: lines.map((s) => '<small class="plan-change">' + s + '</small>').join('') };
}

const gripLabels = ['open', 'closed, free', 'holding a fixed rock', 'holding a drifting rock', 'planted on ground'];
const gripColors = ['#b5c3d4', '#79ebce', '#ffe39a', '#ffe39a', '#f4d6ab'];

function gripKey(rows, points, alive) {
  if (!Array.isArray(rows) || !rows.length || rows.length > points.length) return;
  const cells = [], groups = gripLabels.map(() => []);
  let previous = -1;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 2) return;
    const [i, state] = row;
    if (!Number.isInteger(i) || i <= previous || i >= points.length ||
        !Number.isInteger(state) || state < 0 || state > 3 ||
        (state >= 2) !== !!points[i].reefContact?.gripped) return;
    previous = i;
    const action = state === 1 && points[i].planted ? 4 : state;
    cells[i] = action;
    groups[action].push(i + 1);
  }
  const labels = [4, 2, 3, 1, 0].filter(s => groups[s].length).map(s =>
    `<span style="color:${gripColors[s]}"><b>${groups[s].join(', ')}</b> ${gripLabels[s]}</span>`);
  const title = alive ? 'Grip cells' : 'Grip cells last seen';
  return { cells, html: `<small class="plan-change grip-cells" style="display:flex;flex-wrap:wrap;justify-content:center;gap:0 12px">
    <b>${title}</b>${labels.join('')}</small>` };
}

// Same spatial scale in both drawings. The inherited plan stays in its own
// frame while the live springs rotate and deform with the animal.
export function bodyComparison(body, data, names, alive, pin = null, position = null, armPair = null, feedingCell = null) {
  const { marks, notes } = planChanges(data, names);
  const grips = gripKey(data.grips, body.massPoints, alive);
  const buds = budReceipt(data.planChange?.buds, data.points.length);
  const budCells = buds && Array.isArray(data.budCells) && data.budCells.length === buds.copies ? data.budCells : [];
  const budNote = buds ? `<small class="plan-change"><span style="color:#ff9cce">Pink rings</span> · ${buds.copies} arms ${buds.fork ? 'forked' : 'extended'} at birth from row ${buds.row}</small>` : '';
  const ray = !buds && rayReceipt(data.planChange?.ray, data.points.length);
  const rayCells = ray && Array.isArray(data.rayCells) && data.rayCells.length === ray.cells &&
    data.rayCells.every(i => Number.isInteger(i) && i >= -1 && i < body.massPoints.length)
    ? new Set(data.rayCells.filter(i => i >= 0)) : null;
  const rayNote = ray ? `<small class="plan-change"><span style="color:#ffb15e">Orange rings</span> · ${ray.from} → ${ray.to} radial arms at birth<br>
    Copied arm ${ray.source}${rayCells ? ' · ' + rayCells.size + ' of ' + ray.cells + (alive ? ' new cells remain' : ' new cells last seen') : ''}</small>` : '';
  const branch = alive && extendedBranch(body);
  const bend = data.bend;
  const joint = data.joints?.find((row) => row.key === pin);
  const tracked = selectSite(data.sites, pin);
  const currentAngle = pin && bend?.key === pin && Number.isFinite(bend.signed)
    ? Math.round(bend.signed)
    : Math.round(bend?.now);
  const angle = bend && Number.isFinite(bend.plan) && Number.isFinite(bend.now)
    ? '<small class="plan-change joint-bend">Blue ring · ' + (bend.loop ? 'Loop' : 'Open chain') +
      ' bend from straight · ' + Math.round(bend.plan) + '° in plan → ' + currentAngle +
      (alive ? '° now' : '° last seen') +
      (bend.overlap > 0.05 ? ' · Ends overlap by ' + Math.round(bend.overlap * 100) + '% of combined radii' : '') +
      '</small>'
    : '';
  const live = body.massPoints.map((p) => [p.pos.x, p.pos.y, p.radius, p.nodeType]);
  const forks = forkDiagram(data.shaftForks, data.points.length, live.length, alive);
  const tips = tipDiagram(alive ? data.sites : null,live,pin);
  const delayed = new Map();
  if (Array.isArray(data.advanced) && data.advanced.length <= live.length) {
    for (const row of data.advanced) {
      if (!Array.isArray(row) || row.length !== 3 || !row.every(Number.isInteger)) continue;
      const [i, role, waiting] = row;
      if (live[i]?.[3] === role && names[waiting]) delayed.set(i, names[waiting]);
    }
  }
  const groups = new Map();
  for (const [i, name] of delayed) {
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(i + 1);
  }
  const order = delayed.size
    ? '<small class="plan-change"><span style="color:#d5b0ff">Dashed lilac rings</span><br>' +
      [...groups].map(([name, cells]) => {
        const article = /^[aeiou]/i.test(name) ? 'an' : 'a';
        const label = cells.length === 1 ? names[live[cells[0] - 1][3]] + ' ' + cells[0]
          : 'Cells ' + cells.slice(0, -1).join(', ') + ' and ' + cells.at(-1);
        return label + ' grew while ' + article + ' ' + name.toLowerCase() + ' bud waited.';
      }).join('<br>') + '</small>'
    : '';
  const links = body.springs.map((s) => [body.massPoints.indexOf(s.p1), body.massPoints.indexOf(s.p2)]);
  const a = bounds(data.points),
    b = bounds(live);
  const side = Math.max(a.span, b.span, 1) * 1.24;
  // Indices refer only to this living mesh. Its plan may have a different
  // number of cells, and a branch can fold back or disappear as it ages.
  let extension = '', measure = '';
  if (branch) {
    const [x, y, r] = live[branch.tip];
    const path = branch.path.map(i => live[i][0] + ',' + live[i][1]).join(' ');
    extension = `<polyline fill="none" stroke="#6ff6c1" stroke-width="${.031 * side}" stroke-linejoin="round" points="${path}"/>
      <circle fill="none" stroke="#6ff6c1" stroke-width="${.014 * side}" cx="${x}" cy="${y}" r="${Math.max(1.84 * r, .06 * side)}"/>`;
    const added = data.ages[branch.tip] < body.absoluteAgeTicks;
    measure = `<div class="branch-measure"><strong>${branchLabel(branch)}</strong>
      <small>Tip at cell ${branch.tip + 1}${added ? ' · grew after birth' : ''}</small>
      <small>Fork to tip · ${branch.reach.toFixed(1)} units · ${(branch.reach / branch.diameter).toFixed(1)} cell diameters</small></div>`;
  }
  const draw = (label, points, edges, center, ages) => {
    const path = edges
      .map(([i, j]) => 'M' + points[i][0] + ' ' + points[i][1] + 'L' + points[j][0] + ' ' + points[j][1])
      .join('');
    const fibers = edges
      .map(([i, j, capacity, activation = 0, key]) => {
        if (!capacity) return '';
        const [x, y] = points[i],
          [u, v] = points[j];
        const pinned = !!pin && pin === key;
        const note = ages
          ? Math.round(activation * 100) + '% activation'
          : Math.round(capacity * 100) + '% shortening capacity';
        return `<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${pinned ? '#fff7cf' : '#ff977f'}" stroke-width="${pinned ? 1.8 : 1 + activation * 0.75}" opacity="${pinned ? 1 : ages ? 0.6 + 0.4 * activation : 0.94}"><title>Muscle · ${note}</title></line>`;
      })
      .join('');
    const nodes = points
      .map(([x, y, r, role], i) => {
        const picked = ages && pin && (feedingCell === i+1 || joint?.living === i || data.memory?.some(c => c.index === i && c.key === pin) ||
          data.motors?.some(c => c.index === i && c.key === pin) || data.feet?.some(c => c.index === i && c.key === pin));
        const traced = ages && tracked?.cells.includes(i);
        const marker = traced ? `<circle r="${r * 1.79}" fill="none" stroke="${siteColor(tracked, i)}" stroke-width=".7"/>` : picked ? `<circle r="${r * 1.7}" fill="none" stroke="#fff7cf" stroke-width=".65"/>` : '';
        const locus = !ages && position?.index === i && position.role === role
          ? `<circle r="${Math.max(1.65 * r, .09 * side)}" fill="none" stroke="#fff4b7" stroke-width="${.018 * side}"/>`
          : '';
        const tracking = bend && (ages ? bend.living === i : bend.inherited === i && data.planChange?.division !== i)
          ? `<circle r="${r * 1.34}" fill="none" stroke="#8be9eb" stroke-width=".4"/>`
          : '';
        const grown = ages && ages[i] < body.absoluteAgeTicks;
        const daughter = buds && (ages ? budCells.includes(i) : i >= points.length - buds.copies);
        const copy = ray && (ages ? rayCells?.has(i) : i >= points.length - ray.cells);
        const tip = daughter || copy ? `<circle r="${Math.max(r * 1.78, .046 * side)}" fill="none" stroke="${copy ? '#ffb15e' : '#ff9cce'}" stroke-width="${.016 * side}"/>` : '';
        const grip = ages && grips?.cells[i];
        const latch = grip == null ? '' : `<circle r="${Math.max(1.48 * r, .039 * side)}" fill="none"
          stroke="${gripColors[grip]}" stroke-width="${.015 * side}"${grip === 0 ? ' pathLength="12" stroke-dasharray="2 1"' : ''}/>`;
        const thorn = role === N.PREDATOR && (ages ? isThorn(body.massPoints[i]) :
          Array.isArray(data.thornPlan) && data.thornPlan.includes(i));
        const color = thorn ? (ages ? thornColor(body.massPoints[i]) : '#ffefcb') : tissueColor(role);
        const extending = ages && data.growth?.index === i;
        const arc = extending
          ? `<circle r="${Math.max(r * 1.85, 1.25)}" fill="none" stroke="#6df4c3" stroke-width=".5" pathLength="1" stroke-dasharray="${data.growth.fraction} 1" transform="rotate(-90)"/>`
          : '';
        const ring = grown ? `<circle r="${r * 1.45}" fill="none" stroke="#f3fcff" stroke-width=".35"/>` : '';
        const early = ages && delayed.has(i) ? `<circle r="${Math.max(2.1*r, .048*side)}" fill="none"
          stroke="#d5b0ff" stroke-width="${.016*side}" pathLength="16" stroke-dasharray="3 1"/>` : '';
        return `<g transform="translate(${x} ${y})"><title>${thorn ? 'Thorn' : names[role]}${copy ? ' · new radial arm at birth' : daughter ? ' · added by arm division at birth' : ''}${grip == null ? '' : ' · Grip ' + (i + 1) + ' · ' + gripLabels[grip]}${grown ? ' · grew after birth' : ''}${extending ? ' · growing' : ''}</title>
        ${forks?.mark(i, ages, r, side) ?? ''}${locus}${tracking}${marker}${arc}${ring}${tip}${latch}${early}<circle r="${r}" stroke="${color}" stroke-width=".32" fill="#152532"/>
        <circle r="${r * 0.67}" fill="${role === N.PREDATOR && !thorn ? '#ec443e' : color}"/>
        ${role === N.EATER ? `<circle r="${r*.37}" fill="#060c19"/>` :
          thorn ? `<path d="M0 ${-.5*r} L${.29*r} 0 L0 ${.5*r} L${-.29*r} 0 Z" fill="#352547"/>` :
          role === N.PREDATOR ? `<circle r="${r*.26}" fill="#ffdfb2"/>` : ''}</g>`;
      })
      .join('');
    return `<figure><svg aria-hidden="true" viewBox="${center.x - side / 2} ${center.y - side / 2} ${side} ${side}">
      <path fill="none" stroke="#7794aa" stroke-width=".7" stroke-linecap="round" d="${path}"/>${ages ? extension : ''}${fibers}${ages ? tips.path : marks}${nodes}${ages ? armRings(armPair, live, side) : crossMarkers(data, side)}
      </svg><figcaption>${label} · ${points.length}</figcaption></figure>`;
  };
  for (const m of data.muscles ?? []) links[m.edge]?.push(m.capacity, m.activation, m.key);
  const hasMuscles = data.muscles?.length || data.links.some(([, , capacity]) => capacity > 0);
  const grown = data.ages.filter((t) => t < body.absoluteAgeTicks).length;
  const growth = alive && data.growth;
  const detail = growth && (growth.index < 0
    ? 'Waiting for space to grow'
    : names[live[growth.index][3]] + ' growing · ' + Math.floor(growth.fraction * 100) + '%');
  return `<div class="anatomy-pair">${draw('Inherited', data.points, data.links, a)}
    ${draw(alive ? 'Living' : 'Last seen', live, links, b, data.ages)}</div>
    ${data.sequences ? '<small>The inherited diagram shows the birth plan. See Development for later growth.</small>' : ''}
    ${tips.buttons}
    ${grips?.html ?? ''}
    ${position && data.points[position.index]?.[3] === position.role ? '<small class="plan-change">Gold ring · Traced ' + names[position.role].toLowerCase() + ' in the plan</small>' : ''}
    ${forks?.note ?? ''}${order}${budNote}${rayNote}${armLegend(armPair)}${armCaption(data.arms, alive, body)}${measure}${notes}${angle}
    ${alive && angle && bend.key ? `<button class="bend-pin" data-hinge="${bend.key}" aria-pressed="${pin === bend.key}">
      <svg aria-hidden="true" width="25" height="16" viewBox="0 0 25 16" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2 13 12 5 23 12"/><circle cx="12" cy="5" r="3" fill="#162432"/></svg>
      <span>Trace hinge</span></button>` : ''}
    ${detail ? `<small class="growth-now">${detail}</small>` : ''}
    ${hasMuscles ? '<small class="muscle-key">Coral links brighten as muscles activate</small>' : ''}
    ${grown ? '<small class="grown-key">White rings mark cells grown after birth</small>' : ''}`;
}

export function musclePanel(body, data, names, reading, pin = null) {
  if (!data.muscles?.length && !data.holdCost && !data.workCost) return '';
  const rows = (data.muscles ?? [])
    .map((m, i) => {
      const s = body.springs[m.edge];
      if (!s) return '';
      const label = (isThorn(s.p1)?'Thorn':names[s.p1.nodeType]) + ' – ' + (isThorn(s.p2)?'Thorn':names[s.p2.nodeType]);
      const pct = Math.round(m.activation * 100);
      return `<button data-muscle="${m.key}" class="muscle-sample" aria-pressed="${pin === m.key}" title="Shortening capacity ${Math.round(m.capacity * 100)}% · tension ${m.tension.toFixed(1)}">
      <span><em>${i + 1}</em>${label}</span><i><b style="width:${pct}%"></b></i><strong>${pct}%</strong></button>`;
    })
    .join('');
  return `<section class="block muscles"><div class="sectionhead"><h2>Muscles</h2><small>${data.muscles?.length ? 'Activation' : 'No muscles left'}</small></div>
    ${rows ? '<small>Choose a row to locate the muscle in the water.</small>' : ''}
    ${rows}
    ${reading('Energy spent holding tension', data.holdCost.toFixed(2))}
    ${reading('Energy spent shortening', data.workCost.toFixed(2))}
    </section>`;
}

export function developmentPanel(body, data, reading, pin = null, alive = true, bodyScale = 1) {
  const age = body.absoluteAgeTicks;
  const last = Math.max(age + 1, 1, ...data.windows.map((s) => s[1] + 1));
  const schedule = data.windows
    .map(
      ([start, end], i) =>
        `<i class="${data.stage === i ? 'current' : ''}" style="left:${(100 * start) / last}%;width:${(100 * (end + 1 - start)) / last}%"></i>`,
    )
    .join('');
  const sequence = sequencePanel(body, data, pin, alive);
  const stage = data.stage < 0 ? 'Base profile' : (sequence ? 'Growth profile ' : 'Stage ') + (data.stage + 1) + ' of ' + data.windows.length;
  const next = data.windows.find(([start]) => start > age)?.[0];
  const progress = data.halted
    ? (sequence?.complete ? 'Growth sequence complete' : 'Growth program halted')
    : next != null
      ? 'Next stage in ' + (next - age).toLocaleString() + ' ticks'
      : data.stage < 0
        ? 'No later stage scheduled'
        : 'Last scheduled stage';
  return `<section class="block development"><div class="sectionhead"><h2>Development</h2><small>${sequence ? 'Age ' + age.toLocaleString() + ' ticks' : stage}</small></div>
    ${sequence?.html ?? ''}
    ${schedule ? `<div class="growth-timeline" aria-hidden="true">${schedule}<b style="left:${(100 * age) / last}%"></b></div>` : ''}
    <small>${sequence && !data.halted ? stage : progress}</small>
    ${reading('Cells added · lost', data.added + ' · ' + data.lost)}
    ${data.growth?.pending ? reading('Buds yet to emerge', data.growth.pending) : ''}
    ${data.attempts != null ? reading('Growth attempts', data.attempts.toLocaleString()) : ''}
    ${data.chanceMisses ? reading('Missed growth roll', data.chanceMisses.toLocaleString()) : ''}
    ${data.lowEnergy ? reading('Short of energy', data.lowEnergy.toLocaleString()) : ''}
    ${data.blocked ? reading('Failed placement', data.blocked.toLocaleString()) : ''}
    ${data.sizes?.length && (!sequence || sequence.ordinary) ? reading(sequence || data.sites?.some((row) => row.stroke) ? 'Ordinary build sizes · cells' : 'New build sizes · cells', data.sizes.join(' · ')) : ''}
    ${reading('Growth events', body.growthEventsCompleted || 0)}
    ${reading('Energy spent growing', data.energy.toFixed(1))}
    ${data.halted ? '' : alive && data.route && body.currentMaxEnergy > 0
      ? reading('Reserves · minimum to grow', Math.round(100 * body.creatureEnergy / body.currentMaxEnergy) +
        '% · ' + Math.round(100 * data.minEnergy) + '%')
      : reading('Minimum energy to grow', Math.round(100 * data.minEnergy) + '%')}
    ${alive && (!sequence || sequence.ordinary || data.sites.some(row => row.built))
      ? sitePanel(sequence?.sites ?? data.sites, pin, body, sequence?.sites.some(row => row.sequenceOnly) ? undefined : data.route,
        data.rateProfile, data.minEnergy, bodyScale) : ''}
    </section>`;
}
