// Optional Dawn bindings for Node. Loading them only for native runs keeps
// the CPU runner and browser bundle independent of a native binary.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createBasin, MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/world.mjs';

export async function nativeFlowProvider() {
  const require = createRequire(new URL('../sim-server/package.json', import.meta.url));
  let path;
  try {
    path = require.resolve('webgpu');
  } catch (error) {
    throw new Error('Native flow requires the optional webgpu package. Run npm install --prefix sim-server --no-save --package-lock=false webgpu@0.6.2.', { cause: error });
  }
  const { create, globals } = await import(pathToFileURL(path).href);
  return { api: create([]), globals, strict: true };
}

// Keep all live state, sensors and checkpoint bytes in Node. Dawn shares the
// browser's kernels and archive format. A step finishes only once its active
// sensor planes have been read back. A device failure must stop this run.
export async function openNativeWorld({ seed, habitat, scale, resume, controller, bodyScale, spawnEyes, dyes, fieldOrgans, planKinds, planFloorEnabled }, readWorld, onProgress, observe) {
  const gpu = await nativeFlowProvider();
  const world = resume ? await readWorld(resume, onProgress, { gpu, maxScale: MAX_HEADLESS_SCALE }, observe) :
    await createBasin({ seed, habitat, scale, controller, bodyScale, spawnEyes, dyes, fieldOrgans, planKinds, planFloorEnabled, gpu });
  if (!world.fluid.solver) {
    world.dispose();
    throw new Error('Native WebGPU requires a WebGPU checkpoint. Use CPU mode to open CPU saves.');
  }
  const { vendor, architecture, description } = world.fluid.solver.device.adapterInfo;
  world.adapter = { vendor, architecture, description, runtime: 'Dawn' };
  const advance = world.step;
  world.step = async () => {
    if (!world.fluid.solver) throw world.fluid.failure ?? new Error('WebGPU device is no longer available.');
    advance();
    await world.fluid.settled();
  };
  return world;
}
