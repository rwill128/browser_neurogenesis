// A growth instruction buys its whole construction budget once. Place only
// living tissue in the solver. The rest stays as a local developmental plan
// with no mass, senses, motor outputs, energy capacity or contact footprint.
import { bindBudBend } from './bending.mjs';
import { offerSupport } from './tipSupport.mjs';
import { carryBud, clearGrowthSite } from './growthSites.mjs';
import { buildTissue } from '../classes/tissue.mjs';
import { SURFACE_RULES } from '../classes/surfaceGenes.mjs';
import { diluteShell } from '../classes/shellRing.mjs';

export const INDEPENDENT_BUD_RULES = 145;

// Blueprint units per simulated second. Longer rods and larger cells take
// longer to build. The actual endpoint moves only through spring forces,
// constraint projection, contacts and advection after its initial placement.
const ELONGATION = 6,
  RADIAL_GROWTH = 1.75,
  MIN_SECONDS = 0.25;
const length = (a, b) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);

export function growthReference(links, anchor, end = links.length) {
  for (let i = end - 1; i >= 0; i--) {
    const s = links[i];
    if (s.p1 === anchor) return s.p2;
    if (s.p2 === anchor) return s.p1;
  }
  return null;
}

// Preserve a direction in material coordinates, not a reserved location
// in the water. The reference can itself be an earlier bud in this event.
function describe(point, links, axis) {
  const anchor = links[0].p1;
  const d = axis && length(axis, anchor);
  if (!(d > 1e-6)) return null;
  const ux = (axis.pos.x - anchor.pos.x) / d,
    uy = (axis.pos.y - anchor.pos.y) / d;
  const x = point.pos.x - anchor.pos.x,
    y = point.pos.y - anchor.pos.y;
  return { point, links, axis, along: x * ux + y * uy, across: y * ux - x * uy };
}

function placement(item, scale) {
  const { point, links, axis, along, across } = item;
  const a = links[0].p1,
    d = axis ? length(a, axis) : 1;
  if (!(d > 1e-6)) return null;
  const ux = axis ? (axis.pos.x - a.pos.x) / d : 1,
    uy = axis ? (axis.pos.y - a.pos.y) / d : 0;
  const radius = Math.min(point.radius, Math.max(0.3 * scale, point.radius * 0.35));
  let x = along,
    y = across;
  if (links.length === 2) {
    // Intersect the two circles with the original side lengths. A
    // stretched base can temporarily make a planned brace impossible.
    const r = links[0].restLength,
      s = links[1].restLength;
    x = (r * r - s * s + d * d) / (2 * d);
    if (!(x * x < r * r)) return null;
    y = Math.sign(across) * Math.sqrt(r * r - x * x);
  }
  const targetX = a.pos.x + ux * x - uy * y,
    targetY = a.pos.y + uy * x + ux * y;
  if (links.length === 1) {
    const span = Math.hypot(x, y);
    const factor = Math.min(1, Math.max(0.28, (a.radius + radius + 0.15 * scale) / span));
    x *= factor;
    y *= factor;
  } else {
    // Start above the base, keeping the chosen side of the brace.
    y = Math.sign(y) * Math.min(Math.abs(y), Math.max(radius + 0.1 * scale, Math.abs(y) * 0.35));
  }
  return { x: a.pos.x + ux * x - uy * y, y: a.pos.y + uy * x + ux * y, radius, targetX, targetY };
}

function fits(body, anchors, x, y, radius, config, reefs) {
  for (const p of body.massPoints) {
    if ((p.pos.x - x) ** 2 + (p.pos.y - y) ** 2 < (p.radius + radius) ** 2) return false;
  }
  return clearGrowthSite(body, anchors, x, y, radius, config, reefs);
}

function supported(body, item) {
  return body.massPoints.includes(item.axis) && item.links.every((s) => body.massPoints.includes(s.p1));
}

function emerge(body, program, config, reefs, index = 0) {
  const item = program.pending[index];
  const { point, links } = item;
  const scale = config.BODY_LENGTH_SCALE ?? 1;
  const site = placement(item, scale);
  if (!site) return false;
  const { x, y, radius, targetX, targetY } = site;
  const anchors = links.map((s) => s.p1);
  // Recheck the actual site and planned reach. Nothing in the environment
  // was reserved while the preceding tissue was maturing.
  if (
    !fits(body, anchors, x, y, radius, config, reefs) ||
    !fits(body, anchors, targetX, targetY, point.radius, config, reefs)
  )
    return false;
  const grownRadius = point.radius,
    grownMass = point.mass;
  point.pos.x = x;
  point.pos.y = y;
  carryBud(point, anchors[0]);
  const startMass = Math.min(grownMass, Math.max(0.1, grownMass * (radius / grownRadius) ** 2));
  point.radius = radius;
  point.mass = startMass;
  point.invMass = 1 / startMass;
  let seconds = Math.max(MIN_SECONDS, (grownRadius - radius) / (RADIAL_GROWTH * scale));
  const rods = links.map((s) => {
    const end = s.restLength;
    const start = (s.restLength = length(point, s.p1));
    seconds = Math.max(seconds, Math.abs(end - start) / (ELONGATION * scale));
    return { s, start, end };
  });
  buildTissue([point], program.perCell);
  body.massPoints.push(point);
  body.springs.push(...links);
  if (config.EVOLUTION_RULES >= 41 && item.axis) bindBudBend(body, item, rods[0].end, item.material);
  program.active = { point, rods, radius, grownRadius, startMass, grownMass, seconds, elapsed: 0 };
  // A free hinge stores no bend. Sample its chosen axis here, before the
  // pending plan drops it and the living springs begin to move.
  if (!item.repair) body.spatialGrid?.observeBud?.(body, item, program.active, program, index);
  if (index) {
    // A receipt on the cell that actually grew. It disappears with that
    // tissue and never becomes an instruction in an offspring's plan.
    if (config.EVOLUTION_RULES >= INDEPENDENT_BUD_RULES) point.deferredRole = program.pending[0].point.nodeType;
    program.pending.splice(index, 1);
  } else program.pending.shift();
  return true;
}

