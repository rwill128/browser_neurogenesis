// Replays can be scrubbed in either direction. All positions, including the
// magnifiers and the short-lived wound cue, depend only on this sample.
const ink = '#061320', gold = '#ffca68', ice = '#67f8f1', wound = '#ff607a'
const TAU = Math.PI * 2
const focus = {1:'#9ae4ff', 5:gold, 6:'#bced87', 18:'#ff96cb', 30:'#dc9bff'}

function disk(c, x, y, r, fill, stroke, width = 1) {
  c.beginPath()
  c.arc(x,y,r,0,TAU)
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.lineWidth = width; c.strokeStyle = stroke; c.stroke() }
}

function line(c, x, y, u, v, color, width) {
  c.beginPath()
  c.moveTo(x,y)
  c.lineTo(u,v)
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}

function halo(c, x, y, r, color) {
  const glow = c.createRadialGradient(x,y,0,x,y,r)
  glow.addColorStop(0,color)
  glow.addColorStop(1,color.slice(0,7)+'00')
  disk(c,x,y,r,glow)
}

// The icons indicate tissue identity, not the angle or reach of a weapon.
function icon(c,role) {
  c.lineWidth = .18
  c.strokeStyle = c.fillStyle = ink
  c.beginPath()
  if (role === 6) {
    c.moveTo(-.84,0); c.quadraticCurveTo(0,-1.05,.84,0)
    c.quadraticCurveTo(0,1.05,-.84,0); c.stroke()
    disk(c,0,0,.28,ink)
  } else if (role === 10) {
    c.moveTo(-.72,-.29); c.lineTo(-.29,-.02); c.lineTo(0,-.81)
    c.lineTo(.29,-.02); c.lineTo(.72,-.29); c.lineTo(.49,.5)
    c.lineTo(-.49,.5); c.closePath(); c.fill()
  } else if (role === 8) {
    c.arc(0,0,.52,0,TAU); c.stroke()
    disk(c,0,0,.22,ink)
  } else if (role === 4) {
    c.moveTo(0,-.79); c.bezierCurveTo(.28,-.35,1.03,.64,0,.72)
    c.bezierCurveTo(-1.03,.64,-.28,-.35,0,-.79); c.fill()
  } else if (role === 2) {
    c.moveTo(-.54,.54); c.quadraticCurveTo(-.68,-.64,.6,-.6)
    c.quadraticCurveTo(.55,.72,-.54,.54); c.lineTo(.05,-.06); c.stroke()
  } else if (role === 5) {
    for (const y of [-.23,.23]) {
      c.moveTo(-.66,y); c.bezierCurveTo(-.2,y-.53,.2,y+.53,.66,y)
    }
    c.stroke()
  }
}

function tissue(c,p,color) {
  const {x,y,r,role} = p
  if (!color) {
    const a = p.i < 12
    disk(c,x,y,r,a ? '#24657a' : '#514979',a ? '#65b9c8' : '#a599e2',.95)
    disk(c,x-r*.23,y-r*.28,r*.37,a ? '#78dedb99' : '#c5b5fc99')
    return
  }
  disk(c,x,y,r,color,ink,1.2)
  c.save()
  c.translate(x,y)
  c.scale(r,r)
  icon(c,role)
  c.restore()
}

function attraction(c,p,q,force) {
  const [fx,fy] = force
  if (!fx && !fy) return
  const angle = Math.atan2(fy,fx)
  const gap = Math.hypot(p.x-q.x,p.y-q.y)-p.r-q.r
  const h = Math.max(2.8,Math.min(4.2,gap*.19))
  for (const [point,theta] of [[p,angle],[q,angle+Math.PI]]) {
    c.save()
    c.translate(point.x,point.y)
    c.rotate(theta)
    c.translate(point.r+Math.min(gap*.4,9),0)
    c.beginPath()
    c.moveTo(-h,-h)
    c.lineTo(0,0)
    c.lineTo(-h,h)
    c.moveTo(-h*1.8,0)
    c.lineTo(0,0)
    c.lineWidth = 4.5; c.strokeStyle = ink; c.stroke()
    c.lineWidth = 2.25; c.strokeStyle = gold; c.stroke()
    c.restore()
  }
}

function injury(c,p,age) {
  const t = age/16
  c.save()
  c.globalAlpha = 1-t
  disk(c,p.x,p.y,p.r+2+8*t,null,wound,2.5)
  for (let i=0; i<8; i++) {
    const a = TAU*(i+.5)/8, x = Math.cos(a), y = Math.sin(a)
    const r = p.r+5+8*t, d = r+(i%2 ? 7 : 4)
    line(c,p.x+x*r,p.y+y*r,p.x+x*d,p.y+y*d,wound,2.1)
  }
  c.restore()
}

