import assert from 'node:assert/strict';
import test from 'node:test';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';
import { fringeSignal, fringeUpkeep, strongestFringe, FRINGE_RULES, FRINGE_SLOT } from '../../sim-server/public/full-sim/js/classes/mouthFringe.mjs';
import { ORGAN_INPUTS } from '../../sim-server/public/full-sim/js/classes/organSenses.mjs';
import { CONTACT, SIGHT, coreColumns, temporalColumns } from '../../sim-server/public/full-sim/js/classes/temporal.mjs';
import { validCommands } from '../../sim-server/public/full-sim/js/classes/commandFeedback.mjs';
import { initialFringe, fitFringe, predictFringe } from '../../sim-server/public/full-sim/js/classes/fringeForecast.mjs';
import { createBasin } from '../../sim-server/public/observatory/world.mjs';
import { checkpointFrames, loadFrames } from '../../sim-server/public/observatory/checkpoints.mjs';
import { decodeBody, encodeBody } from '../../sim-server/public/observatory/specimens.mjs';
import { observeLife } from '../../sim-server/public/observatory/activity.mjs';
import { packView, unpackDisplay } from '../../sim-server/public/observatory/viewPacket.mjs';
import { drawFringes } from '../../sim-server/public/observatory/fringeView.mjs';
import { digest } from '../../scripts/replay-world.mjs';
import { auditFringe } from '../../scripts/audit-fringe.mjs';

const brain = b => b.brain?.brainNode?.neuronData;
async function world(t, rules=FRINGE_RULES) {
  const w = await createBasin({ rules, seed:11, scale:1, habitat:'archipelago', gpu:false });
  t.after(() => w.dispose());
  return w;
}

test('the current fringe reads real particle disks across shortened periodic bins without consuming them', () => {
  const cfg = { WORLD_WIDTH:37, WORLD_HEIGHT:27, GRID_CELL_SIZE:10 };
  const mouth = { pos:{x:1,y:1}, radius:2 };
  const food = { pos:{x:34,y:1}, radius:1, life:1, walkAge:12 };
  const grid = Array.from({length:12},()=>[]);
  grid[3].push({particleRef:food});
  const sense = gene=>fringeSignal(mouth,gene,grid,cfg);
  cfg.EVOLUTION_RULES=206;
  assert.equal(sense(1),.75);
  assert.equal(sense(.5),.5);
  cfg.EVOLUTION_RULES=205;
  assert.equal(sense(1),.5);
  assert.equal(sense(.5),0);
  assert.equal(sense(0),0);
  assert.equal(food.walkAge,12);
  food.radius=2;
  assert.equal(sense(0),1);
  food.radius=1;
  food.pos.x=36;
  assert.equal(sense(0),1);
  food.isEaten=true;
  assert.equal(sense(1),0);
  food.isEaten=false;
  food.life=0;
  assert.equal(sense(1),0);
  grid[11].push({pointRef:{}},{particleRef:{pos:{x:36,y:26},radius:1,life:1,detritusEnergy:4}});
  grid.pointCounts=new Uint32Array(12);
  grid.pointCounts[11]=1;
  assert.equal(sense(0),1);
  assert.equal(fringeUpkeep(0),0);
  assert.equal(fringeUpkeep(1),4*fringeUpkeep(.5));
});

test('a new brain must learn the sign of the association and a full reserve cannot teach a false miss', () => {
  const positive=initialFringe(.8), negative=initialFringe(.8);
  assert.equal(predictFringe(positive,-1,30,1),-1);
  for (let i=0;i<8;i++) {
    fitFringe(positive,1,60,15-predictFringe(positive,0,60,1));
    fitFringe(negative,1,60,-15-predictFringe(negative,0,60,1));
  }
  assert.ok(positive.gain>12);
  assert.equal(negative.gain,-positive.gain);
  const prior={...positive};
  fitFringe(positive,1,0,-80);
  fitFringe(positive,0,50,100);
  assert.deepEqual(positive,prior);
  assert.equal(predictFringe(positive,0,5,1),5);
  assert.equal(predictFringe(positive,-.2,50,0),-.2);
  fitFringe(positive,1,60,-positive.gain);
  assert.ok(positive.gain<prior.gain);
});

