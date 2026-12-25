import test from 'node:test';
import assert from 'node:assert/strict';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { considerSurface } from '../../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { considerLinks } from '../../sim-server/public/full-sim/js/engine/linkCuts.mjs';
import { mulberry32 } from '../../sim-server/public/full-sim/js/engine/random.mjs';
import { FangPass } from '../../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { rootSupport } from '../../sim-server/public/full-sim/js/engine/fangMechanics.mjs';
import { LINK_RULES, linkRadius } from '../../sim-server/public/full-sim/js/engine/linkTissue.mjs';
import { advanceWounds, woundSpan } from '../../sim-server/public/full-sim/js/engine/fracture.mjs';
import { severSpring } from '../../sim-server/public/full-sim/js/engine/sever.mjs';
import { BITE_EFFICIENCY } from '../../sim-server/public/full-sim/js/engine/toothLoad.mjs';

const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' vs '+y);
const cfg={WORLD_WIDTH:600,WORLD_HEIGHT:440,GRID_CELL_SIZE:24,PREDATOR_RADIUS_GENE_MAX:10,
  ENERGY_SAPPED_PER_PREDATION_BASE:2,ENERGY_SAPPED_PER_PREDATION_MAX_BONUS:0,EVOLUTION_RULES:LINK_RULES};
const cell=(x,y=40)=>({pos:{x,y},prevPos:{x,y},radius:1,nodeType:N.EATER,invMass:1,mass:1,
  localReserve:20,linkCount:1,policyOrigin:x+'/'+y});
function link(a,b) {
  return {p1:a,p2:b,restLength:Math.hypot(a.pos.x-b.pos.x,a.pos.y-b.pos.y),stiffness:160,
    girth:.5,flex:.5,conductivity:.5,armor:0,barb:0,venom:0,photo:0};
}
function body(id,...massPoints) {
  return {id,massPoints,springs:[],creatureEnergy:20*massPoints.length,currentMaxEnergy:100,
    surfaceGenes:{hardness:.5},energyGainedFromPredation:0,energyCostFromPredatorNodes:0,
    _resolveDyeEffectScale:()=>1,_sanitizePredatorRadiusGene:n=>n};
}
function setup({seam=false,thorn=false,speed=0,distance=1.8,girth=.5,armor=0,offset=0,tilt=0}={}) {
  const x=seam?599:80, bx=x+distance-(seam?600:0);
  const fang=Object.assign(cell(x,40+offset),{nodeType:N.PREDATOR,predatorRadiusGene:5,thorn});
  fang.prevPos.x-=speed;
  const attacker=body(1,fang,cell(x-3,40+offset));
  attacker.springs.push(link(...attacker.massPoints));
  const victim=body(2,cell(bx-tilt,34),cell(bx+tilt,46));
  const edge=Object.assign(link(...victim.massPoints),{girth,armor});
  victim.springs.push(edge);
  const hits=[];
  const grid={surfaceTick:12,observeLinkStrike:(a,f,b,s,t,l,coat,fray)=>hits.push({a,f,b,s,t,l,coat,fray})};
  attacker.spatialGrid=victim.spatialGrid=grid;
  const step=(population=[victim,attacker],reefs,rules=LINK_RULES)=>
    new FangPass().finish(population,{...cfg,EVOLUTION_RULES:rules},grid,reefs);
  return {attacker,fang,victim,edge,grid,hits,step};
}

test('prior rules: a supported fang hits the exposed middle of a spring and pays locally without gaining a meal',()=>{
  for(const seam of [false,true]) {
    const {attacker,fang,victim,edge,hits,step}=setup({seam});
    step();
    assert.equal(hits.length,1);
    const {t,l}=hits[0];
    close(t.first+t.tip+linkRadius(edge),1.8);
    close(edge.cutAt,.5);
    close(edge.frayAt,.5);
    assert.equal(edge.cutTick,12);
    assert.ok(edge.fray>0 && l.driveCost>0 && fang.rootStrain>0);
    assert.ok(fang.pressureX>0 && fang.prevPos.x>fang.pos.x);
    for(const p of victim.massPoints) assert.ok(p.pressureX<0 && p.prevPos.x<p.pos.x);
    close(fang.localReserve,20-l.driveCost);
    close(attacker.creatureEnergy,40-l.driveCost);
    close(attacker.energyGainedFromPredation,0);
    close(victim.creatureEnergy,40);
  }
});

