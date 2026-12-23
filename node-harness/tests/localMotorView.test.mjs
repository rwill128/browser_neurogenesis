import test from 'node:test';
import assert from 'node:assert/strict';
import { localEffort,localFangTarget } from '../../sim-server/public/full-sim/js/classes/localMotor.mjs';
import { defensePanel,inspectDefense } from '../../sim-server/public/observatory/defenseView.mjs';
import { motorPanel,inspectMotors } from '../../sim-server/public/observatory/motorView.mjs';
import { packView,unpackDisplay,unpackRecording } from '../../sim-server/public/observatory/viewPacket.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';

const row=(k,v)=>k+' '+v+'\n';
const inputs={foodGain:.8,bodyGain:-.7,foldGain:-.6};
const config={PREDATOR_RADIUS_GENE_MAX:10,EVOLUTION_RULES:191};

test('a pinned jet or swimmer shows the last changed effort even after the sampled object changes',()=>{
  for(const nodeType of [5,7]){
    const p={...inputs,nodeType,policyOrigin:'locus/7/2'};
    const b={massPoints:[p],motionGene:{lag:.5},spatialGrid:{surfaceTick:72}};
    const later=()=>localEffort(b,p,0,.5);
    later();
    const rows=inspectMotors(b);
    const render=(rules=191,tick=75)=>motorPanel(rows,rows[0].key,rules,null,tick);
    b.spatialGrid.surfaceTick=75;
    localEffort(b,p,.8,-.5);
    assert.match(render(),/Particles ↑.*Bodies ↓/);
    assert.match(render(),new RegExp((nodeType===5?'Swimmer':'Jet')+' 1 · Last change at 72'));
    assert.match(render(),/Effort target.*46.2%.*No local sight.*0.0%/);
    assert.doesNotMatch(render(),/Fold/);
    assert.doesNotMatch(render(191,71),/Last change/);
    assert.doesNotMatch(render(190),/Inherited|Last change/);
    assert.doesNotMatch(motorPanel(rows,null,191,null,75),/Particles ↑|Last change/);
    delete b.motionGene;
    assert.equal(inspectMotors(b)[0].local,undefined);
  }
});

test('a blocked path can lower the extension target while sight raises it, without moving the tip',()=>{
  const cell=x=>({pos:{x,y:1},radius:1,nodeType:1});
  const p={...cell(20),...inputs,nodeType:0,radius:2,predatorRadiusGene:5,fangExtension:0,fangBias:.2};
  const base=cell(16),fold=cell(24.2);
  const body={id:5,massPoints:[p,base,fold],springs:[{p1:p,p2:base,stiffness:160}],
    surfaceGenes:{retraction:.5,toxin:0,resistance:.1},spatialGrid:{surfaceTick:31},_sanitizePredatorRadiusGene:n=>n};
  localFangTarget(body,p,config,0,.2);
  const detail={defense:inspectDefense(body,191)};
  const html=(controller='adaptive')=>defensePanel({tick:32,rules:191,controller},body,detail,row).html;
  body.spatialGrid.surfaceTick=32;
  localFangTarget(body,p,config,0);
  assert.match(html(),/Fang 1 Withdrawn/);
  assert.match(html(),/Sight ↑.*Fold ↓.*Extension target.*49.0%.*Neither input.*50.0%/);
  assert.match(html(),/Last change at 31/);
  assert.doesNotMatch(html('neural'),/Particles|Bodies|Sight|Last change/);
  detail.defense=inspectDefense(body,191);
  assert.match(html('neural'),/Fold ↓.*Extension target.*35.0%.*No fold input.*50.0%/);
  const record=detail.defense.local[0];
  for(const patch of [{fold:NaN},{fold:.2},{command:-1},{reference:'<script>'},{tick:45},{sight:1.5}]){
    const before=record.sample;
    record.sample={...before,...patch};
    assert.doesNotMatch(html(),/Last change|script/);
    record.sample=before;
  }
  record.bodyGain='<img>';
  assert.doesNotMatch(html(),/Last change|Inherited|<img>/);
});

test('R191 selected details survive worker transfer and recording without leaking into other animals or thorns',async t=>{
  const w=await createBasin({rules:191,seed:1321,scale:1,habitat:'tidelands',controller:'adaptive',gpu:false});
  t.after(()=>w.dispose());
  w.step();
  const b=w.living.get(7);
  const p=b.massPoints[1];
  Object.assign(p,inputs);
  localFangTarget(b,p,config,2*b.surfaceGenes.retraction-1,.25);
  const {packet,transfer}=packView(w,b.id);
  for(const view of [unpackRecording(structuredClone(packet)),unpackDisplay(structuredClone(packet,{transfer}))]){
    const body=view.living.get(b.id),detail=view.development;
    const html=()=>defensePanel(view,body,detail,row).html;
    assert.match(html(),/Particles ↑.*Bodies ↓.*Fold ↓/);
    assert.equal(detail.defense.local[9],null);
    assert.equal(html().match(/Inherited/g).length,3);
    assert.equal(html().match(/Last change/g).length,1);
    view.selectedId=-1;
    assert.doesNotMatch(html(),/Last change|Inherited/);
  }
});
