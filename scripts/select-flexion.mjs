// Artificial selection on displacement alone. No fitness function or
// changes to anatomy in the running world. Compare unselected siblings.
import {writeFile} from 'node:fs/promises';
import {createBasin} from '../sim-server/public/observatory/world.mjs';
import {encodeBody,decodeBody} from '../sim-server/public/observatory/specimens.mjs';
import {developFlexors} from '../sim-server/public/full-sim/js/engine/flexion.mjs';
import {mulberry32} from '../sim-server/public/full-sim/js/engine/random.mjs';
import config from '../sim-server/public/full-sim/js/config.js';
import {assay} from './flexion-assay.mjs';

const out=process.argv[2];
if (!out)throw Error('Supply a JSON result path');
const opts={rules:187,seed:1321,habitat:'tidelands',scale:4,gpu:false,controller:'adaptive'};
const world=await createBasin(opts);
try {
  const id=125,original=world.living.get(id),bytes=encodeBody(original);
  if(original.numSwimmerNodes||original.numJetNodes||original.bends.some(j=>j.flexor?.gene.strength))
    throw Error('Expected a motionless founder without other propulsors');
  const specimen=()=>decodeBody(bytes,world.state,world.rules);
  const genes=b=>b.blueprintPoints.map(p=>p.flexGene);
  function trial(genome,draw,settings) {
    const b=specimen();
    for(const [i,p] of b.blueprintPoints.entries())Object.assign(p.flexGene,genome[i]);
    if (draw) {
      const prior=genes(b);
      developFlexors(b,config,true,draw);
      for (const j of b.bends) if(j.flexor)
        j.flexor.gene=b.blueprintPoints[prior.indexOf(j.flexor.gene)].flexGene;
    }
    const next=structuredClone(genes(b));
    return {genes:next,score:assay(b,settings)};
  }
  const start=genes(original).map(()=>({strength:0,pace:.5,coupling:0,offset:.5,feedback:.5}));
  const outData={opts,id,start,rate:config.GLOBAL_MUTATION_RATE_MODIFIER,rounds:36,siblings:12,runs:[]};
  for(const seed of [71,72,73,74]) {
    const draw=mulberry32(seed),controlDraw=mulberry32(seed);
    let best=trial(start), neutral=best;
    const history=[];
    for(let gen=1;gen<=outData.rounds;gen++){
      const parent=best.genes;
      for(let k=0;k<outData.siblings;k++){
        const contender=trial(parent,draw);
        if(!contender.score.clamps && contender.score.lengths>best.score.lengths)best=contender;
      }
      neutral=trial(neutral.genes,controlDraw);
      history.push({gen,selected:best.score.lengths,unselected:neutral.score.lengths});
    }
    const checks={};
    for (const control of ['live','sync','reverse','off','isotropic','uncoupled']) {
      checks[control]=trial(best.genes,null,{control,warmup:240,ticks:1440}).score;
    }
    console.log(seed,history.at(-1),Object.values(checks).map(a=>[a.control,+a.forward.toFixed(3),+a.lengths.toFixed(3)]));
    outData.runs.push({seed,history,best,neutral,checks});
    await writeFile(out,JSON.stringify(outData,null,2)+'\n');
  }
}finally{world.dispose()}
