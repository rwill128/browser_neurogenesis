import { SWIVEL_STORAGE, EXTENSOR_STORAGE } from './gpuSwivel.mjs';
import { packedSizes } from './gpuGrowth.mjs';
import { PREY_STORAGE } from './gpuPrey.mjs';
import { GREEN_FIELD, GREEN_RESPONSE } from './gpuGreen.mjs';
// A GPU save captures persistent device storage at a completed tick. The
// binary layout is private to this version of the preview. The two fluid
// planes belong to the shared water solver, outside the scene allocator.
const magic = new TextEncoder().encode('BASINGPU');
const version = 7; // Seed genes, drifting embryos and dispersal totals
const prefixSize = magic.length + 4 + 32;
const chunkSize = 16 * 1024 * 1024;
const digest = async data => new Uint8Array(await crypto.subtle.digest('SHA-256',data));
const checksum = async data => Array.from(await digest(data),b=>b.toString(16).padStart(2,'0')).join('');
const corrupt = () => new Error('The GPU save is incomplete or damaged.');

function configuration(scene) {
  const { world, width, height, fieldSize, capacity, bodyCapacity, edgeCapacity } = scene;
  const { seed, habitat, scale, rules, bodyScale, controller, planKinds, spawnEyes, dyes, fieldOrgans } = world;
  const { current, food, light, mutation } = world.controls;
  return { seed, habitat, scale, rules, bodyScale, controller, planKinds, spawnEyes, dyes, fieldOrgans,
    current, food, light, mutation, width, height, fieldSize, capacity, bodyCapacity, edgeCapacity };
}

// Keep every device copy four-byte aligned and bound the readback staging
// allocation even when total world storage exceeds maxBufferSize.
function layout(scene,fileVersion=version) {
  const buffers = new Map(scene.tracked);
  if(fileVersion<7){
    buffers.delete(scene.seeds?.label);
    buffers.delete(scene.seedStats?.label);
  }
  if(fileVersion<6){
    buffers.delete(SWIVEL_STORAGE);
    buffers.delete(EXTENSOR_STORAGE);
  }
  if(fileVersion<5){
    buffers.delete(GREEN_FIELD);
    buffers.delete(GREEN_RESPONSE);
  }
  if(fileVersion<4)buffers.delete(PREY_STORAGE);
  const { state, temp } = scene.world.fluid.solver;
  const access = GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST;
  for (const plane of [state,temp]) {
    if (!plane || (plane.usage & access)!==access) continue;
    if (buffers.has(plane.label) && buffers.get(plane.label)!==plane)
      throw new Error('Duplicate GPU plane '+plane.label);
    buffers.set(plane.label,plane);
  }
  const shape = [], chunks = [];
  let total = 0;
  // Shader creation is concurrent. Buffer registration order can differ
  // upon reopening the exact same world in another tab.
  for (const label of [...buffers.keys()].sort()) {
    const buffer = buffers.get(label);
    if ((buffer.usage & access)!==access || buffer.size%4) throw new Error('Cannot copy '+label);
    // Reconstruct the old file boundaries before validating its checksums.
    const bytes=fileVersion===2 && label==='Digestion' ? Math.max(64,56*scene.bodyCapacity) : buffer.size;
    shape.push([label,bytes]);
    for (let at=0;at<bytes;) {
      if (total%chunkSize===0) chunks.push({ size:0, parts:[] });
      const chunk = chunks.at(-1);
      const size = Math.min(bytes-at,chunkSize-chunk.size);
      chunk.parts.push({ buffer, at, size, offset:chunk.size });
      at += size;
      total += size;
      chunk.size += size;
    }
  }
  return { shape,chunks,total };
}

async function readManifest(blob) {
  if (!(blob instanceof Blob) || blob.size<prefixSize) throw new Error('Choose a .basin-gpu file.');
  const prefix = new Uint8Array(await blob.slice(0,prefixSize).arrayBuffer());
  if (magic.some((b,i)=>prefix[i]!==b)) throw new Error('Choose a .basin-gpu file.');
  const length = new DataView(prefix.buffer).getUint32(magic.length,true);
  if (!length || length>1024*1024 || length+prefixSize>blob.size) throw corrupt();
  const header = await blob.slice(prefixSize,prefixSize+length).arrayBuffer();
  if ((await digest(header)).some((b,i)=>prefix[magic.length+4+i]!==b)) throw corrupt();
  let manifest;
  try { manifest = JSON.parse(new TextDecoder().decode(header)); } catch { throw corrupt(); }
  if (manifest?.version===1)
    throw new Error('This save predates changes to inherited anatomy. Use the GPU preview from checkpoint 527 to open it.');
  if (![2,3,4,5,6,version].includes(manifest?.version)) throw new Error('This GPU save uses an unsupported file version.');
  return {manifest,offset:prefixSize+length};
}

