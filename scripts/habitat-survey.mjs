// Compare all original animals with a motor sample in the final 120 ticks
// of both runs. Each animal contributes once per field. This estimates
// short-term habitat matching, with no selection for successful encounters.
import {startChrome} from './webgpu-world.mjs';

async function run(seed,muted) {
  const host = await startChrome({seed,scale:4,habitat:'tidelands',rules:217,controller:'adaptive'}, {
    async intervene(w,muted) {
      const {enableParallelFlow} = await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift} = await import('./observatory/parallelDrift.mjs');
      const {groundAt} = await import('./full-sim/js/engine/land.mjs');
      const {HABITAT_RANGE} = await import('./full-sim/js/classes/habitatCourse.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Missing workers.');
      const original = new Set(w.population);
      const sample = {sun:{},land:{},water:{}};
      const shore = new Set();
      // Distinguish an unreachable shoreline from an already satisfied
      // preference. Probe even if the animal issues zero ground thrust.
      function nearShore(body,value) {
        if (value>.01 && value<.99) return true;
        const {x,y} = body.getAveragePosition();
        for (const r of [12,HABITAT_RANGE]) for (let i=0;i<8;i++) {
          const a=i*Math.PI/4;
          const ground=groundAt(w.fluid,x+r*Math.cos(a),y+r*Math.sin(a));
          if (Math.abs(ground-value)>.01) return true;
        }
        return false;
      }
      w.state.spatialGrid.observeHabitat = {course(body,cue) {
        if (muted) cue.off = true;
        if (!original.has(body)) return;
        if (cue.land && !shore.has(body) && nearShore(body,cue.land.value)) shore.add(body);
        if (w.tick<=480) return;
        for (const field of ['sun','land','water']) if (cue[field]) {
          const r = sample[field][body.id] ??= {total:0,n:0};
          r.total += Math.abs(body.motionGene[field+'Target']-cue[field].value);
          r.n++;
          if (field==='land') r.nearShore = shore.has(body);
        }
      }};
      while (w.tick<600) {
        w.step();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('Lost WebGPU.');
      }
      return sample;
    },
  });
  try { return await host.intervene(muted); }
  finally { await host.dispose(); }
}

function compare(a,b) {
  const matches = Object.keys(a).filter(id=>b[id]);
  let active=0, muted=0, better=0, worse=0, noShore=0, unchangedNoShore=0;
  for (const id of matches) {
    const x=a[id].total/a[id].n, y=b[id].total/b[id].n;
    active+=x;
    muted+=y;
    if (x<y-.01) better++;
    if (x>y+.01) worse++;
    if (a[id].nearShore===false && b[id].nearShore===false) {
      noShore++;
      if (Math.abs(x-y)<=.01) unchangedNoShore++;
    }
  }
  const n=matches.length;
  return {n,active:n?active/n:null,muted:n?muted/n:null,better,worse,
    ...('nearShore' in (a[matches[0]] ?? {}) && {noShore,unchangedNoShore})};
}

for (const seed of [1321,6101,221]) {
  const active = await run(seed,false), muted = await run(seed,true);
  const result = {seed};
  for (const field of Object.keys(active)) result[field] = compare(active[field],muted[field]);
  console.log(JSON.stringify(result));
}
