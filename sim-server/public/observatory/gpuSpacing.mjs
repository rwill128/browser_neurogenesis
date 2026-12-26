// Build the ordinary world first so random draws, shelf footprints and the
// organisms' physical units are independent of ocean spacing. Only the GPU
// launch uses this embedding. No part of it runs in the time step.
import { createBasin } from './world.mjs';
import { createFlow, attachComputeFlow } from './flow.mjs';
import { hasShelves } from './dimensions.mjs';
import { reefDrag } from './coast.mjs';
import { foodVents } from './foodVents.mjs';
import { planktonFlux } from './foodLight.mjs';

export const WATER_SCALE = 9/8;
const mod = (x,n) => (x%n+n)%n;
const STEP = 4, BAND = 96;

// Find low-cost paths across the periodic bed. Each path opens up into
// additional deep water. A shallow saddle is preferable to cutting through
// an island. The soft spacing penalty lets a path follow a winding channel
// or share a strait with another path when there is no clear alternative.
function channels(depth, width, height, bandSize, bend) {
  const cols=width/STEP, rows=height/STEP;
  const cost=new Float32Array(cols*rows);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const z=depth[y*width+mod(x+bend[y],width)];
    const costAt=(Math.floor(y/STEP)*cols+Math.floor(x/STEP));
    const rise=Math.max(0,.98-z);
    cost[costAt]+= (rise*rise*180 + Math.max(0,.82-z)*36) / (STEP*STEP);
  }
  const reach=Math.min(cols-1,BAND*3/STEP);
  const count=2*reach+1;
  const back=new Int16Array(count*rows);
  const across=new Int32Array(count), offset=new Float32Array(count);
  const lines=[];
  let prev=new Float32Array(count), next=new Float32Array(count);
  for(let band=0;band<width;band+=bandSize){
    const center=(band+bandSize/2)/STEP;
    for(let k=0;k<count;k++){
      across[k]=mod(center+k-reach,cols);
      offset[k]=((k-reach)*STEP/BAND)**2;
    }
    // Two warmup laps choose a crossing point before closing the
    // route. Include horizontal travel within a row so paths can turn
    // around a peninsula without taking a shortcut across its tip.
    let end=0;
    for(let pass=0;pass<3;pass++){
      if(pass===0)prev.fill(0);
      if(pass===2){
        // The free endpoint only saw terrain behind it. Trace one lap
        // back to pick a crossing informed by both sides of the seam.
        for(let r=rows-1;r>=0;r--)end=back[r*count+end];
        prev.fill(Infinity);prev[end]=0;
      }
      for(let r=0;r<rows;r++){
        const at=r*count;
        for(let k=0;k<count;k++){
          const price=cost[r*cols+across[k]]+offset[k];
          next[k]=price+prev[k];
          back[at+k]=k;
          if(k>0&&next[k-1]+price+.36<next[k]){
            next[k]=next[k-1]+price+.36;
            back[at+k]=back[at+k-1];
          }
        }
        let best=Infinity;
        for(let k=count-1;k>=0;k--){
          const price=cost[r*cols+across[k]]+offset[k];
          if(k+1<count&&next[k+1]+price+.36<next[k]){
            next[k]=next[k+1]+price+.36;
            back[at+k]=back[at+k+1];
          }
          if(pass<2 && next[k]<best){best=next[k];end=k;}
        }
        [next,prev]=[prev,next];
      }
    }
    const path=new Int32Array(rows+1);
    for(let r=rows-1;r>=0;r--){
      path[r+1]=(center+end-reach)*STEP+STEP/2;
      for(let d=-10;d<=10;d++)cost[r*cols+mod(across[end]+d,cols)]+=.42*(1-Math.abs(d)/11);
      end=back[r*count+end];
    }
    path[0]=path[rows];
    lines.push(path);
  }
  return lines;
}

// Each source tile has exactly one destination. Unwrapped channel positions
// may pass either side of zero. Account for that winding before applying mod
// so a route across the world seam does not shift an entire row by a gap.
function offsets(depth,width,height,shelves) {
  // Continuous seabeds have few natural divides. Use fewer, wider
  // straits there. Route in curved coordinates to avoid grid-aligned cuts.
  const bandSize=!shelves && width%(4*BAND)===0 ? 4*BAND : BAND;
  const gap=bandSize*(WATER_SCALE-1);
  const bend=new Int32Array(height);
  const turns=Math.round(height/192);
  for(let y=0;y<height;y++){
    const t=y*2*Math.PI/height;
    bend[y]=Math.round((shelves ? 5 : 17)*(Math.sin(turns*t)+.35*Math.cos((3*turns+1)*t)+.14*Math.sin(7*turns*t)));
  }
  const lines=channels(depth,width,height,bandSize,bend);
  const shifted=new Uint32Array(width*height), changes=new Int32Array(width);
  for(let y=0;y<height;y++){
    changes.fill(0);
    const r=Math.floor(y/STEP), t=(y%STEP)/STEP;
    let shift=0;
    for(const path of lines){
      const cut=bend[y]+Math.round(path[r]+t*(path[r+1]-path[r]));
      shift-=Math.floor(cut/width)*gap;
      changes[mod(cut,width)]+=gap;
    }
    for(let x=0;x<width;x++){
      shift+=changes[x];
      shifted[y*width+x]=mod(x+shift,width*WATER_SCALE);
    }
  }
  return shifted;
}