test('a thicker and less flexible socket transmits more axial force, giving no lateral support',()=>{
  const {attacker,fang}=setup();
  const stem=attacker.springs[0];
  const sockets=[[0,1],[1,1],[1,0]].map(([girth,flex])=>{
    Object.assign(stem,{girth,flex});
    return rootSupport(attacker,fang,1,0);
  });
  assert.ok(sockets[0].axial>sockets[1].axial && sockets[1].axial>sockets[2].axial);
  for (const s of sockets) close(s.lateral,1/.32);
  delete stem.girth;
  close(rootSupport(attacker,fang,1,0).axial,sockets[2].axial);
});

test('tangential sliding on a thick oblique span conserves linear and angular momentum and accounts for work',()=>{
  const a=setup({offset:1.5,tilt:.8,speed:.13});
  const pts=[...a.attacker.massPoints,...a.victim.massPoints];
  a.fang.prevPos.y+=.17;
  a.edge.p2.prevPos.x+=.04;
  function measure() {
    let x=0,y=0,spin=0,energy=0;
    for (const {pos,prevPos} of pts) {
      const dx=pos.x-prevPos.x,dy=pos.y-prevPos.y;
      x+=dx; y+=dy; spin+=pos.x*dy-pos.y*dx; energy+=.5*(dx*dx+dy*dy);
    }
    return {x,y,spin,energy};
  }
  const before=measure();
  a.step();
  const after=measure();
  const {l}=a.hits[0];
  assert.ok(l.friction>0 && a.edge.cutAt>.5);
  for(const k of ['x','y','spin']) close(before[k],after[k]);
  close(before.energy+l.driveCost*BITE_EFFICIENCY,after.energy+l.work);
});

test('one cut across a closed gap, and only a clear gap permits a meal from farther in',()=>{
  for(const mode of ['closed','reversed','open','rock','nearer','old','withdrawn','retract','inhibited']) {
    const a=setup(), rear=body(3,cell(mode==='nearer'?2+80:2.95+80));
    if(mode==='open') a.victim.springs=[];
    if(mode==='withdrawn') a.fang.fangExtension=0;
    if(mode==='retract') a.fang.fangExtension=.05;
    if(mode==='inhibited') a.fang.toxinLoad=1;
    const group=[a.victim,a.attacker,rear];
    a.step(mode==='reversed'?group.reverse():group,mode==='rock'?{rocks:[{x:81.2,y:40,radius:.1}]}:null,
      mode==='old'?182:LINK_RULES);
    assert.equal(a.hits.length,Number(mode==='closed'||mode==='reversed'),mode);
    assert.equal(rear.creatureEnergy<20,mode==='open'||mode==='nearer',mode);
  }
});

test('coincident spans use stable body order and detached links stop shielding',()=>{
  for (const reverse of [false,true]) for (const detached of [false,true]) {
    const a=setup(), b=setup();
    b.victim.id=4;
    a.edge.detached=detached;
    const group=[a.attacker,a.victim,b.victim];
    a.step(reverse?group.reverse():group);
    assert.equal(a.hits.length,1);
    assert.equal(a.hits[0].s,detached?b.edge:a.edge);
  }
});

test('reusing population slots refreshes disks, tooth indices and spring bounds across seams',()=>{
  const pass=new FangPass();
  for (const seam of [true,false]) for (const mode of ['bare','bud','far','reversed','detached','bare']) {
    // Give each strike a fresh target. Only the geometry scratch space
    // outlives a hit, so damage to the previous victim cannot mask a miss.
    const {attacker,fang,victim,edge,hits,grid}=setup({seam,distance:mode==='far'?2.8:1.8});
    if (mode==='bud') victim.massPoints.push(cell(fang.pos.x+1.7-(seam?600:0),40));
    if (mode==='reversed') attacker.massPoints.reverse();
    if (mode==='detached') edge.detached=true;
    pass.finish([attacker,victim],cfg,grid);
    const hit = mode==='bare' || mode==='reversed';
    assert.equal(hits.length,Number(hit),mode);
    if (hit) {
      assert.equal(hits[0].s,edge);
      assert.equal(hits[0].f,fang);
    }
  }
});

