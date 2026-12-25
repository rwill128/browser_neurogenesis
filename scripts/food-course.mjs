// Survey ordinary runs, or replay one command from the same world six ways.
// Surveys can find illustrative catches. For prospective comparisons take
// each animal's first opening before looking at its later path or intake.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { CURRENT_RULES } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { startChrome } from './webgpu-world.mjs';

const modes = ['ordinary', 'off', 'reversed', 'opening', 'blocked', 'present'];

// Also runs in a fresh Chrome page via Playwright, with no Node closure.
export async function observeCourse(w, { base = './', mode, id, at, ticks, film, webgpu }) {
  const { TRIAL } = await import(base + 'full-sim/js/classes/trialControl.mjs');
  const { NodeType: N } = await import(base + 'full-sim/js/classes/constants.js');
  const { wrapDelta } = await import(base + 'full-sim/js/engine/topology.mjs');
  const { mouthRadius } = await import(base + 'observatory/encounters.mjs');
  const { foodVector } = await import(base + 'full-sim/js/classes/foodCourse.mjs');
  const { motionPhenotype } = await import(base + 'full-sim/js/classes/geneticMotion.mjs');
  if (w.rules < 207) throw Error('Food courses require rules 207 or later.');
  if (mode === 'census') {
    const counts = () => ({equipped:0, enabled:0, approach:0, descendants:0, withoutEyesOrNeurons:0});
    const row = {seed:w.seed, rules:w.rules, habitat:w.habitat, scale:w.scale, tick:w.tick,
      living:w.population.length, ...counts(), footOnly:counts(), waterOnly:counts(), mixed:counts()};
    for (const b of w.population) {
      const has = type => b.massPoints.some(p=>!p.detached && p.nodeType===type);
      const foot = has(N.FOOT), water = has(N.SWIMMER) || has(N.JET);
      if (!has(N.EATER) || !(foot || water)) continue;
      // Classify by surviving motors, regardless of current terrain or purchase.
      const group = foot ? (water ? row.mixed : row.footOnly) : row.waterOnly;
      const enabled = !!b.motionGene?.foodSense;
      const toward = enabled && motionPhenotype(b.motionGene).foodApproach > 0;
      for (const r of [row, group]) {
        r.equipped++;
        if (!enabled) continue;
        r.enabled++;
        if (!toward) continue;
        r.approach++;
        if (b.generation>0) r.descendants++;
        if (!has(N.EYE) && !has(N.NEURON)) r.withoutEyesOrNeurons++;
      }
    }
    return row;
  }
  if (webgpu) {
    const { enableParallelFlow } = await import(base + 'observatory/parallelFlow.mjs');
    const { enableParallelDrift } = await import(base + 'observatory/parallelDrift.mjs');
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Workers unavailable');
  }
  const grid = w.state.spatialGrid, first = w.tick, survey = mode === 'survey';
  const out = { seed:w.seed, scale:w.scale, habitat:w.habitat, controller:w.controller,
    rules:w.rules, backend:w.fluid.backend, first, ticks, width:w.width, height:w.height };
  const dx = d => wrapDelta(d, w.width), dy = d => wrapDelta(d, w.height);
  const spending = b => b.energyCostFromSwimmerNodes + b.energyCostFromJetNodes + (b.energyCostFromFootNodes ?? 0);
  const active = new Set(), byBody = new WeakMap(), watching = new WeakMap(), seen = new WeakMap(), rows = [];
  let chosen, courses = 0;
  function gap(b, m, g) {
    return Math.hypot(dx(g.pos.x-m.pos.x), dy(g.pos.y-m.pos.y))-mouthRadius(w,b,m)-g.radius;
  }

  // Use one unwrapped coordinate system across seams. Keep the original
  // mouth even when a different cell gets nearer, or the body turns around.
  function sample(t, start = false) {
    const { b, m, g, last } = t;
    const x = last ? last.x + dx(m.pos.x-last.x) : m.pos.x;
    const y = last ? last.y + dy(m.pos.y-last.y) : m.pos.y;
    const c = b.getAveragePosition();
    const point = { tick:w.tick, step:start ? 0 : last.step+1, x, y, cx:x+dx(c.x-x), cy:y+dy(c.y-y),
      u:(last?.u ?? x)+dx(g.pos.x-(last?.u ?? x)), v:(last?.v ?? y)+dy(g.pos.y-(last?.v ?? y)),
      gap:gap(b,m,g), radius:g.radius, reach:mouthRadius(w,b,m), live:g.life>0 && !g.isEaten,
      reads:t.reads, own:0, drift:0, body:0, impulse:t.impulse, forward:t.forward, spent:spending(b)-t.spent };
    if (last) {
      // Split the change in center separation by averaging both possible
      // orders of moving the two objects. Changing radii counts for neither.
      const { u, v, cx, cy } = point;
      const credit = (a,b,p,q) => (Math.hypot(a-last.u,b-last.v)-Math.hypot(p-last.u,q-last.v)
        + Math.hypot(a-u,b-v)-Math.hypot(p-u,q-v))/2;
      point.own = last.own + credit(last.x,last.y,x,y);
      point.body = last.body + credit(last.cx,last.cy,cx,cy);
      point.drift = last.drift + Math.hypot(last.x-last.u,last.y-last.v)-Math.hypot(x-u,y-v)
        - (point.own-last.own);
    }
    if (!survey) {
      if (!start && t.command) point.command = t.command;
      if (film) {
        const indices = new Map(b.massPoints.map((p,i)=>[p,i]));
        point.mouth = indices.get(m);
        point.cells = b.massPoints.map(p=>[x+dx(p.pos.x-x),y+dy(p.pos.y-y),p.radius,p.nodeType]);
        point.links = b.springs.filter(s=>!s.detached && indices.has(s.p1) && indices.has(s.p2))
          .map(s=>[indices.get(s.p1),indices.get(s.p2)]);
      }
      t.path.push(point);
    }
    t.command = undefined;
    t.last = point;
    if (t.contact == null && point.live) {
      t.before = point;
      t.closest = Math.min(t.closest,point.gap);
    }
  }
  function open(b,m,g,v) {
    const d = gap(b,m,g);
    if (!(d>0) || !(g.life>0) || g.isEaten || b.massPoints.some(p=>p!==m &&
        p.nodeType===N.EATER && !p.detached && gap(b,p,g)<=0)) return;
    // Slot + pose at the split, never a search by walk key in a diverged
    // continuation. Keys can be shared. Within an arm follow object identity.
    const firstImage = { id:b.id, tick:w.tick, cell:b.massPoints.indexOf(m)+1, key:g.walkKey, age:g.walkAge,
      x:m.pos.x, y:m.pos.y, u:g.pos.x, v:g.pos.y, gap:d, radius:g.radius, angle:Math.atan2(v.y,v.x),
      strength:Math.hypot(v.x,v.y), keep:v.keep, generation:b.generation, cells:b.massPoints.length,
      eyes:b.massPoints.filter(p=>p.nodeType===N.EYE && !p.detached).length,
      neurons:b.massPoints.filter(p=>p.nodeType===N.NEURON && !p.detached).length,
      swimmers:b.massPoints.filter(p=>p.nodeType===N.SWIMMER && !p.detached).length,
      jets:b.massPoints.filter(p=>p.nodeType===N.JET && !p.detached).length,
      feet:b.massPoints.some(p=>p.nodeType===N.FOOT && !p.detached), detritus:g.detritusEnergy!==undefined };
    if (!survey) {
      firstImage.index = w.state.particles.indexOf(g);
      if (firstImage.index<0 || !firstImage.cell) throw Error('Missing opening object');
    }
    const t = { b,m,g, opening:firstImage, age:g.walkAge, reads:0, sameMouth:0, turns:0, spent:spending(b),
      impulse:0, forward:0, blocked:0, closest:d, contact:null, caught:null, paid:0, original:0, link:0, other:0,
      path:[], receipts:[] };
    active.add(t);
    if (!byBody.has(b)) byBody.set(b,new Set());
    byBody.get(b).add(t);
    if (!watching.has(g)) watching.set(g,new Map());
    watching.get(g).set(b,t);
    if (!survey) {
      chosen = t;
      // A water-outlet control, after billing. Feet, elastic motion and
      // muscle contractions remain live. Treat all arms alike for residency.
      b[TRIAL] = mode==='blocked' ? {block(){t.blocked++;}} : {};
    }
    sample(t,true);
    return t;
  }
  function finish(t, reason) {
    const { b, opening, before } = t;
    const summary = { ...opening, end:w.tick, reason, reads:t.reads, sameMouth:t.sameMouth, turns:t.turns,
      closest:t.closest, preContactSteps:before.step,
      own:before.own, drift:before.drift, body:before.body, impulse:before.impulse, forward:before.forward,
      contact:t.contact, caught:t.caught, paid:t.paid, original:t.original, link:t.link, other:t.other,
      spent:spending(b)-t.spent, blocked:t.blocked };
    if (survey) rows.push(summary);
    else t.summary = summary;
    active.delete(t);
    byBody.get(b).delete(t);
    watching.get(t.g).delete(b);
  }
  function touch(b,_,g) {
    const t = watching.get(g)?.get(b);
    if (t) t.contact ??= w.tick;
  }
  function meal(b,m,g,amount,link) {
    const t = watching.get(g)?.get(b);
    if (t) {
      touch(b,m,g);
      if (!survey) t.receipts.push({tick:w.tick,amount,cell:link ? null : b.massPoints.indexOf(m)+1});
      if (link) t.link += amount;
      else {
        t.caught ??= w.tick;
        t.paid += amount;
        if (t.m===m) t.original += amount;
      }
    }
    const open = byBody.get(b);
    if (open) for (const other of open) if (other!==t) other.other += amount;
  }
  if (grid.observeFood) throw Error('Use a private continuation.');
  grid.observeFood = {
    sight(){}, contact:touch, linkContact:touch,
    bite:(b,m,g,a)=>meal(b,m,g,a,false),
    linkBite:(b,m,g,a)=>meal(b,m,g,a,true),
    course(b,m,g,v) {
      courses++;
      if (!survey && (b.id!==id || (chosen && chosen.g!==g) || (at!==undefined && w.tick<at))) return;
      let t = watching.get(g)?.get(b);
      if (!t) {
        if (!survey && (chosen || (at!==undefined && w.tick!==at))) return;
        if (!seen.has(b)) seen.set(b,new WeakSet());
        if (seen.get(b).has(g)) return;
        seen.get(b).add(g);
        if (!(Math.hypot(v.x,v.y)>0)) return;
        t = open(b,m,g,v);
        if (!t) return;
      }
      const length = Math.hypot(v.x,v.y);
      if (!(length>0)) return;
      t.reads++;
      if (m===t.m) t.sameMouth++;
      const angle = Math.atan2(v.y,v.x);
      if (t.angle!==undefined) t.turns += Math.abs(wrapDelta(angle-t.angle,2*Math.PI));
      t.angle = angle;
      if (survey) return;
      // Keep all other courses, sensing, reserves, capture and billing live.
      if (mode==='off') v.off = true;
      if (mode==='reversed') { v.x = -v.x; v.y = -v.y; }
      // Suppress prediction only for this particle. Recompute the easing
      // at its current range, keeping the animal's sideways response.
      if (mode==='present') Object.assign(v, foodVector(motionPhenotype(b.motionGene),
        dx(g.pos.x-m.pos.x), dy(g.pos.y-m.pos.y), m.radius));
      if (mode==='opening' && t.reads>1) {
        v.x = length*Math.cos(t.opening.angle);
        v.y = length*Math.sin(t.opening.angle);
      }
      t.command = { x:v.x, y:v.y, keep:v.keep, off:!!v.off, requestedAngle:angle,
        angle:Math.atan2(v.y,v.x), cell:b.massPoints.indexOf(m)+1 };
    },
  };
  const previous = grid.observeRecoil;
  grid.observeRecoil = (b,p,x,y,...rest)=>{
    previous?.(b,p,x,y,...rest);
    const open = byBody.get(b);
    if (open) for (const t of open) {
      const u = dx(t.g.pos.x-t.m.pos.x), v = dy(t.g.pos.y-t.m.pos.y);
      t.impulse += Math.hypot(x,y);
      t.forward += (x*u+y*v)/(Math.hypot(u,v)||1);
    }
  };
  while (w.tick<first+ticks) {
    w.step();
    if (webgpu) {
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('Lost WebGPU');
    }
    for (const t of active) {
      const { b,m,g } = t;
      if (g.walkKey!==t.opening.key || g.walkAge<t.age) { finish(t,'recycled'); continue; }
      t.age = g.walkAge;
      if (w.living.get(b.id)!==b) { finish(t,'death'); continue; }
      if (m.detached || !b.massPoints.includes(m) || m.nodeType!==N.EATER) { finish(t,'mouth lost'); continue; }
      sample(t);
      if (t.paid || t.link) finish(t,t.paid?'ate':'link');
      else if (!(g.life>0) || g.isEaten) finish(t,'gone');
    }
    if (chosen?.summary || (!chosen && !survey && at!==undefined && w.tick>=at)) break;
  }
  for (const t of active) finish(t,'end');
  if (survey) return { ...out, courses, candidates:rows.sort((a,b)=>a.tick-b.tick || a.id-b.id) };
  if (!chosen) throw Error('No qualifying command. Select --id and --at from a survey of the same world.');
  return { ...out, mode, opening:chosen.opening, path:chosen.path, receipts:chosen.receipts, summary:chosen.summary };
}

