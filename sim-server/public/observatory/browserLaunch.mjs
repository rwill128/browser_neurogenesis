import { launchFeatures } from './worldFeatures.mjs';
import { CURRENT_RULES, DEFAULT_CONTROLLER } from './dimensions.mjs';

// A loaded checkpoint always supplies its own controller.
export const controllerNames = {
  adaptive: 'Adaptive rhythms',
  genetic: 'Genetic rhythms',
  neural: 'Neural network',
};

export function browserLaunch(params) {
  const controller = params.get('controller');
  const compute = params.get('compute');
  const dyes = params.get('dyes') === '1';
  const fieldOrgans = params.get('fieldOrgans') === '1';
  let features;
  try {
    features = launchFeatures(dyes, params.get('plans') ?? undefined, CURRENT_RULES, fieldOrgans);
  } catch {
    features = launchFeatures(dyes, undefined, CURRENT_RULES, fieldOrgans);
  }
  return {
    ...features,
    ...(params.get('floor') === '0' && { planFloorEnabled: false }),
    controller: Object.hasOwn(controllerNames, controller) ? controller : DEFAULT_CONTROLLER,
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

export function writeBrowserLaunch(params, { controller, bodyScale, spawnEyes, gpu, parallel,
  dyes, fieldOrgans, planKinds, planFloorEnabled }) {
  if (dyes) params.set('dyes', '1');
  else params.delete('dyes');
  if (fieldOrgans) params.set('fieldOrgans', '1');
  else params.delete('fieldOrgans');
  if (planKinds && planKinds.join(',') !== launchFeatures().planKinds.join(','))
    params.set('plans', planKinds.join(','));
  else params.delete('plans');
  if (planFloorEnabled === false) params.set('floor', '0');
  else params.delete('floor');
  if (controller === DEFAULT_CONTROLLER) params.delete('controller');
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
