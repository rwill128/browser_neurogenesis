import { geometryReader } from './geometryObservers.mjs';
// Optional observation between complete display frames. The keys are actual
// animals, particles and mouth cells. No spatial re-query, IDs in neural
// channels, object references on the solver's cells or save-file dependency.
import { pressurePose } from './sensoryPose.mjs';
import { CHANGE_RULES } from '../full-sim/js/classes/traceAdaptation.mjs';
import { noteMeal, settleMeal, compareMeal } from './mealLesson.mjs';
import { encounterWatch, mouthRadius, recentEncounter } from './encounters.mjs';
import { watchMembranes, forgetMembranes } from './membraneHistory.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { localPower } from '../full-sim/js/classes/tissuePower.mjs';
import { NODE_EVALUATED } from '../full-sim/js/classes/gripLatch.mjs';
import { RECEPTOR_RULES } from '../full-sim/js/classes/receptorGenes.mjs';
import { wrapDelta } from '../full-sim/js/engine/topology.mjs';
import { newMeter, countThrust, mealWindow, pay, seeAgain, touch } from './mealWindow.mjs';
import { compareBearing, compareMealThrust } from './foodBearing.mjs';
import { UPTAKE_RULES, UPTAKE_SLOT, uptakeSignal } from '../full-sim/js/classes/uptake.mjs';
import { ORGAN_INPUTS } from '../full-sim/js/classes/organSenses.mjs';
import { BEARING_RULES, PRESSURE_FORWARD } from '../full-sim/js/classes/pressureBearing.mjs';

// A linked viewer may wrap the same world to omit water from a frame.
// Use the grid that actually receives observations as the session identity.
const sessions = new WeakMap();
export const BEARING_WINDOW = 180;
export const BEARING_THRESHOLD = .05;
export const BITE_MARK_TICKS = 18;
const recentShift = (a,tick) => !!a && a.tick <= tick && tick - a.tick < BEARING_WINDOW;
export function hasMealLesson(world, body) {
  return recentShift(sessions.get(world.state?.spatialGrid)?.animals.get(body)?.lessonShift,world.tick);
}
function outcome(r, tick) {
  const clip=recentEncounter(r,tick);
  return clip && (clip.reason==='ate' ? 'caught' : 'missed');
}
export function encounterOutcome(world, body) {
  return outcome(sessions.get(world.state?.spatialGrid)?.animals.get(body),world.tick);
}
export function hasPressureShift(world, body) {
  return recentShift(sessions.get(world.state?.spatialGrid)?.animals.get(body)?.pressureShift,world.tick);
}
export function hasUptakeShift(world, body) {
  return recentShift(sessions.get(world.state?.spatialGrid)?.animals.get(body)?.uptakeShift,world.tick);
}
export function hasBearingShift(world, body) {
  return recentShift(sessions.get(world.state?.spatialGrid)?.animals.get(body)?.shift?.reading,world.tick);
}

// The publisher needs every finder flag at the same tick. Look up the
// session once per frame and the record once per body. Consume the returned
// scratch before reading another body. No record means all bits stay clear.
export function foodActivityReader(world) {
  const animals = sessions.get(world.state?.spatialGrid)?.animals, tick = world.tick;
  const flags = {};
  return body => {
    const r = animals?.get(body);
    if (!r) return;
    flags.seenMeal = r.prior > 0;
    flags.bearingShift = recentShift(r.shift?.reading,tick);
    flags.uptakeShift = recentShift(r.uptakeShift,tick);
    flags.pressureShift = recentShift(r.pressureShift,tick);
    flags.mealLesson = recentShift(r.lessonShift,tick);
    flags.outcome = outcome(r,tick);
    return flags;
  };
}
const delta = (a,b,w) => [wrapDelta(b.x-a.x,w.width),wrapDelta(b.y-a.y,w.height)];
const gap = (a,b,w) => Math.hypot(wrapDelta(a.x-b.x,w.width),wrapDelta(a.y-b.y,w.height));

