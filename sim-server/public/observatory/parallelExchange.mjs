// After the last birth debit, one lane owns the whole nutrient market
// while the other systems resolve contacts. Only a published result can
// change the field. No atomics on contested cells and no full-map clear.
import { collectionRate, reclaimCapacity, retained } from '../full-sim/js/classes/recycling.mjs';
import { NEXT_STOCK, RATE_STRIDE, REUSED } from '../full-sim/js/engine/metabolicRates.mjs';

const INPUT = 6, TOTALS = 4;
const shared = n => new Float64Array(new SharedArrayBuffer(8*n));

// A row describes a whole accepted body in its resident arena. A local
// participant uses one row per point, interleaved in the same turn order.
// Output layout is balances, receipts, then sparse [index, remaining] pairs.
export function resolveExchange({input, data, field, count, n, dt, perUnit}, out, scratch) {
  if (!(scratch.tiles?.length >= n)) {
    const m = Math.max(256,n*2);
    scratch.tiles = new Int32Array(m);
    scratch.owners = new Float64Array(m);
    scratch.shares = new Float64Array(m);
    scratch.claims = new Int32Array(m);
    scratch.reuse = new Float64Array(m);
  }
  if (scratch.slots?.length !== field.length) scratch.slots = new Int32Array(field.length);
  const {slots,tiles,shares,owners,claims,reuse} = scratch;
  let used = 0, i = 0;
  for (let j=0; j<count*INPUT; j+=INPUT) {
    const id=input[j], first=input[j+1], size=input[j+2];
    let row=input[j+3];
    for (let k=0; k<size; k++,i++,row+=RATE_STRIDE) {
      const tile=first<0 ? -1-first : data[first+k];
      const index=tile<0 ? -1-tile : tile;
      const fraction=first<0 ? row : tile<0 ? data[first+size+k] : data[row+REUSED];
      let slot=slots[index]-1;
      if (slot<0) {
        slot=used++;
        slots[index]=used;
        tiles[slot]=index;
        owners[slot]=id;
        shares[slot]=0;
      } else if (owners[slot]!==id) owners[slot]=-1;
      shares[slot]+=dt*(1-fraction);
      claims[i]=slot;
      reuse[i]=fraction;
    }
  }
  let cursor=n+TOTALS*count;
  for (let k=0; k<used; k++) {
    const index=tiles[k], wanted=shares[k]*perUnit, available=field[index];
    shares[k]=wanted>available ? available/wanted : 1;
    out[cursor++]=index;
    out[cursor++]=Math.max(0,available-wanted);
    slots[index]=0;
  }
  i=0;
  cursor=n;
  for (let j=0; j<count*INPUT; j+=INPUT) {
    const first=input[j+1], size=input[j+2], stock=input[j+4], trait=input[j+5];
    const collection=collectionRate(trait), capacity=reclaimCapacity(trait);
    let shared=0, recycled=0, obtained=0, unmet=0, row=input[j+3];
    for (let k=0; k<size; k++,i++,row+=RATE_STRIDE) {
      const slot=claims[i], share=shares[slot], reused=reuse[i], delivered=(1-reused)*share;
      const before=first<0 ? stock : data[stock+k] || 0;
      out[i]=share===1 && first>=0 && data[first+k]>=0 && before===data[row+2]
        ? data[row+NEXT_STOCK] : retained(before,reused,dt,collection*(reused+delivered),capacity);
      if (owners[slot]===-1) shared++;
      recycled+=dt*reused;
      obtained+=dt*delivered;
      if (share!==1) unmet+=dt*(1-reused)*(1-share);
    }
    out[cursor++]=shared;
    out[cursor++]=recycled;
    out[cursor++]=obtained;
    out[cursor++]=unmet;
  }
  return used;
}

const scratch = {};
export function runExchange(job) {
  const used=resolveExchange(job,job.out,scratch);
  Atomics.store(job.ready,0,used+1);
  Atomics.sub(job.remaining,0,1);
}

export class ExchangeLane {
  constructor(worker,remaining,stats) {
    this.worker=worker;
    this.remaining=remaining;
    this.stats=stats;
    this.receipts=[];
    this.sites=[];
    this.ready=new Int32Array(new SharedArrayBuffer(4));
    this.scratch={};
    Object.assign(stats,{exchangeJobs:0,exchangeLate:0,exchangePoints:0,exchangeBodies:0});
  }

  begin(data,field,limit,dt,perUnit) {
    this.count=this.n=0;
    if (!(this.input?.length>=limit*INPUT)) {
      const cap=2*limit;
      this.input=shared(cap*INPUT);
      this.out=shared(cap*(3+TOTALS));
    }
    this.data=data;
    this.field=field;
    this.dt=dt;
    this.perUnit=perUnit;
    this.sent=false;
  }

  add(id,receipt,sites,first,size,rates,stock,trait) {
    const d=this.input, i=this.count++, j=i*INPUT;
    this.receipts[i]=receipt;
    this.sites[i]=sites;
    d[j]=id;
    d[j+1]=first;
    d[j+2]=size;
    d[j+3]=rates;
    d[j+4]=stock;
    d[j+5]=trait;
    this.n+=size;
  }

  launch() {
    const {input,data,out,field,count,n,dt,perUnit,remaining,ready}=this;
    Atomics.store(ready,0,0);
    Atomics.add(remaining,0,1);
    try {
      this.worker.postMessage({exchange:true,input,data,out,field,count,n,dt,perUnit,remaining,ready});
      this.sent=true;
      this.stats.exchangeJobs++;
    } catch {
      Atomics.sub(remaining,0,1);
    }
  }

  finish() {
    const {input,field,n,count}=this;
    let out=this.out, used=this.sent ? Atomics.load(this.ready,0)-1 : -1;
    if (used<0) {
      // A late lane still owns its input and output until it drops the
      // mesh lease. Resolve into private scratch without double billing.
      if (!(this.local?.length>=out.length)) this.local=new Float64Array(out.length);
      out=this.local;
      used=resolveExchange(this,out,this.scratch);
      this.stats.exchangeLate++;
    }
    let i=0, cursor=n;
    for (let j=0; j<count; j++) {
      const r=this.receipts[j], sites=this.sites[j], size=input[j*INPUT+2];
      r.cells+=size;
      r.shared+=out[cursor++];
      r.reused+=out[cursor++];
      r.delivered+=out[cursor++];
      r.unmet+=out[cursor++];
      if (input[j*INPUT+1]<0) sites.reclaim=out[i++];
      else {
        for (let k=0; k<size; k++) sites[k].reclaim=out[i++];
        this.stats.exchangeBodies++;
      }
      this.receipts[j]=this.sites[j]=null;
    }
    for (let end=cursor+used*2; cursor<end; cursor+=2) field[out[cursor]]=out[cursor+1];
    this.stats.exchangePoints+=n;
    this.data=this.field=null;
  }
}
