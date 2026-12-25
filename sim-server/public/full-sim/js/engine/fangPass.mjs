// R105. Resolve feeding at one shared pose after mechanical contacts.
// Old worlds keep their per-body scan. No observer or camera owns this pass.
import { NodeType } from '../classes/constants.js';
import { toothReach, toothAxis, considerSurface, exposed, strike, reactArmor, drawThroughFang } from '../classes/livingSurface.mjs';
import { CLASP_RULES } from '../classes/claspGenes.mjs';
import { visitSweeps } from './bodyPairs.mjs';
import { prepareSelfStrike, selfStrikeRow } from './selfStrike.mjs';
import { slot } from './sweepOrigins.mjs';
import { strutShields } from './fangShield.mjs';
import { LINK_RULES } from './linkTissue.mjs';
import { PURSUIT_RULES } from '../classes/motionGene.mjs';
import { considerLinks, strikeLink, drawThroughLink } from './linkCuts.mjs';
import { strikeBarbs } from './edgeBarbs.mjs';
import { BITE_PRESSURE_RULES, LOAD_RULES, toothLoad } from './toothLoad.mjs';
import { startLateContact } from '../classes/uptake.mjs';
import { WOUND_RULES, woundSupply, debitWound } from './woundSupply.mjs';
import { CIRCULATION_RULES, circulate, debitCell } from './circulation.mjs';
import { LOCAL_ENERGY_RULES, creditLocal, openLocal, settleLocal } from './localEnergy.mjs';
import { RING_RULES, contactPatch } from '../classes/shellRing.mjs';
import { turnShell } from './turnShell.mjs';
import { addPressure, BEARING_RULES } from '../classes/pressureBearing.mjs';
import { tissueActivity } from '../classes/dyeChemistry.mjs';
import { FILTER_RULES, usesFilterWeb } from '../classes/filterGenes.mjs';
import { filterSpan, considerFilter, cutFilter } from './filterCuts.mjs';

import { FANG_MECHANICS_RULES, FANG_REACH_RULES, applyExtension, socketAngle, rootSupport, stressFang } from './fangMechanics.mjs';
import { injectVenom } from '../classes/thornVenom.mjs';
import { EMBEDDING_RULES, embedTooth, pullEmbedded } from './embedding.mjs';
import { NECTAR_RULES, gumTip } from './nectar.mjs';
import { RESERVOIR_RULES, ruptureDye } from './reservoir.mjs';
import { FRACTURE_RULES, woundJoint } from './fracture.mjs';
import { punctureDefense } from '../classes/fangDefense.mjs';
import { KIN_RULES } from '../classes/kinGene.mjs';
import { withholdBite } from './kinRecognition.mjs';

import { isSurfaceThorn } from '../classes/weaponGenes.mjs';
import { INTERCEPTION_RULES, considerThorns } from './thornInterception.mjs';

const EMPTY = [];
const MOBILE = 1, THORNS = 2;
export const FANG_PASS_RULES = 105;

// The projected length is the free position of a powered socket. Only
// the portion obstructed by the first surface can do work. The same
// force against a folded limb can injure its owner. A rigid thorn and
// a resting cell rim have no stroke. Flexible stalks give under load.
export function socketDrive(body, fang, tooth, budget, origin) {
  if (tooth.thorn || !tooth.tip) return;
  const depth = tooth.length - Math.max(tooth.first, fang.radius-tooth.tip);
  const energy = Math.min(budget.stock, fang.localReserve ?? budget.share);
  if (!(depth > 0 && energy > 0)) return;
  const support = rootSupport(body,fang,tooth.ux,tooth.uy);
  const limit = .52 / Math.sqrt(support.axial), power = tissueActivity(fang);
  const speed = Math.min(depth, limit) * power;
  if (!(speed > 0)) return;
  if (origin?.extension0 !== undefined) {
    // Measure motor travel in the current support frame. toothLoad already
    // accounts for all translation and rotation of the supporting tissue.
    const extension = fang.fangExtension ?? 1;
    const delta = extension - origin.extension0;
    const turn = tooth.straight ? 0 : (fang.fangBend ?? 0) - (origin.bend0 ?? 0);
    if (delta || turn) {
      const travel = (tooth.length + tooth.tip - fang.radius) * delta / extension;
      return { speed, energy, travel, sweep:tooth.first * turn, limit:limit * power };
    }
  }
  return { speed, energy };
}

