import { formColor } from './pigment.mjs';
import { compactLinkColor } from './linkDraw.mjs';
import { linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { bodyViewShader } from './gpuBodyShader.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';
import { DIGESTER } from './gpuDigestion.mjs';
import { SWIVEL } from './gpuSwivel.mjs';
import { seedRadius } from './gpuSeeds.mjs';

// The device owns motion, birth slots and reserves. JS supplies the opening
// pigments, including those of dormant cells, once per world.
function rgba(hex, w) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, w];
}

function terrainPixels(world, side) {
  const { land, elevation } = world.fluid;
  const depth = world.state.depthField;
  const pixels = new Uint8ClampedArray(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    pixels[i * 4] = (depth?.[i] ?? .5) * 255;
    if (land) {
      pixels[i * 4 + 1] = land[i] * 255;
      pixels[i * 4 + 2] = (1 + elevation[i]) * 127.5;
    }
  }
  if (world.spacing) {
    // Feather the seabed tint where a new channel drops abruptly to
    // deep water. Only the red texture channel is filtered. Leave the
    // simulation, coastline mask and elevation untouched.
    const scratch = new Uint8Array(side * side);
    for (let pass=0; pass<2; pass++) {
      for (let y=0; y<side; y++) {
        const row=y*side;
        let sum=0;
        for (let x=-2; x<2; x++) sum+=pixels[4*(row+(side+x)%side)];
        for (let x=0; x<side; x++) {
          sum+=pixels[4*(row+(x+2)%side)];
          scratch[row+x]=Math.round(sum/5);
          sum-=pixels[4*(row+(side+x-2)%side)];
        }
      }
      for (let y=0; y<side; y++) {
        const rows=[-2,-1,0,1,2].map(d=>((side+y+d)%side)*side);
        for (let x=0; x<side; x++)
          pixels[4*(y*side+x)]=(scratch[rows[0]+x]+scratch[rows[1]+x]+scratch[rows[2]+x]+
                                scratch[rows[3]+x]+scratch[rows[4]+x])/5;
      }
    }
  }
  return pixels;
}