test('first contact agrees with numerical distance to the finite segment at arbitrary angles',()=>{
  const rand=mulberry32(103);
  const randomPoint=()=>({pos:{x:9*rand()-4,y:9*rand()-4},radius:.5+rand()});
  let links=0;
  for(let i=0;i<1200;i++) {
    const a=randomPoint(), b=randomPoint(), edge={p1:a,p2:b,girth:rand()}, victim={springs:[edge],id:2};
    const theta=2*Math.PI*rand(), ux=Math.cos(theta), uy=Math.sin(theta), tip=.1+.6*rand();
    const tooth={ux,uy,tip,length:2,item:null,first:Infinity};
    for(const [j,p] of [a,b].entries()) {
      const {x,y}=p.pos;
      considerSurface(tooth,{pointRef:p,bodyRef:victim,originalIndex:j},x,y,x*x+y*y,p.radius);
    }
    const dx=b.pos.x-a.pos.x, dy=b.pos.y-a.pos.y;
    function gap(travel) {
      const x=travel*ux-a.pos.x, y=travel*uy-a.pos.y;
      const t=Math.min(1,Math.max(0,(x*dx+y*dy)/(dx*dx+dy*dy)));
      return Math.hypot(x-dx*t,y-dy*t)-tip-linkRadius(edge);
    }
    if(tooth.first<0 || gap(0)<1e-8) continue;
    // The distance to a segment is convex. Find its minimum then
    // bisect the approaching side for first tangency.
    let lo=0, hi=tooth.length, expected=tooth.first;
    for(let j=0;j<55;j++) {
      const l=(2*lo+hi)/3, h=(lo+2*hi)/3;
      if(gap(l)<gap(h)) hi=h; else lo=l;
    }
    if(gap(hi)<0) {
      lo=0;
      for(let j=0;j<52;j++) {
        const mid=(lo+hi)/2;
        if(gap(mid)<=0) hi=mid; else lo=mid;
      }
      expected=Math.min(expected,hi);
    }
    considerLinks(tooth,{},victim,0,0);
    if(tooth.item?.link) links++;
    if(expected===Infinity) assert.equal(tooth.first,Infinity);
    else close(tooth.first,expected);
  }
  assert.ok(links>75);
});

test('an intervening link frees an embedded fang without redirecting its pull or hitting twice',()=>{
  const a=setup(), behind=body(3,cell(82.95));
  a.fang.embedded={id:behind.id,site:behind.massPoints[0].policyOrigin};
  const group=[a.attacker,behind,a.victim];
  a.step(group);
  assert.equal(a.fang.embedded,undefined);
  assert.equal(a.hits.length,0);
  close(behind.creatureEnergy,20);
  a.step(group);
  assert.equal(a.hits.length,1);
  close(behind.creatureEnergy,20);
});

test('a link cut all the way through cannot transmit a second impulse in the same pose',()=>{
  const a=setup({thorn:true,speed:.6}), b=setup({thorn:true,speed:.6});
  b.attacker.id=4;
  a.step([b.attacker,a.attacker,a.victim]);
  assert.equal(a.hits.length,1);
  assert.equal(a.hits[0].a,a.attacker);
  close(a.edge.fray,1);
  close(b.fang.pos.x-b.fang.prevPos.x,.6);
});

test('a thorn only punctures when moving and shares one venom dose between the two endpoints',()=>{
  for(const speed of [0,-.2,.2]) {
    const a=setup({speed,thorn:true,offset:3});
    Object.assign(a.fang,{venom:.7,venomStock:.7});
    a.step();
    close(a.attacker.energyCostFromPredatorNodes,0);
    close(a.attacker.energyGainedFromPredation,0);
    assert.equal(a.hits.length,speed>0?1:0);
    if(speed<=0) {close(a.fang.venomStock,.7); continue;}
    const {p1,p2,cutAt}=a.edge;
    close(cutAt,.75);
    assert.ok(p1.venomLoad>0 && a.edge.fray>0);
    close(p1.venomLoad*3,p2.venomLoad);
    close(p1.venomLoad+p2.venomLoad,.7-a.fang.venomStock);
  }
});

