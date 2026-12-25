import { FANG_MECHANICS_RULES, FANG_REACH_RULES, mendFang } from '../engine/fangMechanics.mjs';
import { isSurfaceThorn } from './weaponGenes.mjs';
import { VENOM_RULES, maintainVenom } from './thornVenom.mjs';
import { maintainDefense } from './fangDefense.mjs';
import { localPower } from './tissuePower.mjs';
import { availableLocal, spendLocal } from '../engine/localEnergy.mjs';
import { packMeal } from './provisions.mjs';
import { receiveMeal } from './uptake.mjs';
import { LOCAL_COAT_RULES } from './surfaceGenes.mjs';
import { renewRing, wearPatch } from './shellRing.mjs';
import { addPressure } from './pressureBearing.mjs';
import { tissueActivity, feedingActivity } from './dyeChemistry.mjs';
import { CLASP_RULES, surfaceOpenness } from './claspGenes.mjs';
// R104. All distances are in world units. The capsule follows the current
// mesh, so a bent or missing support changes the next contact immediately.
export const TOOTH_REACH = 2.2;
export { FANG_REACH_RULES };
export const MAX_TOOTH_REACH = 2 * TOOTH_REACH;
export const REPAIR_DELAY = 24;

// Fully supported outer radius in cell radii, including the rounded tip.
// Width is independent. Only the distance from the socket to the tip
// changes, so a longer tooth loads the same support at a longer lever arm.
export function toothReach(fang, rules) {
  if (isSurfaceThorn(fang,rules)) return 1.75;
  if (!(rules >= FANG_REACH_RULES) || fang.thorn || !Number.isFinite(fang.fangReach)) return TOOTH_REACH;
  return TOOTH_REACH * Math.max(.7, Math.min(2, fang.fangReach));
}

export const shellUnitCost = (hardness, radius) => (5 + 4 * hardness) / 4 * radius * radius;

export function coverageGoal(genes, degree) {
  const end = Math.max(0, Math.min(1, (4 - degree) / 3));
  return genes.coat * (1 - .8 * Math.abs(end - genes.bias));
}

// Price by area. Repair draws from the same reserve as locomotion and is
// throttled when reserves fall. No stored food value is minted on shedding.
// Use the live degree counts already built for hydrodynamics.
export function depositShell(body, dt, tick, local = false, rules = 0) {
  const g = body.surfaceGenes;
  if (!g || !(dt > 0 && body.creatureEnergy > 0)) return;
  const rate = .30 * dt * Math.min(1, body.creatureEnergy / 50);
  const perSite = rules >= LOCAL_COAT_RULES;
  let spent = 0;
  for (const p of body.massPoints) {
    if (local && rules >= FANG_MECHANICS_RULES) {
      spent += mendFang(body,p,dt,body.creatureEnergy-spent);
      spent += maintainDefense(body,p,dt,body.creatureEnergy-spent);
      if (rules >= VENOM_RULES) spent += maintainVenom(body,p,dt,body.creatureEnergy-spent);
      if (rules >= CLASP_RULES && p.reactionArmor > 0)
        p.reactionArmor = Math.max(0, p.reactionArmor - .2 * dt) || undefined;
    }
    // Wipe adhesive and renew an abraded edge before laying down new
    // coating. This uses local supply, independent of the tooth's ability
    // to feed, so even a completely fouled tooth can recover.
    if (local && p.fouling > 0) {
      const unit = 1.2 * p.radius * p.radius;
      const clean = Math.min(p.fouling, .4 * dt * localPower(p),
        availableLocal(body,p) / unit, (body.creatureEnergy - spent) * .1 / unit);
      if (clean > 0) {
        const paid = spendLocal(body,p,clean * unit);
        spent += paid;
        body.spatialGrid?.weaponAudit?.spend(body,p,'clean',paid);
        p.fouling -= clean;
      }
    }
    const unit = shellUnitCost(g.hardness, p.radius);
    const growth = local ? Math.min(rate * localPower(p), availableLocal(body,p)/unit)
      : rate * localPower(p);
    const prior = spent;
    const target = perSite ? p.coatTarget : coverageGoal(g, p.linkCount);
    const old = p.shell ?? 0;
    if (p.ring) {
      const deposit = tick - p.shellHit > REPAIR_DELAY ? Math.min(growth,(body.creatureEnergy-spent)*.1/unit) : 0;
      spent += renewRing(p,target,.12*dt,deposit,unit);
    } else if (old > target) {
      // An old tip can become an interior joint as its arm develops.
      p.shell = Math.max(target, old - .12 * dt);
    } else if (old < target && (p.shellHit === undefined || tick - p.shellHit > REPAIR_DELAY)) {
      const amount = Math.min(target - old, growth, (body.creatureEnergy - spent) * .1 / unit);
      if (!(amount > 0)) continue;
      p.shell = Math.min(target, old + amount);
      spent += (p.shell - old) * unit;
    }
    if (local && spent > prior) spendLocal(body,p,spent-prior);
  }
  if (spent > 0) {
    body.creatureEnergy -= spent;
    body.energyCostFromBaseNodes += spent;
  }
}

