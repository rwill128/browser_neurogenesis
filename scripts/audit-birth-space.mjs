// Sample rejected births in a private WebGPU copy. The embryo gets two
// kinds of extra clearance probes. Only the original site tests can admit it.
// node scripts/audit-birth-space.mjs WORLD.ngz [TICKS]
import { startChrome } from './webgpu-world.mjs';

async function audit(w,ticks) {
  const {enableParallelFlow}=await import('./observatory/parallelFlow.mjs');
  const {enableParallelDrift}=await import('./observatory/parallelDrift.mjs');
  const {SoftBody}=await import('./full-sim/js/classes/SoftBody.js');
  if(!await enableParallelFlow(w) || !await enableParallelDrift(w,2)) throw Error('Parallel water unavailable');
  const start=w.tick, births=w.births, groups={}, examples=[];
  // Use only ordinary proposed sites. The existing extra local probes
  // still run, and any embryo they place leaves the rejected group.
  function alternatives(space,child,args,record) {
    const center=child.getAveragePosition(), origin=args[0].getAveragePosition();
    const dx=center.x-origin.x, dy=center.y-origin.y, orbit=Math.hypot(dx,dy);
    const points=child.massPoints, xy=points.map(p=>[p.pos.x,p.pos.y]);
    const rms=Math.sqrt(xy.reduce((v,[x,y])=>v+(x-center.x)**2+(y-center.y)**2,0)/points.length);
    if(!rms || !orbit)return;
    // Compare a rigid turn at the same center with a shift along an arc
    // about the parent. Match RMS displacement, holding the radius fixed.
    const step=Math.min(rms,orbit);
    for(const ratio of [1,-1,1.8]){
      const angle=2*Math.asin(ratio*step/(2*rms)), c=Math.cos(angle), s=Math.sin(angle);
      if(!record.turn)try{
        for(let i=0;i<points.length;i++){
          const x=xy[i][0]-center.x, y=xy[i][1]-center.y;
          points[i].pos.x=center.x+x*c-y*s;
          points[i].pos.y=center.y+x*s+y*c;
        }
        record.turn=space.canPlace(child,...args);
      }finally{
        for(let i=0;i<points.length;i++){
          points[i].pos.x=xy[i][0];
          points[i].pos.y=xy[i][1];
        }
      }
      if(!record.move){
        const arc=2*Math.asin(ratio*step/(2*orbit)), cos=Math.cos(arc)-1, sin=Math.sin(arc);
        record.move=space.canPlace(child,...args,dx*cos-dy*sin,dx*sin+dy*cos);
      }
      if(record.turn && record.move)break;
    }
  }
  const reproduce=SoftBody.prototype.reproduce;
  SoftBody.prototype.reproduce=function(options){
    const space=options.birthSpace, attempts=new Map();
    const birthSpace={...space,canPlace(child,...args){
      if(!attempts.has(child))attempts.set(child,{clear:false,turn:false,move:false});
      const row=attempts.get(child);
      const clear=space.canPlace(child,...args);
      if(clear)row.clear=true;
      else if(args.length===3 && !row.clear && !(row.move && row.turn))
        alternatives(space,child,args,row);
      return clear;
    }};
    const children=reproduce.call(this,{...options,birthSpace});
    for(const [child,row] of attempts){
      const m=child.blueprintPoints.length, n=this.blueprintPoints.length;
      const key=m>n?'larger':m===n?'same':'smaller';
      const g=groups[key]??={tested:0,clear:0,placed:0,blocked:0,turnOnly:0,moveOnly:0,both:0,neither:0};
      g.tested++;
      if(children.includes(child))g.placed++;
      if(row.clear){g.clear++; continue}
      g.blocked++;
      if(row.turn && row.move)g.both++;
      else if(row.turn)g.turnOnly++;
      else if(row.move)g.moveOnly++;
      else g.neither++;
      if(row.turn && !row.move && m>n && examples.length<8)
        examples.push({tick:w.tick,parent:this.id,from:n,to:m});
    }
    return children;
  };
  try{
    for(let i=0;i<ticks;i++){
      w.step();
      await w.fluid.settled();
      if(!w.fluid.solver) throw Error('WebGPU lost');
    }
  } finally { SoftBody.prototype.reproduce=reproduce }
  return {seed:w.seed,start,end:w.tick,n:w.population.length,births:w.births-births,groups,examples};
}
const [resume,duration='300']=process.argv.slice(2);
const ticks=Number(duration);
if(!resume || !Number.isSafeInteger(ticks) || ticks<1)throw Error('Expected WORLD.ngz [TICKS]');
const host=await startChrome({resume},{intervene:audit});
try{console.log(JSON.stringify(await host.intervene(ticks)))}
finally{await host.dispose()}
