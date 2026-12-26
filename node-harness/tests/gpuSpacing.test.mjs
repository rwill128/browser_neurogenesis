import test from 'node:test';
import assert from 'node:assert/strict';
import { createResidentBasin, spreadTiles, WATER_SCALE } from '../../sim-server/public/observatory/gpuSpacing.mjs';
import { foodVents } from '../../sim-server/public/observatory/foodVents.mjs';
import { planktonFlux } from '../../sim-server/public/observatory/foodLight.mjs';

const mod = (x,n) => (x%n+n)%n;
const index = (x,y,n) => mod(y,n)*n+mod(x,n);

test('the channel through deep water widens both ways around a pair of intact shelves', () => {
  const n=192, side=n*WATER_SCALE, depth=new Float32Array(n*n).fill(1);
  // The first shelf straddles both world seams.
  const centers=[0,n/2];
  function shelves(visit) {
    for(const c of centers) for(let y=-16;y<=16;y++) for(let x=-16;x<=16;x++)
      visit(c,x,y,index(c+x,c+y,n));
  }
  shelves((c,x,y,i)=>{depth[i]=0;});
  const to=spreadTiles(depth,n);
  shelves((c,x,y,i)=>{
    const k=to[index(c,c,n)];
    assert.equal(to[i],index(k%side+x,Math.floor(k/side)+y,side));
  });
  const [a,b]=centers.map(c=>to[index(c,c,n)]);
  for(const delta of [a%side-b%side,Math.floor(a/side)-Math.floor(b/side)])
    assert.ok(Math.min(mod(delta,side),mod(-delta,side))>n/2);
});

for(const habitat of ['tidelands','archipelago']) {
  test(habitat+' adds empty ocean without changing tile size, resources or starting bodies', async t=>{
    const settings={habitat,seed:1321,scale:4,gpu:false,controller:'genetic',dyes:false};
    const base=await createResidentBasin({...settings,wide:false});
    t.after(()=>base.dispose());
    const world=await createResidentBasin(settings);
    t.after(()=>world.dispose());
    const {n,to,flux,vents}=world.spacing, side=world.fieldSize;
    const {scaleX:sx,scaleY:sy}=base.fluid;
    assert.equal(n,base.fieldSize);
    assert.equal(side,n*WATER_SCALE);
    assert.equal(world.width,base.width*WATER_SCALE);
    assert.equal(world.height,base.height*WATER_SCALE);
    assert.deepEqual([world.fluid.scaleX,world.fluid.scaleY],[sx,sy]);
    assert.deepEqual([world.tick,world.area],[base.tick,base.area]);
    assert.ok(world.fluid.periodic);
    const source=planktonFlux(base.seed,base.fluid,base.state.depthField,base.targetNutrients);
    const occupied=new Uint8Array(side*side);
    assert.equal(to.length,n*n);
    for(let i=0;i<n*n;i++){
      const j=to[i];
      assert.equal(occupied[j],0); // also catches out-of-range addresses
      occupied[j]=1;
      for(const key of ['depthField','lightField','nutrientField']) assert.equal(world.state[key][j],base.state[key][i]);
      assert.equal(world.targetNutrients[j],base.targetNutrients[i]);
      assert.equal(world.fluid.climate.delayAtIndex(j),base.fluid.climate.delayAtIndex(i));
      assert.equal(world.fluid.land?.[j],base.fluid.land?.[i]);
      assert.equal(world.fluid.elevation?.[j],base.fluid.elevation?.[i]);
      assert.equal(flux[i],Math.fround(source((i%n+.5)*sx,(Math.floor(i/n)+.5)*sy)));
    }
    for(let j=0;j<occupied.length;j++) if(!occupied[j]){
      assert.equal(world.state.depthField[j],1);
      assert.equal(world.fluid.land?.[j]??0,0);
      assert.equal(world.state.lightField[j],0);
      assert.equal(world.state.nutrientField[j],0);
      assert.equal(world.targetNutrients[j],0);
    }
    function moved(a,b,anchor=a) {
      const x=Math.floor(anchor.x/sx),y=Math.floor(anchor.y/sy),j=to[index(x,y,n)];
      assert.ok(Math.abs(b.x-a.x-(j%side-x)*sx)<1e-8);
      assert.ok(Math.abs(b.y-a.y-(Math.floor(j/side)-y)*sy)<1e-8);
    }
    function pairs(before,after,check) {
      assert.equal(after.length,before.length);
      before.forEach((a,i)=>check(a,after[i]));
    }
    pairs(base.rocks,world.rocks,moved);
    pairs(foodVents(base),vents,moved);
    pairs(base.regions.currents,world.regions.currents,(a,b)=>assert.equal(b.gy*side+b.gx,to[a.gy*n+a.gx]));
    pairs(base.state.particles,world.state.particles,(a,b)=>{
      moved(a.pos,b.pos);
      assert.equal(b.planktonEnergy,a.planktonEnergy);
    });
    pairs(base.population,world.population,(a,b)=>{
      const center=a.getAveragePosition();
      pairs(a.massPoints,b.massPoints,(p,q)=>{
        moved(p.pos,q.pos,center);
        moved(p.prevPos,q.prevPos,center);
        assert.equal(q.radius,p.radius);
      });
    });
  });
}
