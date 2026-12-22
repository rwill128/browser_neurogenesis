// node scripts/return-sites.mjs [--limit=10] WORLD/tick-*.ngz
import {readReturnSample,returnCensus} from '../node-harness/returnSites.mjs';

const samples=[];
let limit=10;
for(const arg of process.argv.slice(2)){
  if(/^--limit=\d+$/.test(arg))limit=Number(arg.slice(8));
  else if(arg.endsWith('.ngz'))samples.push(await readReturnSample(arg));
  else throw Error('Expected [--limit=N] and R165 or R166 checkpoints from one continuous world');
}
if(!samples.length)throw Error('Supply at least one R165 or R166 checkpoint');
console.log(JSON.stringify(returnCensus(samples,{limit}),null,2));
