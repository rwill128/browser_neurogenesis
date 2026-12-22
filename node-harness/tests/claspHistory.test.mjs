import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { observe, runClasp } from '../../scripts/clasp-evolution.mjs';
import { parseArgs, continueHistory } from '../../scripts/continue-clasp-history.mjs';
import { checkBoundary, checkTransfers, digest, readHistory, validateHistory } from '../claspHistory.mjs';

const stamp={tick:600,rules:168,seed:3,scale:12};
const grip={a:1,i:0,b:0,j:0,age:23,flow:0,forward:1,backward:0,scrubA:0,scrubB:0,cleanA:0,cleanB:0};
const base={...stamp,mode:'normal',n:2,births:0,deaths:0,generation:0,frames:[],maxError:0,
  roster:[0,1].map(id=>({id,born:0,parent:null,donor:null,release:null,fertilized:null,generation:0,anatomy:3})),
  live:[grip],events:{siteTicks:23,flowTicks:1,energy:1,cleanTicks:0,clean:0},mounts:{attempts:[]},
  pairs:[{a:0,b:1,first:578,last:600,ticks:23,contacts:23,eligible:23,ab:0,ba:1,clean:0}],
  examples:{},washes:[],splits:[],returns:[]};
const start={...stamp,mode:'adaptive',habitat:'archipelago',backend:'WebGPU',paint:0,
  controls:{name:'Archipelago',light:100,food:100,current:65,mutation:80},
  births:0,deaths:0,generation:0,next:2,germinated:0,live:[grip],animals:[0,1].map(i=>[i,0,null,null,null,null,0,3])};

// 164 avoids Chrome-only dynamic imports in the observer. Inject the
// empty return list that later rules produce for the same fixture.
async function fixture(carry) {
  const grid={},living=new Map();
  const parcel={life:99,walkKey:602,walkAge:40,detritusEnergy:.8};
  const animals=[0,1].map(id=>({id,massPoints:[{cleaning:1}],springs:[],observation:{regionId:4}}));
  const contact={...grip};
  const w={...stamp,rules:164,gripStudy:{pieces:new Map(),start:600},population:animals,living,
    state:{spatialGrid:grid,nextSoftBodyId:2,drift:{stats:{workers:2}},particles:[{},parcel]},
    fluid:{solver:{worker:true},settled(){}},births:0,deaths:0,maxGeneration:0,clasps:[],
    step(){
      this.tick++;
      if(this.tick===601){
        grid.observeFood.bite(animals[1],null,parcel,.3);
        parcel.detritusEnergy-=.3;
        parcel.walkAge++;
        // A pre-checkpoint fertilized seed and a new bud in one tick.
        for(const id of [2,3]){
          living.set(id,{id,generation:1,observation:{parent:0,donor:id===2?1:null,tick:601,
            journey:id===2?[500,0,0,520]:null,regionId:7},blueprintPoints:[{},{}]});
        }
        this.maxGeneration=1;
        this.births=2;
        this.state.nextSoftBodyId=4;
        const [b,a]=animals,p=a.massPoints[0],q=b.massPoints[0];
        grid.observeSurfacePulse(b,q,a,p,0,.2,0,{cost:.7},.8,1);
        grid.observeSurfacePulse(a,p,b,q,0,.1,0,{cost:.6},.7,.7);
        grid.observeClasp({...contact,age:24,scrubA:.2,scrubB:.1,flow:-.35},a,p,b,q);
      }else if(this.tick===602){
        living.clear();
        this.deaths=2;
      }else if(this.tick===1200){
        const point={policyOrigin:'locus/0/0',nodeType:3,ageTicks:9,maxAgeTicks:8};
        grid.observeBranchLoss({id:0,massPoints:[1,2,3]},[point,{...point,maxAgeTicks:12}],1,4);
      }
    }};
  const packet=JSON.parse(await observe(w,{mode:'normal',ticks:600,history:true,trace:true,carry,remember:true}));
  Object.assign(packet.row,{rules:168,returns:[]});
  return packet;
}

