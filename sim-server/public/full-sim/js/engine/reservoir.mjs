import { NodeType } from '../classes/constants.js';
import { reactionStrength } from '../classes/dyeChemistry.mjs';

export const RESERVOIR_RULES = 171;
export const WETTING_RULES = 173;

// The existing mutable emitter allele is carried by the parent that gave
// the embryo its frame. A small allocation leaves an ordinary open duct.
// Larger ones hold back more of the same paid secretion. Capacity grows
// with the area of THIS cell and stays below one full dye pull (1000 at
// the Observatory's 0.05 pull rate). Each cell owns its own contents.
function allocation(body) {
  return Math.max(0, body.emitterStrength - .3);
}

export function reservoirCapacity(body, point) {
  if (point.nodeType !== NodeType.EMITTER) return 0;
  const area = allocation(body) * point.radius * point.radius;
  return area > 0 ? 900 * area / (1 + area) : 0;
}

// All terms use addDensity strength units. Input is the actuator's output
// AFTER local energy limits, aging and inhibition. No extra dye or charge.
// Repair of a punctured wall diverts future synthesis, even if the gland
// has been dormant for a long time. Unstorable overflow goes into the water.
export function reserveDye(body, point, strength) {
  if (!(strength > 0) || point.nodeType !== NodeType.EMITTER || point.detached) return strength;
  const bias = allocation(body);
  if (!(bias > 0)) return strength;
  const debt = point.dyeRepair ?? 0;
  if (debt > 0) {
    const paid = Math.min(debt,strength);
    point.dyeRepair -= paid;
    strength -= paid;
  }
  const stock = point.dyeStock ?? 0;
  const room = reservoirCapacity(body,point) - stock;
  if (!(strength > 0 && room > 0)) return strength;
  const after = stock + Math.min(room, strength * bias / (1 + bias));
  const stored = after - stock;
  if (!(stored > 0 && stored <= strength)) return strength;
  // A neural controller can change color each tick. A new command
  // changes the incoming secretion, never dye already in the sac.
  const color = point.dyeColor, blend = point.dyeBlend;
  if (!blend) point.dyeBlend = color.slice();
  else if (!stock) {
    for (let i=0;i<3;i++) blend[i] = color[i];
  } else {
    const share = stored / after;
    for (let i=0;i<3;i++) blend[i] += share * (color[i] - blend[i]);
  }
  point.dyeStock = after;
  return strength - stored;
}

// A blade covers a fraction of the ruptured gland's rim. A full coat
// takes one ordinary pulse (50) per unit disk of weapon tissue. Surplus
// runs into the water. Cyan binds exposed sites, blue clears bound dye,
// and the creature pays for resistance through its existing chemistry.
// The puncture has already happened. This only affects later contacts.
function wetWeapon(attacker, fang, body, point, width, released, grid) {
  if (fang?.nodeType !== NodeType.PREDATOR || !attacker?.chemistry || !(fang.radius > 0)) return 0;
  const coat = 50 * fang.radius * fang.radius;
  const film = Math.min(coat, released * Math.min(.5, width / (2 * Math.PI * point.radius)));
  const before = fang.dyeLoad ?? 0;
  // Paired controls remove binding alone, retaining the same fluid deposit.
  if (!grid?.omitDyeFilm?.(attacker,fang,body,point)) {
    const [r,g,b] = point.dyeBlend;
    const bind = reactionStrength('Cyan',r,g,b) * (1 - attacker.chemistry.Cyan) ** 2;
    const clear = reactionStrength('Blue',r,g,b);
    const load = before + film / coat * (bind * (1 - before) - clear * before);
    if (before || load > 1e-5) fang.dyeLoad = load > 1e-5 ? Math.min(1,load) : 0;
  }
  grid?.observeDyeFilm?.(attacker,fang,body,point,released,film,before,fang.dyeLoad ?? 0);
  return film;
}

// Work left AFTER a particular strike gets through the local coating.
// Several small cuts of equal width open the same fraction as a single
// strike of equal total work. A tooth cannot spend another gland's stock,
// or spill this gland's previous contents again later in the same tick.
export function ruptureDye(attacker, fang, body, point, load, fluid, grid, rules = RESERVOIR_RULES) {
  const stock = point.dyeStock;
  if (!(stock > 0 && point.nodeType === NodeType.EMITTER && !point.detached &&
      load?.cutWork > 0 && load.width > 0 && point.radius > 0 && fluid?.addDensity)) return 0;
  const rate = fluid.config?.DYE_PULL_RATE;
  if (!(rate > 0 && Number.isFinite(rate))) return 0;
  const fraction = -Math.expm1(-load.cutWork / (.0005 * load.width * point.radius));
  // Never let a non-default, stronger pull clip a deposit on WebGPU
  // or extrapolate past the target pigment in the CPU path.
  const after = stock - Math.min(stock * fraction, 49.99 / rate);
  const released = stock - after;
  if (!(released > 0)) return 0;
  const x = Math.floor((point.pos.x - load.nx * point.radius) / fluid.scaleX);
  const y = Math.floor((point.pos.y - load.ny * point.radius) / fluid.scaleY);
  if (!Number.isFinite(x+y)) return 0;
  point.dyeStock = after;
  point.dyeRepair = (point.dyeRepair ?? 0) + .5 * released;
  const film = rules >= WETTING_RULES
    ? wetWeapon(attacker,fang,body,point,load.width,released,grid) : 0;
  // A paired control can remove the plume alone, retaining the wound,
  // lost contents and subsequent cost of rebuilding the wall.
  const spill = !grid?.omitDyeBurst?.(attacker,fang,body,point);
  if (spill) {
    const c = point.dyeBlend;
    fluid.addDensity(x,y,c[0],c[1],c[2],released-film);
  }
  grid?.observeDyeBurst?.(attacker,fang,body,point,released,x,y,spill);
  return released;
}

export function validReservoir(body,point,rules) {
  const stock = point.dyeStock, debt = point.dyeRepair, blend = point.dyeBlend;
  if (stock === undefined && debt === undefined && blend === undefined) return true;
  if (rules < RESERVOIR_RULES || !(body.id >= 0 && point.ageTicks > 0 &&
      Number.isFinite(body.emitterStrength) && body.emitterStrength <= 3 &&
      Array.isArray(blend) && blend.length === 3 && blend !== point.dyeColor &&
      blend.every(c => Number.isFinite(c) && c >= 0 && c <= 255) &&
      Number.isFinite(stock) && stock >= 0 && Number.isFinite(debt ?? 0) && debt !== null &&
      (debt ?? 0) >= 0)) return false;
  const capacity = reservoirCapacity(body,point);
  return capacity > 0 && stock + 2 * (debt ?? 0) <= capacity + 1e-9;
}
