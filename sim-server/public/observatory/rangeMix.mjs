// Each contributing organism has equal weight, regardless of size or age.
// Look up only the selected living groups in the displayed frame.
function intake(living, group) {
  const columns = Array.from({ length: 3 }, () => new Float64Array(group.length));
  const sums = [0, 0, 0];
  let n = 0;
  for (const { id } of group) {
    const body = living.get(id);
    if (!body) continue;
    const light = body.energyGainedFromPhotosynthesis,
      food = body.energyGainedFromEating,
      prey = body.energyGainedFromPredation;
    const total = light + food + prey;
    if (!(total > 0) || !Number.isFinite(total)) continue;
    columns[0][n] = light / total;
    columns[1][n] = food / total;
    columns[2][n] = prey / total;
    for (let k = 0; k < 3; k++) sums[k] += columns[k][n];
    n++;
  }
  return { n, mean: n ? sums.map((x) => x / n) : null, columns: columns.map((x) => x.subarray(0, n).sort()) };
}

// Cell shares are small fractions. Count repeated values exactly, keeping
// sorting work bounded by the number of distinct fractions in each column.
function anatomy(living, group, width) {
  const amounts = new Uint32Array(width);
  const counts = Array.from({ length: width }, () => new Map());
  let n = 0;
  for (const { id } of group) {
    const points = living.get(id)?.massPoints;
    if (!points?.length) continue;
    amounts.fill(0);
    for (const p of points) amounts[p.nodeType]++;
    for (let k = 0; k < width; k++) {
      const share = amounts[k] / points.length,
        bucket = counts[k];
      bucket.set(share, (bucket.get(share) ?? 0) + 1);
    }
    n++;
  }
  const columns = counts.map((bucket) => Float64Array.from(bucket.keys()).sort());
  const mean = !n
    ? null
    : counts.map((bucket) => {
        let sum = 0;
        for (const [share, count] of bucket) sum += share * count;
        return sum / n;
      });
  return { n, mean, columns, counts };
}

// Total variation is half the sum of absolute share differences. For each
// gap between sorted values, only pairs on opposite sides span that gap.
// Count them once, including ties, without constructing all pairs.
export function compareMix(living, a, b, cellTypes = 0) {
  const measure = cellTypes ? anatomy : intake;
  const left = measure(living, a, cellTypes),
    right = measure(living, b, cellTypes);
  const n = left.n,
    m = right.n;
  let withinA = 0,
    withinB = 0,
    across = 0;
  for (let k = 0; k < left.columns.length; k++) {
    const x = left.columns[k],
      y = right.columns[k];
    let u = 0,
      v = 0,
      i = 0,
      j = 0,
      last = 0;
    while (u < x.length || v < y.length) {
      const next = Math.min(x[u] ?? Infinity, y[v] ?? Infinity);
      const gap = next - last;
      withinA += gap * i * (n - i);
      withinB += gap * j * (m - j);
      across += gap * (i * (m - j) + j * (n - i));
      if (x[u] === next) {
        i += left.counts ? left.counts[k].get(next) : 1;
        u++;
      }
      if (y[v] === next) {
        j += right.counts ? right.counts[k].get(next) : 1;
        v++;
      }
      last = next;
    }
  }
  // Within each form there are n(n-1)/2 unordered pairs of distinct bodies.
  const side = ({ n, mean }, sum) => ({ n, mean, within: n > 1 ? sum / (n * (n - 1)) : null });
  return { a: side(left, withinA), b: side(right, withinB), across: n && m ? across / (2 * n * m) : null };
}
