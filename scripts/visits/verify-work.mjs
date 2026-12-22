// Compare the detailed replay to each original clasp-evolution log block.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

export function verifyWork(r,log){
  assert(r.verified===true&&r.expected&&r.endpoint===r.expected);
  const records=log.filter(q=>q.tick>=r.from&&q.tick<=r.to);
  assert.equal(records[0]?.tick,r.from);
  assert.equal(records.at(-1)?.tick,r.to);
  assert.equal(r.admitted,records.at(-1).births-records[0].births);
  for(const q of records){
    assert.equal(q.mode,'normal');
    assert.equal(q.rules,r.rules);assert.equal(q.seed,r.seed);assert.equal(q.scale,r.scale);
  }
  const ordered=a=>a.sort((u,v)=>u.id-v.id);
  let from=r.from,returns=0,builds=0;
  for(const q of records.slice(1)){
    assert(q.tick>from);
    const inBlock=t=>t>from&&t<=q.tick;
    const expected=q.returns.map(({id,path,count,first,last,builds})=>({id,path,count,first,last,builds}));
    const actual=[];
    for(const b of r.rows){
      const calls=b.returns.filter(inBlock);
      const paid=b.builds.filter(x=>inBlock(x.tick)).map(({tick,site,cost})=>({tick,site,cost}));
      if(!calls.length&&!paid.length)continue;
      actual.push({id:b.id,path:b.program.cycle,count:calls.length,first:calls[0]??null,
        last:calls.at(-1)??null,builds:paid});
      returns+=calls.length;builds+=paid.length;
    }
    assert.deepEqual(ordered(actual),ordered(expected));
    from=q.tick;
  }
  assert.equal(returns,r.summary.returns);assert.equal(builds,r.summary.purchases);
  return {seed:r.seed,from:r.from,to:r.to,admitted:r.admitted,blocks:records.length-1,returns,builds};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [file,log,...rest]=process.argv.slice(2);
  if(!log||rest.length)throw Error('RESULT.json PILOT.log');
  const r=JSON.parse(readFileSync(file,'utf8')),records=[];
  for(const line of readFileSync(log,'utf8').split('\n')){
    if(!line.trim())continue;
    records.push(JSON.parse(line));
    if(records.at(-1).tick===r.to)break;
  }
  console.log(verifyWork(r,records));
}
