// node scripts/site-census.mjs [--examples] [--check-pollen] FILE.ngz ...
// Supply snapshots from a single continuous world. No solver is started.
import {readFile} from 'node:fs/promises';
import {readSample} from '../node-harness/siteSamples.mjs';
import {siteCensus} from '../node-harness/siteCensus.mjs';
const args=process.argv.slice(2),samples=[];
for(const file of args)if(file!=='--examples'&&file!=='--check-pollen')
  samples.push(file.endsWith('.json')?JSON.parse(await readFile(file,'utf8')):await readSample(file));
console.log(JSON.stringify(siteCensus(samples,{includeExamples:args.includes('--examples'),
  checkPollen:args.includes('--check-pollen')}),null,2));
