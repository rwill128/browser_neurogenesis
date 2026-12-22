import test from 'node:test';
import assert from 'node:assert/strict';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import {
  claspChoices, claspPanel, claspRulesFor, gripHistoryKeys,
} from '../../sim-server/public/observatory/claspView.mjs';
import {
  WASH_HISTORY_RULES, gripHistory, readGripHistory, recordGrips, recordWash, writeGripHistory,
} from '../../sim-server/public/observatory/gripHistory.mjs';

const key = 'gripMutualWash';
const render = (w,b) => claspPanel(w,b,null,(k,v)=>k+' '+v,()=>'',null)?.html ?? '';
const fixture = () => {
  const population = [0,2,5,8,11,13].map(id=>({id,observation:{},massPoints:[{nodeType:3}],activityFlags:0}));
  const living = new Map(population.map(b=>[b.id,b]));
  return {world:{rules:WASH_HISTORY_RULES,tick:100,population,living},actors:population};
};
const part = role => ({nodeType:role===10 ? 0 : role,thorn:role===10,radius:1});
function wash(t,a,from,b,to,mask=4,before=.25,after=.25,cost=.025) {
  const p=part(from),q=part(to);
  recordWash(t,a,p,b,q,mask,cost,before,after);
  recordGrips([{a,b,p,q,row:{flow:0,scrubA:0,scrubB:cost/2}}],t);
}

test('Washed each other uses two payments involving the same partner even in the short roster', () => {
  assert.equal(claspRulesFor(key),WASH_HISTORY_RULES);
  assert.ok(gripHistoryKeys.has(key));
  assert.deepEqual(claspChoices.find(([k])=>k===key),[key,'Washed each other']);
  const {world:w,actors:[a,b,c,d]}=fixture();
  wash(4,a,2,b,0);
  wash(9,c,1,a,7);
  assert.equal(observeLife(w,key).count,0);
  wash(38,b,0,a,7);
  wash(41,a,10,d,2);
  assert.equal(observeLife(w,key).count,2);
  assert.equal(observeLife(w,'all',null,null,false,key).count,2);
  for (const full of [true,false]) {
    const row=writeGripHistory(0,gripHistory(a),full);
    const h=readGripHistory(row,a.id,w.tick,w.rules);
    assert.equal(h.recent.length,full?4:1);
    assert.equal(h.recent[0].id,d.id);
    const proxy={id:a.id,observation:{gripHistory:h},activityFlags:0,get massPoints(){throw Error('Expanded mesh')}};
    assert.equal(observeLife({...w,population:[proxy]},key).count,1);
  }
  // Later one-way partners can eventually displace this pair's record.
  wash(44,c,2,a,7);
  wash(48,a,2,w.population[4],7);
  wash(50,a,2,w.population[5],7);
  assert.deepEqual(gripHistory(a).washes.map(p=>p.id),[13,11,5,8]);
  assert.equal(observeLife({...w,population:[a]},key).count,0);
});

