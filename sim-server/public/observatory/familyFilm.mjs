// The two parents stay in the main view. Redraw the same world into the
// original WebGL buffer only after the main view is safe on a 2D canvas.
export function followChild(world,a,b,id){
  const child=world.living.get(id);
  const seed=child?.parentBodyId,pollen=child?.pollenParentId;
  if(!child || a===b || !(seed===a && pollen===b || seed===b && pollen===a) ||
     !Number.isSafeInteger(child.absoluteAgeTicks) || child.absoluteAgeTicks<0 || child.absoluteAgeTicks>world.tick)
    throw Error('Choose a living child of the two named parents in the starting save.');
  const sprouted=world.tick-child.absoluteAgeTicks;
  return ()=>{
    const sample={id,seed,pollen,sprouted,alive:world.living.get(id)===child};
    if(!sample.alive)return sample;
    const {minX,minY,width,height}=child.getBoundingBox();
    return {...sample,x:minX+width/2,y:minY+height/2,span:Math.max(12,1.44*Math.max(width,height)),
      age:child.absoluteAgeTicks,cells:child.massPoints.length};
  };
}

export function drawChild(world,renderer,canvas,film,sample,offset){
  const {width:w,height:h}=film;
  const ctx=film.getContext('2d'),scale=Math.min(w/960,h/600);
  const size=176,x=14,y=offset?92:14;
  ctx.save();
  ctx.scale(scale,scale);
  ctx.beginPath();ctx.roundRect(x,y,size,size+52,12);
  ctx.fillStyle='#081423';ctx.fill();ctx.lineWidth=1.5;ctx.strokeStyle='#c5b0fc';ctx.stroke();
  ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='600 15px system-ui';ctx.fillStyle='#decfff';
  ctx.fillText('Shared child #'+sample.id,x+size/2,y+14,size-8);
  if(sample.alive){
    const side=Math.min(w,h);
    const {x:cx,y:cy,span}=sample;
    renderer.draw(world,{w,h,x:cx,y:cy,z:side/span},0,world.living.get(sample.id));
    ctx.drawImage(canvas,(w-side)/2,(h-side)/2,side,side,x+1,y+28,size-2,size-2);
  }else{
    ctx.fillText('No longer alive',x+size/2,y+28+size/2);
  }
  ctx.font='500 14px system-ui';ctx.fillStyle='#f0eefb';
  ctx.fillText('Sprouted at '+sample.sprouted.toLocaleString('en-US'),x+size/2,y+size+39,size-8);
  ctx.restore();
}