// Paths start with the pre-command pose and include the completed command
// tick. No drift after the earliest contact or loss can count as approach.
export function compareCourses(arms) {
  const first = arms[0];
  for (const a of arms) {
    assert.deepEqual(a.opening,first.opening,'The opening command, mouth or grain differs.');
    assert.deepEqual(a.path[0],first.path[0],'The opening pose differs.');
  }
  const steps = Math.min(...arms.map(a=>a.summary.preContactSteps));
  return arms.map(a=>{
    const p = a.path[steps], s = a.summary;
    return { mode:a.mode, steps, own:p.own, drift:p.drift, body:p.body, gap:p.gap, reads:p.reads,
      impulse:p.impulse, forward:p.forward, preContactSpent:p.spent, contact:s.contact, caught:s.caught, original:s.original,
      paid:s.paid, link:s.link, other:s.other, spent:s.spent, end:s.end, reason:s.reason };
  });
}

async function run(options, args) {
  if (args.webgpu) {
    const host = await startChrome(options,{intervene:observeCourse});
    try { return await host.intervene(args); } finally { await host.dispose(); }
  }
  const w = options.resume ? await readWorld(options.resume) : await createBasin({...options,gpu:false});
  try {
    return await observeCourse(w,{...args,base:new URL('../sim-server/public/',import.meta.url).href});
  } finally { await w.dispose(); }
}

