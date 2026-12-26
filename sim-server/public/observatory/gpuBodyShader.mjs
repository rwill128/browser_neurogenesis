import { fangPoseWGSL } from './gpuFangs.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';
import { DIGESTER, GUT_STORAGE } from './gpuDigestion.mjs';
import { SWIVEL, SWIVEL_ROWS, EXTENSOR_ROWS } from './gpuSwivel.mjs';
import { seedWGSL } from './gpuSeeds.mjs';

// All sprite positions, including both ends of each spring, are pulled
// directly from the buffers written by the solver earlier in the encoder.
export const bodyViewShader = /* wgsl */`
struct Camera {
  center:vec2f, screen:vec2f, world:vec2f, scale:f32, side:f32, copies:vec2f, firstFang:f32, gutStart:f32,
  hasGreen:f32, leafStart:f32, hasSwivels:f32, hasExtensors:f32,
  seedRadius:f32, selectedSeed:u32, seedRelease:u32,
};
@group(0) @binding(0) var<uniform> view:Camera;
@group(0) @binding(1) var<storage,read> pos:array<vec4f>;
@group(0) @binding(2) var<storage,read> traits:array<vec4f>;
@group(0) @binding(3) var<storage,read> live:array<vec4f>;
@group(0) @binding(4) var<storage,read> cells:array<vec4f>;
@group(0) @binding(5) var<storage,read> edges:array<vec4f>;
@group(0) @binding(6) var<storage,read> tissue:array<vec4f>;
@group(0) @binding(7) var<storage,read> reefs:array<vec4f>;
@group(0) @binding(8) var<storage,read> food:array<vec4f>;
@group(0) @binding(9) var<storage,read> flow:array<vec4f>;
@group(0) @binding(10) var relief:texture_2d<f32>;
@group(0) @binding(11) var bilinear:sampler;
@group(0) @binding(12) var<storage,read> sites:array<vec4f>;

@group(0) @binding(13) var<storage,read> visibleFood:array<u32>;
@group(0) @binding(14) var<storage,read_write> drawFood:array<atomic<u32>>;
@group(0) @binding(15) var<storage,read_write> list:array<u32>;
@group(0) @binding(16) var<storage,read> biteEvents:array<vec4u>;
@group(0) @binding(17) var<storage,read> clock:array<u32>;
@group(0) @binding(18) var<storage,read_write> biteDraw:array<atomic<u32>>;
@group(0) @binding(19) var<storage,read_write> marked:array<u32>;
@group(0) @binding(20) var<storage,read> recent:array<u32>;
@group(0) @binding(21) var<storage,read> digestion:array<f32>;
@group(0) @binding(22) var<storage,read> green:array<f32>;
@group(0) @binding(23) var<storage,read> metabolism:array<vec4f>;
@group(0) @binding(24) var<storage,read> bearings:array<vec4f>;
@group(0) @binding(25) var<storage,read> bodies:array<vec4u>;
@group(0) @binding(26) var<storage,read> sleeves:array<vec4f>;
${seedWGSL}
@group(0) @binding(27) var<storage,read> seeds:array<Seed>;

fn corner(v:u32) -> vec2f {
  return vec2f(f32(v & 1u), f32(v >> 1u)) * 2. - 1.;
}
fn image(delta:vec2f) -> vec2f {
  return delta - view.world * floor(delta/view.world + .5);
}
fn item(i:u32) -> u32 {
  return i / u32(view.copies.x*view.copies.y);
}
fn spriteCenter(p:vec2f, i:u32) -> vec2f {
  let local = image(p-view.center);
  let copies = vec2u(view.copies);
  let other = vec2u(i%copies.x, (i/copies.x)%copies.y);
  let period = select(view.world, -view.world, local>=vec2f(0.));
  return (local+vec2f(other)*period)*view.scale;
}
fn clip(p:vec2f, visible:bool) -> vec4f {
  return select(vec4f(2.,2.,0.,1.), vec4f(p*vec2f(2.,-2.)/view.screen,0.,1.), visible);
}
fn disk(q:f32, r:f32, aa:f32) -> f32 {
  return 1.-smoothstep(r-aa,r+aa,q);
}
fn hash(p:vec2f) -> f32 {
  var q = fract(p.xyx * vec3f(.1031,.1030,.0973));
  q += dot(q, q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
fn noise(p:vec2f) -> f32 {
  let a = floor(p);
  let f = smoothstep(vec2f(0.),vec2f(1.),fract(p));
  return mix(mix(hash(a),hash(a+vec2f(1.,0.)),f.x),
             mix(hash(a+vec2f(0.,1.)),hash(a+1.),f.x),f.y);
}

// Tint the crowd during a paused inspection. The selected cell and edge
// ranges are then redrawn in full color from their actual GPU buffers.
@vertex fn veilVertex(@builtin(vertex_index) v:u32) -> @builtin(position) vec4f {
  return clip(corner(v)*view.screen*.5,true);
}
@fragment fn veilFragment() -> @location(0) vec4f {
  return vec4f(.015,.032,.066,.59);
}

@vertex fn seaVertex(@builtin(vertex_index) v:u32) -> @builtin(position) vec4f {
  return vec4f(corner(v),0.,1.);
}
// Interpolate the same world-space samples as the canopy and currents.
// Static relief is sampled directly from a repeating hardware texture.
struct Water { field:vec4f, dye:f32 }
fn water(uv:vec2f) -> Water {
  let n = u32(view.side);
  let p = fract(uv)*view.side-.5;
  let f = fract(p);
  let a = vec2u(floor(p)+view.side) % vec2u(n);
  let b = (a+1u) % vec2u(n);
  let i = vec4u(a.x,b.x,a.x,b.x)+n*vec4u(a.y,a.y,b.y,b.y);
  let field = mix(mix(flow[i.x],flow[i.y],f.x),mix(flow[i.z],flow[i.w],f.x),f.y);
  var dye = 0.;
  if (view.hasGreen>0.) {
    dye = mix(mix(green[i.x],green[i.y],f.x),mix(green[i.z],green[i.w],f.x),f.y);
  }
  return Water(field,dye);
}
@fragment fn seaFragment(@builtin(position) p:vec4f) -> @location(0) vec4f {
  let point = view.center+(p.xy-.5*view.screen)/view.scale;
  let uv = point/view.world;
  let waterHere = water(uv);
  let field = waterHere.field;
  let bed = textureSample(relief,bilinear,uv).rgb;
  let ground = bed.g;
  let high = bed.b*2.-1.;
  let aa = clamp(fwidth(ground)*.6,.002,.32);
  let rough = noise(point*.013);
  let fog = .66*rough+.34*noise(point*.038+rough);
  let deep = vec3f(.013,.028,.088)+vec3f(.012,.033,.068)*fog;
  let shoal = mix(vec3f(.042,.245,.31),vec3f(.084,.39,.392),clamp(field.w*.62,0.,1.));
  let light = clamp(field.z,0.,1.);
  var rgb = mix(deep,shoal,smoothstep(.02,.9,1.-bed.r));
  rgb += vec3f(.105,.067,.017)*light+vec3f(.018,.047,.051)*min(1.,length(field.xy)*1.68);
  // Cap the size of seabed grains in close anatomical views.
  let grit = hash(floor(point*max(.62,round(.46*view.scale))))-.5;
  if high > -.2 || ground > 0. {
    let height = textureSampleLevel(relief,bilinear,uv+1./view.side,0.).b-
                 textureSampleLevel(relief,bilinear,uv-1./view.side,0.).b;
    let sand = vec3f(.665,.524,.338);
    var land = mix(sand,vec3f(.175,.216,.148),smoothstep(.0,.21,high));
    land += .11*max(0.,high-.3)+.11*height/(.09+abs(height))+.115*(fog-.5)+.04*grit;
    rgb += vec3f(.037,.136,.108)*smoothstep(-.2,.04,high);
    rgb = mix(rgb,land*(.79+.29*light),smoothstep(.44-aa,.57+aa,ground));
    rgb += vec3f(.21,.23,.185)*disk(abs(ground-.43),.053,aa);
  }
  // Pick out dilute trails but preserve the seabed and shore even
  // under a dense colony. This curve only controls the tint.
  let stain = waterHere.dye/(waterHere.dye+.075);
  let emerald = vec3f(.035,.51,.102) + vec3f(.51,.59,.42)*rgb;
  rgb = mix(rgb,emerald,stain*(.66+.16*fog));
  rgb += .021*(hash(p.xy)-.5)+.018*grit;
  return vec4f(rgb,1.);
}

struct Sprite {
  @builtin(position) pos:vec4f,
  @location(0) local:vec2f,
  @location(1) @interpolate(flat) ink:vec4f,
  @location(2) @interpolate(flat) shape:vec4f,
};
fn hidden() -> Sprite {
  var s:Sprite;
  s.pos = vec4f(2.,2.,0.,1.);
  return s;
}

@vertex fn reefVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32) -> Sprite {
  let rock = reefs[item(i)];
  let radius = rock.z*view.scale;
  let q = corner(v)*1.35;
  return Sprite(clip(spriteCenter(rock.xy,i)+q*radius,true),q,rock,vec4f(radius,0.,0.,0.));
}
@fragment fn reefFragment(s:Sprite) -> @location(0) vec4f {
  let q = length(s.local);
  let aa = .78/s.shape.x;
  let st = s.local*3.+s.ink.xy*.047;
  let stone = .59*noise(st)+.26*noise(st*2.8)+.15*noise(st*6.4);
  let fracture = disk(abs(fract(stone*4.1)-.5),.025,.045);
  let rim = disk(abs(q-.93),.04,aa);
  let sun = .5-dot(s.local,vec2f(.34,.33));
  let body = disk(q,1.,aa);
  let shadow = disk(length(s.local-.12),1.03,.19)*.55;
  let mineral = mix(vec3f(.28,.44,.48),vec3f(.26,.35,.428),s.ink.w);
  let rgb = mineral*(.17+.59*stone+.43*sun+.39*rim*sun-.18*fracture);
  return vec4f(rgb*body,max(shadow,body));
}

// All food slots still drift, feed and enter spatial queries. Only the
// draw list is clipped. One original slot may straddle both periodic seams.
@compute @workgroup_size(128)
fn listFood(@builtin(global_invocation_id) gid:vec3u) {
  let j=gid.x;
  if (j>=arrayLength(&food) || food[j].w<=0.) { return; }
  let copies=u32(view.copies.x*view.copies.y);
  let radius=2.*max(.72,view.scale*food[j].z);
  let bounds=.5*min(view.screen,view.world*view.scale)+radius+1.;
  for(var c=0u; c<copies; c++) {
    let i=j*copies+c;
    if(all(abs(spriteCenter(food[j].xy,i))<=bounds)) {
      list[atomicAdd(&drawFood[1],1u)]=i;
    }
  }
}

@vertex fn planktonVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) slot:u32) -> Sprite {
  let i = visibleFood[slot];
  let f = food[item(i)];
  let radius = max(.72, view.scale*f.z);
  let q = corner(v)*2.;
  return Sprite(clip(spriteCenter(f.xy,i)+q*radius,f.w>0.),q,f,vec4f(radius,0.,0.,0.));
}
@fragment fn planktonFragment(s:Sprite) -> @location(0) vec4f {
  let r = length(s.local);
  let core = disk(r,.65,.18+.38/s.shape.x);
  let rgb = mix(vec3f(1.,.55,.136),vec3f(1.,.95,.64),core);
  let glow = .42*disk(r,.75,1.2);
  return vec4f(rgb,(core*.68+glow)*min(1.,s.shape.x*.82));
}

// A seed has one visible coat. Its unexpressed mesh remains invisible.
// Match both slot and release tick so a reused slot loses the locator.
@vertex fn seedVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32) -> Sprite {
  let slot=item(i);
  let s=seeds[slot];
  if(s.state!=1u){return hidden();}
  let selected=slot+1u==view.selectedSeed && s.released==view.seedRelease;
  let r=max(1.16,view.scale*view.seedRadius);
  let ring=select(0.,max(15.,r+8.),selected);
  let halfSide=max(1.45*r+.8,ring+3.);
  let center=spriteCenter(s.motion.xy,i);
  if(any(abs(center)>view.screen*.5+halfSide)){return hidden();}
  let point=corner(v)*halfSide;
  let dir=select(s.motion.zw,vec2f(.8,-.6),dot(s.motion.zw,s.motion.zw)<1e-10);
  let axis=normalize(dir);
  let local=vec2f(dot(point,axis),dot(point,vec2f(-axis.y,axis.x)));
  // Use the coat chemistry wheel from seedPigment.mjs.
  let angle=s.genes.w*6.2831853;
  let x=.45*cos(angle);
  let y=.38971143*sin(angle);
  let coat=vec3f(.55+x,.55-.5*x+y,.55-.5*x-y);
  return Sprite(clip(center+point,true),local,vec4f(coat,1.),vec4f(r,ring,0.,0.));
}
@fragment fn seedFragment(s:Sprite) -> @location(0) vec4f {
  let r=s.shape.x;
  let local=s.local/r;
  let aa=.72/r;
  let mint=vec3f(.57,1.,.77);
  let deep=vec3f(.016,.078,.106);
  let q=length(vec2f(local.x,local.y*(1.28-.22*local.x)));
  if(r<2.4 && s.shape.y==0.){return vec4f(mint,.87*disk(q,1.,aa));}
  let shell=disk(q,.84,aa);
  let seedling=disk(length((vec2f(local.x,abs(local.y))-vec2f(.08,.144))*
    vec2f(1.9,8.)),1.,3.*aa);
  var rgb=mix(mint,deep,shell);
  rgb=mix(rgb,s.ink.rgb*(1.-.45*local.y),disk(q,.69,aa));
  rgb=mix(rgb,vec3f(1.,.99,.80),.94*seedling);
  let body=disk(q,1.,aa);
  rgb=mix(mint,rgb,body*smoothstep(2.4,6.,r));
  var alpha=body+.25*disk(q,1.14,.32)*(1.-body);
  if(s.shape.y>0.){
    let d=abs(length(s.local)-s.shape.y);
    let outline=disk(d,2.,.6);
    rgb=mix(rgb,mix(deep,mint,disk(d,.86,.65)),outline);
    alpha=max(alpha,outline);
  }
  return vec4f(rgb,alpha);
}

@vertex fn strandVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32) -> Sprite {
  let spring = edges[item(i)];
  let edge = vec2u(spring.xy);
  if (edge.x==edge.y || live[edge.x].z<=0. || live[edge.y].z<=0.) { return hidden(); }
  let ink = tissue[item(i)];
  let a = pos[edge.x].xy;
  let dist = image(pos[edge.y].xy-a);
  let run = length(dist);
  let along = dist/max(run,.0001);
  let across = vec2f(-along.y,along.x);
  let center = spriteCenter(a+.5*dist,i);
  let radius = max(.76,abs(ink.w)*view.scale);
  let offset = corner(v)*vec2f(.5*run*view.scale,radius+.84);
  // A poison tip on blue armor makes the exposed span violet.
  let passive = live[edge.x].y==0. || live[edge.y].y==0.;
  let violet = live[edge.x].w<0. || live[edge.y].w<0.;
  var shape=vec4f(radius,select(f32(passive),2.,violet),0.,0.);
  // Only show the midrib when the strand is wide enough to keep its
  // original outer color. Both ends must still convert light.
  if(radius>1. && view.leafStart>0. && !passive){
    let row=vec2u(u32(view.leafStart))+3u*edge;
    if(metabolism[row.x].y>0. && metabolism[row.y].y>0.){shape.y=-1.;}
  }
  if(view.hasExtensors>0. && run*view.scale>4.){
    let k=${EXTENSOR_ROWS}u*item(i);
    let limit=sleeves[k].x;
    if(limit>0.){
      // The cuffs stay with the two ends. Expose the inner shaft as
      // the real span lengthens. Light the collars by the motor stroke.
      // On a short resting link the sleeves start inside the membranes.
      // Bring their cuffs just outside the two visible cell rims.
      let rim=1.44*max(traits[edge.x].x,traits[edge.y].x);
      let sleeve=max(.42*spring.z*view.scale,rim*view.scale+.74*radius);
      shape.z=max(.51*radius,.5*run*view.scale-sleeve);
      shape.w=clamp(sleeves[k+${EXTENSOR_ROWS-1}u].x/limit,0.,1.);
    }
  }
  return Sprite(clip(center+offset.x*along+offset.y*across,true),offset,ink,shape);
}
@fragment fn strandFragment(s:Sprite) -> @location(0) vec4f {
  let y = s.local.y/s.shape.x;
  let shine = .86-.18*y+.21*disk(abs(y+.3),.11,.3);
  let seam = select(0.,smoothstep(1.,3.,s.shape.x)*disk(abs(y),.23,.28),s.ink.w<0.);
  var rgb = s.ink.rgb*shine;
  if (s.shape.y==2.) {
    let vein = smoothstep(.52,.86,abs(y));
    rgb = mix(vec3f(.67,.16,.96)*shine,vec3f(.97,.71,1.),vein);
  } else if (s.shape.y>0.) {
    let bevel = smoothstep(.51,.83,abs(y));
    rgb = mix(vec3f(.04,.34,1.)*shine,vec3f(.34,.86,1.),bevel);
  }
  if(s.shape.y<0.){
    let vein=smoothstep(1.,2.5,s.shape.x)*disk(abs(y),.46,.65/s.shape.x);
    rgb=mix(rgb,mix(vec3f(.22,.53,.06),vec3f(.83,1.,.37),disk(abs(y),.17,.21)),vein);
  }
  rgb=mix(rgb,vec3f(1.,.84,.39),seam);
  if(s.shape.z>0.) {
    let dx=abs(s.local.x)-s.shape.z;
    let shaft=disk(dx,0.,.62);
    let copper=vec3f(.96,.49,.20)*shine;
    let tube=mix(vec3f(.11,.18,.27),vec3f(.58,.88,.94)*shine,disk(abs(y),.54,.52/s.shape.x));
    let collar=mix(vec3f(1.,.86,.49),vec3f(.42,1.,.92),s.shape.w);
    // Preserve the recognizable blue and violet of defensive surfaces.
    if(s.shape.y<=0.){rgb=mix(copper,tube,shaft);}
    rgb=mix(rgb,vec3f(.14,.059,.05),disk(abs(dx),.61*s.shape.x,.59));
    rgb=mix(rgb,collar*shine,disk(abs(dx),.37*s.shape.x,.48));
  }
  return vec4f(rgb,.92*disk(abs(s.local.y),s.shape.x,.74));
}

fn cell(v:u32,i:u32,pad:f32) -> Sprite {
  let k = item(i);
  let reserve = live[k];
  if (reserve.z<=0.) { return hidden(); }
  let radius = max(1.22,traits[k].x*view.scale);
  let q = corner(v)*(pad+.84/radius);
  let health = clamp(reserve.x/max(.001,reserve.y),0.,1.);
  var identity = cells[k];
  let grown = step(15.,identity.w)+step(31.,identity.w);
  identity.w -= 16.*grown;
  return Sprite(clip(spriteCenter(pos[k].xy,i)+q*radius,true),q,identity,
                vec4f(radius,0.,health,grown));
}
// Draw all membranes before all organs. A neighbour's gel can overlap
// without concealing the cell underneath it.
@vertex fn membraneVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32) -> Sprite {
  return cell(v,i,1.52);
}
@fragment fn membraneFragment(s:Sprite) -> @location(0) vec4f {
  let r = length(s.local);
  let aa = .76/s.shape.x;
  let detail = smoothstep(1.5,6.,s.shape.x);
  let light = .5-.24*(s.local.x+s.local.y);
  var gel = select(s.ink.rgb,vec3f(.036,.32,1.),s.ink.w==${BLUE_ARMOR}.);
  if (s.ink.w==${VIOLET_POISON}.) {gel=vec3f(.72,.20,1.);}
  let rim = disk(abs(r-1.346),.059,aa);
  let specular = disk(abs(r-1.18),.085,aa)*light;
  let edge = .46+.33*light;
  let rgb = gel*mix(1.16,edge,detail)+rim*(.19+.46*light)+.268*specular;
  // Keep the tissue inside its membrane visible, even in a dense family.
  let added = s.shape.w==2.;
  let growthRing = min(1.,s.shape.w)*smoothstep(2.,5.,s.shape.x)
    *disk(abs(r-1.247),select(.046,.12,added),aa);
  let hue = select(vec3f(.975,1.,1.),vec3f(1.,.79,.19),added);
  return vec4f(mix(rgb,hue,growthRing),disk(r,1.434,aa)*.89);
}

fn perp(d:vec2f) -> vec2f { return vec2f(-d.y,d.x); }
${fangPoseWGSL}
@vertex fn toothVertex(@builtin(vertex_index) v:u32, @builtin(instance_index) i:u32) -> Sprite {
  let j = u32(view.firstFang)+3u*item(i);
  let fang = sites[j];
  let p = u32(fang.x);
  if (fang.w<=0. || live[p].z<=0. || live[p].x<=0.) { return hidden(); }
  let orientation = sites[j+1];
  let shape = fangPose(p,fang,orientation);
  let axis = shape.xy;
  let r = traits[p].x;
  // The socket can flex far enough that the tip's centre is inside the
  // cell. Collapse the visible shaft to the tip, keeping its true reach.
  let root = min(r,shape.z);
  let halfLength = .5*(shape.z-root)*view.scale;
  let tip = shape.w*view.scale;
  let center = spriteCenter(pos[p].xy+axis*(.5*(root+shape.z)),i);
  let q = corner(v)*vec2f(halfLength+tip+1.,tip+1.);
  let xy = center + q.x*axis + q.y*perp(axis);
  return Sprite(clip(xy,shape.w>0.),q,orientation,vec4f(halfLength,tip,r*view.scale,0.));
}
@fragment fn toothFragment(s:Sprite) -> @location(0) vec4f {
  let reach = s.shape.x;
  let tip = s.shape.y;
  let radius = length(vec2f(max(0.,abs(s.local.x)-reach),s.local.y));
  let thorn = s.ink.w>0.;
  let hue = select(vec3f(1.,.214,.252),vec3f(1.,.948,.748),thorn);
  let shine = 1.-smoothstep(.0,tip,abs(s.local.y+.22*tip));
  let rim = select(vec3f(.282,.024,.079),vec3f(.213,.127,.218),thorn);
  let rgb = mix(rim,hue+.26*shine,disk(radius,.79*tip,.52));
  return vec4f(rgb,disk(radius,tip,.73)*smoothstep(.75,2.,s.shape.z));
}

@vertex fn organVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32) -> Sprite {
  var s=cell(v,i,1.);
  if(s.ink.w==${SWIVEL}.) {
    s.shape.w=0.;
    if(view.hasSwivels>0. && s.shape.x>1.4) {
      let k=item(i);
      let base=${SWIVEL_ROWS}u*k;
      let arm=u32(bearings[base].y);
      let span=bodies[u32(traits[k].z)].xy;
      if(arm>0u && arm<=span.y) {
        let j=span.x+arm-1u;
        let d=image(pos[j].xy-pos[k].xy);
        if(live[j].z>0. && dot(d,d)>.000001){
          // Rotate the index with the actual loaded arm, even if a
          // collision holds it away from the commanded angle.
          let axis=normalize(d);
          s.local=vec2f(dot(s.local,axis),dot(s.local,perp(axis)));
          s.shape.y=f32(bearings[base+${SWIVEL_ROWS-1}u].y>0.);
          s.shape.w=1.;
        }
      }
    }
  }
  if(s.ink.w==2. && view.leafStart>0.) {
    let k = u32(view.leafStart)+3u*item(i)+1u;
    s.shape.y = f32(metabolism[k].x == -1.);
  }
  if(s.ink.w==${DIGESTER}.) {
    // Show the fraction of total storage occupied across living guts.
    s.shape.y=0.;
    s.shape.w=0.;
    if(view.gutStart>0.) {
      let k=u32(view.gutStart)+4u*u32(traits[item(i)].z);
      let raw=max(0.,digestion[k]);
      let guts=max(1.,digestion[k+2u]);
      s.shape.y=min(1.,raw/(guts*${GUT_STORAGE}.));
      s.shape.w=step(1e-7,digestion[k+1u]);
    }
  }
  return s;
}

fn organ(q:vec2f,r:f32,aa:f32,kind:i32) -> vec3f {
  let light = .5-.32*(q.x+q.y);
  let black = vec3f(.012,.024,.058);
  switch kind {
    case -1: { // Fixed spine
      let diamond = abs(q.x)*1.65+abs(q.y);
      return mix(vec3f(1.,.925,.741),vec3f(.183,.09,.241),disk(diamond,.54,aa));
    }
    case 0: { // Feeding fang
      let pupil = disk(r,.256,aa);
      let rim = disk(abs(r-.456),.056,aa);
      return mix(vec3f(1.,.231,.286)-vec3f(.36,.172,.18)*rim,vec3f(1.,.809,.74),pupil);
    }
    case 1: { // Hollow mouth
      let amber = mix(vec3f(1.,.55,.128),vec3f(1.,.941,.484),light);
      return mix(amber,black,disk(r,.484,aa));
    }
    case 2: { // Chloroplast
      let leaf = length(q*vec2f(.9,1.15));
      let rib = disk(abs(abs(q.y+.106*q.x*q.x)-.171+.17*q.x*q.x),.074,aa);
      let stacks = .5+.5*cos(q.x*22.+q.y*4.);
      let pigment = vec3f(.205,.483,.069)+vec3f(.54,.49,.132)*(.32*light+.18*stacks+.62*rib);
      return mix(vec3f(.05,.286,.173),pigment,disk(leaf,.692,aa));
    }
    case 3: {
      return mix(vec3f(.576,.249,.914),vec3f(.987,.77,1.),disk(r,.322,aa));
    }
    case 4: {
      let sacs = min(length(q-vec2f(.04,-.32)),length(vec2f(abs(q.x)-.27,q.y-.19)));
      return mix(vec3f(.636,.06,.317),vec3f(1.,.67,.796),disk(sacs,.225,aa));
    }
    case 5: {
      let fiber = abs(abs(q.y+.129*q.x)-.207+.13*q.x-.21*q.x*q.x);
      return mix(vec3f(.02,.376,.393),vec3f(.462,1.,.793),disk(fiber,.097,aa));
    }
    case 6: {
      let eye = mix(vec3f(.202,.861,.957),black,disk(r,.388,aa));
      return eye+disk(length(q+.164),.12,aa);
    }
    case 7: {
      let jet = mix(vec3f(.275,.527,.94),vec3f(.021,.113,.28),disk(r,.375,aa));
      return jet + vec3f(.47,.813,.954)*disk(abs(r-.421),.054,aa);
    }
    case 10: {
      let toe = length(vec2f(q.x*.366,abs(q.y)-.278+.13*q.x));
      return mix(vec3f(.34,.117,.07),vec3f(1.,.776,.32),disk(toe,.213,aa));
    }
    default: {
      let sign = select(1.,-1.,kind==8);
      let stripe = abs(abs(q.x)-.345+sign*(q.y*q.y-.065)*1.13);
      let hue = select(vec3f(.8,.93,1.),vec3f(1.,.693,.4),kind==8);
      return hue*(.25+.75*disk(stripe,.087,aa));
    }
  }
}
@fragment fn organFragment(s:Sprite) -> @location(0) vec4f {
  let r = length(s.local);
  let aa = .73/s.shape.x;
  let detail = smoothstep(1.4,4.1,s.shape.x);
  // A solid, faceted plate distinguishes blue armor from the circular jet outlet.
  // Plates have no reserves, so the usual energy dimming does not apply.
  if (s.ink.w==${BLUE_ARMOR}.) {
    let q=abs(s.local);
    let facet=max(q.x,dot(q,vec2f(.5,.866)));
    let shine=.55-.36*(s.local.x+s.local.y);
    let blue=vec3f(.025,.17,.86)+shine*vec3f(.09,.44,.24);
    let bevel=mix(vec3f(.046,.157,.48),vec3f(.65,.95,1.),shine);
    let face=mix(bevel,blue,disk(facet,.6,aa));
    let rim=mix(vec3f(.015,.064,.25),vec3f(.47,.89,1.),disk(abs(facet-.775),.037,aa));
    return vec4f(mix(rim,face,disk(facet,.735,aa)),disk(r,.986,aa)*detail);
  }
  // The tangent lines meet the round base to form a single drop.
  if (s.ink.w==${VIOLET_POISON}.) {
    let p=s.local-vec2f(0.,.17);
    let drop=select(length(p),.8*abs(p.x)-.6*p.y,p.y<-.75*abs(p.x));
    let shine=.5-.44*(s.local.x+s.local.y);
    let violet=vec3f(.53,.06,.87)+shine*vec3f(.36,.32,.16);
    let base=mix(vec3f(.14,.026,.24),vec3f(.97,.78,1.),disk(drop,.6,aa));
    var rgb=mix(base,violet,disk(drop,.51,aa));
    rgb+=vec3f(.44,.65,.25)*disk(length(p+vec2f(.18,.14)),.126,aa);
    return vec4f(rgb,disk(r,.986,aa)*detail);
  }
  let lit = .58+.48*smoothstep(.0,.46,s.shape.z);
  if (s.ink.w==${SWIVEL}.) {
    let q=s.local;
    let bronze=vec3f(.84,.38,.12)+vec3f(.36,.42,.24)*(.5-.4*(q.x+q.y));
    let ring=mix(vec3f(.17,.066,.034),bronze,disk(abs(r-.72),.157,aa));
    let hub=mix(vec3f(.041,.094,.142),vec3f(1.,.77,.32),disk(r,.26,aa));
    var rgb=mix(ring,hub,disk(r,.549,aa));
    let pointer=mix(vec3f(1.,.97,.74),vec3f(.12,1.,.86),s.shape.y);
    let needle=max(abs(q.y)-.126,max(.18-q.x,q.x-.91));
    let notch=length(q-vec2f(.72,0.));
    rgb=mix(rgb,vec3f(.052,.11,.14),disk(notch,.241,aa)*s.shape.w);
    rgb=mix(rgb,pointer,disk(min(needle,notch-.17),0.,aa)*s.shape.w);
    let glint=disk(length(q+vec2f(.068,.076)),.097,aa);
    return vec4f(rgb*lit+.59*glint,disk(r,.986,aa)*detail);
  }
  if (s.ink.w==${DIGESTER}.) {
    // Curved gold sac with a rising amber meniscus. The rim glows when
    // the animal actually converted food in the last completed tick.
    let q=s.local;
    let bend=q.x+.27*q.y-.76*q.y*q.y+.115;
    let sac=length(vec2f(1.22*bend,q.y));
    let level=mix(.60,-.60,s.shape.y)+.085*bend*bend;
    let fill=smoothstep(level-aa,level+aa,q.y);
    let gold=mix(vec3f(1.,.64,.10),vec3f(1.,.95,.54),s.shape.w);
    let contents=mix(vec3f(.33,.096,.035),vec3f(1.,.41,.035),fill);
    let shell=mix(vec3f(.14,.044,.044),gold,disk(sac,.728,aa));
    let rgb=mix(shell,contents,disk(sac,.534,aa));
    let glint=disk(length(vec2f(bend+.20,q.y+.235)),.112,aa);
    return vec4f(rgb*lit+.67*glint,disk(r,.986,aa)*detail);
  }
  let ink = organ(s.local,r,aa,i32(s.ink.w));
  let dark = vec3f(.013,.041,.097)+s.ink.rgb*.11;
  var rgb = mix(dark,ink*lit,disk(r,.741,aa));
  rgb += vec3f(.247,.337,.391)*disk(abs(r-.951),.023,aa)*(.68-.27*(s.local.x+s.local.y));
  rgb += .535*disk(length(s.local+vec2f(.37,.429)),.09,aa);
  if(s.ink.w==2. && s.shape.y>0.) {
    // Two mint beads over the emitting leaf. Leave the family membrane
    // and growth rings untouched, even when every cell is in a plume.
    let bead = s.local-vec2f(.36,-.42);
    let d = min(length(bead)-.22,length(s.local-vec2f(.68,-.76))-.119);
    let rim = mix(vec3f(.01,.17,.13),vec3f(.27,1.,.65),disk(d,0.,aa));
    let shine = disk(length(bead+vec2f(.06,.07)),.087,aa);
    rgb = mix(rgb,rim+.66*shine,disk(d,.078,aa));
    return vec4f(rgb,max(disk(r,.986,aa),disk(d,.078,aa))*detail);
  }
  return vec4f(rgb,disk(r,.986,aa)*detail);
}

// Test once per cell per frame, including hits between displayed frames.
// The list stores a cell once, even if the camera spans both seams.
fn latest(t:vec4u) -> u32 { return max(max(t.x,t.y),max(t.z,t.w)); }
fn fresh(last:u32,now:u32) -> bool { return last>0u && last<=now && now-last<36u; }
fn visibleHit(p:u32,t:vec4u,now:u32) -> bool {
  // A detonated tip disappears before the first draw. Its last position
  // remains in the reserved slot until the defender rebuilds the tip.
  return fresh(latest(t),now) && (live[p].z>0. || (live[p].w<0. && t.w>0u)
    || (live[p].y>0. && latest(t)==t.y));
}
@compute @workgroup_size(128)
fn listBites(@builtin(global_invocation_id) gid:vec3u) {
  let p = gid.x;
  if (p>=arrayLength(&live) || !visibleHit(p,biteEvents[p],clock[0])) { return; }
  let copies = u32(view.copies.x*view.copies.y);
  marked[atomicAdd(&biteDraw[1],copies)/copies] = p;
}
fn biteAt(v:u32,i:u32) -> Sprite {
  let p = item(i);
  let t = biteEvents[p]; // fed, wounded, blocked, injured by own fang
  let last = latest(t);
  let now = clock[0];
  if (!visibleHit(p,t,now)) { return hidden(); }
  let age = f32(now-last)/36.;
  let radius = max(1.22,traits[p].x*view.scale);
  let scale = max(3.3,radius);
  if (live[p].w<0. && last==t.w) {
    let q = corner(v)*(2.55+1./scale);
    return Sprite(clip(spriteCenter(pos[p].xy,i)+q*scale,true),q,
      vec4f(.76,.21,1.,1.-smoothstep(.17,1.,age)),vec4f(scale,radius/scale,.61+1.61*sqrt(age),1.));
  }
  if(live[p].z<=0. && last==t.y) {
    // The cell is gone. Contract an orange ring at its last position.
    let q=corner(v)*(1.98+1./scale);
    return Sprite(clip(spriteCenter(pos[p].xy,i)+q*scale,true),q,
      vec4f(1.,.31,.06,1.-smoothstep(.14,1.,age)),vec4f(scale,radius/scale,1.38-1.24*age,1.));
  }
  // A block lights the impact site. Energy drains flare outwards and
  // credits contract into the fang. Self-wounds override a simultaneous hit.
  var tint = vec3f(.075,.58,1.);
  var wave = 1.36;
  if (last==t.w) {
    tint = vec3f(1.,.13,.74);
    wave = 1.12+.64*age;
  } else if (last==t.x) {
    tint = vec3f(.055,1.,.55);
    wave = 1.59-.81*age;
  } else if (last==t.y) {
    tint = vec3f(1.,.245,.059);
    wave = 1.12+.64*age;
  }
  let q = corner(v)*(1.98+1./scale);
  return Sprite(clip(spriteCenter(pos[p].xy,i)+q*scale,true),q,
                vec4f(tint,1.-smoothstep(.1,1.,age)),vec4f(scale,radius/scale,wave,0.));
}
@vertex fn biteVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) slot:u32) -> Sprite {
  let copies = u32(view.copies.x*view.copies.y);
  return biteAt(v,recent[slot/copies]*copies+slot%copies);
}
// Paused inspection owns a direct range of at most 64 cells.
@vertex fn focusBiteVertex(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32) -> Sprite {
  return biteAt(v,i);
}
@fragment fn biteFragment(s:Sprite) -> @location(0) vec4f {
  let r = length(s.local);
  let aa = .77/s.shape.x;
  let ring = disk(abs(r-s.shape.z),max(.084,aa),aa);
  if (s.shape.w>0.) {
    let glow=disk(abs(r-s.shape.z),.17,.32);
    let droplets=disk(length(abs(s.local)-vec2f(.48,.85)*s.shape.z),.15,aa);
    return vec4f(s.ink.rgb+vec3f(.25,.56,.18)*max(ring,droplets),
                 (max(.69*ring,droplets)+.24*glow)*s.ink.a);
  }
  let gel = disk(r,1.42*s.shape.y,aa)*(.18+.56*smoothstep(.58,.99,r/s.shape.y));
  let glow = disk(abs(r-s.shape.z),.17,.29);
  return vec4f(s.ink.rgb+.29*ring,max(gel,.76*ring+.21*glow)*s.ink.a);
}
`;
