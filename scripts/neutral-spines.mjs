// Take the same sample of reduced chains down two lines of descent. Give
// every structurally viable child one turn as a parent. This measures what
// mutation can build, with no selection, space competition or food supply.
import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {censusStream} from '../node-harness/ecosystemCensus.mjs';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import {SoftBody} from '../sim-server/public/full-sim/js/classes/SoftBody.js';
import {withRandomSource} from '../sim-server/public/full-sim/js/engine/randomScope.mjs';
import {mulberry32} from '../sim-server/public/full-sim/js/engine/random.mjs';
import {validPattern} from '../sim-server/public/full-sim/js/engine/organPattern.mjs';
import {validFlexion} from '../sim-server/public/full-sim/js/engine/flexion.mjs';
import {depthOf,hasIntactSpine,SPINE_RECRUITMENT_RULES} from '../sim-server/public/full-sim/js/engine/segmentPlan.mjs';
import {pointColor,tissueName} from '../sim-server/public/observatory/tissues.mjs';

const [file, generations='24', limit='256']=process.argv.slice(2);
if(!file || ![generations,limit].every(n=>Number.isSafeInteger(+n)&&+n>0))
  throw Error('Expected WORLD.ngz [generations] [sample size]');
const sample=[], draw=mulberry32(470);
let eligible=0;
const save=await censusStream(createReadStream(file),b=>{
  if (b.blueprintPoints.length!==3 || b.blueprintSprings.length!==2) return;
  const centers=b.blueprintPoints.filter(p=>p.segmentSite&&!depthOf(p)).length;
  if (centers!==1 && centers!==2) return;
  eligible++;
  const slot=sample.length<limit ? sample.length : Math.floor(draw()*eligible);
  if(slot<limit) sample[slot]=b;
});
assert.ok(save.rules>=187 && save.rules<=188 && sample.length,'Expected reduced chains in an R187 or R188 save');

function hasPair({blueprintPoints:points,blueprintSprings:links}) {
  const linked=(i,j)=>links.some(({p1Index:a,p2Index:b})=>a===i && b===j || a===j && b===i);
  return points.some((p,i)=>{
    if(!p.segmentSite || depthOf(p)) return false;
    return [1,-1].every(hand=>linked(i,points.findIndex(q=>q.segmentSite===hand*(p.segmentSite+1))));
  });
}

function mesh(b,g) {
  return {g,points:b.blueprintPoints.map(p=>({
    x:p.relX,y:p.relY,r:p.radius,site:p.segmentSite,name:tissueName(p),color:pointColor(p),
  })),links:b.blueprintSprings.map(s=>[s.p1Index,s.p2Index])};
}

async function transmit(rules) {
  const w=await createBasin({seed:save.seed,controller:save.controller,habitat:save.habitat,scale:4,gpu:false,rules});
  try {
    config.GLOBAL_MUTATION_RATE_MODIFIER=save.controls.mutation/100;
    const cohort=sample.slice(), ever=new Set(), longer=new Set(), paired=new Set();
    const history=[], examples=[], first=[];
    for(let g=1;g<=generations;g++) {
      let intact=0, rejected=0;
      for (let i=0;i<sample.length;i++) {
        const parent=cohort[i], id=1_000_000_000+g*sample.length+i;
        if (!parent) continue;
        const child=withRandomSource(mulberry32(id),()=>new SoftBody(id,300,220,parent));
        if(!child._evaluateBlueprintViability().ok) {
          cohort[i]=null;
          rejected++;
          continue;
        }
        const points=child.blueprintPoints;
        assert.ok(validPattern(points,rules) && validFlexion(child,rules));
        cohort[i]=child;
        if(!hasIntactSpine(child)) continue;
        first[i]??=mesh(child,g);
        intact++;
        ever.add(i);
        if(points.filter(p=>p.segmentSite&&!depthOf(p)).length>=4) longer.add(i);
        if(!paired.has(i) && hasPair(child)) {
          paired.add(i);
          examples.push({id:sample[i].id,initial:mesh(sample[i],0),spine:first[i],pair:mesh(child,g)});
        }
      }
      history.push({g,intact,rejected,ever:ever.size,longer:longer.size,paired:paired.size});
    }
    return {rules,history,examples};
  } finally {w.dispose()}
}
const control=await transmit(save.rules);
const treatment=await transmit(SPINE_RECRUITMENT_RULES);
console.log(JSON.stringify({seed:save.seed,tick:save.tick,eligible,sample:sample.length,control,treatment},null,2));
