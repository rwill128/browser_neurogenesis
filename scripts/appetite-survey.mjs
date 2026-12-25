// Observe fresh commands only. A change from the inherited baseline is
// different from one animal favoring both options at different times.
import {parseArgs} from 'node:util';
import {startChrome} from './webgpu-world.mjs';

async function run(seed, ticks, contacts, rules) {
  const host = await startChrome({seed,scale:4,habitat:'tidelands',rules,
    controller:'adaptive',planFloorEnabled:false}, {
    async intervene(w,{end,contacts}) {
      const {enableParallelFlow} = await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift} = await import('./observatory/parallelDrift.mjs');
      if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Missing workers.');
      const grid = w.state.spatialGrid, animals = new Map();
      let commands=0, reversed=0, seeds=0, opposed=0, prey=0, food, fang, grain, victim;
      grid.watchCourse = (b,m,t,v) => { food = v; grain = t; };
      grid.watchPrey = (b,f,t,p,v) => { fang = v; victim = t; };
      // Follow one decision at a time per animal. A positive transfer
      // must involve the same particle, seed or prey organism. Separate
      // contact on the decision tick from subsequent feeding.
      const episodes = new WeakMap();
      const counts = () => ({trials:0, immediate:0, later:0});
      const feeding = {food:counts(), prey:counts()};
      function receipt(body,target,amount) {
        const e = episodes.get(body);
        if (!e || e.paid || !(amount>0) || w.tick-e.tick>=60 || e.target!==target ||
            e.key!==target.walkKey || target.walkAge<e.age) return;
        e.paid=true;
        if (w.tick===e.tick) e.count.immediate++;
        else e.count.later++;
      }
      grid.observeFood = {sight(){},bite:(b,p,t,n)=>receipt(b,t,n)};
      grid.observeSeedBite = (b,p,t,c,tick,n)=>receipt(b,t,n);
      grid.observeExchange = (b,t,n)=>receipt(b,t,n);
      const trace = contacts && (await import('./observatory/preyContacts.mjs')).preyContacts(w,end);
      grid.watchAppetite = (body,r) => {
        if (!r) return;
        if (!food || !fang) throw Error('Missing motor contribution');
        commands++;
        const dot = food.x*fang.x + food.y*fang.y;
        const conflict = dot < -.5*Math.hypot(food.x,food.y)*Math.hypot(fang.x,fang.y);
        if (conflict) opposed++;
        if (r.seed) seeds++;
        if (r.preyShare > .5) prey++;
        const id = body.id;
        if (!animals.has(id)) animals.set(id,{id,n:0,reversals:0,opposed:0});
        const a = animals.get(id);
        a.n++;
        if (conflict) a.opposed++;
        if ((r.preyShare-.5)*(r.baseline-.5)<0) { a.reversals++; reversed++; }
        // Avoid calling a tie, a tiny change or a suppressed command a switch.
        if (r.weight<.1) return;
        const s = r.preyShare;
        if (s < .4 && (!a.low || s<a.low.preyShare)) a.low={...r,tick:w.tick};
        if (s > .6 && (!a.high || s>a.high.preyShare)) a.high={...r,tick:w.tick};
        const previous = episodes.get(body);
        if ((s>=.4 && s<=.6) || w.tick+59>end || (previous && w.tick-previous.tick<60)) return;
        const count = s>.6 ? feeding.prey : feeding.food;
        const target = s>.6 ? victim : grain;
        count.trials++;
        episodes.set(body,{tick:w.tick,count,target,paid:false,key:target.walkKey,age:target.walkAge});
        if (trace && s>.6) trace.open(body,target,fang,food,r);
      };
      const start=performance.now();
      while (w.tick<end) {
        w.step();
        if (trace) trace.finishTick();
        await w.fluid.settled();
        if (!w.fluid.solver) throw Error('Lost WebGPU.');
      }
      const rows = [...animals.values()];
      const swings = rows.filter(a=>a.low && a.high).sort((a,b)=>
        (b.high.preyShare-b.low.preyShare)-(a.high.preyShare-a.low.preyShare));
      return {rules:w.rules,ticks:w.tick,population:w.population.length,ms:performance.now()-start,
        ...(trace && {contacts:trace.report(feeding.prey)}),
        mixedAnimals:rows.length,reversedAnimals:rows.filter(r=>r.reversals).length,
        commands,reversed,opposed,prey,seeds,switches:swings.length,feeding,examples:swings.slice(0,3)};
    },
  });
  try { return await host.intervene({end:ticks,contacts}); }
  finally { await host.dispose(); }
}

const {values,positionals} = parseArgs({allowPositionals:true,options:{
  contacts:{type:'boolean',default:false}, rules:{type:'string',default:'218'},
}});
const rules = Number(values.rules);
if (rules!==218 && rules!==219) throw Error('Expected --rules=218 or --rules=219.');
const [ticks=1200,...seeds] = positionals.map(Number);
if (!Number.isSafeInteger(ticks) || ticks<1 || seeds.some(x=>!Number.isSafeInteger(x) || x<0))
  throw Error('Expected a positive tick count followed by any world seeds.');
for (const seed of seeds.length ? seeds : [1321,6101,221])
  console.log(JSON.stringify({seed,...await run(seed,ticks,values.contacts,rules)}));