function arenaSize(settings) {
  const {capacity,bodyCapacity,edgeCapacity}=settings ?? {};
  return {capacity,bodyCapacity,edgeCapacity};
}

function checkSettings(scene,settings) {
  if (JSON.stringify(settings)!==JSON.stringify({...configuration(scene),...arenaSize(settings)}))
    throw new Error('Use the same seed, habitat, size and body settings as the saved world.');
}

// Choose among the two map layouts and two supported creature sizes.
// Never allocate a basin using arbitrary dimensions from a file. The new
// scene checks every setting, buffer size and checksum before it takes over.
export async function archiveLayout(scene,blob,{width,height,fieldSize}) {
  const {manifest:{settings}}=await readManifest(blob);
  const alternate=settings?.width===width && settings.height===height && settings.fieldSize===fieldSize;
  const bodyScale=settings?.bodyScale;
  if(bodyScale!==1 && bodyScale!==.5)throw corrupt();
  const map=alternate ? {...scene,width,height,fieldSize} : scene;
  checkSettings({...map,world:{...scene.world,bodyScale}},settings);
  return {alternate,bodyScale};
}

// The file can describe a larger or smaller arena than the one currently
// running. Check the header without allocating any replacement GPU buffers.
async function readHeader(scene,blob) {
  const {manifest,offset}=await readManifest(blob);
  const {settings,tick,shape,hashes}=manifest;
  checkSettings(scene,settings);
  const arena=arenaSize(settings);
  const {capacity,bodyCapacity,edgeCapacity}=arena;
  if (!Number.isSafeInteger(tick) || tick<0 || !Array.isArray(shape) || !Array.isArray(hashes) ||
      !Object.values(arena).every(Number.isSafeInteger) || capacity<scene.points.length ||
      bodyCapacity<scene.bodies.length || edgeCapacity<scene.links.length) throw corrupt();

  // A position and a link each occupy one vec4. The graph tables also
  // carry *offsets* as f32, so every stored row must be an exact integer.
  const {maxStorageBufferBindingSize,maxBufferSize}=scene.device.limits;
  const bound=Math.min(maxStorageBufferBindingSize,maxBufferSize);
  const exactRows=2**24;
  const fixed=new Map([
    [scene.positions.label,16*capacity],
    [scene.headers.label,16*bodyCapacity],
    [scene.edges.label,16*Math.max(1,edgeCapacity)],
  ]);
  if(scene.seeds)fixed.set(scene.seeds.label,scene.seeds.size/scene.bodyCapacity*bodyCapacity);
  if(scene.seedStats)fixed.set(scene.seedStats.label,scene.seedStats.size);
  for(const [label,bytes] of packedSizes(scene,arena)) {
    if(bytes>16*exactRows)throw new Error('This GPU cannot address the saved arena.');
    fixed.set(label,bytes);
  }
  let total=0;
  for(const row of shape) {
    if (!Array.isArray(row) || row.length!==2) throw corrupt();
    const [label,bytes]=row;
    if (!Number.isSafeInteger(bytes) || bytes<=0 || bytes%4 ||
        (fixed.has(label) && fixed.get(label)!==bytes)) throw corrupt();
    if (bytes>bound) throw new Error('This GPU cannot address the saved arena.');
    total+=bytes;
  }
  if (Math.max(capacity,bodyCapacity,edgeCapacity)>exactRows || !Number.isSafeInteger(total) ||
      blob.size!==offset+total || hashes.length!==Math.ceil(total/chunkSize) ||
      hashes.some(h=>typeof h!=='string'||!/^[a-f0-9]{64}$/.test(h))) throw corrupt();
  return {manifest,arena,offset};
}

export async function inspectGpuArchive(scene,blob) {
  const {manifest,arena}=await readHeader(scene,blob);
  // Names and their order depend on the format version, not capacity.
  // Validate the exact sizes again against the rebuilt scene on restore.
  const {shape}=layout(scene,manifest.version);
  if (shape.length!==manifest.shape.length || shape.some(([label],i)=>label!==manifest.shape[i][0]))
    throw new Error('The saved GPU buffer layout does not match this simulator.');
  return arena;
}