// Average over the two possible orders of endpoint displacement. A positive
// contribution closes the center gap. Neither contribution establishes intent.
export function approach(w, startMouth, startFood, mouth, food) {
  const initial = gap(startMouth, startFood, w), final = gap(mouth, food, w);
  const foodFirst = gap(startMouth, food, w), mouthFirst = gap(mouth, startFood, w);
  const foodClosure = ((initial - foodFirst) + (mouthFirst - final)) / 2;
  return { initial, final, foodClosure, mouthClosure: initial - final - foodClosure,
    mouthTravel: gap(startMouth, mouth, w), foodTravel: gap(startFood, food, w) };
}

function observation(session, b) {
  let r = session.animals.get(b);
  if (!r) {
    r = { particles: new WeakMap(), meter:newMeter(), seen: 0, prior: 0, same: 0, unseen: 0 };
    session.animals.set(b,r);
  }
  return r;
}

// Use only unambiguous samples with one positive receipt. If there is a
// second organ of that kind, move the reading to the preceding one in
// cyclic tissue order. This preserves the size of the signal. Otherwise
// mute just this reading. Neither change reaches the live controller.
function compareReceipt(session,brain,input) {
  const body = brain.softBody, points = body.massPoints;
  if (!body.numJetNodes && !body.numSwimmerNodes && !body.numFootNodes) return;
  let from = -1;
  for (let i=0; i<points.length; i++) if (points[i].intakeLastTick > 0) {
    if (from >= 0) return;
    from = i;
  }
  if (from < 0) return;
  const kind = points[from].nodeType, amount = points[from].intakeLastTick;
  const slot = i => input.length - (points.length-i)*ORGAN_INPUTS + UPTAKE_SLOT;
  const signal = input[slot(from)];
  if (!signal || signal !== uptakeSignal(amount)) return;
  const tick = session.state.deref()?.simulationStep;
  if (!(tick > session.start)) return;
  let to = -1;
  for (let n=1; n<points.length; n++) {
    const i = (from + points.length - n) % points.length;
    if (points[i].nodeType === kind) { to = i; break; }
  }
  const copy = input.slice();
  copy[slot(from)] = 0;
  if (to >= 0) copy[slot(to)] = signal;
  return compareMealThrust(brain,copy,({cell,jet,foot,actual,angle,reversed,reversedAngle,shift})=>{
    const row = observation(session,body);
    row.uptake = {tick, from:from+1, to:to+1, fang:kind===NodeType.PREDATOR, amount,
      cell, jet, ...(foot && {foot:true}), actual, angle, alternate:reversed, alternateAngle:reversedAngle, shift};
    if (shift >= BEARING_THRESHOLD) row.uptakeShift = row.uptake;
  });
}

// Choose the strongest directional reading before seeing the action.
// Reverse that pair alone, keeping the amount of pressure, touch, uptake
// and every other input. The animal never experiences this preview.
export function comparePressure(brain,input,publish) {
  const body=brain.softBody, points=body.massPoints;
  if ((!body.numJetNodes && !body.numSwimmerNodes && !body.numFootNodes) || !Number.isFinite(brain.heading)) return;
  let j=input.length-points.length*ORGAN_INPUTS+PRESSURE_FORWARD;
  let best=0, site, slot;
  for (let i=0; i<points.length; i++,j+=ORGAN_INPUTS) {
    const p=points[i];
    if (p.nodeType===NodeType.EYE || p.detached || (!p.impactLoad && !p.reefContact?.pressure)) continue;
    const size=input[j]*input[j]+input[j+1]*input[j+1];
    if (size>best) { best=size; site=i; slot=j; }
  }
  if (!best) return;
  const nd=brain.brainNode.neuronData, point=points[site];
  const key='organ/'+point.policyOrigin+'/'+point.nodeType+'/Pressure ';
  if (!nd.weightsHH || nd.policyLayout?.inputs[slot]!==key+'forward' ||
      nd.policyLayout.inputs[slot+1]!==key+'lateral') return;
  const copy=input.slice();
  const forward=input[slot], lateral=input[slot+1], heading=brain.heading;
  const pressure=input[slot-2], source=site+1;
  copy[slot]=-forward;
  copy[slot+1]=-lateral;
  return compareMealThrust(brain,copy,result=>publish({source,forward,lateral,pressure,heading,...result}));
}

