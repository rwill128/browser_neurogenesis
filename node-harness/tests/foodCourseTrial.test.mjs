import test from 'node:test';
import assert from 'node:assert/strict';
import { observeCourse, compareCourses } from '../../scripts/food-course.mjs';
import { TRIAL } from '../../sim-server/public/full-sim/js/classes/trialControl.mjs';
import { NodeType as N } from '../../sim-server/public/full-sim/js/classes/constants.js';

const base = new URL('../../sim-server/public/',import.meta.url).href;

test('census separates inherited approach from anatomy, silence and physical loss', async ()=>{
  const animal = (on, approach, generation, ...types) => ({
    motionGene:{foodSense:on,foodApproach:approach},
    generation, massPoints:[N.EATER,...types].map(nodeType=>({nodeType})),
  });
  const population = [
    animal(1,.9,1,N.SWIMMER), animal(1,1,0,N.JET,N.EYE),
    animal(0,1,0,N.SWIMMER), animal(1,.3,1,N.JET),
    animal(1,1,1,N.FOOT), animal(1,1,1,N.JET,N.FOOT),
    animal(1,.9,1,N.FOOT,N.FOOT,N.NEURON), animal(0,1,0,N.FOOT),
    animal(1,.9,0,N.FOOT), animal(1,1,1,N.JET),
  ];
  population.at(-2).massPoints[1].detached=true;
  population.at(-1).massPoints[0].detached=true;
  const w={population, rules:208, tick:9, scale:4, habitat:'tidelands', seed:1};
  const row=await observeCourse(w,{base,mode:'census'});
  assert.deepEqual(row,{seed:1,rules:208,habitat:'tidelands',scale:4,tick:9,
    living:10,equipped:8,enabled:6,approach:5,descendants:4,withoutEyesOrNeurons:3,
    footOnly:{equipped:3,enabled:2,approach:2,descendants:2,withoutEyesOrNeurons:1},
    waterOnly:{equipped:4,enabled:3,approach:2,descendants:1,withoutEyesOrNeurons:1},
    mixed:{equipped:1,enabled:1,approach:1,descendants:1,withoutEyesOrNeurons:1}});
});

// A recorder fixture independent of founder genes, fluid solver or worker
// timing. The tracked mouth crosses the x seam to reach the grain.
async function replay(mode) {
  const mouth = { pos:{x:96,y:12}, radius:1, nodeType:N.EATER };
  const b = { id:3, massPoints:[mouth], springs:[], energyCostFromJetNodes:0,
    motionGene:{foodSense:1, foodApproach:.75, foodCross:.25, foodLead:1},
    energyCostFromSwimmerNodes:0, getAveragePosition:()=>mouth.pos };
  const grain = { pos:{x:4,y:12}, radius:1, walkKey:36, walkAge:0, life:1 };
  const twin = structuredClone(grain);
  const grid = {};
  const w = { width:100,height:80,tick:10,rules:207,fluid:{backend:'fixture'},living:new Map([[3,b]]),
    state:{ spatialGrid:grid, particles:[twin,grain] },
    step() {
      const vector = this.tick++===10 ? {x:1,y:0,keep:.25} : {x:0,y:.75,keep:.25};
      grid.observeFood.course(b,mouth,grain,vector);
      b.energyCostFromJetNodes++;
      if (b[TRIAL]?.block) b[TRIAL].block();
      else mouth.pos.x = (mouth.pos.x + (this.tick===11 ? 4 : 2)) % this.width;
      if (this.tick===11) {
        grid.observeFood.bite(b,mouth,twin,2);
        this.state.particles.reverse();
      }
      if (this.tick<13) grain.pos.x++;
      if (this.tick===13 && mouth.pos.x===4) {
        grid.observeFood.contact(b,mouth,grain);
        grain.isEaten = true;
        grid.observeFood.bite(b,mouth,grain,5);
      }
    },
  };
  return observeCourse(w,{base,mode,id:3,at:11,ticks:3,film:true});
}

test('replay follows the original disk and credits only pre-contact motion across a seam', async ()=>{
  const ordinary = await replay('ordinary'), blocked = await replay('blocked');
  assert.deepEqual(ordinary.path.map(p=>[p.x,p.u]),[[96,104],[100,105],[102,106],[104,106]]);
  assert.deepEqual(ordinary.receipts,[{tick:13,cell:1,amount:5}]);
  const [a,b] = compareCourses([ordinary,blocked]);
  assert.deepEqual([a.steps,a.own,a.drift,a.original,a.other],[2,6,-2,5,2]);
  assert.deepEqual([b.steps,b.own,b.drift,b.original,b.preContactSpent],[2,0,-2,0,2]);
  assert.equal(blocked.summary.blocked,3);
  blocked.opening.index++;
  assert.throws(()=>compareCourses([ordinary,blocked]),/differs/);
});

test('present-position control keeps lateral steering and easing across the seam', async ()=>{
  const present=await replay('present'), ordinary=await replay('ordinary');
  assert.deepEqual(present.opening,ordinary.opening);
  const {x,y,keep}=present.path[1].command;
  assert.equal(x,4/Math.sqrt(65));
  assert.equal(y,-4/Math.sqrt(65));
  assert.equal(keep,1-Math.hypot(.5,.5));
});

test('opening control freezes heading only, reversal changes sign and off bypasses the drive', async ()=>{
  const opening = await replay('opening'), reversed = await replay('reversed'), off = await replay('off');
  const held = opening.path[2].command;
  assert.deepEqual([held.x,held.y,held.keep],[.75,0,.25]);
  assert.equal(reversed.path[2].command.y,-.75);
  assert.equal(off.path[2].command.off,true);
  const {candidates:[row]} = await replay('survey');
  assert.deepEqual([row.tick,row.id,row.caught,row.original,row.other],[11,3,13,5,2]);
});
