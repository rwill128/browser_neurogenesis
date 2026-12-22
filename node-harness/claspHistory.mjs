// Evidence for an unmodified, fully observed history. The snapshot owns
// simulation state. The witness owns admissions (including short lives).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import { completeWashBlocks, washExposure } from './washExposure.mjs';

const count=n=>Number.isSafeInteger(n)&&n>=0;
const positive=n=>Number.isFinite(n)&&n>0;
const close=(a,b)=>Math.abs(a-b)<=1e-10*Math.max(1,Math.abs(a),Math.abs(b));

export async function digest(source) {
  const hash=createHash('sha256');
  let bytes=0;
  for await(const chunk of source){ hash.update(chunk); bytes+=chunk.length; }
  return {bytes,sha256:hash.digest('hex')};
}

// Fresh histories go to stdout, resumed ones to history.log. Both hash
// exactly the bytes written through this checkpoint, including newlines.
export function historyWitness() {
  const hash=createHash('sha256');
  let bytes=0;
  return {
    add(data){hash.update(data);bytes+=Buffer.byteLength(data)},
    async publish(save,{seed,scale,rules,tick}){
      assert(save.endsWith('.ngz')&&bytes>0);
      const path=save.replace(/\.ngz$/,'.history.json');
      const history={bytes,sha256:hash.copy().digest('hex')};
      const proof={seed,scale,rules,tick,history,save:await digest(createReadStream(save))};
      await writeFile(path+'.partial',JSON.stringify(proof)+'\n',{flag:'wx'});
      await rename(path+'.partial',path);
    },
  };
}

export function validateHistory(blocks) {
  const {tick,seed,scale,rules,roster}=washExposure(blocks);
  assert([166,167,168].includes(rules)&&count(seed)&&count(scale)&&scale);
  const used=new Set();
  for(const r of blocks) {
    for(const b of r.roster)if(b.donor!=null){
      // A donor releases at most once a tick. A grain forms just one seed.
      const key=b.donor+'/'+b.release;
      assert(!used.has(key)&&roster[b.donor].born<b.release&&roster[b.parent].born<b.fertilized,'Pollen '+key);
      used.add(key);
    }
    const inBlock=t=>count(t)&&t>r.tick-600&&t<=r.tick;
    const observed=(t,id)=>inBlock(t)&&count(id)&&roster[id]?.born<t;
    if(r.debris?.owners!==undefined){
      const {owners,trackedAfter}=r.debris;
      assert(Array.isArray(owners)&&owners.length===r.drifting&&count(trackedAfter)&&
        trackedAfter<r.tick&&trackedAfter%600===0,'Incomplete wound fragment ledger');
      let last=-1;
      for(const row of owners){
        const [index,b,v,key,age,energy]=row;
        assert(row.length===6&&index>last&&[index,b,v,key,age].every(count)&&positive(energy)&&
          age<=r.tick-trackedAfter&&roster[b]?.born<r.tick&&roster[v]?.born<r.tick,'Invalid wound fragment');
        last=index;
      }
    }
    assert(!r.frames.length&&!r.family&&r.maxError>=0&&r.maxError<1e-6,'Controlled or unbalanced block');
    assert(count(r.events.flowTicks)&&r.events.flowTicks<=r.events.siteTicks);
    let energy=0,clean=0;
    for(const p of r.pairs) {
      assert([p.ab,p.ba,p.clean].every(x=>Number.isFinite(x)&&x>=0),'Negative transfer');
      energy+=p.ab+p.ba;
      clean+=p.clean;
    }
    assert(close(energy,r.events.energy)&&close(clean,r.events.clean),'Clasp totals at '+r.tick);
    for(const w of r.washes) assert(count(w.peak.tick)&&w.first<=w.peak.tick&&w.peak.tick<=w.last);
    for(const s of r.splits) {
      assert(observed(s.tick,s.id)&&count(s.expired)&&s.expired>0&&s.expired<s.gone.length&&
        count(s.before)&&s.before>s.gone.length&&Number.isFinite(s.energy)&&s.energy>=0,'Split at '+s.tick);
      for(const p of s.gone)assert(p.length===5&&typeof p[0]==='string'&&p.slice(1).every(Number.isFinite));
    }
    for(const m of r.mounts.attempts)assert(observed(m.tick,m.id));
    for(const q of r.returns) {
      assert(count(q.count)&&(q.count ? observed(q.first,q.id)&&inBlock(q.last)&&q.first<=q.last :
        q.first===null&&q.last===null));
      for(const b of q.builds)assert(observed(b.tick,q.id));
    }
    for(const e of Object.values(r.examples))assert(inBlock(e.tick));
  }
  return {tick,seed,scale,rules};
}

