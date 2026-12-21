// Each additional neuron owns short recurrent circuits at that material
// cell. Their local sensor offsets change as the body gains or loses organs.
// Only the stable organ and unit identity is heritable.
import { NodeType } from './constants.js';
import { ORGAN_INPUTS } from './organSenses.mjs';
import { matchesMaterial, sameInheritedChannel } from '../engine/materialIdentity.mjs';
import { inheritedSites } from './deferredPolicy.mjs';
import { localWidth } from './localMemory.mjs';

export function localUnits(neuron) {
  const size = neuron?.hiddenLayerSize;
  return Number.isInteger(size) ? 1 + Math.min(3, Math.max(0, Math.floor((size - 5) / 7))) : 0;
}

function visit(body, nd, fn) {
  const start = nd.policyLayout.inputs.length - body.massPoints.length * ORGAN_INPUTS;
  let index = 0;
  for (let i = 0; i < body.massPoints.length; i++) {
    const point = body.massPoints[i];
    if (point.nodeType !== NodeType.NEURON || point.neuronData === nd) continue;
    const units = localUnits(point.neuronData);
    for (let j = 0; j < units; j++) {
      fn(point.policyOrigin + '/unit/' + j, start + i * ORGAN_INPUTS, index++);
    }
  }
}

export function finalizeLocalOrigins(body, nd) {
  const local = nd.localMemory;
  if (!local) return;
  visit(body, nd, (origin, offset, i) => {
    local.rows[i].origin = origin;
  });
}

const fixed = localWidth(0); // Bias, self connection, nine local inputs.
function freshRow(origin, offset, h) {
  const draw = (range) => (2 * Math.random() - 1) * range;
  const theta = new Array(localWidth(h));
  theta[0] = draw(0.08);
  theta[1] = 0.45;
  for (let i = 2; i < fixed; i++) theta[i] = draw(0.32);
  for (let i = 0; i < h; i++) {
    theta[fixed + i] = draw(0.35 / h);
    theta[fixed + h + i] = draw(0.04);
  }
  return { origin, offset, theta, innate: theta.slice() };
}

// Do not pair an outgoing connection with an incoming one when the
// primary controller has gained or lost a hidden unit in the germline.
function matchRow(dst, src, transfer) {
  const old = (src.theta.length - fixed) / 2;
  const h = (dst.theta.length - fixed) / 2;
  if (!Number.isInteger(old) || old < 1 || src.innate.length !== src.theta.length) return;
  const common = Math.min(old, h);
  for (let i = 0; i < fixed + common; i++) transfer(dst.theta, dst.innate, i, src.theta[i], src.innate[i]);
  for (let i = 0; i < common; i++) {
    const j = fixed + old + i;
    transfer(dst.theta, dst.innate, fixed + h + i, src.theta[j], src.innate[j]);
  }
}

function indexRows(rows) {
  const byId = new Map();
  for (const [i, row] of rows.entries()) byId.set(row.origin, byId.has(row.origin) ? null : i);
  return byId;
}

// New units have no samples before expression. Preserve that distinction
// from a unit that really was involved, but had an activation of zero.
function remapTrace(nd, old, from) {
  const move = (values) => from.map((i) => (i == null ? null : (values?.[i] ?? null)));
  const supply = values => from.map(i => i == null ? 1 : values[i]);
  for (const step of nd.experienceBuffer ?? []) {
    if (step.supply) step.supply = supply(step.supply);
    if (step.local) step.local = move(step.local);
    if (step.before) step.before = move(step.before);
  }
  const trace = { now: move(old?.now), prior: nd.pendingState || old?.prior ? move(old?.prior) : null };
  if (old?.supply) trace.supply = supply(old.supply);
  return trace;
}

