import test from 'node:test';
import assert from 'node:assert/strict';
import { startChrome } from '../../scripts/webgpu-world.mjs';

async function exercise(world) {
  const {createScene,readScene}=await import('./observatory/gpuWorld.mjs');
  const {surfaceAim,particleAim,limbPursuit}=await import('./observatory/gpuLimbAim.mjs');
  const {BLUE_ARMOR,VIOLET_POISON}=await import('./observatory/gpuMorphology.mjs');
  const {NodeType:N}=await import('./full-sim/js/classes/constants.js');
  const {SATIATED}=await import('./observatory/gpuPrey.mjs');
  const scene=createScene(world);
  const {device,storage,kernel}=scene;
  const common=`
@group(0) @binding(0) var<storage> pos:array<vec4f>;
@group(0) @binding(1) var<storage> traits:array<vec4f>;
@group(0) @binding(2) var<storage> live:array<vec4f>;
@group(0) @binding(3) var<storage> pattern:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> out:array<vec4f>;
fn image(d:vec2f)->vec2f {return d-100.*floor(d/100.+.5);}`;
  const strike=common+`
@group(0) @binding(5) var<storage> records:array<vec4u>;
@group(0) @binding(6) var<storage> sites:array<vec4f>;
@group(0) @binding(7) var<storage,read_write> pulse:array<atomic<u32>>;
const TEETH=16u;
const KIN=40u;`+limbPursuit({dynamic:true,fangView:{diets:0}})+surfaceAim+`
@compute @workgroup_size(1)
fn main(){
  let prey=chosenPrey(0u);
  out[0]=vec4f(); out[1]=vec4f();
  if(prey==0u){return;}
  let axis=vec2f(1.,0.);
  out[2]=aimSurface(prey-1u,0u,7u,axis,20.,0.,1.,0.,vec4f());
  if(satiated(0u) || !acceptablePrey(0u,prey-1u)){return;}
  out[0]=aimSurface(prey-1u,0u,1u,axis,20.,2.,1.,1.,vec4f(1.,.6,0.,-1.));
  out[1]=aimSurface(prey-1u,0u,1u,axis,20.,0.,1.,0.,vec4f(0.,0.,0.,1.));
}`;
  const forage=common+`
@group(0) @binding(5) var<storage> food:array<vec4f>;
@group(0) @binding(6) var<storage,read_write> foodGrid:array<atomic<u32>>;
@group(0) @binding(7) var<storage> grain:array<f32>;`+particleAim({width:100,height:100})+`
@compute @workgroup_size(1)
fn main(){
  if(live[0].z>0. && pattern[0].z==1.){
    out[3]=aimParticle(0u,1u,vec2f(1.,0.),20.,3.);
  }
}`;
  // Across the seam, two blue cells straddle the direct line to the
  // chloroplast. Only their connecting segment can stop a straight hit.
  const pos=[[98,50],[2,50],[10,50],[4,47],[4,53],[10,40,0,-.25],[10,60,0,-.5],[2,50]];
  const roles=[N.EATER,N.PREDATOR,N.PHOTOSYNTHETIC,BLUE_ARMOR,BLUE_ARMOR,N.EATER,N.PREDATOR,BLUE_ARMOR];
  const sites=new Float32Array(4*48);
  function link(a,b,k){
    sites.set([k,k+1],4*a);
    sites.set([k+1,k+2],4*b);
    sites.set([b-a,0,.3,1,a-b,0,.3,1],4*k);
  }
  link(2,5,8); link(3,4,10);
  for(const i of [1,6]) sites.set([i,2,.3,1],4*(16+3*i));
  const cells=(name,fn)=>storage(name,new Float32Array(roles.flatMap(fn)));
  const out=storage('aim',64);
  const buffers=[cells('pose',(_,i)=>pos[i].length===2?[...pos[i],0,0]:pos[i]),
    cells('geometry',()=>[1,1,1,0]),cells('live',r=>[10,r===BLUE_ARMOR?0:100,1,0]),
    cells('roles',r=>[0,0,r,0]),out];
  const pulse=storage('decision',Uint32Array.of(8,0,0,0,0,0,0,1));
  try{
    const aim=await kernel('Test strike',strike,[...buffers,storage('victim',Uint32Array.of(2,5,0,0)),
      storage('sites',sites),pulse]);
    // The nearer grain was eaten. The second moves one unit per 1/100 s.
    const mouth=await kernel('Test mouth',forage,[...buffers,
      storage('food',Float32Array.of(4,50,1,0,8,50,1,12)),storage('grid',Uint32Array.of(0,0,1,0,2,0)),
      storage('velocity',new Float32Array(20).fill(1,11,12))]);
    async function run(){
      const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
      aim(pass,1); mouth(pass,1); pass.end();
      device.queue.submit([encoder.finish()]);
      return [...(await readScene({device,out},['out'])).out];
    }
    const shielded=await run();
    device.queue.writeBuffer(buffers[2],4*16+8,Float32Array.of(0));
    const clear=await run();
    device.queue.writeBuffer(buffers[0],3*16+4,Float32Array.of(50));
    device.queue.writeBuffer(buffers[3],3*16+8,Float32Array.of(VIOLET_POISON));
    device.queue.writeBuffer(buffers[2],3*16+12,Float32Array.of(-1));
    const venom=await run();
    device.queue.writeBuffer(buffers[3],3*16+8,Float32Array.of(-1));
    device.queue.writeBuffer(buffers[2],3*16,Float32Array.of(10,100,1,0));
    const spine=await run();
    // No armor left. First put a vulnerable cell directly in front of
    // the preferred leaf, then move it aside and restore its ordinary link.
    device.queue.writeBuffer(buffers[3],3*16+8,Float32Array.of(N.SWIMMER));
    const cell=await run();
    device.queue.writeBuffer(buffers[0],3*16+4,Float32Array.of(47));
    device.queue.writeBuffer(buffers[3],4*16+8,Float32Array.of(N.SWIMMER));
    device.queue.writeBuffer(buffers[2],4*16,Float32Array.of(10,100,1,0));
    const strut=await run();
    device.queue.writeBuffer(pulse,4,Uint32Array.of(0x81)); // refused profile
    const refused=await run();
    device.queue.writeBuffer(pulse,0,Uint32Array.of(8|SATIATED,0));
    return {shielded,clear,venom,spine,cell,strut,refused,full:await run()};
  }finally{scene.destroy();}
}