test('a partly eaten wound keeps its owner across a checkpoint, with no guesses on older saves',async()=>{
  const {row:legacy}=await fixture();
  assert.equal(legacy.debris.trackedAfter,600);
  assert.equal(legacy.debris.mouth,0);
  const carry={trackedAfter:0,owners:[[1,0,1,602,40,.8]]};
  const first={...base,debris:carry,drifting:1};
  const {row}=await fixture(carry);
  validateHistory([first,row]);
  assert.equal(row.debris.trackedAfter,0);
  assert.equal(row.debris.mouth,.3);
  assert.equal(row.debris.victim,.3);
  assert.equal(row.debris.wounder,0);
  assert.deepEqual(row.debris.owners,[[1,0,1,602,41,.5]]);
  for(const edit of [o=>o[0]++,o=>o[3]++,o=>o[4]++,o=>o[5]--]){
    const copy=structuredClone(carry);
    edit(copy.owners[0]);
    await assert.rejects(fixture(copy),/Wrong wound fragment/);
  }
  for(const edit of [d=>d.trackedAfter=600,d=>d.owners.pop(),d=>d.owners[0][1]=2,
      d=>d.owners[0][4]=-1,d=>d.owners[0][5]=0]){
    const copy=structuredClone(first);
    edit(copy.debris);
    assert.throws(()=>validateHistory([copy,row]),/wound fragment/);
  }
  const repeated={...carry,owners:[...carry.owners,...carry.owners]};
  await assert.rejects(fixture(repeated),/Wrong wound fragment/);
  assert.throws(()=>validateHistory([{...first,debris:repeated,drifting:2},row]),/wound fragment/);
});

test('no second founders, old seed dates and short lives survive the join',async()=>{
  const {row,transfers}=await fixture();
  validateHistory([base,row]);
  checkTransfers(row,transfers);
  assert.deepEqual(row.roster.map(x=>[x.id,x.born,x.release,x.fertilized]),[[2,601,500,520],[3,601,null,null]]);
  assert.equal(row.events.starts,0);
  assert.equal(row.pairs[0].ab,.35);
  assert.deepEqual(transfers.flows,[[601,1,0,0,0,-.35]]);
  assert.deepEqual(transfers.payments.map(x=>x.slice(0,5)),[[601,0,0,1,0],[601,1,0,0,0]]);
  assert.equal(row.splits[0].tick,1200);
  assert.equal(row.splits[0].gone.length,2);
});
test('reject missing, stale or redirected payments, splits and admissions',async()=>{
  const {row,transfers}=await fixture();
  for(const edit of [t=>t.flows[0][5]*=-1,t=>t.payments.pop(),t=>t.payments[0][0]=600,t=>t.flows[0][0]=602]){
    const t=structuredClone(transfers);
    edit(t);
    assert.throws(()=>checkTransfers(row,t));
  }
  for(const edit of [r=>r.splits[0].tick=600,r=>r.roster.pop(),r=>r.roster[0].release=700,r=>r.roster[1].born=600]){
    const r=structuredClone(row);
    edit(r);
    assert.throws(()=>validateHistory([base,r]));
  }
});
test('validate the actual join including old open grips and all living admissions',()=>{
  checkBoundary([base],start);
  for(const edit of [b=>b.live[0].age=1,b=>b.animals[1][0]=0,b=>b.next++,b=>b.paint++,b=>b.controls.light++]){
    const b=structuredClone(start);
    edit(b);
    assert.throws(()=>checkBoundary([base],b));
  }
});

