// Disjoint sets of physical readings in the learned history pathway.
// Growing a new brain or changing a cell's role can change the columns.
// Never identify a mouth by the ordinal it held at the start of a trial.
import { NodeType as N } from '../full-sim/js/classes/constants.js';
import { FRINGE_LABEL } from '../full-sim/js/classes/mouthFringe.mjs';
import { MEMBRANE_LABEL } from '../full-sim/js/classes/membraneSense.mjs';
import { TRACE_LABEL } from '../full-sim/js/classes/foodScent.mjs';
import { CHANGE_LABEL } from '../full-sim/js/classes/traceAdaptation.mjs';
import { ORGAN_INPUTS } from '../full-sim/js/classes/organSenses.mjs';
import { projectProducts } from '../full-sim/js/classes/sensoryProducts.mjs';
import { CONTACT, MEMBRANE } from '../full-sim/js/classes/temporal.mjs';

export const cues = {
  fringe: ['Mouth fringe', 'Nearby plankton and remains sensed around each mouth, even before a meal.'],
  mouth: ['Mouth intake', 'Energy just taken through mouths, including compatible seeds.'],
  fang: ['Fang intake', 'Energy just taken through fangs, including compatible seeds.'],
  touch: ['Contact', 'Whether a cell felt contact, including rock and feeding contacts.'],
  pressure: ['Pressure', 'Impact strength and the direction of pressure on the body.'],
  trace: ['Food trace', 'The chemical trace of loose food in the water and the change in that trace.'],
  exchange: ['Membrane exchange', 'The potential for local nutrient exchange before the animal takes its share.'],
  flow: ['Water flow', 'Water flow measured along and across the body.'],
};

// Finder membership is about the available anatomy and connections.
// A quiet animal with zero weights is still a valid comparison.
export const feedingTests=[
  ['fringeMotor','Mouth fringe & propulsion','fringe',1],
  ['traceMotor','Food trace & propulsion','trace',2],
  ['fangMotor','Fang intake & propulsion','fang',4],
];
export function feedingTestMask(body) {
  const nd=body.brain?.brainNode?.neuronData, s=nd?.temporal;
  if (!nd?.weightsHH || s?.received===undefined || !(s.gene.mask & (CONTACT|MEMBRANE)) || !s.weights.length) return 0;
  let mouth=false, fang=false, mobile=false;
  for (const p of body.massPoints) {
    if (p.detached) continue;
    if (p.nodeType===N.EATER) mouth=true;
    else if (p.nodeType===N.PREDATOR) fang=true;
    else if ((p.nodeType===N.JET || p.nodeType===N.SWIMMER) && !p.isFixed && p.invMass>0) mobile=true;
  }
  if (!mobile || !(mouth || fang)) return 0;
  const groups=historyGroups(nd);
  return (mouth && groups.has('fringe') ? 1 : 0) | (mouth && groups.has('trace') ? 2 : 0) |
    (fang && groups.has('fang') ? 4 : 0);
}

export function cueForName(name) {
  if (!name?.startsWith('organ/')) return;
  switch (name.slice(name.lastIndexOf('/')+1)) {
    case FRINGE_LABEL: return 'fringe';
    case 'Uptake':
      if (name.endsWith('/'+N.EATER+'/Uptake')) return 'mouth';
      if (name.endsWith('/'+N.PREDATOR+'/Uptake')) return 'fang';
      return;
    case 'Contact': return 'touch';
    case 'Contact pressure': case 'Pressure forward': case 'Pressure lateral': return 'pressure';
    case TRACE_LABEL: case CHANGE_LABEL: return 'trace';
    case MEMBRANE_LABEL: return 'exchange';
    case 'Forward flow': case 'Lateral flow': return 'flow';
  }
}

const layouts = new WeakMap();
export function historyGroups(nd) {
  const s=nd?.temporal, inputs=nd?.policyLayout?.inputs;
  if (!s?.weights?.length || !inputs) return new Map();
  const prior=layouts.get(s);
  if (prior?.inputs===inputs) return prior.groups;
  const groups=new Map();
  for (let j=0;j<s.slots.length;j++) {
    const cue=cueForName(inputs[s.slots[j]]);
    if (!cue) continue;
    if (!groups.has(cue)) groups.set(cue,[]);
    groups.get(cue).push(j);
  }
  layouts.set(s,{inputs,groups});
  return groups;
}

// Replay a single decision for the inspector. The temporary features
// never enter the live controller's settling or training state.
export function withoutCue(s, columns) {
  const n=s.slots.length;
  if (!columns.some(j=>s.senses[2*n+j]!==0)) return;
  const senses=s.senses.slice();
  for (const j of columns) senses[2*n+j]=0;
  if (s.products) projectProducts(s.products,senses,n,senses,3*n);
  return {slots:s.slots,products:s.products,weights:s.weights,senses};
}

// Replace only this group's contribution to the completed motor means.
// A mixed column can contain unrelated pairs too. Measure its change
// when the group is absent, including the joint cap on product power.
// Multiply that difference by (received - live), keeping the remaining
// combinations at their live strengths. No change to the training inputs.
export function receiptCorrection(s, columns) {
  const {received,weights,senses}=s;
  if (received===undefined) throw new Error('Missing original sensory weights.');
  const reduced=withoutCue(s,columns);
  if (!reduced) return null;
  const n=s.slots.length, extra=s.products?.length ?? 0;
  const count=weights.length/(n+extra);
  let corrections=null;
  for (let i=0;i<count;i++) {
    let delta=0;
    for (const j of columns) {
      const k=i*n+j;
      delta+=((received?.[k]??0)-weights[k])*senses[2*n+j];
    }
    for (let j=0;j<extra;j++) {
      const k=count*n+i*extra+j;
      delta+=((received?.[k]??0)-weights[k])*(senses[3*n+j]-reduced.senses[3*n+j]);
    }
    if (delta!==0) (corrections??=new Float64Array(count))[i]=delta;
  }
  return corrections;
}

// Called only on a temporary trial world. Observe before the optional
// omission. A nonzero feature can be muted even with no motor sampled.
export function sampleCue(body, cue, suppress) {
  const nd=body.brain?.brainNode?.neuronData, s=nd?.temporal;
  const columns=historyGroups(nd).get(cue);
  if (!columns?.length) return null;
  const n=s.slots.length;
  let peak=0, slot=-1;
  for (const j of columns) {
    const value=s.senses[2*n+j];
    if (Math.abs(value)>Math.abs(peak)) { peak=value; slot=s.slots[j]; }
    if (suppress) s.senses[2*n+j]=0;
  }
  if (slot<0) return {peak:0};
  const index=Math.floor((slot-nd.inputVectorSize)/ORGAN_INPUTS)+body.massPoints.length;
  const p=body.massPoints[index], name=nd.policyLayout.inputs[slot];
  return {peak,cell:index+1,x:p.pos.x,y:p.pos.y,signal:name.slice(name.lastIndexOf('/')+1)};
}