// Intact meshes are unwrapped across seams. Average unit vectors so long
// joints don't overwhelm short ones. With no resultant, only the actual
// core is available, with no arbitrary preferred world direction.
export function toothAxis(body, fang, strength, supported = false, rules = 0, supports) {
  let x = 0, y = 0;
  const count = supports ? supports.length : body.springs.length;
  for (let i=0; i<count; ++i) {
    const s = body.springs[supports ? supports[i] : i];
    const q = s.p1 === fang ? s.p2 : s.p2 === fang ? s.p1 : null;
    if (!q || q.detached || (supported && s.detached)) continue;
    const dx = fang.pos.x - q.pos.x, dy = fang.pos.y - q.pos.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 1e-8) { x += dx / d; y += dy / d; }
  }
  const n = Math.sqrt(x * x + y * y);
  let tip = n > 1e-8 ? fang.radius * (.2 + .58 * strength) : 0;
  // A single aligned spring provides full reach. Opposing supports pull
  // the projection back in. Once the rounded end fits inside the cell,
  // use the core, avoiding a singular axis as the directions cancel.
  const length = (toothReach(fang, rules) * fang.radius - tip) * (supported ? Math.min(1, n) : 1);
  if (supported && length + tip <= fang.radius) tip = 0;
  return { ux: tip ? x / n : 0, uy: tip ? y / n : 0, tip, strength,
    length: tip ? length : fang.radius, first: Infinity, item: null };
}

// Earliest intersection of a rounded tooth and a circular surface. Never
// inspect material or available energy to decide which cell is in front.
function entryAlongAxis(tooth, dx, dy, radius) {
  const along = dx * tooth.ux + dy * tooth.uy;
  if (along <= 0) return Infinity;
  const side = dx * tooth.uy - dy * tooth.ux;
  const r = radius + tooth.tip;
  return Math.abs(side) <= r ? along - Math.sqrt(r * r - side * side) : Infinity;
}

// x,y are the already wrapped displacements *toward* the other cell.
export function considerSurface(tooth, item, x, y, d2, radius) {
  const t = tooth.tip ? entryAlongAxis(tooth, x, y, radius) : Math.sqrt(d2) - radius;
  if (t > tooth.length || t > tooth.first) return;
  if (t === tooth.first) {
    const old = tooth.item;
    // Geometry first, stable identity only for coincident surfaces.
    const order = d2 - tooth.d2 || x - tooth.x || y - tooth.y ||
      item.bodyRef.id - old.bodyRef.id || item.originalIndex - old.originalIndex;
    if (!(order < 0)) return;
  }
  tooth.first = t;
  tooth.item = item;
  tooth.x = x;
  tooth.y = y;
  tooth.d2 = d2;
  tooth.radius = radius;
}

