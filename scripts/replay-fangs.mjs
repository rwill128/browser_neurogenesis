// node scripts/replay-fangs.mjs WORLD.ngz ID FIRST_FANG SECOND_FANG TICKS
// Follow two specific cells until either leaves the mesh. One-based indices
// select them at the starting tick only. A replacement cannot inherit a hit.
import { startChrome } from './webgpu-world.mjs';

async function inspect(w, { id, first, second, ticks }) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { projectFang } = await import('./full-sim/js/engine/fangPass.mjs');
  const { default: config } = await import('./full-sim/js/config.js');
  const { tissueActivity } = await import('./full-sim/js/classes/dyeChemistry.mjs');
  const { NodeType } = await import('./full-sim/js/classes/constants.js');
  if (!await enableParallelFlow(w) || !await enableParallelDrift(w, 2)) throw Error('Parallel water unavailable');
  const b = w.living.get(id), p = b?.massPoints[first - 1], q = b?.massPoints[second - 1];
  const mobile = f => f?.nodeType === NodeType.PREDATOR && !f.thorn && !f.detached;
  if (w.rules < 154 || !mobile(p) || !mobile(q)) throw Error('Select two living mobile fangs in a rules 154+ save');
  const grid = w.state.spatialGrid, strikes = [], frames = [], self = [];
  function record(list, attacker, target, fang, loss) {
    if (attacker === b && (fang === p || fang === q) && loss > 0)
      list.push({ tick: w.tick, target: target.id, cell: fang === p ? first : second, loss });
  }
  grid.observeLoad = (a, v, f, t, point, load, before, after, paid) => record(strikes, a, v, f, paid);
  grid.observeSelfStrike = (a, f, v, point, load, before, after, paid) => record(self, a, a, f, paid);
  const angles = [p.fangAngle, q.fangAngle];
  for (let i = 0; i < ticks; i++) {
    if (w.living.get(id) !== b || ![p, q].every(f => mobile(f) && b.massPoints.includes(f))) break;
    const t = projectFang(b, p, config), u = projectFang(b, q, config);
    const dx = q.pos.x - p.pos.x, dy = q.pos.y - p.pos.y;
    const f = { tick: w.tick, base: Math.hypot(dx, dy), ex: [p.fangExtension ?? 1, q.fangExtension ?? 1],
      powered: Boolean(tissueActivity(p) && tissueActivity(q)) };
    if (t && u) {
      const dot = t.ux * u.ux + t.uy * u.uy;
      f.angle = Math.acos(Math.max(-1, Math.min(1, dot))) * 180 / Math.PI;
      f.gap = Math.hypot(dx + u.ux * u.length - t.ux * t.length,
        dy + u.uy * u.length - t.uy * t.length) - u.tip - t.tip;
      f.opposed = dot <= -.5 && dx * t.ux + dy * t.uy > 0 && dx * u.ux + dy * u.uy < 0;
      f.near = f.powered && f.opposed && f.gap >= 0 && f.gap <= p.radius + q.radius;
    }
    frames.push(f);
    w.step();
    await w.fluid.settled();
    if (!w.fluid.solver) throw Error('WebGPU lost');
  }
  return { id, first, second, angles, frames, strikes, self };
}

const [resume, ...args] = process.argv.slice(2);
const [id, first, second, ticks] = args.map(Number);
if (args.length !== 4 || ![id, first, second, ticks].every(Number.isSafeInteger) ||
    id < 0 || first < 1 || second < 1 || first === second || ticks < 1)
  throw Error('Expected WORLD.ngz ID FIRST_FANG SECOND_FANG TICKS');
const host = await startChrome({ resume }, { intervene: inspect });
try {
  console.log(JSON.stringify(await host.intervene({ id, first, second, ticks })));
} finally { await host.dispose(); }
