import { closingSpan } from '../full-sim/js/engine/closingSpan.mjs';
import { finishSupport } from '../full-sim/js/engine/tipSupport.mjs';
import { nearestImage } from '../full-sim/js/engine/topology.mjs';
import { tissueName } from './tissues.mjs';
import { DT } from './world.mjs';

// Identify just this growing point for the camera. Advance the scalar clock
// like advanceMaturation (division and rounding can be off by one tick).
// Only the solver's actual callback can make a proposal.
function due(active, ticks) {
  let t = active.elapsed, n = 0;
  while (t < active.seconds && n < ticks) {
    t = Math.min(active.seconds, t + DT);
    n++;
  }
  return t === active.seconds && n === ticks;
}

export function followTip(world, id, mature, mode) {
  if (!Number.isSafeInteger(mature) || mature <= world.tick || world.buffers)
    throw Error('Expected a future maturation tick in a private world');
  finishSupport(world, [], mode);
  const body = world.living.get(id), grid = world.state.spatialGrid;
  if (!body) throw Error('Missing opening animal #'+id);
  if (grid.observeMature || grid.observeBranchLoss) throw Error('A growth observer is already active');

  const queue = [], trail = [];
  let last = world.tick-1, center, candidate, active, target, edge;
  let pre = null, post = null, deathTick = null;
  function site(p) {
    const slot = !p || p.detached || deathTick !== null ? -1 : body.massPoints.indexOf(p);
    return slot < 0 ? null : {slot, role:tissueName(p), origin:p.policyOrigin,
      x:p.pos.x, y:p.pos.y, radius:p.radius};
  }
  function sites() {
    const stem = active?.rods[0]?.s;
    return {tip:site(active?.point), root:site(stem?.p1), target:site(target),
      stem:!!stem && deathTick === null && !stem.detached && body.springs.includes(stem)};
  }

  function offer(b, bud, config, reefs) {
    if (b !== body || b.id !== id || world.tick !== mature) return;
    if (pre) throw Error('Duplicate tip maturation');
    if (active !== bud) trail.length = 0;
    active = bud;
    const report = {}, reach = 9;
    const span = closingSpan(body,bud,reach,config,reefs,report);
    if (span) {
      target = span.p1;
      queue.push({body, active, span, reach});
    }
    pre = {tick:mature, ...report, ...sites(), rods:bud.rods.length,
      length:span?.length ?? null, energy:body.creatureEnergy};
  }
  function decide() {
    if (grid.observeMature !== offer) throw Error('Missing tip observer');
    delete grid.observeMature;
    const before = body.creatureEnergy;
    function record(code, span, price) {
      post = {tick:mature, code, ...sites(), length:span?.length ?? null, price:price ?? null,
        before, energy:body.creatureEnergy, paid:before-body.creatureEnergy, edge:!!edge};
    }
    if (queue.length) {
      finishSupport(world,queue,mode,(_,code,span,price,link) => {
        edge = link;
        record(code,span,price);
      });
    } else record(pre?.code ?? (deathTick === null ? 'missing' : 'gone'));
  }

  // Called after every complete step, including warm-up and skipped frames.
  function observe() {
    if (world.tick !== last+1) throw Error('Missing tip observation');
    last = world.tick;
    if (world.living.get(id) !== body) deathTick ??= last;
    if (last < mature && deathTick === null) {
      const bud = body.maturation?.active;
      if (bud !== candidate) {
        candidate = bud;
        if (bud && due(bud,mature-last)) active = bud;
      }
    }
    if (last === mature-1) {
      if (grid.observeMature) throw Error('A growth observer is already active');
      Object.defineProperty(grid,'observeMature',{value:offer,configurable:true});
    }
    if (last === mature) decide();
    if (deathTick !== null) return;
    const {tip,root} = sites();
    const p = tip && root ? {x:(tip.x+root.x)/2, y:(tip.y+root.y)/2} : body.getAveragePosition();
    center = center ? {x:nearestImage(p.x,center.x,world.width),y:nearestImage(p.y,center.y,world.height)}
      : {x:p.x,y:p.y};
    if (tip) {
      trail.push({x:tip.x,y:tip.y});
      if (trail.length > 19) trail.shift();
    }
  }
  function sample() {
    if (world.tick !== last) throw Error('Stale tip observation');
    const current = sites();
    const linked = !!(edge && current.tip && current.target && !edge.detached && body.springs.includes(edge));
    return {alive:deathTick === null, deathTick, ...current, edge:linked,
      restLength:linked ? edge.restLength : null, progress:active ? active.elapsed/active.seconds : null,
      trail:current.tip ? trail.filter((_,i)=>(trail.length-i-1)%3===0) : [], pre, post};
  }
  observe();
  return {observe, sample, center:() => center};
}

