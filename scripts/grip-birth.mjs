// Read only the tick before a direct birth. Each arm owns a fresh browser
// simulation, never a connection to an active runner or a writable save.
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gripBirth, birthReport } from '../node-harness/gripBirth.mjs';
import { replayWorld } from './grip-exposure.mjs';

const [input,a,b,dir,...rest]=process.argv.slice(2);
const id=s=>/^\d+$/.test(s) && Number.isSafeInteger(Number(s));
const parent=Number(a),partner=Number(b);
if(!input || !id(a) || !id(b) || parent===partner || !dir || rest.length || !(await stat(input)).isFile())
  throw Error('Expected INPUT_BEFORE.ngz PARENT PARTNER FRESH_DIR');
await mkdir(dir);
const save=(name,data)=>writeFile(join(dir,name+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
const results={};
for(const name of ['actual','repeat','late','half','lateGrant','lateOverhead','skip']){
  const mode=name==='repeat'?'actual':name;
  results[name]=await replayWorld(input,gripBirth,{parent,partner,mode});
  await save(name,results[name]);
}
const summary=birthReport(results);
await save('summary',summary);
console.log('Exact repeat. Positive flow leaves the parent. Sites use one-based cell numbers.');
console.log(summary);
