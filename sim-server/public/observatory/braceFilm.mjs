import { nearestImage } from '../full-sim/js/engine/topology.mjs';

// The fork owns the actual material. New cells and rods can occupy old
// slots, so the opening indices are for the report only.
export function followBrace(world, {body, candidate, pivot, branch, edge, endpoints}) {
  const slot = p => p.detached ? -1 : body.massPoints.indexOf(p);
  const plan = {candidate, branch:branch.map(slot), endpoints:endpoints.map(slot)};
  let center, lostTick = null, deathTick = null, last = world.tick - 1;
  // Observe *every* tick, including warm-up and ticks between movie frames.
  function observe() {
    if (world.tick !== last + 1) throw Error('Missing brace observation');
    last = world.tick;
    if (world.living.get(body.id) !== body) deathTick ??= last;
    if (deathTick !== null) return;
    if (slot(pivot) < 0) lostTick ??= last;
    const p = body.getAveragePosition();
    center = center ? {
      x: nearestImage(p.x, center.x, world.width),
      y: nearestImage(p.y, center.y, world.height),
    } : {x:p.x, y:p.y};
  }
  function site(p) {
    const i = deathTick === null ? slot(p) : -1;
    return i < 0 ? null : {slot:i, x:p.pos.x, y:p.pos.y, radius:p.radius};
  }
  function sample() {
    if (world.tick !== last) throw Error('Stale brace observation');
    const alive = deathTick === null;
    const joint = site(pivot), arm = branch.map(site), ends = endpoints.map(site);
    if (joint) {
      const {ageTicks, maxAgeTicks, renewedTicks = 0} = pivot;
      Object.assign(joint, {ageTicks,maxAgeTicks,renewedTicks,left:maxAgeTicks-ageTicks+renewedTicks});
    }
    return {
      alive, cells:alive ? body.massPoints.length : 0, pivot:joint,
      branch:arm, retained:arm.filter(Boolean).length, endpoints:ends,
      edge:!!edge && !edge.detached && ends.every(Boolean) && body.springs.includes(edge),
      lostTick, sinceLoss:lostTick === null ? null : last - lostTick, deathTick,
    };
  }
  observe();
  return {plan, observe, sample, center:() => center};
}

const ink = 'rgba(5,16,28,.91)', gold = '#ffcc74', lilac = '#d5bcff', mint = '#66f5d1';
const title = {original:'Original · No brace', support:'Span · Across the joint', control:'Control · Same side'};

export function braceOverlay(source, world, id, mode) {
  const film = document.createElement('canvas');
  const w = film.width = source.width, h = film.height = source.height;
  const ctx = film.getContext('2d', {alpha:false}), scale = Math.min(w/800, h/510, 1.6);
  function stroke(color, width) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = width+2;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  function ring(x,y,r,color,width) {
    ctx.beginPath();
    ctx.arc(x,y,r,0,2*Math.PI);
    stroke(color,width);
  }
  function line(x,y,u,v) {
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(u,v);
    stroke(mint,3);
  }
  function text(value,x,y,color,size,right=false) {
    ctx.textAlign = right ? 'right' : 'left';
    ctx.fillStyle = color;
    ctx.font = '600 '+size+'px system-ui';
    ctx.fillText(value,x,y);
  }
  return (row, tick, view) => {
    ctx.drawImage(source,0,0);
    ctx.save();
    ctx.scale(scale,scale);
    ctx.lineCap = 'round';
    const {pivot, branch, retained, endpoints, sinceLoss} = row;
    // Translate the whole mesh to one nearby image when it crosses a seam.
    const ref = pivot ?? branch.find(Boolean) ?? endpoints.find(Boolean);
    if (ref) {
      const dx = nearestImage(ref.x,view.x,world.width)-ref.x-view.x;
      const dy = nearestImage(ref.y,view.y,world.height)-ref.y-view.y;
      const pos = p => [(w/2+(p.x+dx)*view.z)/scale,(h/2+(p.y+dy)*view.z)/scale];
      for (const p of branch) if (p) ring(...pos(p),p.radius*view.z/scale+2,lilac,1.6);
      if (row.edge) line(...pos(endpoints[0]),...pos(endpoints[1]));
      if (pivot) ring(...pos(pivot),pivot.radius*view.z/scale+3,gold,2.6);
    }

    ctx.translate(16,h/scale-114);
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.roundRect(0,0,352,98,13);
    ctx.fill();
    ctx.textBaseline = 'middle';
    if (row.edge) line(14,22,30,22);
    const white = '#eef6ff', muted = '#b2c7d9';
    text(title[mode],row.edge ? 41 : 15,22,row.edge ? mint : white,17);
    text('#'+id,337,22,muted,15,true);
    text('Tick '+tick.toLocaleString('en-US'),337,77,muted,14,true);
    if (row.alive) {
      ring(22,51,5,gold,2.3);
      const wear = pivot && Math.floor(100*(pivot.ageTicks-pivot.renewedTicks)/pivot.maxAgeTicks);
      text(pivot ? 'Joint · '+wear+'% worn' : 'Joint lost '+sinceLoss+' tick'+(sinceLoss===1?'':'s')+' ago',
        40,51,gold,15);
      text(row.cells+(row.cells===1?' cell':' cells'),337,51,white,15,true);
      ring(22,77,5,lilac,1.6);
      text(retained ? 'Branch · '+retained+'/'+branch.length+' attached' : 'Branch shed',40,77,lilac,15);
    } else text('Died at tick '+row.deathTick.toLocaleString('en-US'),15,55,white,15);
    ctx.restore();
    return film;
  };
}