// Use the final shape, including remodeled limbs. The disk boxes bound the
// entire physical width of each link. Expand only disks capable of biting.
// Gather tooth indices in body and cell order during this same walk.
// Both the guard and strike passes use these ranges. Recheck tissue
// activity at use because an intervening barb can change a cell's state.
function envelope(body, { boxes, starts, weapons, poses, anatomy }, slotIndex, circulation, origins, localIncome, rules, transportFor) {
  const index = 4*slotIndex;
  let count = starts[slotIndex];
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, armed = 0;
  const pose = anatomy.get(body);
  let bounds = pose?.n === body.massPoints.length && pose.bounds;
  // Compare in the first cell's moving frame. A pure translation,
  // including a periodic wrap, cannot expose a new part of this body.
  const tx = bounds ? body.massPoints[0].pos.x - bounds[0] : 0;
  const ty = bounds ? body.massPoints[0].pos.y - bounds[1] : 0;
  let supplies = 0, total = 0, peak = 0;
  if (!body.isUnstable) for (let i=0; i<body.massPoints.length; i++) {
    const p = body.massPoints[i];
    if (p.detached) continue;
    if (p.ring && origins) turnShell(body,p,origins,slotIndex);
    if (circulation && p.localReserve !== undefined) {
      supplies++;
      total += p.localReserve;
      if (p.localReserve > peak) peak = p.localReserve;
    }
    const { x, y } = p.pos;
    // An inactive tooth still participates in the body collision solver.
    // Its projection cannot hit, abrade a shell or draw a feeding receipt.
    let r = p.radius;
    if (p.nodeType === NodeType.PREDATOR || isSurfaceThorn(p,rules)) {
      if (p.embedded || tissueActivity(p) > 0) {
        weapons[count++] = i;
        r *= toothReach(p, rules);
        armed |= p.thorn ? THORNS : MOBILE;
      }
    }
    if (bounds) {
      const k = i*4;
      const shift = Math.max(Math.abs(bounds[k]-x+tx), Math.abs(bounds[k+1]-y+ty));
      if (shift+p.radius > bounds[k+2] || shift+r > bounds[k+3]) bounds = null;
    }
    left = Math.min(left, x - r);
    top = Math.min(top, y - r);
    right = Math.max(right, x + r);
    bottom = Math.max(bottom, y + r);
  }
  const graph = supplies && (transportFor?.(body,slotIndex) || circulate(body, circulation, localIncome,
    supplies === body.massPoints.length ? total : undefined, peak));
  if (graph && armed && count - starts[slotIndex] >= 2 && body.massPoints.length >= 8 &&
      supplies === body.massPoints.length && rules >= LINK_RULES) {
    if (!bounds || graph !== pose.graph) {
      const next = prepareSelfStrike(pose, body, graph, rules);
      if (next !== pose) anatomy.set(body,next);
      poses[slotIndex] = next;
    } else poses[slotIndex] = pose;
  } else poses[slotIndex] = null;
  boxes[index] = left;
  boxes[index + 1] = right;
  boxes[index + 2] = top;
  boxes[index + 3] = bottom;
  starts[slotIndex+1] = count;
  return armed;
}