function observer(session) {
  const watch=session.lessons ? encounterWatch(session) : undefined;
  return {
    feeding:watch?.feeding, finishEncounters:watch?.finish,
    sight(b, eye, particle) {
      const tick = session.state.deref()?.simulationStep;
      if (!(tick > session.start)) return;
      const r = observation(session,b);
      let first = r.particles.get(particle);
      if (typeof first === 'number') return; // already paid
      if (first?.tick) {
        watch?.sight(b,particle,tick);
        seeAgain(first,tick);
        const p = r.pending;
        if (p?.first === first && first.tick === tick && !p.eyes.includes(eye)) p.eyes.push(eye);
        return;
      }
      // First sight can come after an earlier, unpaid contact.
      if (!first) r.particles.set(particle, first = {});
      const mouths = new WeakMap();
      let clearance = Infinity;
      for (const p of b.massPoints) if (p.nodeType === NodeType.EATER && !p.detached) {
        mouths.set(p, { x:p.pos.x, y:p.pos.y });
        clearance = Math.min(clearance,gap(p.pos,particle.pos,session)-mouthRadius(session,b,p)-particle.radius);
      }
      r.seen++;
      Object.assign(first,{ tick, mouths, x:particle.pos.x, y:particle.pos.y,
        light:eye.eyeIrradiance, signal:eye.eyeTransmission, eye:b.massPoints.indexOf(eye)+1,
        gap:Number.isFinite(clearance) ? clearance : null, choices:r.meter.choices,
        strokes:r.meter.strokes, views:1, lastView:tick });
      // A headless experiment can forward just the eye samples. Start a
      // clip only if that observer can also retire it at the end of a step.
      if (watch && session.state.deref()?.spatialGrid?.observeFood?.finishEncounters===watch.finish)
        watch.start(r,b,eye,particle,tick,first);
      // Compare at most one new object per animal and tick. Use the first
      // in eye order, independent of the command and any eventual meal.
      if (r.pending?.first.tick !== tick)
        r.pending = { first, eyes: [eye], particle };
    },
    // Mouth links share the particle ledger. Only cells have a sensory
    // slot and a tracked center for the paired motion experiment.
    linkContact(b, edge, particle) { this.contact(b,edge,particle,true); },
    linkBite(b, edge, particle, amount) { this.bite(b,edge,particle,amount,true); },
    contact(b, mouth, particle, link = false) {
      const tick = session.state.deref()?.simulationStep;
      if (!(tick > session.start)) return;
      if (!link) watch?.contact(b,mouth,particle);
      const r = observation(session,b);
      let entry = r.particles.get(particle);
      if (typeof entry === 'number' || entry?.contact) return;
      if (!entry) r.particles.set(particle,entry = {});
      entry.detritus = particle.detritusEnergy !== undefined;
      touch(entry,r.meter,tick,(link ? b.springs : b.massPoints).indexOf(mouth)+1);
      if (link) entry.contact.link = true;
    },
    settling:session.lessons ? brain => {
      const r = session.animals.get(brain.softBody);
      if (r?.lessonPending) settleMeal(r,brain,session.state.deref()?.simulationStep);
    } : undefined,
    genetic(body) {
      const r = session.animals.get(body);
      if (!r?.seen) return;
      // Only neural decisions compare a second bearing. Release the sighting
      // here and meter the actual commands before any mouth makes contact.
      r.pending = null;
      const tick = session.state.deref()?.simulationStep, {meter} = r;
      if (!(tick > session.start) || meter.choiceTick === tick) return;
      // A latch can switch on the same cell while its thrust is held.
      for (const p of body.massPoints) {
        if ((p.nodeType !== NodeType.JET && p.nodeType !== NodeType.SWIMMER && p.nodeType !== NodeType.FOOT) ||
            !(p.__actuationEvaluatedThisTick & NODE_EVALUATED)) continue;
        if (meter.choiceTick !== tick) {
          meter.choiceTick = tick;
          meter.choices++;
        }
        if (p.currentExertionLevel > 0) {
          meter.strokeTick = tick;
          meter.strokes++;
          break;
        }
      }
    },
    decision(brain, input) {
      const contrast = session.membranes?.(brain,input);
      const receipt = session.uptake ? compareReceipt(session,brain,input) : undefined;
      const pressure = session.directional ? comparePressure(brain,input,reading=>{
        const tick=session.state.deref()?.simulationStep;
        if (!(tick>session.start)) return;
        const row=observation(session,brain.softBody);
        row.pressure={tick,...reading};
        session.onPressure?.(brain.softBody,row.pressure);
        if (reading.shift>=BEARING_THRESHOLD) {
          row.pressureShift={...row.pressure,pose:pressurePose(brain.softBody,reading.source)};
        }
      }) : undefined;
      const afterContact = pressure && receipt ? () => { pressure(); receipt(); } : pressure || receipt;
      const other = contrast && afterContact ? () => { contrast(); afterContact(); } : contrast || afterContact;
      const r = session.animals.get(brain.softBody);
      const lesson = r?.lessonPending && compareMeal(r,brain,session.state.deref()?.simulationStep,input,reading=>{
        r.lesson = reading;
        if (reading.shift >= BEARING_THRESHOLD) r.lessonShift = reading;
        session.onLesson?.(brain.softBody,reading);
      });
      const uptake = lesson && other ? () => { lesson(); other(); } : lesson || other;
      if (!r?.seen) return uptake || undefined;
      const tick = session.state.deref()?.simulationStep;
      const tally = () => {
        countThrust(r.meter,brain.brainNode.neuronData,tick,localPower(brain.brainNode));
        uptake?.();
      };
      if (!r.pending) return tally;
      const { first, eyes, particle } = r.pending;
      r.pending = null;
      if (first.tick !== tick) return tally;
      const bearing = compareBearing(brain, input, eyes, result => {
        const reading = { tick: first.tick, detritus: particle.detritusEnergy !== undefined, ...result };
        r.latest = { first, reading, ref: new WeakRef(particle) };
        r.compared = (r.compared ?? 0) + 1;
        if (result.shift >= BEARING_THRESHOLD) {
          r.changed = (r.changed ?? 0) + 1;
          r.shift = r.latest;
        }
      });
      if (!bearing) return tally;
      return () => { bearing(); tally(); };
    },
    bite(b, mouth, particle, amount, link = false) {
      const tick = session.state.deref()?.simulationStep;
      if (!(amount > 0) || !(tick > session.start)) return;
      if (!link) watch?.bite(b,mouth,particle,amount);
      const r = observation(session,b), first = r.particles.get(particle);
      if (session.lessons) noteMeal(r,b,tick,amount);
      // Discard all pose data except a compact category on payment. The
      // particle can remain alive and pay other mouths over several ticks.
      if (typeof first === 'number') {
        if (first >= 0) pay(r.meter,first,tick,amount);
        session.onMeal?.(b,particle,amount,first,null);
        return;
      }
      if (!first?.contact) r.meter.incomplete = true;
      const group = first?.contact ? pay(r.meter,first,tick,amount) : -1;
      r.particles.set(particle,group);
      if (session.onMeal) {
        const origin = first?.mouths?.get(mouth);
        const closure = origin && approach(session,origin,first,mouth.pos,particle.pos);
        session.onMeal(b,particle,amount,group,group < 0 ? null : { ...r.meter.last, closure });
      }
      const match = first?.tick && (r.latest?.first === first ? r.latest : r.shift?.first === first ? r.shift : null);
      r.match = match?.reading;
      if (!first?.tick) { r.unseen++; return; }
      if (match) {
        match.reading.bite = tick;
        match.reading.amount = amount;
        match.hit = { x: particle.pos.x, y: particle.pos.y };
      }
      if (first.tick === tick) { r.same++; return; }
      r.prior++;
      const origin = first.mouths.get(mouth);
      r.last = { sight: first.tick, bite: tick, light: first.light, signal: first.signal,
        detritus: particle.detritusEnergy !== undefined, amount };
      if (!origin) return;
      // Show displacement in one continuous image if the two final endpoints
      // agree with their shortest separation. Never draw a line across a join.
      const w = session, stats = approach(w,origin,first,mouth.pos,particle.pos);
      const [x,y] = delta(origin,first,w), [mx,my] = delta(origin,mouth.pos,w);
      const [dx,dy] = delta(first,particle.pos,w);
      if (Math.abs(Math.hypot(x+dx-mx,y+dy-my) - stats.final) < 1e-7) {
        r.last.motion = { x,y,mx,my,fx:x+dx,fy:y+dy, mouth:stats.mouthClosure, food:stats.foodClosure };
      }
    },
  };
}

