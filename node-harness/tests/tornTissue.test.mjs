import test from 'node:test';
import assert from 'node:assert/strict';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { formColorIndex } from '../../sim-server/public/observatory/pigment.mjs';
import { REMNANT_RULES } from '../../sim-server/public/observatory/remnantView.mjs';
import { digest } from '../../scripts/replay-world.mjs';

test('a real detached cell stays edible, carries its pigment in a save and cannot tint unrelated plankton', async t=>{
  const opts={habitat:'archipelago',scale:4,seed:1338,controller:'adaptive',gpu:false,rules:REMNANT_RULES};
  const w=await createBasin(opts);
  t.after(()=>w.dispose());
  const color=formColorIndex(w.living.get(49));
  let detached;
  w.state.spatialGrid.observeSever=(b,cut)=>{ if (b.id===49) detached=cut; };
  while (w.tick<31) w.step();
  const fragments=w.state.particles.filter(p=>p.remnant!==undefined);
  assert.equal(fragments.length,2);
  assert.equal(fragments.length,detached.removed.size);
  assert.ok(fragments.every(p=>p.remnant===color && p.detritusEnergy>0 && !p.isEaten));
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.equal(await digest(w),await digest(copy));
  for(let i=0;i<9;i++){w.step();copy.step();}
  assert.equal(await digest(w),await digest(copy));
  const grain=w.state.particles.find(p=>p.planktonEnergy>0);
  grain.remnant=color;
  await assert.rejects(loadFrames(checkpointFrames(w),undefined,{gpu:false}));
  delete grain.remnant;
  fragments[0].remnant=100;
  await assert.rejects(loadFrames(checkpointFrames(w),undefined,{gpu:false}));
});
