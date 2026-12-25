// The worker advances the actual channel clocks and emits one proposal.
// No clock, observation or telemetry counter on the live creature changes
// until the same worker's metabolic proposal has been accepted.
import config from '../full-sim/js/config.js';
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { canDrive } from '../full-sim/js/classes/geneticMotion.mjs';
import { NODE_EVALUATED } from '../full-sim/js/classes/gripLatch.mjs';
import { lastLocalResponse, noteLocalResponse } from '../full-sim/js/classes/localMotor.mjs';
import { lastTouch, noteTouch } from '../full-sim/js/classes/touchResponse.mjs';
import { pendingMotorResets } from './ownerTissues.mjs';

const CLOSED = 8, GRAB = N.FOOT + 1, EDGE = GRAB + 1, TYPES = EDGE + 1;
const names = Array.from({length:TYPES},(_,i)=>i === GRAB ? 'grabber' : i === EDGE ? 'muscle' : 'node_'+i);
const CMD = Symbol();
const HEADER = 10; // prey, six depth readings, carry, interval total, counter count
const ROCK = Object.freeze({gripped:true});
const thrust = t=>t===N.SWIMMER || t===N.JET || t===N.FOOT;
const optional = x=>Number.isNaN(x) ? undefined : x;

function planFor(body) {
  const sites=[], motors=[], fangs=[], contacts=new Set(), edges=body.muscles ?? [];
  for (const p of body.massPoints) {
    const t=p.nodeType;
    if (!canDrive(p) && !p.canBeGrabber) continue;
    sites.push(p);
    contacts.add(p);
    if (thrust(t)) motors.push(p);
    if (t===N.PREDATOR && !p.thorn) fangs.push(p);
  }
  for (const s of edges) {
    contacts.add(s.p1);
    contacts.add(s.p2);
  }
  // The clock refresh and the result reuse the same storage. The widest
  // result has two clocks, a latch flag, exertion, a thrust vector and
  // a five-word touch record per site.
  const size=HEADER+2*TYPES+11*sites.length+3*edges.length+contacts.size;
  return {sites,motors,fangs,edges,contacts:[...contacts],size,turning:false,fang:false};
}

export function commandPlan(body) {
  if (!body.motionGene || body.modulation?.gene.enabled || config.EVOLUTION_RULES < 221 ||
      !config.SENSORY_CONTROL || config.PHOTOSYNTH_FORCE_RIGID_CONNECTED_SPRINGS ||
      config.PHOTOSYNTH_NEUTRALIZE_NON_PHOTOSYNTH_NEIGHBORS) return;
  for (const p of body.massPoints) {
    // Leave legacy migration, random gene initialization and optional
    // neural controllers on the ordinary turn.
    if (p.nodeType===N.EYE || p.nodeType===N.NEURON || p.neuronData?.isBrain ||
        !p.swimmerActuation || !p.actuationCooldownByChannel || p.actuationCooldownRemaining !== undefined ||
        !Number.isInteger(p.activationIntervalGene) ||
        p.activationIntervalGene < config.ACTUATION_INTERVAL_GENE_MIN ||
        p.activationIntervalGene > config.ACTUATION_INTERVAL_GENE_MAX ||
        !(p.predatorRadiusGene>=config.PREDATOR_RADIUS_GENE_MIN &&
          p.predatorRadiusGene<=config.PREDATOR_RADIUS_GENE_MAX)) return;
  }
  if (body.muscles?.some(s=>!s.actuationCooldownByChannel || !Number.isFinite(s.activationIntervalGene))) return;
  return planFor(body);
}

export function seedCommands(body,plan) {
  return {
    sites:body.massPoints.map(p=>[p.activationIntervalGene,p.touchBias,p.fangAngle,p.foldGain]),
    edges:plan.edges.map(s=>s.activationIntervalGene),
  };
}

// Batch telemetry by channel. The order of first use matters when a new
// channel first appears in a save. No cumulative counters cross threads.
function decision(point,channel,evaluated,interval) {
  const plan=this[CMD];
  const key=channel==='node' ? point.nodeType : channel==='grabber' ? GRAB : EDGE;
  const bin=evaluated ? key : key+TYPES;
  if (!plan.counts[bin]++) plan.order[plan.used++]=bin;
  plan.intervals+=interval;
}