// A pose defines the search envelope before any obstruction or contact.
// Use the same geometry when inspecting a living animal between strikes.
export function projectFang(body, fang, config, supports) {
  const tooth = toothAxis(body, fang, body._sanitizePredatorRadiusGene(fang.predatorRadiusGene) /
    config.PREDATOR_RADIUS_GENE_MAX, config.EVOLUTION_RULES >= LOAD_RULES, config.EVOLUTION_RULES, supports);
  if (!(config.EVOLUTION_RULES >= FANG_MECHANICS_RULES)) return tooth;
  // Paired research worlds can straighten a locus without erasing it
  // from the heritable plan or changing a single developmental draw.
  const straight = body.spatialGrid?.straightWeapon?.(body,fang);
  if (straight && !fang.thorn && config.EVOLUTION_RULES >= FANG_REACH_RULES) tooth.straight = true;
  return applyExtension(tooth,fang,straight ? 0 : socketAngle(fang,config.EVOLUTION_RULES));
}

// Two bodies can overlap while an individual tooth is far from every
// cell and link on the other animal. Compare in the target's image with
// rounding slack at periodic seams. Thorns keep their own projection test.
function beyond(boxes, index, x, y, reach) {
  const k = 4*index;
  return boxes[k+1] < x-reach || boxes[k] > x+reach ||
    boxes[k+3] < y-reach || boxes[k+2] > y+reach;
}

function contact(population, body, fang, neighbors, config, reefs, filters, ownIndex, guards, grid, boxes, row) {
  const { x, y } = fang.pos, reach = fang.radius * toothReach(fang, config.EVOLUTION_RULES);
  const range = reach + 32*Number.EPSILON*(config.WORLD_WIDTH + config.WORLD_HEIGHT + reach);
  let tooth;
  // A folded limb or a filter competes for first contact even in a
  // solitary animal. There is still only one impulse per tooth.
  const mechanics = config.EVOLUTION_RULES >= FANG_MECHANICS_RULES;
  if (mechanics) {
    const count = row ? row.points.length : body.massPoints.length;
    for (let k=0; k<count; k++) {
      const i = row ? row.points[k] : k;
      const p=body.massPoints[i];
      if (p===fang || p.detached) continue;
      const dx=p.pos.x-x, dy=p.pos.y-y, d2=dx*dx+dy*dy, r=reach+p.radius;
      if (d2 > r*r) continue;
      tooth ??= projectFang(body,fang,config,row?.supports);
      if (!tooth) return;
      considerSurface(tooth,{bodyRef:body, pointRef:p, originalIndex:i},dx,dy,d2,p.radius);
    }
    if (filters?.[ownIndex]) {
      tooth ??= projectFang(body,fang,config,row?.supports);
      if (!tooth) return;
      considerFilter(tooth,filters[ownIndex],x,y);
    }
  }
  // Keep the target in the same continuous image as its supporting links.
  for (let n = 0; n < neighbors.length; n += 3) {
    const j = neighbors[n], sx = neighbors[n+1], sy = neighbors[n+2];
    if (beyond(boxes,j,x-sx,y-sy,range)) continue;
    const other = population[j];
    for (let i = 0; i < other.massPoints.length; i++) {
      const p = other.massPoints[i];
      const dx = p.pos.x + sx - x, dy = p.pos.y + sy - y;
      const d2 = dx * dx + dy * dy, r = reach + p.radius;
      if (d2 > r * r || p.detached) continue;
      tooth ??= projectFang(body, fang, config,row?.supports);
      if (!tooth) return;
      considerSurface(tooth, { bodyRef: other, pointRef: p, originalIndex: i }, dx, dy, d2, p.radius);
    }
  }
  if (filters) for (let n = 0; n < neighbors.length; n += 3) {
    const span = filters[neighbors[n]];
    if (!span) continue;
    tooth ??= projectFang(body,fang,config,row?.supports);
    if (!tooth) return;
    considerFilter(tooth,span,x-neighbors[n+1],y-neighbors[n+2]);
  }
  if (config.EVOLUTION_RULES >= LINK_RULES) {
    // The only thing within reach may be the middle of a long limb. Its
    // two ends can both be outside the tooth's search disk.
    if (!tooth && !neighbors.length && body.springs.length < 2) return;
    tooth ??= projectFang(body,fang,config,row?.supports);
    if (!tooth) return;
    considerLinks(tooth,fang,body,x,y,row?.links);
    for (let n = 0; n < neighbors.length; n += 3) {
      const j = neighbors[n], a = x-neighbors[n+1], b = y-neighbors[n+2];
      if (!beyond(boxes,j,a,b,range)) considerLinks(tooth,fang,population[j],a,b);
    }
    if (guards) {
      // A nearby fang can hit this spine even if no tissue is within
      // stabbing distance. Preserve its first obstruction in either case.
      if (tooth.thorn) return tooth;
      considerThorns(tooth,body,fang,neighbors,guards,reefs,grid);
    }
    if (tooth.item && exposed(tooth,body,fang,reefs,false)) return tooth;
    return;
  }
  if (!tooth?.item || !exposed(tooth, body, fang, reefs, !mechanics) || strutShields(tooth, fang, body)) return;
  // The closest intervening strut may belong to a third animal whose
  // endpoint cells are both outside the tooth's search disk.
  for (let n = 0; n < neighbors.length; n += 3)
    if (strutShields(tooth, fang, population[neighbors[n]], neighbors[n+1], neighbors[n+2])) return;
  return tooth;
}