// Explicit receipt required even when the last population counts happen
// to match. Read only the witnessed prefix. A later block may be mid-write.
export async function readHistory(log,save,receipt) {
  const proof=JSON.parse(await readFile(receipt,'utf8'));
  const n=proof.history?.bytes;
  assert(count(n)&&n>0,'Invalid history byte count');
  const raw=await buffer(createReadStream(log,{end:n-1}));
  assert.equal(raw.length,n,'Truncated history prefix');
  assert(raw.at(-1)===10,'Incomplete final history line');
  assert.deepEqual(await digest([raw]),proof.history,'History digest mismatch');
  const blocks=completeWashBlocks(raw.toString());
  const stamp=validateHistory(blocks);
  assert.deepEqual(await digest(createReadStream(save)),proof.save,'Checkpoint digest mismatch');
  assert.deepEqual({...stamp,history:proof.history,save:proof.save},proof,'Wrong checkpoint receipt');
  return {raw,blocks,stamp,proof};
}

// Called once in Chrome on the paused, fully restored basin.
export function boundary(w) {
  return {tick:w.tick,seed:w.seed,rules:w.rules,scale:w.scale,mode:w.controller,habitat:w.habitat,
    controls:w.controls,paint:w.paintVersion,backend:w.fluid.backend,
    births:w.births,deaths:w.deaths,generation:w.maxGeneration,next:w.state.nextSoftBodyId,
    motes:w.dispersal.motes.length,germinated:w.dispersal.stats.germinated,
    live:w.clasps,animals:w.population.map(b=>{
      const h=b.observation;
      return [b.id,h.tick,h.parent,h.donor,h.journey?.[0]??null,h.journey?.[3]??null,b.generation,b.blueprintPoints.length];
    })};
}

export function checkBoundary(blocks,b) {
  const r=blocks.at(-1),admitted=blocks.flatMap(row=>row.roster);
  for(const key of ['tick','seed','rules','scale','births','deaths','generation'])assert.equal(b[key],r[key],key);
  assert(b.habitat==='archipelago'&&b.mode==='adaptive'&&b.backend==='WebGPU'&&b.paint===0,'Modified basin');
  assert.deepEqual(b.controls,{name:'Archipelago',light:100,food:100,current:65,mutation:80});
  assert.deepEqual(b.live,r.live,'Open grips differ');
  assert.equal(b.next,admitted.length,'Next admission ID');
  assert.equal(b.germinated,admitted.filter(x=>x.donor!=null).length,'Seed admissions');
  assert.equal(b.animals.length,r.n);
  const seen=new Set();
  for(const row of b.animals){
    const x=admitted[row[0]];
    assert(x&&!seen.has(x.id),'Unknown or repeated living ID');
    seen.add(x.id);
    // Region and currently living cell count can change after admission.
    assert.deepEqual(row,[x.id,x.born,x.parent,x.donor,x.release,x.fertilized,x.generation,x.anatomy],'Admission '+x.id);
  }
}

// Reproduce each sum in the same solver order. The only regrouped sum
// is removed material (two simultaneous strokes can share one site).
export function checkTransfers(r,{from,to,flows,payments}) {
  assert.equal(to,r.tick);
  assert.equal(from,to-600);
  const byPair=new Map(r.pairs.map(p=>[p.a+'/'+p.b,{p,ab:0,ba:0,clean:0}]));
  const byDirection=new Map(r.washes.map(w=>[w.payer+'/'+w.target,{w,n:0,cost:0,gain:0}]));
  for(const rows of [flows,payments]){
    let last=from+1;
    for(const entry of rows){
      const [t,a,i,b,j,n,amount,before,after]=entry;
      assert(count(t)&&t>=last&&t<=to&&[a,i,b,j].every(count)&&a!==b);
      last=t;
      const pair=byPair.get(a<b?a+'/'+b:b+'/'+a);
      assert(pair&&pair.p.first<=t&&t<=pair.p.last);
      if(rows===flows){
        assert(entry.length===6&&positive(Math.abs(n)));
        pair[(n>0)===(a<b)?'ab':'ba']+=Math.abs(n);
      }else{
        const dir=byDirection.get(a+'/'+b);
        assert(dir&&entry.length===9&&positive(n)&&positive(amount)&&
          [before,after].every(v=>v>=0&&v<=1&&Number.isFinite(v)));
        dir.first??=t;
        dir.last=t;
        dir.n++;
        dir.cost+=n;
        dir.gain+=after-before;
        pair.clean+=amount;
      }
    }
  }
  assert.equal(flows.length,r.events.flowTicks);
  assert.equal(flows.reduce((sum,v)=>sum+Math.abs(v[5]),0),r.events.energy);
  for(const {p,ab,ba,clean} of byPair.values())assert(ab===p.ab&&ba===p.ba&&close(clean,p.clean));
  for(const {w,n,cost,first,last,gain} of byDirection.values())
    assert(n===w.payments&&cost===w.cost&&gain===w.gain&&first===w.first&&last===w.last);
}