// Suppress a hit through the animal's own folded limb or through rock.
// Only query the reef index for a tooth which has found an actual target.
export function exposed(tooth, body, fang, reefs, checkOwn = true) {
  const { x, y } = fang.pos;
  if (!tooth.tip) {
    const n = Math.sqrt(tooth.d2);
    if (!n) return true;
    tooth.ux = tooth.x / n;
    tooth.uy = tooth.y / n;
  }
  const blocked = (px, py, radius) => {
    const dx = px - x, dy = py - y;
    const t = entryAlongAxis(tooth, dx, dy, radius);
    return t <= tooth.first;
  };
  if (checkOwn) for (const p of body.massPoints) {
    if (p !== fang && !p.detached && blocked(p.pos.x, p.pos.y, p.radius)) return false;
  }
  const r = tooth.length + tooth.tip;
  const rocks = reefs?.visible?.(x - r, y - r, x + r, y + r) ?? reefs?.rocks;
  if (rocks) for (const rock of rocks) if (blocked(rock.x, rock.y, rock.radius)) return false;
  return true;
}

// A model of local coating loss. The narrow and broad terms coexist,
// and both can contribute even when the cells have no relative motion.
function shellWear(strength, hard, normal, slide, potential, power) {
  const puncture = (1 - strength) * hard * normal * normal;
  const rake = strength * (1 - hard) * (.25 + .75 * slide);
  return (.006 + .06 * (puncture + rake)) * (.3 + .7 * normal) * (potential / power);
}

// Work per unit cutting width in mass * (world units/tick)^2. These are
// material parameters in the simulator's units. No term matches a kind of
// fang to a kind of defense. The exposed intake saturates at gland capacity.
const LAYER_WORK = .015;
const OPEN_WORK = .00025;

// The struck tissue contracts under load even when its outer coating
// stays intact. Apply only after all strikes and local meals have settled.
// At a fixed width, several small hits have the effect of their summed
// work. The living cell funds the response and never gains shell material.
export function reactArmor(body, p, work, width) {
  const prior = p.reactionArmor ?? 0;
  if (!(p.hardening > prior && work > 0 && width > 0 && body.creatureEnergy > 0) || p.detached) return 0;
  const price = .45 * p.radius * p.radius;
  const response = (p.hardening - prior) * -Math.expm1(-work / (3 * OPEN_WORK * width));
  const cost = Math.min(price * response, availableLocal(body,p), body.creatureEnergy);
  if (!(body.creatureEnergy - cost < body.creatureEnergy)) return 0;
  const paid = spendLocal(body,p,cost);
  body.creatureEnergy -= paid;
  body.energyCostFromBaseNodes += paid;
  p.reactionArmor = Math.min(p.hardening, prior + paid / price);
  return paid;
}

// Price of a full layer for a cutting edge with positive sharpness.
// Multiply by the remaining fraction only after accounting for the edge.
export function layerWork(width, hardness, sharpness = 1) {
  return width * LAYER_WORK * (1 + 3 * hardness) / sharpness;
}

