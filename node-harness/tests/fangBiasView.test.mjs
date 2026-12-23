import assert from 'node:assert/strict';
import test from 'node:test';
import { defensePanel, inspectDefense } from '../../sim-server/public/observatory/defenseView.mjs';
import { packView, unpackDisplay, unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const row = (key,value) => key+' '+value+'\n';

test('R190 shows each fang’s signed bias beside actual travel across worker and recording views', async t=>{
  const w=await createBasin({rules:190,seed:1321,scale:1,habitat:'tidelands',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  const b=w.living.get(7);
  // The command and socket are deliberately at different positions.
  Object.assign(b.massPoints[1],{fangBias:.65,fangExtension:0,currentExertionLevel:1});
  Object.assign(b.massPoints[2],{fangBias:-.23,fangExtension:.73,currentExertionLevel:0});
  b.massPoints[8].fangBias=0;
  assert.equal(b.massPoints[9].thorn,true);
  const {packet,transfer}=packView(w,b.id);
  for(const view of [unpackRecording(structuredClone(packet)),unpackDisplay(structuredClone(packet,{transfer}))]) {
    const body=view.living.get(b.id), detail=view.development;
    assert.deepEqual(detail.defense.fangBias,[null,.65,-.23,null,null,null,null,null,0,null,null]);
    const html=()=>defensePanel(view,body,detail,row).html;
    assert.match(html(),/Fang 2 Withdrawn\nExtension bias \+0.65/);
    assert.match(html(),/Fang 3 73% extended\nExtension bias −0.23/);
    assert.match(html(),/Fang 9 100% extended\nExtension bias 0.00/);
    assert.equal(html().match(/Extension bias/g).length,3);
    assert.match(html(),/Thorn 10 Fixed/);
    assert.match(html(),/Shared withdrawal/);
    assert.match(html(),/Rhythm, touch and sight/);
    view.controller='neural';
    assert.match(html(),/neural command/);
    assert.doesNotMatch(html(),/Rhythm, touch and sight/);
    view.selectedId=-1;
    assert.doesNotMatch(html(),/Extension bias/);
  }
});

test('old, incomplete and out-of-range details never invent a bias or change socket travel',()=>{
  const p={nodeType:0,fangExtension:.24,fangBias:-1};
  const body={id:1,surfaceGenes:{retraction:.2,toxin:0,resistance:.1},massPoints:[p],springs:[]};
  assert.equal(inspectDefense(body,189).fangBias,undefined);
  const defense=inspectDefense(body,190);
  const render=rules=>defensePanel({rules,controller:'genetic'},body,{defense},row).html;
  assert.match(render(190),/Extension bias −1.00/);
  assert.doesNotMatch(render(189),/Extension bias/);
  for(const fangBias of [[2],[-1.01],['<script>'],[null],[NaN],[],[0,0],undefined]) {
    defense.fangBias=fangBias;
    assert.doesNotMatch(render(190),/Extension bias|<script>/);
    assert.match(render(190),/Fang 1 24% extended/);
  }
});
