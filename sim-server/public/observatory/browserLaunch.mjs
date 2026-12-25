// A plain browser tab starts with inherited motion and optional neural
// influence. A loaded checkpoint always supplies its own controller.
export const controllerNames = {
  adaptive: 'Adaptive rhythms',
  genetic: 'Genetic rhythms',
  neural: 'Neural network',
};

export function browserLaunch(params) {
  const controller = params.get('controller');
  const compute = params.get('compute');
  return {
    controller: Object.hasOwn(controllerNames, controller) ? controller : 'adaptive',
    spawnEyes: params.get('eyes') === '1',
    ...(Number(params.get('bodyScale')) === .5 && { bodyScale: .5 }),
    gpu: params.get('flow') !== 'cpu',
    parallel: compute === null || compute === 'parallel' || compute === 'on',
  };
}

// The bundled edition has no separate water or food worker modules. The
// hosted edition also needs permission to share completed velocity planes.
export function parallelAvailable(source, host = globalThis) {
  return !source && !!host.crossOriginIsolated && !!host.navigator?.gpu &&
    typeof host.Worker === 'function' && typeof host.SharedArrayBuffer === 'function';
}

export function writeBrowserLaunch(params, { controller, bodyScale, spawnEyes, gpu, parallel }) {
  if (controller === 'adaptive') params.delete('controller');
  else params.set('controller', controller);
  if (bodyScale === .5) params.set('bodyScale', '0.5');
  else params.delete('bodyScale');
  if (spawnEyes) params.set('eyes', '1');
  else params.delete('eyes');
  if (gpu) params.delete('flow');
  else params.set('flow', 'cpu');
  if (parallel || !gpu) params.delete('compute');
  else params.set('compute', 'single');
}
