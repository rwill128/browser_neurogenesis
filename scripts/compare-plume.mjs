#!/usr/bin/env node
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { plumeReport } from './plume-report.mjs';
import { modes, traceFamily } from '../sim-server/public/observatory/plumeTrial.mjs';

const dir = process.argv[2];
if (!dir) throw Error('Use node scripts/compare-plume.mjs DIR');
const read = async key => JSON.parse(await readFile(join(dir,key+'.json'),'utf8'));
// Attribute new deposits before any intervention. Existing pigment can
// arrive from a different basin or remain after its producer dies.
const ledger = [];
const deposits = ['firstTick,lastTick,emitters,localEmitters,branchEmitters,localBranchEmitters,branchShare,localBranchShare'];
let previous = 0;
for (const tick of [...Array.from({length:27},(_,i)=>600*(i+1)),16620]) {
  const { pedigree, rows, size } = await read('stock'+tick);
  ledger.push(...pedigree);
  const branch = traceFamily(ledger,168);
  const { x,y } = ledger[168];
  // 8× Archipelago. Survey coordinates are strength-weighted grid sums.
  const distance = (a,b,period) => a-b-period*Math.round((a-b)/period);
  const all = rows.filter(r=>r.green>0);
  const local = all.filter(r=>Math.hypot(
    distance(4800*r.x/r.strength/size,x,4800),
    distance(3520*r.y/r.strength/size,y,3520))<500);
  const member = r=>branch.has(r.id);
  const amount = list=>list.reduce((sum,r)=>sum+r.green,0);
  const share = list=>list.length ? (amount(list.filter(member))/amount(list)).toFixed(8) : 'na';
  deposits.push([previous+1,tick,all.length,local.length,all.filter(member).length,
    local.filter(member).length,share(all),share(local)].join(','));
  previous = tick;
}
await writeFile(join(dir,'green-sources.csv'),deposits.join('\n')+'\n');
const trials = [], rows = [], hashes = [], individuals = [];
for (const [name,label] of [
  ['focus-168-7200','02:00 · Before the plume spread'],
  ['focus-168-12000','03:20 · Established plume'],
  ['focus-168-16620','04:37 · Entire family'],
  ['exact-168-16620','04:37 · Only recent producers'],
  ['559-7200','02:00 · Second colony'],
]) {
  const arms = await Promise.all(modes.map(mode=>read(name+'-'+mode)));
  const [control] = arms;
  const { start, ticks, step, ancestor, producers } = control;
  assert.deepEqual([control.seed,control.scale,control.habitat,control.controller,control.rules],
    [1321,8,'archipelago','adaptive',147]);
  assert.equal(new Set(producers).size,producers.length);
  const first = control.frames[0].tick, exact = name.startsWith('exact');
  if (exact) assert.deepEqual(control.opening,{tick:16672,n:1243,births:4094,deaths:3555,gen:18});
  const note = exact
    ? 'Only the '+producers.length+' living members of #168’s family that released green dye in the preceding 52 ticks are treated. Their offspring can emit normally. White dots track these producers and their descendants.'
    : 'All descendants of #'+ancestor+' are treated, including new offspring through either parent. '+producers.length+' living members released green dye in the preceding '+(start===16620?420:600)+' ticks. The water already present stays in both copies.';
  trials.push({ label, note, arms });
  for (const [i,a] of arms.entries()) {
    assert.equal(a.mode,modes[i]);
    for (const key of ['begin','controller','seed','scale','habitat','rules','start','ticks','step','ancestor','center','producers'])
      assert.deepEqual(a[key],control[key],name+' '+key);
    assert.equal(a.frames.length,ticks/step+1);
    assert.equal(a.frames[0].map,control.frames[0].map);
    const cohort = new Set(producers);
    if (exact) {
      assert.deepEqual(a.opening,control.opening);
      assert.deepEqual(a.responses,control.responses);
      assert.deepEqual(a.responses.map(([id])=>id),producers);
      const dead = new Map(a.lost.map(([t,id])=>[id,t]));
      for (const [id,response,tint,x,y] of a.responses) {
        const children = a.births.filter(([,,p,d])=>p===id || d===id);
        individuals.push([a.mode,id,response,tint,x,y,dead.get(id) ?? '',children.length,
          children.filter(([,child])=>!dead.has(child)).length]);
      }
    }
    const groupAtStart = a.frames[0].focal;
    const fieldAtStart = a.frames[0].other;
    const sent = exact?'sources':'kin';
    const last = a.frames.at(-1);
    assert.ok(last[sent].attempts>0);
    if (i===1 || i===2) assert.equal(last[sent].sent,0);
    else assert.equal(last[sent].attempts,last[sent].sent);
    if (a.mode==='free') assert.ok(Math.abs(last[sent].cost)<1e-6);
    else assert.ok(last[sent].cost>0);
    if (exact) assert.equal(a.frames[0].focal,cohort.size);
    hashes.push([name,a.mode,a.begin,a.last]);
    for (const [j,f] of a.frames.entries()) {
      const {tick,kin,others,sources}=f;
      assert.equal(tick,first+j*step);
      assert.equal(f.focal,groupAtStart+kin.born-kin.deaths);
      assert.equal(f.other,fieldAtStart+others.born-others.deaths);
      assert.equal(f.producersAlive,cohort.size-sources.deaths);
      assert.equal(sources.born,a.births.filter(([t,,p,d])=>t<=tick && (cohort.has(p)||cohort.has(d))).length);
      if (a.lost) assert.equal(sources.deaths,a.lost.filter(([t,id])=>t<=tick && cohort.has(id)).length);
      if (exact) {
        const dead = new Set(a.lost.filter(([t])=>t<=tick).map(([,id])=>id));
        f.childrenAlive = a.births.filter(([t,id,p,d])=>
          t<=tick && !dead.has(id) && (cohort.has(p)||cohort.has(d))).length;
      }
      rows.push({ name,mode:a.mode,tick,focal:f.focal,births:f.born,deaths:kin.deaths,original:f.original,
        exactTint:f.exact,dormantOrDrifting:f.seeds,producers:cohort.size,producersAlive:f.producersAlive,
        producerBirths:sources.born,survivingChildren:f.childrenAlive ?? 'na',producerTicks:sources.ticks,producerPhoto:sources.photo,
        other:f.other,otherBirths:others.born,otherDeaths:others.deaths,otherNearby:f.local,
        green:f.green,greenNearby:f.localGreen,meanGreenExcess:f.excess,
        memberTicks:kin.ticks,photo:kin.photo,food:kin.meals,prey:kin.prey,
        workCost:kin.cost,treatedWorkCost:f[sent].cost,treatedAttempts:f[sent].attempts,treatedReleases:f[sent].sent });
    }
    console.log(name,a.mode,'living',last.focal,'born',last.born,'producers',producers.length,
      'alive',last.producersAlive,'children',last.sources.born,'others',last.other,
      'green %',(100*last.green).toFixed(1),'local %',(100*last.localGreen).toFixed(1));
  }
}
assert.equal(trials[0].arms[0].last,trials[4].arms[0].last);
const keys=Object.keys(rows[0]);
const rounded=x=>typeof x==='number'&&!Number.isInteger(x)?+x.toFixed(6):x;
const data = [keys,...rows.map(r=>keys.map(k=>rounded(r[k])))].map(row=>row.join(',')).join('\n')+'\n';
assert.ok(!data.includes('NaN')&&!data.includes(',,'));
await writeFile(join(dir,'green-plume.csv'),data);
await writeFile(join(dir,'green-producers.csv'),['mode,id,response,tint,x,y,deathTick,children,survivingChildren',
  ...individuals.map(row=>row.map(rounded).join(','))].join('\n')+'\n');
await writeFile(join(dir,'green-states.csv'),['name,mode,initial,final',...hashes.map(h=>h.join(','))].join('\n')+'\n');
await writeFile(join(dir,'green-plume.html'),plumeReport({
  title:'Did the green plume help its producers?',
  summary:'Five paired tests in one 8× Archipelago. Choose a trial, replay both copies and select a measure to compare it over time. Green coverage counts water cells where green exceeds both red and blue by more than 60 on a 255-point scale.',
  trials,
}));