export async function createGpuBodyView(scene, canvas) {
  const { device, world, points, links, bodies, width, height, fieldSize: side, fangView } = scene;
  const cellCount = scene.capacity ?? points.length, linkCount = scene.edgeCapacity ?? links.length;
  const context = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  const module = device.createShaderModule({ label:'Living basin', code:bodyViewShader });
  const blend = {
    color:{ srcFactor:'src-alpha', dstFactor:'one-minus-src-alpha' },
    alpha:{ srcFactor:'one', dstFactor:'one-minus-src-alpha' },
  };
  // Entry-point specific layouts keep the number of storage bindings per
  // stage small. E.g. drawing plankton requires only food and the camera.
  function layer(name, count, slots, fragment=name) {
    return device.createRenderPipelineAsync({
      label:name, layout:'auto',
      vertex:{ module, entryPoint:name+'Vertex' },
      fragment:{ module, entryPoint:fragment+'Fragment', targets:[{ format, blend:name==='sea' ? undefined : blend }] },
      primitive:{ topology:'triangle-strip' },
    }).then(pipeline => ({ name, pipeline, count, slots }));
  }
  const showBites = !!(fangView?.events && scene.clock);
  const layers = await Promise.all([
    layer('sea', 1, [9,10,11,22]),
    layer('reef', world.rocks.length, [7]),
    layer('plankton', scene.food.size / 16, [8,13]),
    layer('strand', linkCount, [1,2,3,5,6,23,26]),
    layer('membrane', cellCount, [1,2,3,4]),
    layer('tooth', fangView?.count ?? 0, [1,2,3,12]),
    layer('organ', cellCount, [1,2,3,4,21,23,24,25]),
    layer('seed', scene.seeds ? scene.bodyCapacity : 0, [27]),
    layer('bite', showBites ? cellCount : 0, [1,2,3,16,17,20]),
    layer('focusBite', showBites ? cellCount : 0, [1,2,3,16,17], 'bite'),
    layer('veil', 1, []),
  ]);
  const compactor = await device.createComputePipelineAsync({
    label:'Visible plankton', layout:'auto', compute:{module,entryPoint:'listFood'},
  });
  const owned = [];
  function allocate(label, size, usage) {
    const buffer = device.createBuffer({ label, size, usage:usage | GPUBufferUsage.COPY_DST });
    owned.push(buffer);
    return buffer;
  }
  function table(label, rows, at, capacity) {
    const data = new Float32Array(Math.max(1, rows.length) * 4);
    for (let i = 0; i < rows.length; i++) data.set(at(rows[i], i), i * 4);
    // Mutable colors must travel with the rest of a saved GPU world.
    const buffer = scene.dynamic && capacity!==undefined ? scene.storage(label, Math.max(1,capacity)*16)
      : allocate(label, data.byteLength, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }
  const relief = device.createTexture({
    label:'Seabed and shore', size:[side,side], format:'rgba8unorm',
    usage:GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  owned.push(relief);
  device.queue.writeTexture({ texture:relief }, terrainPixels(world,side), { bytesPerRow:side*4 }, [side,side]);
  const params = new Float32Array(20);
  params[16] = seedRadius(scene);
  const selection = new Uint32Array(params.buffer,17*4,2);
  const camera = allocate('View', params.byteLength, GPUBufferUsage.UNIFORM);
  const foodList = allocate('Visible food indices',scene.food.size,GPUBufferUsage.STORAGE);
  const drawFood = allocate('Food draw command',16,GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT);
  device.queue.writeBuffer(drawFood,0,new Uint32Array([4,0,0,0]));
  const compact = device.createBindGroup({
    layout:compactor.getBindGroupLayout(0),
    entries:[camera,scene.food,drawFood,foodList].map((buffer,i)=>({
      binding:[0,8,14,15][i],resource:{buffer},
    })),
  });
  let listBites, biteGroup, marks, drawBites;
  if (showBites) {
    listBites = await device.createComputePipelineAsync({
      label:'Recent bite marks',layout:'auto',compute:{module,entryPoint:'listBites'},
    });
    marks = allocate('Marked cells',4*cellCount,GPUBufferUsage.STORAGE);
    drawBites = allocate('Bite draw command',16,GPUBufferUsage.STORAGE | GPUBufferUsage.INDIRECT);
    device.queue.writeBuffer(drawBites,0,new Uint32Array([4,0,0,0]));
    biteGroup = device.createBindGroup({
      layout:listBites.getBindGroupLayout(0),
      entries:[camera,scene.live,fangView.events,scene.clock,drawBites,marks].map((buffer,i)=>({
        binding:[0,3,16,17,18,19][i],resource:{buffer},
      })),
    });
  }
  const pigments = bodies.flatMap(b => Array(b.massPoints.length).fill(formColor(b)));
  const cells = table('Cell identity', points, (p,i) => {
    const organ = p.nodeType===0 && p.thorn ? -1 : p.nodeType;
    // -1 … 14 are the organ codes. Reserve an offset for parts
    // that first appear during a later developmental stage.
    return rgba(pigments[i], organ+(p.gpuBud ? 16 : 0));
  }, cellCount);
  const strands = table('Strand tissue', links, ({ a,b,spring }) =>
    rgba(compactLinkColor(spring) ?? pigments[a], linkRadius(spring, points[a].radius, points[b].radius)), linkCount);
  // Abandoned slots immediately vanish via live.z and empty edge endpoints.
  // The next birth overwrites all the reused slots, including future buds.
  // A graft can join disks of different sizes from its donor's. Recover
  // the width used by the collision solver when constructing the new span.
  const contactData = scene.tracked?.get('contacts body motion');
  const geometry = contactData ? [scene.edges,scene.traits,contactData] : [];
  if (scene.dynamic) await scene.onSpawn('Inherited cell and link pigments',[cells,strands,...geometry], /* wgsl */`
    @group(0) @binding(1) var<storage,read_write> pigments:array<vec4f>;
    @group(0) @binding(2) var<storage,read_write> tissue:array<vec4f>;
    ${contactData ? `
    @group(0) @binding(3) var<storage> edges:array<vec4f>;
    @group(0) @binding(4) var<storage> traits:array<vec4f>;
    @group(0) @binding(5) var<storage> contacts:array<vec4f>;` : ''}
    fn spawn(job:Birth) {
      // Preserve the donor's organ code. The +32 marker differs from
      // +16 for postnatal growth, and survives repeated duplication.
      for (var j=0u; j<job.n; j++) {
        var cell = pigments[sourcePoint(job,j)];
        let organ=sourceTissue(job,j);
        if(organ!=sourcePoint(job,j)){
          let base=16.*floor((cell.w+1.)/16.);
          cell.w=base+(pigments[organ].w+1.)%16.-1.;
        }
        if (isBlueBirth(job,j)) { cell.w = ${BLUE_ARMOR}.; }
        if (isVioletBirth(job,j)) { cell.w = ${VIOLET_POISON}.; }
        if (isNewGut(job,j)) { cell.w = 16.*floor((cell.w+1.)/16.)+${DIGESTER}.; }
        if (isNewSwivel(job,j)) { cell.w = 16.*floor((cell.w+1.)/16.)+${SWIVEL}.; }
        if (isNewPoint(job,j)) { cell.w = 31. + (cell.w+1.)%16.; }
        pigments[job.dst+j] = cell;
      }
      for (var k=0u; k<job.links; k++) {
        var strand = tissue[sourceEdge(job,k)];
        ${contactData ? `
        if (isNewEdge(job,k) || (job.graft.w==3u && k+1u==job.links)) {
          let ends=vec2u(edges[job.edgeDst+k].xy);
          let girth=contacts[${scene.bodyCapacity+world.rocks.length}u+job.edgeDst+k].x;
          strand.w=-girth*min(traits[ends.x].x,traits[ends.y].x);
        }` : `
        if (isNewEdge(job,k)) { strand.w = -abs(strand.w); }
        `}
        tissue[job.edgeDst+k] = strand;
      }
    }
  `);
  const bindings = [
    camera, scene.positions, scene.traits, scene.live, cells, scene.edges, strands,
    table('Reefs', world.rocks, r => [r.x, r.y, r.radius, +!!r.fixed]),
    scene.food, scene.flow, relief.createView(),
    device.createSampler({ magFilter:'linear', minFilter:'linear', addressModeU:'repeat', addressModeV:'repeat' }),
    fangView?.sites,foodList,
  ];
  // Bindings 14 and 15 belong to the food compaction pass.
  bindings[16] = fangView?.events;
  bindings[17] = scene.clock;
  bindings[20] = marks;
  // Isolated rendering fixtures can omit the food stage. An offset of
  // zero keeps those organs empty without allocating a dummy arena.
  const digestion = scene.tracked?.get('Digestion');
  const gutStart = digestion ? 14*(scene.bodyCapacity ?? bodies.length) : 0;
  bindings[21] = digestion ?? scene.live;
  // Like digestion, isolated rendering fixtures may omit one or both
  // stages. Never infer which leaf emits from dye in the water around it.
  const leafStart = scene.metabolism ? scene.bodyCapacity : 0;
  bindings[22] = scene.green ?? scene.flow;
  bindings[23] = scene.metabolism ?? scene.live;
  bindings[24] = scene.swivels ?? scene.live;
  // Physics headers already own the body spans. The lifecycle records
  // aren't allocated until after the renderer registers its birth hook.
  bindings[25] = scene.headers ?? scene.live;
  bindings[26] = scene.extensors ?? scene.live;
  bindings[27] = scene.seeds;
  for (const layer of layers) {
    if (!layer.count) continue;
    layer.group = device.createBindGroup({
      layout:layer.pipeline.getBindGroupLayout(0),
      entries:[0,...layer.slots].map(binding => ({
        binding, resource:binding===10 || binding===11 ? bindings[binding] : { buffer:bindings[binding] },
      })),
    });
  }
  if(!scene.rebuilding)context.configure({ device, format, alphaMode:'opaque' });
  return {
    encode(encoder, { x, y, zoom, focus, seed }) {
      const w = canvas.width, h = canvas.height;
      const scale = zoom * w / (canvas.clientWidth || w);
      // One period at most, centered on the camera. A close view needs
      // only the nearest image. Near Fit allow clipped seam-crossing
      // primitives to appear on the opposite edge as well.
      const nx = width * scale < w + 256 * scale + 8 ? 2 : 1;
      const ny = height * scale < h + 256 * scale + 8 ? 2 : 1;
      if (params[0] !== Math.fround(x) || params[1] !== Math.fround(y) ||
          params[2] !== w || params[3] !== h || params[6] !== Math.fround(scale) ||
          params[8] !== nx || params[9] !== ny ||
          selection[0] !== (seed ? seed.slot+1 : 0) || selection[1] !== (seed?.released ?? 0)) {
        params.set([x,y,w,h,width,height,scale,side,nx,ny,fangView?.first ?? 0,gutStart,
          +!!scene.green,leafStart,+!!(scene.swivels && scene.headers),+!!scene.extensors]);
        selection.set([seed ? seed.slot+1 : 0, seed?.released ?? 0]);
        device.queue.writeBuffer(camera, 0, params);
      }
      encoder.clearBuffer(drawFood,4,4);
      if (showBites) encoder.clearBuffer(drawBites,4,4);
      const compute = encoder.beginComputePass();
      compute.setPipeline(compactor);
      compute.setBindGroup(0,compact);
      compute.dispatchWorkgroups(Math.ceil(scene.food.size/(16*128)));
      if (showBites) {
        compute.setPipeline(listBites);
        compute.setBindGroup(0,biteGroup);
        compute.dispatchWorkgroups(Math.ceil(cellCount/128));
      }
      compute.end();
      const pass = encoder.beginRenderPass({
        label:'Living basin',
        colorAttachments:[{
          view:context.getCurrentTexture().createView(), loadOp:'clear', storeOp:'store',
          clearValue:[.008,.016,.032,1],
        }],
      });
      const sw = Math.min(w, Math.round(width * scale)), sh = Math.min(h, Math.round(height * scale));
      pass.setScissorRect((w-sw)>>1, (h-sh)>>1, sw, sh);
      for (const { name, pipeline, count, group } of layers) {
        if (!count || name==='focusBite' || name==='veil' && !focus) continue;
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, group);
        if (name==='plankton') pass.drawIndirect(drawFood,0);
        else if (name==='bite') pass.drawIndirect(drawBites,0);
        else pass.draw(4, count * (name==='sea' || name==='veil' ? 1 : nx * ny));
      }
      // Only at a completed pause. In a dynamic world each cell owns
      // one tooth slot, and each body owns contiguous cells and strands.
      if (focus) for (const { name, pipeline, count, group } of layers) {
        if (!count || name==='sea' || name==='reef' || name==='plankton' || name==='seed' || name==='veil' || name==='bite') continue;
        const k = name==='strand' ? 2 : 0;
        pass.setPipeline(pipeline);
        pass.setBindGroup(0,group);
        pass.draw(4,focus[k+1]*nx*ny,0,focus[k]*nx*ny);
      }
      pass.end();
    },
    destroy(keepCanvas) {
      for (const resource of owned) resource.destroy();
      if(!keepCanvas)context.unconfigure();
    },
  };
}
