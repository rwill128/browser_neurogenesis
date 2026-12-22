import test from 'node:test';
import assert from 'node:assert/strict';
import { mountedStroke } from '../../sim-server/public/full-sim/js/engine/mountStroke.mjs';

const g = Object.freeze({ order: 1, reflect: true, pitch: 6, width: .42, turn: .19, taper: .86,
  segments: 3, angle: -.5, spread: .77, variant: 0, offset: 0 });
const mount = Object.freeze({ row: 2, angle: .35 });
const near = (x,y) => assert.ok(Math.abs(x-y) < 1e-9, x+' expected '+y);
const point = (p,x,y) => { near(p.x,x); near(p.y,y); };

function frame(order=1, reflect=true, length=2) {
  const b = { blueprintPoints: [], blueprintSprings: [], massPoints: [], springs: [] };
  function append(frameSite, x, y, parent) {
    const pos = {x,y}, policyOrigin = 'locus/8/'+b.massPoints.length;
    const i = b.massPoints.push({policyOrigin, pos})-1;
    b.blueprintPoints.push({frameSite,policyLocus:policyOrigin,relX:x,relY:y});
    if (parent !== undefined) {
      b.blueprintSprings.push({p1Index:parent,p2Index:i});
      b.springs.push({p1:b.massPoints[parent],p2:b.massPoints[i]});
    }
    return i;
  }
  append(0,0,0);
  for(let k=0;k<order;k++)for(let flip=0;flip<=Number(reflect);flip++){
    const hand=flip?-1:1, a=2*Math.PI*k/order+(reflect?hand*.45:0);
    const ray=reflect?2*k+flip+1:k+1;
    let prev=0;
    for(let j=1;j<=length;j++)prev=append(hand*(16*ray+j),6*j*Math.cos(a),6*j*Math.sin(a),prev);
  }
  return b;
}

test('mirrors carry the full signed curve, widths and taper, independent of world angle',()=>{
  const b=frame(), before=structuredClone(b);
  const [left,right]=mountedStroke(b,g,mount);
  assert.deepEqual(Object.keys(left).sort(),['anchor','axis','flip','hand','path','sector','source']);
  assert.equal(left.anchor,b.massPoints[2]);assert.equal(left.axis,b.massPoints[1]);
  assert.equal(right.anchor,b.massPoints[4]);assert.equal(right.axis,b.massPoints[3]);
  assert.equal(left.source,b.springs[1]);assert.equal(right.source,b.springs[3]);
  assert.equal(left.path.length,4);
  for(let i=0;i<=3;i++){
    const p=left.path[i];
    point(right.path[i],p.x,-p.y);
    near(p.width,g.pitch*g.width*g.taper**i);
    near(right.path[i].width,p.width);
    if(i===3)break;
    const theta=.45+mount.angle+i*g.turn;
    point(left.path[i+1],p.x+g.pitch*Math.cos(theta),p.y+g.pitch*Math.sin(theta));
  }
  assert.deepEqual(mountedStroke(b,{...g,angle:2,spread:0},mount),[left,right]);
  assert.deepEqual(b,before);
});

test('only a bent ray turns, including the later segments of that copy',()=>{
  const b=frame(), [p,q]=mountedStroke(b,g,mount);
  const {x,y}=p.axis.pos,a=p.anchor.pos;
  p.anchor.pos={x:x-(a.y-y),y:y+(a.x-x)};
  const [u,v]=mountedStroke(b,g,mount);
  for(const [i,r] of p.path.entries())point(u.path[i],x-(r.y-y),y+(r.x-x));
  assert.deepEqual(v.path,q.path);
});

test('rotational and alternating mirror sectors keep copy order and one unsigned variant offset',()=>{
  for(const [order,reflect] of [[3,false],[8,false],[2,true],[4,true]]) {
    const b=frame(order,reflect),gene={...g,order,reflect,variant:3,offset:.3};
    const lines=mountedStroke(b,gene,{row:2,angle:-.21});
    assert.equal(lines.length,order*(reflect?2:1));
    for(const [j,line] of lines.entries()){
      const sector=reflect?j>>1:j,flip=reflect?j%2:0,hand=flip?-1:1;
      assert.deepEqual([line.sector,line.flip,line.hand],[sector,flip,hand]);
      assert.equal(line.anchor,b.massPoints[2*j+2]);
      const theta=2*Math.PI*sector/order+hand*((reflect?.45:0)-.21)+(j===3?.3:0);
      const {x,y}=line.anchor.pos;
      point(line.path[1],x+6*Math.cos(theta),y+6*Math.sin(theta));
    }
    for(const p of b.massPoints)p.pos={x:80-p.pos.y,y:34+p.pos.x};
    b.massPoints.reverse();
    for(const [i,c] of mountedStroke(b,gene,{row:2,angle:-.21}).entries())
      for(const [j,p] of lines[i].path.entries())point(c.path[j],80-p.y,34+p.x);
  }
});

