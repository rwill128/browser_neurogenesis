import assert from 'node:assert/strict';
import config from '../../sim-server/public/full-sim/js/config.js';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';

const fields=['pore','wash'];
const unique=(plan,key)=>{
  const found=plan?.filter(p=>p.key===key);
  return found?.length===1?found[0]:null;
};

export function supplier(child,key) {
  const owner=/^locus\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/.exec(key)?.[1];
  if(owner==null||child.parent==null)return null;
  const base=child.frame??child.parent;
  const second=base===child.parent?child.donor:child.parent;
  const id=child.imported.includes(key)?second:base;
  return Number.isSafeInteger(id)&&Number(owner)<=id&&(child.id<0||id<child.id)?id:null;
}

function audit(){return {checked:0,mutated:0,clipped:0}}
function count(){return {informativeImports:0,importedMatch:0,inheritedNonzero:0,used:0,pollenUsed:0,
  usedByReproducer:0,parentAlsoUsed:0,differentPartners:0,parentUsedBeforeTransmission:0,longestPath:[]}}

// One release per donor per tick. Direct siblings consume the same stream
// in ID order, so a missing predecessor can make that address unknowable.
export function drawFor(b,adults,rng,streams) {
  if(b.donor!=null){
    assert(Number.isSafeInteger(b.released)&&b.released>=0,'Missing pollen release tick');
    return rng.fertilize(b.donor,b.released).response;
  }
  const prev=adults.get(b.id-1);
  if(!prev)return null;
  const sibling=prev.born===b.born&&prev.parent===b.parent&&prev.donor==null;
  const draw=sibling?streams.get(prev.id):rng.reproduce(b.parent,b.born).response;
  if(draw)streams.set(b.id,draw);
  return draw;
}

export function analyse(seed,samples) {
  const adults=new Map(),plans=new Map(),uses=new Map(),rng=organismDraws(seed),streams=new Map();
  const result={seed,ticks:[],children:0,pollenChildren:0,withImportedSites:0,observedReproducers:0,
    positions:0,newSites:0,unresolved:0,matched:0,bothUnchanged:0,unmappedEnds:0,
    draws:{direct:audit(),sexual:audit(),dormant:audit(),unknownDirectPrefix:0},pore:count(),wash:count()};
  const surface=(id,key)=>id+':'+key;
  for(const {tick,mutation,bodies,links,donors} of samples){
    assert(Number.isFinite(mutation)&&mutation>=0&&mutation===samples[0].mutation,'Changing mutation setting');
    result.ticks.push(tick);
    for(const x of [...bodies.values(),...donors]){
      if(plans.has(x.id))assert.deepEqual(x.plan,plans.get(x.id),'Inconsistent germline');
      else plans.set(x.id,x.plan);
    }
    for(const b of bodies.values()){
      const old=adults.get(b.id);
      if(old)for(const k of ['born','parent','donor','released','fertilized','frame','imported'])
        assert.deepEqual(b[k],old[k],'Inconsistent pedigree');
      adults.set(b.id,b);
    }
    const busy=new Set();
    function record(id,i,partner,flow,clean){
      const cells=bodies.get(id)?.cells;
      assert(cells&&Number.isSafeInteger(i)&&i>=0&&i<cells.length&&!busy.has(surface(id,i)),'Invalid grip endpoint');
      busy.add(surface(id,i));
      if(!cells[i]){result.unmappedEnds++;return}
      const label=surface(id,cells[i]);
      if(!uses.has(label))uses.set(label,[]);
      uses.get(label).push({partner,tick,pore:flow>0,wash:clean>0});
    }
    for(const r of links){
      assert(r.a!==r.b&&[r.forward,r.backward,r.cleanA,r.cleanB].every(n=>Number.isFinite(n)&&n>=0));
      // Cumulative cleanA is material removed FROM A. B did that work.
      record(r.a,r.i,r.b,r.forward+r.backward,r.cleanB);
      record(r.b,r.j,r.a,r.forward+r.backward,r.cleanA);
    }
  }
  const children=[...adults.values()].filter(b=>b.parent!=null).sort((a,b)=>a.id-b.id);
  const parents=new Set(children.flatMap(b=>[b.parent,b.donor]));
  const rate=config.MUTATION_RATE_PERCENT*(samples[0].mutation/100);
  const paths={pore:new Map(),wash:new Map()};
  function inspect(b,dormant){
    const draw=drawFor(b,adults,rng,streams);
    const stats=dormant?result.draws.dormant:b.donor!=null?result.draws.sexual:result.draws.direct;
    if(!draw)result.draws.unknownDirectPrefix++;
    const reproducer=b.kids>0||parents.has(b.id);
    if(!dormant){
      result.children++;
      if(b.donor!=null)result.pollenChildren++;
      if(b.imported.length)result.withImportedSites++;
      if(reproducer)result.observedReproducers++;
    }
    for(const p of b.plan){
      const id=supplier(b,p.key),original=id==null?null:unique(plans.get(id),p.key);
      if(!dormant){
        result.positions++;
        if(id==null)result.newSites++;
        else if(!original)result.unresolved++;
        else{
          result.matched++;
          if(fields.every(f=>p[f]===original[f]))result.bothUnchanged++;
        }
      }
      for(const f of fields){
        // Advance even for unresolved sites. Check the actual draw address
        // independently of the measured child, including clipping at ±1.
        if(draw){
          const mutated=rate>0&&draw()<rate/3;
          const offset=mutated?(2*draw()-1)*(draw()<.1?2:.48):0;
          if(original){
            const raw=original[f]+offset;
            assert.equal(Math.max(-1,Math.min(1,raw)),p[f],'Unexpected '+f+' at #'+b.id+' '+p.key);
            stats.checked++;
            if(mutated)stats.mutated++;
            if(Math.abs(raw)>1)stats.clipped++;
          }
        }
        if(dormant||!original)continue;
        const r=result[f],same=p[f]===original[f];
        if(b.imported.includes(p.key)){
          const other=unique(plans.get(b.frame),p.key);
          if(other&&other[f]!==original[f]){
            r.informativeImports++;
            if(same)r.importedMatch++;
          }
        }
        if(!same||p[f]===0)continue;
        r.inheritedNonzero++;
        const key=surface(b.id,p.key),from=surface(id,p.key);
        const work=(uses.get(key)??[]).filter(o=>o[f]);
        const path={id:b.id,role:p.role,used:work.length>0,source:id,pollen:id===b.donor,previous:paths[f].get(from)};
        paths[f].set(key,path);
        if(!work.length)continue;
        r.used++;
        if(path.pollen)r.pollenUsed++;
        if(reproducer)r.usedByReproducer++;
        const previous=(uses.get(from)??[]).filter(o=>o[f]);
        if(previous.length)r.parentAlsoUsed++;
        const independent=previous.filter(o=>o.partner!==b.id&&work.some(c=>c.partner!==id&&c.partner!==o.partner));
        if(independent.length)r.differentPartners++;
        const contribution=b.donor==null?b.born:path.pollen?b.released:b.fertilized;
        if(independent.some(o=>o.tick<contribution))r.parentUsedBeforeTransmission++;
        const trace=[];
        for(let z=path;z;z=z.previous){const {previous,...step}=z;trace.push(step)}
        if(trace.length>r.longestPath.length){
          r.longestPath=trace.reverse();r.key=p.key;r.value=p[f];
        }
      }
    }
  }
  for(const b of children)inspect(b,false);
  for(const embryo of samples.at(-1).seeds)inspect(embryo,true);
  return result;
}