// A replacement starts directly from its saved opening. A lone survivor
// lacks a second site, so its opening is already in world coordinates.
// The axis is never fabricated, bound as a bend or saved on a pending bud.
export function startRegeneration(body, spring, axis, turn, material, price, config, reefs) {
  const item = { point:spring.p2, links:[spring], axis, material, repair:true,
    along:spring.restLength*Math.cos(turn), across:spring.restLength*Math.sin(turn) };
  const program = { pending:[item], active:null, perCell:price, waiting:0 };
  if (!emerge(body, program, config, reefs)) return false;
  body.maturation = program;
  return true;
}

// Called only after the complete proposal fits and passes the energy gate.
// If the initial bud will not fit, the proposal leaves no living endpoints.
export function startMaturation(body, first, edge, cost, config, reefs, tipAxes) {
  const allLinks = body.springs;
  const planned = body.massPoints.splice(first);
  const pending = [];
  let cursor = edge;
  for (const point of planned) {
    const start = cursor;
    while (cursor < allLinks.length && allLinks[cursor].p2 === point) cursor++;
    const links = allLinks.slice(start, cursor);
    if (!links.length) continue;
    // Use the material edge chosen when this tip was proposed. A different
    // incident spring can turn independently or disappear during maturation.
    const axis = links[1]?.p1 ?? tipAxes?.get(point) ?? growthReference(allLinks, links[0].p1, start);
    const item = describe(point, links, axis);
    if (item) pending.push(item);
  }
  allLinks.length = edge;
  const program = { pending, active: null, perCell: cost / planned.length, waiting: 0 };
  if (!pending.length || !emerge(body, program, config, reefs)) return false;
  body.maturation = program;
  return true;
}

// Return true only when a new cell has joined the physical mesh. Merely
// extending an existing spring never reinitializes a controller.
export function advanceMaturation(body, dt, config, reefs) {
  const program = body.maturation;
  const a = program.active;
  if (a) {
    if (!a.point.detached) {
      a.elapsed = Math.min(a.seconds, a.elapsed + dt);
      const t = a.elapsed / a.seconds;
      const f = t * t * (3 - 2 * t);
      // Finish exactly at the purchased mass, radius and unloaded lengths.
      const oldRadius = a.point.radius;
      a.point.radius = t === 1 ? a.grownRadius : a.radius + (a.grownRadius - a.radius) * f;
      // The same paid material coats a larger area as the bud unfurls.
      if (config.EVOLUTION_RULES >= SURFACE_RULES && a.point.shell && a.point.radius > oldRadius)
        diluteShell(a.point, (oldRadius / a.point.radius) ** 2);
      a.point.mass = t === 1 ? a.grownMass : a.startMass + (a.grownMass - a.startMass) * f;
      a.point.invMass = 1 / a.point.mass;
      for (const { s, start, end } of a.rods) {
        if (!s.p1.detached) s.restLength = t === 1 ? end : start + (end - start) * f;
      }
      body._updateBlueprintRadiusFromCurrentPhenotype();
      if (t < 1) return false;
      body.spatialGrid?.observeMature?.(body, a, config, reefs);
      offerSupport(body, a, config, reefs);
    }
    program.active = null;
  }
  while (program.pending.length) {
    const head = program.pending[0];
    if (supported(body, head)) {
      if (emerge(body, program, config, reefs)) {
        program.waiting = 0;
        return true;
      }
      const grid = body.spatialGrid;
      if (program.waiting === 0) grid?.observeBudWait?.(body, head, 'blocked');
      // Scan once when a growth slot opens. Only experimental forks can
      // defer that scan. The head keeps first refusal on every idle tick.
      const delay = grid?.siblingDelayTicks;
      if (
        program.pending.length > 1 &&
        (delay ? Math.round(program.waiting / dt) === delay : program.waiting === 0) &&
        (grid?.allowSiblingBud?.(body) ?? config.EVOLUTION_RULES >= INDEPENDENT_BUD_RULES)
      ) {
        for (let i = 1; i < program.pending.length; i++) {
          if (supported(body, program.pending[i]) && emerge(body, program, config, reefs, i)) {
            program.waiting = 0;
            return true;
          }
        }
      }
      // A passing obstacle can move away. A permanently blocked site
      // expires, dissipating its paid share without feeding a scavenger.
      program.waiting += dt;
      if (program.waiting < 1) return false;
      body.spatialGrid?.observeBudWait?.(body, head, 'expired');
    } else body.spatialGrid?.observeBudWait?.(body, head, 'unsupported');
    program.pending.shift();
    program.waiting = 0;
  }
  body.maturation = null;
  return false;
}
