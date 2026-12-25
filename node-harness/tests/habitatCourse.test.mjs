import test from 'node:test';
import assert from 'node:assert/strict';
import { habitatCourse } from '../../sim-server/public/full-sim/js/classes/habitatCourse.mjs';
import { mixPreference } from '../../sim-server/public/full-sim/js/classes/geneticMotion.mjs';

const near = (a,b) => assert.ok(Math.abs(a-b)<1e-10,a+' != '+b);
const plane = fn => Float64Array.from({length:41*41},(_,k)=>fn(k%41-20,Math.floor(k/41)-20));
const center = {x:123,y:82};
const world = {size:41,scaleX:6,scaleY:4};
const sun = {sunSense:true,sunTarget:1,sunWeight:1};
const water = {waterSense:true,waterTarget:1,waterWeight:1};
const land = {landSense:true,landTarget:1,landWeight:1};
const sample = (g,fluid,c=center,gain=1) => habitatCourse({},g,{...world,...fluid},{globalLightMultiplier:gain},c);

test('habitat steering is local, fades near the target and releases the stroke on flat ground',()=>{
  const fluid = {lightField:plane(x=>.5+x/40)};
  const a=sample(sun,fluid);
  near(a.sun.value,.5);
  near(a.y,0);
  assert.ok(a.x>.9 && a.weight<=1);
  near(sample({...sun,sunTarget:0},fluid).x,-a.x);
  const almost=sample({...sun,sunTarget:.501},fluid);
  assert.ok(almost.x>0 && almost.x<.03);
  const course={x:.8,y:0,keep:.2};
  for (const cue of [sample({...sun,sunTarget:.5},fluid),
    sample({...sun,sunWeight:0},fluid),sample(sun,{lightField:plane(x=>x>9?1:.2)}),
    sample(land,{land:plane(()=>0)}),sample({},fluid),sample(sun,{})]) {
    assert.equal(mixPreference(course,cue),course);
  }
});

test('sunlight changes with regional weather, reef shadows and the global light setting',()=>{
  const fluid={lightField:plane(()=>1),climate:{lightAt:(x,y)=>.5+(y-center.y)/160}};
  const a=sample(sun,fluid,center,.8);
  near(a.sun.value,.4);
  near(a.x,0);
  assert.ok(a.y>0);
  fluid.reefs={light:{transmission:x=>x<center.x?.25:.5}};
  const b=sample(sun,fluid,center,.8);
  near(b.sun.value,.2);
  assert.ok(b.x>0 && b.y>0);
  assert.equal(sample(sun,fluid,center,0).weight,0);
});

test('land and depth use periodic samples and never read a dry patch as shallow sea',()=>{
  const fluid={land:plane(x=>x<0?1:0),depthField:plane(x=>x<0?0:.7)};
  assert.equal(sample(water,fluid,{x:93,y:82}),null);
  const w=sample({...water,waterTarget:0},fluid,{x:135,y:82});
  near(w.water.value,.7);
  near(w.weight,0);
  const edge={x:3,y:2};
  const shore=sample({...land,...water},fluid,edge);
  assert.equal(shore.water,null);
  near(shore.land.value,1);
  const here=sample(land,fluid,{x:243,y:2});
  assert.ok(here.x>0);
  assert.deepEqual(here,sample(land,fluid,{x:-3,y:166}));
  assert.equal(sample(land,{}),null);
  assert.ok(sample(water,{depthField:plane(x=>.5+x/40)}).x>0);
});

test('conflicting axes free the unused share, aligned axes stay within one stroke',()=>{
  const gradient=plane(x=>.5+x/40);
  const fluid={lightField:gradient,depthField:gradient};
  const opposed=sample({...sun,...water,waterTarget:0},fluid);
  near(opposed.sun.x,-opposed.water.x);
  near(opposed.weight,0);
  const both=sample({...sun,...water},fluid);
  near(both.sun.x,.5);
  near(both.water.x,.5);
  near(both.weight,1);
  near(both.x,1);
  const diagonal=sample({...sun,...land},{...fluid,land:plane((x,y)=>.5+y/40)});
  assert.ok(diagonal.x>0 && diagonal.y>0);
  near(Math.hypot(diagonal.x,diagonal.y),1);
});

test('neighbors, feeding and the rhythm retain their relative shares under a habitat correction',()=>{
  const food={x:.75,y:0,keep:.25}, spacing={x:0,y:.4,weight:.4};
  const steer=mixPreference(mixPreference(food,spacing),{x:-.2,y:0,weight:.2});
  near(steer.x,.75*.6*.8-.2);
  near(steer.y,.4*.8);
  near(steer.keep,.25*.6*.8);
});
