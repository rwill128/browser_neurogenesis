import { NodeType as N } from '../classes/constants.js';
import { rowOf } from './organPattern.mjs';
import { depthOf, sectionOf } from './segmentPlan.mjs';

// Draw a longitudinal axis first. A region can repeat any cross section,
// including one with no limbs. Poles have their own profiles and do not
// have to conform to the tissue or spacing of the trunk.
export function segmentFrame(draw, canAttach) {
  const pitch = .86 + .19 * draw();
  const depth = draw() < .31 ? 0 : draw() < .74 ? 1 : 2;
  const count = depth === 0 ? 6 + Math.floor(draw()*5)
    : depth === 1 ? 5 + Math.floor(draw()*3) : 4 + Math.floor(draw()*2);
  const front = draw() < .72 ? (draw() < .42 ? 2 : 1) : 0;
  const rear = draw() < .5 ? 1 : 0;
  const divide = count >= 6 && draw() < .57 ? 3 + Math.floor(draw()*(count-5)) : 0;
  const radius = .30 + .089 * draw(), taper = .76 + .31*draw();
  function profile(length, sweep) {
    return { length, sweep, braced:draw()<.46, width:.76+.39*draw(), tip:.68+.53*draw(),
      base:.20+.075*draw(), angle:sweep+(draw()-.5)*.68 };
  }
  const regions = [
    null,
    profile(front, -.29-.54*draw()),
    profile(depth, (draw()-.35)*.57),
    profile(rear, .24+.61*draw()),
    profile(draw()<.47 ? 0 : 1, (draw()-.26)*.64),
  ];
  const section = k => k === 1 ? 1 : k === count ? 3 : divide && k > divide ? 4 : 2;
  const points = [], sections = [], edges = [], cells = [], links = [];
  function place(x,y,r,site,group,anchors) {
    const cell = { relX:x, relY:y, radius:r };
    if (!canAttach(cells,links,cell,anchors)) return false;
    const index = points.push([x,y])-1;
    cells.push(cell);
    sections.push({ segmentSite:site, segmentGroup:group });
    for (const a of anchors) {
      edges.push([a,index]);
      links.push({ p1Index:a, p2Index:index });
    }
    return true;
  }
  for (let k=1; k<=count; k++) {
    const size = radius * (k === 1 ? 1.13 : 1+(taper-1)*(k-1)/(count-1));
    if (!place((k-1)*pitch,0,size,k*8,section(k),k>1 ? [k-2] : [])) return null;
  }
  for (let k=1; k<=count; k++) {
    const group = section(k), spec = regions[group];
    // Leave the pole free to grow even if the trunk is already large.
    if (points.length+2*spec.length > 24) return null;
    for (const side of [1,-1]) {
      let parent = k-1;
      for (let d=1; d<=spec.length; d++) {
        const anchors=[parent];
        if (d===1 && k>1 && group!==3 && spec.braced) anchors.push(k-2);
        const angle=d===1 ? spec.sweep : spec.angle;
        const length=d===1 ? spec.width : spec.tip;
        const [x,y]=points[parent];
        if (!place(x+length*Math.sin(angle),y+side*length*Math.cos(angle),
          spec.base*(d===1 ? 1 : .84),side*(8*k+d),group,anchors)) return null;
        parent=points.length-1;
      }
    }
  }
  return { points, edges, cells, sections };
}

// Draw once per region and tissue depth. A head and tail are independently
// variable. The founding pool biases senses toward the front and thrust
// toward the rear but supplies no direction, wiring or behavior.
export function segmentTissues(sections, first, organs, draw, pick, adaptive) {
  const rows = [], tail = Math.max(...sections.map(sectionOf));
  const trunk = sections.filter(p=>p.segmentGroup===2);
  const intake = rowOf(pick(trunk));
  const frontPool = [...organs, N.EYE, N.EYE, N.EATER, N.PREDATOR];
  const rearPool = [...organs, N.JET, N.SWIMMER, N.SWIMMER];
  return sections.map((p,i)=>{
    const row=rowOf(p);
    if (rows[row]) return rows[row];
    const end=sectionOf(p), side=depthOf(p)>0;
    const nodeType = !i && !adaptive ? first
      : row === intake ? pick([N.PHOTOSYNTHETIC,N.PHOTOSYNTHETIC,N.EATER])
      : pick(end===1 ? frontPool : end===tail ? rearPool : organs);
    return rows[row]={ nodeType, mass:.38+.32*draw(),
      bending:side ? .48+.51*draw() : .73+.26*draw(), organRepeat:true };
  });
}
