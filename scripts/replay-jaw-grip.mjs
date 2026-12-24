#!/usr/bin/env node
// Save the undisturbed world immediately before the selected contact.
// Run one private WebGPU world per intervention from exactly that pose.
import {existsSync,createWriteStream} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {pipeline} from 'node:stream/promises';
import {startChrome} from './webgpu-world.mjs';
const [dir,...args]=process.argv.slice(2);
const [seed,first,stop,a,b,from=0]=args.map(Number);
if(!dir||![seed,first,stop,a,b,from].every(Number.isSafeInteger)||first<=from||stop<first||a===b)
  throw Error('Usage: node scripts/replay-jaw-grip.mjs SURVEY_DIR SEED FIRST_TICK LAST_TICK HOLDER PARTNER [SAVED_TICK]');
const settings={seed,rules:200,scale:4,habitat:'tidelands',controller:'adaptive'};
const pairOnly=process.env.JAW_PAIR==='1';
const out=dir+'/pair-'+a+'-'+b+'-'+first;
await mkdir(out,{recursive:true});
const resume=dir+'/'+(first-1)+'.ngz';
if(!existsSync(resume)){
  const warm=await startChrome({...settings,resume:from?dir+'/'+from+'.ngz':undefined},{
    async intervene(w,first){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
      while(w.tick<first-1){
        w.step();await w.fluid.settled();
        if(!w.fluid.solver)throw Error('Lost GPU');
      }
    }
  });
  try{
    if(warm.seed!==seed||warm.tick!==from||warm.rules!==200)throw Error('Wrong starting world');
    await warm.intervene(first);
    await pipeline(warm.stream(true),createWriteStream(resume,{flags:'wx'}));
  }finally{await warm.dispose()}
}

const modes=pairOnly ? ['normal','fixed','standardReach','noTouchTurn'] :
  ['normal','release','passive','noReflex','fixed','standardReach'];
// To isolate a known mutation, restore only that gain on the specified
// living animal. Requires an independently observed ancestral value.
const ancestral=Number(process.env.JAW_ANCESTRAL_TURN);
if(process.env.JAW_ANCESTRAL_TURN!==undefined){
  if(!pairOnly||!Number.isFinite(ancestral)||Math.abs(ancestral)>1.2)
    throw Error('An ancestral turn requires JAW_PAIR=1 and a gain in [-1.2,1.2]');
  modes.push('ancestral');
}
for(const mode of modes){
  const host=await startChrome({resume},{
    async intervene(w,{a,b,mode,first,stop,pairOnly,ancestral}){
      const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
      const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
      const {projectFang}=await import('./full-sim/js/engine/fangPass.mjs');
      const {kinReason}=await import('./full-sim/js/engine/kinRecognition.mjs');
      const {wrapDelta}=await import('./full-sim/js/engine/topology.mjs');
      const {default:config}=await import('./full-sim/js/config.js');
      if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2))throw Error('Workers unavailable');
      const A=w.living.get(a),B=w.living.get(b),grid=w.state.spatialGrid;
      if(!A||!B||grid.observeExchange)throw Error('Need an unobserved pair');
      const receipts=[],frames=[];
      let tick=first;
      grid.observeExchange=(u,v,paid,p,q)=>{
        if((u===A&&v===B)||(u===B&&v===A))
          receipts.push({tick,id:u.id,paid,fang:p.policyOrigin,target:q.policyOrigin});
      };
      async function step(){
        tick=w.tick+1;
        w.step();await w.fluid.settled();
        if(!w.fluid.solver||w.tick!==tick)throw Error('Lost GPU or tick');
      }
      const together=()=>w.state.claspPass.links.filter(l=>l.a===A&&l.b===B);
      // Every treatment includes the first collision, payment and grip.
      await step();
      const links=together().filter(l=>l.row.age===1);
      if(!pairOnly&&links.length!==1)throw Error('Expected one new focal grip on tick '+first+', found '+links.length);
      const {p:hand,q:held,row}=pairOnly?{}:links[0], {x,y}=(hand??A.massPoints[0]).pos;
      const muscles=A.muscles?.filter(m=>m.p1===hand||m.p2===hand)??[];
      const xy=p=>[wrapDelta(p.pos.x-x,w.width),wrapDelta(p.pos.y-y,w.height)];
      const describe=u=>({id:u.id,generation:u.generation,parent:u.parentBodyId,pollen:u.pollenParentId,
        plan:u.blueprintPoints.map(p=>[p.policyLocus,p.nodeType,p.fangReach,p.fangSwing,p.touchTurn,p.touchGain,p.spareKin])});
      const info={a:describe(A),b:describe(B),kin:kinReason(A,B),hand:hand?.policyOrigin,held:held?.policyOrigin,
        switchable:hand?.canBeGrabber,gain:hand?.touchGain,muscles:muscles.length};
      const pose=u=>{
        const cells=u.massPoints.map(p=>{
          const tooth=p.nodeType===0&&projectFang(u,p,config);
          return {k:p.policyOrigin,xy:xy(p),r:p.radius,type:p.nodeType,
            ...(tooth?.tip&&{tip:[tooth.ux*tooth.length,tooth.uy*tooth.length,tooth.tip],
              thorn:p.thorn,turn:p.fangBend,reach:p.fangReach})};
        });
        const edges=u.springs.map(s=>[u.massPoints.indexOf(s.p1),u.massPoints.indexOf(s.p2),muscles.includes(s)]);
        return {cells,edges,energy:u.creatureEnergy};
      };
      function record(){
        const grip=together().some(l=>pairOnly||l.row===row);
        const length=muscles.map(m=>[m.p1.pos.sub(m.p2.pos).mag(),m.muscleTension]);
        frames.push({tick,grip,length,a:pose(A),b:pose(B)});
      }
      record();
      // Alter only this holder's living tissues or its pairwise bond.
      // Preserve the genotype and the state of all other living animals.
      if(mode==='release')grid.omitClasp=(u,v)=>(u===A&&v===B)||(u===B&&v===A);
      if(mode==='passive')for(const s of muscles)s.contractility=0;
      if(mode==='noReflex')hand.touchGain=0;
      for(const p of A.massPoints)if(p.nodeType===0&&!p.thorn){
        if(mode==='ancestral')p.touchTurn=ancestral;
        if(mode==='noTouchTurn')p.touchTurn=0;
        if(mode==='fixed')p.fangBend=p.fangSwing=p.touchTurn=0;
        if(mode==='standardReach')p.fangReach=1;
      }
      while(w.tick<stop && w.living.has(a)&&w.living.has(b)){
        const n=receipts.length;
        await step();
        if((w.tick-first)%5===0||w.tick===stop||receipts.length>n)record();
      }
      return {info,receipts,frames,end:w.tick};
    }
  });
  try{
    if(host.tick!==first-1||host.rules!==200||host.seed!==seed)throw Error('Wrong saved pose');
    const data=await host.intervene({a,b,mode,first,stop,pairOnly,ancestral});
    await writeFile(out+'/'+mode+'.json',JSON.stringify({...settings,mode,...(mode==='ancestral'&&{ancestral}),...data}));
    const sum=id=>data.receipts.reduce((n,r)=>n+(r.id===id?r.paid:0),0);
    console.log({seed,a,b,mode,end:data.end,kin:data.info.kin,first:data.receipts.find(r=>r.id===a)?.tick,
      paid:sum(a),lost:sum(b),muscles:data.info.muscles});
  }finally{await host.dispose()}
}