// Physical contact can wear material even when the attacker has no room to
// eat. Only encounters with a positive feeding budget enter the bite ledger.
function press(tooth, body, fang, grid, sap, limit, load) {
  const { pointRef: target, bodyRef: prey } = tooth.item;
  if (load.fangLoad > 0) addPressure(fang,load.fangLoad,load.nx,load.ny,load.directional);
  if (load.targetLoad > 0) addPressure(target,load.targetLoad,-load.nx,-load.ny,load.directional);
  const before = load.patch?.before ?? target.shell ?? 0;
  // A dulled edge spends a smaller fraction of its mechanical work
  // cutting. The remainder dissipates without opening the coating.
  const sharpness = (1 - (fang.fouling ?? 0)) * (1 - (fang.edgeWear ?? 0));
  // The pass can foul or chip the edge before post-contact observers run.
  if (grid.observeBiteFlow || grid.observeLoad || grid.observeStrike) load.sharpness = sharpness;
  if (!(sharpness > 0)) return;
  const price = before ? layerWork(load.width, prey.surfaceGenes.hardness, sharpness) : 0;
  const spent = before * price;
  // Mechanical damage uses the residual cutting work even if the
  // predator has no space left or the victim's local store is empty.
  if (load.structural) load.cutWork = Math.max(0,load.work-spent)*sharpness;
  let stationary = 0;
  if (before > 0) {
    const remaining = Math.min(before, Math.max(0, spent - load.work) / price);
    if (load.patch) wearPatch(target,load.patch,remaining,grid.surfaceTick);
    else {
      target.shell = remaining;
      if (target.shell < before) target.shellHit = grid.surfaceTick;
    }
    if (grid.observeStrike || grid.observeBiteFlow) {
      stationary = Math.min(before, Math.max(0, spent - load.normalWork) / price);
      if (load.patch) stationary = load.work === load.normalWork ? load.patch.after :
        Math.max(load.patch.after,stationary);
    }
  }
  const cap = Math.min(limit, body.currentMaxEnergy - body.creatureEnergy, prey.creatureEnergy);
  const rate = sap * (1 - .3 * (fang.shell ?? 0));
  // A partially inhibited fang can still wear a coat through physical
  // contact. Scale uptake after the ordinary local stock limit.
  // Contracted tissue exposes less liquid after the coating opens. The
  // same restriction limits a fang's own intake. A thorn has no intake.
  const activity = tooth.thorn ? tissueActivity(fang) : feedingActivity(fang);
  const flow = (load.available === undefined ? rate : load.available * Math.min(1, rate)) *
    activity * surfaceOpenness(target);
  if (load.mechanics) {
    // A full stomach does not prevent puncture, toxin release or injury.
    load.penetration = load.work > spent ? flow * -Math.expm1(-(load.work-spent)/(OPEN_WORK*load.width)) : 0;
    if (body === prey || tooth.thorn) {
      const lost = Math.min(limit,prey.creatureEnergy,load.available ?? 0,load.penetration);
      if (!(lost > 0 && prey.creatureEnergy-lost < prey.creatureEnergy)) return 0;
      prey.creatureEnergy -= lost;
      if (body === prey) target.selfWound = (target.selfWound ?? 0) + lost;
      return lost;
    }
  }
  // Neighbors can supply a meal through the opening, without changing
  // penetration, coating wear, self-injury or passive thorn damage.
  const feedFlow = load.feedStock === undefined ? flow :
    load.feedStock * Math.min(1,rate) * activity * surfaceOpenness(target);
  const draw = work => Math.min(cap, feedFlow * -Math.expm1(-work / (OPEN_WORK * load.width)));
  const potential = draw(load.work);
  if (!(potential > 0 && body.creatureEnergy + potential > body.creatureEnergy)) return;
  const paid = load.work > spent ? draw(load.work - spent) : 0;
  return transfer(tooth, body, fang, grid, before, paid, potential, load.normal, load.signed,
    Math.min(1, Math.abs(load.signed) / (.15 * (tooth.radius + tooth.tip))), stationary, load);
}

// The first tissue pays at most once per tooth and step. Legacy wear uses the
// fraction of a stroke the predator has room for. Only residual work after
// breaking the covering can reach liquid reserves, even at a glancing hit.
export function strike(tooth, body, fang, grid, sap, limit = Infinity, load) {
  const { pointRef: target, bodyRef: prey } = tooth.item;
  if (body !== prey && !tooth.thorn) fang.feedingContact = true;
  if (load === null) return;
  if (load) return press(tooth, body, fang, grid, sap, limit, load);
  const cap = Math.min(limit, body.currentMaxEnergy - body.creatureEnergy);
  if (!(cap > 0 && prey.creatureEnergy > 0 && sap > 0)) return;
  const r = tooth.radius + tooth.tip;
  const side = (tooth.x * tooth.uy - tooth.y * tooth.ux) / r;
  const normal = Math.sqrt(Math.max(0, 1 - side * side));
  const power = sap * (.35 + .65 * normal) * (1 - .3 * (fang.shell ?? 0));
  const potential = Math.min(cap, prey.creatureEnergy, power);
  if (!(body.creatureEnergy + potential > body.creatureEnergy)) return;
  const before = target.shell ?? 0;
  let paid = potential, lateral = 0, slide = 0, stationary = 0, signed = 0;
  if (before > 0) {
    const hard = prey.surfaceGenes.hardness;
    // Estimate sliding from relative cell-center motion along the tangent.
    // The width term retains a quarter of its weight even at zero slip.
    const nx = tooth.ux * normal + tooth.uy * side;
    const ny = tooth.uy * normal - tooth.ux * side;
    const dx = (fang.pos.x - fang.prevPos.x) - (target.pos.x - target.prevPos.x);
    const dy = (fang.pos.y - fang.prevPos.y) - (target.pos.y - target.prevPos.y);
    signed = dy * nx - dx * ny;
    lateral = Math.abs(signed);
    slide = Math.min(1, lateral / (.15 * r));
    const wear = shellWear(tooth.strength, hard, normal, slide, potential, power);
    // Local control for observers only. Keep geometry, remaining material
    // and energy constraints identical. Never feed this result back.
    if (grid.observeStrike || grid.observeBiteFlow)
      stationary = Math.max(0, before - shellWear(tooth.strength, hard, normal, 0, potential, power));
    target.shell = Math.max(0, before - wear);
    target.shellHit = grid.surfaceTick;
    paid = before >= wear ? 0 : potential * (1 - before / wear);
  }
  return transfer(tooth, body, fang, grid, before, paid, potential, normal, signed, slide, stationary);
}

