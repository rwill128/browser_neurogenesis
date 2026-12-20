import { NodeType } from '../full-sim/js/classes/constants.js';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { looseStock } from '../full-sim/js/classes/plankton.mjs';

// Track the actual point, and the actual particles it could not consume.
// A later encounter with a different particle at the same place does not
// count as a second chance. Nothing here is saved in the simulated world.
export function mouthTrial(w, b, number, blocked, capture, reference, mark, pose) {
  const point = Number.isSafeInteger(number) && number > 0 && b.massPoints[number - 1];
  if (point?.nodeType !== NodeType.EATER || point.detached)
    throw new Error('Choose a living mouth from the opening cells.');

  const seen = new WeakMap(),
    recovered = new WeakSet();
  const totals = { contacts: 0, particles: 0, intake: 0, recovered: 0, others: 0, recaptured: 0, blocked: 0 };
  const expected = blocked ? reference?.firstPayment : null;
  let disk, slot, positions;
  function displacement(a, b) {
    return Math.hypot(wrapDelta(a.x - b.x, w.width), wrapDelta(a.y - b.y, w.height));
  }
  function select(food) {
    disk = food;
    slot = w.state.particles.indexOf(disk);
    if (capture) last.tracked = true;
    if (capture && blocked) {
      // Both endpoints are measured at feeding, before the food shrinks.
      // A new mouth can catch the particle but has no original position.
      positions = new WeakMap();
      for (const p of b.massPoints)
        if (p.nodeType === NodeType.EATER) positions.set(p, { x: p.pos.x, y: p.pos.y });
    }
  }
  let firstPayment,
    before,
    events,
    last,
    matched = false;

  function contact(body, p, food) {
    const selected = body === b && p === point;
    if (!selected && !(blocked && seen.has(food))) return;
    // The particle can shrink or disappear during the transfer.
    if (capture) {
      last = {
        x: food.pos.x,
        y: food.pos.y,
        radius: food.radius,
        remains: food.detritusEnergy !== undefined,
        kind: blocked ? 'blocked' : 'touch',
        amount: 0,
        id: body.id,
        cell: body.massPoints.indexOf(p) + 1,
        ...(food === disk && { tracked: true }),
      };
      if (selected) (events ??= []).push(last);
    }
    if (!selected) return;
    totals.contacts++;
    if (!seen.has(food)) {
      totals.particles++;
      seen.set(food, w.tick);
    }
    if ((!blocked && !firstPayment) || expected?.contact === totals.contacts) {
      before = {
        contact: totals.contacts,
        tick: w.tick,
        x: food.pos.x,
        y: food.pos.y,
        stock: looseStock(food),
        radius: food.radius,
        key: food.walkKey,
        age: food.walkAge,
        remains: food.detritusEnergy !== undefined,
        reserve: b.creatureEnergy,
        capacity: b.currentMaxEnergy,
      };
      if (blocked) {
        if (Object.keys(before).some((k) => before[k] !== expected[k]))
          throw new Error('The copies reached different food before the first payment.');
        matched = true;
        select(food);
      }
    }
  }

  function block(body, p) {
    if (body !== b || p !== point) return false;
    totals.blocked++;
    mark();
    return true;
  }

  function bite(body, p, food, amount) {
    if (!(amount > 0)) return;
    if (body === b && p === point) {
      if (blocked) throw new Error('A blocked mouth took loose food.');
      if (!firstPayment) {
        firstPayment = before;
        select(food);
      }
      totals.intake += amount;
      if (capture) Object.assign(last, { kind: 'paid', amount });
      return 'selected';
    }
    if (!blocked || !seen.has(food)) return;
    const own = body === b;
    if (own && !recovered.has(food)) {
      totals.recaptured++;
      recovered.add(food);
    }
    const kind = own ? 'recovered' : 'other';
    if (own) totals.recovered += amount;
    else totals.others += amount;
    if (capture) {
      last.sinceContact = w.tick - seen.get(food);
      if (!own) {
        last.offspring = body.parentBodyId === b.id || body.pollenParentId === b.id;
        last.parent = b.parentBodyId === body.id || b.pollenParentId === body.id;
        if (!events?.some((e) => e.id === body.id && e.peer)) last.peer = pose(w, body, false);
      }
      if (food === disk && own && positions?.has(p))
        last.displacement = {
          particle: displacement(food.pos, expected),
          mouth: displacement(p.pos, positions.get(p)),
        };
      (events ??= []).push(Object.assign(last, { kind, amount }));
    }
    return kind;
  }

  function sample(dead) {
    const row = { cell: dead ? 0 : b.massPoints.indexOf(point) + 1, ...totals, ...(events && { events }) };
    if (capture && disk) {
      // The next tick can remove the disk or swap its slot. Track it only
      // while the same physical object remains in the particle array.
      const particles = w.state.particles;
      if (particles[slot] !== disk) slot = particles.indexOf(disk);
      if (slot < 0 || disk.isEaten || !(disk.life > 0)) disk = undefined;
      else
        row.disk = {
          x: disk.pos.x,
          y: disk.pos.y,
          radius: disk.radius,
          remains: disk.detritusEnergy !== undefined,
        };
    }
    last = events = undefined;
    return row;
  }

  function finish() {
    if (expected && !matched) throw new Error('Missing the first paid contact in the second copy.');
    return firstPayment;
  }

  return { contact, block, bite, sample, finish };
}
