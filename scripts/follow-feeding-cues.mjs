// Follow up the largest 300-tick differences. All food observers read the
// physical world before withdrawal, or the actual payment from the solver.
// Later grains can differ between branches. Keep their arrival records.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { TRIAL } from '../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { wrapDelta } from '../sim-server/public/full-sim/js/engine/topology.mjs';
import { sampleCue } from '../sim-server/public/observatory/historyCues.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { readWorld } from './run-world.mjs';
import { advance, digest } from './replay-world.mjs';

const directory=process.argv[2];
assert.ok(directory,'Usage: node scripts/follow-feeding-cues.mjs DIRECTORY');
const rows=(await readFile(new URL('../docs/history-cue-trials.jsonl',import.meta.url),'utf8'))
  .trim().split('\n').map(line=>JSON.parse(line));
const gpu=await nativeFlowProvider();

async function follow(seed,id,keys,cue,from,until) {
  const w=await readWorld(join(directory,seed+'-139-6000.ngz'),undefined,{gpu});
  try {
    const b=w.living.get(id), grid=w.state.spatialGrid;
    assert.ok(b && w.tick===6000 && w.seed===seed && w.fluid.solver);
    const watched=new Map(keys.map(key=>[key,{key,transfers:[]}]));
    const objects=new Map(), meals=[];
    const result={seed,id,cue,from,until,grains:[...watched.values()],meals};
    let total=0;
    function locate() {
      for (const p of w.state.particles) {
        const g=watched.get(p.walkKey);
        if (!g || p.isEaten || !(p.life>0)) continue;
        if (objects.has(g)) {
          assert.equal(objects.get(g),p,'ambiguous walk key');
          continue;
        }
        objects.set(g,p);
        g.first={tick:w.tick,age:p.walkAge,x:p.pos.x,y:p.pos.y,radius:p.radius,energy:p.planktonEnergy};
      }
    }
    locate();
    grid.observeFood={
      sight(){},contact(){},
      feeding(body) {
        if (body!==b) return;
        if (objects.size<keys.length) locate();
        for (const [g,p] of objects) {
          if (p.isEaten || p.life<=0 || g.transfers.length) continue;
          assert.ok(p.walkKey===g.key && p.walkAge>=g.first.age);
          for (const [j,m] of b.massPoints.entries()) {
            if (m.nodeType!==N.EATER || m.detached) continue;
            const gap=Math.hypot(wrapDelta(m.pos.x-p.pos.x,w.width),wrapDelta(m.pos.y-p.pos.y,w.height))-m.radius-p.radius;
            if (!g.closest || gap<g.closest.gap) g.closest={tick:w.tick,gap,cell:j+1,origin:m.policyOrigin};
          }
        }
      },
      bite(body,mouth,p,amount) {
        const g=watched.get(p.walkKey);
        if (body!==b && !g) return;
        const entry={tick:w.tick,id:body.id,cell:body.massPoints.indexOf(mouth)+1,origin:mouth.policyOrigin,key:p.walkKey,amount};
        if (g) {
          if (objects.has(g)) assert.equal(objects.get(g),p);
          g.transfers.push(entry);
        }
        if (body===b) { meals.push(entry); total+=amount; }
      }
    };
    if (cue) b[TRIAL]={history(){
      if (w.tick>=from && w.tick<=until) sampleCue(b,cue,true);
    }};
    while (w.tick<6600) {
      await advance(w,true);
      if (!result.death && w.living.get(id)!==b) result.death=w.tick;
      if (w.tick===6300 || w.tick===6600) {
        const end=await digest(w);
        if (w.tick===6300 && (!cue || (from===6001 && until===6300))) {
          const r=rows.find(r=>r.seed===seed && r.id===id && (!cue || r.cue===cue));
          const match=cue ? r.history : r.ordinary;
          assert.equal(end,match.end);
          assert.ok(Math.abs(total-match.loose)<1e-8);
        }
        result[w.tick]={loose:total,reserve:result.death?null:b.creatureEnergy,end};
      }
    }
    console.log(JSON.stringify(result));
  } finally { w.dispose(); }
}

for (const [seed,id,keys,cues] of [
  [9461,744,[7734754407335978,6281301485427209,5099558132772161],['fringe','mouth']],
  [6113,852,[6921723533451915],['trace']],
]) {
  await follow(seed,id,keys,null,null,null);
  for (const cue of cues) {
    for (const [from,until] of [[6001,6300],[6001,6060],[6061,6300]])
      await follow(seed,id,keys,cue,from,until);
  }
  if (id===744) await follow(seed,id,keys,'fringe',6187,6187);
}
