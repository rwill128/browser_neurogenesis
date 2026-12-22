import assert from 'node:assert/strict';
import test from 'node:test';
import config from '../../sim-server/public/full-sim/js/config.js';
import { SoftBody } from '../../sim-server/public/full-sim/js/classes/SoftBody.js';
import { closingReachForTip, closingSiteForTip, seedClosingReach, varyClosingReach } from '../../sim-server/public/full-sim/js/engine/closingReach.mjs';
import { cleanSite, expression, markSites, mutateSites } from '../../sim-server/public/full-sim/js/engine/developmentLoci.mjs';
import { planGrowCopy, validGrowthTiming } from '../../sim-server/public/full-sim/js/engine/developmentTiming.mjs';
import { organismDraws } from '../../sim-server/public/full-sim/js/engine/organismDraws.mjs';
import { withRandomSource } from '../../sim-server/public/full-sim/js/engine/randomScope.mjs';
import { strokeSlot } from '../../sim-server/public/full-sim/js/engine/strokeField.mjs';

function rules(t, value) {
  const old = config.EVOLUTION_RULES;
  t.after(()=>{ if (old === undefined) delete config.EVOLUTION_RULES; else config.EVOLUTION_RULES = old; });
  config.EVOLUTION_RULES = value;
}
const grow = (index, reach) => ({ op:'GROW', site:{id:'site-81-'+index, seed:31, fidelity:0,
  ...(reach !== undefined && {closingReach:reach})} });
const carrier = (...growthProgram) => ({id:81,growthGenome:{growthProgram},growthProgramState:{},massPoints:[]});

test('the founder stream seeds all growth instructions exactly once, including dormant sites', () => {
  const a=grow(0), b=grow(2), c=grow(0), halt={op:'HALT'};
  const draws=[0,.25,.999];
  seedClosingReach([carrier(a,halt,b),carrier(c)],()=>draws.shift());
  assert.deepEqual([a,b,c].map(op=>op.site.closingReach),[0,2.25,.999*9]);
  assert.deepEqual(halt,{op:'HALT'});
  assert.equal(draws.length,0);
});

test('new draws reset by birth event, with distinct clocks and no changes to adjacent streams', () => {
  const channels=organismDraws(1948);
  function take(phase,tick) {
    const draw=channels[phase](2**45+43,tick);
    const out=Array.from({length:10},()=>draw.closingReach());
    assert.notDeepEqual(out,Array.from({length:10},()=>draw.growthStroke()));
    return out;
  }
  const a=take('reproduce',45);
  assert.notDeepEqual(take('reproduce',46),a);
  assert.notDeepEqual(take('fertilize',45),a);
  assert.deepEqual(take('reproduce',45),a);
});

test('reach is optional in R161, clamped at import and rejected outside its range in saves', t => {
  rules(t,161);
  for (const reach of [0,2.3,4,8.9,9]) {
    const op=grow(0,reach);
    assert.deepEqual(cleanSite(op.site),op.site);
    assert.equal(validGrowthTiming(carrier(op),161),true);
    assert.equal(validGrowthTiming(carrier(op),160),false);
    assert.equal(validGrowthTiming(carrier({...op,op:'WAIT'}),161),false);
  }
  for(const value of [-.01,9.01,NaN,Infinity,'8',false,null])
    assert.equal(validGrowthTiming(carrier(grow(0,value)),161),false);
  for(const r of [160,161]) assert.equal(validGrowthTiming(carrier(grow(0)),r),true);
  assert.equal(cleanSite(grow(0,44).site).closingReach,9);
  assert.equal(cleanSite(grow(0,-.1).site).closingReach,0);
  assert.ok(!Object.hasOwn(cleanSite(grow(0,'8').site),'closingReach'));
  config.EVOLUTION_RULES=160;
  assert.ok(!Object.hasOwn(cleanSite(grow(0,7).site),'closingReach'));
});

test('program copies inherit separate values and a new instruction draws once before admission', t => {
  rules(t,161);
  const old=grow(0,6), copy=planGrowCopy([old],0,false,()=>0).instruction;
  copy.site.copiedFrom=old.site.id;
  const child=carrier(copy,old,{op:'GROW'});
  child.id=-1;
  let samples=0;
  const draw=Object.assign(()=>.5,{closingReach(){samples++;return .875;}});
  markSites(child,draw);
  assert.deepEqual(child.growthGenome.growthProgram.map(op=>op.site.closingReach),[6,6,7.875]);
  child.id=99;
  markSites(child,draw);
  assert.equal(samples,1);
  assert.equal(copy.site.id,'site-99-0');
  assert.equal(copy.site.copiedFrom,'site-81-0');
  copy.site.closingReach=8;
  assert.equal(old.site.closingReach,6);
  assert.equal(child.growthGenome.growthProgram[2].site.closingReach,7.875);
});