test('fresh output only, verbatim prefix, transfer sidecar and paired final receipt',async t=>{
  const root=await mkdtemp(join(tmpdir(),'history-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const save=join(root,'tick-600.ngz'),log=join(root,'prior.log'),dir=join(root,'trial');
  const raw=Buffer.from(JSON.stringify(base)+'\n'),bytes=Buffer.from('checkpoint');
  const source=Buffer.concat([raw,Buffer.from('{"tick":1200}\n{"tick":18')]);
  await writeFile(log,source);
  await writeFile(save,bytes);
  await writeFile(join(root,'tick-600.history.json'),JSON.stringify({...stamp,history:await digest([raw]),save:await digest([bytes])}));
  const options=parseArgs([log,save,dir,'1200','3000']);
  let stepped=false,disposed=false;
  const packet=await fixture();
  const launch=async()=>({
    census:()=>stepped?{...start,tick:1200,births:2,deaths:2,generation:1,next:4,germinated:1,live:[]}:start,
    intervene:args=>{assert.equal(args.trace,true);stepped=true;return JSON.stringify(packet)},
    stream:async function*(){yield Buffer.from('next')},dispose(){disposed=true}
  });
  await continueHistory(options,launch);
  assert(disposed);
  assert.deepEqual(await readFile(log),source);
  const out=join(dir,'history.log');
  const result=await readHistory(out,join(dir,'tick-1200.ngz'),join(dir,'tick-1200.history.json'));
  const transferDigest=await digest([Buffer.from(JSON.stringify(packet.transfers))]);
  assert.equal(result.raw.toString(),raw.toString()+JSON.stringify({...packet.row,transferDigest})+'\n');
  assert.equal((await readFile(out)).length,result.raw.length);
  assert.equal(result.stamp.tick,1200);
  assert.deepEqual(JSON.parse(gunzipSync(await readFile(join(dir,'transfers-1200.json.gz')))),packet.transfers);
  assert(!(await readdir(dir)).some(name=>name.endsWith('.partial')));
  await assert.rejects(continueHistory(options,launch),/EEXIST/);
  await writeFile(save,Buffer.from('wrong'));
  await assert.rejects(continueHistory(options,launch),/Checkpoint digest/);
  await writeFile(log,raw.subarray(0,raw.length-1));
  await assert.rejects(continueHistory(options,launch),/Truncated/);
  await writeFile(log,raw.toString().trimEnd()+' ');
  await assert.rejects(continueHistory(options,launch),/Incomplete final/);
  await writeFile(log,raw.toString().replace('600','601'));
  await assert.rejects(continueHistory(options,launch),/History digest/);
});

test('no forced, partial, or pair-only trials',()=>{
  for(const extra of [['1300'],['1200','200'],['1200','600','--force'],['1200','600','1','2']])
    assert.throws(()=>parseArgs(['old.log','checkpoint.ngz','new',...extra]));
});

test('fresh --history witnesses UTF-8 stdout prefixes, including partial trailing writes',async t=>{
  const root=await mkdtemp(join(tmpdir(),'fresh-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const dir=join(root,'fresh'),log=join(root,'fresh.log'),lines=[];
  const rows=[{...base,note:'α → β'},(await fixture()).row];
  let n=0;
  const launch=async params=>({...params,tick:0,intervene:()=>rows[n++],
    stream:async function*(){yield Buffer.from('save '+n)},dispose(){}});
  await runClasp([dir,'12','3','1200','600','--rules=168','--history'],launch,line=>lines.push(line));
  assert.deepEqual(lines,rows.map(row=>JSON.stringify(row)));
  const raw=lines.join('\n')+'\n';
  await writeFile(log,raw+'{"tick":18');
  for(const [i,{tick}] of rows.entries()){
    const save=join(dir,'tick-'+tick+'.ngz');
    const receipt=join(dir,'tick-'+tick+'.history.json');
    const prefix=await readHistory(log,save,receipt);
    assert.equal(prefix.raw.toString(),lines.slice(0,i+1).join('\n')+'\n');
    assert.equal(prefix.stamp.tick,tick);
    assert.equal(prefix.proof.history.bytes,Buffer.byteLength(prefix.raw));
    const checked=await continueHistory(parseArgs(['--check',log,save]),()=>assert.fail('no Chrome'));
    assert.equal(checked.tick,tick);
  }
  const earlier=join(dir,'tick-600.history.json'),proof=JSON.parse(await readFile(earlier));
  const check=()=>readHistory(log,join(dir,'tick-600.ngz'),earlier);
  await writeFile(earlier,JSON.stringify({...proof,tick:1200}));
  await assert.rejects(check(),/Wrong checkpoint/);
  for(const bytes of [0,-1,1.5,'300',null]){
    await writeFile(earlier,JSON.stringify({...proof,history:{...proof.history,bytes}}));
    await assert.rejects(check(),/byte count/);
  }
});
test('one pollen release can only produce a single admission',async()=>{
  const {row}=await fixture();
  row.roster[1]={...row.roster[0],id:3};
  assert.throws(()=>validateHistory([base,row]),/Pollen/);
});