const ink = 'rgba(5,16,28,.91)', gold = '#ffcc74', lilac = '#d5bcff', mint = '#66f5d1';
const arms = {original:'Original', cost:'Material only', support:'Material + spring'};
const refusal = {
  range:'Out of reach', isolated:'No neighbor', multiple:'Multiple stems', detached:'Detached',
  attached:'Already linked', live:'Blocked by a neighbor', rock:'Blocked by rock',
  self:'Blocked by own body', pending:'Blocked by a birth', unfunded:'Too little energy',
  changed:'Endpoint changed', missing:'No tip matured', gone:'Animal lost',
};

export function supportOverlay(source,world,id,mode) {
  const film = document.createElement('canvas');
  const w = film.width = source.width, h = film.height = source.height;
  const ctx = film.getContext('2d',{alpha:false}), scale = Math.min(w/800,h/510,1.6);
  function stroke(color,width) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = width+2;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function ring(x,y,r,color) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,Math.PI*2);
    stroke(color,2);
  }
  function text(value,x,y,color,size,right=false) {
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillStyle = color;
    ctx.font = '600 '+size+'px system-ui';
    ctx.fillText(value,x,y);
  }
  return (row,tick,view) => {
    ctx.drawImage(source,0,0);
    ctx.save();
    ctx.scale(scale,scale);
    ctx.lineCap = 'round';
    const {tip,root,target,post} = row;
    const pos = p => [(w/2+(nearestImage(p.x,view.x,world.width)-view.x)*view.z)/scale,
                      (h/2+(nearestImage(p.y,view.y,world.height)-view.y)*view.z)/scale];
    const radius = p => p.radius*view.z/scale+3;
    if (row.edge) {
      const [x,y] = pos(tip), [u,v] = pos(target);
      const d = Math.hypot(u-x,v-y);
      if (d > radius(tip)+radius(target)) {
        const dx = (u-x)/d, dy = (v-y)/d;
        ctx.beginPath();
        ctx.moveTo(x+dx*radius(tip),y+dy*radius(tip));
        ctx.lineTo(u-dx*radius(target),v-dy*radius(target));
        stroke(mint,3);
      }
    }
    row.trail.slice(0,-1).forEach((p,i) => {
      ctx.beginPath();
      ctx.arc(...pos(p),1+i*.22,0,Math.PI*2);
      ctx.fillStyle = gold;
      ctx.globalAlpha = .18+i*.12;
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    if (target) ring(...pos(target),radius(target),mint);
    if (root) ring(...pos(root),radius(root),lilac);
    if (tip) ring(...pos(tip),radius(tip),gold);

    const white = '#eef6ff', muted = '#b2c7d9';
    ctx.translate(16,h/scale-112);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.roundRect(0,0,346,96,13);
    ctx.fill();
    ctx.textBaseline = 'middle';
    text('#'+id+'   ·   '+arms[mode],15,21,white,16);
    text('Tick '+tick.toLocaleString('en-US'),331,21,muted,14,true);
    if (!row.alive) text('Died at tick '+row.deathTick.toLocaleString('en-US'),15,55,white,15);
    else {
      if (tip) {
        ring(21,49,5,gold);
        text((tip.role ?? 'New')+' tip',34,49,gold,15);
      }
      if (root) {
        ring(153,49,5,lilac);
        text('Root',166,49,lilac,15);
      }
      if (target) {
        ring(237,49,5,mint);
        text('Neighbor',250,49,mint,15);
      }
      if (!post) {
        if (tip) text('Growing · '+Math.floor(100*row.progress)+'%',15,75,white,15);
        else text('Waiting for the selected tip',15,55,muted,15);
      } else if (post.code !== 'ready') text(refusal[post.code] ?? 'No span',15,75,muted,15);
      else {
        const status = !tip ? 'Tip lost' : row.edge ? 'Spring attached' : post.edge ? 'Spring lost' : 'No spring added';
        text(status,15,75,row.edge ? mint : white,15);
        text(post.paid.toFixed(2)+' energy spent',331,75,muted,14,true);
      }
    }
    ctx.restore();
    return film;
  };
}
