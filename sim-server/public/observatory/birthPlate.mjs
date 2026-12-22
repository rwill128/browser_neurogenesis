// A single measured timeline. Only the ordinary world has a trajectory.
// The comparison receipts apply at one instant, just before exchange.
export const firstBirthFrame=6484,birthTick=6514,lastBirthFrame=6555;
const count=lastBirthFrame-firstBirthFrame+1;
const widths=[13,7,7,6];
const frameBytes=4*(27*(birthTick-firstBirthFrame)+33*(lastBirthFrame-birthTick+1));
export function decodeBirthPlate(data){
  const first=firstBirthFrame,birth=birthTick,last=lastBirthFrame;
  function check(ok){if(!ok)throw Error('Invalid birth recording')}
  const finite=Number.isFinite,fraction=x=>finite(x)&&x>=0&&x<=1;
  check(data?.first===first&&data?.birth===birth&&data?.last===last&&data.seed===1341&&data.scale===24&&data.rules===168);
  const {ids,cells,links,track,payment,events}=data;
  check(Array.isArray(ids)&&ids.length===4&&ids.every((id,i)=>id===[6965,9124,9037,10673][i]));
  check(Array.isArray(cells)&&cells.length===33&&cells.every((c,i)=>{
    const k=i<13?0:i<20?1:i<27?2:3;
    return c?.body===ids[k]&&c.slot===i-[0,13,20,27][k]&&Number.isInteger(c.role)&&
      c.role>=0&&c.role<=10&&finite(c.radius)&&c.radius>0&&c.radius<3;
  }));
  check([10,13,17,20].every((k,i)=>cells[k].role===[1,5,2,5][i]));
  check(Array.isArray(links)&&links.length===51&&links.every(e=>Array.isArray(e)&&e.length===2&&
    e.every(j=>Number.isInteger(j)&&j>=0&&j<33)&&e[0]!==e[1]&&cells[e[0]].body===cells[e[1]].body));
  const unique=new Set(links.map(([a,b])=>Math.min(a,b)+','+Math.max(a,b)));
  check(unique.size===links.length);
  const adults=links.filter(([i])=>i<27);
  check(adults.length===42);
  check(typeof track==='string'&&track.length===4*Math.ceil(frameBytes/3)&&/^[a-zA-Z0-9+/]+$/.test(track));
  const bytes=new DataView(Uint8Array.from(atob(track),c=>c.charCodeAt(0)).buffer);
  check(bytes.byteLength===frameBytes&&Array.isArray(events)&&events.length===count);
  // Flow is signed from A to B. Both routes start at #9124. In this
  // episode all four directions have zero wash and zero secretion cost.
  check(Array.isArray(data.washes)&&data.washes.length===0);
  function grip(e,a,b,age){
    check(Array.isArray(e)&&e.length===4);
    const [flow,fromFill,toFill,gate]=e;
    check(finite(flow)&&fraction(fromFill)&&fraction(toFill)&&fraction(gate)&&gate>0&&
      Math.sign(flow)===Math.sign(fromFill-toFill)&&Math.abs(flow)>0&&Math.abs(flow)<1);
    return {a,b,age,flow,fromFill,toFill,gate,washA:0,washB:0,paidA:0,paidB:0};
  }
  let k=0;
  const frames=[];
  for(let i=0;i<count;i++){
    const tick=first+i, born=tick>=birth;
    const e=events[i];
    check(Array.isArray(e)&&e.length===3);
    const energy=e[0];
    check(Array.isArray(energy)&&energy.length===(born?4:3)&&energy.every((v,j)=>finite(v)&&v>0&&v<=100*widths[j]));
    const parent=grip(e[1],13,10,719+i), downstream=grip(e[2],17,20,926+i);
    check((parent.flow>0)===born&&downstream.flow>0&&downstream.gate===1&&
      (born?parent.gate<1:parent.gate===1));
    const xy=Array.from({length:born?33:27},(_,j)=>{
      const x=9560+bytes.getUint16(k,true)/1024,y=9904+bytes.getUint16(k+2,true)/1024;
      k+=4;
      const prev=frames[i-1]?.xy[j];
      check(!prev||Math.hypot(x-prev[0],y-prev[1])<1);
      return [x,y];
    });
    frames.push({tick,xy,links:born?links:adults,energy,parent,downstream});
  }
  const f=frames[birth-first];
  check(payment&&[payment.before,payment.after,payment.grant,payment.overhead,payment.provisions,payment.total]
    .every(x=>finite(x)&&x>0)&&payment.before-payment.after===payment.total&&
    payment.grant+payment.overhead===payment.total&&payment.grant===f.energy[3]&&
    payment.after+f.parent.flow===f.energy[0]);
  const set={actual:payment.total,late:0,half:payment.total/2,lateGrant:payment.overhead,lateOverhead:payment.grant};
  for(const [key,early] of Object.entries(set)){
    const arm=payment.arms?.[key];
    check(arm?.paid===early&&fraction(arm.toFill)&&arm.fromFill===f.parent.fromFill&&fraction(arm.gate)&&
      finite(arm.flow)&&arm.flow!==0&&Math.sign(arm.flow)===Math.sign(arm.fromFill-arm.toFill)&&
      arm.gate===(arm.flow>0?f.parent.gate:1));
    // Identical geometry and no stock cap in the four timing controls.
    const ratio=arm.flow/((arm.fromFill-arm.toFill)*arm.gate);
    check(Math.abs(ratio-f.parent.flow/((f.parent.fromFill-f.parent.toFill)*f.parent.gate))<1e-12);
  }
  for(const key of ['fromFill','toFill','flow','gate'])check(payment.arms.actual[key]===f.parent[key]);
  return {first,last,birth,seed:data.seed,scale:data.scale,rules:data.rules,ids,cells,links,frames,payment};
}
