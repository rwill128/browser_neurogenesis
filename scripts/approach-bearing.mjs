// One observation per animal. Choose by sight at the opening, before seeing
// any future approach or contact. Every fork runs the entire saved world.
import {startChrome} from './webgpu-world.mjs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

async function observe(saved,{mode,id,target,ticks}) {
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const {TRIAL,maskTissueImage}=await import('./full-sim/js/classes/trialControl.mjs');
  const {strength,eyeRow}=await import('./full-sim/js/classes/eyeResponses.mjs');
  const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  let w=saved;
  if (saved.opening!==undefined) {
    const {loadStream}=await import('./observatory/checkpoints.mjs');
    w=await loadStream((await fetch('resume')).body,undefined,{gpu:true});
    if (!w.fluid.solver || w.tick!==saved.opening || w.seed!==saved.seed || w.rules!==saved.rules)
      throw Error('Different opening');
  } else saved.opening=w.tick;
  try {
    if (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Workers unavailable');
    const grid=w.state.spatialGrid, images=new WeakMap(), scan=mode==='scan';
    const fang=p=>!p.detached && p.nodeType===N.PREDATOR && !p.thorn;
    const motor=p=>!p.detached && (p.nodeType===N.JET || p.nodeType===N.SWIMMER);
    const dx=(a,b)=>wrapDelta(b.x-a.x,w.width), dy=(a,b)=>wrapDelta(b.y-a.y,w.height);
    const gap=(b,v)=>{
      let all=Infinity,f=Infinity;
      for(const p of b.massPoints) if(!p.detached) for(const q of v.massPoints) if(!q.detached) {
        const d=Math.hypot(dx(p.pos,q.pos),dy(p.pos,q.pos))-p.radius-q.radius;
        all=Math.min(all,d);
        if(fang(p))f=Math.min(f,d);
      }
      return {all,fang:f};
    };
    const owners=new WeakMap(), eligible=new Set(), found=new Map();
    for(const b of w.population) {
      for(const p of b.massPoints)owners.set(p,b);
      if (b.massPoints.some(fang)&&b.massPoints.some(motor))eligible.add(b);
    }
    const a=w.living.get(id), v=w.living.get(target),path=[];
    let seen=0, changed=0, hit, firstMeal, paid=0,other=0,spent=0, blocked=0;
    // Start each treatment only on the first actual image. All arms
    // then opt the same individual out of worker residency.
    const treatment={bearingScale(p) {
      if(images.get(p)!==v) return 1;
      changed++;
      return mode==='silent'?0:mode==='reverse'?-1:1;
    }};
    if(mode==='blocked') treatment.block=()=>{blocked++};
    grid.observeFood={sight(){},bite(){},tissue(b,p,q){
      if(!eligible.has(b)||(!scan&&b!==a))return;
      const owner=owners.get(q) ?? w.population.find(r=>r.massPoints.includes(q));
      images.set(p,owner);
      if(!owner || !(strength(p)>0)) return;
      if (!scan && b===a && owner===v) {
        seen++;
        a[TRIAL] ??= treatment;
      }
      if ((!v || owner===v) && !found.has(b)) {
        const {radial,lateral}=eyeRow(b.eyeResponses,p);
        found.set(b,{id:b.id,gen:b.generation,target:owner.id,tick:w.tick,eye:b.massPoints.indexOf(p)+1,
          signal:strength(p),radial,lateral,gap:gap(b,owner)});
      }
      // A separate diagnostic masks the winning tissue image for all
      // pathways. It cannot reveal a different animal hidden behind it.
      if (mode==='mask' && owner===v) maskTissueImage(p);
    }};
    if (scan) {
      for(let i=0;i<3;i++) {
        w.step();await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost WebGPU');
      }
      return {seed:w.seed,opening:saved.opening,rules:w.rules,eligible:eligible.size,images:[...found.values()]};
    }
    if (!eligible.has(a)||!v||v===a) throw Error('Invalid pair at opening');
    const matches=(b,c)=>(a===b&&v===c)||(v===b&&a===c);
    const touch=(b,c)=>{if(matches(b,c)) hit??=w.tick};
    const reefs=w.fluid.reefs, record=reefs.recordPair;
    reefs.recordPair=(b,c)=>{record?.(b,c);touch(b,c)};
    for(const name of ['observeLoad','observeThorn','observeFilterCut','observeStrike','observeInterception']) {
      const prior=grid[name];
      grid[name]=(...args)=>{prior?.(...args);touch(args[0],name==='observeInterception'?args[2]:args[1])};
    }
    grid.observeLinkStrike=(b,p,c)=>touch(b,c);
    const exchange=grid.observeExchange;
    grid.observeExchange=(b,c,amount,...rest)=>{
      exchange?.(b,c,amount,...rest);
      touch(b,c);
      if (b!==a)return;
      if(c===v){firstMeal??=w.tick;paid+=amount}
      else other+=amount;
    };
    let thrust=0,along=0,fields=0;
    const recoil=grid.observeRecoil;
    grid.observeRecoil=(b,p,x,y,...rest)=>{
      recoil?.(b,p,x,y,...rest);
      if (b!==a)return;
      thrust+=Math.hypot(x,y);
      const pos=a.getAveragePosition(),goal=v.getAveragePosition();
      const u=dx(pos,goal),t=dy(pos,goal);
      along+=(x*u+y*t)/(Math.hypot(u,t)||1);
    };
    grid.observeFieldForce=(b,p,c)=>{if(matches(b,c))fields++};
    const cost=()=>a.energyCostFromSwimmerNodes+a.energyCostFromJetNodes;
    const before=cost();
    const opening={a:a.getAveragePosition(),v:v.getAveragePosition()};
    const sample=()=>{
      const p=a.getAveragePosition(),q=v.getAveragePosition();
      const d=gap(a,v);
      if(!Number.isFinite(d.fang)) return false;
      path.push({tick:w.tick,x:dx(opening.a,p),y:dy(opening.a,p),
        u:dx(opening.a,opening.v)+dx(opening.v,q),v:dy(opening.a,opening.v)+dy(opening.v,q),
        gap:d.all,fang:d.fang,seen,changed,thrust,along,fields});
      return true;
    };
    sample();
    for(let i=0;i<ticks;i++){
      w.step();await w.fluid.settled();
      if(!w.fluid.solver)throw Error('Lost WebGPU');
      spent=cost()-before;
      if(!w.living.has(a.id)||!w.living.has(v.id)||!sample())break;
    }
    return {mode,opening,first:found.get(a),hit,firstMeal,paid,other,spent,blocked,path};
  }finally{w.dispose()}
}

// Pick the strongest toward and away connections to a body at least
// three units clear. Selection sees no future trajectories or meals.
export function selectImages(images) {
  const score=i=>i.radial*i.signal/(.2+i.signal);
  const candidates=images.filter(i=>i.gap.all>=3 && i.signal>0 && i.radial);
  return [1,-1].map(sign=>candidates.filter(i=>sign*score(i)>0)
    .sort((a,b)=>sign*(score(b)-score(a)) || a.id-b.id)[0]).filter(Boolean);
}

// Stop at the last common tick before any contact in any copy.
// Credit the observer only for its contribution to closing distance. Average
// the two orders of moving the observer and target at each tick, so the
// sum equals the measured loss of separation even during a sharp turn.
export function compareApproach(arms) {
  const end=Math.min(...arms.map(a=>Math.min(a.path.at(-1).tick,(a.hit??Infinity)-1)));
  const dist=(p,q)=>Math.hypot(p.x-q.u,p.y-q.v);
  return arms.map(a=>{
    const start=a.path[0];
    const stop=a.path[end-start.tick];
    if(!stop)throw Error('Missing common window');
    let own=0,closest=start.fang;
    for(let i=1;i<=end-start.tick;i++){
      const p=a.path[i-1],q=a.path[i];
      own+=(dist(p,p)-dist(q,p)+dist(p,q)-dist(q,q))/2;
      closest=Math.min(closest,q.fang);
    }
    return {mode:a.mode,steps:end-start.tick,own,peer:dist(start,start)-dist(stop,stop)-own,
      seen:stop.seen,reads:stop.changed,fields:stop.fields,along:stop.along,thrust:stop.thrust,
      gap:stop.fang,closest,hit:a.hit,paid:a.paid};
  });
}

async function main(){
  const [file,command,...args]=process.argv.slice(2);
  if(!file || !command)throw Error('Usage: node scripts/approach-bearing.mjs SAVE.ngz scan|TICKS [--mask] [--target ID] [ID ...]');
  const modes=['normal','silent','reverse','blocked'];
  if(args[0]==='--mask'){modes.push('mask');args.shift()}
  // Retrospective probes can name a specific image, including a
  // second eye on the very same scan. Keep these out of the cohort.
  let target;
  if(args[0]==='--target'){
    args.shift();
    target=Number(args.shift());
    assert(Number.isSafeInteger(target) && target>=0,'Invalid target');
  }
  const host=await startChrome({resume:file},{intervene:observe});
  try{
    assert.equal(host.rules,204);
    const scan=await host.intervene({mode:'scan',target});
    if(target!==undefined)assert(scan.images.every(i=>i.target===target),'Missing target at opening');
    if(command==='scan')return console.log(JSON.stringify(scan));
    const ticks=Number(command);
    assert(Number.isSafeInteger(ticks)&&ticks>3);
    const ids=args.map(Number);
    const chosen=ids.length?ids.map(i=>scan.images.find(r=>r.id===i)):selectImages(scan.images);
    for(const image of chosen){
      assert(image,'Missing selected image');
      const arms=[];
      for(const mode of modes){
        const run=await host.intervene({mode,id:image.id,target:image.target,ticks});
        assert.deepEqual(run.first,image,'Different first image');
        if(arms.length)assert.deepEqual(run.opening,arms[0].opening,'Different opening');
        arms.push(run);
      }
      const result=compareApproach(arms);
      console.log(JSON.stringify({seed:host.seed,opening:host.tick,ticks,image,result,arms}));
    }
  }finally{await host.dispose()}
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) await main();
