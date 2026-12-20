// A receptor may belong to a cell awaiting a permanent material address.
export function provisionalReceptor(name) {
  return name.startsWith('slip/embryo/') || name.startsWith('organ/embryo/') || name.startsWith('pose/embryo/') || name.startsWith('image/embryo/');
}

// A bounded second-order expansion of the normalized receptor histories.
// Wiring is fixed by an inherited seed and physical labels. Only the
// downstream connections learn. Nothing here knows what a channel means.
export function productCount(gene, n) {
  return gene.mix === undefined ? 0 : n < 5 ? (n * (n - 1)) / 2 : 8;
}

function hash(name) {
  let h = 2166136261;
  for (let j = 0; j < name.length; j++) h = Math.imul(h ^ name.charCodeAt(j), 16777619);
  return h;
}

function scramble(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

// Each row starts with its projection number, then signed one-based
// receptor ordinals. Hashes choose connections, NEVER establish identity.
// For up to four inputs all distinct pairs fit. Otherwise each projection
// independently takes the top six names by a seeded rank. An added organ
// can displace one input without rerandomizing unrelated projections.
export function productPlan(layout, slots, gene, provisional = false) {
  const count = productCount(gene, slots.length);
  if (!count) return [];
  const labels = slots.map((i) => layout.inputs[i]);
  const lex = (a, b) => (labels[a] === labels[b] ? a - b : labels[a] < labels[b] ? -1 : 1);
  const out = [];
  if (slots.length < 5) {
    const order = labels.map((_, i) => i).sort(lex);
    for (let j = 0; j < order.length; j++)
      for (let k = 0; k < j; k++) out.push([-1, order[k] + 1, order[j] + 1]);
    return out;
  }
  // A newly made organ has no permanent address until admission. An
  // inheritable final row must consist entirely of previously named
  // receptors. If it wins against the new organs it also wins without
  // them. Keep exactly that candidate, with the usual order and signs.
  const keys = labels.map(hash);
  const waiting = provisional && labels.map(provisionalReceptor);
  for (let k = 0; k < count; k++) {
    const salt = scramble(gene.mix + Math.imul(k, 0x9e3779b9));
    const indices = [],
      ranks = [];
    for (let i = 0; i < keys.length; i++) {
      const rank = scramble(keys[i] ^ salt) + (waiting && waiting[i] ? 0x100000000 : 0);
      let j = indices.length;
      while (j && (ranks[j - 1] > rank || (ranks[j - 1] === rank && lex(i, indices[j - 1]) < 0))) j--;
      if (j >= 6) continue;
      for (let q = Math.min(indices.length, 5); q > j; q--) {
        indices[q] = indices[q - 1];
        ranks[q] = ranks[q - 1];
      }
      indices[j] = i;
      ranks[j] = rank;
    }
    const signs = scramble(salt ^ 0xc96c5795);
    out.push([k, ...indices.map((i, j) => ((signs >> j) & 1 ? -1 : 1) * (i + 1))]);
  }
  return out;
}

export function productNames(plan, slots, layout) {
  return plan.map(([id, ...row]) => [id, ...row.map((i) => layout.inputs[slots[Math.abs(i) - 1]])]);
}

export function sameProduct(a, b) {
  return a.length === b.length && a.every((x, i) => b[i] === x);
}

// Alternating positions drive opposite factors, so one changing channel
// alone cannot make a product. Scale the eight signed projections for
// roughly the same power as the complete distinct-pair expansion, then
// bound their joint norm. "omit" is used only by the selected-body probe.
export function projectProducts(plan, senses, n, dest, offset, omit = -1) {
  let norm = 0;
  for (let k = 0; k < plan.length; k++) {
    const row = plan[k];
    let a = 0,
      b = 0;
    for (let i = 1; i < row.length; i++) {
      const p = row[i],
        j = Math.abs(p) - 1;
      if (j === omit) continue;
      const value = p < 0 ? -senses[2 * n + j] : senses[2 * n + j];
      if (i & 1) a += value;
      else b += value;
    }
    const z = a * b * (row[0] < 0 ? 1 : Math.sqrt(15 / (8 * 9)));
    dest[offset + k] = z;
    norm += z * z;
  }
  if (norm > 1) {
    const divisor = Math.sqrt(norm);
    for (let k = 0; k < plan.length; k++) dest[offset + k] /= divisor;
  }
}
