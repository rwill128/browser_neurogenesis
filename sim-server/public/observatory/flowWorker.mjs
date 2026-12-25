import { applyTissueDye } from './parallelDye.mjs';
import { attachComputeFlow } from './flow.mjs';
import { createMapPass } from './mapCompute.mjs';

let solver, banks, stock, trace, mapPass, deposits, dyeInputs, direct;

function stop(error) {
  postMessage({ error: String(error?.message ?? error) });
  close();
}

async function open(message) {
  ({ banks, stock, trace } = message);
  const field = message.field;
  [field.Vx, field.Vy, field.densityR, field.densityG, field.densityB] = banks[0];
  // Deposits have already been composed by FlowInputs on the world thread.
  // Only a tissue transport job needs a writable queue with a cell index.
  deposits = message.deposits;
  direct = { data: deposits, stride: field.dyes === false ? 3 : 8, count: 0, reset() { this.count = 0; } };
  const provider = { api: navigator.gpu, globals: globalThis, onFailure: stop };
  await attachComputeFlow(field, provider, direct);
  solver = field.solver;
  if (!solver) throw new Error('Worker could not start WebGPU.');
  for (const [name, value] of Object.entries(message.adapter)) {
    if (solver.device.adapterInfo[name] !== value) throw new Error('WebGPU adapters differ.');
  }
  solver.upload();
  await solver.device.queue.onSubmittedWorkDone();
}

// Submit carry on the same device queue after projection. Its two output
// planes are disjoint from the water planes, so the previous readback
// can finish concurrently. A new advance always waits for both responses.
self.onmessage = async ({ data }) => {
  const { op } = data;
  try {
    switch (op) {
      case 'open':
        await open(data);
        break;
      case 'maps':
        try {
          mapPass ??= await createMapPass(solver);
          await mapPass.run(data);
          return postMessage({ op, output: data.output }, [data.output.buffer]);
        } catch (error) {
          mapPass?.destroy();
          mapPass = null;
          console.warn('Using CPU map encoder.', error);
          return postMessage({ op, output: false });
        }
      case 'advance':
        if (data.deposits) deposits = data.deposits;
        if (data.dye) {
          // Solve against the published bank before injecting this tick's
          // splats. GPU projection still writes only to the other bank.
          dyeInputs = applyTissueDye(solver.field, banks[1-data.bank], deposits, data, dyeInputs);
        } else {
          solver.inputs = direct;
          direct.data = deposits;
          direct.count = data.count;
        }
        solver.planes = banks[data.bank];
        solver.advance(data.dt);
        await Promise.all(solver.pending);
        break;
      case 'carry':
        if (!await solver.carry(stock, data.withTrace ? trace : undefined))
          throw new Error('Dissolved fields did not arrive.');
        break;
      case 'viscosity':
        return solver.setViscosity(data.field);
      case 'reefDrag':
        return solver.setReefDrag(data.field);
      case 'reset':
        return solver.reset();
      case 'upload':
        solver.planes = banks[data.bank];
        return solver.upload();
      default:
        throw new Error('Invalid water request.');
    }
    postMessage({ op });
  } catch (error) {
    stop(error);
  }
};
self.onmessageerror = () => stop('Unreadable water request.');
