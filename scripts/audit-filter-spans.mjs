// Would a thin, porous strip encounter food missed by all the animal's cells?
// Observe the normal feeding pass in a WebGPU copy. Nothing is intercepted.
import { startChrome } from './webgpu-world.mjs';

async function probe(w, ticks) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { nearestImage, binRuns, PERIODIC_RULES } = await import('./full-sim/js/engine/topology.mjs');
  const { MAX_PARTICLE_RADIUS } = await import('./full-sim/js/classes/Particle.js');
  const { NodeType } = await import('./full-sim/js/classes/constants.js');
  const { tissueActivity } = await import('./full-sim/js/classes/dyeChemistry.mjs');
  const { default: config } = await import('./full-sim/js/config.js');
  if (w.rules < PERIODIC_RULES || !await enableParallelFlow(w) || !await enableParallelDrift(w,2))
    throw Error('Expected a periodic world with three workers');
  const start = w.tick, grid = w.state.spatialGrid, runs = [], records = new Map();
  const loose = new WeakMap(), first = new WeakMap();
  let distinct = 0, recovered = 0;
  // Test one strip along each mouth-bearing joint. Also test possible spans
  // between pairs of mouths not joined by a spring, as a separate design.
  function test(body, a, b, design, row) {
    const ax=a.pos.x, ay=a.pos.y, bx=b.pos.x, by=b.pos.y;
    const dx=bx-ax, dy=by-ay, square=dx*dx+dy*dy, r=MAX_PARTICLE_RADIUS;
    if (!square || (a.nodeType === NodeType.EATER && !tissueActivity(a)) ||
        (b.nodeType === NodeType.EATER && !tissueActivity(b))) return;
    const n=binRuns(runs, Math.min(ax,bx)-r, Math.min(ay,by)-r,
      Math.max(ax,bx)+r, Math.max(ay,by)+r, w.width, w.height, config.GRID_CELL_SIZE);
    for (let j=0;j<n;j+=2) for (let k=runs[j];k<=runs[j+1];k++) {
      const bucket=grid[k];
      if (!bucket) continue;
      for(let h=grid.pointCounts?.[k]??0;h<bucket.length;h++){
        const p=bucket[h].particleRef;
        if (!p || p.isEaten || !(p.life>0)) continue;
        const x=nearestImage(p.pos.x,ax,w.width), y=nearestImage(p.pos.y,ay,w.height);
        const t=((x-ax)*dx+(y-ay)*dy)/square;
        if (!(t>0 && t<1) || (x-ax-dx*t)**2+(y-ay-dy*t)**2>p.radius**2) continue;
        if (body.massPoints.some(q=>(x-q.pos.x)**2+(y-q.pos.y)**2<=(q.radius+p.radius)**2)) continue;
        if (first.has(p) || loose.has(p)) continue;
        // Attribute a particle only once across the whole world, in the
        // existing feeding order. Try adjacent joints before longer gaps.
        first.set(p,{id:body.id,design});
        row[design]++;
        distinct++;
        if (!row.example) row.example={design,tick:w.tick,cells:body.massPoints.length,
          segment:[[ax,ay],[bx,by]],particle:[x,y,p.radius],
          edges:body.springs.filter(s=>!s.detached).map(s=>[body.massPoints.indexOf(s.p1),body.massPoints.indexOf(s.p2)]),
          pose:body.massPoints.map(q=>[q.pos.x,q.pos.y,q.radius,q.nodeType])};
      }
    }
  }
  grid.observeFood={
    sight() {},
    feeding(body) {
      let row=records.get(body.id);
      if (!row) {
        row={id:body.id,frame:body.blueprintPoints.length,feeds:0,joint:0,gap:0,caughtLater:0,
          recovered:{joint:0,gap:0}};
        records.set(body.id,row);
      }
      if (body.creatureEnergy>=body.currentMaxEnergy) return;
      const mouths=body.massPoints.filter(p=>p.nodeType===NodeType.EATER);
      for(const s of body.springs) if (!s.detached && (mouths.includes(s.p1)||mouths.includes(s.p2)))
        test(body,s.p1,s.p2,'joint',row);
      for(let i=0;i<mouths.length;i++) for(let j=i+1;j<mouths.length;j++){
        const a=mouths[i], b=mouths[j];
        if (!body.springs.some(s=>(s.p1===a&&s.p2===b)||(s.p1===b&&s.p2===a)))
          test(body,a,b,'gap',row);
      }
    },
    bite(body,point,p) {
      const row=records.get(body.id);
      if (!loose.has(p)) { row.feeds++; loose.set(p,body.id); }
      const hit = first.get(p);
      if (hit?.id===body.id) {
        first.set(p,null);
        row.recovered[hit.design]++;
        row.caughtLater++;
        recovered++;
      }
    },
  };
  while(w.tick<start+ticks){
    w.step(); await w.fluid.settled();
    if (!w.fluid.solver) throw Error('Lost WebGPU');
  }
  return { start, end:w.tick, rules:w.rules, seed:w.seed, distinct, recovered,
    records:[...records.values()].sort((a,b)=>(b.joint+b.gap)-(a.joint+a.gap)) };
}
const [resume,duration='480']=process.argv.slice(2);
const ticks=Number(duration);
if (!resume || !Number.isSafeInteger(ticks) || ticks<1) throw Error('Expected SAVE.ngz [ticks]');
const host=await startChrome({resume},{intervene:probe});
try { console.log(JSON.stringify(await host.intervene(ticks))); }
finally { await host.dispose(); }
