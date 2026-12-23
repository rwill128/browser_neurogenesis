// Study a WebGPU checkpoint in a disposable page. The treatment enables
// the new regulatory mutation on existing genomes. No migration or save.
// Run each arm separately to avoid competing for GPU time.
import {startChrome} from './webgpu-world.mjs';

async function survey(w,{until,treatment}) {
  if (!w.spineStudy) {
    const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
    const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
    const {default:config}=await import('./full-sim/js/config.js');
    const {SoftBody}=await import('./full-sim/js/classes/SoftBody.js');
    const {NodeType}=await import('./full-sim/js/classes/constants.js');
    const {validFlexion,activeFlexion}=await import('./full-sim/js/engine/flexion.mjs');
    const {validPattern}=await import('./full-sim/js/engine/organPattern.mjs');
    const {depthOf,hasIntactSpine:intact,SPINE_RECRUITMENT_RULES}=await import('./full-sim/js/engine/segmentPlan.mjs');
    if(w.rules<187 || w.rules>188) throw Error('Expected an R187 or R188 world');
    if(!await enableParallelFlow(w)||!await enableParallelDrift(w,2)) throw Error('Parallel helpers unavailable');
    // R188 only changes the initial founder draw. Change the configuration
    // used by reproduction, keeping the saved climate, population and clock.
    if(treatment) config.EVOLUTION_RULES=SPINE_RECRUITMENT_RULES;
    const rules=config.EVOLUTION_RULES;
    const centers=b=>b.blueprintPoints.filter(p=>p.segmentSite&&!depthOf(p)).length;
    const records=[], parents=new Set(), pending=[];
    const original=SoftBody.prototype.reproduce;
    SoftBody.prototype.reproduce=function(options) {
      const children=original.call(this,options);
      for (const child of children) {
        if(!validPattern(child.blueprintPoints,rules) || !validFlexion(child,rules))
          throw Error('Invalid direct offspring at '+w.tick);
        if(!intact(child)) continue;
        const before=centers(this);
        const recruited=before>0 && before<3;
        if (recruited || parents.has(this.id)) {
          // The world assigns permanent IDs after all parents have acted.
          pending.push({child,from:this.id,recruited});
        }
      }
      return children;
    };
    function census(){
      const ps=w.population;
      const small=ps.filter(b=>b.blueprintPoints.length===3);
      return {n:ps.length,three:small.length,green:small.filter(b=>b.blueprintPoints.filter(
        p=>p.nodeType===NodeType.PHOTOSYNTHETIC).length>=2).length,axes:ps.filter(intact).length,
        flexors:ps.filter(b=>b.bends?.some(j=>j.flexor)).length};
    }
    function observe() {
      for(const {child,from,recruited} of pending) {
        if(child.id<0 || parents.has(child.id)) throw Error('Invalid permanent ID');
        parents.add(child.id);
        records.push({id:child.id,tick:w.tick,from,recruited,cells:child.blueprintPoints.length,
          flexors:child.bends?.filter(j=>j.flexor).length??0,active:false});
      }
      pending.length=0;
      for(const row of records) if(!row.active && w.living.has(row.id))
        row.active=activeFlexion(w.living.get(row.id));
    }
    w.spineStudy={start:w.tick,births:w.births,physics:w.state.instabilityTelemetry.totalPhysicsRemoved,
      initial:census(),records,census,rules,config,observe};
  }
  const {start,births,physics,initial,records,census,rules,config}=w.spineStudy;
  while(w.tick<until) {
    w.step();
    await w.fluid.settled();
    if(!w.fluid.solver || config.EVOLUTION_RULES!==rules) throw Error('World configuration lost');
    w.spineStudy.observe();
  }
  return {seed:w.seed,savedRules:w.rules,rules,start,end:w.tick,initial,now:census(),births:w.births-births,
    physics:w.state.instabilityTelemetry.totalPhysicsRemoved-physics,
    recruited:records.filter(b=>b.recruited).length,active:records.filter(b=>b.recruited&&b.active).length,
    subsequent:records.filter(b=>!b.recruited).length,alive:records.filter(b=>w.living.has(b.id)).length,
    records:records.map(b=>({...b,alive:w.living.has(b.id)}))};
}

const [resume,arm,ticks='2700']=process.argv.slice(2);
if(!resume || !['control','recruit'].includes(arm) || !Number.isSafeInteger(+ticks) || +ticks<=0)
  throw Error('Expected WORLD.ngz control|recruit [ticks]');
const host=await startChrome({resume},{intervene:survey});
try {
  const end=host.tick+Number(ticks);
  for(let t=host.tick;t<end;t+=200) {
    const report=await host.intervene({until:Math.min(t+200,end),treatment:arm==='recruit'});
    console.log(JSON.stringify(report));
  }
} finally {await host.dispose()}