// Clip the baseline and live coefficients by the same factor. Otherwise
// connecting a perfectly untrained circuit could manufacture a heritable
// deviation. Do not rescale a surviving row to make room for a new one.
function fitNew(rows, from, nd, retain) {
  const h = nd.hiddenLayerSize;
  for (let i = 0; i < rows.length; i++) {
    if (retain && from[i] != null) continue;
    const { theta, innate } = rows[i];
    let total = Math.max(Math.abs(theta[1]), Math.abs(innate[1]));
    for (let j = fixed; j < fixed + h; j++) total += Math.max(Math.abs(theta[j]), Math.abs(innate[j]));
    if (total > 0.98) {
      const scale = 0.98 / total;
      for (const row of [theta, innate]) {
        row[1] *= scale;
        for (let j = fixed; j < fixed + h; j++) row[j] *= scale;
      }
    }
  }
  for (let j = 0; j < h; j++) {
    const column = fixed + h + j;
    const live = nd.weightsHH[j],
      base = nd.innatePolicy.weightsHH[j];
    let core = 0,
      added = 0;
    for (let k = 0; k < h; k++)
      core += retain ? Math.abs(live[k]) : Math.max(Math.abs(live[k]), Math.abs(base[k]));
    if (!retain && core > 0.98) {
      // The child may have more incoming core links than its donor.
      const scale = 0.98 / core;
      for (let k = 0; k < h; k++) {
        live[k] *= scale;
        base[k] *= scale;
      }
      core = 0.98;
    }
    let available = 0.98 - core;
    for (let i = 0; i < rows.length; i++) {
      if (retain && from[i] != null) available -= Math.abs(rows[i].theta[column]);
      else added += Math.max(Math.abs(rows[i].theta[column]), Math.abs(rows[i].innate[column]));
    }
    if (added <= 0 || added <= available) continue;
    const scale = Math.max(0, available) / added;
    for (let i = 0; i < rows.length; i++)
      if (!retain || from[i] == null) {
        rows[i].theta[column] *= scale;
        rows[i].innate[column] *= scale;
      }
  }
}

export function configureTissue(body, nd, parent, growing, retain, transfer, fraction) {
  const old = growing ? nd.localMemory : parent?.localMemory;
  const rows = [],
    from = [],
    deferred = [];
  const byId = old && indexRows(old.rows);
  const h = nd.hiddenLayerSize;
  visit(body, nd, (origin, offset) => {
    let i = byId?.get(origin);
    if (i != null && !growing && body.latePolicy && !sameInheritedChannel(origin, parent.policyLayout, nd.policyLayout))
      i = undefined;
    from.push(growing ? i : undefined);
    if (growing && i != null && old.rows[i].theta.length === localWidth(h)) {
      rows.push({ ...old.rows[i], offset });
      return;
    }
    const row = freshRow(origin, offset, h);
    rows.push(row);
    if (!growing && i != null) matchRow(row, old.rows[i], transfer);
    else if (growing && nd.pendingLocal?.has(origin) && matchesMaterial(nd, origin)) {
      const src = nd.pendingLocal.get(origin);
      nd.pendingLocal.delete(origin);
      if (!nd.pendingLocal.size) delete nd.pendingLocal;
      const copied = [];
      matchRow(row, src, (live, base, j, value, initial) => {
        base[j] = initial;
        live[j] = initial + fraction * (value - initial);
        copied.push(j);
      });
      deferred.push({ row, copied });
    }
  });
  if (!growing && old) {
    const eligible = inheritedSites(body, parent?.policyLayout);
    if (eligible)
      for (const [origin, i] of byId) {
        if (i == null || !eligible(origin) || rows.some((row) => row.origin === origin)) continue;
        const src = old.rows[i];
        // No references to the parent or another seed, and no memory values.
        (nd.pendingLocal ??= new Map()).set(origin, {
          theta: Array.from(src.theta),
          innate: Array.from(src.innate),
        });
      }
  }
  if (!rows.length) {
    if (growing && old) {
      delete nd.localMemory;
      for (const step of nd.experienceBuffer ?? []) {
        delete step.local;
        delete step.before;
        if (step.supply) delete step.supply;
      }
    }
    return;
  }
  const trace = retain ? remapTrace(nd, old, from) : { now: Array(rows.length).fill(0), prior: null };
  nd.localMemory = { rows, ...trace };
  fitNew(rows, from, nd, retain);
  for (const { row, copied } of deferred) {
    let changed = 0;
    for (const i of copied) if (row.theta[i] !== row.innate[i]) changed++;
    nd.deferredTransfers = (nd.deferredTransfers ?? 0) + copied.length;
    nd.deferredChanges = (nd.deferredChanges ?? 0) + changed;
    nd.deferredLocalChanges = (nd.deferredLocalChanges ?? 0) + changed;
  }
}
