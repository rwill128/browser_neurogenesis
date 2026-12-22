import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../../sim-server/public/observatory/thornReplayData.mjs';
import {describe,caption} from '../../sim-server/public/observatory/thornScene.mjs';

const {from,to,sites,thorn,jet,arms,factor,edges,clasp}=data;
const pose=(i,t)=>arms[i].poses[t-from];

test('recorded grip experiment retains living sites, edges and every tick in both arms',()=>{
  assert.deepEqual([data.seed,data.scale,data.rules,from,to],[1340,16,166,12365,12600]);
  assert.deepEqual(pose(0,from),pose(1,from));
  assert.equal(sites[thorn].role,'Thorn');
  assert.equal(sites[jet].role,'Jet');
  assert.deepEqual(clasp.map(k=>sites[k].role),['Chloroplast','Chloroplast']);
  for(const [i,arm] of arms.entries()){
    assert.equal(arm.poses.length,to-from+1);
    for(let t=from;t<=to;t++){
      const p=pose(i,t);
      assert.equal(p.grip,!i&&t>from);
      assert.equal(p.points.length,sites.length*2);
      assert.ok(p.energy>=0&&p.energy<=100);
      assert.ok(p.activity>=0&&p.activity<=1);
      assert.equal(edges.filter(([k,l])=>p.points[2*k]!==null&&p.points[2*l]!==null).length,t<12500?15:14);
      for(let k=0;k<sites.length;k++){
        const live=k!==thorn||t<12500;
        assert.equal(Number.isInteger(p.points[2*k]),live);
        assert.equal(Number.isInteger(p.points[2*k+1]),live);
        assert.equal(p.tips.some(([a])=>k===a),live&&sites[k].role==='Thorn');
      }
    }
  }
});

test('every marker is on the struck jet and the original shaft reaches that contact',()=>{
  for(const [i,arm] of arms.entries()){
    for(const [t,hit] of Object.entries(arm.hits)){
      const p=pose(i,Number(t));
      assert.ok(hit.after>=0&&hit.after<=hit.before&&hit.before<=.206044);
      const [x,y]=hit.contact;
      assert.ok(Math.abs(Math.hypot(p.points[2*jet]-x,p.points[2*jet+1]-y)/factor-sites[jet].r)<.0002);
      const ox=p.points[2*thorn],oy=p.points[2*thorn+1],[,tx,ty]=p.tips.find(([k])=>k===thorn);
      const u=tx-ox,v=ty-oy,f=Math.max(0,Math.min(1,((x-ox)*u+(y-oy)*v)/(u*u+v*v)));
      assert.ok(Math.hypot(x-ox-u*f,y-oy-v*f)/factor<=sites[thorn].tip+.0002);
    }
  }
});

test('the second hit leaves coating in one replay and punctures the jet in the other',()=>{
  assert.deepEqual(arms.map(a=>Object.keys(a.hits).filter(t=>a.hits[t].loss>0)),[['12485'],['12447']]);
  assert.equal(describe(0,12409).detail,'No strike');
  assert.equal(describe(1,12409).label,'Coating held');
  assert.equal(describe(0,12447).detail,'0.198 → 0.015');
  assert.equal(describe(1,12447).detail,'0.137 → 0.000');
  assert.equal(describe(1,12447).label,'Jet punctured');
  assert.equal(describe(0,12485).label,'Jet punctured');
  assert.equal(describe(1,12485).detail,'No strike');
  for(const [i,t] of [12485,12447].entries()){
    assert.equal(pose(i,t).energy.toFixed(1),'5.4');
    assert.equal(pose(i,t).activity,1);
    assert.match(caption(t+1),/4%/);
  }
});
