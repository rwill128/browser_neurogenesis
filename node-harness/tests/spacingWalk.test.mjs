import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Isolate two founders on dry ground. After placement only their own
// muscles can change the gap. Measure the cell surfaces independently.
async function walk(preferred, weight, {withSeed=false, partnerGap} = {}) {
  const host = await startChrome({seed:6101,scale:4,controller:'adaptive',habitat:'tidelands',
    rules:216,planFloorEnabled:false}, {
    async intervene(w,{preferred,weight,withSeed,partnerGap}) {
      const {NodeType} = await import('./full-sim/js/classes/constants.js');
      const pair = partnerGap !== undefined;
      const a = w.living.get(40), b = w.living.get(pair ? 161 : 42);
      const anchor = pair ? 2100 : 2158;
      w.controls.food = 0;
      w.state.particles.length = 0;
      w.population.splice(0,w.population.length,a,b);
      w.living.clear();
      for (const t of [a,b]) w.living.set(t.id,t);
      function place(body,x) {
        const c = body.getAveragePosition();
        body.translateBody(x-c.x,(pair ? 137 : 148)-c.y);
      }
      function gap() {
        let d = Infinity;
        for (const p of a.massPoints) for (const q of b.massPoints) {
          if (p.detached || q.detached) continue;
          d = Math.min(d,Math.hypot(p.pos.x-q.pos.x,p.pos.y-q.pos.y)-p.radius-q.radius);
        }
        return d;
      }
      place(b,anchor);
      let lo=0, hi=150;
      for (let i=0;i<40;i++) {
        const offset = (hi+lo)/2;
        place(a,anchor-offset);
        if (gap()<32) lo=offset;
        else hi=offset;
      }
      const sense = {spacingSense:1,spacingSimilar:0,spacingWeight:weight};
      Object.assign(a.motionGene,sense,{spacingGap:preferred/72});
      if (pair) Object.assign(b.motionGene,sense,{spacingGap:partnerGap/72});
      const startX = a.getAveragePosition().x;
      const result = {start:gap(),intake:0};
      if (withSeed) {
        const mouth = a.massPoints.filter(p=>p.nodeType===NodeType.EATER).sort((a,b)=>b.pos.x-a.pos.x)[0];
        const seed = {kind:'seed',x:mouth.pos.x+24,y:mouth.pos.y+1.5,vx:0,vy:0,age:0,landed:true,
          settleAt:24,readyAt:6.6,solarWork:0,exposure:0,response:.6,coat:a.dispersalGenes.digestion,leaving:null,
          embryo:{creatureEnergy:60,massPoints:[],parentBodyId:-2,pollenParentId:-3}};
        w.dispersal.motes.push(seed);
        w.regions.trackMote(seed);
        w.state.spatialGrid.observeSeedBite = (body,p,q,child,tick,gain) => {
          if (body===a && q===seed) result.intake += gain;
        };
      }
      let error = 0;
      while (w.tick<170) {
        w.step();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('Lost WebGPU device.');
        if (w.tick>110) error += Math.abs(gap()-preferred);
      }
      return {...result,end:gap(),meanError:error/60,
        dx:a.getAveragePosition().x-startX,otherDx:b.getAveragePosition().x-anchor};
    },
  });
  try { return await host.intervene({preferred,weight,withSeed,partnerGap}); }
  finally { await host.dispose(); }
}

const skip = process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.';
test('a walker closes or opens the same gap and stays near its preferred distance', {skip}, async () => {
  for (const goal of [8,56]) {
    const r = await walk(goal,1);
    assert.ok(Math.abs(r.start-32)<.01);
    assert.ok(r.meanError<1);
  }
});

test('changing only the steering share reverses the choice between space and an edible seed', {skip}, async () => {
  const food = await walk(56,.2,{withSeed:true}), space = await walk(56,.8,{withSeed:true});
  assert.equal(food.start,space.start);
  assert.ok(food.intake>0 && food.end<food.start);
  assert.ok(space.intake===0 && space.end>space.start);
});

test('two walkers settle at a shared gap and travel together when their preferences conflict', {skip}, async () => {
  const settled = await walk(22,1,{partnerGap:22});
  const moving = await walk(8,1,{partnerGap:56});
  assert.equal(settled.start,moving.start);
  assert.ok(settled.meanError<1 && Math.abs(settled.dx)<10 && Math.abs(settled.otherDx)<10);
  assert.ok(moving.dx>40 && moving.otherDx>40 && moving.end>moving.start);
});
