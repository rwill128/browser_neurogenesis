// A connection can cross one birth without its organ. Only ordinary
// first-generation pending rows may donate. A dormant copy is never itself
// a source, even in pollen. Expression puts it back in the active network.
import { inheritedSites, paired } from './deferredPolicy.mjs';
import { inheritedMaterial, referencedProofs, validProofs } from '../engine/materialIdentity.mjs';

export function validControllerOrigin(origin) {
  if (typeof origin !== 'string' || origin.length > 39) return false;
  const m = /^locus\/(0|[1-9]\d*)\/(0|[1-9]\d*)$/.exec(origin);
  return !!m && Number.isSafeInteger(+m[1]) && Number.isSafeInteger(+m[2]);
}

const sides = ['inputs', 'outputs'];
const rowSize = (width, side) => width + Number(side === 'outputs');
const fields = new Set(['origin', 'width', 'inputs', 'outputs', 'proofs', 'values']);
const invalid = () => {
  throw new Error('Invalid dormant neural connections.');
};

// Storage limits are the same as for an ordinary pollen policy. One
// ancestor's actual matrix bounds the copy, regardless of lineage depth.
export function dormantSize(layout) {
  if (
    !layout ||
    !validControllerOrigin(layout.origin) ||
    Object.keys(layout).some((k) => !fields.has(k)) ||
    !Number.isInteger(layout.width) ||
    layout.width < 1 ||
    layout.width > 128 ||
    !validProofs(layout.proofs)
  )
    invalid();
  let count = 0;
  const seen = new Set();
  for (const side of sides) {
    const keys = layout[side];
    if (!Array.isArray(keys) || keys.length > 16384) invalid();
    count += keys.length * rowSize(layout.width, side);
    if (count > 1_000_000) invalid();
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (
        typeof key !== 'string' ||
        !key.includes('dev/') ||
        key.includes('grown/') ||
        seen.has(key) ||
        !inheritedMaterial(key, layout) ||
        (side === 'outputs' && i % 2 === 0 && (typeof keys[i + 1] !== 'string' || !paired(keys, i)))
      )
        invalid();
      seen.add(key);
    }
  }
  if (
    !count ||
    (layout.proofs &&
      referencedProofs(layout.proofs, layout.inputs, layout.outputs).length !== layout.proofs.length)
  )
    invalid();
  if (
    layout.values !== undefined &&
    (!(layout.values instanceof Float64Array) ||
      layout.values.length !== count ||
      !layout.values.every(Number.isFinite))
  )
    invalid();
  return count;
}

function same(a, b) {
  return a === b || (!!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i])));
}

export function sameDormant(a, b) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.origin === b.origin &&
      a.width === b.width &&
      same(a.inputs, b.inputs) &&
      same(a.outputs, b.outputs) &&
      same(a.proofs, b.proofs) &&
      same(a.values, b.values))
  );
}

function labels(p, origin, proofs) {
  const inputs = [...p.inputs.keys()],
    outputs = [...p.outputs.keys()];
  const layout = { origin, width: p.width, inputs, outputs };
  if (proofs) {
    const keep = referencedProofs(proofs, inputs, outputs);
    if (keep.length) layout.proofs = keep;
  }
  return layout;
}

// This is the only place a dormant export is produced. Never copy the
// second (learned) partner of a pending value, or any temporal/local state.
export function captureDormant(nd) {
  const p = nd?.pendingGrowth;
  if (!p?.canRelay || p.width !== nd.biasesH.length || !validControllerOrigin(nd.controllerOrigin)) return;
  if (!(p.inputs instanceof Map) || !(p.outputs instanceof Map)) invalid();
  const packet = labels(p, nd.controllerOrigin, nd.pendingProofs);
  const count = dormantSize(packet);
  const values = new Float64Array(count);
  let cursor = 0;
  for (const side of sides) {
    const active = new Set(nd.policyLayout[side]);
    for (const [key, row] of p[side]) {
      if (
        active.has(key) ||
        !Array.isArray(row) ||
        row.length !== 2 * rowSize(p.width, side) ||
        !row.every(Number.isFinite)
      )
        invalid();
      for (let i = 0; i < row.length; i += 2) values[cursor++] = row[i];
    }
  }
  packet.values = values;
  return packet;
}

