import { NodeType } from '../full-sim/js/classes/constants.js';
import { DIGESTER } from './gpuDigestion.mjs';
import { BLUE_ARMOR, VIOLET_POISON } from './gpuMorphology.mjs';
import { preyReadout } from './gpuPrey.mjs';

// Slot + 1 survives only between pursuit and the joint response. Both
// passes see the same opening appetite, before any attacks are resolved.
export const limbPursuit = scene => /* wgsl */`
${preyReadout(scene.fangView.diets,scene.dynamic)}
fn chosenPrey(slot:u32)->u32 { return atomicLoad(&pulse[dietRow(slot)+7u]); }
fn acceptablePrey(slot:u32,other:u32)->bool {
  let taste=preference(slot);
  return attraction(taste,other)>=taste.cutoff;
}
`;

// Evaluate only the selected animal. Rank exposed tissue and the usable
// interior of each strut together. Check at most three sight lines, even on
// heavily branched bodies. This forecasts an opening, never grants a hit.
export const surfaceAim = /* wgsl */`
// The sites buffer stores cell rows first, followed by adjacency rows.
// Rank and ray tests traverse each link from its lower-numbered endpoint,
// so the row identifies exactly one surface without excluding its neighbours.
struct LimbChoice { delta:vec2f, velocity:vec2f, radius:f32, score:f32, site:u32 }
struct LimbOptions { first:LimbChoice, second:LimbChoice, third:LimbChoice }
fn limbRank(best:ptr<function,LimbOptions>,site:u32,d:vec2f,v:vec2f,r:f32,axis:vec2f,reach:f32,preference:f32) {
  let distance=length(d);
  if(distance>reach+r || distance<1e-5){return;}
  let turn=1.-dot(axis,d)/distance;
  let score=distance-r+reach*(.16*turn-.5*preference);
  if(score>=(*best).third.score){return;}
  let choice=LimbChoice(d,v,r,score,site);
  if(score<(*best).first.score){
    (*best).third=(*best).second; (*best).second=(*best).first; (*best).first=choice;
  }else if(score<(*best).second.score){
    (*best).third=(*best).second; (*best).second=choice;
  }else{ (*best).third=choice; }
}
fn limbSpine(i:u32)->bool {return pattern[i].z<0. || sites[TEETH+3u*i+1u].w>0.;}
fn limbSupport(i:u32,k:u32)->u32 {return u32(i32(i)+i32(sites[k].x));}

// Check the same expanded disks and finite strips that intercept a tooth.
// A violet stalk is dangerous all the way to its support. A thorn protects
// its own cell but does not confer that protection on an ordinary stalk.
fn limbBlocked(span:vec2u,site:u32,origin:vec2f,dir:vec2f,stop:f32,tip:f32,caution:f32)->bool {
  let normal=vec2f(-dir.y,dir.x);
  for(var a=span.x;a<span.x+span.y;a++){
    if(live[a].z<=0.){continue;}
    let p=image(pos[a].xy-origin);
    let along=dot(p,dir);
    if(a!=site && along>0.){
      let lateral=dot(p,normal);
      let past=max(0.,along-stop);
      let d2=lateral*lateral+past*past;
      let r=traits[a].x+tip;
      if(d2<r*r){return true;}
      // Read the weapon socket only inside the extra safety margin.
      let wary=r+caution*traits[a].x;
      if(d2<wary*wary && (live[a].w== -1. || limbSpine(a))){return true;}
    }
    let links=vec2u(sites[a].xy);
    for(var k=links.x;k<links.y;k++){
      let b=limbSupport(a,k);
      if(k==site || b<=a || live[b].z<=0.){continue;}
      let link=sites[k];
      let e=image(pos[b].xy-pos[a].xy);
      let e2=dot(e,e);
      let n=vec2f(-e.y,e.x);
      let cross0=dot(n,p);
      let rate=dot(n,dir);
      let extra=select(0.,caution*link.z,live[a].w== -1. || live[b].w== -1.);
      let width=(tip+link.z+extra)*sqrt(e2);
      if(abs(cross0)<=width){
        let offset= -dot(e,p);
        if(offset>0. && offset<e2 && max(dot(p,dir),dot(p+e,dir))>0.){return true;}
        continue;
      }
      if(abs(rate)<1e-10){continue;}
      let at=(cross0-sign(rate)*width)/rate;
      if(at<0. || at>=stop){continue;}
      let offset=dot(at*dir-p,e);
      if(offset>=0. && offset<=e2){return true;}
    }
  }
  return false;
}

fn aimSurface(victim:u32,base:u32,tip:u32,axis:vec2f,reach:f32,lead:f32,
              accuracy:f32,danger:f32,weights:vec4f)->vec4f {
  let span=records[8u*victim].xy;
  let origin=pos[base].xy;
  let arm=image(pos[tip].xy-origin);
  let role=pattern[tip].z;
  let guard=role==${BLUE_ARMOR}. || role==${VIOLET_POISON}. || role<0.;
  let tooth=sites[TEETH+3u*tip];
  let width=traits[tip].x*(.2+.58*tooth.z);
  var best:LimbOptions;
  best.first.score=1e20; best.second.score=1e20; best.third.score=1e20;
  for(var a=span.x;a<span.x+span.y;a++){
    if(live[a].z<=0. || live[a].y<=0.){continue;}
    let d=image(pos[a].xy-origin);
    let v=pos[a].zw-pos[base].zw;
    let r=traits[a].x;
    let kind=pattern[a].z;
    let fang=kind==${NodeType.PREDATOR}. && sites[TEETH+3u*a].w>0.;
    let mouth=kind==${NodeType.EATER}.;
    if(guard){
      // Interpose a shield or a dose between an incoming fang and its
      // support. A thorn also has an effect on an exposed mouth.
      if(fang || (role<0. && mouth)){
        let closing=clamp(-dot(v,d)/max(length(d),1e-5),-1.,1.);
        limbRank(&best,a,d,v,r,axis,reach,select(0.,.7,fang)+.6*closing);
      }
      continue;
    }
    if(!limbSpine(a)){
      var weight=select(0.,weights.x,kind==${NodeType.PHOTOSYNTHETIC}.);
      if(mouth){weight=weights.y;}
      if(kind==${DIGESTER}.){weight=weights.z;}
      if(fang){weight-=danger;}
      limbRank(&best,a,d,v,r,axis,reach,weight*accuracy);
    }
    let links=vec2u(sites[a].xy);
    for(var k=links.x;k<links.y;k++){
      let b=limbSupport(a,k);
      if(b<=a || live[b].z<=0.){continue;}
      let link=sites[k];
      if(live[b].y==0. || link.w<=0.){continue;}
      let e=image(pos[b].xy-pos[a].xy);
      let len=length(e);
      if(len<=r+traits[b].x+2.*width){continue;}
      // Stop at the caps. Target the nearest accessible point on the
      // remaining span, using its interpolated velocity for interception.
      let t=clamp(dot(arm-d,e)/len,r+width,len-traits[b].x-width)/len;
      let velocity=mix(v,pos[b].zw-pos[base].zw,t);
      limbRank(&best,k,d+e*t,velocity,link.z,axis,reach,weights.w*accuracy);
    }
  }
  let rays=1u+u32(accuracy>=.333)+u32(accuracy>=.667);
  for(var i=0u;i<rays;i++){
    let pick=best.first;
    if(pick.score>=1e20){break;}
    best.first=best.second; best.second=best.third;
    let distance=length(pick.delta);
    let gap=max(0.,distance-pick.radius);
    if(!guard && span.y>1u && limbBlocked(span,pick.site,origin,pick.delta/distance,max(0.,gap-width),width,danger)){continue;}
    let aim=pick.delta+lead*pick.velocity;
    return vec4f(aim,gap,1.);
  }
  return vec4f();
}`;