test('mutations can enable or silence an allele without requiring its site to have fired', t => {
  rules(t,161);
  const body=carrier({op:'HALT'},grow(1,3.5),grow(2,4.2),grow(3));
  const changes=[0,1,0,0,0,.75];
  const draw=Object.assign(()=>.95,{closingReach:()=>changes.shift()});
  mutateSites(body.growthGenome.growthProgram,.5,.25,draw);
  const [,up,down,fresh]=body.growthGenome.growthProgram;
  assert.equal(up.site.closingReach,5.75);
  assert.equal(down.site.closingReach,4.2-2.25);
  assert.equal(fresh.site.closingReach,6.75);
  assert.equal(changes.length,0);
  assert.equal(varyClosingReach(up.site,0,.2,()=>assert.fail('zero mutation rate')),false);
  assert.equal(varyClosingReach(up.site,.1,0,()=>assert.fail('zero magnitude')),false);
});

test('actual inheritance detaches the program and preserves zero, dormant and active alleles without mutation', t => {
  rules(t,161);
  const old=config.GLOBAL_MUTATION_RATE_MODIFIER;
  t.after(()=>{config.GLOBAL_MUTATION_RATE_MODIFIER=old;});
  config.GLOBAL_MUTATION_RATE_MODIFIER=0;
  for(const phase of ['reproduce','fertilize']) {
    const draw=organismDraws(802)[phase](134,773);
    withRandomSource(draw,()=>{
      const body=Object.create(SoftBody.prototype);
      const source=body._createRandomGrowthGenome();
      source.growthProgram=[grow(0,0),grow(1,3),grow(2,9),{op:'HALT'}];
      const child=body._mutateGrowthGenomeFromParent(source).genome;
      assert.deepEqual(child.growthProgram.slice(0,3).map(op=>op.site.closingReach),[0,3,9]);
      child.growthProgram[1].site.closingReach=5;
      assert.equal(source.growthProgram[1].site.closingReach,3);
    });
  }
});

test('outer tip identity selects the producing site for ordinary, mirrored, stroke and compact material', t => {
  rules(t,161);
  const source=grow(0,7),copy=grow(1,3.5),stroke=grow(2,8.125);
  copy.site.copiedFrom=source.site.id;
  const body=carrier(source,copy,stroke);
  const cell=(x,y,origin)=>({pos:{x,y},nodeType:3,policyOrigin:origin});
  const axis=cell(0,0,'locus/81/2');
  let root=cell(6,0,'locus/81/0');
  body.massPoints.push(axis,root);
  function add(op,slot,mirror=false,kind='tip') {
    const dev=expression(body,op.site);
    const point=cell(root.pos.x+1,root.pos.y+1);
    dev.mark(point,root,axis,slot,kind,mirror);
    dev.commit();
    body.massPoints.push(point);
    return point;
  }
  root=add(source,0);
  const original=root;
  assert.equal(closingReachForTip(body,original),7);
  root=add(copy,1,true);
  assert.equal(closingSiteForTip(body,root),copy.site);
  assert.equal(closingReachForTip(body,root),3.5);
  const rib=add(stroke,strokeSlot(1,0,1),false,'brace');
  assert.equal(closingReachForTip(body,rib),0);
  for(let i=0;i<5;i++) root=add(stroke,strokeSlot(3,i,0),true);
  assert.match(root.policyOrigin,/\/1\/tip\/.*\/~1-/);
  body.massPoints.reverse();
  body.growthProgramState.ip=1;
  assert.equal(closingReachForTip(body,root),8.125);
  assert.equal(closingSiteForTip(body,root),stroke.site);
  assert.equal(closingReachForTip(body,original),7);
  const address=original.policyOrigin;
  original.policyOrigin=address.slice(0,-1);
  assert.equal(closingReachForTip(body,original),0);
  original.policyOrigin=address;
  const proof=root.materialProof;
  root.materialProof=proof+'!';
  assert.equal(closingReachForTip(body,root),0);
  delete root.materialProof;
  assert.equal(closingReachForTip(body,root),0);
  root.materialProof=proof;
  assert.equal(closingReachForTip(body,root),8.125);
  body.growthGenome.growthProgram.push(grow(2,9));
  assert.equal(closingSiteForTip(body,root),undefined);
  assert.equal(closingReachForTip(body,root),0);
  body.growthGenome.growthProgram.pop();
  body.growthProgramState.siteUses.delete(stroke.site.id);
  assert.equal(closingReachForTip(body,root),0);
  original.detached=true;
  assert.equal(closingReachForTip(body,original),0);
  assert.equal(closingReachForTip(body,axis),0);
});
