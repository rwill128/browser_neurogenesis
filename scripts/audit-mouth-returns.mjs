// WebGPU worlds. Attribute actual receipts to cells, separating
// edible and photosynthetic springs. The diagnostic hooks opt out of worker
// metabolism and geometry, so don't use this run for speed measurements.
import { startChrome } from './webgpu-world.mjs';
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { CURRENT_RULES, browserScales } from '../sim-server/public/observatory/dimensions.mjs';

function parse(args) {
  if (args[0]==='--resume') {
    const [,resume,end,output]=args;
    if (args.length<=4 && resume && Number.isSafeInteger(+end) && +end>0)
      return {options:{resume},ticks:+end,output};
  } else {
    const [s,habitat='tidelands',v=CURRENT_RULES,n=24000,k=4,output]=args;
    const seed=Number(s), rules=Number(v), ticks=Number(n), scale=Number(k);
    if (args.length<=6 && [seed,rules,scale,ticks].every(Number.isSafeInteger) &&
        ticks>0 && rules>=204 && rules<=CURRENT_RULES && seed>=0 && seed<=0xffffffff &&
        browserScales(habitat).includes(scale))
      return {options:{seed,habitat,rules,scale,controller:'adaptive'},ticks,output};
  }
  throw Error('Usage: node scripts/audit-mouth-returns.mjs SEED [HABITAT RULES TICKS SCALE SAVE.ngz] or --resume WORLD.ngz END_TICK [SAVE.ngz]');
}

