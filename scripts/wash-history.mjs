// Summarize complete 600-tick blocks while the separate simulation runs.
// An optional exclusion is a sensitivity check. It removes every pair
// containing a descendant of the named animal from both sides of the match.
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { completeWashBlocks, washExposure, washStats, matchWashes } from '../node-harness/washExposure.mjs';
import { washCoParents } from '../node-harness/washCoParents.mjs';

const {positionals,values}=parseArgs({allowPositionals:true,options:{
  through:{type:'string'},exclude:{type:'string'},pairs:{type:'boolean'},families:{type:'boolean'},
}});
const limit=Number(values.through), id=Number(values.exclude);
if(positionals.length!==1 || values.through!=null && (!Number.isSafeInteger(limit)||limit<=0||limit%600) ||
    values.exclude!=null && (!Number.isSafeInteger(id)||id<0))
  throw Error('Expected HISTORY.log [--through TICK] [--exclude ID] [--pairs] [--families]');
const blocks=completeWashBlocks(await readFile(positionals[0],'utf8'));
const h=washExposure(values.through==null?blocks:blocks.filter(b=>b.tick<=limit));
if(values.through!=null && h.tick!==limit)throw Error('Requested observation is incomplete');
const result=washStats(h);
if(values.exclude!=null){
  if(!h.roster[id])throw Error('Excluded animal has not arrived');
  const skip=new Set([id]);
  for (const b of h.roster) if(b.parents.some(p=>skip.has(p)))skip.add(b.id);
  const remaining=h.pairs.filter(p=>!skip.has(p.a)&&!skip.has(p.b));
  const summarize=opts=>{
    const {matches,...output}=matchWashes(remaining,opts);
    return output;
  };
  result.exclusion={id,omitted:skip.size,pairs:remaining.length,matched:summarize({}),
    surfaceMatched:summarize({surface:true})};
}
if(values.pairs)result.contacts=h.pairs;
if(values.families)result.families=washCoParents(h);
console.log(JSON.stringify(result,null,2));
