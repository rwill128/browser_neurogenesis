// Intersect the actual donor program and material with this embryo. A
// crossed seed can inherit a growth program and scaffold from different animals.
export function inheritedSites(body) {
  const sites = new Set(
    body.growthGenome?.growthProgram?.flatMap((op) => (op.site?.id ? [op.site.id] : [])) ?? [],
  );
  const anchors = new Set(body.blueprintPoints?.map((p) => p.policyLocus));
  if (!sites.size || !anchors.size) return null;
  return (key) => {
    if (!key.includes('dev/') || key.includes('grown/')) return false;
    const refs = key.match(/site-\d+-\d+/g);
    const materials = key.match(/locus\/\d+\/\d+/g);
    return (
      refs?.length > 0 &&
      refs.every((v) => sites.has(v)) &&
      materials?.length > 0 &&
      materials.every((v) => anchors.has(v))
    );
  };
}
function unique(list) {
  const m = new Map();
  for (let i = 0; i < list.length; i++) m.set(list[i], m.has(list[i]) ? -1 : i);
  return m;
}
function paired(keys, i) {
  const a = keys[i & ~1],
    b = keys[i | 1];
  if (!a || !b) return false;
  const j = a.lastIndexOf('/') + 1,
    u = a.slice(j),
    v = b.slice(j);
  if (a.slice(0, j) !== b.slice(0, b.lastIndexOf('/') + 1)) return false;
  return u === 'mean' ? v === 'scale' : Number.isInteger(+u) && +u % 2 === 0 && +v === +u + 1;
}
export function storeGrowthPolicy(source, nd, eligible, rate) {
  const width = Math.min(source.biasesH.length, nd.biasesH.length);
  const pending = { width, inputs: new Map(), outputs: new Map() };
  for (const name of ['inputs', 'outputs']) {
    const before = new Set(nd.policyLayout[name]);
    const cols = unique(source.policyLayout[name]);
    for (const [k, j] of cols) {
      if (j < 0 || before.has(k) || !eligible(k)) continue;
      if (name === 'outputs') {
        const other = source.policyLayout.outputs[j ^ 1];
        if (
          !paired(source.policyLayout.outputs, j) ||
          cols.get(other) !== (j ^ 1) ||
          !eligible(other) ||
          before.has(other)
        )
          continue;
      }
      const values = [];
      function pair(live, base) {
        values.push(base, base + rate * (live - base));
      }
      if (name === 'inputs')
        for (let h = 0; h < width; h++) pair(source.weightsIH[h][j], source.innatePolicy.weightsIH[h][j]);
      else {
        for (let h = 0; h < width; h++) pair(source.weightsHO[j][h], source.innatePolicy.weightsHO[j][h]);
        pair(source.biasesO[j], source.innatePolicy.biasesO[j]);
      }
      if (values.every(Number.isFinite)) pending[name].set(k, values);
    }
  }
  nd.pendingGrowth = pending;
  return pending;
}
export function applyGrowthPolicy(nd, old) {
  const pending = nd.pendingGrowth;
  if (!pending) return 0;
  if (!Number.isInteger(pending.width) || pending.width < 1 || pending.width > nd.biasesH.length) {
    delete nd.pendingGrowth;
    return 0;
  }
  let n = 0,
    changed = 0,
    motorChanges = 0;
  for (const name of ['inputs', 'outputs']) {
    const before = new Set(old[name]),
      now = unique(nd.policyLayout[name]);
    const todo = [];
    const size = 2 * (pending.width + Number(name === 'outputs'));
    const valid = (values) =>
      Array.isArray(values) && values.length === size && values.every(Number.isFinite);
    for (const [k, values] of pending[name]) {
      const j = now.get(k);
      if (j == null || j < 0 || before.has(k) || !valid(values)) continue;
      if (name === 'outputs') {
        const other = nd.policyLayout.outputs[j ^ 1];
        if (
          !paired(nd.policyLayout.outputs, j) ||
          now.get(other) !== (j ^ 1) ||
          !valid(pending.outputs.get(other)) ||
          before.has(other)
        )
          continue;
      }
      todo.push([k, j, values]);
    }
    for (const [k, j, values] of todo) {
      let cursor = 0;
      function apply(dst, base, index) {
        base[index] = values[cursor++];
        dst[index] = values[cursor++];
        if (dst[index] !== base[index]) {
          changed++;
          if (name === 'outputs') motorChanges++;
        }
        n++;
      }
      if (name === 'inputs')
        for (let h = 0; h < pending.width; h++) apply(nd.weightsIH[h], nd.innatePolicy.weightsIH[h], j);
      else {
        for (let h = 0; h < pending.width; h++) apply(nd.weightsHO[j], nd.innatePolicy.weightsHO[j], h);
        apply(nd.biasesO, nd.innatePolicy.biasesO, j);
      }
      pending[name].delete(k);
    }
  }
  if (!pending.inputs.size && !pending.outputs.size) delete nd.pendingGrowth;
  if (n) {
    // Lifetime counters on this controller. An exact innate match alone is
    // no evidence that a learned change reached the developing organ.
    nd.deferredTransfers = (nd.deferredTransfers ?? 0) + n;
    nd.deferredChanges = (nd.deferredChanges ?? 0) + changed;
    nd.deferredMotorChanges = (nd.deferredMotorChanges ?? 0) + motorChanges;
  }
  return n;
}