export function startFoodHistory(world, { onMeal, onPressure, onLesson } = {}) {
  const grid = world.state?.spatialGrid;
  if (!grid || !(world.rules >= RECEPTOR_RULES)) return false;
  const current = sessions.get(grid);
  if (current && grid.observeFood === current.observer)
    return (!onMeal || current.onMeal === onMeal) && (!onPressure || current.onPressure === onPressure) &&
      (!onLesson || current.onLesson === onLesson);
  if ('observeFood' in grid) return false;
  // A linked frame can be a temporary shallow copy. The physical step counter
  // belongs to the shared state and advances before sight and feeding.
  const session = { state: new WeakRef(world.state), width:world.width, height:world.height, rules:world.rules,
    start:world.tick, onMeal, onPressure, animals:new WeakMap(), uptake:world.rules >= UPTAKE_RULES,
    onLesson, lessons:world.rules >= CHANGE_RULES,
    directional:world.rules >= BEARING_RULES, membranes:watchMembranes(world) };
  session.observer = observer(session);
  if (!onMeal && !onPressure && !onLesson) geometryReader(session.observer);
  Object.defineProperty(grid,'observeFood',{ value:session.observer, configurable:true });
  sessions.set(grid,session);
  return true;
}

export function stopFoodHistory(world) {
  const grid = world.state?.spatialGrid, session = sessions.get(grid);
  if (session && grid?.observeFood === session.observer) delete grid.observeFood;
  forgetMembranes(grid);
  sessions.delete(grid);
}

