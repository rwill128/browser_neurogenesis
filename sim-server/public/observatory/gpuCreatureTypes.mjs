import { NodeType } from '../full-sim/js/classes/constants.js';
import { DIGESTER } from './gpuDigestion.mjs';
import { planClass } from './planClass.mjs';

const planNames = { segmented:'Worms', radial:'Radial', bilateral:'Bilateral', free:'Freeform' };
// Index by living feeding organs. Other cells can accompany any combination.
const diets = [
  ['none','No feeding organs'],
  ['leaves','Chloroplasts only'],
  ['mouths','Mouths only'],
  ['mouths-leaves','Mouths + chloroplasts'],
  ['fangs','Fangs only'],
  ['fangs-leaves','Fangs + chloroplasts'],
  ['mouths-fangs','Mouths + fangs'],
  ['all-three','Mouths + fangs + chloroplasts']
];

export function populateCreatureTypes(select) {
  function group(label, choices) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const [value,name] of choices) group.append(new Option(name,value));
    select.append(group);
  }
  select.replaceChildren(new Option('All organisms','all'));
  group('Starting body plan',Object.entries(planNames));
  group('Living feeding organs',[1,2,4,3,5,6,7,0].map(i=>diets[i]));
  group('Other traits',[['hunters','Fangs with gut cells'],['parents','Living parents']]);
}

// A GPU descendant keeps the original slot even when its body has changed.
function startingPlan(body,population) {
  const ancestor = population?.[body.founder];
  return ancestor && planClass(ancestor);
}

export function startingPlanLabel(body,population) {
  return planNames[startingPlan(body,population)] ?? 'Unknown';
}

function has(body,role) {
  return body.counts[role+1]>0; // The thorn occupies index zero.
}

export function feedingGroup(body) {
  const mask = (has(body,NodeType.PREDATOR)?4:0) | (has(body,NodeType.EATER)?2:0) |
    (has(body,NodeType.PHOTOSYNTHETIC)?1:0);
  return diets[mask];
}

export function matchesCreatureType(value,body,population) {
  if (value==='all') return true;
  if (value==='parents') return body.children>0;
  if (Object.hasOwn(planNames,value)) return startingPlan(body,population)===value;
  if (value==='hunters') return has(body,NodeType.PREDATOR) && has(body,DIGESTER);
  return feedingGroup(body)[0]===value;
}
