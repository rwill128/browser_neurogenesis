import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

// Place founders on an existing 4× Tidelands slope. Keep their own motors,
// rhythm, metabolism and food steering. After placement nothing moves the
// animal except its own actuators and the physical world.
async function trial(field, target, weight=1, {mute=false,hunt=false,mutePrey=false}={}) {
  const host = await startChrome({seed:6101,scale:4,controller:'adaptive',habitat:'tidelands',
    rules:217,planFloorEnabled:false}, {
    async intervene(w,{field,target,weight,mute,hunt,mutePrey}) {
      const { NodeType } = await import('./full-sim/js/classes/constants.js');
      const { liveLight } = await import('./observatory/lightFoodLayer.mjs');
      const { climateFor } = await import('./observatory/regionalClimate.mjs');
      const f = w.fluid, grid = w.state.spatialGrid;
      const [id,x,y] = {land:[69,1628,552],water:[hunt?100:142,1560,316],sun:[142,1552,468]}[field];
      const b = w.living.get(id), start = b.getAveragePosition();
      const prey = hunt && w.living.get(8);
      w.controls.food = 0;
      w.state.particles.length = 0;
      w.population.splice(0,w.population.length,b);
      w.living.clear();
      w.living.set(id,b);
      b.translateBody(x-start.x,y-start.y);
      for (const k of ['sun','land','water']) b.motionGene[k+'Sense'] = +(k===field);
      b.motionGene[field+'Target'] = target;
      b.motionGene[field+'Weight'] = weight;
      if (mute) grid.observeHabitat = {course(body,cue) { cue.off = true; }};

      // Measure the world at the actual position independently of the cue.
      function read() {
        const c = b.getAveragePosition();
        const u = c.x/f.scaleX-.5, v = c.y/f.scaleY-.5;
        const i = Math.floor(u), j = Math.floor(v), du = u-i, dv = v-j;
        const sky = field==='sun' && climateFor(w);
        const at = k => field==='sun' ? liveLight(w,k,100,sky) :
          (field==='land' ? f.land : f.depthField)[k];
        const row = k => at(k)*(1-du)+at(k+1)*du;
        return row(j*f.size+i)*(1-dv)+row((j+1)*f.size+i)*dv;
      }
      const result = {start:read(),intake:0,error:0,sightings:0};
      if (prey) {
        const c = prey.getAveragePosition();
        prey.translateBody(x+50-c.x,y-c.y);
        w.population.push(prey);
        w.living.set(prey.id,prey);
        grid.observePrey = {course(body,cue) {
          if (body!==b || cue.owner!==prey) return;
          result.sightings++;
          if (mutePrey) cue.off = true;
        }};
        const record = grid.observeExchange;
        grid.observeExchange = (body,other,amount,...rest) => {
          record?.(body,other,amount,...rest);
          if (body===b && other===prey) result.intake += amount;
        };
      }
      if (field==='sun') {
        const mouth = b.massPoints.filter(p=>p.nodeType===NodeType.EATER).sort((a,b)=>b.pos.x-a.pos.x)[0];
        const seed = {kind:'seed',x:mouth.pos.x+26,y:mouth.pos.y+1.5,vx:0,vy:0,age:0,landed:true,
          settleAt:24,readyAt:6.6,solarWork:0,exposure:0,response:.6,coat:b.dispersalGenes.digestion,leaving:null,
          embryo:{creatureEnergy:60,massPoints:[],parentBodyId:-2,pollenParentId:-3}};
        w.dispersal.motes.push(seed);
        w.regions.trackMote(seed);
        grid.observeSeedBite = (body,p,q,child,tick,gain) => {
          if (body===b && q===seed) result.intake += gain;
        };
      }
      const end = field==='sun' ? 340 : hunt ? 240 : 230;
      while (w.tick < end) {
        w.step();
        await f.settled();
        if (!f.solver || !w.living.has(id)) throw Error('Lost device or test animal.');
        if (w.tick===60) result.early = read();
        if (w.tick>end-60) result.error += Math.abs(read()-target)/60;
      }
      return {...result,final:read()};
    },
  });
  try { return await host.intervene({field,target,weight,mute,hunt,mutePrey}); }
  finally { await host.dispose(); }
}

const skip = process.env.BASIN_TEST_WEBGPU !== '1' && 'Set BASIN_TEST_WEBGPU=1 with hardware Chrome.';
test('the same amphibious body can leave the beach either way or stay on the shore', {skip}, async () => {
  for (const goal of [0,.5,1]) {
    const r = await trial('land',goal);
    assert.ok(Math.abs(r.start-.5)<.01 && r.error<.05);
  }
});

test('a swimmer holds different depths on one slope and loses that response when muted', {skip}, async () => {
  const shallow = await trial('water',.2), deep = await trial('water',.8);
  const muted = await trial('water',.8,1,{mute:true});
  assert.equal(shallow.start,deep.start);
  assert.equal(deep.start,muted.start);
  assert.ok(shallow.error<.03 && deep.error<.03 && muted.error>.2);
});

test('reducing light priority allows a feeding detour into shade before returning to sunlight', {skip}, async () => {
  const detour = await trial('sun',.75,.2), direct = await trial('sun',.75,.8);
  assert.equal(detour.start,direct.start);
  assert.ok(detour.early<.3 && detour.intake===60);
  assert.ok(direct.early>.6 && direct.intake===0);
  assert.ok(detour.error<.08 && direct.error<.08);
});

test('a predator follows prey offshore and feeds when depth preference yields to pursuit', {skip}, async () => {
  const pursuit = await trial('water',.2,.2,{hunt:true});
  const shallow = await trial('water',.2,.8,{hunt:true});
  const muted = await trial('water',.2,.2,{hunt:true,mutePrey:true});
  for (const r of [pursuit,shallow,muted]) {
    assert.equal(r.start,pursuit.start);
    assert.ok(r.sightings>100);
  }
  assert.ok(pursuit.final>.8 && pursuit.intake>100);
  assert.ok(shallow.final<.3 && shallow.intake===0);
  assert.ok(muted.final<.3 && muted.intake===0);
});
