import { NodeType } from '../full-sim/js/classes/constants.js';
import { FOOT_RULES } from '../full-sim/js/engine/land.mjs';

// A world keeps the profile layout it started with, including dormant seeds.
// New tissue slots go at the end so the original offsets keep their meaning.
export const profileSize = (rules) => rules >= FOOT_RULES ? 58 : rules >= 16 ? 56 : 40;
const logRatio = (x, ratio) => (x > 0 ? Math.log(x) / Math.log(ratio) : 0);

// Scales define a reproducible effect-size screen, not fitted probabilities.
// Distances of one mean e.g. two extra cells/independent cycles, 20% tissue
// redistribution, 70% change in growth rate or 40% in the maturation clock.
// Point order, body orientation and the arbitrary seam in hue are immaterial.
export function profile(body, rules) {
  const points = body.blueprintPoints ?? [],
    edges = body.blueprintSprings ?? [];
  const n = Math.max(1, points.length);
  const degree = new Uint16Array(n);
  let rigid = 0,
    tips = 0,
    hubs = 0;
  for (const e of edges) {
    degree[e.p1Index]++;
    degree[e.p2Index]++;
    if (e.isRigid) rigid++;
  }
  for (const d of degree) {
    if (d === 1) tips++;
    if (d >= 3) hubs++;
  }
  const v = Array(profileSize(rules)).fill(0);
  v[0] = n / 2;
  v[1] = (edges.length - n + 1) / 2;
  v[2] = tips / n / 0.3;
  v[3] = hubs / n / 0.3;
  v[4] = rigid / Math.max(1, edges.length) / 0.35;
  for (const p of points) {
    if (p.nodeType >= 0 && p.nodeType < 10) v[5 + p.nodeType] += 1 / n / 0.4;
    else if (rules >= FOOT_RULES && p.nodeType === NodeType.FOOT) v[56] += 1 / n / 0.4;
  }

  const g = body.growthGenome ?? {},
    plan = g.growthPlan ?? {};
  v[15] = logRatio(g.growthChancePerTick, 1.7);
  v[16] = (g.minEnergyRatioToGrow ?? 0) / 0.18;
  v[17] = logRatio(g.growthCooldownTicks, 1.7);
  v[18] = (g.growthStages?.length ?? 0) / 2;
  v[19] = (plan.appendageBias ?? 0) / 0.45;
  v[20] = (plan.branchDepthCap ?? 0) / 2;
  v[21] = (plan.symmetryCoupling ?? 0) / 0.35;
  v[22] = (g.growthProgram?.length ?? 0) / 3;
  for (const e of g.newNodeTypeWeights ?? []) {
    if (e.nodeType >= 0 && e.nodeType < 10) v[23 + e.nodeType] += e.weight / 0.5;
    else if (rules >= FOOT_RULES && e.nodeType === NodeType.FOOT) v[57] += e.weight / 0.5;
  }
  const hue = (body.dyePreferredHue ?? 0) * Math.PI * 2;
  v[33] = logRatio(body.reproductionCooldownGene, 1.4);
  v[34] = ((body.dyeResponseSign ?? 1) * (body.dyeResponseGain ?? 0)) / 0.4;
  v[35] = (body.dyeHueTolerance ?? 0) / 0.09;
  v[36] = Math.cos(hue) / 0.86;
  v[37] = Math.sin(hue) / 0.86;
  v[38] = (body.dispersalGenes?.allocation ?? 0) / 0.2;
  v[39] = (body.dispersalGenes?.dormancy ?? 0) / 0.2;
  if (rules >= 16) extend(v, points, edges, plan);
  return Object.freeze(v);
}

// Correlated measurements share one vote. Both the live observer and the
// offline leave-one-out audit use these four domains.
export function distances(a, b) {
  if (a.length !== b.length) throw new Error('Mismatched inherited profiles.');
  let mesh = 0,
    tissues = 0,
    program = 0,
    growth = 0,
    regulation = 0;
  for (let i = 0; i < 5; i++) mesh = Math.max(mesh, Math.abs(a[i] - b[i]));
  for (let i = 5; i < 15; i++) tissues += Math.abs(a[i] - b[i]);
  for (let i = 15; i < 23; i++) program = Math.max(program, Math.abs(a[i] - b[i]));
  for (let i = 23; i < 33; i++) growth += Math.abs(a[i] - b[i]);
  for (let i = 33; i < 40; i++) regulation = Math.max(regulation, Math.abs(a[i] - b[i]));
  if (a.length > 56) {
    tissues += Math.abs(a[56] - b[56]);
    growth += Math.abs(a[57] - b[57]);
  }
  if (a.length > 40) {
    for (let i = 40; i < 45; i++) mesh = Math.max(mesh, Math.abs(a[i] - b[i]));
    for (let i = 45; i < 49; i++) program = Math.max(program, Math.abs(a[i] - b[i]));
    regulation = Math.max(
      regulation,
      channelGap(a, b, 49, 50),
      channelGap(a, b, 49, 51),
      channelGap(a, b, 52, 53),
      channelGap(a, b, 54, 55),
    );
  }
  return [mesh, tissues, Math.max(program, growth), regulation];
}

