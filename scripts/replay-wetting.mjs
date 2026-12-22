#!/usr/bin/env node
// Survey real ruptures, or fork one strike and remove only binding on
// the penetrating weapon. --repeat also suppresses binding at subsequent
// hits by that weapon on that gland. --rotate is a pigment experiment.
// It permutes the stored RGB of the struck gland alone in BOTH branches.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { loadFrames } from '../sim-server/public/observatory/checkpoints.mjs';
import { WETTING_RULES } from '../sim-server/public/full-sim/js/engine/reservoir.mjs';
import { digest } from './replay-world.mjs';

const { values } = parseArgs({ options: {
  seed:{type:'string',default:'1321'}, scale:{type:'string',default:'4'},
  habitat:{type:'string',default:'basin'}, ticks:{type:'string',default:'1000'},
  contact:{type:'string'}, window:{type:'string',default:'10'}, rotate:{type:'boolean'},
  repeat:{type:'boolean'},
}});
const seed=+values.seed, scale=+values.scale, ticks=+values.ticks, window=+values.window;
const contact=values.contact === undefined ? undefined : +values.contact;
if (![seed,scale,ticks,window].every(Number.isSafeInteger) || ticks<1 || window<1 ||
    (contact !== undefined && !(Number.isSafeInteger(contact) && contact>0)) ||
    (!contact && (values.rotate || values.repeat)) || !['archipelago','basin'].includes(values.habitat))
  throw new Error('Use --seed N --scale N --habitat basin|archipelago [--ticks N | --contact N --window N [--rotate] [--repeat]]');

const settings={seed,scale,habitat:values.habitat,rules:WETTING_RULES,controller:'adaptive',gpu:false};
const blocks=[];
const world=await createBasin(settings);
let original, event;
try {
  let count=0, changed=0, external=0, externalChanged=0;
  const recipients=new Set();
  world.state.spatialGrid.observeDyeFilm=(a,p,b,q,released,film,before,after)=>{
    const row={tick:world.tick,attacker:a.id,weapon:p.policyOrigin,thorn:p.thorn,
      victim:b.id,site:q.policyOrigin,victimParent:b.parentBodyId,victimDonor:b.pollenParentId,
      rgb:q.dyeBlend.slice(),resistance:a.chemistry.Cyan,
      released,film,before,after};
    count++;
    if (before!==after) changed++;
    if (a!==b) {
      recipients.add(b.id);
      external++;
      if (before!==after) externalChanged++;
    }
    if (!contact) console.log(JSON.stringify(row));
    else if (world.tick===contact && (!event || event.film<film)) event=row;
  };
  if (contact) {
    while (world.tick<contact-1) world.step();
    original=await digest(world,blocks);
    world.step();
    if (!event) throw new Error('No film at tick '+contact+'. Run without --contact to survey ruptures.');
    console.log(JSON.stringify({settings,original,event}));
  } else {
    while (world.tick<ticks) world.step();
    console.log(JSON.stringify({settings,ticks,count,changed,external,externalChanged,
      externalRecipients:recipients.size}));
  }
} finally {world.dispose();}

async function trial(rotate,omit) {
  const w=await loadFrames(ReadableStream.from(blocks),undefined,{gpu:false});
  try {
    const grid=w.state.spatialGrid;
    const weapon=(a,p)=>a.id===event.attacker && p.policyOrigin===event.weapon;
    const selected=(a,p,b,q)=>weapon(a,p) &&
      b.id===event.victim && q.policyOrigin===event.site;
    const target=w.living.get(event.victim);
    if (rotate) {
      const q=target.massPoints.find(p=>p.policyOrigin===event.site);
      assert.ok(q?.dyeStock>0,'No prior secretion to rotate at the start of this tick');
      const [r,g,b]=q.dyeBlend;
      q.dyeBlend=[b,r,g];
    }
    const result={initial:await digest(w),first:0,later:0,contacts:0,peakLoad:0};
    grid.omitDyeFilm=(...args)=>omit && (values.repeat || w.tick===contact) && selected(...args);
    grid.observeDyeFilm=(a,p,b,q,released,film,before,after)=>{
      if (!selected(a,p,b,q)) return;
      result.contacts++;
      result.peakLoad=Math.max(result.peakLoad,after);
      if (w.tick===contact) Object.assign(result,
        {rgb:q.dyeBlend.slice(),released,film,water:released-film,before,after});
    };
    // Keep the prior observers, including live grip histories. Count
    // energy lost to this weapon, which can differ from energy eaten.
    const record=(a,p,b,paid)=>{
      if (weapon(a,p) && b.id===event.victim)
        result[w.tick===contact ? 'first' : 'later']+=paid;
    };
    const partner=grid.observePartnerWound, self=grid.observeSelfStrike;
    grid.observePartnerWound=(a,b,p,q,paid,...rest)=>{
      partner?.(a,b,p,q,paid,...rest);
      record(a,p,b,paid);
    };
    grid.observeSelfStrike=(a,p,q,tooth,load,before,after,paid)=>{
      self?.(a,p,q,tooth,load,before,after,paid);
      record(a,p,a,paid);
    };
    for(let i=0;i<window;i++) w.step();
    assert.ok(result.film>0,'Chosen contact did not recur');
    result.finalVictimEnergy=w.living.get(event.victim)?.creatureEnergy ?? null;
    result.finalAttackerEnergy=w.living.get(event.attacker)?.creatureEnergy ?? null;
    return result;
  } finally {w.dispose();}
}

if (contact) for (const rotate of values.rotate ? [false,true] : [false]) {
  const bound=await trial(rotate,false), control=await trial(rotate,true);
  if (!rotate) assert.equal(bound.initial,original);
  for (const key of ['initial','rgb','released','film','water','before','first'])
    assert.deepEqual(bound[key],control[key],key);
  assert.equal(control.after,control.before);
  console.log(JSON.stringify({window,repeat:!!values.repeat,pigment:rotate?'rotated':'original',bound,control}));
}
