import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeFoodPlate} from '../../sim-server/public/observatory/foodPlate.mjs';
import {foodCamera,foodCaption} from '../../sim-server/public/observatory/foodReplay.mjs';
import {makeFoodPlate} from '../../scripts/make-food-plate.mjs';

const json=readFileSync(new URL('../../sim-server/public/observatory/foodPlate.json',import.meta.url),'utf8');
const {first,last,end,launch,subject,partner,eye,held,origin,arms}=decodeFoodPlate(JSON.parse(json));
const frame=(name,tick)=>arms[name].frames[tick-first];
const near=(a,b,eps=1.5e-5)=>assert(Math.abs(a-b)<eps);
const natural=[18084,7751,10,89.62000510524888];
const receipts={
  natural, sham:natural,
  inherited:[18084,7751,10,89.61994348428212],
  early:[18296,5415,6,94.32279351905565],
  both:[18297,5415,6,94.32316848217272],
  grain:[18084,7751,10,89.61981341936729],
  reverse:[18084,7751,10,89.61984663858152],
};

test('all seven feeding passes preserve mouth identities, receipt and the true minimum gap',()=>{
  assert(json.length<30000);
  assert.deepEqual([first,last,end,launch,subject,partner,eye,held],[18001,18100,18375,18026,7751,6965,2,10]);
  assert.deepEqual(Object.keys(arms).sort(),Object.keys(receipts).sort());
  for (const [name,{frames,firstSight,lastSight,receipt,minima,paid}] of Object.entries(arms)) {
    assert.equal(frames.length,100);
    assert.equal(firstSight,18069);
    assert.equal(lastSight,paid?18084:18157);
    assert.deepEqual([receipt.tick,receipt.id,receipt.slot,receipt.paid],receipts[name]);
    assert.equal(paid,receipt.id===subject?receipt.paid:0);
    assert.equal(frames.reduce((s,f)=>s+f.paid,0),paid);
    for (const [i,f] of frames.entries()) {
      assert.equal(f.tick,first+i);
      assert.deepEqual(f.mouths.map(m=>m.slot),[6,10]);
      assert.equal(!!f.grain,f.tick>=launch && f.tick<=receipt.tick);
      assert.equal(f.sight,f.tick>=firstSight && f.tick<=lastSight);
      for (const m of f.mouths) {
        assert(Number.isFinite(m.x+m.y) && m.r>0);
        if (!f.grain) { assert.equal(m.gap,null); continue; }
        assert.equal(m.gap<=0,m.slot===10 && f.tick===18084 && paid>0);
      }
    }
    for (const [j,m] of minima.entries()) {
      const best=frames.filter(f=>f.grain).sort((a,b)=>a.mouths[j].gap-b.mouths[j].gap)[0];
      assert.equal(m.tick,best.tick);
      near(m.gap,best.mouths[j].gap);
    }
  }
});

test('the earlier cue changes the arriving grain before it wins the eye',()=>{
  const ordinary=frame('natural',18068),early=frame('early',18068);
  assert.deepEqual(origin,[6576,3652]);
  assert.deepEqual(frame('natural',launch).grain,frame('early',launch).grain);
  assert.deepEqual(ordinary,frame('grain',18068));
  assert.deepEqual(early,frame('both',18068));
  assert(!early.sight && !ordinary.sight);
  assert.equal(early.mode,'mute');
  near(ordinary.grain.y,10.767904409542);
  near(early.grain.y,13.7324674487386);
  near(ordinary.mouths[1].gap,7.824074528764372);
  near(early.mouths[1].gap,11.714546230935648);
  for (const [name,mode] of Object.entries({natural:'ordinary',early:'ordinary',grain:'mute',
      both:'mute',reverse:'reverse',inherited:'inherited',sham:'sham'})) {
    assert.equal(frame(name,18069).mode,mode);
    assert(frame(name,18069).sight);
  }
  assert.equal(frame('grain',18085).mode,'ordinary');
  assert.equal(frame('both',18100).mode,'mute');
});

test('mouth 6 was nearer at the first optical scan but only mouth 10 fed later',()=>{
  const {atSight,minima}=arms.natural;
  assert.deepEqual(atSight,[2.306376145395551,6.9529845539010235]);
  near(frame('natural',18069).mouths[0].gap,2.5270,.0001);
  assert.deepEqual(minima,[{tick:18078,gap:.7898237562732628},{tick:18084,gap:-.11088433947403553}]);
  near(frame('natural',18084).mouths[0].gap,2.0188378878208084);
  assert.equal(arms.early.minima[0].tick,18082);
  near(arms.early.minima[0].gap,1.9053050159687661);
  assert.equal(frame('grain',18084).paid,89.61981341936729);
  assert(frame('grain',18084).sight && frame('grain',18084).mode==='mute');
});

test('the same camera contains the complete feeding geometry and stops zooming before first sight',()=>{
  const plate=decodeFoodPlate(JSON.parse(json));
  for(let i=0;i<100;i++){
    const s=foodCamera(plate,i);
    if(i>=68)assert.equal(s,foodCamera(plate,68));
    for(const a of Object.values(arms)){
      const f=a.frames[i];
      for(const p of [...f.mouths,f.grain].filter(Boolean)){
        assert((Math.abs(p.x-1)+p.r)*s<156);
        assert(p.y-p.r>-9 && (p.y+9+p.r)*s<256);
      }
    }
  }
  assert.match(foodCaption(plate,'early',18068),/before the eye/);
  assert.match(foodCaption(plate,'early',18069),/closer/);
  assert.match(foodCaption(plate,'early',18078),/0.79/);
  assert.match(foodCaption(plate,'early',18084),/#5415.*18,296/);
  assert.match(foodCaption(plate,'reverse',18084),/89.61985/);
  assert.match(foodCaption(plate,'inherited',18084),/89.61994/);
});

test('every position and timing can be regenerated from the complete seven replays',
  {skip:!process.env.FOOD_REPLAY},async()=>{
    assert.equal(JSON.stringify(await makeFoodPlate(process.env.FOOD_REPLAY))+'\n',json);
  });
