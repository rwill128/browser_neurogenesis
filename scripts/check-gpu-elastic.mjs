// A movement check on a real, opening Archipelago cohort. The CPU and GPU
// run only coupled flexors and the elastic step after this point. No
// neighbour contacts, additional fluid or steering can mask a mesh error.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';
import { launchFeatures } from '../sim-server/public/observatory/worldFeatures.mjs';

async function verify(world) {
  const { createScene, readScene } = await import('./observatory/gpuWorld.mjs');
  const { createGpuElastic } = await import('./observatory/gpuElastic.mjs');
  const { advanceElastic, elasticSteps } = await import('./full-sim/js/engine/elasticSteps.mjs');
  const { axialScale } = await import('./full-sim/js/engine/linkTissue.mjs');
  const { activateFlexion } = await import('./full-sim/js/engine/flexion.mjs');
  const { prepareTissuePower } = await import('./full-sim/js/classes/tissuePower.mjs');
  const bodies = world.population, dt = 1/60;
  const points = bodies.flatMap(b => b.massPoints);
  const saved = points.map(p => [p.pos.x,p.pos.y,p.pos.x-p.prevPos.x,p.pos.y-p.prevPos.y,p.localReserve]);
  const stock = bodies.map(b => b.creatureEnergy);
  const flexors = bodies.flatMap(b => (b.bends ?? []).filter(j=>j.flexor));
  const states = flexors.map(j => ({...j.flexor}));
  const substeps = new Set();
  const nearest = (x,span) => x-span*Math.round(x/span);
  const results = [];
  const { width, height } = world;
  for (const trial of ['opening','strain','seam','drained','hard-cap','stiff']) {
    let at = 0, crossings = 0, clamps = 0;
    const tips = [];
    for (const [i,b] of bodies.entries()) {
      b.creatureEnergy = stock[i];
      delete b.depthSense; // Match intrinsic pace with no depth history.
      if (trial==='stiff') for (const spring of b.springs) spring.stiffness *= 8;
      const [anchorX,anchorY] = saved[at];
      for (const p of b.massPoints) {
        const [x,y,dx,dy,reserve] = saved[at];
        p.localReserve = reserve;
        const strain = trial==='opening' ? 0 : .18;
        p.pos.x = x+strain*Math.cos(at*1.8);
        p.pos.y = y+strain*Math.sin(at*1.7);
        if (trial==='seam') {
          p.pos.x += width+.04-anchorX;
          p.pos.y += .04-anchorY;
          if (p.pos.x>=width || p.pos.y<0) crossings++;
        }
        p.prevPos.x = p.pos.x-dx;
        p.prevPos.y = p.pos.y-dy;
        at++;
      }
      if (trial === 'hard-cap' && tips.length < 8) {
        // Pull real peripheral tissues past the configured limit, with
        // their inherited mass, stiffness and velocity. Exclude rods so
        // rigid projection cannot erase the stress before the cap runs.
        const s = b.springs.find(e => !e.isRigid && e.restLength < 10 &&
          !e.p1.isFixed && !e.p2.isFixed && !b.springs.some(q => q!==e &&
              (q.p1===e.p2 || q.p2===e.p2)));
        if (s) {
          const a = s.p1, p = s.p2;
          const dx = p.pos.x-a.pos.x, dy = p.pos.y-a.pos.y;
          const rest = s.restLength/Math.hypot(dx,dy);
          const scale = (world.fluid.config.EDGE_LENGTH_HARD_CAP_FACTOR+.25)*rest-1;
          p.pos.x += scale*dx; p.pos.y += scale*dy;
          p.prevPos.x += scale*dx; p.prevPos.y += scale*dy;
          // Hold a separating load across the joint so this probes repeated
          // extensions without folding a released tip through its own mesh.
          const k = s.stiffness*axialScale(s)*(1+scale-rest);
          tips.push([a,p,k*dx,k*dy]);
        }
      }
    }
    for (const [i,j] of flexors.entries()) {
      Object.assign(j.flexor,states[i]);
      if (trial==='drained') j.c.localReserve = 0;
    }
    const initial = points.map(p => p.localReserve);
    const count = bodies.map(b => elasticSteps(b,dt));
    for (const n of count) substeps.add(n);
    const scene = createScene(world);
    const { device } = scene;
    device.pushErrorScope('validation');
    try {
      const stage = await createGpuElastic(scene);
      const loads = new Float32Array(4*points.length);
      if (trial!=='opening') {
        for (let i=0;i<points.length;i++) {
          loads[4*i] = 9*Math.cos(.7*i);
          loads[4*i+1] = 12*Math.sin(.4*i);
        }
      }
      for (const [a,b,fx,fy] of tips) {
        const i = 4*scene.index.get(a), j = 4*scene.index.get(b);
        loads[i] -= fx; loads[i+1] -= fy;
        loads[j] += fx; loads[j+1] += fy;
      }
      device.queue.writeBuffer(scene.forces,0,loads);
      let corrections = bodies.reduce((sum,b) => sum+b.rigidConstraintProjectionCorrections,0);
      let ticks = 0;
      for (const batch of [1,2,3]) {
        ticks += batch;
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        for (let i=0;i<batch;i++) stage.encode(pass);
        pass.end();
        device.queue.submit([encoder.finish()]);
        for (let i=0;i<batch;i++) {
          for (let j=0;j<points.length;j++) {
            points[j].force.x = loads[4*j];
            points[j].force.y = loads[4*j+1];
          }
          for (let j=0;j<bodies.length;j++) {
            const body = bodies[j];
            prepareTissuePower(body,world.rules);
            activateFlexion(body,dt);
            advanceElastic(body,dt,count[j]);
            clamps += body._applyEdgeLengthHardCap().clamped;
            if (body.isUnstable) throw Error('Unstable CPU reference in '+trial);
          }
        }
        const { positions, forces } = await readScene(scene,['positions','forces']);
        const errors = [], speeds = [];
        let paid = 0, billError = 0;
        for (const [j,p] of points.entries()) {
          const k = 4*j;
          if (!(positions[k]>=0 && positions[k]<width && positions[k+1]>=0 && positions[k+1]<height))
            throw Error('Invalid GPU coordinates in '+trial+' for point '+j);
          errors.push(Math.hypot(nearest(positions[k]-p.pos.x,width),nearest(positions[k+1]-p.pos.y,height)));
          speeds.push(Math.hypot(positions[k+2]-(p.pos.x-p.prevPos.x),positions[k+3]-(p.pos.y-p.prevPos.y)));
          paid += forces[k+2];
          billError += Math.abs(forces[k+2]-(initial[j]-p.localReserve));
        }
        errors.sort((a,b) => a-b);
        const projected = bodies.reduce((sum,b) => sum+b.rigidConstraintProjectionCorrections,0);
        results.push({ trial, ticks, crossings, stressed:tips.length, clamps, corrections:projected-corrections, paid, billError,
          rms:Math.sqrt(errors.reduce((s,v) => s+v*v,0)/errors.length),
          p99:errors[Math.floor(.99*errors.length)], max:Math.max(...errors), maxSpeedError:Math.max(...speeds) });
        corrections = projected;
      }
    } finally {
      scene.destroy();
      const err = await device.popErrorScope();
      if (err) throw Error(err.message);
    }
  }
  return {
    bodies:bodies.length, cells:points.length,
    moving:saved.filter(([,,x,y]) => Math.hypot(x,y) > .0001).length,
    bends:bodies.reduce((sum,b) => sum+(b.bends?.length ?? 0),0),
    rods:bodies.reduce((sum,b) => sum+b.springs.filter(s => s.isRigid).length,0),
    flexors:flexors.length, substeps:[...substeps],
    results,
  };
}

const host = await startChrome({ seed:1467904446, scale:4, habitat:'archipelago', ...launchFeatures(),
  controller:'genetic', planFloorEnabled:true },{ intervene:verify });
try {
  await host.step();
  const result = await host.intervene();
  console.log(JSON.stringify(result,null,2));
  assert.ok(result.moving > 0 && result.bends > 0 && result.rods > 0 && result.flexors > 0);
  assert.ok(result.substeps.some(n => n>1));
  assert.ok(result.results.some(x => x.crossings > 0 && x.corrections > 0));
  assert.ok(result.results.some(x => x.trial==='hard-cap' && x.stressed>0 && x.clamps>0));
  for (const sample of result.results) {
    const message = sample.trial+' at tick '+sample.ticks;
    // The GPU stores world coordinates in f32 and can cross a rod's
    // projection tolerance one step before the double-precision CPU.
    assert.ok(sample.rms < .001 && sample.p99 < .002, message);
    assert.ok(sample.max < .05 && sample.maxSpeedError < .02, message);
    if (sample.trial==='drained') assert.equal(sample.paid,0,message);
    else assert.ok(sample.paid > 0,message);
    assert.ok(sample.billError <= .01*sample.paid, message);
  }
} finally { await host.dispose(); }