// Bridges count individual connections whose removal cuts the plan in two.
// Diameter is the longest shortest path, measured in springs. Neither depends
// on point order. Work is O(V (V + E)) once per birth, on a small blueprint.
function connectivity(n, edges) {
  if (!n) return [0, 0];
  const links = Array.from({ length: n }, () => []);
  for (const { p1Index: i, p2Index: j } of edges) {
    links[i].push(j);
    links[j].push(i);
  }
  const seen = new Int32Array(n),
    low = new Int32Array(n);
  let serial = 0,
    bridges = 0,
    diameter = 0;
  function visit(i, parent) {
    seen[i] = low[i] = ++serial;
    for (const j of links[i]) {
      if (j === parent) continue;
      if (seen[j]) low[i] = Math.min(low[i], seen[j]);
      else {
        visit(j, i);
        low[i] = Math.min(low[i], low[j]);
        if (low[j] > seen[i]) bridges++;
      }
    }
  }
  visit(0, -1); // Birth admission already requires one connected mesh.
  const queue = low;
  for (let i = 0; i < n; i++) {
    seen.fill(-1);
    seen[i] = 0;
    queue[0] = i;
    for (let head = 0, tail = 1; head < tail; head++) {
      const v = queue[head],
        distance = seen[v] + 1;
      for (const j of links[v]) {
        if (seen[j] >= 0) continue;
        seen[j] = distance;
        queue[tail++] = j;
        diameter = Math.max(diameter, distance);
      }
    }
  }
  return [bridges, diameter];
}

function extend(v, points, edges, plan) {
  const n = Math.max(1, points.length);
  let x = 0,
    y = 0,
    neurons = 0,
    width = 0,
    grips = 0,
    eyes = 0,
    foreign = 0;
  for (const p of points) {
    x += p.relX ?? 0;
    y += p.relY ?? 0;
    if (p.nodeType === 3) {
      neurons++;
      width += p.neuronDataBlueprint?.hiddenLayerSize ?? 0;
    }
    if (p.canBeGrabber) grips++;
    if (p.nodeType === 6) {
      eyes++;
      if (p.eyeTargetType === 1) foreign++;
    }
  }
  x /= n;
  y /= n;
  let xx = 0,
    yy = 0,
    xy = 0,
    far = 0;
  for (const p of points) {
    const dx = (p.relX ?? 0) - x,
      dy = (p.relY ?? 0) - y;
    xx += dx * dx;
    yy += dy * dy;
    xy += dx * dy;
    far = Math.max(far, dx * dx + dy * dy);
  }
  // Centered RMS radius, covariance anisotropy and outer reach. Logs turn
  // size ratios into differences, including on both sides of a contraction.
  const [bridges, diameter] = connectivity(points.length, edges);
  v[40] = logRatio(Math.sqrt((xx + yy) / n), 1.25);
  v[41] = Math.hypot(xx - yy, 2 * xy) / Math.max(1e-12, xx + yy) / 0.25;
  v[42] = logRatio(Math.sqrt(far), 1.35);
  v[43] = bridges / 2;
  v[44] = diameter / 2;
  v[45] = (plan.bend ?? 0) / (Math.PI / 4);
  v[46] = (plan.extension ?? 1) / 0.25;
  v[47] = (plan.taper ?? 1) / 0.15;
  v[48] = (plan.continuation ?? 0.5) / 0.3;

  // Potential channels only. Never inspect a learned parameter, current
  // excitation, grown cell or injury. Carry denominators for group means.
  if (!neurons) return;
  v[49] = 1;
  v[50] = logRatio(width / neurons, 1.3);
  v[51] = grips / n / 0.25;
  if (eyes) {
    v[52] = 1;
    v[53] = foreign / eyes / 0.5;
  }
  for (const e of edges) {
    if (e.isRigid) continue;
    v[54] = 1;
    // Half the maximum inherited fractional stroke. Duplicating a segment
    // with the same capacity cannot, by itself, add a regulatory difference.
    v[55] = Math.max(v[55], (e.contractility ?? 0) / 0.15);
  }
}

// A mean of zero-valued missing organs would turn loss of tissue into a
// second, artificial regulatory shift. Require a majority with compatible
// hardware on both sides. Compare means among those members only.
function channelGap(a, b, support, value) {
  if (a[support] <= 0.5 || b[support] <= 0.5) return 0;
  return Math.abs(a[value] / a[support] - b[value] / b[support]);
}
