import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Keep the founder's own senses, inherited rhythm, body and motor costs.
// Put two dormant seeds in reach of the sense but outside contact range.
// Only the more distant one has a coat this animal can digest.
async function trial({seed,id,angle,drift}, muted) {
  const host = await startChrome({seed, scale:4, rules:215, habitat:'tidelands',
    controller:'adaptive', planFloorEnabled:false}, {
    async intervene(w,{id,angle,drift,muted}) {
      const {NodeType} = await import('./full-sim/js/classes/constants.js');
      const {SEED_RADIUS} = await import('./observatory/seedTravel.mjs');
      const {coursePicker,courseDetail} = await import('./observatory/courseWatch.mjs');
      const b = w.living.get(id);
      w.controls.food = 0;
      w.state.particles.length = 0;
      w.population.splice(0,w.population.length,b);
      w.living.clear();
      w.living.set(id,b);
      const mouths = b.massPoints.filter(p => p.nodeType === NodeType.EATER);
      function plant(bearing, distance, coat, afloat) {
        const x = Math.cos(bearing), y = Math.sin(bearing);
        const toward = p => p.pos.x*x + p.pos.y*y;
        const p = mouths.slice().sort((a,b) => toward(b)-toward(a))[0];
        const m = {kind:'seed',x:p.pos.x+distance*x,y:p.pos.y+distance*y,
          vx:afloat ? -.04*y : 0,vy:afloat ? .04*x : 0,age:0,landed:!afloat,
          settleAt:24,readyAt:6.6,solarWork:0,exposure:0,response:.6,coat,leaving:null,
          embryo:{creatureEnergy:60,massPoints:[],parentBodyId:-2,pollenParentId:-3}};
        w.dispersal.motes.push(m);
        w.regions.trackMote(m);
        return m;
      }
      const match = b.dispersalGenes.digestion;
      const target = plant(angle,35,match,drift);
      const other = plant(angle+Math.PI,17.15,(match+.5)%1,false);
      const gap = q => Math.min(...mouths.map(p => Math.hypot(p.pos.x-q.x,p.pos.y-q.y)-p.radius-SEED_RADIUS));
      const result = {start:gap(target),decoy:gap(other),reads:0,wrong:0,paid:0,marked:false};
      const grid = w.state.spatialGrid;
      coursePicker(w);
      grid.observeFood = {
        sight(){},tissue(){},bite(){},
        seedCourse(body,p,q,v) {
          if (q === target) result.reads++;
          else result.wrong++;
          if (muted) v.off = true;
        },
      };
      grid.observeSeedBite = (body,p,q,child,tick,amount) => {
        if (q === target && p.nodeType === NodeType.EATER) result.paid += amount;
      };
      while (w.tick < 180 && !result.paid) {
        w.step();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('Lost WebGPU device.');
        if (courseDetail(w,b)?.seed) result.marked = true;
      }
      return {...result, resistant:other.embryo.creatureEnergy};
    },
  });
  try { return await host.intervene({id,angle,drift,muted}); }
  finally { await host.dispose(); }
}

for (const example of [
  {seed:6101,id:40,angle:Math.PI/4,drift:false},
  {seed:221,id:32,angle:Math.PI,drift:true},
]) test('a '+(example.drift?'swimmer follows a drifting':'walker reaches a settled')+' seed past a nearer resistant coat', {
  skip: process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.',
}, async () => {
  const on = await trial(example,false), off = await trial(example,true);
  for (const r of [on,off]) {
    assert.ok(r.start > 30 && r.decoy > 0 && r.decoy < r.start);
    assert.ok(r.reads > 1);
    assert.equal(r.wrong,0);
    assert.equal(r.resistant,60);
  }
  assert.equal(on.marked,true);
  assert.equal(off.marked,false);
  assert.ok(on.paid > 0);
  assert.equal(off.paid,0);
});
