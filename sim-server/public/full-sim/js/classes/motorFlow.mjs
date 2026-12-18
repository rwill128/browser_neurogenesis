// Last input to the water solver, before advection, pressure and mixing.
// Keep observations out of the genome, physics objects and save format.
// A fresh or just-restored cell has no measured step yet.
const outflows = new WeakMap();

export function setMotorFlow(point, x = 0, y = 0) {
  let flow = outflows.get(point);
  if (!flow) outflows.set(point, (flow = { x: 0, y: 0 }));
  flow.x = x;
  flow.y = y;
  return flow;
}

export function motorFlow(point) {
  return outflows.get(point);
}

// A reused display slot can change organ type as a body grows or ages.
export function forgetMotorFlow(point) {
  outflows.delete(point);
}
