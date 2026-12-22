import { copyBirthTurn, validBirthTurn } from './birthTurns.mjs';
import { GRIP_COMBAT_RULES, validOpenCombat } from './gripHistory.mjs';
import { CLASP_RULES, MAX_CONDUCTANCE } from '../full-sim/js/classes/claspGenes.mjs';
import { RESPONSE_RULES } from '../full-sim/js/classes/membraneResponse.mjs';
import { GRIP_FLOOR, gripBalance, precedingFlow } from '../full-sim/js/engine/gripBalance.mjs';
import { NodeType } from '../full-sim/js/classes/constants.js';
import { motorImpulse } from './recoilHistory.mjs';

const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
const positive = x => Number.isFinite(x) && x >= 0;

export const isMotor=p=>p?.nodeType===NodeType.JET || p?.nodeType===NodeType.SWIMMER;

// Query only selected or recorded grips, never the population at large.
// Sign is always relative to the initiating cell, independent of selection.
export function motorReceipt(world,row){
  const flow=precedingFlow(row,world.tick);
  if(!flow)return;
  const recipient=world.living.get(flow>0?row.b:row.a);
  const point=recipient?.massPoints[flow>0?row.j:row.i];
  if(!isMotor(point))return;
  const impulse=motorImpulse(recipient,point,world.tick);
  if(impulse!==undefined)return {flow,impulse};
}

function copyBalance(s,row,world){
  const copy={...s};
  // The solver reuses the opening and closing arrays for a persistent
  // attachment. A paused inspection or film must own the frame it saw.
  for(const key of ['washA','washB']){
    const w=s[key];
    if(w)copy[key]={...w,before:w.before.slice(),after:w.after.slice()};
  }
  const motor=world&&motorReceipt(world,row);
  if(motor)copy.motor=motor;
  return copy;
}

export function packClasp(row,tick,wounded,includeBalance=true,world){
  const copy={...row},s=includeBalance&&gripBalance(row,tick);
  if(wounded)copy.wounded=true;
  const turn=copyBirthTurn(world,row);
  if(turn)copy.birthTurn=turn;
  if(s)copy.balance=copyBalance(s,row,world);
  return copy;
}

// A paused selection can arrive without a new display packet. Bind it to
// the exact rows in that frame, independent of slot changes in later frames.
export function inspectBalances(world,id){
  let readings;
  for(const r of world.clasps??[]){
    if(r.a!==id&&r.b!==id)continue;
    const s=gripBalance(r,world.tick);
    if(s)(readings??=[]).push([r.a,r.i,r.b,r.j,r.age,copyBalance(s,r,world)]);
  }
  return readings;
}

export function readBalances(view,detail){
  const list=detail?.gripBalances;
  if(list===undefined)return;
  if(!Array.isArray(list)||!list.length||!view.clasps||list.length>view.clasps.length)
    throw Error('Invalid grip balance list.');
  const seen=new Map();
  for(const r of view.clasps){
    if(r.a!==detail.id&&r.b!==detail.id)continue;
    const entry=list[seen.size];
    if(!Array.isArray(entry)||entry.length!==6||entry[0]!==r.a||entry[1]!==r.i||
        entry[2]!==r.b||entry[3]!==r.j||entry[4]!==r.age||!entry[5]||
        !validBalance({...r,balance:entry[5]},view))
      throw Error('Invalid grip balance detail.');
    seen.set(r,entry[5]);
  }
  if(seen.size!==list.length)throw Error('Missing grip balance subject.');
  return seen;
}

function validMotor(m,row){
  if(m===undefined)return true;
  if(!m || row.age<2 || !Number.isFinite(m.flow) || !m.flow || !positive(m.impulse))return false;
  const total=m.flow>0 ? row.forward : row.backward;
  const now=Math.sign(m.flow)===Math.sign(row.flow)?Math.abs(row.flow):0;
  return Math.abs(m.flow)+now<=total+Number.EPSILON*total;
}

