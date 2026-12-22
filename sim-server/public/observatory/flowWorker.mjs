import { attachComputeFlow } from './flow.mjs';
import { createMapPass } from './mapCompute.mjs';

let solver, banks, stock, trace, mapPass;

function stop(error) {
  postMessage({ error: String(error?.message ?? error) });
  close();
}

async function open(message) {
  ({ banks, stock, trace } = message);
  const field = message.field;
  [field.Vx, field.Vy, field.densityR, field.densityG, field.densityB] = banks[0];
  // Deposits have already been composed by FlowInputs on the world thread.
  // No second spatial index, affine composition or change in summation order.
  const inputs = { data: message.deposits, count: 0, reset() { this.count = 0; } };
  const provider = { api: navigator.gpu, globals: globalThis, onFailure: stop };
  await attachComputeFlow(field, provider, inputs);
  solver = field.solver;
  if (!solver) throw new Error('Worker could not start WebGPU.');
  for (const [name, value] of Object.entries(message.adapter)) {
    if (solver.device.adapterInfo[name] !== value) throw new Error('WebGPU adapters differ.');
  }
  solver.upload();
  await solver.device.queue.onSubmittedWorkDone();
}

// Submit carry on the same device queue after projection. Its two output
// planes are disjoint from the five water planes, so the previous readback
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
        if (data.deposits) solver.inputs.data = data.deposits;
        solver.inputs.count = data.count;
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
