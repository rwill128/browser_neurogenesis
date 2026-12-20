// Reconstruct every ordinary decision in each shared opening just once.
// The other copy's first contact and loss times come from its paired run.
// No weights or inputs are changed, even on a subject under observation.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { historyGroups, receiptCorrection } from '../sim-server/public/observatory/historyCues.mjs';
import { strokeForCue } from '../sim-server/public/observatory/responses.mjs';
import { openingFood } from '../sim-server/public/observatory/bearingPursuit.mjs';
import { approachWindow } from '../sim-server/public/observatory/trialApproach.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { advance, digest } from './replay-world.mjs';

const [original,fresh]=process.argv.slice(2);
assert.ok(original && fresh,'Usage: node scripts/audit-approach.mjs ORIGINAL_DIRECTORY FRESH_DIRECTORY');
const read=async name=>(await readFile(new URL('../docs/'+name+'.jsonl',import.meta.url),'utf8'))
  .trim().split('\n').map(line=>JSON.parse(line));
const gpu=await nativeFlowProvider();

for (const [directory,source,reference] of [
  [original,'cue-learning','sensory-families'],[fresh,'cue-learning-fresh','cue-worlds'],
]) {
  const starts=await read(reference);
  const groups=Map.groupBy(await read(source),row=>row.seed+'-139-'+row.tick+'.ngz');
  for (const [file,rows] of groups) {
    const {seed,tick:start,ticks}=rows[0];
    const w=await readWorld(join(directory,file),undefined,{gpu});
    try {
      assert.equal(await digest(w),starts.find(s=>s.seed===seed && s.rules===139 && s.tick===start).digest);
      const observations=rows.map(row=>{
        assert.equal(row.ticks,ticks);
        const body=w.living.get(row.id);
        assert.deepEqual(openingFood(w,body),row.target);
        return {body,row,frames:Array.from({length:ticks+1},()=>({}))};
      });
      const byBody=Map.groupBy(observations,o=>o.body);
      const grid=w.state.spatialGrid;
      assert.ok(!grid.observeFood);
      grid.observeFood={
        sight(){}, bite(){},
        decision(brain) {
          const entries=byBody.get(brain.softBody);
          if (!entries) return;
          return ()=>{
            const nd=brain.brainNode?.neuronData;
            const groups=historyGroups(nd);
            for (const {body,row:{cue},frames} of entries) {
              const columns=groups.get(cue);
              if (!columns) continue;
              const correction=receiptCorrection(nd.temporal,columns);
              if (correction) frames[w.tick-start].stroke=strokeForCue(body,cue,undefined,correction);
            }
          };
        },
      };
      for (let i=0;i<ticks;i++) await advance(w,true);
      delete grid.observeFood;
      const end=await digest(w);
      for (const {row,frames} of observations) {
        const {id,cue,touching,target,ordinary,receipt}=row;
        assert.equal(end,ordinary.end);
        const shifts=frames.map(f=>f.stroke?.shift??0);
        assert.equal(Math.max(...shifts),ordinary.peak);
        assert.equal(ordinary.peak ? start+shifts.indexOf(ordinary.peak) : null,ordinary.at);
        assert.equal(shifts.filter(v=>v>=.05).length,ordinary.large);
        const window=approachWindow({mode:'receipt',start,arms:[
          {frames,pursuit:{target,...ordinary.grain}},
          {pursuit:{target,...receipt.grain}},
        ]});
        console.log(JSON.stringify({seed,start,id,cue,touching,...window,
          shift:window.peak==null?0:shifts[window.peak],
          atBoundary:window.boundary==null?null:shifts[window.boundary],
          current:ordinary.grain.caught,original:receipt.grain.caught}));
      }
      console.error(file,observations.length,'matched');
    } finally {w.dispose();}
  }
}
