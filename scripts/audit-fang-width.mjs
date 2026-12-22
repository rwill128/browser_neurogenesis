// Change one expressed gene for just the contact pass of one real tick.
// Each fork loads the same save. The whole pass runs again, including
// occlusion, competing strikes, recoil, coating wear and cell reserves.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { NodeType } from '../sim-server/public/full-sim/js/classes/constants.js';
import { layerWork } from '../sim-server/public/full-sim/js/classes/livingSurface.mjs';
import { ARC_RULES, RING_RULES, SECTORS, arcMean } from '../sim-server/public/full-sim/js/classes/shellRing.mjs';
import { FangPass, projectFang } from '../sim-server/public/full-sim/js/engine/fangPass.mjs';
import { LOAD_RULES } from '../sim-server/public/full-sim/js/engine/toothLoad.mjs';
import { MAX_HEADLESS_SCALE } from '../sim-server/public/observatory/dimensions.mjs';
import { readWorld } from './run-world.mjs';
import { nativeFlowProvider } from './native-flow.mjs';
import { widthReport } from './fang-width-report.mjs';
import { replayFangFriction } from './replay-fang-friction.mjs';
import { advance, digest } from './replay-world.mjs';

// A historical comparison starts with the actual pre-contact material,
// including old discontinuities. Only the contact solver on this one
// disposable copy receives the new rules. Sensing and motion are untouched.
function convertRim(ring) {
  const a=[];
  for (const [i,v] of ring.thickness.entries()) {
    if (a.length && a.at(-1)===v) a[a.length-2]=i+1;
    else a.push(i+1,v);
  }
  ring.arcs=a;
}

export async function measureFang(w, id, cell, gene) {
  return measure(w,id,cell,gene,false);
}

async function measure(w, id, cell, gene, continuous) {
  assert.ok(w.rules >= LOAD_RULES && Number.isSafeInteger(id) && id >= 0 && Number.isSafeInteger(cell) && cell > 0);
  const grid=w.state.spatialGrid, original=FangPass.prototype.finish;
  const body=w.living.get(id), fang=body?.massPoints[cell-1];
  assert.ok(fang && fang.nodeType === NodeType.PREDATOR, 'Select a fang in the starting world');
  assert.ok(!('observeLoad' in grid));
  const row={ id, cell, tick:w.tick+1, hit:null };
  // The callback runs after wear. Keep thickness just before this hit,
  // including material already removed by earlier fangs in the same pass.
  const rims = new WeakMap();
  function remember(p) {
    if (p.ring) rims.set(p,{thickness:p.ring.thickness.slice(),arcs:p.ring.arcs?.slice()});
    else rims.delete(p);
  }
  function record(a, prey, p, target, tooth, load, before, after, paid) {
    if (a !== body || p !== fang) {
      if (load?.patch && !row.hit) remember(target);
      return;
    }
    assert.equal(row.hit,null);
    const hardness=prey.surfaceGenes.hardness;
    const { x,y,ux,uy,first,tip,radius }=tooth;
    // A geometric contact without a closing load has no sampled footprint.
    // A whole-cell mean would misstate the material the tip met.
    const resolved=w.rules<RING_RULES || !!load?.patch;
    if (load?.patch) {
      const {start,count,meanBefore}=load.patch;
      const prior=rims.get(target);
      const thickness=prior?.thickness ?? Array(SECTORS).fill(meanBefore);
      const arcs=load.patch.continuous && (prior?.arcs ?? [SECTORS,meanBefore]);
      const mean=k=>arcs ? arcMean(arcs,k,count) : Array.from({length:count},(_,j)=>thickness[(k+j)%SECTORS])
        .reduce((a,b)=>a+b,0)/count;
      assert.ok(Math.abs(mean(start)-before)<1e-12);
      assert.ok(Math.abs(mean(start+SECTORS/2)-load.patch.opposite)<1e-12);
      row.rim={start,count,thickness,...(arcs && {arcs})};
    }
    row.hit={ victim:prey.id, target:prey.massPoints.indexOf(target)+1, hardness, paid,
      ...(resolved ? { before, after, sharpness:load?.sharpness,
        clear:load?.sharpness === 0 ? null : before * layerWork(row.diameter,hardness,load?.sharpness) } : { clear:null }),
      ...(load?.patch && { sectors:load.patch.count, opposite:load.patch.opposite }),
      ...(load && { pose:{fang:p.radius,target:radius,first,signed:load.signed,
        x:tip?x*ux+y*uy:Math.sqrt(tooth.d2),y:tip?y*ux-x*uy:0},tipRatio:tip/p.radius,friction:load.friction,normal:load.normal }),
      work:load?.work ?? 0, closingWork:load?.normalWork ?? 0, slip:load?.signed ?? null };
  }
  // The pass is synchronous. Release this offline probe before waiting
  // for any GPU readback. Never edit an animal in another world.
  let finished;
  try {
    FangPass.prototype.finish=function(population,config,g) {
      // Forward the full pass, including the pre-step joint positions that
      // turn worn coating. Dropping them freezes all the rims in this fork.
      if (g !== grid) return original.apply(this,arguments);
      assert.ok(population.includes(body) && !fang.detached && body.massPoints.includes(fang));
      assert.equal(row.gene,undefined);
      const previous=fang.predatorRadiusGene;
      row.gene=gene ?? previous;
      assert.equal(body._sanitizePredatorRadiusGene(row.gene),row.gene,'Outside the gene range');
      try {
        fang.predatorRadiusGene=row.gene;
        const tooth=projectFang(body,fang,config);
        row.diameter=2*(tooth.tip || fang.radius);
        row.core=!tooth.tip;
        row.strength=tooth.strength;
        row.baseSap=config.ENERGY_SAPPED_PER_PREDATION_BASE +
          config.ENERGY_SAPPED_PER_PREDATION_MAX_BONUS*tooth.strength;
        // Turning the rim changes its angle only. The ordered material
        // array and the solver's contact indices use the same frame.
        if (w.rules>=RING_RULES) for (const b of population)
          for (const p of b.massPoints) if (p.ring) {
            if (continuous) convertRim(p.ring);
            remember(p);
          }
        Object.defineProperty(grid,'observeLoad',{configurable:true,value:record});
        if (continuous) {
          const args=Array.from(arguments);
          args[1]=Object.create(config,{EVOLUTION_RULES:{value:ARC_RULES}});
          return original.apply(this,args);
        }
        return original.apply(this,arguments);
      } finally {
        delete grid.observeLoad;
        fang.predatorRadiusGene=previous;
      }
    };
    finished=advance(w,!!w.fluid.solver);
  } finally { FangPass.prototype.finish=original; }
  await finished;
  assert.notEqual(row.gene,undefined,'The animal did not reach the contact pass');
  return row;
}