function scene(c,plate,f,origin,x,y,z,lens) {
  const X = u => x + (u-origin[0])*z, Y = v => y + (v-origin[1])*z
  const p = f.xy.map(([u,v],i)=>({x:X(u),y:Y(v),r:plate.cells[i].radius*z,i,role:plate.cells[i].role}))
  if (plate.reef) {
    const reef = plate.reef
    disk(c,X(reef.x),Y(reef.y),reef.radius*z,'#192a38','#415967',1.4)
    disk(c,X(reef.x),Y(reef.y),reef.radius*z-4,null,'#253e50',2)
  }
  for (const [i,j] of plate.links) {
    const a = p[i], b = p[j]
    line(c,a.x,a.y,b.x,b.y,i<12 ? '#235468' : '#433e68',z*.92)
    line(c,a.x,a.y,b.x,b.y,i<12 ? '#6dbfcb' : '#a899e2',1.1)
  }
  const gripped = f.grip && f.gripSite != null
  const clean = gripped && f.wash
  const age = f.loss>0 ? 0 : f.lastHit
  const hurt = age != null && age>=0 && age<16
  const emitter = p[18], eye = p[1]
  if (gripped) {
    const a = p[f.gripSite]
    line(c,a.x,a.y,emitter.x,emitter.y,ink,z*1.36)
    line(c,a.x,a.y,emitter.x,emitter.y,'#80e7bd',z*.87)
  }
  const colors = {...focus}
  if (gripped && f.gripSite===4) colors[4] = '#74ebcf'
  if (f.pulled && f.target===17) colors[17] = '#bced87'
  for (const a of p) if (!colors[a.i]) tissue(c,a)
  for (const a of p) if (colors[a.i]) {
    halo(c,a.x,a.y,a.r*2.5,colors[a.i]+'85')
    tissue(c,a,colors[a.i])
  }
  if (gripped) {
    const a = p[f.gripSite]
    const theta = Math.atan2(a.y-emitter.y,a.x-emitter.x)
    c.save()
    c.translate((a.x+emitter.x)/2,(a.y+emitter.y)/2)
    c.rotate(theta)
    const h = z*.63
    line(c,0,-h,0,h,ink,4.3)
    line(c,0,-h,0,h,'#80e7bd',2.5)
    c.restore()
    if (clean) {
      disk(c,emitter.x,emitter.y,emitter.r+1.6,null,ice,2.3)
      for (let i=-1; i<=1; i++) {
        const v = theta+Math.PI+.85*i
        const r = emitter.r+(lens ? 7 : 5)+1.2*Math.sin(f.tick*.65+i)
        disk(c,emitter.x+Math.cos(v)*r,emitter.y+Math.sin(v)*r,lens ? 2.3 : 1.3,ice,ink,.65)
      }
    }
  }
  if (f.pulled && f.force && f.target!=null) {
    const a = p[5], b = p[f.target]
    if (lens) attraction(c,a,b,f.force)
    else line(c,a.x+(b.x-a.x)*.35,a.y+(b.y-a.y)*.35,b.x+(a.x-b.x)*.35,b.y+(a.y-b.y)*.35,gold,1.5)
  }
  if (hurt) injury(c,eye,age)
}

export function drawPull(c,plate,frame) {
  c.save()
  c.setTransform(2,0,0,2,0,0)
  c.lineJoin = c.lineCap = 'round'
  c.fillStyle = '#071422'
  c.fillRect(0,0,320,250)
  halo(c,154,106,174,'#123449')
  const {xy} = frame
  const mid = [0,1].map(k=>{
    const lo = Math.min(...xy.map((p,i)=>p[k]-plate.cells[i].radius))
    const hi = Math.max(...xy.map((p,i)=>p[k]+plate.cells[i].radius))
    return (lo+hi)/2
  })
  const zoom = 3.8
  scene(c,plate,frame,mid,156,125,zoom,false)
  function lens(x,y,i,j,color) {
    const a = xy[i], b = xy[j]
    const distance = Math.hypot(a[0]-b[0],a[1]-b[1])
    // The pull lens fits both force sites. When the thorn is far away,
    // center the other lens close to the eye so that it stays visible.
    const ratio = i===5 ? .5+(plate.cells[j].radius-plate.cells[i].radius)/(2*distance) : Math.min(.5,2.4/distance)
    const center = a.map((v,k)=>v+(b[k]-v)*ratio)
    const u = 156+(center[0]-mid[0])*zoom, v = 125+(center[1]-mid[1])*zoom
    const d = Math.hypot(u-x,v-y)
    line(c,x,y,u+(x-u)*15/d,v+(y-v)*15/d,color+'99',1)
    c.save()
    disk(c,x,y,40,'#091928',ink,5)
    c.clip()
    scene(c,plate,frame,center,x,y,7,true)
    c.restore()
    disk(c,x,y,40,null,color,1.2)
  }
  lens(44,44,5,frame.pulled && frame.target!=null ? frame.target : 18,gold)
  lens(276,206,1,30,frame.loss>0 ? wound : focus[1])
  c.restore()
}