// Use the same bin heads and one-based next pointers as mouth feeding.
// The grains have already drifted since indexing, so include an extra
// ring and test actual remaining stock and distance at the new position.
export const particleAim = scene => /* wgsl */`
fn aimParticle(base:u32,tip:u32,axis:vec2f,reach:f32,lead:f32)->vec4f {
  let dim=vec2i(${Math.max(1,Math.floor(scene.width/40))},${Math.max(1,Math.floor(scene.height/40))});
  let pitch=vec2f(${scene.width},${scene.height})/vec2f(dim);
  let origin=pos[base].xy;
  let low=vec2i(floor((origin-reach)/pitch))-vec2i(1);
  let high=min(low+dim,vec2i(floor((origin+reach)/pitch))+vec2i(2));
  var best=1e20;
  var result=vec4f();
  for(var y=low.y;y<high.y;y++){
    for(var x=low.x;x<high.x;x++){
      let b=(vec2i(x,y)%dim+dim)%dim;
      var next=atomicLoad(&foodGrid[u32(b.x+b.y*dim.x)]);
      while(next!=0u){
        let j=next-1u;
        next=atomicLoad(&foodGrid[u32(dim.x*dim.y)+j]);
        let q=food[j];
        if(q.w<=0.){continue;}
        let d=image(q.xy-origin);
        let r=length(d);
        if(r>reach+q.z || r<1e-6){continue;}
        let gap=max(0.,r-q.z);
        let cost=gap+traits[tip].x*(1.-dot(axis,d)/r);
        if(cost>=best){continue;}
        best=cost;
        let drift=vec2f(grain[10u*j],grain[10u*j+1u])*(100./60.);
        let aim=d+(drift-pos[base].zw)*lead;
        result=vec4f(aim,gap,1.);
      }
    }
  }
  return result;
}`;
