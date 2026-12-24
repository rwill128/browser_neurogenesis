import assert from 'node:assert/strict';
import test from 'node:test';
import { defensePanel } from '../../sim-server/public/observatory/defenseView.mjs';
import { metabolismPanel } from '../../sim-server/public/observatory/metabolismView.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const row=(label,value)=>label+' '+value+'\n';

test('the feeding fang quote follows actual socket position across transfer and backward seeks',async t=>{
  const w=await createBasin({rules:203,seed:1321,scale:1,habitat:'tidelands',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const fang=p=>p.nodeType===0 && !p.thorn;
  const b=w.population.find(b=>b.massPoints.filter(fang).length>=3);
  // A withdrawn long fang, half a long fang and a fully deployed ordinary
  // one. The motor requests are deliberately different from their poses.
  const fangs=b.massPoints.filter(fang),[a,m,z]=fangs;
  Object.assign(a,{fangReach:2,fangExtension:0,currentExertionLevel:1});
  Object.assign(m,{fangReach:2,fangExtension:.5,currentExertionLevel:0});
  Object.assign(z,{fangReach:1,fangExtension:1,fangBend:0});
  const {packet,transfer}=packView(w,b.id);
  const opening=structuredClone(packet), recording=unpackRecording(opening);
  const live=unpackDisplay(structuredClone(packet,{transfer}));
  const html=v=>defensePanel(v,v.living.get(b.id),v.development,row).html;
  for(const v of [w,live,recording]){
    const panel=html(v);
    assert.match(panel,/Fang \d+ Withdrawn\nBase upkeep 10% of a normal cell/);
    assert.match(panel,/Fang \d+ 50% extended\nBase upkeep 20% of a normal cell/);
    assert.match(panel,/Fang \d+ 100% extended\nBase upkeep 20% of a normal cell/);
    assert.equal(panel.match(/Base upkeep/g).length,fangs.length);
  }
  w.step();
  a.fangExtension=1;
  m.fangExtension=.25;
  unpackDisplay(packView(w,b.id).packet,live);
  assert.match(html(live),/Fang \d+ 100% extended\nBase upkeep 30%/);
  assert.match(html(live),/Fang \d+ 25% extended\nBase upkeep 15%/);
  assert.match(html(recording),/Fang \d+ Withdrawn\nBase upkeep 10%/);
  unpackDisplay(opening,live);
  assert.match(html(live),/Fang \d+ Withdrawn\nBase upkeep 10%/);
  assert.doesNotMatch(defensePanel({rules:202},b,undefined,row).html,/Base upkeep/);
});

test('upkeep map names dedicated thorns separately from fangs and preserves the host role',()=>{
  const massPoints=[{nodeType:0,thorn:true},{nodeType:0},{nodeType:1,thorn:true,fangBias:1}]
    .map((p,i)=>({...p,pos:{x:4*i,y:0},radius:1}));
  const b={massPoints,springs:[]};
  const panel=defensePanel({rules:203},b,undefined,row).html;
  assert.equal(panel.match(/Base upkeep/g).length,1);
  assert.match(panel,/Fang 2 100% extended\nBase upkeep 20%/);
  const html=metabolismPanel(b,
    {cells:[.35,.2,1],current:1.55,reference:1.55,matched:1.55},undefined,203);
  assert.match(html,/Cell 1 · Thorn/);
  assert.match(html,/Cell 2 · Fang/);
  assert.match(html,/Cell 3 · Mouth/);
});
