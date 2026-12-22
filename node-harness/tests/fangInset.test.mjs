import test from 'node:test';
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { fangInset, socketPose } from '../../sim-server/public/observatory/fangInset.mjs';
import { defensePanel, fangLinks } from '../../sim-server/public/observatory/defenseView.mjs';
import { applyViewDetail } from '../../sim-server/public/observatory/viewPacket.mjs';
import { openReview } from '../../sim-server/public/observatory/reviewFile.mjs';

const reading=(a,b)=>a+' '+b;
const cell=(x,y,nodeType,radius=1)=>({pos:{x,y},radius,nodeType});
function setup(){
  const fang=cell(0,0,0),eye=cell(3,0,6),root=cell(-2,0,9);
  const t={cell:1,dx:1.7,dy:0,tip:.3};
  const body={id:0,massPoints:[fang,eye,root],springs:[{p1:eye,p2:fang},{p1:fang,p2:root}]};
  const pose=()=>socketPose(body,t,fangLinks(body,fang).links);
  return {body,fang,root,eye,t,pose};
}

test('rounded travel uses the nearest position on the ray and present radii',()=>{
  const {pose,eye,t,body}=setup();
  assert.match(fangInset(pose()),/Near contact/);
  eye.radius=.92;
  const first=pose();
  assert.match(fangInset(first),/0.08 gap/);
  assert.match(fangInset(first),/aria-label="[^"]*rotated so the fang points right/);
  eye.radius=1.32;
  assert.match(fangInset(pose()),/0.32 overlap/);
  assert.match(fangInset(first),/0.08 gap/); // a previously displayed packet is independent
  eye.radius=.3;
  eye.pos={x:.5,y:1};
  t.dx=0;t.dy=1.7;
  // Endpoint distance exceeds the sum of radii, but the side is within reach.
  assert.match(fangInset(pose()),/0.10 overlap/);
  body.springs[0].detached=true;
  assert.match(fangInset(pose()),/No joint ahead/);
  assert.doesNotMatch(fangInset(pose()),/Eye 2/);
});

test('opposed supports shorten available travel independently of partial extension',()=>{
  const {pose,t,fang}=setup();
  t.dx=1.3;
  assert.match(fangInset(pose()),/Opposing joints/);
  fang.fangExtension=.5;
  assert.doesNotMatch(fangInset(pose()),/Opposing joints/);
  fang.fangExtension=0;
  assert.equal(pose(),undefined);
  for(const patch of [{tip:0},{tip:.1},{withdrawn:true},{dx:NaN},{dy:Infinity},{cell:2},{dx:3}]){
    const f=setup();
    Object.assign(f.t,patch);
    assert.equal(f.pose(),undefined);
  }
  fang.fangExtension=1;
  fang.thorn=true;
  assert.equal(pose(),undefined);
});

test('the most recent fang takes priority and its prior injury is separate from current reach',()=>{
  const {body,t,eye}=setup();
  const second=cell(5.25,0,0);
  body.massPoints.push(second);
  body.springs.push({p1:second,p2:eye});
  const development={fangs:[t,{cell:4,dx:-1.7,dy:0,tip:.3}]};
  const world={buffers:[],selectedId:0,rules:168,tick:100,development,living:new Map([[0,body]])};
  const panel=()=>defensePanel(world,body,development,reading).html;
  assert.match(panel(),/Fang 1 · Eye 2/);
  world.selfHits=[{a:0,i:3,j:1,tick:99,loss:2}];
  assert.match(panel(),/Fang 4 · Eye 2/);
  assert.match(panel(),/Self-injury at tick 99/);
  second.pos.x=6.5;
  assert.match(panel(),/0.50 gap/);
  assert.match(panel(),/Self-injury at tick 99/);
  assert.equal(panel().match(/<figure/g).length,1);
  world.selectedId=1;
  assert.doesNotMatch(panel(),/fang-inset/);
  world.selectedId=0;
  world.development={};
  assert.doesNotMatch(panel(),/fang-inset/);
});

// Optional eight-frame archive of 12× 1338, t18,000–18,375.
if(process.env.FANG_REVIEW)test('reverse seeks recover current geometry and the independent hit clock',async()=>{
  const file=await openReview(await openAsBlob(process.env.FANG_REVIEW));
  const read=async tick=>{
    const {view,detail}=await file.frame(file.ticks.indexOf(tick));
    applyViewDetail(view,await detail(5035));
    return defensePanel(view,view.living.get(5035),view.development,reading).html;
  };
  const first=await read(18016);
  assert.match(first,/0.25 overlap/);
  assert.match(first,/Self-injury at tick 18,016/);
  const next=await read(18034);
  assert.match(next,/0.47 overlap/);
  assert.match(next,/Self-injury at tick 18,030/);
  const earlier=await read(18013);
  assert.match(earlier,/0.31 overlap/);
  assert.doesNotMatch(earlier,/Self-injury at tick/);
  assert.equal(await read(18016),first);
});