// The same receipt settles both an opening bite and fluid arriving
// through a barbed head that is still inside the original wound.
export function meal(tooth, body, fang, grid, paid, target = tooth.item.pointRef) {
  const { bodyRef: prey, link, fraction } = tooth.item;
  if (paid > 0 && body.creatureEnergy + paid > body.creatureEnergy && prey.creatureEnergy - paid < prey.creatureEnergy) {
    prey.creatureEnergy -= paid;
    // Matched replay only. Keep the wound, coating loss, recoil and
    // local prey debit, but forfeit this animal's meal before storage.
    if (grid.forfeitFangMeal?.(body,prey,fang,target,paid)) return paid;
    body.creatureEnergy = Math.min(body.currentMaxEnergy, body.creatureEnergy + paid);
    body.energyGainedFromPredation += paid;
    if (body.provisions) packMeal(body, 'prey', paid);
    receiveMeal(fang, paid, grid.surfaceTick, 'prey');
    if (link) {
      grid.observeLinkBite?.(body,prey,fang,link,paid,fraction);
      grid.observeBiteFlow?.link?.(body,prey,fang,link,paid,fraction,target);
    }
    grid.observeExchange?.(body, prey, paid, fang, target, tooth.d2, fang.radius + tooth.radius);
    return paid;
  }
  return 0;
}

export function drawThroughFang(tooth, body, fang, grid, hold, limit, available, sap) {
  const { pointRef: target, bodyRef: prey } = tooth.item;
  if (body === prey || fang.thorn || !(hold.depth > 0 && hold.head > 0)) return 0;
  fang.feedingContact = true;
  // Flow falls as the head slips out. A fully seated head can draw up
  // to a quarter of the accessible liquid in one tick. Dyes,
  // closing pores, fouling, recoil, poison and local power still matter.
  const depth = Math.min(1,hold.depth/hold.head);
  const rate = Math.min(1,sap*(1-.3*(fang.shell ?? 0)));
  const flow = .25 * depth * available * rate * feedingActivity(fang) * surfaceOpenness(target);
  const paid = meal(tooth,body,fang,grid,Math.min(flow,limit,prey.creatureEnergy,body.currentMaxEnergy-body.creatureEnergy));
  if (paid > 0) {
    grid.observeEmbeddedMeal?.(body,prey,fang,target,paid);
    grid.observeBiteFlow?.embedded?.(body,prey,fang,target,paid);
  }
  return paid;
}

function transfer(tooth, body, fang, grid, before, paid, potential, normal, signed, slide, stationary, load) {
  const { pointRef: target, bodyRef: prey } = tooth.item;
  const lateral = Math.abs(signed);
  paid = meal(tooth,body,fang,grid,paid);
  const after = load?.patch?.after ?? target.shell ?? 0;
  grid.observeStrike?.(body, prey, fang, target, paid, before, after, potential,
    tooth.tip, fang.radius, normal, lateral, slide, stationary, load);
  // Viewer history is independent of any offline strike audit.
  grid.observeBiteFlow?.(body, prey, fang, target, paid, before, after,
    tooth.tip, normal, lateral, slide, stationary, tooth, signed, load);
  return paid;
}
