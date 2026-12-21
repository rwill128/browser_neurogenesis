// Read a saved WebGPU basin without taking a step. All coordinates below
// come from the saved mesh or the inherited blueprint of that same animal.
import { writeFile, readFile } from 'node:fs/promises';
import { nodeNames, tissueColor } from '../sim-server/public/observatory/tissues.mjs';
import { startChrome } from './webgpu-world.mjs';

function census(w) {
  const round = n => Math.round(n * 1000) / 1000;
  const point = (p,x,y) => [round(x),round(y),round(p.radius),p.nodeType];
  const animals = w.population.map(b => {
    const o = b.observation, live = b.massPoints, frame = b.blueprintPoints;
    return {
      id:b.id, gen:b.generation, age:w.tick-o.tick, region:o.regionId, children:o.offspring,
      parent:o.parent, donor:o.donor, growth:b.growthNodesAdded, broods:b.reproductionEventsCompleted,
      intake:[b.energyGainedFromPhotosynthesis,b.energyGainedFromEating,b.energyGainedFromPredation].map(round),
      threshold:b.reproductionEnergyThreshold, wait:b.effectiveReproductionCooldown,
      broodTarget:b.numOffspring, capacity:b.currentMaxEnergy,
      live:live.map(p => point(p,p.pos.x,p.pos.y)),
      links:b.springs.filter(s => !s.detached).map(s => [live.indexOf(s.p1),live.indexOf(s.p2)]),
      plan:frame.map(p => point(p,p.relX,p.relY)),
      joints:b.blueprintSprings.map(s => [s.p1Index,s.p2Index]),
    };
  });
  return {tick:w.tick,seed:w.seed,scale:w.scale,habitat:w.habitat,rules:w.rules,
    areas:w.regions.areas.map(r => r.name),animals};
}

const [resume, destination] = process.argv.slice(2);
if (!resume || !destination?.endsWith('.html')) throw Error('Expected SAVE.ngz OUTPUT.html');
const host = await startChrome({resume}, {intervene:census});
try {
  const data = await host.intervene(null);
  data.names = nodeNames;
  data.colors = nodeNames.map((_,i) => tissueColor(i));
  const template = await readFile(new URL('./body-census.html',import.meta.url),'utf8');
  const html = template.replace('/*CENSUS*/', () => JSON.stringify(data).replaceAll('<','\\u003c'));
  await writeFile(destination, html, {flag:'wx'});
  console.log(data.animals.length, 'living at tick',data.tick, '·', destination);
} finally { await host.dispose(); }
