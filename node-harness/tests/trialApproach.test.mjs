import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { approachWindow } from '../../sim-server/public/observatory/trialApproach.mjs';

const arm=(shifts,reason='censored',stop=shifts.length)=>({
  frames:[{},...shifts.map(shift=>shift ? {stroke:{shift}} : {})],
  pursuit:{target:{tick:18},reason,end:18+stop,contact:reason==='ate' ? 18+stop : null},
});
const trial=(a,b)=>({mode:'receipt',start:18,arms:[a,b]});

test('a catch in the second copy bounds the ordinary decisions, excluding even the same tick',()=>{
  const a=arm([.01,.05,.08,.8,1.9]), b=arm([.7,.4,.3,.1,.2],'ate',4);
  assert.deepEqual(approachWindow(trial(a,b)),
    {ticks:3,first:2,peak:3,large:2,boundary:4,event:'touch'});
  b.pursuit.contact=19;
  b.pursuit.reason='censored'; // Unpaid touch, target still present.
  assert.deepEqual(approachWindow(trial(a,b)),
    {ticks:0,first:null,peak:null,large:0,boundary:1,event:'touch'});
});

test('the earlier disappearance, competitor or death closes the shared interval',()=>{
  for (const event of ['taken','gone','death']) {
    const a=arm([.02,.02,0,.25],'ate',4), b=arm([0,0,0],event,3);
    assert.deepEqual(approachWindow(trial(a,b)),
      {ticks:2,first:null,peak:1,large:0,boundary:3,event});
    a.pursuit.contact=21;
    assert.equal(approachWindow(trial(a,b)).event,'touch');
    assert.equal(approachWindow(trial(b,a)).event,'touch');
  }
});

test('two misses include the final command and leave quiet controls empty',()=>{
  const a=arm([0,0,.1]),b=arm([0,0,0]);
  assert.deepEqual(approachWindow(trial(a,b)),
    {ticks:3,first:3,peak:3,large:1,boundary:null,event:null});
  assert.deepEqual(approachWindow(trial(b,a)),
    {ticks:3,first:null,peak:null,large:0,boundary:null,event:null});
  delete b.pursuit;
  assert.equal(approachWindow(trial(a,b)),undefined);
  assert.equal(approachWindow({mode:'bearing',arms:[a,a]}),undefined);
});

test('exported approaches agree with the ordinary decisions and their independently replayed windows',async()=>{
  const doc=name=>readFile(new URL('../../docs/'+name,import.meta.url),'utf8');
  const replayed=(await doc('cue-approach.jsonl')).trim().split('\n').map(row=>JSON.parse(row));
  for (const id of [25,721,766,952,708,870]) {
    const html=await doc('learning-'+id+'.html');
    const [r,assets]=JSON.parse(html.split('id="data">')[1].split('</script>')[0]);
    const window=approachWindow(r);
    assert.deepEqual(assets.approach,window);
    const row=replayed.find(x=>x.seed===r.seed && x.id===id && x.start===r.start && x.cue===r.cue);
    for (const [name,value] of Object.entries(window)) assert.equal(value,row[name]);
    assert.equal(row.current,r.arms[0].pursuit.caught);
    assert.equal(row.original,r.arms[1].pursuit.caught);
  }
});