function validWash(w,removed,paid){
  if(w===undefined)return true; // earlier recordings and surfaces without a patch
  if(!w||!fraction(w.activity)||!fraction(w.match)||!positive(w.local)||
    !Array.isArray(w.before)||!Array.isArray(w.after)||w.before.length!==4||w.after.length!==4)return false;
  let load=0;
  for(let i=0;i<4;i++){
    const x=w.before[i],y=w.after[i];
    if(!fraction(x)||!fraction(y)||y>x||(!removed&&x!==y))return false;
    load+=x;
  }
  if(!removed)return true;
  if(!load||!w.local||!w.match||!w.activity||paid>w.local*(1+1e-12)||removed>load+1e-12)return false;
  const left=Math.max(0,1-removed/load);
  // All four loads lose the same fraction. Account for the round trip
  // from amount to concentration at the target's radius.
  return w.after.every((y,i)=>Math.abs(y-w.before[i]*left)<=1e-12);
}

function validBalance(row,view){
  const s=row.balance;
  // Earlier recordings and the first frame straight after resuming
  // have no observation. Do not reconstruct one from end-of-tick stores.
  if(s===undefined)return true;
  return view.rules>=RESPONSE_RULES && s && s.tick===view.tick && validMotor(s.motor,row) && fraction(s.strength) &&
    s.strength>GRIP_FLOOR && positive(s.a) && positive(s.b) &&
    positive(s.paidA) && positive(s.paidB) && !!s.paidA===!!row.scrubB && !!s.paidB===!!row.scrubA &&
    validWash(s.washA,row.scrubB,s.paidA) && validWash(s.washB,row.scrubA,s.paidB) &&
    // Rounding 1 - gate may give 1 for two nearly closed pores.
    (s.restriction===null ? !row.conductance : fraction(s.restriction) &&
      row.conductance<=MAX_CONDUCTANCE*(1-s.restriction+Number.EPSILON)) &&
    (!row.flow || (row.conductance>0 && Math.sign(row.flow)===Math.sign(s.a-s.b)));
}

// Verify both endpoints after the living roster has been updated. On a
// recording, looking at cellCount avoids materialising any body geometry.
export function readClasps(rows, view, count) {
  if (rows === undefined) return;
  if (!(view.rules >= CLASP_RULES) || !Array.isArray(rows) || !rows.length || rows.length*2 > count)
    throw Error('Invalid clasp roster.');
  const busy = new Map();
  function available(id,i) {
    const body = view.living.get(id);
    if (!body || !Number.isSafeInteger(i) || i < 0 || i >= (body.cellCount ?? body.massPoints.length))
      return false;
    let sites = busy.get(id);
    if (!sites) busy.set(id, sites = new Set());
    if (sites.has(i)) return false;
    sites.add(i);
    return true;
  }
  for (const r of rows) {
    if (!r || !Number.isSafeInteger(r.a) || !Number.isSafeInteger(r.b) || r.a === r.b || !available(r.a,r.i) || !available(r.b,r.j) ||
        !Number.isSafeInteger(r.age) || r.age < 1 || r.age > view.tick || !fraction(r.match) || !fraction(r.conductance) ||
        r.conductance > MAX_CONDUCTANCE || !fraction(r.tension) || !positive(r.forward) || !positive(r.backward) ||
        !Number.isFinite(r.flow) || r.flow > r.forward || -r.flow > r.backward ||
        !positive(r.cleanA) || !positive(r.cleanB) || !fraction(r.scrubA) || !fraction(r.scrubB) ||
        r.scrubA > r.cleanA || r.scrubB > r.cleanB)
      throw Error('Invalid clasp state.');
    if(!validBalance(r,view))throw Error('Invalid grip balance.');
    if(!validBirthTurn(r,view))throw Error('Invalid birth reversal.');
    if (r.wounded!==undefined && (!(view.rules>=GRIP_COMBAT_RULES) || r.wounded!==true) ||
        view.rules>=GRIP_COMBAT_RULES && !validOpenCombat(view.living.get(r.a),view.living.get(r.b),view.tick,!!r.wounded))
      throw Error('Invalid wounded pair.');
  }
  return rows;
}

export function readArmorRow(row,count) {
  if (!Array.isArray(row) || row.length < 3 || row.length > 1+count*2 || !(row.length%2))
    throw Error('Invalid hardened tissue.');
  let last = -1;
  for (let k=1; k<row.length; k+=2) {
    const i=row[k];
    if (!Number.isSafeInteger(i) || i<=last || i>=count || !fraction(row[k+1]) || !row[k+1])
      throw Error('Invalid hardened tissue.');
    last=i;
  }
  return row;
}

export function readArmorPoint(p,i,row,k) {
  if (row && row[k] === i) {
    p.reactionArmor=row[k+1];
    return k+2;
  }
  p.reactionArmor=undefined;
  return k;
}
