// Four first meals observed in the 1,800-tick Tidelands survey. Identify
// them outside the run. Neither the eye nor the motor sees future contacts.
import assert from 'node:assert/strict';
import { startChrome } from './webgpu-world.mjs';

async function compare(world, meals) {
  const { enableParallelFlow } = await import('./observatory/parallelFlow.mjs');
  const { enableParallelDrift } = await import('./observatory/parallelDrift.mjs');
  const { checkpointFrames, loadFrames } = await import('./observatory/checkpoints.mjs');
  const { TRIAL, maskTissueImage } = await import('./full-sim/js/classes/trialControl.mjs');
  const { NodeType } = await import('./full-sim/js/classes/constants.js');
  async function advance(w, end) {
    if (!w.state.drift && (!await enableParallelFlow(w) || !await enableParallelDrift(w,2)))
      throw Error('Missing workers');
    while (w.tick < end) {
      w.step();
      await w.fluid.settled();
      if (!w.fluid.solver) throw Error('WebGPU device lost');
    }
  }

  async function replay(file, id, prey, end, mode) {
    const copy = await loadFrames(file.stream());
    try {
      const body = copy.living.get(id);
      if (!body?.numEyeNodes || !copy.living.has(prey)) throw Error('Missing animal or eye');
      const result = { images:0, energy:0, first:null };
      // All arms run the focal creature on the same execution path.
      body[TRIAL] = { bearingScale: () => mode === 'noPush' ? 0 : 1 };
      const scan = body._updateEyeNodes;
      function filter() {
        for (const p of body.massPoints) {
          if (p.nodeType !== NodeType.EYE || !p.seesTarget) continue;
          result.images++;
          if (mode === 'blank') {
            maskTissueImage(p);
            p.eyeSeedCoat = p.eyeDyeIndex = -1;
          }
        }
      }
      filter(); // A retained sighting may predate the first new scan.
      Object.defineProperty(body, '_updateEyeNodes', { value(...args) {
        scan.apply(this,args);
        filter();
      }});
      copy.state.spatialGrid.observeExchange = (b,t,n) => {
        if (b !== body || t.id !== prey || !(n > 0)) return;
        result.first ??= copy.tick;
        result.energy += n;
      };
      await advance(copy,end);
      const {x,y} = body.getAveragePosition();
      return { ...result, x, y };
    } finally { copy.dispose(); }
  }

  const rows = [];
  for (const [id,prey,tick] of meals) {
    await advance(world,tick-120);
    const file = await new Response(checkpointFrames(world)).blob();
    const row = { id, prey, tick };
    for (const mode of ['normal','noPush','blank','repeat'])
      row[mode] = await replay(file,id,prey,tick+120,mode);
    rows.push(row);
  }
  return rows;
}

const host = await startChrome({ seed:1321, scale:4, habitat:'tidelands', controller:'adaptive',
  rules:220, spawnEyes:true, planFloorEnabled:true }, { intervene:compare });
try {
  const rows = await host.intervene([[63,67,812],[33,59,849],[18,161,1078],[149,20,1327]]);
  for (const row of rows) {
    console.log(JSON.stringify(row));
    assert.equal(row.normal.first,row.tick);
    assert.deepEqual(row.repeat,row.normal);
  }
} finally { await host.dispose(); }
