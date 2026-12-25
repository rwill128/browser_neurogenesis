// Loaded only in a private replay. Suppress the sampled signal, never a
// physical strike, a victim's reaction or an independently powered motor.
import { PREY_SENSE_RULES, PURSUIT_RULES } from '../full-sim/js/classes/motionGene.mjs';
const controls = {
  'no-turn':'omitPursuitTurn', 'no-intercept':'omitIntercept',
  'no-draw':'omitGripDraw', 'no-memory':'omitTargetFidelity',
};
export const preyModes = ['normal','off','no-thrust','no-jaw',...Object.keys(controls)];
export function preyTrial(w, id, target, mode, at=w.tick) {
  if (!(w.rules>=PREY_SENSE_RULES) || !preyModes.includes(mode) || id===target ||
      !Number.isSafeInteger(at) || at<w.tick) throw Error('Invalid prey control');
  const grid=w.state.spatialGrid;
  const trial={intercepted:0,fromTarget:0,paid:[]};
  if (grid.observePrey || grid.observeExchange) throw Error('An existing observer owns this trial');
  if (controls[mode]) {
    if (w.rules<PURSUIT_RULES || grid[controls[mode]]) throw Error('Pursuit control unavailable');
    trial.omissions=0;
    grid[controls[mode]]=b=>{
      if (b.id!==id || w.tick<=at) return false;
      trial.omissions++;
      return true;
    };
  }
  grid.observePrey={course(b,cue){
    if (b.id!==id || w.tick<=at) return;
    trial.intercepted++;
    if (mode==='off') cue.off=true;
    if (mode==='no-jaw') cue.omitJaw=true;
    if (mode==='no-thrust') cue.omitThrust=true;
  }};
  grid.observeExchange=(b,v,n)=>{
    if (b.id!==id || w.tick<=at || !(n>0)) return;
    trial.paid.push({tick:w.tick,target:v.id,energy:n});
    if (v.id===target) trial.fromTarget+=n;
  };
  return trial;
}
