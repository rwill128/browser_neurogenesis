import config from '../config.js';
import { growthNodeTypes } from '../classes/growthPairs.mjs';

export const SEQUENCE_RULES = 213;
const MAX_STAGES = 6;
const LAST_AGE = 12000;
const pi = Math.PI;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const unit = x => Number.isFinite(x) && x >= 0 && x <= 1;
const index = (draw, count) => Math.floor(draw() * count);

// Instructions address the original frame (-1) or an earlier stage on
// this copy of the branch. Live cells, payments and progress stay local.
export function validSequence(gene, dryLand = config.DRY_LAND, spawnEyes = true, spawnNeurons = true, dyes = true, fields = true) {
  const stages = gene?.stages;
  if (!Array.isArray(stages) || stages.length < 1 || stages.length > MAX_STAGES ||
      Object.keys(gene).length !== 5 || typeof gene.plastic !== 'boolean' ||
      !unit(gene.spread) || !unit(gene.offset) || gene.offset === 1 ||
      !Number.isInteger(gene.copies) || gene.copies < 0 || gene.copies > 8) return false;
  const types = growthNodeTypes({EVOLUTION_RULES:SEQUENCE_RULES, DRY_LAND:dryLand,
    SPAWN_EYES:spawnEyes, SPAWN_NEURONS:spawnNeurons, DYES_ENABLED:dyes, FIELD_ORGANS_ENABLED:fields});
  let age = 0;
  for (let i = 0; i < stages.length; i++) {
    const s = stages[i];
    if (!s || Object.keys(s).length !== 7 || !Number.isInteger(s.age) || s.age <= age || s.age > LAST_AGE ||
        !Number.isInteger(s.from) || s.from < -1 || s.from >= i || !types.includes(s.role) ||
        !Number.isFinite(s.angle) || Math.abs(s.angle) > pi ||
        !Number.isFinite(s.length) || s.length < 4 || s.length > 14 ||
        !Number.isFinite(s.scale) || s.scale < .55 || s.scale > 1.35 || typeof s.rigidLink !== 'boolean') return false;
    age = s.age;
  }
  return true;
}

export const copySequence = gene => ({...gene, stages:gene.stages.map(s => ({...s}))});

function newStage(stages, draw) {
  const types = growthNodeTypes(config);
  const i = stages.length;
  const lateral = i > 0 && draw() < .22;
  return {
    age:i ? Math.min(LAST_AGE, stages[i-1].age + 220 + index(draw,211)) : 80 + index(draw,241),
    from:lateral ? index(draw,i) - 1 : i - 1,
    role:types[index(draw,types.length)],
    angle:lateral ? (draw() < .5 ? -1 : 1) * (.85 + draw() * .75) : (draw() - .5) * .7,
    length:6 + draw() * 4, scale:.8 + draw() * .25, rigidLink:draw() < .5,
  };
}

function fresh(draw) {
  const stages = [];
  const count = 2 + index(draw,3);
  while (stages.length < count) stages.push(newStage(stages,draw));
  return {stages, plastic:draw() < .4, spread:draw() < .7 ? 0 : .02 + draw() * .23,
    offset:draw(), copies:draw() < .75 ? 0 : 1 + index(draw,8)};
}

export function seedSequences(population, draw) {
  for (const b of population) {
    const op = b.growthGenome.growthProgram.find(op => op.op === 'GROW' && op.site);
    if (op && draw() < .75) op.site.sequence = fresh(draw);
  }
}

// On excision, children attach to their lost stage's support. Renumber
// the remaining references so an unrelated branch keeps its address.
function removeStage(site, i) {
  const stages = site.sequence.stages;
  const [lost] = stages.splice(i,1);
  for (const s of stages) {
    if (s.from === i) s.from = lost.from;
    else if (s.from > i) s.from--;
  }
  if (!stages.length) delete site.sequence;
}

// One local edit per mutation. A longer program need not drift faster.
export function varySequence(site, chance, amount, draw) {
  if (!(chance > 0 && amount > 0) || draw() >= chance) return false;
  const g = site.sequence;
  if (!g) {
    site.sequence = fresh(draw);
    return true;
  }
  const {stages} = g;
  const i = index(draw,stages.length), s = stages[i];
  const delta = () => (draw() - draw()) * Math.min(1,amount);
  function change(item, key, next) {
    if (item[key] === next) return false;
    item[key] = next;
    return true;
  }
  switch (index(draw,15)) {
    case 0: delete site.sequence; return true;
    case 1: removeStage(site,i); return true;
    case 2:
    case 3:
      if (stages.length >= MAX_STAGES || stages.at(-1).age === LAST_AGE) return false;
      stages.push(newStage(stages,draw));
      return true;
    case 4: return change(g,'plastic',!g.plastic);
    case 5: return change(g,'copies',index(draw,9));
    case 6: return change(g,'spread',clamp(g.spread + delta(),0,1));
    case 7: return change(g,'offset',(g.offset + delta() + 1) % 1);
    case 8: return change(s,'age',clamp(s.age + Math.round(1200 * delta()),
      (stages[i-1]?.age ?? 0) + 1, (stages[i+1]?.age ?? LAST_AGE + 1) - 1));
    case 9: return change(s,'from',index(draw,i+1)-1);
    case 10: {
      const types = growthNodeTypes(config);
      return change(s,'role',types[index(draw,types.length)]);
    }
    case 11: return change(s,'angle',clamp(s.angle + pi * delta(),-pi,pi));
    case 12: return change(s,'length',clamp(s.length + 10 * delta(),4,14));
    case 13: return change(s,'scale',clamp(s.scale + .8 * delta(),.55,1.35));
    case 14: return change(s,'rigidLink',!s.rigidLink);
  }
}