test('the arrows stay on actual tissues after loss and cost follows the payer when inspectors reverse', () => {
  const {world:w,actors:[a,b]}=fixture();
  wash(4,a,2,b,0,12,.34,.46,.015);
  wash(27,b,0,a,7,3,.1,.1,.027);
  const direct=render(w,a), reversed=render(w,b);
  const out='#0 Chloroplast washed #2 Fang', back='#2 Fang washed #0 Jet';
  assert.match(direct,/#0<.*Washed each other.*#2</s);
  assert.ok(direct.indexOf(out) < direct.indexOf(back));
  assert.ok(reversed.indexOf(back) < reversed.indexOf(out));
  assert.match(direct, /#2 Fang washed #0 Jet"><span[^>]*>Jet<.*class="reverse".*Fang</s);
  assert.match(reversed, /#0 Chloroplast washed #2 Fang"><span[^>]*>Fang<.*class="reverse".*Chloroplast</s);
  for(const html of [direct,reversed]) {
    assert.ok(html.includes(out) && html.includes(back));
    assert.match(html,/Tick 4 · #0 paid 0.015 energy.*Removed dye, mucus/s);
    assert.match(html,/Tick 27 · #2 paid 0.027 energy.*Removed venom, toxin/s);
    assert.match(html,/Fang activity <b>34.0% → 46.0%/);
    assert.doesNotMatch(html,/Neuron|Jet activity|simultaneous|benefit|cooperat|symbiosis|could drain/);
    assert.equal(html.match(/data-visit-partner/g)?.length,1);
  }
  wash(70,a,10,b,2,4,.5,.500001,.0001);
  const next=render(w,a);
  assert.match(next,/#0 Thorn washed #2 Chloroplast/);
  assert.doesNotMatch(next,/Tick 4 ·|Fang activity|50.0% → 50.0%/);
  assert.match(next,/Tick 70 · #0 paid &lt;0.001 energy/);
  assert.match(next,/Chloroplast activity <b>up &lt;0.1 percentage point/);
});

test('newest two-way partner is featured even after release and absent partners get no follow action', () => {
  const {world:w,actors:[a,b,c]}=fixture();
  wash(6,a,1,b,8);
  wash(6,b,5,a,7);
  wash(11,c,10,a,9,15);
  const html=render(w,a), more=html.indexOf('id="gripPartners"');
  assert.ok(more>0);
  assert.match(html.slice(0,more), /Washed each other.*data-visit-partner="2"/s);
  assert.match(html.slice(more), /One way recorded.*#5 Thorn washed #0 Repulsor.*Removed venom, toxin, dye, mucus/s);
  assert.equal(html.match(/data-visit-partner="5"/g)?.length,1);
  assert.match(render(w,c), /One way recorded/);
  assert.doesNotMatch(render(w,c), /Washed each other/);
  w.living.delete(b.id);
  assert.match(render(w,a), /Washed each other/);
  assert.doesNotMatch(render(w,a), /data-visit-partner="2"/);
  w.living.delete(a.id);
  assert.doesNotMatch(render(w,a),/data-visit-partner=/);
});

test('an old packet or a seek before these payments cannot publish a two-way wash', () => {
  const {world:w,actors:[a,b]}=fixture();
  wash(5,a,1,b,2);
  wash(9,b,4,a,5);
  for(const view of [{...w,tick:6},{...w,rules:WASH_HISTORY_RULES-1}]) {
    assert.doesNotMatch(render(view,a),/wash-path|Washed each other/);
    assert.equal(observeLife(view,key).count,0);
  }
  delete a.observation.gripHistory.washes;
  assert.doesNotMatch(render(w,a),/wash-path|Washed each other/);
  assert.equal(observeLife({...w,population:[a]},key).count,0);
});

const familyKey = 'gripFamilyWash';
const featured = (w,b) => render(w,b).split('id="gripPartners"')[0];

test('two directions must involve one living parent and child, including the pollen parent with ID zero', () => {
  const {world:w,actors:[donor,seed,child]}=fixture();
  Object.assign(child,{parentBodyId:seed.id,pollenParentId:donor.id});
  assert.equal(claspRulesFor(familyKey), WASH_HISTORY_RULES);
  assert.ok(gripHistoryKeys.has(familyKey));
  assert.deepEqual(claspChoices.find(([k])=>k===familyKey),[familyKey,'Parent and child washed each other']);
  wash(2,child,2,donor,5);
  wash(8,seed,3,child,1);
  assert.equal(observeLife(w,familyKey).count,0);
  assert.match(render(w,child),/#2 is #5’s seed parent/);
  assert.match(render(w,child),/#0 is #5’s pollen parent/);
  wash(13,donor,6,child,2);
  assert.equal(observeLife(w,familyKey).count,2);
  assert.equal(observeLife(w,'all',null,null,false,familyKey).count,2);
  assert.match(featured(w,donor),/#5 is #0’s child · #0 is the pollen parent/);
  for (const view of [{...w,tick:9},{...w,rules:WASH_HISTORY_RULES-1}]) {
    assert.equal(observeLife(view,familyKey).count,0);
    assert.doesNotMatch(render(view,child),/wash-kin/);
  }
  w.living.delete(donor.id);
  assert.equal(observeLife(w,familyKey).count,0);
  // The child still has a birth record even though the donor is gone.
  assert.match(render(w,child),/#0 is #5’s pollen parent/);
  assert.doesNotMatch(render(w,child),/data-visit-partner="0"/);
});

test('newest qualifying family pair is featured ahead of a more recent two-way wash', () => {
  const {world:w,actors:[a,b,c,d]}=fixture();
  b.parentBodyId = c.parentBodyId = a.id;
  for (const [i,other] of [b,c,d].entries()) {
    wash(3*i+1,a,1,other,2);
    wash(3*i+2,other,2,a,1);
  }
  assert.equal(observeLife(w,key).count,4);
  assert.equal(observeLife(w,familyKey).count,3);
  assert.match(featured(w,a),/#5 is #0’s child.*data-visit-partner="5"/s);
  assert.match(featured(w,b),/#0 is #2’s parent/);
  w.living.delete(c.id);
  assert.match(featured(w,a),/#2 is #0’s child.*data-visit-partner="2"/s);
  assert.doesNotMatch(render(w,a),/#5 is #0’s child/);
  assert.equal(observeLife(w,familyKey).count,2);
});

test('a shared parent in either role, a shared founder or missing birth IDs cannot match parent and child', () => {
  const {world:w,actors:[,,a,b]}=fixture();
  a.lineageRootId=b.lineageRootId=0;
  wash(3,a,1,b,3);
  wash(7,b,2,a,2);
  assert.equal(observeLife(w,familyKey).count,0);
  assert.doesNotMatch(render(w,a),/wash-kin/);
  Object.assign(a,{parentBodyId:2,pollenParentId:0});
  b.parentBodyId=0;
  assert.match(render(w,a),/Shared parent #0/);
  assert.match(render(w,b),/Shared parent #0/);
  b.pollenParentId=2;
  assert.match(render(w,a),/Shared parents #2 and #0/);
  assert.equal(observeLife(w,familyKey).count,0);
});

test('a two-way record on just one side survives short and full roster reads without touching a mesh', () => {
  const {world:w,actors:[a,b,...others]}=fixture();
  b.parentBodyId=a.id;
  wash(1,a,6,b,2);
  wash(2,b,1,a,3);
  for (const [i,c] of others.entries()) wash(i+3,b,1,c,4);
  wash(9,a,2,others[0],1);
  assert.equal(observeLife(w,familyKey).count,1);
  for (const full of [false,true]) {
    const population=w.population.map((b,i)=>({
      id:b.id,parentBodyId:b.parentBodyId,activityFlags:0,
      observation:{gripHistory:readGripHistory(writeGripHistory(i,gripHistory(b),full),b.id,w.tick,w.rules)},
      get massPoints(){ throw Error('Expanded mesh'); },
    }));
    const living = new Map(population.map(b=>[b.id,b]));
    const result=observeLife({...w,population,living},familyKey);
    assert.equal(result.count,1);
    assert.equal(result.body.id,0);
  }
});

test('following a wash features the tracked partner including zero ahead of two-way history', () => {
  const {world:w,actors:[a,b,c]}=fixture();
  wash(4,b,1,a,8);
  wash(6,b,5,c,7);
  wash(7,c,2,b,7);
  const panel = id => claspPanel(w,b,null,(k,v)=>k+' '+v,()=>'',null,undefined,id).html.split('id="gripPartners"');
  const [featured,more]=panel(0);
  assert.match(featured,/One way recorded.*data-visit-partner="0"/s);
  assert.match(more,/Washed each other.*data-visit-partner="5"/s);
  assert.match(panel(13)[0],/Washed each other.*data-visit-partner="5"/s);
});