test('material identity survives remapping and spring reversal without selecting a fork',()=>{
  const b=frame(1,true,3), n=b.blueprintPoints.length;
  const {anchor,axis,source}=mountedStroke(b,g,{row:3,angle:0})[0];
  b.blueprintPoints.push({frameSite:27,policyLocus:'locus/8/7'});
  const fork={policyOrigin:'locus/8/7',pos:{x:32,y:10}};
  b.massPoints.unshift(fork);
  b.blueprintSprings.push({p1Index:2,p2Index:n});
  b.springs.unshift({p1:axis,p2:fork});
  b.blueprintPoints.reverse();
  for(const e of b.blueprintSprings)[e.p1Index,e.p2Index]=[n-e.p2Index,n-e.p1Index];
  for(const e of b.springs)[e.p1,e.p2]=[e.p2,e.p1];
  b.springs.reverse();
  const row=mountedStroke(b,g,{row:3,angle:0});
  assert.equal(row[0].anchor,anchor);assert.equal(row[0].axis,axis);assert.equal(row[0].source,source);
  b.massPoints.splice(b.massPoints.indexOf(anchor),1);
  assert.equal(mountedStroke(b,g,{row:3,angle:0}),null);
  assert.ok(mountedStroke(b,g,mount));
});

test('a lost row, ambiguous identity, wrong hand, substitute joint or later brace rejects the whole set',()=>{
  for(const change of [
    b=>b.massPoints.shift(), b=>b.massPoints.pop(), b=>b.massPoints[1].detached=true,
    b=>b.massPoints[4].detached=true, b=>b.springs[3].detached=true,
    b=>b.massPoints.push({...b.massPoints[2]}), b=>b.blueprintPoints[2].frameSite=-34,
    b=>b.blueprintPoints[2].frameSite=26, b=>b.blueprintPoints[3].frameSite=33,
    b=>b.blueprintPoints[4].frameSite=-50, b=>b.blueprintPoints[1].policyLocus=b.blueprintPoints[0].policyLocus,
    b=>b.blueprintPoints[2].policyLocus=undefined, b=>b.massPoints[3].policyOrigin='dev/branch/locus/8/3',
    b=>b.blueprintSprings.shift(), b=>b.springs.shift(), b=>b.springs[1].p2={...b.massPoints[2]},
    b=>b.blueprintSprings.push({...b.blueprintSprings[2]}), b=>b.springs.push({...b.springs[1]}),
    b=>b.springs[1].closingSite='site-1-0', b=>b.massPoints[4].pos=b.massPoints[3].pos,
    b=>b.massPoints[3].pos.x=Infinity,
  ]){
    const b=frame();change(b);
    assert.equal(mountedStroke(b,g,mount),null,String(change));
  }
  assert.equal(mountedStroke(frame(2,false),g,mount),null);
  assert.equal(mountedStroke(frame(3,false),{...g,reflect:false,order:2},mount),null);
  assert.equal(mountedStroke(frame(),{...g,order:2},mount),null);
});

test('row and angle bounds are inclusive and fail closed for invalid inputs',()=>{
  const b=frame(1,true,7);
  assert.ok(mountedStroke(b,g,{row:1,angle:0}));
  for(const angle of [Math.PI,-Math.PI])assert.ok(mountedStroke(b,g,{row:7,angle}));
  for(const row of [0,2.5,8,10,NaN])assert.equal(mountedStroke(b,g,{row,angle:0}),null);
  for(const angle of [Math.PI+.01,-Math.PI-.01,null,NaN,Infinity])assert.equal(mountedStroke(b,g,{row:2,angle}),null);
  assert.equal(mountedStroke(b,g,null),null);
  assert.equal(mountedStroke(b,g,{row:2}),null);
  assert.equal(mountedStroke(b,{...g,order:1,reflect:false},mount),null);
  assert.equal(mountedStroke(b,{...g,order:5},mount),null);
});

test('the two recorded row-2 endpoints of #7468 at tick 15395 agree with local plus spread',()=>{
  const b=frame();
  const pose=[[4007.953827575428,2189.857880188422],[4008.289789415504,2185.3738114204048],
    [4010.1691667524365,2181.272278172593],[4008.8737076215925,2194.4820624250333],
    [4012.8081772628334,2198.082211734369]];
  b.massPoints.forEach((p,i)=>{p.pos={x:pose[i][0],y:pose[i][1]}});
  const [a,c]=mountedStroke(b,{...g,pitch:8.659526069066487},{row:2,angle:.7389321036636829});
  point(a.path[1],4018.1376766478747,2177.882552256365);
  point(c.path[1],4021.467683800337,2198.1006037917555);
});