// If two teeth compete for a finite layer, the one furthest into its
// available reach acts first. IDs settle exact ties, never the worker order.
function compare(a, b) {
  return a.depth - b.depth || a.body.id - b.body.id || a.index - b.index;
}

export class FangPass {
  constructor() {
    this.work = {};
    this.boxes = new Float64Array(0);
    this.armed = [];
    this.neighbors = [];
    this.circulation = {};
    this.starts = [0];
    this.weapons = [];
    this.poses = [];
    this.anatomy = new WeakMap();
  }

  finish(population, config, grid, reefs, origins, onTear, onWound, fluid, transportFor) {
    grid.weaponAudit?.pose?.(population,config);
    // An offline observer can inspect reach without switching off worker
    // metabolism for the per-weapon cost ledger.
    grid.fangSurvey?.pose(config);
    const { armed, neighbors, starts, weapons } = this;
    if (this.boxes.length < 4 * population.length) this.boxes = new Float64Array(5 * population.length);
    const boxes = this.boxes;
    const circulation = config.EVOLUTION_RULES >= CIRCULATION_RULES && this.circulation;
    const localIncome = config.EVOLUTION_RULES >= LOCAL_ENERGY_RULES;
    const local = config.EVOLUTION_RULES >= RING_RULES;
    const mechanics = config.EVOLUTION_RULES >= FANG_MECHANICS_RULES;
    const canFoul = config.EVOLUTION_RULES >= FILTER_RULES;
    const strands = usesFilterWeb(config.EVOLUTION_RULES);
    let any = false, filters;
    for (let i = 0; i < population.length; i++) {
      armed[i] = envelope(population[i], this, i, circulation, local && origins, localIncome, config.EVOLUTION_RULES, transportFor);
      if (strands && population[i].filterWeb) {
        const span = filterSpan(population[i]);
        if (span) {
          (filters ??= [])[i] = span;
          const k = i*4;
          boxes[k] = Math.min(boxes[k],span.x);
          boxes[k+1] = Math.max(boxes[k+1],span.x);
          boxes[k+2] = Math.min(boxes[k+2],span.y);
          boxes[k+3] = Math.max(boxes[k+3],span.y);
        }
      }
      if (armed[i]) any = true;
      if (neighbors[i]) neighbors[i].length = 0;
    }
    const barbs = origins?.impacts?.barbs;
    if (barbs?.length) strikeBarbs(barbs, grid, config, onWound);
    if (!any) return;

    // Sparse lists hold only numeric slots and offsets, never retired bodies.
    const intercept = config.EVOLUTION_RULES >= INTERCEPTION_RULES;
    let guards;
    visitSweeps(boxes, population.length, config.WORLD_WIDTH, config.WORLD_HEIGHT, this.work,
      (i, j, sx = 0, sy = 0) => {
        if (armed[i]) (neighbors[i] ??= []).push(j, sx, sy);
        if (armed[j]) (neighbors[j] ??= []).push(i, -sx, -sy);
        if (intercept) {
          if ((armed[i]&THORNS) && (armed[j]&MOBILE)) ((guards ??= [])[i] ??= []);
          if ((armed[j]&THORNS) && (armed[i]&MOBILE)) ((guards ??= [])[j] ??= []);
        }
      }, config.GRID_CELL_SIZE, true);

    // Only prepare spines whose owner overlaps a mobile fang's envelope.
    // Reuse that same scan when resolving the thorn's own puncture.
    if (guards) for (let i=0; i<guards.length; i++) {
      const row=guards[i];
      if (!row) continue;
      const defender=population[i];
      for (let j=starts[i]; j<starts[i+1]; j++) {
        const index = weapons[j], point = defender.massPoints[index];
        if (!point.thorn || point.detached || !tissueActivity(point) || grid.omitThorn?.(defender,point)) continue;
        const guard=contact(population,defender,point,neighbors[i],config,reefs,filters,i,guards,grid,boxes,selfStrikeRow(this.poses[i],index));
        if (guard) row[index]={guard,point,defender,index};
      }
    }
    const hits = [];
    for (let i = 0; i < population.length; i++) {
      if (!armed[i] || (!mechanics && !neighbors[i]?.length)) continue;
      const body = population[i];
      let dye;
      for (let j=starts[i]; j<starts[i+1]; j++) {
        const index = weapons[j], fang = body.massPoints[index];
        if (barbs?.length && (fang.detached || (!fang.embedded && !tissueActivity(fang)))) continue;
        const prepared = fang.thorn && guards?.[i];
        if (fang.thorn && !prepared && grid.omitThorn?.(body,fang)) continue;
        // A completely withdrawn socket cannot project a tip. Keep its
        // swept box (other fangs can still hit it) and release any old
        // hold through the same branch as a missed contact.
        const tooth = prepared ? prepared[index]?.guard :
          mechanics && !fang.thorn && fang.fangExtension === 0 ? null :
          contact(population, body, fang, neighbors[i] ?? EMPTY, config, reefs, filters, i, fang.thorn ? null : guards, grid, boxes,selfStrikeRow(this.poses[i],index));
        if (prepared && (!tooth?.item || !exposed(tooth,body,fang,reefs,false))) continue;
        // A caught tooth is physically occupied, even if its cell has
        // since run out of energy. Use the ordinary contact geometry and
        // face ordering. Never snap to another cell after compaction or
        // reach through an obstacle. Releasing also uses this contact.
        const hold = fang.embedded;
        if (hold) {
          if (!tooth?.tip || tooth.item.web || tooth.item.link || tooth.item.guard || tooth.item.bodyRef.id !== hold.id ||
              tooth.item.pointRef.policyOrigin !== hold.site) {
            fang.embedded = undefined;
            continue;
          }
          if (config.EVOLUTION_RULES < BITE_PRESSURE_RULES) {
            hits.push({ tooth, body, fang, index, depth: -1, hold });
            continue;
          }
        }
        if (!tooth) continue;
        // Recognition happens after finding the first physical obstruction.
        // A protected limb still screens everything behind it. Give up the
        // stroke (including any hold) before pressure, cutting or feeding.
        // Private replay control. Keep the first obstruction, including
        // a folded limb, so a spared surface never exposes the one behind.
        if (tooth.thorn && tooth.item.bodyRef === body && grid.omitOwnThorn?.(body,fang)) continue;
        if (config.EVOLUTION_RULES >= KIN_RULES && withholdBite(body, fang, tooth, grid, config.EVOLUTION_RULES)) {
          if (hold) fang.embedded = undefined;
          continue;
        }
        // A spine that stopped a fang cannot also attack the tissue on
        // the other side. The common pose is settled before applying loads.
        if (tooth.item.guard) tooth.item.guard.intercepted = true;
        if (tooth.item.web || (tooth.item.link && config.EVOLUTION_RULES < PURSUIT_RULES) ||
            tooth.item.guard || tooth.thorn) {
          hits.push({ tooth, body, fang, index, depth: tooth.first / tooth.length, bodySlot:i });
          continue;
        }
        // Use the body's own dye sample from this turn. Do not re-sample
        // water after other animals have discharged into it.
        dye ??= body._resolveDyeEffectScale(body.lastDyeEcologyState, {
          affinityKey: 'PREDATOR', weight: Math.max(0, Number(config.DYE_PREDATOR_EFFECT_WEIGHT) || .65),
        });
        const sap = (config.ENERGY_SAPPED_PER_PREDATION_BASE +
          config.ENERGY_SAPPED_PER_PREDATION_MAX_BONUS * tooth.strength) * dye;
        hits.push({ tooth, body, fang, sap, index, depth: hold ? -1 : tooth.first / tooth.length, hold, bodySlot:i });
      }
    }
    if (!hits.length) return;
    // A creature cannot pass on energy it receives in this same instant,
    // or use a loss to make space for another meal. Still feel a full bite.
    const budgets = new Map();
    function budget(b) {
      if (!budgets.has(b)) budgets.set(b, { stock: b.creatureEnergy, room: b.currentMaxEnergy - b.creatureEnergy,
        share: Math.max(0, b.creatureEnergy) / b.massPoints.length });
      return budgets.get(b);
    }
    const max = config.ENERGY_SAPPED_PER_PREDATION_BASE + config.ENERGY_SAPPED_PER_PREDATION_MAX_BONUS;
    hits.sort(compare);
    for (const hit of hits) {
      const { tooth, body, fang, sap } = hit;
      if (tooth.intercepted) continue;
      // Read the actual remaining intake limit before the drive can cost
      // energy. Observing a hit must not initialize either body's budget.
      grid.fangSurvey?.contact(body,fang,tooth,hit.hold,
        budgets.get(body)?.room ?? body.currentMaxEnergy-body.creatureEnergy);
      if (tooth.item.web) {
        const load = cutFilter(tooth,body,fang,grid,onTear);
        if (mechanics && load && !tooth.thorn) stressFang(body,fang,tooth,load,0,grid);
        continue;
      }
      const { bodyRef: prey, pointRef: target, link } = tooth.item;
      // Existing occupants of the mesh see a common pose for this tick,
      // but a fully severed span cannot transmit a second impulse.
      if (link?.fray >= 1) continue;
      if (hit.hold) {
        if (!pullEmbedded(body,fang,prey,target,tooth.x,tooth.y,tooth,hit.hold,grid)) {
          fang.embedded = undefined;
        } else if (config.EVOLUTION_RULES >= BITE_PRESSURE_RULES && !grid.omitEmbeddedMeal?.(body,prey,fang,target)) {
          const receiver = budget(body), source = budget(prey);
          startLateContact(fang,config.EVOLUTION_RULES);
          const before = body.creatureEnergy;
          const supply = config.EVOLUTION_RULES >= WOUND_RULES ? woundSupply(prey,target,source.share) : undefined;
          const paid = drawThroughFang(tooth,body,fang,grid,hit.hold,Math.min(receiver.room,source.stock),
            supply?.total ?? target.localReserve ?? source.share,max > 0 ? sap / max : 0);
          if (paid > 0) {
            debitWound(prey,target,source.share,paid,supply);
            source.stock -= paid;
            receiver.room -= paid;
            hit.income = body.creatureEnergy-before;
            grid.observePartnerWound?.(body,prey,fang,target,paid,hit.income,false);
            punctureDefense(body,fang,prey,target,paid,grid);
          }
        }
        continue;
      }
      const receiver = budget(body), source = budget(prey);
      // Geometry is shared. Re-evaluate velocities in stable contact order
      // so two touching arms cannot spend the same kinetic energy twice.
      // A replay can isolate one contact after all earlier reactions, before
      // this impulse changes either velocity, the coating or the payment.
      let drive;
      if (config.EVOLUTION_RULES >= BITE_PRESSURE_RULES && !grid.omitBitePressure?.(body,prey,fang,target ?? link)) {
        const i = hit.bodySlot;
        const before = config.EVOLUTION_RULES >= FANG_REACH_RULES && origins?.starts && !tooth.thorn
          ? slot({grid:origins.points,start:origins.starts[i],end:origins.starts[i+1]},fang,hit.index) : null;
        drive = socketDrive(body,fang,tooth,receiver,before);
      }
      const load = config.EVOLUTION_RULES >= LOAD_RULES
        ? toothLoad(tooth, body, fang, true, grid.omitFangFriction?.(body, prey, fang, target ?? link) === true, drive)
        : undefined;
      // Count resolved geometry even when relative motion supplies no work.
      // The wound and meal observers below only see successful transfers.
      grid.weaponAudit?.contact(body,fang,tooth,load);
      if (load?.driveCost) {
        const cost = load.driveCost;
        debitCell(body,fang,receiver.share,cost);
        receiver.stock -= cost;
        body.creatureEnergy -= cost;
        body.energyCostFromPredatorNodes += cost;
      }
      if (tooth.item.guard) {
        if (load) {
          if (load.fangLoad > 0) addPressure(fang,load.fangLoad,load.nx,load.ny,true);
          if (load.targetLoad > 0) addPressure(target,load.targetLoad,-load.nx,-load.ny,true);
          stressFang(body,fang,tooth,load,0,grid);
        }
        grid.observeInterception?.(body,fang,prey,target,tooth,load);
        continue;
      }
      if (link) {
        const fray = link.fray ?? 0;
        if (load) strikeLink(tooth,body,fang,grid,load);
        if (config.EVOLUTION_RULES >= PURSUIT_RULES && !tooth.thorn && body !== prey) {
          startLateContact(fang,config.EVOLUTION_RULES);
          hit.income = drawThroughLink(tooth,body,fang,grid,source,receiver,max > 0 ? sap/max : 0,fray);
        }
        if (load && !tooth.thorn) stressFang(body,fang,tooth,load,0,grid);
        continue;
      }
      if (local && load) load.patch = contactPatch(target,load,config.EVOLUTION_RULES);
      if (load && config.EVOLUTION_RULES >= BEARING_RULES) load.directional = true;
      const before = load?.patch?.before ?? target.shell ?? 0;
      if (circulation && load) load.available = target.localReserve ?? source.share;
      // Thorn wounds are limited by actual work and local reserves. No
      // gut capacity, dietary bonus or hunger scales a passive puncture.
      const intake = tooth.thorn ? 1 : circulation ? (max > 0 ? sap / max : 0) : sap;
      if (!tooth.thorn) startLateContact(fang, config.EVOLUTION_RULES);
      const self = body === prey;
      if (mechanics && load) load.mechanics = true;
      if (load && config.EVOLUTION_RULES >= FRACTURE_RULES) load.structural = true;
      const supply = config.EVOLUTION_RULES >= WOUND_RULES && load?.work > 0 && !self && !tooth.thorn
        ? woundSupply(prey,target,source.share) : undefined;
      if (supply) load.feedStock = supply.total;
      const beforeMeal = body.creatureEnergy;
      const paid = strike(tooth, body, fang, grid, intake, self || tooth.thorn ? source.stock : Math.min(receiver.room, source.stock), load) ?? 0;
      // Only material actually removed from this footprint abrades the
      // edge. A stationary touch, a missed tip or an open wound cannot.
      if (canFoul && before > 0 && load) {
        const lost = before - (load.patch?.after ?? target.shell);
        if (lost > 0 && prey.surfaceGenes.hardness > 0)
          fang.fouling = Math.min(1,(fang.fouling ?? 0) + .65*lost*prey.surfaceGenes.hardness);
      }
      if (circulation && paid > 0) debitWound(prey,target,source.share,paid,supply);
      source.stock -= paid;
      // The settled withdrawal already includes the available liquid limit.
      // Record liquid income after packing provisions, before later hits
      // or armor reactions change the balances. A thorn has no intake.
      if (paid > 0 && !self) grid.observePartnerWound?.(body,prey,fang,target,paid,
        tooth.thorn ? 0 : body.creatureEnergy-beforeMeal,!!tooth.thorn);
      if (mechanics && load) {
        if (config.EVOLUTION_RULES >= CLASP_RULES && target.hardening > 0 && load.work > 0)
          hit.reaction = load;
        if (target.nectar > 0 && config.EVOLUTION_RULES >= NECTAR_RULES)
          gumTip(body,fang,prey,target,load,grid);
        if (load.cutWork > 0) {
          woundJoint(prey, target, load, grid);
          if (config.EVOLUTION_RULES >= RESERVOIR_RULES && target.dyeStock > 0)
            ruptureDye(body, fang, prey, target, load, fluid, grid, config.EVOLUTION_RULES);
          if (config.EVOLUTION_RULES >= EMBEDDING_RULES && target.policyOrigin) {
            const hold = embedTooth(body,fang,prey,target,tooth,load,grid,config.EVOLUTION_RULES);
            if (hold) {
              fang.embedded = { ...hold, id:prey.id, site:target.policyOrigin };
              grid.observeEmbedding?.(body,fang,prey,target,fang.embedded);
            }
          }
        }
        if (paid > 0 && (self || tooth.thorn)) onWound?.(body,fang,prey,target,load,paid);
        if (tooth.thorn) {
          injectVenom(body,fang,prey,target,load.penetration,grid);
          grid.observeThorn?.(body,prey,fang,target,tooth,load,before,load.patch?.after ?? target.shell ?? 0,paid);
        } else stressFang(body,fang,tooth,load,load.penetration ?? 0,grid);
        // Even a drained cell can release stored toxin into incoming liquid.
        if (fang.nodeType === NodeType.PREDATOR) punctureDefense(body,fang,prey,target,
          supply ? Math.max(load.penetration ?? 0,paid) : load.penetration,grid);
        if (self) grid.observeSelfStrike?.(body,fang,target,tooth,load,before,load.patch?.after ?? target.shell ?? 0,paid);
      }
      if (self || tooth.thorn) continue;
      if (localIncome && paid > 0) hit.income = body.creatureEnergy - beforeMeal;
      if (load !== undefined) grid.observeLoad?.(body, prey, fang, target, tooth, load, before, load?.patch?.after ?? target.shell ?? 0, paid);
      receiver.room -= paid;
    }
    // Another tooth can strike the very fang that just fed. Settle all
    // withdrawals first, then deposit only what remained after storage.
    if (localIncome) for (const { body, fang, income } of hits) {
      if (!(income > 0)) continue;
      if (fang.localReserve === undefined) openLocal(body, budgets.get(body).stock);
      creditLocal(body, fang, income);
    }
    if (localIncome) for (const body of budgets.keys()) settleLocal(body,circulation);
    // Simultaneous strikes all see the same prior contraction. A response
    // spends only the stock still present after the last withdrawal.
    if (config.EVOLUTION_RULES >= CLASP_RULES) for (const {tooth,reaction} of hits) {
      if (!reaction) continue;
      const {bodyRef,pointRef} = tooth.item;
      const paid = reactArmor(bodyRef,pointRef,reaction.work,reaction.width);
      if (paid > 0) grid.observeHardening?.(bodyRef,pointRef,paid);
    }
  }
}
