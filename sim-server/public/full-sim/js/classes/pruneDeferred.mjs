import { matchesMaterial, referencedProofs } from '../engine/materialIdentity.mjs';

// On the final bud, maturation ends before contact resolution decides
// whether a closing spring can actually be paid for. Keep only the exact
// proposed strain channel available through that gap, never a motor.
const closing = new WeakMap();
export function awaitSupportStrain(body, {p1,p2}) {
  const nd = body.brain?.brainNode?.neuronData;
  if (!(nd?.pendingGrowth || nd?.dormantCore)) return;
  const key = 'strain/' + [p1,p2].map(p => p.policyOrigin + '/' + p.nodeType).sort().join(':');
  if (nd.pendingGrowth?.inputs.has(key) || nd.dormantCore?.inputs.has(key)) closing.set(body,key);
}

export function settleSupportStrain(body, built) {
  // A new input gets its normal material and uniqueness checks when the
  // controller rebinds, then prunes. A rejected offer has no such rebind.
  if (closing.delete(body) && !built) pruneDeferred(body);
}

// Only the outer identity names a construction visit. A nested dev/ in
// the material witness is ancestry, not another slot to be delivered.
const visit = /^(?:(?:organ|seen|distance|angle|vx|vy|pose|image|slip)\/)?dev\/(site-\d+-\d+)\/(\d+)\//;

function unreachable(body, nd) {
  const uses = body.growthProgramState?.siteUses;
  const offered = closing.get(body);
  const paid = (key) => {
    const m = visit.exec(key);
    return !!m && uses?.get(m[1]) > Number(m[2]);
  };
  let living;
  return (key) => {
    if (!key.startsWith('strain/') && !key.startsWith('muscle/')) return paid(key);
    // A later cell can attach to a surviving earlier one. Never retire
    // an unrecognized format by guessing which addresses it refers to.
    const ends = key.slice(7, key.startsWith('muscle/') ? key.lastIndexOf('/') : undefined).split(':');
    if (ends.length !== 2 || !ends.every((s) => s.startsWith('locus/') || visit.test(s))) return false;
    let future = false;
    for (const s of ends) {
      if (s.startsWith('dev/') && !paid(s)) {
        future = true;
        continue;
      }
      living ??= new Set(body.massPoints.map((p) => p.policyOrigin + '/' + p.nodeType));
      if (!living.has(s) || !matchesMaterial(nd, s)) return true;
    }
    return !future && key !== offered;
  };
}

// Turn a used-index mask into the old-to-new indices in donor order.
function compact(list, mask) {
  let n = 0;
  for (let i = 0; i < list.length; i++)
    if (mask[i]) {
      mask[i] = n;
      list[n++] = list[i];
    }
  list.length = n;
}

// Keep a group only as a whole, with its feature ID intact. A link can
// still need a now-live sensor whose ordinary transfer already arrived.
function pruneLinks(t, lost) {
  const { inputs, outputs, groups = [], links } = t;
  const n = inputs.length;
  const cols = new Uint32Array(n),
    rows = new Uint32Array(outputs.length),
    group = new Uint32Array(groups.length);
  let left = 0;
  for (let i = 0; i < links.length; i += 3) {
    const r = links[i],
      c = links[i + 1];
    if (lost.has(outputs[r]) || lost.has(outputs[r + 1])) continue;
    if (c < n) {
      if (lost.has(inputs[c])) continue;
      cols[c] = 1;
    } else {
      const support = groups[c - n];
      if (support.some((col, j) => j && lost.has(inputs[col]))) continue;
      group[c - n] = 1;
      for (let j = 1; j < support.length; j++) cols[support[j]] = 1;
    }
    rows[r] = rows[r + 1] = 1;
    links[left++] = r;
    links[left++] = c;
    links[left++] = links[i + 2];
  }
  if (!left) return false;
  links.length = left;
  compact(inputs, cols);
  compact(outputs, rows);
  compact(groups, group);
  if (!groups.length) delete t.groups;
  for (let i = 0; i < groups.length; i++) groups[i] = groups[i].map((value, j) => (j ? cols[value] : value));
  for (let i = 0; i < left; i += 3) {
    const c = links[i + 1];
    links[i] = rows[links[i]];
    links[i + 1] = c < n ? cols[c] : inputs.length + group[c - n];
  }
  return true;
}

// Also retire witnesses when one of several cells matures mid-visit.
// Other cells can still be waiting for their own paid construction.
export function trimDormantProofs(d) {
  if (!d.proofs) return;
  const keep = referencedProofs(d.proofs, d.inputs.keys(), d.outputs.keys());
  if (keep.length) d.proofs = keep;
  else delete d.proofs;
}

// siteUses is charged when the first bud arrives. Later buds in the
// same construction can still mature, wait for clearance, or be shed.
export function pruneDeferred(body, nd = body.brain?.brainNode?.neuronData) {
  if (body.maturation || !(nd?.pendingGrowth || nd?.pendingLocal || nd?.dormantCore)) return;
  if (body.growthProgramState?.halted && !closing.has(body)) {
    delete nd.pendingGrowth;
    delete nd.pendingLocal;
    delete nd.pendingProofs;
    if (nd.dormantCore) delete nd.dormantCore;
    return;
  }
  const d = nd.dormantCore;
  if (d) {
    const spent = unreachable(body, { policyLayout: nd.policyLayout, pendingProofs: d.proofs });
    for (const list of [d.inputs, d.outputs])
      for (const key of list.keys()) if (spent(key)) list.delete(key);
    if (!d.inputs.size && !d.outputs.size) delete nd.dormantCore;
    else trimDormantProofs(d);
  }
  if (!nd.pendingGrowth && !nd.pendingLocal) return;
  const expired = unreachable(body, nd);
  const p = nd.pendingGrowth,
    local = nd.pendingLocal;
  const lost = p?.temporal && new Set();
  for (const list of [p?.inputs, p?.outputs, local]) {
    if (!list) continue;
    for (const key of list.keys())
      if (expired(key)) {
        list.delete(key);
        lost?.add(key);
      }
  }
  if (local && !local.size) delete nd.pendingLocal;
  if (p && !p.inputs.size && !p.outputs.size) delete nd.pendingGrowth;
  else if (lost && (lost.size || body.growthProgramState?.siteUses?.size) && !pruneLinks(p.temporal, lost))
    delete p.temporal;
  if (nd.pendingProofs) {
    const t = nd.pendingGrowth?.temporal;
    const keep = referencedProofs(
      nd.pendingProofs,
      p?.inputs.keys(),
      p?.outputs.keys(),
      local?.keys(),
      t?.inputs,
      t?.outputs,
    );
    if (keep.length) nd.pendingProofs = keep;
    else delete nd.pendingProofs;
  }
}