test('GPU limbs seek exposed cells, struts, approaching fangs and remaining food across a seam',{
  skip:process.env.BASIN_TEST_WEBGPU!=='1' && 'Set BASIN_TEST_WEBGPU=1 with Chrome and hardware WebGPU.',
},async t=>{
  const basin=await startChrome({seed:1321,scale:4,habitat:'tidelands',controller:'genetic',
    dyes:false,fieldOrgans:false,spawnEyes:false,planFloorEnabled:false},{intervene:exercise});
  t.after(()=>basin.dispose());
  const {shielded,clear,venom,spine,cell,strut,refused,full}=await basin.intervene();
  for(const protectedPose of [shielded,venom,spine]){
    assert.deepEqual(protectedPose.slice(0,2),[12,-10.5]); // predicted mouth
    assert.equal(protectedPose[3],1);
  }
  assert.deepEqual(clear.slice(0,4),[12,0,11,1]); // exposed leaf
  assert.equal(clear[4],12);
  assert.ok(clear[5]<-1 && clear[5]>-9 && clear[7]===1); // interior of the link
  assert.deepEqual(clear.slice(8,10),[12,10]); // shield faces the fang
  assert.deepEqual(clear.slice(12),[10,5,9,1]); // moving grain
  assert.deepEqual(cell.slice(0,4),[6,0,5,1]); // nearest cell intercepts the ray
  assert.deepEqual(strut.slice(0,2),[6,-3]); // first exposed cap instead of hidden leaf
  assert.deepEqual(strut.slice(4,6),[6,0]); // link-seeking fang sees the strut itself
  assert.ok(Math.abs(strut[6]-5.7)<1e-5 && strut[7]===1);
  assert.deepEqual(full.slice(0,8),Array(8).fill(0));
  assert.deepEqual(full.slice(8),clear.slice(8));
  assert.deepEqual(refused,full);
});
