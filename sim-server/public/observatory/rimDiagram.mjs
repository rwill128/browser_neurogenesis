import { SECTORS, SECTOR_ANGLE } from '../full-sim/js/classes/shellRing.mjs';

const percent = x => x > 0 && x < .0005 ? '&lt;0.1%' : (100*x).toFixed(1)+'%';
const copper = '#ffae78', blue = '#99d5fc';
const fixed = n => n.toFixed(2);
const xy = (r,a) => fixed(62+r*Math.cos(a))+' '+fixed(62+r*Math.sin(a));
function arc(r,start,end,width,color) {
  return '<path d="M'+xy(r,start)+' A'+fixed(r)+' '+fixed(r)+' 0 0 1 '+xy(r,end)+'" fill="none" stroke="'+color+
    '" stroke-width="'+fixed(width)+'" stroke-linecap="butt"/>';
}

// The field and the diagram use the same world axes. The curved brackets
// follow the material, even when the joint carrying the cell has turned.
export function rimDiagram(ring, cell) {
  if (!ring || !Number.isSafeInteger(cell) || cell < 1) return '';
  const {angle,start,count,thickness:t} = ring;
  if (!(Number.isFinite(angle) && Math.abs(angle)<=Math.PI &&
      Number.isInteger(start) && start>=0 && start<SECTORS &&
      Number.isInteger(count) && count>0 && count<=SECTORS/2 &&
      Array.isArray(t) && t.length===SECTORS)) return '';
  let local=0,far=0, mean=0, pieces='';
  for (let i=0;i<SECTORS;i++) {
    if (!Number.isFinite(t[i]) || t[i]<0 || t[i]>1) return '';
    const a = angle+(i-.5)*SECTOR_ANGLE;
    const width = 3+15*Math.sqrt(t[i]);
    if (t[i]>0) pieces+=arc(43-width/2,a+.009,a+SECTOR_ANGLE-.009,width,'#b4edf0');
    mean += t[i]/SECTORS;
    if (i<count) {
      local += t[(start+i)%SECTORS]/count;
      far += t[(start+i+SECTORS/2)%SECTORS]/count;
    }
  }
  const a=angle+(start-.5)*SECTOR_ANGLE, b=a+count*SECTOR_ANGLE;
  const legend = (y,name,color,amount) => '<text x="127" y="'+y+'" fill="'+color+'">'+name+
    '</text><text x="276" y="'+y+'" text-anchor="end" fill="#edf8ff">'+percent(amount)+'</text>';
  return '<figure class="contact-diagram shell-ring"><svg viewBox="0 0 288 124" role="img" aria-label="Cell '+cell+
    '. Last worn arc now '+percent(local)+'. Opposite arc '+percent(far)+'.">'+
    '<circle cx="62" cy="62" r="43" fill="#0e2032" stroke="#385268"/>'+
    pieces+arc(49,a,b,4,copper)+arc(49,a+Math.PI,b+Math.PI,4,blue)+
    '<text x="62" y="66" text-anchor="middle" fill="#d6ecf9">Cell '+cell+'</text>'+
    legend(34,'Worn side',copper,local)+legend(65,'Opposite',blue,far)+legend(96,'Cell mean','#b5c7d8',mean)+
    '</svg><figcaption>Coating now, viewed as on the map. The orange arc follows the last patch worn on this cell. Blue marks the same width opposite it.</figcaption></figure>';
}
