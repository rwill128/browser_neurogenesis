// Export the recorded contrasts for the Field guide from scripts/paired-light.mjs.
import {join} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [dir,output]=process.argv.slice(2);
if(!dir||!output)throw Error('Expected replay directory and output module');
const number=n=>{assert.ok(Number.isFinite(n));return +n.toFixed(8)};
const trials=[1339,1340].map(seed=>{
  const load=m=>JSON.parse(readFileSync(join(dir,'costs-'+seed+'-'+m+'.json'),'utf8'));
  const base=load('neither'),reference=load('reference');
  const {scale,from,to,ticks,routes:[{i,j}]}=base;
  assert.deepEqual([reference.mode,reference.seed,reference.from,reference.to,reference.scale],['reference',seed,from,to,scale]);
  assert.match(reference.digest,/^[0-9a-f]{64}$/);
  const keys=['a','b'],ids=keys.map(k=>base[k].id);
  const elapsed=[0,...base.snapshots.map(s=>s.to-from),ticks];
  assert.equal(to-from,ticks);
  assert.ok(elapsed.slice(1).every((t,i)=>t>elapsed[i]));
  const frames=d=>[...d.snapshots,d];
  const control=frames(base);
  const runs={};
  for (const mode of ['neither','onlyA','onlyB','natural']){
    const d=load(mode);
    if(mode==='natural')assert.equal(d.digest,reference.digest);
    assert.deepEqual([d.mode,d.seed,d.scale,d.from,d.to,d.routes,d.ticks,d.children],[mode,seed,scale,from,to,base.routes,ticks,[]]);
    assert.equal(d.contacts,ticks);
    if(seed===1340){
      const [hit]=d.wounds;
      assert.equal(d.wounds.length,1);
      assert.deepEqual([hit.tick,hit.from,hit.to,hit.thorn,hit.credited],[12485,4522,7005,true,0]);
      assert.ok(Math.abs(hit.removed-94.59815)<1e-6);
      const thorn=d.a.sites[hit.i],jet=d.b.sites[hit.j];
      assert.deepEqual([thorn.role,thorn.origin,thorn.gone,jet.role,jet.origin],['Thorn',hit.source,12500,'Jet',hit.target]);
      assert.deepEqual(d.capacityChanges,[{tick:12500,id:4522,from:300,to:200}]);
    }else assert.deepEqual(d.wounds,[]);
    assert.equal(d.routes.length,1);
    assert.deepEqual(frames(d).map(s=>s.to),control.map(s=>s.to));
    runs[mode]=keys.map((k,index)=>{
      const y=d[k],x=base[k],site=y.sites[index?j:i];
      assert.deepEqual([y.id,y.opening,y.death,site.role,y.mucus,y.venom,y.toxin],[ids[index],x.opening,null,'Chloroplast',0,0,0]);
      assert.equal(y.sent+y.received,0);
      assert.equal(y.dye>0,y.washes>0);
      assert.equal(y.payments,d[keys[1-index]].washes);
      assert.equal(y.payments,site.payments);
      assert.equal(y.washes,site.washes);
      assert.equal(y.payments>0,mode==='natural'||mode==='only'+k.toUpperCase());
      assert.equal(y.payments>0,y.pairCost>0);
      assert.ok(Math.abs(y.usable-y.light+y.lost)<1e-9);
      const energy=[0,...frames(d).map((s,p)=>{
        const residual=s[k].ledger.residual;
        assert.ok(Number.isFinite(residual)&&Math.abs(residual)<1e-7);
        assert.equal(s[k].id,y.id);
        return number(s[k].closing-control[p][k].closing);
      })];
      return {payments:y.payments,light:number(y.light-x.light),usable:number(y.usable-x.usable),cost:number(y.pairCost),otherSent:number(y.otherSent-x.otherSent),energy};
    });
  }
  return {seed,scale,from,ids,elapsed,runs};
});
writeFileSync(output,
  '// Paired Archipelago replays. Light, usable light and energy are differences from neither washing.\n'+
  '// Payments and costs are outgoing. Energy samples follow elapsed ticks, including start and end.\n'+
  'export default [\n'+trials.map(({runs,...meta})=>'  '+JSON.stringify(meta).slice(0,-1)+',\n    "runs": {\n'+Object.entries(runs).map(([mode,r])=>'      "'+mode+'": '+JSON.stringify(r)).join(',\n')+'\n    }\n  }').join(',\n')+'\n];\n');
