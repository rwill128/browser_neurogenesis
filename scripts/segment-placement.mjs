// Compare the two ends at birth. Count one independent organ choice
// per row so that a mirrored pair cannot double its own vote.
import { createBasin } from '../sim-server/public/observatory/world.mjs';
import { NodeType as N } from '../sim-server/public/full-sim/js/classes/constants.js';
import { rowOf } from '../sim-server/public/full-sim/js/engine/organPattern.mjs';
import { sectionOf } from '../sim-server/public/full-sim/js/engine/segmentPlan.mjs';

const seeds = Number(process.argv[2] ?? 32);
if (!Number.isSafeInteger(seeds) || seeds < 1) throw Error('Supply a positive seed count');
const opts = {scale:4,habitat:'tidelands',controller:'adaptive',gpu:false};
const counts = () => ({rows:0,eyes:0,motors:0,feeding:0});
for(const rules of [187,188]) {
  const ends = {front:counts(),trunk:counts(),rear:counts()};
  let segmented = 0, eyeless = 0;
  for(let i=0;i<seeds;i++) {
    const w=await createBasin({...opts,rules,seed:1321+i});
    try {
      for(const b of w.population) {
        const plan=b.blueprintPoints;
        if (!plan[0].segmentSite) continue;
        segmented++;
        if (!plan.some(p=>p.nodeType===N.EYE)) eyeless++;
        const tail = Math.max(...plan.map(sectionOf));
        const seen = new Set();
        for (const p of plan) {
          const key = rowOf(p);
          if (seen.has(key)) continue;
          seen.add(key);
          const section = sectionOf(p);
          const row = section===1 ? ends.front : section===tail ? ends.rear : ends.trunk;
          row.rows++;
          if (p.nodeType===N.EYE) row.eyes++;
          if (p.nodeType===N.JET || p.nodeType===N.SWIMMER) row.motors++;
          if (p.nodeType===N.PHOTOSYNTHETIC || p.nodeType===N.EATER) row.feeding++;
        }
      }
    } finally { w.dispose(); }
  }
  console.log(JSON.stringify({rules,seeds,segmented,eyeless,ends}));
}
