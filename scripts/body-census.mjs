// Read a saved WebGPU basin without taking a step. All coordinates below
// come from the saved mesh or the inherited blueprint of that same animal.
import { pathToFileURL } from 'node:url';
import { writeFile, readFile } from 'node:fs/promises';
import { nodeNames, tissueColor } from '../sim-server/public/observatory/tissues.mjs';
import { startChrome } from './webgpu-world.mjs';

export async function census(w) {
  const {filterMidpoint, DEPLOYED}=await import('./full-sim/js/engine/filterShape.mjs');
  const {projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
  const {default:config}=await import('./full-sim/js/config.js');
  const {isThorn,WEAPON_RULES}=await import('./full-sim/js/classes/weaponGenes.mjs');
  const round = n => Math.round(n * 1000) / 1000;
  const point = (p,x,y) => [round(x),round(y),round(p.radius),p.nodeType];
  const animals = w.population.map(b => {
    const o = b.observation, live = b.massPoints, frame = b.blueprintPoints;
    // Never infer a curved tooth from the cell centers in a drawing.
    // Use the same projection on the inherited joints and the living pose.
    function anatomy(points,shape){
      return points.map(p=>{
        const row=point(p,p.pos.x,p.pos.y);
        if(p.nodeType!==0)return row;
        if(isThorn(p))row[3]=p.venom>0?11:10;
        const t=projectFang(shape,p,config);
        row.push(round(p.fangAngle*180/Math.PI));
        if(t)row.push(round(t.ux*t.length),round(t.uy*t.length),round(t.tip));
        return row;
      });
    }
    let weapons;
    if(w.rules>=WEAPON_RULES){
      const plan=frame.map(p=>({...p,pos:{x:p.relX,y:p.relY}}));
      const shape={springs:b.blueprintSprings.map(s=>({p1:plan[s.p1Index],p2:plan[s.p2Index]})),
        _sanitizePredatorRadiusGene:n=>b._sanitizePredatorRadiusGene(n)};
      const spines=live.filter(isThorn).length,teeth=live.filter(p=>p.nodeType===0&&!p.thorn);
      weapons={plan:anatomy(plan,shape),live:anatomy(live,b),spines,
        angle:Math.max(0,...teeth.map(p=>Math.abs(p.fangAngle))),
        mixed:spines&&teeth.length?spines+teeth.length:0};
    }
    let filter;
    if(b.filterWeb) {
      const f=b.filterWeb;
      const intake=b.energyGainedFromPhotosynthesis+b.energyGainedFromEating+b.energyGainedFromPredation;
      const mid=f.integrity>=DEPLOYED && filterMidpoint(live[f.a],live[f.b],f.bow);
      filter={a:f.a,b:f.b,mid:mid && [round(mid.x),round(mid.y)],load:round(f.load),
        share:intake>0 ? f.meals/intake : 0,
        meals:round(f.meals),cost:round(f.cost),tears:f.tears,spilled:round(f.spilled)};
    }
    return {
      filter,ancestors:o.ancestors.map(p=>p.id),id:b.id, gen:b.generation, age:w.tick-o.tick, region:o.regionId, children:o.offspring,
      parent:o.parent, donor:o.donor, growth:b.growthNodesAdded, broods:b.reproductionEventsCompleted,
      intake:[b.energyGainedFromPhotosynthesis,b.energyGainedFromEating,b.energyGainedFromPredation].map(round),
      threshold:b.reproductionEnergyThreshold, wait:b.effectiveReproductionCooldown,
      broodTarget:b.numOffspring, capacity:b.currentMaxEnergy,
      live:weapons?.live ?? live.map(p => point(p,p.pos.x,p.pos.y)),
      links:b.springs.filter(s => !s.detached).map(s => [live.indexOf(s.p1),live.indexOf(s.p2)]),
      plan:weapons?.plan ?? frame.map(p => point(p,p.relX,p.relY)),
      ...(weapons&&{mixed:weapons.mixed,spines:weapons.spines,angle:weapons.angle}),
      joints:b.blueprintSprings.map(s => [s.p1Index,s.p2Index]),
    };
  });
  return {tick:w.tick,seed:w.seed,scale:w.scale,habitat:w.habitat,rules:w.rules,
    areas:w.regions.areas.map(r => r.name),animals};
}

export async function writeCensus(data,destination,focus) {
  if (focus !== undefined) {
    data.focus = Number(focus);
    if(!data.animals.some(a=>a.id===data.focus))throw Error('No living animal with that ID');
  }
  data.names = [...nodeNames];
  data.colors = nodeNames.map((_,i) => tissueColor(i));
  if(data.rules>=154){
    data.names.push('Dry thorn','Venomous thorn');
    data.colors.push('#fff1c7','#cd91ff');
  }
  const template = await readFile(new URL('./body-census.html',import.meta.url),'utf8');
  const html = template.replace('/*CENSUS*/', () => JSON.stringify(data).replaceAll('<','\\u003c'));
  await writeFile(destination, html, {flag:'wx'});
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [resume, destination, focus] = process.argv.slice(2);
  if (!resume || !destination?.endsWith('.html')) throw Error('Expected SAVE.ngz OUTPUT.html [ANIMAL_ID]');
  const host = await startChrome({resume}, {census});
  try {
    const data = await host.census();
    await writeCensus(data,destination,focus);
    console.log(data.animals.length, 'living at tick',data.tick, '·', destination);
  } finally { await host.dispose(); }
}