export function gpuArchive(scene,getTick,setTick) {
  const { device } = scene;
  const current = layout(scene);
  const settings = configuration(scene);
  function checkTick(start) {
    if (getTick()!==start) throw new Error('Pause the world before saving or opening a file.');
  }
  async function save() {
    const {shape,chunks,total}=current;
    const tick = getTick();
    const staging = device.createBuffer({ label:'GPU save readback', size:Math.min(total,chunkSize),
      usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const hashes = [], data = [];
    try {
      for (const chunk of chunks) {
        const encoder = device.createCommandEncoder();
        for (const { buffer,at,size,offset } of chunk.parts)
          encoder.copyBufferToBuffer(buffer,at,staging,offset,size);
        device.queue.submit([encoder.finish()]);
        await staging.mapAsync(GPUMapMode.READ,0,chunk.size);
        const bytes = staging.getMappedRange(0,chunk.size);
        hashes.push(await checksum(bytes));
        data.push(new Blob([bytes]));
        staging.unmap();
        checkTick(tick);
      }
    } finally { staging.destroy(); }
    const header = new TextEncoder().encode(JSON.stringify({version,tick,settings,shape,hashes,swivelFounders:scene.swivelFounders}));
    const prefix = new Uint8Array(prefixSize);
    prefix.set(magic);
    new DataView(prefix.buffer).setUint32(magic.length,header.byteLength,true);
    prefix.set(await digest(header),magic.length+4);
    checkTick(tick);
    return new Blob([prefix,header,...data],{type:'application/octet-stream'});
  }

  async function restore(blob) {
    const start = getTick();
    const header=await readHeader(scene,blob);
    const {manifest}=header;
    const legacy=manifest.version===2;
    if (JSON.stringify(manifest.settings)!==JSON.stringify(settings))
      throw new Error('The saved GPU arena has different dimensions.');
    const {shape,chunks}=manifest.version===version ? current : layout(scene,manifest.version);
    if (JSON.stringify(manifest.shape)!==JSON.stringify(shape))
      throw new Error('The saved GPU buffer layout does not match this simulator.');
    const {tick,hashes}=manifest;

    // Read and check every chunk before the first queue write. Keep those
    // exact bytes until upload so a changed or unreadable file cannot leave
    // half the live world replaced.
    const data = [];
    let offset = header.offset;
    for (const [i,chunk] of chunks.entries()) {
      const bytes = await blob.slice(offset,offset+chunk.size).arrayBuffer();
      if (bytes.byteLength!==chunk.size || await checksum(bytes)!==hashes[i]) throw corrupt();
      const clock = chunk.parts.find(p=>p.buffer===scene.clock && p.at===0);
      if (clock && new DataView(bytes).getUint32(clock.offset,true)!==(tick>>>0)) throw corrupt();
      data.push(bytes);
      offset += chunk.size;
    }
    checkTick(start);
    for (const [i,chunk] of chunks.entries()) {
      for (const { buffer,at,size,offset } of chunk.parts)
        device.queue.writeBuffer(buffer,at,data[i],offset,size);
    }
    const digestion=scene.tracked.get('Digestion');
    const diets=scene.tracked.get(PREY_STORAGE);
    if(manifest.version<7){
      const clear=device.createCommandEncoder();
      // A pre-seed save owns no dormant embryos. In particular, don't
      // attach a previous world's seeds to its re-used body slots.
      if(scene.seeds)clear.clearBuffer(scene.seeds);
      if(scene.seedStats)clear.clearBuffer(scene.seedStats);
      if(legacy && digestion)clear.clearBuffer(digestion,56*scene.bodyCapacity);
      if(manifest.version<4 && diets)clear.clearBuffer(diets);
      if(manifest.version<6 && scene.swivels)clear.clearBuffer(scene.swivels);
      if(manifest.version<6 && scene.extensors)clear.clearBuffer(scene.extensors);
      if(manifest.version<5 && scene.green)clear.clearBuffer(scene.green);
      if(manifest.version<5 && scene.greenResponse)clear.clearBuffer(scene.greenResponse);
      device.queue.submit([clear.finish()]);
    }
    scene.swivelFounders=manifest.version>=6 && manifest.swivelFounders===true;
    setTick(tick,legacy,manifest.version<7);
    await device.queue.onSubmittedWorkDone();
    return {legacy};
  }
  return { save,restore };
}