const {options,ticks,output}=parse(process.argv.slice(2));
const host=await startChrome(options, {
  async intervene(w,until) {
    if (!w.foodAudit) {
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Workers unavailable');
      // Keep lifetime receipts even after death, since a seed can sprout
      // long after its parent has disappeared. Never retain the body itself.
      const rows=new Map(), grid=w.state.spatialGrid, opening=w.population.length, birthsAtStart=w.births, from=w.tick;
      function register(b,source,chain=0) {
        rows.set(b.id,{food:0,light:0,strip:0,lost:0,prev:0,income:0,source,chain});
      }
      // An uninterrupted sequence is specific to one working mouth and one
      // grain. Require displacement of the animal as well as the tip. This
      // is an observational count. Single-animal replays test causation.
      const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
      const {mouthRadius}=await import('./observatory/encounters.mjs');
      const courses=new WeakMap();
      let totals;
      grid.observeFood={
        sight(){}, tissue(){},
        noCourse(b) { courses.delete(b); },
        course(b,m,g,v) {
          const x=wrapDelta(g.pos.x-m.pos.x,w.width), y=wrapDelta(g.pos.y-m.pos.y,w.height);
          if (g.isEaten || x*v.x+y*v.y<=0) {
            courses.delete(b);
            return;
          }
          const c=courses.get(b);
          if (c && c.m===m && c.g===g && c.key===g.walkKey && g.walkAge>=c.age && w.tick-c.last<=8) {
            c.reads++; c.last=w.tick; c.age=g.walkAge;
            return;
          }
          const d=Math.hypot(x,y);
          if (d-mouthRadius(w,b,m)-g.radius<16) {
            courses.delete(b);
            return;
          }
          const center=b.getAveragePosition();
          courses.set(b,{m,g,key:g.walkKey,age:g.walkAge,last:w.tick,reads:1,ux:x/d,uy:y/d,
            x:m.pos.x,y:m.pos.y,cx:center.x,cy:center.y});
          totals.courses++;
        },
        bite(b,p,g,amount) {
          const c=courses.get(b);
          if (c && c.g===g && amount>0) {
            courses.delete(b);
            if (c.m===p && c.key===g.walkKey && g.walkAge>=c.age && c.reads>=3 && w.tick-c.last<=8) {
              const center=b.getAveragePosition();
              const along=(x,y)=>wrapDelta(x,w.width)*c.ux+wrapDelta(y,w.height)*c.uy;
              if (along(p.pos.x-c.x,p.pos.y-c.y)>=12 && along(center.x-c.cx,center.y-c.cy)>=12) {
                totals.catches++;
                if (b.generation>0) totals.descendantCatches++;
              }
            }
          }
          rows.get(b.id).food+=amount;
          totals.mouth+=amount;
          if (g.detritusEnergy!==undefined) totals.scraps+=amount;
          totals.bites++;
        },
        linkBite(b,p,g,amount) { totals.linkFood+=amount; },
      };
      grid.observeStripLight=(b,edge,amount)=>{
        rows.get(b.id).strip+=amount;
        totals.strip+=amount;
      };
      const lost=grid.observeLightLoss;
      grid.observeLightLoss=(b,amount)=>{ rows.get(b.id).lost+=amount; lost?.(b,amount); };
      for (const b of w.population) {
        register(b);
        // An ordinary save has combined lifetime counters only. Debit the
        // opening solar balance and never infer a pre-save parent's diet.
        const r=rows.get(b.id);
        r.prev=b.energyGainedFromPhotosynthesis;
        r.incomplete=from>0;
      }
      // A comparison of these two sources alone. The parent can also be
      // getting most of its income from a fang, a link or a seed.
      const diet=r=>r.food+r.light===0?'neither':r.food>r.light?'mouthFirst':'leafFirst';
      w.foodAudit=async end=>{
        totals={start:w.tick,end,...(w.rules>=207 && {courses:0,catches:0,descendantCatches:0}),mouthTicks:0,leafTicks:0,mouth:0,light:0,scraps:0,bites:0,strip:0,
          linkFood:0,overflow:0,
          majority:{mouth:0,leaf:0,other:0},repeat:{mouth:0,leaf:0},longest:{mouth:0,leaf:0},
          children:{mouthFirst:0,leafFirst:0,neither:0,unknown:0}};
        const open=[];
        while (w.tick<end) {
          open.length=0;
          // Count every start-of-tick cell, including unfed cells and the
          // final turns of organisms that won't appear in a census.
          for (const b of w.population) {
            open.push(b);
            for (const p of b.massPoints) {
              if (p.nodeType===N.EATER) totals.mouthTicks++;
              if (p.nodeType===N.PHOTOSYNTHETIC) totals.leafTicks++;
            }
          }
          w.step();
          await w.fluid.settled();
          if (!w.fluid.solver) throw Error('Lost WebGPU');
          for (const b of open) {
            const r=rows.get(b.id), gross=b.energyGainedFromPhotosynthesis-r.prev;
            const cell=gross-r.strip;
            if (!Number.isFinite(cell) || cell < -1e-6 || r.lost>gross+1e-6) throw Error('Bad light receipt');
            totals.light+=cell;
            // Overflow is measured for the entire body. Allocate it to the
            // chloroplasts in proportion to their share of gross light.
            if (gross>0) totals.overflow+=r.lost*cell/gross;
            r.light+=cell;
            r.prev=b.energyGainedFromPhotosynthesis;
            r.income=r.prev+b.energyGainedFromEating+b.energyGainedFromPredation;
            if (!(r.income+1e-5>=r.food+r.light)) throw Error('Inconsistent lifetime income');
            r.strip=r.lost=0;
          }
          for (const b of w.population) if (!rows.has(b.id)) {
            const record=rows.get(b.parentBodyId);
            const parent=record?.incomplete ? undefined : record;
            totals.children[parent?diet(parent):'unknown']++;
            // Stricter test. Require a majority of all recorded feeding,
            // predation and photosynthesis, including link and seed income.
            // A sprout counts at emergence, using its recorded main parent.
            const source=parent?.food>parent?.income/2 ? 'mouth' :
              parent?.light>parent?.income/2 ? 'leaf' : 'other';
            totals.majority[source]++;
            let chain=0;
            if (source!=='other') {
              chain=parent.source===source ? parent.chain+1 : 1;
              if (chain>=2) totals.repeat[source]++;
              totals.longest[source]=Math.max(totals.longest[source],chain);
            }
            register(b,source,chain);
          }
        }
        if (rows.size!==opening+w.births-birthsAtStart) throw Error('Incomplete birth history');
        const living={mouthFirst:0,leafFirst:0,neither:0};
        let maxGen=0;
        for (const b of w.population) {
          living[diet(rows.get(b.id))]++;
          maxGen=Math.max(maxGen,b.generation);
        }
        return {...totals,living,maxGen,pop:w.population.length,births:w.births,
          physics:w.state.instabilityTelemetry.totalPhysicsRemoved};
      };
    }
    return await w.foodAudit(until);
  },
});
try {
  const {seed,habitat,rules,scale,tick}=host;
  if (rules<204 || ticks<=tick) throw Error('Expected rules 204 or later and an end tick after the save');
  for (let t=tick;t<ticks;t+=600) {
    const r=await host.intervene(Math.min(t+600,ticks));
    console.log(JSON.stringify({seed,habitat,rules,scale,...(tick && {observedFrom:tick}),...r}));
  }
  if (output) await pipeline(host.stream(true),createWriteStream(output,{flags:'wx'}));
} finally {await host.dispose();}