export function initCommands(body,seed) {
  for (let i=0;i<body.massPoints.length;i++) {
    const p=body.massPoints[i], row=seed.sites[i];
    p.activationIntervalGene=row[0];
    p.touchBias=row[1];
    p.fangAngle=row[2];
    p.foldGain=row[3];
    p.actuationCooldownByChannel={node:0,grabber:0};
    p.swimmerActuation ??= {magnitude:0,angle:0};
    if (p.nodeType===N.EMITTER) p.dyeColor=[0,0,0];
  }
  const plan=body[CMD]=planFor(body);
  plan.resets=pendingMotorResets(body);
  for (let i=0;i<plan.edges.length;i++) {
    plan.edges[i].activationIntervalGene=seed.edges[i];
    plan.edges[i].actuationCooldownByChannel={edge:0};
  }
  plan.counts=new Uint16Array(2*TYPES);
  plan.order=new Uint8Array(2*TYPES);
  body._recordActuationDecision=decision;
  return plan;
}

function putMemory(body,d,at) {
  d[at]=body.preyTargetId ?? NaN;
  const s=body.depthSense;
  d[at+1]=s?.age ?? NaN;
  if (!s) return;
  d[at+2]=s.baseline;
  d[at+3]=s.mean;
  d[at+4]=s.trend;
  d[at+5]=s.x;
  d[at+6]=s.y;
}

function getMemory(body,d,at) {
  if (body.preyTargetId!==undefined || !Number.isNaN(d[at]))
    body.preyTargetId=optional(d[at]);
  if (Number.isNaN(d[at+1])) {
    if (body.depthSense) body.depthSense=undefined;
    return;
  }
  const s=body.depthSense ??= {};
  s.age=d[at+1];
  s.baseline=d[at+2];
  s.mean=d[at+3];
  s.trend=d[at+4];
  s.x=d[at+5];
  s.y=d[at+6];
}

export function packCommands(body,plan,d,at,carry) {
  if (!plan || at<0 || at+plan.size>d.length) return false;
  const grid=body.spatialGrid;
  if (grid?.additiveFold || grid?.omitFoldSense || grid?.straightWeapon || grid?.observeMotorContact ||
      grid?.observeLocalMotor) return false;
  const tick=grid?.surfaceTick;
  let cursor=at+HEADER;
  for (const p of plan.contacts) {
    // A motor needs the contact bit, not the partner. Ground is sampled
    // independently by the worker. Metabolism still sees sampledTouch.
    d[cursor++]=p.reefContact?.gripped ? 2 :
      p.reefContact || p.feedingContact || p.impactLoad!==undefined ||
      (p.shellHit!==undefined && tick>=p.shellHit && tick-p.shellHit<=1) ? 1 : 0;
  }
  plan.turning=plan.fang=false;
  for (const p of plan.motors) if (!(p.actuationCooldownByChannel.node>0)) {plan.turning=true;break;}
  for (const p of plan.fangs) if (!(p.actuationCooldownByChannel.node>0)) {plan.fang=true;break;}
  d[at+7]=+!!carry;
  putMemory(body,d,at);
  if (!carry) {
    for (const p of plan.sites) {
      d[cursor++]=p.actuationCooldownByChannel.node ?? NaN;
      d[cursor++]=p.actuationCooldownByChannel.grabber ?? NaN;
    }
    for (const s of plan.edges) d[cursor++]=s.actuationCooldownByChannel.edge ?? NaN;
  }
  return true;
}

export function readCommands(body,plan,d,at) {
  getMemory(body,d,at);
  let cursor=at+HEADER;
  for (const p of plan.contacts) {
    // Previously active sites are already in the tissue reset list.
    // Enroll idle sites before they can acquire a stroke or contact bit,
    // including proposals that never reach publication.
    if (plan.resets && !p.__actuationEvaluatedThisTick && !p.currentExertionLevel && !p.isGrabbing)
      plan.resets.push(p);
    const signal=d[cursor++];
    p.feedingContact=signal===1;
    p.reefContact=signal===2 ? ROCK : undefined;
  }
  if (!d[at+7]) {
    for (const p of plan.sites) {
      p.actuationCooldownByChannel.node=optional(d[cursor++]);
      p.actuationCooldownByChannel.grabber=optional(d[cursor++]);
    }
    for (const s of plan.edges) s.actuationCooldownByChannel.edge=optional(d[cursor++]);
  }
  plan.intervals=plan.used=0;
  plan.counts.fill(0);
  return true;
}

