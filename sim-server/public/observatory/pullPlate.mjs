// One point record per material cell. The maker verifies that the joints,
// identities, radii and roles are constant throughout all three recordings.
export const firstPull=18483, pullFrames=420;
export function decodePullPlate(data){
  function need(ok){if(!ok)throw Error('Invalid attraction recording')}
  const {cells,links,reef}=data;
  need(data.first===firstPull && cells?.length===36 && links?.length===39);
  need(cells.every(c=>Number.isInteger(c.role)&&c.role>=0&&c.role<=10&&c.radius>0&&c.radius<3&&Number.isFinite(c.radius)));
  need([1,5,6,18,30].every((p,i)=>cells[p].role===[6,8,2,4,10][i]));
  need(links.every(p=>p.length===2&&p[0]!==p[1]&&p.every(i=>Number.isInteger(i)&&i>=0&&i<36)));
  need(reef.radius>0 && reef.radius<20 && [reef.x,reef.y,reef.radius].every(Number.isFinite));
  const arms={};
  for(const mode of ['normal','pair','once']){
    const {track,events}=data[mode];
    const size=36*4+4;
    need(typeof track==='string' && track.length===pullFrames*size*4/3 && events.length===pullFrames);
    const raw=atob(track);
    need(raw.length===pullFrames*size);
    const bytes=new DataView(Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer);
    let hit=null,count=0,total=0;
    arms[mode]=Array.from({length:pullFrames},(_,i)=>{
      const tick=firstPull+i, k=i*size;
      const xy=cells.map((_,j)=>[128+bytes.getUint16(k+j*4,true)/512,bytes.getUint16(k+j*4+2,true)/512]);
      const force=[bytes.getInt16(k+144,true)/2048,bytes.getInt16(k+146,true)/2048];
      const [target,site,loss]=events[i];
      need([17,18].includes(target)&&[0,4,6,-4,-6].includes(site)&&Number.isFinite(loss)&&loss>=0);
      const pulled=mode==='normal'||(mode==='once'&&i>0);
      need(force.some(v=>v!==0)===pulled);
      if(loss>0){hit=tick;count++;total+=loss}
      return {tick,xy,force,target,pulled,grip:!!site,gripSite:Math.abs(site)||null,
        wash:site<0,loss,count,total,lastHit:hit==null?null:tick-hit};
    });
  }
  return {first:firstPull,last:firstPull+pullFrames-1,cells,links,reef,arms};
}