test('mouth input has its own neural address, unchanged eye signals and no extra motor', async t=>{
  const old=await world(t,134), w=await world(t);
  let mouths=0, eyes=0;
  for (const b of w.population) {
    const nd=brain(b), prior=brain(old.living.get(b.id));
    if (!nd?.weightsHH) continue;
    assert.deepEqual(nd.policyLayout.outputs,prior.policyLayout.outputs);
    assert.deepEqual(nd.weightsIH,prior.weightsIH);
    const cols=nd.policyLayout.inputs, input=new Array(cols.length).fill(0);
    const at=i=>input.length-(b.massPoints.length-i)*ORGAN_INPUTS+FRINGE_SLOT;
    const contacts=temporalColumns(nd.policyLayout,{...b.temporalGene,mask:CONTACT});
    const vision=temporalColumns(nd.policyLayout,{...b.temporalGene,mask:SIGHT});
    let peak=0;
    for (const [i,p] of b.massPoints.entries()) {
      const j=at(i);
      if (p.nodeType===N.EATER) {
        mouths++;
        assert.ok(cols[j].endsWith('/Mouth fringe'));
        assert.ok(coreColumns(nd.policyLayout).includes(j) && contacts.includes(j) && !vision.includes(j));
        input[j]=peak=(i+1)/(b.massPoints.length+1);
        assert.ok(!validCommands(b,134));
        const name=cols[j];
        cols[j]=name.replace('Mouth fringe','Transmittance');
        assert.ok(!validCommands(b,135) && !validCommands(b));
        cols[j]=name;
      } else {
        assert.equal(cols[j],prior.policyLayout.inputs[j]);
        input[j]=1;
        if (p.nodeType===N.EYE) {
          eyes++;
          assert.ok(vision.includes(j) && !contacts.includes(j));
        }
      }
    }
    assert.equal(strongestFringe(b.massPoints,input,ORGAN_INPUTS),peak);
    assert.ok(validCommands(b,135) && validCommands(b));
  }
  assert.ok(eyes>0 && mouths>0);
});

test('a pending prediction resumes exactly and the finder uses a settled correction, including in a recording',async t=>{
  const w=await world(t), b=w.population.find(b=>brain(b)?.outputVectorSize && b.numEaterNodes);
  const p=b.massPoints.find(p=>p.nodeType===N.EATER);
  const place=()=>Object.assign(w.state.particles.find(q=>q.life>0&&!q.isEaten).pos,p.pos);
  place();w.step();w.step();place();w.step();
  const f=brain(b).expectation.fringe;
  assert.equal(f.samples,1);
  assert.equal(f.pending,1);
  assert.ok(brain(b).expectation.pending>f.ordinary+1);
  const copy=await loadFrames(checkpointFrames(w),undefined,{gpu:false});
  t.after(()=>copy.dispose());
  assert.equal(await digest(w),await digest(copy));
  const inspect=()=>decodeBody(encodeBody(b),w.state,135);
  for(const [obj,key,value] of [[f,'pending',.25],[f,'ordinary',.75],[f,'information',.5],
    [f,'gain',129],[f,'before',NaN],[f.recent,'paid',-1],[f,'reach',-1],[f,'samples',-1]]) {
    const before=obj[key];obj[key]=value;
    assert.throws(inspect,/Invalid/);
    obj[key]=before;
  }
  assert.ok(inspect());
  const read=()=>unpackDisplay(packView(w,b.id).packet);
  assert.equal(read().living.get(b.id).mouthForecast,false);
  w.step();copy.step();
  assert.equal(await digest(w),await digest(copy));
  const display=read();
  assert.equal(display.living.get(b.id).mouthForecast,true);
  assert.equal(observeLife(display,'mouthForecast').count,observeLife(w,'mouthForecast').count);
  assert.ok(observeLife(w,'mouthForecast').count>0);
  assert.equal(display.development.fringeReach,b.surfaceGenes.fringe);
  for(let i=0;i<60;i++){w.step();copy.step();}
  assert.equal(await digest(w),await digest(copy));
});

test('the selected outline follows the present anatomy and respects chart scale and the seam',()=>{
  const circles=[];
  const ctx={save(){},restore(){},moveTo(){},lineTo(){},beginPath(){},stroke(){},arc:(x,y,r)=>circles.push([x,y,r])};
  const b={massPoints:[{nodeType:N.EATER,radius:2,pos:{x:98,y:40}},{nodeType:N.PREDATOR}]};
  const w={width:100,height:100,living:new Map([[0,b]]),rules:135,buffers:true,selectedId:0,development:{fringeReach:.5}};
  const v={w:240,h:140,x:2,y:40,z:6};
  assert.ok(drawFringes(ctx,w,v,0));
  assert.deepEqual(circles,[[96,70,18]]);
  assert.ok(drawFringes(ctx,{...w,rules:206},v,0));
  assert.deepEqual(circles.at(-1),[96,70,24]);
  assert.equal(drawFringes(ctx,{...w,rules:134},v,0),false);
  assert.equal(drawFringes(ctx,{...w,selectedId:1},v,0),false);
  assert.equal(drawFringes(ctx,{...w,development:{fringeReach:2}},v,0),false);
});

test('fitting alternative forecasts in historical and current runs leaves both whole worlds untouched',async t=>{
  for(const rules of [134,135]) {
    const w=await world(t,rules), control=await world(t,rules);
    for(let i=0;i<81;i++)control.step();
    const r=await auditFringe(w,{warmup:20,ticks:60,expect:await digest(control)});
    assert.equal(r.first,21);
    assert.equal(r.last,80);
    assert.equal(r.metrics.all.n,r.metrics.held.n+r.metrics.fresh.n);
    assert.ok(r.metrics.all.n>100);
    assert.ok(!('observeFood' in w.state.spatialGrid));
    await assert.rejects(auditFringe(w,{warmup:-1,ticks:10}));
  }
});