export function writeCommands(body,plan,d,at) {
  putMemory(body,d,at);
  d[at+8]=plan.intervals;
  d[at+9]=plan.used;
  let cursor=at+HEADER;
  for (let i=0;i<plan.used;i++) {
    const key=plan.order[i];
    d[cursor++]=key+32*plan.counts[key];
  }
  const tick=body.spatialGrid.surfaceTick;
  for (const p of plan.sites) {
    const flags=p.__actuationEvaluatedThisTick;
    d[cursor++]=flags | (p.isGrabbing ? CLOSED : 0);
    d[cursor++]=p.actuationCooldownByChannel.node ?? NaN;
    d[cursor++]=p.actuationCooldownByChannel.grabber ?? NaN;
    if (!(flags & NODE_EVALUATED)) continue;
    d[cursor++]=p.currentExertionLevel;
    const t=p.nodeType;
    if (thrust(t)) {
      const jet=t===N.JET;
      d[cursor++]=jet ? p.jetData.currentAngle : t===N.FOOT ? p.footActuation.angle : p.swimmerActuation.angle;
      d[cursor++]=jet ? p.jetData.currentMagnitude : p.swimmerActuation.magnitude;
      const sample=lastTouch(p);
      const touch=!!sample && sample.tick===tick;
      d[cursor++]=+touch;
      if (touch) {
        d[cursor++]=sample.other;
        d[cursor++]=sample.base;
        d[cursor++]=sample.touch;
        d[cursor++]=sample.command; // Touch was recorded before the steering mix.
      }
    } else if (t===N.PREDATOR) {
      d[cursor++]=p.jawCommand ?? NaN;
      const sample=lastLocalResponse(p);
      const fold=!!sample && sample.tick===tick;
      d[cursor++]=+fold;
      if (fold) {
        d[cursor++]=sample.fold;
        d[cursor++]=sample.reference;
        d[cursor++]=sample.command;
      }
    } else if (t===N.EMITTER) {
      d[cursor++]=p.dyeColor[0];
      d[cursor++]=p.dyeColor[1];
      d[cursor++]=p.dyeColor[2];
    }
  }
  for (const s of plan.edges) {
    d[cursor++]=s.actuationCooldownByChannel.edge;
    d[cursor++]=+s.__actuationEvaluatedThisTick;
    if (s.__actuationEvaluatedThisTick) d[cursor++]=s.excitation;
  }
  return true;
}

export function commitCommands(body,plan,d,at) {
  getMemory(body,d,at);
  // On a cold turn, even passive sites can still carry the pre-decision
  // value of a newly grown cell. In a resident plan they remain false.
  if (!d[at+7]) for (const p of body.massPoints) p.__actuationEvaluatedThisTick=false;
  let cursor=at+HEADER, evaluations=0, skips=0;
  const end=cursor+d[at+9];
  while (cursor<end) {
    const word=d[cursor++], bin=word&31, total=word>>>5;
    if (bin<TYPES) {
      const k=names[bin], counts=body.actuationEvaluationsByNodeType;
      counts[k]=(counts[k]||0)+total;
      evaluations+=total;
    } else {
      const k=names[bin-TYPES], counts=body.actuationSkipsByNodeType;
      counts[k]=(counts[k]||0)+total;
      skips+=total;
    }
  }
  body.actuationIntervalTotal+=d[at+8];
  body.actuationIntervalSamples+=evaluations+skips;
  body.actuationEvaluations+=evaluations;
  body.actuationSkips+=skips;
  if (evaluations && body.observation?.experience) body.observation.experience.choices++;
  const tick=body.spatialGrid.surfaceTick;
  for (const p of plan.sites) {
    const flags=d[cursor++];
    p.__actuationEvaluatedThisTick=(flags & (CLOSED-1)) || false;
    p.isGrabbing=!!(flags & CLOSED);
    const clock=p.actuationCooldownByChannel;
    const node=d[cursor++], grip=d[cursor++];
    if (!Number.isNaN(node)) clock.node=node;
    if (!Number.isNaN(grip)) clock.grabber=grip;
    if (!(flags & NODE_EVALUATED)) continue;
    p.currentExertionLevel=d[cursor++];
    const t=p.nodeType;
    if (thrust(t)) {
      const angle=d[cursor++], magnitude=d[cursor++];
      if (t===N.JET) {
        p.jetData.currentAngle=angle;
        p.jetData.currentMagnitude=magnitude;
      } else if (t===N.SWIMMER) {
        p.swimmerActuation.angle=angle;
        p.swimmerActuation.magnitude=magnitude;
      } else p.footActuation.angle=angle;
      if (d[cursor++]) noteTouch(p,tick,d[cursor++],d[cursor++],d[cursor++],d[cursor++]);
    } else if (t===N.PREDATOR) {
      p.jawCommand=optional(d[cursor++]);
      if (d[cursor++]) noteLocalResponse(body,p,0,d[cursor++],d[cursor++],d[cursor++]);
    } else if (t===N.EMITTER) {
      p.dyeColor[0]=d[cursor++];
      p.dyeColor[1]=d[cursor++];
      p.dyeColor[2]=d[cursor++];
    }
  }
  for (const s of plan.edges) {
    s.actuationCooldownByChannel.edge=d[cursor++];
    s.__actuationEvaluatedThisTick=!!d[cursor++];
    if (s.__actuationEvaluatedThisTick) s.excitation=d[cursor++];
  }
}