const usage = `node scripts/food-course.mjs [--seed 17 --rules 207 | --resume SAVE.ngz] [--ticks 300] [--webgpu]
Use --census alone with a seed or save to count mouths with feet, water motors or both.
The blocked replay disables water thrust only. Feet still push against the ground.
Add --id N [--at TICK] [--film] to replay the first qualifying command or one absolute command tick.
Ticks count from world opening, including the pre-command prefix. Film adds per-tick cells and links.
Survey candidates are ordered by opening tick. A retrospective selection cannot estimate prevalence.`;

async function main() {
  const string = {type:'string'}, boolean = {type:'boolean'};
  const {values:v} = parseArgs({ options:{ seed:string,rules:string,resume:string,id:string,at:string,ticks:string,
    webgpu:boolean,film:boolean,help:boolean,census:boolean } });
  if (v.help) return console.log(usage);
  const seed = Number(v.seed ?? 17), rules = Number(v.rules ?? CURRENT_RULES), ticks = Number(v.ticks ?? 300),
    id = v.id===undefined ? undefined : Number(v.id), at = v.at===undefined ? undefined : Number(v.at);
  if (((v.seed!==undefined || v.rules!==undefined) && v.resume!==undefined) ||
      (v.census && (v.id!==undefined || v.ticks!==undefined)) ||
      !Number.isSafeInteger(rules) || rules<207 || rules>CURRENT_RULES ||
      (id===undefined && (at!==undefined || v.film)) ||
      ![seed,ticks,id??0,at??0].every(x=>Number.isSafeInteger(x) && x>=0) || seed>0xffffffff || !ticks)
    throw Error(usage);
  const options = v.resume ? {resume:v.resume} : {seed,rules,scale:4,habitat:'tidelands',controller:'adaptive'};
  const args = { id, at, ticks, film:!!v.film, webgpu:!!v.webgpu };
  if (id===undefined) return console.log(JSON.stringify(await run(options,{...args,mode:v.census?'census':'survey'})));
  const arms = [];
  for (const mode of modes) {
    const a = await run(options,{...args,mode});
    if (arms.length) assert.deepEqual(a.opening,arms[0].opening,'Cannot match the opening command.');
    arms.push(a);
  }
  console.log(JSON.stringify({ opening:arms[0].opening, comparison:compareCourses(arms), arms }));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) await main();