export function spreadTiles(depth,n,shelves=true) {
  const side=n*WATER_SCALE;
  if(!(n>0) || n%BAND || depth.length!==n*n)throw Error('Invalid basin grid for channel placement.');
  // Transpose between passes so both directions can use the same
  // solver. The second pass sees the first set of new channels.
  const to=offsets(depth,n,n,shelves);
  const across=new Float32Array(n*side).fill(1);
  for(let i=0;i<to.length;i++)across[to[i]*n+Math.floor(i/n)]=depth[i];
  const vertical=offsets(across,n,side,shelves);
  for(let i=0;i<to.length;i++)to[i]+=side*vertical[to[i]*n+Math.floor(i/n)];
  return to;
}

export async function createResidentBasin({wide=true,gpu=true,...options}={}) {
  const device=gpu===true ? {api:globalThis.navigator?.gpu,globals:globalThis,resident:true} : gpu;
  if(!wide)return createBasin({...options,gpu:device});
  const source=await createBasin({...options,gpu:false});
  try {
    return await spread(source,device);
  } finally {
    source.dispose();
  }
}

async function spread(source,gpu) {
  const {width:w,height:h,fluid:base,state,seed,fieldSize:n}=source;
  const side=n*WATER_SCALE, width=w*WATER_SCALE, height=h*WATER_SCALE;
  const {scaleX:sx,scaleY:sy,config}=base;
  const to=spreadTiles(state.depthField,n,hasShelves(source.habitat));
  const moved=(original,value=0)=>{
    const plane=new Float32Array(side*side);
    if(value)plane.fill(value);
    for(let i=0;i<to.length;i++)plane[to[i]]=original[i];
    return plane;
  };
  function translate(p) {
    const col=Math.floor(p.x/sx), row=Math.floor(p.y/sy);
    const dst=to[mod(row,n)*n+mod(col,n)];
    return {x:(dst%side-col)*sx, y:(Math.floor(dst/side)-row)*sy};
  }
  function move(p) {
    const d=translate(p);
    p.x+=d.x; p.y+=d.y;
  }
  const vents=foodVents(source);
  for(const v of vents)move(v);
  const proposal=planktonFlux(seed,base,state.depthField,source.targetNutrients ?? state.nutrientField);
  const flux=new Float32Array(n*n);
  for(let i=0;i<flux.length;i++)flux[i]=proposal((i%n+.5)*sx,(Math.floor(i/n)+.5)*sy);

  const fluid=await createFlow({...config,WORLD_WIDTH:width,WORLD_HEIGHT:height,
    GRID_COLS:Math.ceil(width/config.GRID_CELL_SIZE),GRID_ROWS:Math.ceil(height/config.GRID_CELL_SIZE),
    FLUID_GRID_SIZE_CONTROL:side},{gpu:false});
  const depthField=fluid.depthField=moved(state.depthField,1);
  const lightField=fluid.lightField=moved(state.lightField);
  const nutrientField=moved(state.nutrientField);
  const targetNutrients=moved(source.targetNutrients ?? state.nutrientField);
  fluid.setViscosityField(moved(state.viscosityField,1));
  if(base.land){
    fluid.setLand(moved(base.land));
    fluid.elevation=moved(base.elevation,-1);
  }
  if(base.climate){
    const delays=new Uint16Array(side*side);
    for(let i=0;i<to.length;i++)delays[to[i]]=base.climate.delayAtIndex(i);
    fluid.climate={delayAtIndex:i=>delays[i]};
  }
  for(let i=0;i<to.length;i++){
    fluid.Vx[to[i]]=base.Vx[i];
    fluid.Vy[to[i]]=base.Vy[i];
  }
  const currents=source.regions.currents.map(c=>{
    const dst=to[base.IX(c.gx,c.gy)];
    return {...c,gx:dst%side,gy:Math.floor(dst/side)};
  });
  for(const rock of source.rocks)move(rock);
  if(config.REEF_DRAG)fluid.reefDrag=reefDrag(fluid,source.rocks);
  for(const particle of state.particles){
    move(particle.pos);
    particle.fluidField=fluid;
  }
  // Translate each whole body, including its previous positions. Stretching
  // individual cells apart would change its velocity and preload springs.
  for(const b of source.population){
    // Release the original CPU lookup grid and its survey callbacks.
    b.spatialGrid=null;
    const d=translate(b.getAveragePosition());
    for(const p of b.massPoints){
      p.pos.x+=d.x; p.pos.y+=d.y;
      p.prevPos.x+=d.x; p.prevPos.y+=d.y;
    }
  }
  if(gpu)await attachComputeFlow(fluid,gpu);
  return {seed,scale:source.scale,area:source.area,habitat:source.habitat,rules:source.rules,
    controller:source.controller,bodyScale:source.bodyScale,planKinds:source.planKinds,
    spawnEyes:source.spawnEyes,dyes:source.dyes,fieldOrgans:source.fieldOrgans,
    controls:source.controls,epochOrigin:source.epochOrigin,regionalStart:source.regionalStart,
    tick:source.tick,fieldSize:side,width,height,fluid,rocks:source.rocks,population:source.population,
    regions:{currents},targetNutrients,spacing:{n,to,flux,vents},
    state:{depthField,lightField,nutrientField,particles:state.particles,
      spatialGrid:{nutrientExchange:{perUnit:state.spatialGrid.nutrientExchange.perUnit}}},
    dispose(){fluid.dispose();}};
}