test('a worn coat stops the point, costs energy to renew and cannot be repaired from empty endpoints',()=>{
  const a=setup({speed:.08,thorn:true,armor:1});
  Object.assign(a.fang,{venom:.7,venomStock:.7});
  a.step();
  const {edge,victim,grid}=a;
  assert.ok(edge.coat>0 && edge.coat<1 && a.fang.fouling>0);
  close(a.fang.venomStock,.7);
  assert.ok(victim.massPoints.every(p=>!p.venomLoad));
  assert.equal(edge.fray,undefined);
  close(edge.cutAt,.5);
  const left=edge.coat;
  advanceWounds(victim,1/60);
  close(edge.coat,left);
  grid.surfaceTick+=50;
  edge.p1.localReserve=edge.p2.localReserve=0;
  advanceWounds(victim,1/60);
  close(edge.coat,left);
  edge.p2.localReserve=40;
  advanceWounds(victim,1/60);
  assert.ok(edge.coat>left && victim.creatureEnergy<40);
  close(edge.p2.localReserve,victim.creatureEnergy);
});

test('the same work cuts a narrow shaft more deeply and only nearby wounds combine',()=>{
  const slice=girth=>{
    const {edge,victim,grid}=setup({girth});
    const load={cutWork:.003,width:.5};
    woundSpan(victim,edge,.25,load,grid);
    const first=edge.fray;
    woundSpan(victim,edge,.75,load,grid);
    close(edge.fray,first);
    woundSpan(victim,edge,.25,load,grid);
    close(edge.fray,2*first);
    return edge.fray;
  };
  assert.ok(slice(.25)>slice(1));
});

test('a through-cut severs a relaxed brace exactly once and an alternate route retains both endpoints',()=>{
  const a=setup({thorn:true,speed:.6});
  const {edge,victim,grid}=a, c=cell(86,40);
  victim.massPoints.push(c);
  victim.springs.push(link(edge.p1,c),link(edge.p2,c));
  victim.creatureEnergy+=20;
  victim.initializeBrain=()=>{};
  a.step();
  close(edge.fray,1);
  assert.equal(advanceWounds(victim,1/60),edge);
  const result=severSpring(victim,edge,{spatialGrid:grid},cfg);
  assert.equal(result.removed.size,0);
  assert.equal(victim.springs.length,2);
  assert.equal(severSpring(victim,edge,{spatialGrid:grid},cfg),null);
  close(victim.creatureEnergy,60);
});

test('a folded limb can hit its own span and controls can suppress the cut without suppressing recoil',()=>{
  for(const protect of [false,true]) {
    const a=setup({thorn:true,speed:.15});
    a.attacker.massPoints.push(...a.victim.massPoints);
    a.attacker.springs.push(a.edge,link(a.edge.p1,a.attacker.massPoints[1]));
    a.attacker.creatureEnergy=80;
    if(protect) a.grid.omitLinkCut=()=>true;
    a.step([a.attacker]);
    assert.equal(a.hits.length,1);
    assert.equal(a.hits[0].a,a.hits[0].b);
    assert.ok(a.hits[0].l.impulse>0);
    assert.equal(a.edge.fray>0,!protect);
    close(a.attacker.creatureEnergy,80);
  }
});

test('bare spans supply a meal in proportion to the bite position, including across a seam',()=>{
  for (const seam of [false,true]) for (const offset of [-3,0,3]) {
    const {grid,attacker,victim,edge,fang,step}=setup({offset,seam});
    const calls=[];
    grid.observeLinkBite=(a,b,f,s,n,t)=>calls.push({a,b,f,s,n,t});
    step(undefined,undefined,219);
    assert.equal(calls.length,1);
    const {a,b,f,s,n,t}=calls[0];
    assert.ok(a===attacker && b===victim && f===fang && s===edge && n>0);
    close(t,(offset+6)/12);
    close(edge.p1.localReserve,20-n*(1-t));
    close(edge.p2.localReserve,20-n*t);
    close(victim.creatureEnergy,40-n);
    close(attacker.energyGainedFromPredation,n);
    const cost=attacker.energyCostFromPredatorNodes;
    close(attacker.creatureEnergy,40+n-cost);
    close(fang.localReserve,20+n-cost);
  }
});

