import { formColor } from './pigment.mjs';
import { compactLinkColor } from './linkDraw.mjs';
import { linkRadius } from '../full-sim/js/engine/linkTissue.mjs';
import { bodyViewShader } from './gpuBodyShader.mjs';

// The device owns motion and reserves. Build the immutable visual attributes
// once for this topology. Camera changes and subsequent frames do not visit
// the population or move its geometry through JS.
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
  return pixels;
}

export async function createGpuBodyView(scene, canvas) {
  const { device, world, points, links, bodies, width, height, fieldSize: side, fangView } = scene;
  const context = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  const module = device.createShaderModule({ label:'Living basin', code:bodyViewShader });
  const blend = {
    color:{ srcFactor:'src-alpha', dstFactor:'one-minus-src-alpha' },
    alpha:{ srcFactor:'one', dstFactor:'one-minus-src-alpha' },
  };
  // Entry-point specific layouts keep the number of storage bindings per
  // stage small. E.g. drawing plankton requires only food and the camera.
  function layer(name, count, slots) {
    return device.createRenderPipelineAsync({
      label:name, layout:'auto',
      vertex:{ module, entryPoint:name+'Vertex' },
      fragment:{ module, entryPoint:name+'Fragment', targets:[{ format, blend:name==='sea' ? undefined : blend }] },
      primitive:{ topology:'triangle-strip' },
    }).then(pipeline => ({ pipeline, count, slots }));
  }
  const layers = await Promise.all([
    layer('sea', 1, [9,10,11]),
    layer('reef', world.rocks.length, [7]),
    layer('plankton', scene.food.size / 16, [8,13]),
    layer('strand', links.length, [1,3,5,6]),
    layer('membrane', points.length, [1,2,3,4]),
    layer('tooth', fangView?.count ?? 0, [1,2,3,12]),
    layer('organ', points.length, [1,2,3,4]),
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
  function table(label, rows, at) {
    const data = new Float32Array(Math.max(1, rows.length) * 4);
    for (let i = 0; i < rows.length; i++) data.set(at(rows[i], i), i * 4);
    const buffer = allocate(label, data.byteLength, GPUBufferUsage.STORAGE);
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }
  const relief = device.createTexture({
    label:'Seabed and shore', size:[side,side], format:'rgba8unorm',
    usage:GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  owned.push(relief);
  device.queue.writeTexture({ texture:relief }, terrainPixels(world,side), { bytesPerRow:side*4 }, [side,side]);
  const params = new Float32Array(12);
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
  const pigments = bodies.flatMap(b => Array(b.massPoints.length).fill(formColor(b)));
  const bindings = [
    camera, scene.positions, scene.traits, scene.live,
    table('Cell identity', points, (p, i) => rgba(pigments[i], p.nodeType===0 && p.thorn ? -1 : p.nodeType)),
    scene.edges,
    table('Strand tissue', links, ({ a, b, spring }) =>
      rgba(compactLinkColor(spring) ?? pigments[a], linkRadius(spring, points[a].radius, points[b].radius))),
    table('Reefs', world.rocks, r => [r.x, r.y, r.radius, +!!r.fixed]),
    scene.food, scene.flow, relief.createView(),
    device.createSampler({ magFilter:'linear', minFilter:'linear', addressModeU:'repeat', addressModeV:'repeat' }),
    fangView?.sites,foodList,
  ];
  for (const layer of layers) {
    if (!layer.count) continue;
    layer.group = device.createBindGroup({
      layout:layer.pipeline.getBindGroupLayout(0),
      entries:[0,...layer.slots].map(binding => ({
        binding, resource:binding===10 || binding===11 ? bindings[binding] : { buffer:bindings[binding] },
      })),
    });
  }
  context.configure({ device, format, alphaMode:'opaque' });
  return {
    encode(encoder, { x, y, zoom }) {
      const w = canvas.width, h = canvas.height;
      const scale = zoom * w / (canvas.clientWidth || w);
      // One period at most, centered on the camera. A close view needs
      // only the nearest image. Near Fit allow clipped seam-crossing
      // primitives to appear on the opposite edge as well.
      const nx = width * scale < w + 256 * scale + 8 ? 2 : 1;
      const ny = height * scale < h + 256 * scale + 8 ? 2 : 1;
      if (params[0] !== Math.fround(x) || params[1] !== Math.fround(y) ||
          params[2] !== w || params[3] !== h || params[6] !== Math.fround(scale) ||
          params[8] !== nx || params[9] !== ny) {
        params.set([x,y,w,h,width,height,scale,side,nx,ny,fangView?.first ?? 0,0]);
        device.queue.writeBuffer(camera, 0, params);
      }
      encoder.clearBuffer(drawFood,4,4);
      const compute = encoder.beginComputePass();
      compute.setPipeline(compactor);
      compute.setBindGroup(0,compact);
      compute.dispatchWorkgroups(Math.ceil(scene.food.size/(16*128)));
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
      for (const { pipeline, count, group } of layers) {
        if (!count) continue;
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, group);
        if (pipeline === layers[2].pipeline) pass.drawIndirect(drawFood,0);
        else pass.draw(4, count * (pipeline === layers[0].pipeline ? 1 : nx * ny));
      }
      pass.end();
    },
    destroy() {
      for (const resource of owned) resource.destroy();
      context.unconfigure();
    },
  };
}