// Bind at conception to the selected donor's controller, including both
// sides of a cross. A replacement core, changed width or absent locus breaks
// the chain. Provisional embryo names are never valid controller origins.
export function inheritDormant(body, nd, source) {
  const origin = body.massPoints.find((p) => p.neuronData === nd)?.policyOrigin;
  if (!validControllerOrigin(origin)) return;
  nd.controllerOrigin = origin;
  if (
    origin !== source?.controllerOrigin ||
    !source.weightsHH ||
    !nd.inheritedParameters ||
    nd.biasesH.length !== source.biasesH.length ||
    body.growthProgramState?.halted
  )
    return;
  if (nd.pendingGrowth) nd.pendingGrowth.canRelay = true;
  const packet = source.dormantExport ?? captureDormant(source);
  if (!packet || packet.origin !== origin || packet.width !== nd.biasesH.length) return;
  const eligible = inheritedSites(body, packet);
  if (!eligible) return;
  const copy = { origin, width: packet.width, inputs: new Map(), outputs: new Map() };
  let cursor = 0;
  for (const side of sides) {
    const active = new Set(nd.policyLayout[side]);
    const available = (key) => !active.has(key) && !nd.pendingGrowth?.[side].has(key) && eligible(key);
    const keys = packet[side],
      size = rowSize(copy.width, side);
    for (let i = 0; i < keys.length; i++, cursor += size) {
      const key = keys[i];
      if (!available(key) || (side === 'outputs' && !available(keys[i ^ 1]))) continue;
      copy[side].set(key, Array.from(packet.values.subarray(cursor, cursor + size)));
    }
  }
  if (!copy.inputs.size && !copy.outputs.size) return;
  if (packet.proofs) {
    const proofs = referencedProofs(packet.proofs, copy.inputs.keys(), copy.outputs.keys());
    if (proofs.length) copy.proofs = proofs;
  }
  nd.dormantCore = copy;
}

export function validDormantController(nd, point) {
  if (!nd) return true;
  const p = nd.pendingGrowth,
    d = nd.dormantCore;
  if (
    nd.dormantExport !== undefined ||
    (nd.dormantTransfers !== undefined &&
      (!Number.isSafeInteger(nd.dormantTransfers) || nd.dormantTransfers < 1))
  )
    return false;
  if (nd.controllerOrigin === undefined)
    return p?.canRelay === undefined && d === undefined && nd.dormantTransfers === undefined;
  if (
    !validControllerOrigin(nd.controllerOrigin) ||
    nd.controllerOrigin !== point?.policyOrigin ||
    !nd.weightsHH ||
    nd.biasesH?.length !== nd.hiddenLayerSize
  )
    return false;
  try {
    if (p?.canRelay !== undefined && (p.canRelay !== true || !captureDormant(nd))) return false;
    if (d === undefined) return true;
    if (
      !d ||
      d.origin !== nd.controllerOrigin ||
      d.width !== nd.hiddenLayerSize ||
      Object.keys(d).some((k) => !fields.has(k) || k === 'values') ||
      !(d.inputs instanceof Map) ||
      !(d.outputs instanceof Map)
    )
      return false;
    dormantSize({ ...d, inputs: [...d.inputs.keys()], outputs: [...d.outputs.keys()] });
    for (const side of sides) {
      const active = new Set(nd.policyLayout[side]);
      for (const [key, row] of d[side])
        if (
          active.has(key) ||
          p?.[side].has(key) ||
          !Array.isArray(row) ||
          row.length !== rowSize(d.width, side) ||
          !row.every(Number.isFinite)
        )
          return false;
    }
    return true;
  } catch {
    return false;
  }
}