test('a feeding span spends only available endpoint energy and opening room',()=>{
  const {step,attacker,victim,edge,grid}=setup();
  let opening;
  grid.fangSurvey={pose(){},contact(){opening=edge.p1.localReserve;}};
  attacker.currentMaxEnergy=40.2;
  edge.p1.localReserve=0;
  victim.creatureEnergy=20;
  step(undefined,undefined,219);
  close(attacker.energyGainedFromPredation,.2);
  close(edge.p1.localReserve,.99*opening);
  close(edge.p2.localReserve,19.8-.99*opening);
  close(victim.creatureEnergy,19.8);
});

test('two attackers cannot double-spend the same segment or use energy from remote cells',()=>{
  const a=setup({offset:-2}), b=setup({offset:2});
  b.attacker.id=3;
  a.victim.massPoints.push(cell(120));
  a.edge.p1.localReserve=.2;
  a.edge.p2.localReserve=.1;
  a.victim.creatureEnergy=20.3;
  a.grid.omitLinkCut=()=>true;
  a.step([a.attacker,b.attacker,a.victim],undefined,219);
  const paid=a.attacker.energyGainedFromPredation+b.attacker.energyGainedFromPredation;
  assert.ok(a.attacker.energyGainedFromPredation>0 && b.attacker.energyGainedFromPredation>0);
  assert.ok(paid<=.3);
  close(a.victim.creatureEnergy,20.3-paid);
  close(a.edge.p1.localReserve+a.edge.p2.localReserve,.3-paid);
  close(a.victim.massPoints[2].localReserve,20);
});

test('span bites respect armor, thorns, self, kin, depleted tissue, a full attacker and prior rules',()=>{
  for (const mode of ['armor','thorn','self','kin','empty','full','old','broken','disabled']) {
    const a=setup({thorn:mode==='thorn',armor:mode==='armor'?1:0});
    const {attacker,fang,victim,edge}=a;
    if (mode==='self') {
      attacker.massPoints.push(...victim.massPoints);
      attacker.springs.push(edge,link(edge.p1,attacker.massPoints[1]));
      attacker.creatureEnergy=80;
    }
    if (mode==='armor') a.grid.omitBitePressure=()=>true;
    if (mode==='kin') { fang.spareKin=true; victim.parentBodyId=attacker.id; }
    if (mode==='empty') victim.creatureEnergy=edge.p1.localReserve=edge.p2.localReserve=0;
    if (mode==='full') attacker.currentMaxEnergy=attacker.creatureEnergy;
    if (mode==='disabled') fang.localPower=0;
    if (mode==='broken') edge.fray=1;
    a.step(mode==='self'?[attacker]:undefined,undefined,mode==='old'?218:219);
    assert.equal(attacker.energyGainedFromPredation,0,mode);
    if (mode==='armor') assert.ok((edge.coat??edge.armor)>0);
  }
});

test('a stationary fang keeps feeding through a bare link until depleted, without cutting or fresh impacts',()=>{
  const {step,attacker,edge,victim,grid}=setup();
  grid.omitBitePressure=()=>true;
  const meals=[];
  grid.observeLinkBite=(a,b,f,s,n)=>meals.push(n);
  for (let i=0;i<67;i++) {
    grid.surfaceTick++;
    step(undefined,undefined,219);
  }
  assert.ok(meals.length>40 && meals[0]>meals.at(-1));
  assert.ok(victim.creatureEnergy>=0 && victim.creatureEnergy<.001);
  assert.equal(edge.fray??0,0);
  close(edge.p1.localReserve+edge.p2.localReserve,victim.creatureEnergy);
  close(attacker.creatureEnergy+victim.creatureEnergy,80);
  close(meals.reduce((a,b)=>a+b,0),attacker.energyGainedFromPredation);
});

test('a held bite draws more through thicker, better connected or less damaged links',()=>{
  function sample(girth,conductivity,fray) {
    const {step,edge,grid,attacker}=setup({girth});
    Object.assign(edge,{conductivity,fray});
    grid.omitBitePressure=()=>true;
    step(undefined,undefined,219);
    return attacker.energyGainedFromPredation;
  }
  const base=sample(.5,.5,0);
  assert.ok(base>sample(.1,.5,0) && base>sample(.5,.1,0));
  close(sample(.5,.5,.5),base/2);
});
