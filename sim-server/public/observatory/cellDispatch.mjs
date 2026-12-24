// A lane alternates between the two published water banks. Keep the
// actual SharedArrayBuffer views on that worker. A changed bank, arena,
// partition buffer or configuration must send a new binding.
const openings = new WeakMap();
const skies = new WeakMap();

function banks(store,field) {
  let views=store.get(field);
  if (!views) store.set(field,views=[]);
  return views;
}

export function readOpening(field,job) {
  if (job.bank===undefined) return job;
  const views=banks(openings,field);
  const slot=job.lane*2+job.bank;
  if (job.mesh) {
    // Each opening has a mutable command cursor. Never retain an old
    // motion flag, owner seed list or proposed meals in the binding.
    views[slot]={...job,mesh:{...job.mesh}};
    return job;
  }
  const base=views[slot];
  if (!base || base.mesh.generation!==job.generation) throw Error('Missing cell buffer binding');
  return {...base,from:job.from,to:job.to,mesh:{...base.mesh,step:job.step}};
}

export function readLight(field, job) {
  if (job.lightCount===undefined) return;
  const views=banks(skies,field);
  const light=job.owners.light ?? views[job.lane];
  if (!light) throw Error('Missing light buffer binding');
  views[job.lane]=job.owners.light=light;
  light.count=job.lightCount;
  light.tick=job.lightTick;
}

export class CellDispatch {
  views=[];
  light=[];
  // Physics and water settings are flat records of primitive values.
  // Compare once per world tick, independent of worker count.
  begin(settings,front) {
    this.bank=front===1 ? 1 : 0;
    const prev=this.settings;
    this.keys ??= Object.keys(settings);
    if (!prev || !this.keys.every(k=>Object.is(settings[k],prev[k]))) this.settings=settings;
  }
  opening(job,stats) {
    const {mesh,values,meta,Vx,Vy,order,from,to,lane}=job;
    const bank=this.bank, slot=lane*2+bank, prev=this.views[slot];
    if (prev && prev.values===values && prev.meta===meta && prev.Vx===Vx && prev.Vy===Vy &&
        prev.order===order && prev.settings===this.settings && prev.mesh.data===mesh.data &&
        prev.mesh.status===mesh.status && prev.mesh.offsets===mesh.offsets &&
        prev.mesh.generation===mesh.generation && prev.mesh.parametersForStep===mesh.parametersForStep) {
      stats.boundOpenings++;
      return {cells:true,bank,lane,from,to,generation:mesh.generation,step:mesh.step};
    }
    job.bank=bank;
    job.settings=this.settings;
    this.views[slot]=job;
    stats.openingBindings++;
    return job;
  }
  motion(job,stats) {
    const frame=job.owners?.light;
    if (!frame?.input || !(frame.input.buffer instanceof SharedArrayBuffer) ||
        !(frame.output?.buffer instanceof SharedArrayBuffer) ||
        !(frame.lightField?.buffer instanceof SharedArrayBuffer)) return;
    const prev=this.light[job.lane];
    job.lightCount=frame.count;
    job.lightTick=frame.tick;
    if (prev && prev.input===frame.input && prev.output===frame.output &&
        prev.lightField===frame.lightField && prev.reef===frame.reef) {
      job.owners.light=undefined;
      stats.boundSkies++;
    } else {
      this.light[job.lane]=frame;
      stats.skyBindings++;
    }
  }
}
