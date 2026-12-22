// Decoder for the bundled 375-tick #5035 comparison. Each pose is translated
// to fang 5 at [0,0], without rotation. The same scale applies to all arms.
// tip = unobstructed rounded end centre, stop = first tangent centre,
// hit = common point on the two rims. A contact alone implies no energy loss.
export function decodeAnglePlate({first,last,sites,links,radius,arms}) {
  const out={};
  for(const [name,{angle,rows}] of Object.entries(arms)){
    let total=0,count=0,firstHit=null,peak=null,minimum=null,high=0,low=1;
    const frames=rows.map(([x,y,u,v,s,t,tx,ty,reserve,deficit,reach,paid],index)=>{
      const tick=first+index,loss=paid??0,activity=1-deficit/1e6;
      const cells=[[x/1000,y/1000],[0,0],[u/1000,v/1000],[s/1000,t/1000]];
      const tip={x:tx/1000,y:ty/1000,r:radius};
      const contact=reach!==undefined, loaded=paid!==undefined;
      let stop=null,hit=null;
      if(contact){
        const f=reach/Math.hypot(tx,ty);
        stop={x:f*tip.x,y:f*tip.y};
        const w=radius/(sites[0].r+radius);
        hit={x:stop.x+w*(cells[0][0]-stop.x),y:stop.y+w*(cells[0][1]-stop.y)};
      }
      if(loss>0){ count++; total+=loss; firstHit??=tick }
      if(loss>high){ high=loss; peak=tick }
      if(activity<low){ low=activity; minimum=tick }
      return {tick,cells,tip,stop,hit,contact,loaded,loss,activity,reserve:reserve/1000,count,total};
    });
    out[name]={angle,firstHit,minimum,peak,frames};
  }
  return {first,last,sites,links,arms:out};
}