export async function compareWidths(open,id,cell,genes,compareArcs=false) {
  const baseline=await open();
  let initial,end,seed,scale,rules;
  try {
    ({seed,scale,rules}=baseline);
    if (compareArcs) assert.equal(rules,ARC_RULES-1,'Start the arc comparison from rules 132');
    initial=await digest(baseline);
    await advance(baseline,!!baseline.fluid.solver);
    end=await digest(baseline);
  } finally { baseline.dispose(); }
  const rows=[],continuous=[];
  for (const gene of [undefined,...genes]) {
    const w=await open();
    try {
      assert.equal(await digest(w),initial,'Source changed');
      rows.push(await measureFang(w,id,cell,gene));
      if (gene === undefined) assert.equal(await digest(w),end,'Observer changed the original world');
    } finally { w.dispose(); }
    if (!compareArcs) continue;
    const copy=await open();
    try {
      assert.equal(await digest(copy),initial,'Source changed');
      const alt=await measure(copy,id,cell,gene,true), old=rows.at(-1);
      const geometry=r=>[r.gene,r.diameter,r.hit?.victim,r.hit?.target,r.hit?.pose,
        r.hit?.closingWork,r.hit?.work,r.hit?.hardness,r.rim?.thickness];
      assert.deepEqual(geometry(alt),geometry(old),'Another strike changed the comparison');
      continuous.push(alt);
    } finally { copy.dispose(); }
  }
  return {seed,scale,rules,initial,end,rows,...(compareArcs && {continuous})};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options=Object.fromEntries(['resume','id','cell','genes'].map(k=>[k,{type:'string'}]));
  const {values:v}=parseArgs({options:{...options,'compare-arcs':{type:'boolean'},'compare-friction':{type:'boolean'},'native-gpu':{type:'boolean'},html:{type:'boolean'},help:{type:'boolean'}}});
  if (v.help || !v.resume || !v.id || !v.cell) {
    console.error('node scripts/audit-fang-width.mjs --resume PREVIOUS.ngz --id 106 --cell 12 [--genes 0.2,3,7,10,14 --native-gpu --html --compare-friction | --compare-arcs]');
    if (!v.help) process.exitCode=1;
  } else {
    const gpu=v['native-gpu']?await nativeFlowProvider():false;
    const open=async()=>{
      const w=await readWorld(v.resume,undefined,{gpu,maxScale:MAX_HEADLESS_SCALE});
      if (!!w.fluid.solver !== !!gpu) {
        w.dispose();
        throw new Error('Match solver to save');
      }
      return w;
    };
    const genes=(v.genes??'0.2,3,7,10,14').split(',').map(Number);
    assert.ok(!(v.html && v['compare-arcs']),'The paired arc comparison emits JSON only');
    const study=await compareWidths(open,Number(v.id),Number(v.cell),genes,v['compare-arcs']);
    if (v['compare-friction']) {
      const {id,cell,hit}=study.rows[0];
      assert.ok(hit?.friction>0,'Select a contact with friction at the original width');
      // A second, independent control. Never combine the altered width
      // with a change in friction or infer new brain inputs from work.
      study.friction=await replayFangFriction({ source:v.resume,gpu,attacker:id,fang:cell,
        prey:hit.victim,target:hit.target });
      assert.equal(study.friction.initial,study.initial);
      assert.equal(study.friction.referenceImpact,study.end);
    }
    console.log(v.html?widthReport(study):JSON.stringify(study));
  }
}
