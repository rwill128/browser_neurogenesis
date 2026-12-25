import assert from 'node:assert/strict';
import test from 'node:test';
import { fangEncounters } from '../../scripts/fang-encounters.mjs';

function audit() {
  const owner = (id, fields) => ({id, born:0, last:8, parentBodyId:null, pollenParentId:null,
    children:0, firstOutsideMeal:null, ...fields});
  const fang = (key,id,fields) => ({key,id,ticks:10,thorn:false,base:1,protection:0,point:0,
    motor:0,drive:0,resistance:0,venom:0,clean:0,repair:0,self:0,prey:0,preyKin:0,
    near:1,poweredNear:1,supportNear:1,aimed:1,projected:1,...fields});
  return {
    seed:17,rules:211,scale:4,tick:10,
    owners:[
      owner(0,{children:1,firstOutsideMeal:3,victims:[
        {id:1,energy:10},{id:2,energy:3},{id:3,energy:2}]}),
      owner(1,{pollenParentId:0,born:4}), owner(2), owner(3,{last:10}),
    ],
    rows:[fang(0,0,{prey:13,preyKin:10,motor:1}),fang(1,0,{prey:2,self:2}),
      fang(2,3,{projected:0,aimed:0}),fang(3,2,{thorn:true}),fang(4,2,{ticks:0})],
    episodes:[{key:0,kin:'child',loss:10},{key:0,kin:null,loss:1},{key:0,kin:null,loss:2},
      {key:1,kin:'similar',loss:2},{key:3,kin:null,loss:3}],
  };
}

test('repeated episodes, multiple fangs, kin and surviving owners use separate denominators', () => {
  const w = audit();
  const {completed:c, includingSurvivors:s} = fangEncounters(w);
  assert.equal(s.funnel.owners,2);
  assert.equal(s.funnel.aimed,1);
  assert.equal(s.funnel.outsideContact,1);
  assert.equal(c.funnel.owners,1);
  assert.equal(c.outsideEpisodes,3);
  assert.equal(c.fangTicks,20);
  assert.deepEqual(c.perThousandFangTicks,{outside:250,upkeep:150,self:100,netOutside:0});
  assert.deepEqual(c.distinctOutside,{ownerVictimPairs:2,one:0,twoOrMore:1,threeOrMore:0,
    coveredTwoOrMore:1,coveredParentsTwoOrMore:1});
  assert.equal(c.coveredParentsWithChildAfterMeal,1);
  w.owners[1].born = 3;
  assert.equal(fangEncounters(w).completed.coveredParentsWithChildAfterMeal,0);
});

test('paying upkeep can still leave a net loss, and missing records cannot imply single prey', () => {
  const w = audit();
  w.rows[1].self++;
  w.owners[0].victims[0].id = 2;
  assert.throws(() => fangEncounters(w),/Outside receipts disagree/);
  delete w.owners[0].victims;
  delete w.rows[0].aimed;
  const {completed:c} = fangEncounters(w);
  assert.equal(c.distinctOutside,null);
  assert.equal(c.funnel.aimed,null);
  assert.equal(c.funnel.paidUpkeep,1);
  assert.equal(c.funnel.coveredOutside,0);
  assert.equal(c.perThousandFangTicks.netOutside,-50);
});

test('a world without paid fangs has zero owners and no exposure rate', () => {
  const w = audit();
  w.rows = w.rows.slice(3);
  const {includingSurvivors:s} = fangEncounters(w);
  assert.equal(s.funnel.owners,0);
  assert.equal(s.outsideEpisodes,0);
  assert.equal(s.perThousandFangTicks,null);
});