export function hasSeenMeal(world, body) {
  return sessions.get(world.state?.spatialGrid)?.animals.get(body)?.prior > 0;
}

export function foodDetail(world, body, options) {
  const session = sessions.get(world.state?.spatialGrid), r = session?.animals.get(body);
  if (!r) return;
  const { seen, prior, same, unseen, last } = r;
  const encounter = recentEncounter(r,world.tick);
  const lesson = !options?.latest && recentShift(r.lessonShift,world.tick) ? r.lessonShift : r.lesson;
  const uptake = !options?.latest && hasUptakeShift(world,body) ? r.uptakeShift : r.uptake;
  const pressure = !options?.latest && hasPressureShift(world,body) ? r.pressureShift : r.pressure;
  // The finder emphasizes a recent large shift. Offline checks can enroll
  // the actual latest decision regardless of how much its commands changed.
  const event = !options?.latest && hasBearingShift(world,body) ? r.shift : r.latest;
  const bearing = event && { ...event.reading };
  if (bearing && world.tick - bearing.tick < BEARING_WINDOW) {
    if (bearing.bite !== undefined) {
      if (world.tick - bearing.bite < BITE_MARK_TICKS) bearing.mark = { ...event.hit };
    } else {
      // Capture the current position of the original particle, even when
      // it is no longer in view of any eye. A new neighbor cannot replace it.
      const p = event.ref.deref();
      if (p?.life > 0 && !p.isEaten) bearing.mark = { x: p.pos.x, y: p.pos.y };
    }
  }
  const window = mealWindow(r.meter,!!event && r.match === event.reading);
  return { ...(window && {window}), since:Math.max(session.start, body.observation?.tick ?? 0), seen, prior, same, unseen,
    ...(encounter && {encounter:structuredClone(encounter)}),
    ...(recentShift(lesson,world.tick) && { lesson:{...lesson} }),
    ...(uptake && { uptake:{ ...uptake } }),
    ...(pressure && pressure.tick<=world.tick && world.tick-pressure.tick<BEARING_WINDOW &&
      { pressure:{ ...pressure,...(pressure.pose && {pose:{cells:pressure.pose.cells.slice(),
        links:pressure.pose.links.slice()}}) } }),
    ...(bearing && { bearing, compared: r.compared, changed: r.changed ?? 0 }),
    ...(last && { last:{...last, ...(last.motion && {motion:{...last.motion}})} }) };
}
