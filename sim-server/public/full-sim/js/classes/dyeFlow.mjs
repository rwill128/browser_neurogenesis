// Visual history of actual pigment movement. Keep this out of the genome,
// world checkpoints and the solver. A recorded frame carries the ages of
// each band's latest transfer, so seeking never plays a future event.
export const DYE_FLOW_TICKS = 24;
const recent = new WeakMap();
export function noteDyeFlow(p, band, mass, tick) {
  if (mass > 0) markDyeBand(p, band, tick);
}

export function markDyeBand(p, band, tick) {
  let times = recent.get(p);
  if (!times) recent.set(p,times = new Array(6).fill(-Infinity));
  times[band] = tick;
}

// Five bits per color. Zero means no visible transfer in this window.
export function dyeFlowAges(p,tick) {
  if (p.dyeFlowAges !== undefined) return p.dyeFlowAges;
  const times = recent.get(p);
  if (!times) return 0;
  let code = 0;
  for (let i=0; i<6; ++i) {
    const age=tick-times[i];
    if (age>=0 && age<DYE_FLOW_TICKS) code |= (age+1) << (i*5);
  }
  return code;
}
